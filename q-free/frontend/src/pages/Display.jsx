import { useEffect, useState } from "react";
import { LiveBadge, Logo, NotFound, QR } from "../ui.jsx";
import { chime, say, spoken, useLiveQueue } from "../lib.js";
import { t } from "../i18n.js";

export default function Display({ slug }) {
  const params = new URLSearchParams(window.location.search);
  const lang = params.get("lang") || "en";
  const [sound, setSound] = useState(false);
  const [latest, setLatest] = useState(null);
  const [clock, setClock] = useState(new Date());

  const { state, error, connected } = useLiveQueue(slug, (ev) => {
    if (ev.type !== "called") return;
    setLatest({ label: ev.label, counter: ev.counter, at: Date.now() });
    if (sound) {
      chime();
      setTimeout(() => say(t, lang, "say_called", { label: spoken(ev.label), counter: ev.counter }), 900);
    }
  });

  useEffect(() => { const i = setInterval(() => setClock(new Date()), 15000); return () => clearInterval(i); }, []);

  // Before any announcement this session, show whoever was called most recently.
  const fallback = state?.counters?.filter((c) => c.serving).sort((a, b) => b.serving.since - a.serving.since)[0];
  const big = latest || (fallback && { label: fallback.serving.label, counter: fallback.name });

  if (error && !state) return <NotFound message={error} />;
  if (!state) return <div className="min-h-screen bg-board text-white/60 grid place-items-center">Loading…</div>;

  const joinUrl = `${window.location.origin}/q/${slug}`;

  return (
    <div className="min-h-screen bg-board text-white flex flex-col">
      <header className="px-8 pt-6 flex items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <Logo light />
          <p className="text-2xl font-bold">{state.place.name}</p>
        </div>
        <div className="flex items-center gap-6">
          <LiveBadge connected={connected} light />
          <p className="num text-[2.2rem] text-white/80">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        </div>
      </header>

      <main className="flex-1 grid gap-8 px-8 py-6 lg:grid-cols-[1.6fr_1fr]">
        <section aria-live="assertive" className="rounded-3xl border border-board-line p-8 flex flex-col justify-center">
          <p className="text-2xl text-white/60">{t(lang, "now_serving")}</p>
          {big ? (
            <div key={`${big.label}-${latest?.at}`} className="flash-in">
              <p className="num led text-[11rem] xl:text-[14rem] mt-2">{big.label}</p>
              <p className="cond text-[3rem] font-extrabold mt-2">{big.counter}</p>
            </div>
          ) : (
            <p className="num text-[6rem] text-white/40 mt-2">Opening soon</p>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <section className="rounded-3xl border border-board-line p-6">
            <h2 className="text-white/60 text-lg">Counters</h2>
            <ul className="mt-3 divide-y divide-board-line">
              {state.counters.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between py-2.5">
                  <span className="text-xl">{c.name}</span>
                  <span className={`num text-[2.6rem] ${c.serving ? "text-white" : "text-white/35"}`}>
                    {c.serving?.label || (c.active ? "Free" : "Closed")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-3xl border border-board-line p-6">
            <h2 className="text-white/60 text-lg">Next up</h2>
            <ol className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
              {state.waiting.slice(0, 8).map((w) => <li key={w.label} className="num text-[2.2rem]">{w.label}</li>)}
              {state.waiting.length === 0 && <li className="text-xl text-white/50">Nobody waiting</li>}
            </ol>
          </section>
          <section className="rounded-3xl bg-white text-ink p-5 flex items-center gap-5">
            <QR value={joinUrl} size={128} label="Scan to join the queue" />
            <div>
              <p className="cond text-2xl font-extrabold">Scan to join</p>
              <p className="mt-1 text-ink-soft">Get your number on your phone and wait anywhere.</p>
              <p className="mt-2 font-bold">
                {state.waiting.length ? `${state.waiting.length} waiting, about ${state.next_eta.low}–${state.next_eta.high} min` : "No wait right now"}
              </p>
            </div>
          </section>
        </div>
      </main>

      {!sound && (
        <button onClick={() => { setSound(true); chime(); }}
                className="fixed bottom-6 right-6 rounded-2xl bg-amber text-board font-extrabold text-lg px-6 py-4 shadow-lg">
          Turn on sound announcements
        </button>
      )}
    </div>
  );
}
