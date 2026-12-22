import { useEffect, useState } from "react";
import { Logo, NotFound } from "../ui.jsx";
import { api, navigate, store, useLiveQueue } from "../lib.js";
import { LANGS, guessLang, isRtl, t } from "../i18n.js";

export function LangPicker({ lang, setLang, light = false }) {
  return (
    <div role="group" aria-label={t(lang, "language")} className="flex flex-wrap gap-1.5">
      {LANGS.map((l) => (
        <button key={l.code} type="button" lang={l.code} aria-pressed={lang === l.code}
                onClick={() => { setLang(l.code); store.set("qfree.lang", l.code); }}
                className={`rounded-full px-3 py-1 text-[0.9rem] border ${
                  lang === l.code ? "bg-ink text-white border-ink"
                    : light ? "border-white/30 text-white/80" : "bg-white border-line hover:border-ink"}`}>
          {l.name}
        </button>
      ))}
    </div>
  );
}

export default function Join({ slug }) {
  const { state, error } = useLiveQueue(slug);
  const [lang, setLang] = useState(store.get("qfree.lang") || guessLang());
  const [service, setService] = useState(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const existing = store.get(`qfree.ticket.${slug}`);
  const [old, setOld] = useState(null);

  useEffect(() => {
    if (existing) api.get(`/api/tickets/${existing}`).then((tk) => ["waiting", "called"].includes(tk.status) && setOld(tk)).catch(() => {});
  }, [existing]);
  useEffect(() => {
    if (state && service == null) setService(state.place.services[0]?.id ?? null);
  }, [state, service]);

  if (error && !state) return <NotFound message={error} />;
  if (!state) return <div className="min-h-screen grid place-items-center text-ink-soft">Loading…</div>;

  const dir = isRtl(lang) ? "rtl" : "ltr";
  const waitingN = state.waiting.length;

  async function join(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const tk = await api.post(`/api/places/${slug}/join`, { service_id: service, name, phone: phone || null, lang });
      store.set(`qfree.ticket.${slug}`, tk.id);
      navigate(`/t/${tk.id}`);
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  }

  return (
    <div dir={dir} lang={lang} className="min-h-screen">
      <main className="mx-auto max-w-md px-5 pt-5 pb-14">
        <div className="flex items-center justify-between gap-3" dir="ltr"><Logo small /></div>
        <div className="mt-5"><LangPicker lang={lang} setLang={setLang} /></div>

        <h1 className="num text-[2.6rem] mt-8">{t(lang, "join_title", { place: state.place.name })}</h1>
        <p className="mt-3 text-ink-soft">
          {waitingN === 1 ? t(lang, "waiting_1") : t(lang, "waiting_n", { n: waitingN })},{" "}
          {t(lang, "about_min", { low: state.next_eta.low, high: state.next_eta.high })}
        </p>

        {old && (
          <a href={`/t/${old.id}`} onClick={(e) => { e.preventDefault(); navigate(`/t/${old.id}`); }}
             className="mt-6 flex items-center justify-between gap-3 rounded-xl bg-amber-tint border-2 border-amber px-4 py-3">
            <span>{t(lang, "your_number")}</span>
            <span className="num text-[2rem]" dir="ltr">{old.label}</span>
          </a>
        )}

        {!state.place.open ? (
          <p role="alert" className="mt-8 rounded-xl bg-white border-2 border-miss p-4 font-bold">{t(lang, "closed")}</p>
        ) : (
          <form onSubmit={join} className="mt-8 space-y-6">
            {state.place.services.length > 1 && (
              <fieldset>
                <legend className="font-bold">{t(lang, "what_for")}</legend>
                <div className="mt-3 grid gap-2">
                  {state.place.services.map((s) => (
                    <label key={s.id}
                           className={`flex items-center gap-3 rounded-xl border-2 bg-white px-4 py-3 cursor-pointer ${service === s.id ? "border-ink" : "border-line"}`}>
                      <input type="radio" name="service" value={s.id} checked={service === s.id}
                             onChange={() => setService(s.id)} className="size-5 accent-[#0F2533]" />
                      <span className="font-bold flex-1" dir="auto">{s.name}</span>
                      <span className="num text-xl text-ink-soft" dir="ltr">{s.prefix}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div>
              <label htmlFor="nm" className="font-bold block">{t(lang, "your_name")}</label>
              <p className="text-ink-soft text-[0.9rem]">{t(lang, "name_help")}</p>
              <input id="nm" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name"
                     className="mt-2 w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-lg focus:border-ink outline-none" />
            </div>
            <div>
              <label htmlFor="ph" className="font-bold block">{t(lang, "phone")}</label>
              <p className="text-ink-soft text-[0.9rem]">{t(lang, "phone_help")}</p>
              <input id="ph" type="tel" inputMode="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)}
                     placeholder="+92 300 1234567" autoComplete="tel"
                     className="mt-2 w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-lg focus:border-ink outline-none" />
            </div>
            {err && <p role="alert" className="text-miss font-bold">{err}</p>}
            <button type="submit" disabled={busy}
                    className="w-full rounded-2xl bg-act text-white text-xl font-extrabold py-4 hover:bg-act-dark disabled:opacity-60">
              {busy ? "…" : t(lang, "get_number")}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
