import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import db, demo, queue


def test_create_place_assigns_prefixes_and_rooms(clinic):
    place, key = clinic
    svcs = queue.services(place)
    assert [s["prefix"] for s in svcs] == ["G", "P"]
    assert [c["name"] for c in queue.counters(place)] == ["Room 1", "Room 2"]
    assert len(key) > 20


def test_join_numbers_and_positions(clinic):
    place, _ = clinic
    g, p = queue.services(place)
    a = queue.join(place, g["id"], "Amina")
    b = queue.join(place, p["id"], "Lucas")
    c = queue.join(place, g["id"])
    assert (a["label"], b["label"], c["label"]) == ("G-001", "P-001", "G-002")
    assert queue.ticket_view(c["id"])["ahead"] == 2
    assert queue.ticket_view(a["id"])["eta"] == {"low": 0, "mid": 0, "high": 0}


def test_call_next_is_fifo_and_finishes_previous(clinic):
    place, _ = clinic
    g = queue.services(place)[0]
    room = queue.counters(place)[0]["id"]
    t1, t2 = queue.join(place, g["id"]), queue.join(place, g["id"])
    assert queue.call_next(place, room)["label"] == t1["label"]
    assert queue.ticket_view(t1["id"])["status"] == "called"
    queue.call_next(place, room)
    assert queue.ticket_view(t1["id"])["status"] == "done"
    assert queue.ticket_view(t2["id"])["status"] == "called"
    assert queue.call_next(place, room) is None  # queue empty
    assert queue.ticket_view(t2["id"])["status"] == "done"


def test_service_filter(clinic):
    place, _ = clinic
    g, p = queue.services(place)
    queue.join(place, g["id"])
    pharm = queue.join(place, p["id"])
    room = queue.counters(place)[1]["id"]
    assert queue.call_next(place, room, [p["id"]])["label"] == pharm["label"]


def test_two_staff_never_call_the_same_patient(clinic):
    place, _ = clinic
    g = queue.services(place)[0]
    for _ in range(10):
        queue.join(place, g["id"])
    rooms = [c["id"] for c in queue.counters(place)]
    with ThreadPoolExecutor(8) as ex:
        results = list(ex.map(lambda i: queue.call_next(place, rooms[i % 2]), range(8)))
    labels = [r["label"] for r in results if r]
    called_now = [c["serving"]["label"] for c in queue.counters(place) if c["serving"]]
    assert len(called_now) == 2 and len(set(labels)) == len(labels)


def test_no_show_and_cancel(clinic):
    place, _ = clinic
    g = queue.services(place)[0]
    room = queue.counters(place)[0]["id"]
    t1, t2 = queue.join(place, g["id"]), queue.join(place, g["id"])
    queue.call_next(place, room)
    queue.no_show(place, room)
    assert queue.ticket_view(t1["id"])["status"] == "no_show"
    queue.cancel(t2["id"])
    assert queue.ticket_view(t2["id"])["status"] == "cancelled"
    assert queue.public_state(place)["waiting"] == []


def test_closed_queue_rejects_joins(clinic):
    place, _ = clinic
    queue.set_open(place, False)
    with pytest.raises(queue.QueueError):
        queue.join(queue.get_place(place.slug), None)


def test_public_state_hides_personal_data(clinic):
    place, _ = clinic
    t = queue.join(place, None, "Secret Name", "+923001234567")
    s = str(queue.public_state(place))
    assert "Secret Name" not in s and "3001234567" not in s and t["id"] not in s


def test_staff_state_masks_phone(clinic):
    place, _ = clinic
    queue.join(place, None, "Amina", "+923001234567")
    w = queue.staff_state(place)["waiting"][0]
    assert w["name"] == "Amina" and w["phone"] == "•••• 567"


def test_bad_phone_rejected(clinic):
    place, _ = clinic
    with pytest.raises(queue.QueueError):
        queue.join(place, None, None, "call me maybe")


def test_staff_key_checked(clinic):
    place, key = clinic
    queue.check_staff(place, key)
    for bad in (None, "", "wrong"):
        with pytest.raises(queue.QueueError):
            queue.check_staff(place, bad)


def test_model_learns_from_served_patients(clinic):
    place, _ = clinic
    g = queue.services(place)[0]
    room = queue.counters(place)[0]["id"]
    for _ in range(6):
        t = queue.join(place, g["id"])
        queue.call_next(place, room)
        with db.tx() as c:  # pretend each visit took 2 minutes
            c.execute("UPDATE tickets SET called_at = ? WHERE id = ?", (time.time() - 120, t["id"]))
        queue.finish(place, room)
    m = queue.model(place)
    assert m.samples == 6 and m.mean_min < 5  # moved from the 5-minute prior toward 2


def test_alerts_only_once_and_only_with_phone(clinic):
    place, _ = clinic
    queue.join(place, None, None, "+15550001111")
    queue.join(place, None)
    first = queue.due_alerts(place)
    assert len(first) == 1 and queue.due_alerts(place) == []


def test_demo_seed_is_realistic():
    assert demo.seed()
    place = queue.get_place("demo")
    state = queue.public_state(place)
    assert len(state["waiting"]) >= 5
    assert state["model"]["samples"] >= 25 and state["model"]["confidence"] in ("good", "strong")
    assert sum(1 for c in state["counters"] if c["serving"]) == 2
    assert not demo.seed()  # idempotent
