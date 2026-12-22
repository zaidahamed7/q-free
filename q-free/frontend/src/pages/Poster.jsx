import { useEffect, useState } from "react";
import { Logo, NotFound, QR } from "../ui.jsx";
import { api } from "../lib.js";

// "Scan to get your number" in the six supported languages
const LINES = [
  ["en", "Scan to get your number"],
  ["ur", "اپنا نمبر لینے کے لیے اسکین کریں"],
  ["ar", "امسح الرمز للحصول على رقمك"],
  ["es", "Escanee para obtener su número"],
  ["fr", "Scannez pour obtenir votre numéro"],
  ["sw", "Changanua upate namba yako"],
];

export default function Poster({ slug }) {
  const [place, setPlace] = useState(null);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/api/places/${slug}`).then(setPlace).catch((e) => setError(e.message));
    api.get("/api/health").then(setHealth).catch(() => {});
  }, [slug]);

  if (error) return <NotFound message={error} />;
  if (!place) return <div className="min-h-screen grid place-items-center text-ink-soft">Loading…</div>;
  const url = `${window.location.origin}/q/${slug}`;

  return (
    <div className="min-h-screen bg-white">
      <div className="no-print bg-ink text-white px-5 py-3 flex items-center justify-between">
        <p>Print this and put it at your entrance. A4 or Letter both work.</p>
        <button onClick={() => window.print()} className="rounded-lg bg-amber text-ink font-bold px-4 py-2">Print poster</button>
      </div>
      <main className="mx-auto max-w-[190mm] px-8 py-10 text-center">
        <p className="text-2xl font-bold">{place.place.name}</p>
        <h1 className="num text-[4.6rem] mt-4">No need to wait in line</h1>
        <div className="mt-8 mx-auto w-fit rounded-3xl border-4 border-ink p-4">
          <QR value={url} size={300} label="Scan to join the queue" />
        </div>
        <ul className="mt-8 space-y-1.5">
          {LINES.map(([lang, line]) => (
            <li key={lang} lang={lang} dir={["ur", "ar"].includes(lang) ? "rtl" : "ltr"}
                className={lang === "en" ? "text-3xl font-extrabold" : "text-xl"}>{line}</li>
          ))}
        </ul>
        <p className="mt-8 text-lg">Or open <strong className="break-all">{url}</strong></p>
        {health?.sms_number && (
          <p className="mt-4 text-xl rounded-2xl bg-amber-tint border-2 border-amber px-5 py-3 inline-block">
            No smartphone? Text <strong>JOIN {slug}</strong> to <strong>{health.sms_number}</strong>
          </p>
        )}
        <div className="mt-10 flex justify-center opacity-70"><Logo small /></div>
      </main>
    </div>
  );
}
