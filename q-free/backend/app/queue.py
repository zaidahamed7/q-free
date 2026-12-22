"""Queue engine: places, services, counters, tickets.

All writes go through db.tx() so two staff pressing "Call next" at the same
moment can never call the same patient.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import time
from dataclasses import dataclass

from . import config, db
from .estimator import WaitModel, eta, learn


class QueueError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message, self.status = message, status


KINDS = {"clinic": "Room", "hospital": "Room", "pharmacy": "Counter", "bank": "Counter",
         "government": "Counter", "other": "Counter"}
LANGS = {"en", "ur", "ar", "es", "fr", "hi", "pt", "sw"}


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def _now() -> float:
    return time.time()


def slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32] or "queue"
    return f"{base}-{secrets.token_hex(2)}"


def mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    return f"•••• {digits[-3:]}" if len(digits) >= 3 else "••••"


def clean_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    p = re.sub(r"[^\d+]", "", phone.strip())
    if not re.fullmatch(r"\+?\d{7,15}", p):
        raise QueueError("That phone number doesn't look right. Include the country code, like +92 300 1234567.")
    return p


# --------------------------------------------------------------------------
# Places
# --------------------------------------------------------------------------
@dataclass
class Place:
    id: int
    slug: str
    name: str
    kind: str
    is_open: bool


def _place(row) -> Place:
    return Place(row["id"], row["slug"], row["name"], row["kind"], bool(row["is_open"]))


def create_place(name: str, kind: str, services: list[str], counters: int,
                 slug: str | None = None, staff_key: str | None = None) -> tuple[Place, str]:
    name = (name or "").strip()[:80]
    if len(name) < 2:
        raise QueueError("Give your place a name, like 'City Health Clinic'.")
    kind = kind if kind in KINDS else "other"
    services = [s.strip()[:40] for s in services if s and s.strip()][:6] or ["General"]
    counters = max(1, min(int(counters or 1), 20))
    staff_key = staff_key or secrets.token_urlsafe(18)
    slug = slug or slugify(name)

    with db.tx() as c:
        cur = c.execute(
            "INSERT INTO places (slug, name, kind, staff_key_hash, created_at) VALUES (?,?,?,?,?)",
            (slug, name, kind, _hash(staff_key), _now()))
        pid = cur.lastrowid
        used = set()
        for i, s in enumerate(services):
            prefix = next((ch for ch in s.upper() if ch.isalpha() and ch.isascii() and ch not in used), None) \
                or "ABCDEFGHJKLMNPQRSTUVWXYZ"[i]
            used.add(prefix)
            c.execute("INSERT INTO services (place_id, name, prefix, position) VALUES (?,?,?,?)", (pid, s, prefix, i))
        for i in range(counters):
            c.execute("INSERT INTO counters (place_id, name, position) VALUES (?,?,?)",
                      (pid, f"{KINDS[kind]} {i + 1}", i))
    return get_place(slug), staff_key


def get_place(slug: str) -> Place:
    row = db.one("SELECT * FROM places WHERE slug = ?", (slug,))
    if not row:
        raise QueueError("We couldn't find that queue. Check the link or QR code.", 404)
    return _place(row)


def check_staff(place: Place, key: str | None) -> None:
    row = db.one("SELECT staff_key_hash FROM places WHERE id = ?", (place.id,))
    if not key or not hmac.compare_digest(row["staff_key_hash"], _hash(key)):
        raise QueueError("This staff link isn't valid. Use the staff link you got when you created the queue.", 403)


def set_open(place: Place, is_open: bool) -> None:
    with db.tx() as c:
        c.execute("UPDATE places SET is_open = ? WHERE id = ?", (int(is_open), place.id))


# --------------------------------------------------------------------------
# Joining
# --------------------------------------------------------------------------
def services(place: Place) -> list[dict]:
    return [dict(id=r["id"], name=r["name"], prefix=r["prefix"]) for r in
            db.query("SELECT * FROM services WHERE place_id = ? ORDER BY position", (place.id,))]


def counters(place: Place) -> list[dict]:
    rows = db.query("""
        SELECT c.id, c.name, c.is_active, t.label, t.id AS tid, t.called_at, s.name AS service
        FROM counters c
        LEFT JOIN tickets t ON t.counter_id = c.id AND t.status = 'called'
        LEFT JOIN services s ON s.id = t.service_id
        WHERE c.place_id = ? ORDER BY c.position""", (place.id,))
    return [dict(id=r["id"], name=r["name"], active=bool(r["is_active"]),
                 serving=dict(label=r["label"], service=r["service"], since=r["called_at"]) if r["label"] else None,
                 _ticket=r["tid"]) for r in rows]


def join(place: Place, service_id: int | None, name: str | None = None, phone: str | None = None,
         lang: str = "en", source: str = "web") -> dict:
    if not place.is_open:
        raise QueueError("This queue is closed right now. Please ask at the front desk.", 409)
    lang = lang if lang in LANGS else "en"
    phone = clean_phone(phone)
    name = (name or "").strip()[:40] or None
    with db.tx() as c:
        if service_id is None:
            svc = c.execute("SELECT * FROM services WHERE place_id = ? ORDER BY position LIMIT 1", (place.id,)).fetchone()
        else:
            svc = c.execute("SELECT * FROM services WHERE id = ? AND place_id = ?", (service_id, place.id)).fetchone()
        if not svc:
            raise QueueError("Please choose what you're here for.")
        number = svc["next_number"]
        c.execute("UPDATE services SET next_number = ? WHERE id = ?", (number % 999 + 1, svc["id"]))
        tid = secrets.token_urlsafe(9)
        label = f"{svc['prefix']}-{number:03d}"
        c.execute("""INSERT INTO tickets (id, place_id, service_id, number, label, name, phone, lang, source, created_at)
                     VALUES (?,?,?,?,?,?,?,?,?,?)""",
                  (tid, place.id, svc["id"], number, label, name, phone, lang, source, _now()))
    return ticket_view(tid)


def cancel(ticket_id: str) -> dict:
    with db.tx() as c:
        row = c.execute("SELECT status FROM tickets WHERE id = ?", (ticket_id,)).fetchone()
        if not row:
            raise QueueError("Ticket not found.", 404)
        if row["status"] == "waiting":
            c.execute("UPDATE tickets SET status = 'cancelled', finished_at = ? WHERE id = ?", (_now(), ticket_id))
    return ticket_view(ticket_id)


# --------------------------------------------------------------------------
# Staff actions
# --------------------------------------------------------------------------
def _counter(c, place: Place, counter_id: int):
    row = c.execute("SELECT * FROM counters WHERE id = ? AND place_id = ?", (counter_id, place.id)).fetchone()
    if not row:
        raise QueueError("Counter not found.", 404)
    return row


def _close_current(c, counter_id: int, status: str) -> str | None:
    cur = c.execute("SELECT id, label FROM tickets WHERE counter_id = ? AND status = 'called'", (counter_id,)).fetchone()
    if cur:
        c.execute("UPDATE tickets SET status = ?, finished_at = ? WHERE id = ?", (status, _now(), cur["id"]))
        return cur["label"]
    return None


def call_next(place: Place, counter_id: int, service_ids: list[int] | None = None) -> dict | None:
    """Finish whoever this counter was serving, then call the longest-waiting patient."""
    with db.tx() as c:
        counter = _counter(c, place, counter_id)
        if not counter["is_active"]:
            c.execute("UPDATE counters SET is_active = 1 WHERE id = ?", (counter_id,))
        _close_current(c, counter_id, "done")
        sql = "SELECT * FROM tickets WHERE place_id = ? AND status = 'waiting'"
        params: list = [place.id]
        if service_ids:
            sql += f" AND service_id IN ({','.join('?' * len(service_ids))})"
            params += list(service_ids)
        nxt = c.execute(sql + " ORDER BY created_at, rowid LIMIT 1", params).fetchone()
        if not nxt:
            return None
        c.execute("UPDATE tickets SET status = 'called', counter_id = ?, called_at = ? WHERE id = ?",
                  (counter_id, _now(), nxt["id"]))
    return {"label": nxt["label"], "counter": counter["name"], "ticket_id": nxt["id"]}


def finish(place: Place, counter_id: int) -> str | None:
    with db.tx() as c:
        _counter(c, place, counter_id)
        return _close_current(c, counter_id, "done")


def no_show(place: Place, counter_id: int) -> str | None:
    with db.tx() as c:
        _counter(c, place, counter_id)
        return _close_current(c, counter_id, "no_show")


def current(place: Place, counter_id: int) -> dict | None:
    row = db.one("""SELECT t.label, t.id, c.name FROM tickets t JOIN counters c ON c.id = t.counter_id
                    WHERE t.counter_id = ? AND t.status = 'called' AND t.place_id = ?""", (counter_id, place.id))
    return {"label": row["label"], "counter": row["name"], "ticket_id": row["id"]} if row else None


def set_counter_active(place: Place, counter_id: int, active: bool) -> None:
    with db.tx() as c:
        _counter(c, place, counter_id)
        if not active:
            _close_current(c, counter_id, "done")
        c.execute("UPDATE counters SET is_active = ? WHERE id = ?", (int(active), counter_id))


def add_counter(place: Place) -> None:
    with db.tx() as c:
        n = c.execute("SELECT COUNT(*) FROM counters WHERE place_id = ?", (place.id,)).fetchone()[0]
        if n >= 20:
            raise QueueError("A place can have up to 20 counters.")
        c.execute("INSERT INTO counters (place_id, name, position) VALUES (?,?,?)",
                  (place.id, f"{KINDS.get(place.kind, 'Counter')} {n + 1}", n))


# --------------------------------------------------------------------------
# Reading state
# --------------------------------------------------------------------------
def model(place: Place) -> WaitModel:
    rows = db.query("""SELECT (finished_at - called_at) / 60.0 AS d FROM tickets
                       WHERE place_id = ? AND status = 'done' AND called_at IS NOT NULL
                       ORDER BY finished_at DESC LIMIT 60""", (place.id,))
    durations = [r["d"] for r in reversed(rows)]
    week = _now() - 7 * 86400
    counts = db.one("""SELECT SUM(status = 'no_show') AS ns, SUM(status = 'done') AS dn FROM tickets
                       WHERE place_id = ? AND finished_at >= ?""", (place.id, week))
    return learn(durations, counts["ns"] or 0, counts["dn"] or 0,
                 config.PRIOR_SERVICE_MIN, config.PRIOR_WEIGHT)


def waiting(place: Place) -> list:
    return db.query("""SELECT t.*, s.name AS service FROM tickets t JOIN services s ON s.id = t.service_id
                       WHERE t.place_id = ? AND t.status = 'waiting' ORDER BY t.created_at, t.rowid""", (place.id,))


def public_state(place: Place) -> dict:
    """Safe for anyone with the queue link: ticket labels only, no names, phones or ticket ids."""
    place = get_place(place.slug)
    cs = counters(place)
    open_counters = sum(1 for c in cs if c["active"])
    m = model(place)
    w = waiting(place)
    return {
        "place": {"slug": place.slug, "name": place.name, "kind": place.kind, "open": place.is_open,
                  "services": services(place)},
        "counters": [{k: v for k, v in c.items() if not k.startswith("_")} for c in cs],
        "waiting": [{"label": t["label"], "service_id": t["service_id"]} for t in w],
        "model": m.to_dict(),
        "counters_open": open_counters,
        "next_eta": eta(len(w), open_counters, m),
        "updated_at": _now(),
    }


def ticket_view(ticket_id: str) -> dict:
    t = db.one("""SELECT t.*, s.name AS service, p.slug, p.name AS place_name, c.name AS counter
                  FROM tickets t JOIN services s ON s.id = t.service_id JOIN places p ON p.id = t.place_id
                  LEFT JOIN counters c ON c.id = t.counter_id WHERE t.id = ?""", (ticket_id,))
    if not t:
        raise QueueError("We couldn't find that ticket. It may be from a different day.", 404)
    place = get_place(t["slug"])
    ahead = None
    est = None
    if t["status"] == "waiting":
        w = waiting(place)
        ahead = next((i for i, r in enumerate(w) if r["id"] == ticket_id), 0)
        open_counters = sum(1 for c in counters(place) if c["active"])
        est = eta(ahead, open_counters, model(place))
    return {
        "id": t["id"], "label": t["label"], "status": t["status"], "service": t["service"],
        "counter": t["counter"], "ahead": ahead, "eta": est, "lang": t["lang"],
        "created_at": t["created_at"], "called_at": t["called_at"],
        "place": {"slug": place.slug, "name": place.name}, "has_phone": bool(t["phone"]),
    }


def staff_state(place: Place) -> dict:
    place = get_place(place.slug)
    state = public_state(place)
    state["waiting"] = [{
        "label": t["label"], "service": t["service"], "service_id": t["service_id"], "name": t["name"],
        "phone": mask_phone(t["phone"]), "source": t["source"], "waited_min": round((_now() - t["created_at"]) / 60, 1),
    } for t in waiting(place)]
    state["stats"] = stats(place)
    state["sms"] = config.sms_enabled()
    return state


def stats(place: Place) -> dict:
    since = _now() - 24 * 3600
    r = db.one("""SELECT
          SUM(status = 'done') AS served, SUM(status = 'no_show') AS no_shows,
          SUM(status = 'cancelled') AS cancelled,
          AVG(CASE WHEN called_at IS NOT NULL THEN (called_at - created_at) / 60.0 END) AS avg_wait,
          AVG(CASE WHEN status = 'done' AND called_at IS NOT NULL THEN (finished_at - called_at) / 60.0 END) AS avg_service
        FROM tickets WHERE place_id = ? AND created_at >= ?""", (place.id, since))
    hours = db.query("""SELECT CAST((created_at - ?) / 3600 AS INTEGER) AS h, COUNT(*) AS n FROM tickets
                        WHERE place_id = ? AND created_at >= ? GROUP BY h""", (since, place.id, since))
    by_hour = [0] * 24
    for h in hours:
        if 0 <= h["h"] < 24:
            by_hour[h["h"]] = h["n"]
    w = waiting(place)
    return {
        "served": r["served"] or 0, "no_shows": r["no_shows"] or 0, "cancelled": r["cancelled"] or 0,
        "avg_wait_min": round(r["avg_wait"], 1) if r["avg_wait"] is not None else None,
        "avg_service_min": round(r["avg_service"], 1) if r["avg_service"] is not None else None,
        "waiting_now": len(w),
        "longest_wait_min": round((_now() - w[0]["created_at"]) / 60, 1) if w else 0,
        "joins_by_hour": by_hour,  # oldest hour first, last 24 hours
        "since": since,
    }


def due_alerts(place: Place) -> list[dict]:
    """Patients with a phone who are now close to the front and haven't been told yet."""
    out = []
    with db.tx() as c:
        rows = c.execute("""SELECT id, label, phone, lang FROM tickets WHERE place_id = ? AND status = 'waiting'
                            ORDER BY created_at, rowid LIMIT ?""", (place.id, config.ALERT_WHEN_AHEAD)).fetchall()
        for r in rows:
            if r["phone"]:
                flag = c.execute("SELECT alerted_close FROM tickets WHERE id = ?", (r["id"],)).fetchone()[0]
                if not flag:
                    c.execute("UPDATE tickets SET alerted_close = 1 WHERE id = ?", (r["id"],))
                    out.append(dict(r))
    return out


def phone_for(ticket_id: str) -> tuple[str | None, str]:
    r = db.one("SELECT phone, lang FROM tickets WHERE id = ?", (ticket_id,))
    return (r["phone"], r["lang"]) if r else (None, "en")
