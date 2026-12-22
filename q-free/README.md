# Q-Free

**Wait anywhere, not in a crowded room.** Q-Free is a free, open-source virtual queue for clinics,
hospitals, pharmacies and government offices. Patients scan a QR code (or send a text from a basic
phone), get a number, and wait wherever they like. Their phone shows their place in line live, gives
a wait estimate that learns from the clinic's own history, and alerts them, in their own language,
when it's their turn. Staff run everything from one button on their phone.

![Q-Free landing page with a live demo board](docs/landing.png)

## Why

Crowded waiting rooms are uncomfortable for everyone and risky for the sick, the elderly and
pregnant women. Commercial queue systems exist, but they're priced for large organisations and
assume tablets, TV screens and staff to set them up. Most clinics in the world have none of that.
Q-Free needs nothing but a phone and a printed poster.

## What it does

| Who | What they get |
| --- | --- |
| Patient | Scan the QR code, choose a service, get a number like `G-027`. A live ticket shows people ahead and an estimated wait range. Alerts (sound, vibration, notification, read-aloud) when the turn is close and when called. Six languages, including right-to-left Urdu and Arabic. |
| Patient with a basic phone | Text `JOIN <code>` to the clinic's number and get the number and updates by SMS (optional Twilio). |
| Staff | One-button console: **Call next**, Done, Call again, Didn't show up. Several rooms or counters, per-service filters, keyboard shortcuts, live waiting list, open/close the queue. |
| Waiting room | A TV display with large numbers, spoken announcements and a QR code to join. |
| Manager | Last-24-hours stats: served, average wait, average visit, no-shows, arrivals per hour, and what the wait-time model has learned. |

![Patient flow: join, ticket, turn close, called](docs/patient-flow.png)

## How the wait estimate learns

Every finished visit teaches the model how long one patient really takes at this place:

- a **recency-weighted average** of visit times, so it adapts when a new doctor is slower or the
  morning rush speeds things up;
- the **spread** of recent visits (25th to 75th percentile), so patients see an honest range like
  "7–15 min" instead of a false promise;
- the **no-show rate**, because people who leave shorten everyone else's wait;
- **robustness:** mis-clicks under 20 seconds are ignored, and a ticket left open by mistake is
  capped at three times a typical visit, so one error can't wreck everyone's estimate;
- before there's data it starts from a sensible guess and tells patients it's still learning.

The estimate is divided across the rooms currently open, and updates live for every patient.

## Architecture

```
 Patient phone ──scan QR / SMS──┐
                                ▼
 Staff phone ──"Call next"──► FastAPI ──► SQLite (one file)
                                │
                                ├──► WebSocket broadcast to every screen of that queue
                                │      (patient tickets, staff consoles, TV display)
                                └──► Twilio SMS (optional): joined / turn close / please go to Room 2
```

- **Real-time:** each queue has a WebSocket room. Every change (a join, a call, a no-show) pushes
  the new state to every screen at once; clients reconnect automatically.
- **Safe under pressure:** every write runs in a serialised transaction, so two staff pressing
  "Call next" at the same instant never call the same patient (there's a test for this).
- **Privacy:** public screens and links only ever see ticket labels. Names and phone numbers are
  visible only in the staff console, and phone numbers are masked there too.
- **Security:** staff links carry a random key, stored only as a SHA-256 hash and checked in
  constant time. Joining and creating queues are rate-limited.

**Stack:** Python, FastAPI, WebSockets, SQLite · React, Vite, Tailwind CSS · qrcode · Twilio
(optional) · Docker.

## Try the demo

The server seeds **Sunrise Community Clinic**, a demo with four hours of realistic history, so the
wait model has already learned, plus an autopilot that keeps patients arriving and being served.

- Patient: `/q/demo`
- Staff console: `/staff/demo?key=demo`
- Waiting-room screen: `/display/demo`

Open the patient page and the staff console side by side, press **Call next**, and watch both update.

## Run it locally

Requirements: Python 3.11+ and Node 20+.

```bash
# Terminal 1: backend
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000

# Terminal 2: website
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

### Tests

```bash
cd backend && python -m pytest -q
```

29 tests cover the wait model, the queue engine (including simultaneous "Call next" presses), the
API, WebSocket updates, staff security, privacy of public data, rate limiting and SMS.

## Deploy

```bash
docker build -t q-free .
docker run -p 8000:8000 -e PUBLIC_URL=https://your-site.example q-free
```

Works on Render, Railway, Fly.io, Deployxa or any host that runs a Dockerfile. Mount a volume at
`/data` to keep queues across restarts. For SMS, set the `TWILIO_*` variables and point your Twilio
number's incoming-message webhook to `/api/sms/inbound`.

## Limitations and next steps

- Translations should be reviewed by native speakers before a real launch.
- Staff screens are English only for now.
- Next: appointment slots mixed with walk-ins, WhatsApp joining, a multi-branch dashboard, and
  offline mode for the staff console.

## License

MIT
