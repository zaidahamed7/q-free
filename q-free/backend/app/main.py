"""Q-Free API, live updates and static web app."""
from __future__ import annotations

import asyncio
import logging
import os
import re
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, db, demo, queue, sms
from .realtime import hub

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("qfree")


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init()
    stop = asyncio.Event()
    task = None
    if config.DEMO:
        demo.seed()
        if os.getenv("DEMO_AUTOPILOT", "true").lower() == "true":
            task = asyncio.create_task(demo.autopilot(changed, stop))
    log.info("Q-Free ready. SMS: %s", config.sms_enabled())
    yield
    stop.set()
    if task:
        await task


app = FastAPI(title="Q-Free", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                   allow_methods=["GET", "POST"], allow_headers=["*"])


@app.exception_handler(queue.QueueError)
async def queue_error(_: Request, e: queue.QueueError):
    return JSONResponse({"detail": e.message}, status_code=e.status)


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
_hits: dict[str, deque] = defaultdict(deque)


def limit(request: Request, bucket: str, per: int, window: float) -> None:
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0]
    q = _hits[f"{bucket}:{ip}"]
    now = time.monotonic()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= per:
        raise HTTPException(429, "Too many requests. Please wait a moment and try again.")
    q.append(now)


async def changed(place: queue.Place, event: dict | None = None) -> None:
    """Push the new state to every screen watching this queue, and send due SMS alerts."""
    await hub.broadcast(place.slug, {"type": "state", "state": queue.public_state(place), "event": event})
    if config.sms_enabled():
        for a in queue.due_alerts(place):
            asyncio.create_task(sms.send(a["phone"], sms.render("close", a["lang"], place=place.name, label=a["label"])))
        if event and event.get("type") == "called" and event.get("ticket_id"):
            phone, lang = queue.phone_for(event["ticket_id"])
            asyncio.create_task(sms.send(phone, sms.render("called", lang, place=place.name, label=event["label"],
                                                           counter=event["counter"])))


def staff_place(slug: str, key: str | None) -> queue.Place:
    place = queue.get_place(slug)
    queue.check_staff(place, key)
    return place


def links(slug: str, key: str | None = None) -> dict:
    base = config.PUBLIC_URL
    out = {"join": f"{base}/q/{slug}", "display": f"{base}/display/{slug}", "poster": f"{base}/poster/{slug}"}
    if key:
        out["staff"] = f"{base}/staff/{slug}?key={key}"
    return out


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------
class PlaceIn(BaseModel):
    name: str
    kind: str = "clinic"
    services: list[str] = Field(default_factory=lambda: ["General"])
    counters: int = 1


class JoinIn(BaseModel):
    service_id: int | None = None
    name: str | None = None
    phone: str | None = None
    lang: str = "en"


class NextIn(BaseModel):
    service_ids: list[int] | None = None


class FlagIn(BaseModel):
    value: bool


# --------------------------------------------------------------------------
# Public API
# --------------------------------------------------------------------------
@app.get("/api/health")
def health():
    return {"ok": True, "sms": config.sms_enabled(), "demo": config.DEMO,
            "sms_number": config.TWILIO_FROM if config.sms_enabled() else None}


@app.post("/api/places", status_code=201)
def create_place(body: PlaceIn, request: Request):
    limit(request, "create", config.CREATE_LIMIT_PER_HOUR, 3600)
    place, key = queue.create_place(body.name, body.kind, body.services, body.counters)
    return {"slug": place.slug, "name": place.name, "staff_key": key, "links": links(place.slug, key)}


@app.get("/api/places/{slug}")
def place_state(slug: str):
    return queue.public_state(queue.get_place(slug)) | {"links": links(slug)}


@app.post("/api/places/{slug}/join", status_code=201)
async def join(slug: str, body: JoinIn, request: Request):
    limit(request, "join", config.JOIN_LIMIT_PER_MIN, 60)
    place = queue.get_place(slug)
    ticket = queue.join(place, body.service_id, body.name, body.phone, body.lang, "web")
    await changed(place)
    if ticket["has_phone"]:
        phone, lang = queue.phone_for(ticket["id"])
        asyncio.create_task(sms.send(phone, sms.render(
            "joined", lang, place=place.name, label=ticket["label"], ahead=ticket["ahead"],
            low=ticket["eta"]["low"], high=ticket["eta"]["high"], link=f"{config.PUBLIC_URL}/t/{ticket['id']}")))
    return ticket


@app.get("/api/tickets/{ticket_id}")
def ticket(ticket_id: str):
    return queue.ticket_view(ticket_id)


@app.post("/api/tickets/{ticket_id}/cancel")
async def cancel(ticket_id: str):
    t = queue.cancel(ticket_id)
    await changed(queue.get_place(t["place"]["slug"]))
    return t


# --------------------------------------------------------------------------
# Staff API (X-Staff-Key header)
# --------------------------------------------------------------------------
@app.get("/api/places/{slug}/staff")
def staff(slug: str, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    return queue.staff_state(place) | {"links": links(slug)}


@app.post("/api/places/{slug}/counters/{counter_id}/next")
async def call_next(slug: str, counter_id: int, body: NextIn | None = None, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    called = queue.call_next(place, counter_id, body.service_ids if body else None)
    await changed(place, {"type": "called", **called} if called else None)
    return {"called": called}


@app.post("/api/places/{slug}/counters/{counter_id}/done")
async def done(slug: str, counter_id: int, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    label = queue.finish(place, counter_id)
    await changed(place)
    return {"finished": label}


@app.post("/api/places/{slug}/counters/{counter_id}/no-show")
async def no_show(slug: str, counter_id: int, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    label = queue.no_show(place, counter_id)
    await changed(place)
    return {"no_show": label}


@app.post("/api/places/{slug}/counters/{counter_id}/recall")
async def recall(slug: str, counter_id: int, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    cur = queue.current(place, counter_id)
    if not cur:
        raise HTTPException(409, "Nobody is being served at this counter.")
    await changed(place, {"type": "called", "recall": True, **cur})
    return {"recalled": cur}


@app.post("/api/places/{slug}/counters/{counter_id}/active")
async def counter_active(slug: str, counter_id: int, body: FlagIn, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    queue.set_counter_active(place, counter_id, body.value)
    await changed(place)
    return {"ok": True}


@app.post("/api/places/{slug}/counters")
async def add_counter(slug: str, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    queue.add_counter(place)
    await changed(place)
    return {"ok": True}


@app.post("/api/places/{slug}/open")
async def set_open(slug: str, body: FlagIn, x_staff_key: str | None = Header(None)):
    place = staff_place(slug, x_staff_key)
    queue.set_open(place, body.value)
    await changed(queue.get_place(slug))
    return {"ok": True}


# --------------------------------------------------------------------------
# SMS: text "JOIN <queue code>" to the Twilio number (set this URL as its webhook)
# --------------------------------------------------------------------------
@app.post("/api/sms/inbound")
async def sms_inbound(request: Request):
    form = await request.form()
    body = str(form.get("Body", "")).strip()
    sender = str(form.get("From", ""))
    help_text = "To join a queue, text JOIN followed by the code on the poster, e.g. JOIN city-clinic-4f2a"
    m = re.match(r"(?i)^\s*(?:join\s+)?([a-z0-9-]{3,40})\s*$", body)
    if not m:
        reply = help_text
    else:
        try:
            place = queue.get_place(m.group(1).lower())
            t = queue.join(place, None, None, sender, "en", "sms")
            await changed(place)
            reply = sms.render("joined", "en", place=place.name, label=t["label"], ahead=t["ahead"],
                               low=t["eta"]["low"], high=t["eta"]["high"], link=f"{config.PUBLIC_URL}/t/{t['id']}")
        except queue.QueueError as e:
            reply = f"We couldn't find that queue code. {help_text}" if e.status == 404 else e.message
    return Response(sms.twiml(reply), media_type="application/xml")


# --------------------------------------------------------------------------
# Live updates
# --------------------------------------------------------------------------
@app.websocket("/ws/places/{slug}")
async def ws_place(ws: WebSocket, slug: str):
    try:
        place = queue.get_place(slug)
    except queue.QueueError:
        await ws.close(code=4404)
        return
    await hub.join(slug, ws)
    try:
        await ws.send_json({"type": "state", "state": queue.public_state(place), "event": None})
        while True:
            await ws.receive_text()  # keep-alive pings from the client
    except WebSocketDisconnect:
        pass
    finally:
        hub.leave(slug, ws)


# --------------------------------------------------------------------------
# Web app
# --------------------------------------------------------------------------
static_dir = Path(config.STATIC_DIR)
if static_dir.is_dir():
    app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith(("api/", "ws/")):
            raise HTTPException(404)
        f = static_dir / path
        if path and f.is_file():
            return FileResponse(f)
        return FileResponse(static_dir / "index.html")
