# Devpost submission: Q-Free

Copy each section into the matching Devpost field. Replace anything in [square brackets].

**Track:** Healthcare & Environmental
**Tagline:** Wait anywhere, not in a crowded room. A free virtual queue any clinic can run from one phone.

---

## Inspiration

[Write 2–3 sentences of your own true story: a long, crowded wait at a hospital or office that you
or your family went through. Judges remember a real reason far more than statistics.]

Crowded waiting rooms are uncomfortable for everyone and risky for the sick, the elderly and
pregnant women. Virtual queue systems already exist, but they're priced and designed for large
organisations, with tablets, TV screens and monthly per-user fees. Most clinics in the world have
none of that. We wanted something a small clinic could start using in two minutes with the phone
already in the receptionist's pocket.

## What it does

- **Patients** scan a QR code at the entrance, pick a service, and get a number. Their phone shows
  a live ticket: people ahead, an estimated wait range, and who's being served now. They can wait
  outside, at the pharmacy, or at home.
- **Alerts** arrive when their turn is close and when they're called: sound, vibration, a
  notification, and the number read aloud. Six languages are included, with right-to-left Urdu and Arabic.
- **Basic phones are included:** patients can text `JOIN <code>` and get updates by SMS.
- **Staff** press one big **Call next** button. They can run several rooms, filter by service,
  mark no-shows, and see a live waiting list.
- **A waiting-room TV screen** shows the numbers in large type and announces them out loud.
- **Managers** see the last 24 hours: served, average wait, average visit, no-shows and arrivals per hour.

## How we built it

- **Backend:** Python and FastAPI with SQLite. Each queue has a WebSocket room, so every change
  reaches every patient phone, staff console and TV instantly.
- **Learning wait estimate:** a recency-weighted average of real visit times, the spread of recent
  visits for an honest range, and the no-show rate, divided across the rooms open right now. It
  ignores mis-clicks and caps outliers so one mistake can't skew everyone's estimate.
- **Frontend:** React, Vite and Tailwind. The patient ticket is designed to be read at a glance by
  anyone: huge numbers, plain words, six languages, read-aloud.
- **SMS:** optional Twilio integration for joining and alerts.
- **Deployment:** one Docker image, hosted on [Render / Deployxa / your host].

## Challenges we ran into

- **Two staff pressing "Call next" at the same moment** could call the same patient. Every change
  now runs in a serialised database transaction, and a test fires simultaneous calls to prove it.
- **Bad data poisons estimates.** A staff member double-clicking "Call next" taught our first model
  that visits take 1.4 minutes. Visits under 20 seconds are now ignored, and outliers are capped.
- **Privacy on public screens.** The TV and patient links show ticket numbers only; names and phone
  numbers stay in the staff console, masked.
- **Speech in many languages.** Not every phone has an Urdu or Swahili voice, so read-aloud falls back
  to English instead of mispronouncing.

## Accomplishments that we're proud of

- A clinic goes from nothing to a working queue in about two minutes, with no hardware.
- The wait estimate learns from each clinic's own history and shows a range, not a false promise.
- It works for patients with any phone, in their own language.
- 29 automated tests, including concurrency, privacy and security checks.

## What we learned

[Write 2–3 honest sentences in your own words: e.g. how WebSockets keep many screens in sync, why
database transactions matter when two people act at once, or how designing for elderly and
non-English-speaking users changed your choices.]

## What's next for Q-Free

- Appointment slots mixed with walk-ins
- Joining through WhatsApp
- A dashboard for organisations with several branches
- An offline mode for the staff console on unreliable internet

## Built with

python, fastapi, websockets, sqlite, react, vite, tailwindcss, qrcode, twilio, docker

**AI assistance disclosure:** Parts of the code were written with help from Claude (Anthropic) as a
coding assistant.

---

# Demo video script (under 3 minutes)

Record with three windows visible: the patient page on a phone (or a narrow browser window), the
staff console, and the TV display. Use the deployed site or localhost.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:20 | A photo or clip of a crowded waiting room | "In clinics around the world, patients wait for hours in crowded rooms, because if they step outside they lose their turn." |
| 0:20–0:35 | Landing page with the live board | "Q-Free is a free virtual queue any clinic can run from one phone. No app, no hardware." |
| 0:35–1:05 | Phone: scan the poster QR, pick "Lab tests", get L-015 | "A patient scans the QR code at the entrance and gets a number. They can see how many people are ahead and how long it'll take." |
| 1:05–1:20 | Switch the ticket to Urdu, then Arabic | "It works in six languages, including right-to-left Urdu and Arabic." |
| 1:20–1:55 | Staff console: press Call next a few times; the phone counts down, then turns amber | "Staff just press Call next. Every screen updates instantly. When it's close, the phone buzzes; when it's your turn, it tells you exactly where to go." |
| 1:55–2:15 | TV display announcing the number out loud | "The waiting-room screen announces each number out loud." |
| 2:15–2:35 | Staff stats and the wait-time model sentence | "The wait estimate learns from this clinic's real visit times and no-shows, and it ignores mistakes like double-clicks." |
| 2:35–2:50 | The create page and the printed poster | "Any clinic can set this up in two minutes and print the poster. Q-Free: wait anywhere, not in a crowded room." |
