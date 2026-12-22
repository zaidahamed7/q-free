import { useEffect, useRef, useState } from "react";
import { Link, LiveBadge, Logo, NotFound } from "../ui.jsx";
import { api, askNotify, buzz, chime, notify, say, spoken, store, useLiveQueue } from "../lib.js";
import { isRtl, t } from "../i18n.js";
import { LangPicker } from "./Join.jsx";

const CLOSE_AT = 2; // "your turn is close" when this many or fewer are ahead

function Notches() {
  return (
    <>
      <span aria-hidden="true" className="absolute -left-3.5 -top-3.5 size-7 rounded-full bg-page" />
      <span aria-hidden="true" className="absolute -right-3.5 -top-3.5 size-7 rounded-full bg-page" />
    </>
  );
}

export default function Ticket({ id }) {
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");
  const [lang, setLang] = useState(store.get("qfree.lang") || null);
  const [alerts, setAlerts] = useState(typeof Notification !== "undefined" && Notification.permission === "granted");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const fired = useRef(store.get(`qfree.fired.${id}`, {}));
  const slug = ticket?.place?.slug;
  const { state, connected } = useLiveQueue(slug);

  const refresh = () => api.get(`/api/tickets/${id}`).then(setTicket).catch((e) => setError(e.message));
  useEffect(() => { refresh(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every live update may move us forward: re-read our ticket (the server is the source of truth).
  useEffect(() => { if (state) refresh(); }, [state?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const L = lang || ticket?.lang || "en";

  // Alerts: fire once per milestone, even across page reloads.
  useEffect(() => {
    if (!ticket) return;
    const mark = (k) => { fired.current = { ...fired.current, [k]: true }; store.set(`qfree.fired.${id}`, fired.current); };
    if (ticket.status === "called" && !fired.current[`called-${ticket.called_at}`]) {
      mark(`called-${ticket.called_at}`);
      chime(); buzz();
      notify(t(L, "your_turn"), t(L, "go_to", { counter: ticket.counter }));
      setTimeout(() => say(t, L, "say_called", { label: spoken(ticket.label), counter: ticket.counter }), 700);
    } else if (ticket.status === "waiting" && ticket.ahead <= CLOSE_AT && !fired.current.close) {
      mark("close");
      chime(); buzz();
      notify(t(L, "close"), `${ticket.label}`);
    }
  }, [ticket?.status, ticket?.ahead, ticket?.called_at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !ticket) return <NotFound message={error} />;
  if (!ticket) return <div className="min-h-screen grid place-items-center text-ink-soft">Loading…</div>;

  const dir = isRtl(L) ? "rtl" : "ltr";
  const s = ticket.status;
  const close = s === "waiting" && ticket.ahead > 0 && ticket.ahead <= CLOSE_AT;
  const next = s === "waiting" && ticket.ahead === 0;
  const serving = state?.counters?.filter((c) => c.serving) || [];

  async function leave() {
    try { setTicket(await api.post(`/api/tickets/${id}/cancel`)); } catch (e) { setError(e.message); }
  }

  if (s === "called") {
    return (
      <div dir={dir} lang={L} className="min-h-screen bg-amber text-ink flex flex-col">
        <main className="flex-1 mx-auto w-full max-w-md px-5 py-10 flex flex-col justify-center text-center">
          <p className="text-2xl font-bold">{t(L, "your_turn")}</p>
          <p className="num text-[7.5rem] sm:text-[9rem] mt-2" dir="ltr">{ticket.label}</p>
          <p className="ring mx-auto mt-6 rounded-2xl bg-ink text-white px-6 py-4 text-2xl font-extrabold">
            {t(L, "go_to", { counter: ticket.counter })}
          </p>
          <button onClick={() => say(t, L, "say_called", { label: spoken(ticket.label), counter: ticket.counter })}
                  className="mt-8 mx-auto underline underline-offset-4 font-bold">{t(L, "read_aloud")}</button>
        </main>
      </div>
    );
  }

  return (
    <div dir={dir} lang={L} className="min-h-screen">
      <main className="mx-auto max-w-md px-5 pt-5 pb-14">
        <div className="flex items-center justify-between gap-3" dir="ltr">
          <Logo small />
          {s === "waiting" && <LiveBadge connected={connected} live={t(L, "live")} reconnecting={t(L, "reconnecting")} />}
        </div>
        <div className="mt-4"><LangPicker lang={L} setLang={setLang} /></div>

        {/* The ticket stub */}
        <section aria-label={t(L, "your_number")}
                 className={`mt-7 rounded-3xl bg-white shadow-[0_18px_40px_-24px_rgb(15_37_51/0.45)] ${close || next ? "ring" : ""}`}>
          <div className="px-6 pt-6 pb-5">
            <p className="text-ink-soft">{ticket.place.name}</p>
            <p className="mt-1 font-bold" dir="auto">{ticket.service}</p>
            <p className="mt-5 text-ink-soft text-[0.95rem]">{t(L, "your_number")}</p>
            <p className="num text-[6.5rem] sm:text-[7.5rem] mt-1" dir="ltr">{ticket.label}</p>
          </div>
          <div className="relative perf px-6 pt-6 pb-6">
            <Notches />
            {s === "waiting" && (
              <>
                <p className="text-xl font-extrabold">
                  {next ? t(L, "next") : ticket.ahead === 1 ? t(L, "ahead_1") : t(L, "ahead_n", { n: ticket.ahead })}
                </p>
                {!next && (
                  <div className="mt-4">
                    <p className="text-ink-soft text-[0.95rem]">{t(L, "estimate")}</p>
                    <p className="mt-1" dir="ltr">
                      <span className="num text-[3rem]">{ticket.eta.low}–{ticket.eta.high}</span>
                      <span className="ms-2 text-lg font-bold">{t(L, "min")}</span>
                    </p>
                    {state?.model?.confidence === "learning" && <p className="text-ink-soft text-[0.85rem] mt-1">{t(L, "learning")}</p>}
                  </div>
                )}
              </>
            )}
            {s === "done" && <p className="text-xl font-extrabold">{t(L, "done")}</p>}
            {s === "cancelled" && <p className="text-xl font-extrabold">{t(L, "left")}</p>}
            {s === "no_show" && <p className="text-xl font-extrabold text-miss">{t(L, "missed")}</p>}
          </div>
        </section>

        {(close || next) && (
          <p role="status" className="mt-5 rounded-xl bg-amber-tint border-2 border-amber px-4 py-3 font-bold">{t(L, "close")}</p>
        )}

        {s === "waiting" && (
          <>
            {!close && !next && <p className="mt-5 text-ink-soft">{t(L, "wait_anywhere")}</p>}

            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" disabled={alerts}
                      onClick={async () => { setAlerts((await askNotify()) === "granted"); chime(); }}
                      className="rounded-xl bg-ink text-white font-bold px-4 py-2.5 disabled:bg-white disabled:text-act disabled:border-2 disabled:border-act">
                {alerts ? t(L, "alerts_enabled") : t(L, "alerts_on")}
              </button>
              <button type="button"
                      onClick={() => say(t, L, "say_waiting", { label: spoken(ticket.label), n: ticket.ahead })}
                      className="rounded-xl border-2 border-ink font-bold px-4 py-2">{t(L, "read_aloud")}</button>
            </div>

            {serving.length > 0 && (
              <section className="mt-8">
                <h2 className="font-bold">{t(L, "now_serving")}</h2>
                <ul className="mt-3 grid grid-cols-3 gap-2" dir="ltr">
                  {serving.map((c) => (
                    <li key={c.id} className="rounded-xl bg-white border border-line px-3 py-2">
                      <p className="text-ink-soft text-[0.8rem]">{c.name}</p>
                      <p className="num text-[1.7rem] mt-1">{c.serving.label}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="mt-10">
              {!confirmLeave ? (
                <button type="button" onClick={() => setConfirmLeave(true)} className="text-ink-soft underline underline-offset-4">
                  {t(L, "leave")}
                </button>
              ) : (
                <div className="rounded-xl bg-white border border-line p-4">
                  <p className="font-bold">{t(L, "leave_sure")}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={leave} className="rounded-xl border-2 border-miss text-miss font-bold px-4 py-2">{t(L, "yes_leave")}</button>
                    <button onClick={() => setConfirmLeave(false)} className="rounded-xl bg-ink text-white font-bold px-4 py-2">{t(L, "keep")}</button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {["done", "cancelled", "no_show"].includes(s) && (
          <Link to={`/q/${ticket.place.slug}`} className="mt-6 inline-block rounded-xl bg-act text-white font-bold px-5 py-3">
            {t(L, "get_new")}
          </Link>
        )}
      </main>
    </div>
  );
}
