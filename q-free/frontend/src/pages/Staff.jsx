import { useCallback, useEffect, useState } from "react";
import { Button, CopyLink, Link, LiveBadge, Logo, NotFound, QR } from "../ui.jsx";
import { api, store, useLiveQueue } from "../lib.js";

function Stat({ label, value, unit }) {
  return (
    <div>
      <p className="text-ink-soft text-[0.85rem]">{label}</p>
      <p className="mt-0.5"><span className="num text-[2.2rem]">{value ?? "–"}</span>{unit && value != null && <span className="ms-1 font-bold">{unit}</span>}</p>
    </div>
  );
}

function HourBars({ data }) {
  const max = Math.max(1, ...data);
  const last12 = data.slice(-12);
  return (
    <figure>
      <figcaption className="text-ink-soft text-[0.85rem]">Patients joining, last 12 hours (oldest on the left)</figcaption>
      <div className="mt-2 flex items-end gap-1 h-20" role="img" aria-label={`Joins per hour: ${last12.join(", ")}`}>
        {last12.map((n, i) => (
          <div key={i} className="flex-1 rounded-t bg-act/80" style={{ height: `${Math.max(4, (n / max) * 100)}%` }} title={`${n} joined`} />
        ))}
      </div>
    </figure>
  );
}

export default function Staff({ slug }) {
  const urlKey = new URLSearchParams(window.location.search).get("key");
  const key = urlKey || store.get(`qfree.key.${slug}`);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [counterId, setCounterId] = useState(store.get(`qfree.counter.${slug}`));
  const [filter, setFilter] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [showShare, setShowShare] = useState(false);

  const load = useCallback(
    () => api.get(`/api/places/${slug}/staff`, key).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)),
    [slug, key],
  );
  const { state, connected } = useLiveQueue(key ? slug : null);
  useEffect(() => { if (urlKey) store.set(`qfree.key.${slug}`, urlKey); }, [slug, urlKey]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (state) load(); }, [state?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const counters = data?.counters || [];
  const mine = counters.find((c) => c.id === counterId) || counters[0];

  const act = useCallback(async (path, body) => {
    if (!mine) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await api.post(`/api/places/${slug}/counters/${mine.id}/${path}`, body, key);
      if (path === "next") setNotice(r.called ? `Called ${r.called.label} to ${r.called.counter}` : "Nobody is waiting.");
      await load();
    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
    }
  }, [mine, slug, key, load]);

  // Keyboard: N = call next, D = done
  useEffect(() => {
    const on = (e) => {
      if (e.target.closest("input, textarea, select")) return;
      if (e.key === "n" || e.key === "N") act("next", { service_ids: filter.length ? filter : null });
      if (e.key === "d" || e.key === "D") act("done");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [act, filter]);

  if (!key) return <NotFound message="This staff console needs the staff link you got when you created the queue." />;
  if (error && !data) return <NotFound message={error} />;
  if (!data) return <div className="min-h-screen grid place-items-center text-ink-soft">Loading…</div>;

  const st = data.stats, m = data.model;
  const base = window.location.origin;

  return (
    <div className="min-h-screen">
      <header className="bg-ink text-white">
        <div className="mx-auto max-w-6xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/" aria-label="Q-Free home"><Logo light small /></Link>
            <h1 className="font-bold truncate">{data.place.name}</h1>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <LiveBadge connected={connected} light />
            <button onClick={() => setShowShare(!showShare)} aria-expanded={showShare}
                    className="rounded-lg border border-white/40 px-3 py-1.5 text-[0.9rem] hover:bg-white/10">Share and print</button>
            <button onClick={async () => { await api.post(`/api/places/${slug}/open`, { value: !data.place.open }, key); load(); }}
                    className={`rounded-lg px-3 py-1.5 text-[0.9rem] font-bold ${data.place.open ? "bg-act" : "bg-miss"}`}>
              {data.place.open ? "Open: taking new patients" : "Closed to new patients"}
            </button>
          </div>
        </div>
      </header>

      {showShare && (
        <section className="bg-white border-b border-line">
          <div className="mx-auto max-w-6xl px-5 py-5 grid gap-5 md:grid-cols-[1fr_1fr_auto] items-start">
            <div><p className="font-bold mb-2">Patient link</p><CopyLink url={`${base}/q/${slug}`} label="Patient link" /></div>
            <div><p className="font-bold mb-2">Waiting-room screen</p><CopyLink url={`${base}/display/${slug}`} label="Display link" /></div>
            <div className="flex items-center gap-3">
              <QR value={`${base}/q/${slug}`} size={92} />
              <a href={`/poster/${slug}`} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4">Print poster</a>
            </div>
          </div>
        </section>
      )}

      <main className="mx-auto max-w-6xl px-5 py-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {/* Which counter am I? */}
          <div role="tablist" aria-label="Your counter" className="flex flex-wrap gap-2">
            {counters.map((c) => (
              <button key={c.id} role="tab" aria-selected={mine?.id === c.id}
                      onClick={() => { setCounterId(c.id); store.set(`qfree.counter.${slug}`, c.id); }}
                      className={`rounded-xl px-4 py-2 font-bold border-2 ${mine?.id === c.id ? "bg-ink text-white border-ink" : "bg-white border-line"} ${!c.active ? "opacity-60" : ""}`}>
                {c.name}{!c.active && " (closed)"}
              </button>
            ))}
            <button onClick={async () => { await api.post(`/api/places/${slug}/counters`, {}, key); load(); }}
                    className="rounded-xl px-4 py-2 font-bold text-ink-soft hover:text-ink">Add one</button>
          </div>

          {/* Serving card */}
          {mine && (
            <section aria-label={`${mine.name} controls`} className="mt-5 rounded-3xl bg-white border border-line p-6 sm:p-8">
              <p className="text-ink-soft">{mine.name} is serving</p>
              <p className={`num mt-1 ${mine.serving ? "text-[6rem]" : "text-[3.2rem] text-ink-soft"}`}>
                {mine.serving?.label || "Nobody yet"}
              </p>
              {mine.serving && <p className="font-bold">{mine.serving.service}</p>}

              <div className="mt-7 flex flex-wrap gap-3">
                <Button onClick={() => act("next", { service_ids: filter.length ? filter : null })} disabled={busy}
                        className="text-xl px-8 py-4 rounded-2xl">
                  Call next
                </Button>
                {mine.serving && (
                  <>
                    <Button kind="outline" onClick={() => act("done")} disabled={busy} className="py-4">Done</Button>
                    <Button kind="outline" onClick={() => act("recall")} disabled={busy} className="py-4">Call again</Button>
                    <Button kind="danger" onClick={() => act("no-show")} disabled={busy} className="py-4">Didn’t show up</Button>
                  </>
                )}
              </div>
              <p role="status" className="mt-4 min-h-6 font-bold text-act">{notice}</p>

              {data.place.services.length > 1 && (
                <fieldset className="mt-4 border-t border-line pt-4">
                  <legend className="sr-only">Which services this counter calls</legend>
                  <p className="text-ink-soft text-[0.9rem]">Call only:</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {data.place.services.map((s) => (
                      <label key={s.id} className="inline-flex items-center gap-2">
                        <input type="checkbox" className="size-4 accent-[#0F2533]" checked={filter.includes(s.id)}
                               onChange={(e) => setFilter(e.target.checked ? [...filter, s.id] : filter.filter((x) => x !== s.id))} />
                        {s.name} <span className="text-ink-soft">({s.prefix})</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-ink-soft text-[0.85rem]">Nothing ticked calls everyone in order. Shortcuts: N calls next, D marks done.</p>
                </fieldset>
              )}
              <button className="mt-5 text-[0.9rem] text-ink-soft underline underline-offset-4"
                      onClick={async () => { await api.post(`/api/places/${slug}/counters/${mine.id}/active`, { value: !mine.active }, key); load(); }}>
                {mine.active ? `Close ${mine.name}` : `Reopen ${mine.name}`}
              </button>
            </section>
          )}

          {/* Stats */}
          <section aria-labelledby="stats-h" className="mt-8">
            <h2 id="stats-h" className="cond text-xl font-extrabold">Last 24 hours</h2>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-5">
              <Stat label="Served" value={st.served} />
              <Stat label="Average wait" value={st.avg_wait_min} unit="min" />
              <Stat label="Average visit" value={st.avg_service_min} unit="min" />
              <Stat label="Didn’t show up" value={st.no_shows} />
            </div>
            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <HourBars data={st.joins_by_hour} />
              <div className="text-[0.92rem]">
                <p className="text-ink-soft text-[0.85rem]">Wait-time model</p>
                <p className="mt-1">
                  Learned from <strong>{m.samples}</strong> visits. A visit takes about <strong>{m.mean_min.toFixed(1)} min</strong>{" "}
                  (most between {m.low_min.toFixed(1)} and {m.high_min.toFixed(1)}), and{" "}
                  <strong>{Math.round(m.no_show_rate * 100)}%</strong> of patients don’t show up.
                </p>
                <p className="mt-1 text-ink-soft">
                  {m.confidence === "learning" ? "Still learning: estimates improve after a few more visits."
                    : "Patients see a range built from this, divided across open counters."}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Waiting list */}
        <aside aria-labelledby="wait-h" className="min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="wait-h" className="cond text-xl font-extrabold">Waiting</h2>
            <p className="text-ink-soft text-[0.9rem]">{st.waiting_now} people{st.waiting_now ? `, longest ${Math.round(st.longest_wait_min)} min` : ""}</p>
          </div>
          {data.waiting.length === 0 ? (
            <p className="mt-4 rounded-xl bg-white border border-line p-4 text-ink-soft">Nobody is waiting. New patients appear here instantly.</p>
          ) : (
            <ol className="mt-3 divide-y divide-line rounded-2xl bg-white border border-line">
              {data.waiting.map((w, i) => (
                <li key={w.label} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-5 text-ink-soft text-[0.85rem] tabular-nums">{i + 1}</span>
                  <span className="num text-[1.6rem] w-24">{w.label}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate font-bold">{w.name || "No name"}</span>
                    <span className="block text-[0.82rem] text-ink-soft truncate">
                      {w.service}{w.source === "sms" ? ", joined by text" : ""}{w.phone ? `, ${w.phone}` : ""}
                    </span>
                  </span>
                  <span className="text-[0.85rem] text-ink-soft tabular-nums">{Math.round(w.waited_min)} min</span>
                </li>
              ))}
            </ol>
          )}
          <h3 className="mt-8 font-bold">All counters</h3>
          <ul className="mt-2 space-y-1.5">
            {counters.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 text-[0.95rem]">
                <span className={c.active ? "" : "text-ink-soft"}>{c.name}</span>
                <span className="font-bold">{c.serving?.label || (c.active ? "Free" : "Closed")}</span>
              </li>
            ))}
          </ul>
        </aside>
      </main>
    </div>
  );
}
