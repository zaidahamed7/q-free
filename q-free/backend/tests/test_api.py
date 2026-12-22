from fastapi.testclient import TestClient

from app import config, sms
from app.main import _hits, app

client = TestClient(app)


def make_place():
    r = client.post("/api/places", json={"name": "Hope Clinic", "kind": "clinic",
                                         "services": ["Doctor", "Pharmacy"], "counters": 2})
    assert r.status_code == 201
    return r.json()


def test_full_patient_and_staff_flow():
    p = make_place()
    slug, key = p["slug"], p["staff_key"]
    assert p["links"]["staff"].endswith(f"key={key}")

    state = client.get(f"/api/places/{slug}").json()
    svc = state["place"]["services"][0]["id"]
    t = client.post(f"/api/places/{slug}/join", json={"service_id": svc, "name": "Amina", "lang": "ur"}).json()
    assert t["label"] == "D-001" and t["status"] == "waiting" and t["lang"] == "ur"

    h = {"X-Staff-Key": key}
    room = client.get(f"/api/places/{slug}/staff", headers=h).json()["counters"][0]["id"]
    called = client.post(f"/api/places/{slug}/counters/{room}/next", headers=h).json()["called"]
    assert called["label"] == "D-001"
    assert client.get(f"/api/tickets/{t['id']}").json()["counter"] == "Room 1"
    assert client.post(f"/api/places/{slug}/counters/{room}/done", headers=h).json()["finished"] == "D-001"


def test_staff_routes_require_key():
    p = make_place()
    slug = p["slug"]
    assert client.get(f"/api/places/{slug}/staff").status_code == 403
    assert client.get(f"/api/places/{slug}/staff", headers={"X-Staff-Key": "nope"}).status_code == 403
    assert client.post(f"/api/places/{slug}/counters/1/next", headers={"X-Staff-Key": "nope"}).status_code == 403


def test_websocket_pushes_updates():
    p = make_place()
    slug = p["slug"]
    with client.websocket_connect(f"/ws/places/{slug}") as ws:
        first = ws.receive_json()
        assert first["type"] == "state" and first["state"]["waiting"] == []
        client.post(f"/api/places/{slug}/join", json={})
        update = ws.receive_json()
        assert len(update["state"]["waiting"]) == 1


def test_called_event_reaches_display():
    p = make_place()
    slug, h = p["slug"], {"X-Staff-Key": p["staff_key"]}
    client.post(f"/api/places/{slug}/join", json={})
    room = client.get(f"/api/places/{slug}/staff", headers=h).json()["counters"][1]["id"]
    with client.websocket_connect(f"/ws/places/{slug}") as ws:
        ws.receive_json()
        client.post(f"/api/places/{slug}/counters/{room}/next", headers=h)
        ev = ws.receive_json()["event"]
        assert ev["type"] == "called" and ev["counter"] == "Room 2"
        assert "ticket_id" in ev  # used for SMS; labels only reach screens


def test_unknown_place_404():
    assert client.get("/api/places/nope-0000").status_code == 404


def test_join_rate_limit(monkeypatch):
    p = make_place()
    monkeypatch.setattr(config, "JOIN_LIMIT_PER_MIN", 2)
    _hits.clear()
    codes = [client.post(f"/api/places/{p['slug']}/join", json={}).status_code for _ in range(3)]
    assert codes == [201, 201, 429]
    _hits.clear()


def test_sms_join_by_text():
    p = make_place()
    r = client.post("/api/sms/inbound", data={"Body": f"JOIN {p['slug']}", "From": "+15550002222"})
    assert r.status_code == 200 and "D-001" in r.text and "<Response>" in r.text
    r = client.post("/api/sms/inbound", data={"Body": "hello", "From": "+15550002222"})
    assert "text JOIN" in r.text


def test_sms_templates_render_every_language():
    for kind, langs in sms.TEMPLATES.items():
        for lang in langs:
            assert sms.render(kind, lang, place="P", label="A-001", ahead=2, low=4, high=9, link="x", counter="Room 1")
