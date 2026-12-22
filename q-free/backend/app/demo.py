"""A public demo clinic so judges can try everything without setting anything up.

Queue link:  /q/demo        Staff console: /staff/demo?key=demo        Display: /display/demo

It's seeded with a few hours of realistic history (so the wait-time model has
already learned) and an optional autopilot that keeps patients arriving and being
served, so the demo is never empty when someone opens it.
"""
from __future__ import annotations

import asyncio
import logging
import random
import secrets
import time

from . import db, queue

log = logging.getLogger("qfree.demo")

DEMO_SLUG, DEMO_KEY = "demo", "demo"
NAMES = ["Amina", "Lucas", "Fatima", "Wei", "Grace", "Omar", "Sofia", "Ravi", "Mariam", "Daniel",
         "Aisha", "Mateo", "Zara", "Kwame", "Lena", "Bilal", "Hana", "Pedro", "Noor", "Samuel"]
LANGS = ["en", "en", "ur", "es", "ar", "fr", "en", "sw"]


def seed(now: float | None = None) -> bool:
    try:
        queue.get_place(DEMO_SLUG)
        return False
    except queue.QueueError:
        pass
    now = now or time.time()
    place, _ = queue.create_place("Sunrise Community Clinic", "clinic",
                                  ["General doctor", "Pharmacy", "Lab tests"], 3,
                                  slug=DEMO_SLUG, staff_key=DEMO_KEY)
    svcs = queue.services(place)
    rooms = queue.counters(place)
    rng = random.Random(7)
    t = now - 4 * 3600
    with db.tx() as c:
        n = {s["id"]: 1 for s in svcs}
        # ~4 hours of finished visits: arrivals every few minutes, 3 rooms working
        room_free = {r["id"]: t for r in rooms}
        while t < now - 20 * 60:
            t += rng.uniform(2.5, 6.0) * 60
            s = rng.choice(svcs)
            created = t
            room = min(room_free, key=room_free.get)
            called = max(created + rng.uniform(1, 4) * 60, room_free[room])
            if called > now - 15 * 60:
                break
            dur = max(1.0, rng.gauss({"General doctor": 7.0, "Pharmacy": 3.0, "Lab tests": 5.0}[s["name"]], 1.6)) * 60
            status = "no_show" if rng.random() < 0.07 else "done"
            finished = called + (30 if status == "no_show" else dur)
            room_free[room] = finished
            label = f"{s['prefix']}-{n[s['id']]:03d}"
            n[s["id"]] += 1
            c.execute("""INSERT INTO tickets (id, place_id, service_id, number, label, status, name, lang, source,
                         counter_id, created_at, called_at, finished_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                      (secrets.token_urlsafe(9), place.id, s["id"], int(label[2:]), label, status,
                       rng.choice(NAMES), rng.choice(LANGS), rng.choice(["web", "web", "web", "sms", "desk"]),
                       room, created, called, finished))
        for sid, num in n.items():
            c.execute("UPDATE services SET next_number = ? WHERE id = ?", (num, sid))
    # people waiting right now, and two rooms busy
    for i in range(8):
        s = svcs[i % len(svcs)] if i % 3 else svcs[0]
        queue.join(place, s["id"], NAMES[(i * 3) % len(NAMES)], None, LANGS[i % len(LANGS)],
                   "sms" if i == 4 else "web")
    with db.tx() as c:  # spread their join times over the last 20 minutes
        rows = c.execute("SELECT id FROM tickets WHERE place_id = ? AND status = 'waiting' ORDER BY rowid",
                         (place.id,)).fetchall()
        for i, r in enumerate(rows):
            c.execute("UPDATE tickets SET created_at = ? WHERE id = ?", (now - (20 - i * 2.2) * 60, r["id"]))
    queue.call_next(place, rooms[0]["id"])
    queue.call_next(place, rooms[1]["id"])
    log.info("Seeded demo clinic")
    return True


async def autopilot(on_change, stop: asyncio.Event, interval: float = 25.0) -> None:
    """Keep the demo alive: rooms finish and call the next patient, new patients arrive."""
    rng = random.Random()
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=interval)
            break
        except asyncio.TimeoutError:
            pass
        try:
            place = queue.get_place(DEMO_SLUG)
            if not place.is_open:
                continue
            state = queue.public_state(place)
            if len(state["waiting"]) < 6 or rng.random() < 0.45:
                s = rng.choice(state["place"]["services"])
                queue.join(place, s["id"], rng.choice(NAMES), None, rng.choice(LANGS), rng.choice(["web", "sms"]))
                await on_change(place, None)
            busy = [c for c in state["counters"] if c["active"]]
            if busy and rng.random() < 0.7:
                room = rng.choice(busy)
                called = queue.call_next(place, room["id"])
                await on_change(place, {"type": "called", **called} if called else None)
        except Exception as e:  # noqa: BLE001 - never let the demo loop crash the server
            log.warning("autopilot: %s", e)
