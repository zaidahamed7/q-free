import { useEffect, useState } from "react";
import { Link, LiveBadge, SiteHeader } from "../ui.jsx";
import { api, useLiveQueue } from "../lib.js";

function DemoBoard() {
  const { state, connected } = useLiveQueue("demo");
  const [flash, setFlash] = useState(null);
  const last = state?.counters?.filter((c) => c.serving).sort((a, b) => b.serving.since - a.serving.since)[0];
  useEffect(() => {
    if (last) setFlash(last.serving.label);
  }, [last?.serving?.label]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) {
    return <div className="rounded-2xl bg-board h-[22rem] grid place-items-center text-white/60">Loading the demo clinic…</div>;
  }
  return (
    <div className="rounded-2xl bg-board text-white p-6 sm:p-7 shadow-[0_24px_48px_-24px_rgb(11_28_44/0.6)]" aria-label="Live demo queue">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold">{state.place.name}</p>
        <LiveBadge connected={connected} light />
      </div>
      <p className="mt-6 text-white/60 text-[0.9rem]">Now serving</p>
      {last ? (
        <p key={flash} className="flash-in mt-1 flex items-baseline gap-4 flex-wrap">
          <span className="num led text-[5.5rem] sm:text-[6.5rem]">{last.serving.label}</span>
          <span className="cond text-2xl font-bold">{last.name}</span>
        </p>
      ) : <p className="num led text-[5rem] mt-1">—</p>}
      <ul className="mt-6 grid grid-cols-3 gap-2">
        {state.counters.map((c) => (
          <li key={c.id} className="rounded-lg border border-board-line px-3 py-2">
            <p className="text-white/55 text-[0.8rem]">{c.name}</p>
            <p className="num text-[1.6rem] mt-1 text-white">{c.serving?.label || (c.active ? "Free" : "Closed")}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-white/70 text-[0.92rem]">
        {state.waiting.length} waiting, and a new patient waits about {state.next_eta.low}–{state.next_eta.high} min
      </p>
    </div>
  );
}

export default function Landing() {
  const [health, setHealth] = useState(null);
  useEffect(() => { api.get("/api/health").then(setHealth).catch(() => {}); }, []);

  return (
    <div className="min-h-screen">
      <SiteHeader>
        <a href="#demo" className="text-ink-soft hover:text-ink">Try the demo</a>
        <Link to="/new" className="font-bold underline underline-offset-4">Create a queue</Link>
      </SiteHeader>

      <main className="mx-auto max-w-6xl px-5">
        <section className="grid gap-10 lg:grid-cols-[1.05fr_1fr] items-center pt-10 sm:pt-16 pb-16">
          <div>
            <h1 className="num text-[3.4rem] sm:text-[4.6rem] tracking-tight">
              Wait anywhere, not in a crowded room.
            </h1>
            <p className="mt-6 text-[1.15rem] text-ink-soft max-w-[52ch]">
              Q-Free is a free virtual queue for clinics, hospitals and offices. Patients scan a QR code, get a
              number, and wait wherever they like. Their phone tells them when it’s their turn. No app to install,
              no hardware to buy.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/new" className="rounded-xl bg-act text-white font-bold px-6 py-3 hover:bg-act-dark">Create a free queue</Link>
              <a href="#demo" className="rounded-xl border-2 border-ink font-bold px-6 py-[0.6rem] hover:bg-ink hover:text-white">Try the live demo</a>
            </div>
          </div>
          {health?.demo !== false && <DemoBoard />}
        </section>

        <section aria-labelledby="how-h" className="border-t-2 border-ink pt-10 pb-14">
          <h2 id="how-h" className="cond text-[1.9rem] font-extrabold">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {[
              ["Scan or text", "The patient scans the QR code at the entrance, or texts a short code from any basic phone. They pick a service and get a number."],
              ["Wait anywhere", "Their phone shows their place in line and a wait estimate that learns from how long each visit really takes. They can step outside, buy medicine, or stay home."],
              ["Get called", "When their turn is close, the phone buzzes, chimes and can read the number aloud in their language. Staff just press one button."],
            ].map(([h, p], i) => (
              <li key={h}>
                <span className="num text-[3rem] text-act">{i + 1}</span>
                <h3 className="mt-2 text-xl font-bold">{h}</h3>
                <p className="mt-2 text-ink-soft">{p}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="demo" aria-labelledby="demo-h" className="rounded-2xl bg-white border border-line p-6 sm:p-8 mb-14 scroll-mt-6">
          <h2 id="demo-h" className="cond text-[1.9rem] font-extrabold">Try it in 30 seconds</h2>
          <p className="mt-2 text-ink-soft max-w-[64ch]">
            Sunrise Community Clinic is a live demo with patients arriving all the time. Open the patient page and the
            staff console side by side, press <strong className="text-ink">Call next</strong>, and watch every screen update at once.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <a href="/q/demo" target="_blank" rel="noreferrer" className="rounded-xl border-2 border-ink p-5 hover:bg-page">
              <p className="font-bold text-lg">Patient</p>
              <p className="text-ink-soft text-[0.92rem] mt-1">Join the queue and get a number</p>
            </a>
            <a href="/staff/demo?key=demo" target="_blank" rel="noreferrer" className="rounded-xl border-2 border-ink p-5 hover:bg-page">
              <p className="font-bold text-lg">Staff console</p>
              <p className="text-ink-soft text-[0.92rem] mt-1">Call the next patient, see live stats</p>
            </a>
            <a href="/display/demo" target="_blank" rel="noreferrer" className="rounded-xl border-2 border-ink p-5 hover:bg-page">
              <p className="font-bold text-lg">Waiting-room screen</p>
              <p className="text-ink-soft text-[0.92rem] mt-1">For a TV, with spoken announcements</p>
            </a>
          </div>
        </section>

        <section aria-labelledby="why-h" className="grid gap-8 md:grid-cols-2 pb-16">
          <div>
            <h2 id="why-h" className="cond text-[1.9rem] font-extrabold">Built for the places paid systems skip</h2>
            <p className="mt-3 text-ink-soft max-w-[56ch]">
              Commercial queue systems are built for big hospitals with tablets, TV screens and a monthly budget.
              Most clinics in the world have none of that. Q-Free runs on the receptionist’s phone and works for
              patients with any phone, in their own language.
            </p>
          </div>
          <ul className="grid gap-3 text-[1rem] self-center">
            {[
              "Free and open source, set up in two minutes",
              "Works on slow connections and any browser",
              "Text-message joining and alerts for basic phones",
              "Six languages, with right-to-left support and read-aloud",
              "Wait estimates that learn from each clinic’s own history",
              "No patient names or numbers ever shown on public screens",
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <svg aria-hidden="true" className="mt-1 shrink-0 text-act" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
                {x}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-5 py-8 border-t border-line text-[0.85rem] text-ink-soft">
        Q-Free is open source under the MIT licence. Made for GenHacks 2026.
      </footer>
    </div>
  );
}
