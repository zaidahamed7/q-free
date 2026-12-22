import { useState } from "react";
import { Button, CopyLink, Link, QR, SiteHeader } from "../ui.jsx";
import { api, store } from "../lib.js";

const KINDS = [
  ["clinic", "Clinic or doctor’s office"],
  ["hospital", "Hospital department"],
  ["pharmacy", "Pharmacy"],
  ["government", "Government office"],
  ["bank", "Bank"],
  ["other", "Something else"],
];

export default function Create() {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("clinic");
  const [services, setServices] = useState(["General doctor", ""]);
  const [counters, setCounters] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api.post("/api/places", { name, kind, services: services.filter((s) => s.trim()), counters });
      // Links are built from this browser's address, so they work wherever the app is hosted.
      const base = window.location.origin;
      r.links = {
        join: `${base}/q/${r.slug}`, staff: `${base}/staff/${r.slug}?key=${r.staff_key}`,
        display: `${base}/display/${r.slug}`, poster: `${base}/poster/${r.slug}`,
      };
      store.set(`qfree.key.${r.slug}`, r.staff_key);
      store.set("qfree.places", [...store.get("qfree.places", []), { slug: r.slug, name: r.name }]);
      setMade(r);
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (made) {
    return (
      <div className="min-h-screen">
        <SiteHeader />
        <main className="mx-auto max-w-4xl px-5 pt-8 pb-16">
          <h1 className="num text-[3rem] sm:text-[3.6rem]">{made.name} is ready</h1>
          <p className="mt-3 text-ink-soft max-w-[60ch]">Print the poster for your entrance, open the staff console on your phone, and you’re running.</p>

          <div className="mt-8 grid gap-8 md:grid-cols-[1fr_220px] items-start">
            <div className="space-y-7">
              <section className="rounded-2xl border-2 border-miss/70 bg-white p-5">
                <h2 className="font-bold text-lg">Your staff link</h2>
                <p className="text-ink-soft text-[0.92rem] mt-1 mb-3">
                  Anyone with this link can run your queue. Save it somewhere safe and share it only with your staff.
                </p>
                <CopyLink url={made.links.staff} label="Staff link" />
                <a href={made.links.staff} className="mt-4 inline-block rounded-xl bg-act text-white font-bold px-5 py-2.5 hover:bg-act-dark">
                  Open the staff console
                </a>
              </section>
              <section>
                <h2 className="font-bold text-lg">Patient link</h2>
                <p className="text-ink-soft text-[0.92rem] mt-1 mb-3">This is what the QR code opens. Share it on WhatsApp or your website too.</p>
                <CopyLink url={made.links.join} label="Patient link" />
              </section>
              <section>
                <h2 className="font-bold text-lg">Waiting-room screen</h2>
                <p className="text-ink-soft text-[0.92rem] mt-1 mb-3">Open this on any TV or laptop in the waiting area. It announces each number out loud.</p>
                <CopyLink url={made.links.display} label="Display link" />
              </section>
            </div>
            <aside className="rounded-2xl bg-white border border-line p-4 text-center">
              <QR value={made.links.join} size={188} label="QR code that opens the patient link" />
              <a href={made.links.poster} target="_blank" rel="noreferrer"
                 className="mt-3 block rounded-xl border-2 border-ink font-bold py-2 hover:bg-ink hover:text-white">
                Print the poster
              </a>
            </aside>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 pt-8 pb-16">
        <h1 className="num text-[3rem] sm:text-[3.6rem]">Create your queue</h1>
        <p className="mt-3 text-ink-soft">Free, takes two minutes, no account needed.</p>

        <form onSubmit={submit} className="mt-8 space-y-7">
          <div>
            <label htmlFor="name" className="font-bold block">Name of your place</label>
            <input id="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
                   placeholder="City Health Clinic"
                   className="mt-2 w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-lg focus:border-ink outline-none" />
          </div>

          <div>
            <label htmlFor="kind" className="font-bold block">What kind of place is it?</label>
            <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}
                    className="mt-2 w-full rounded-xl border-2 border-line bg-white px-4 py-3 focus:border-ink outline-none">
              {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          <fieldset>
            <legend className="font-bold">Services patients can choose</legend>
            <p className="text-ink-soft text-[0.92rem]">Each gets its own letter, like G-012 or P-004. Up to six.</p>
            <div className="mt-3 space-y-2">
              {services.map((s, i) => (
                <div key={i} className="flex gap-2">
                  <input value={s} maxLength={40} aria-label={`Service ${i + 1}`}
                         placeholder={["General doctor", "Pharmacy", "Lab tests", "Vaccination", "Dental", "Payments"][i]}
                         onChange={(e) => setServices(services.map((x, j) => (j === i ? e.target.value : x)))}
                         className="flex-1 rounded-xl border-2 border-line bg-white px-4 py-2.5 focus:border-ink outline-none" />
                  {services.length > 1 && (
                    <button type="button" aria-label={`Remove service ${i + 1}`}
                            onClick={() => setServices(services.filter((_, j) => j !== i))}
                            className="rounded-xl px-3 text-ink-soft hover:text-miss hover:bg-white">Remove</button>
                  )}
                </div>
              ))}
            </div>
            {services.length < 6 && (
              <button type="button" onClick={() => setServices([...services, ""])}
                      className="mt-2 font-bold underline underline-offset-4">Add a service</button>
            )}
          </fieldset>

          <div>
            <label htmlFor="counters" className="font-bold block">
              How many {["clinic", "hospital"].includes(kind) ? "rooms" : "counters"} serve patients?
            </label>
            <div className="mt-2 inline-flex items-center rounded-xl border-2 border-line bg-white">
              <button type="button" aria-label="Fewer" onClick={() => setCounters(Math.max(1, counters - 1))} className="px-4 py-2 text-xl font-bold">−</button>
              <input id="counters" type="number" min={1} max={20} value={counters}
                     onChange={(e) => setCounters(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                     className="w-14 text-center text-lg font-bold bg-transparent outline-none" />
              <button type="button" aria-label="More" onClick={() => setCounters(Math.min(20, counters + 1))} className="px-4 py-2 text-xl font-bold">+</button>
            </div>
          </div>

          {error && <p role="alert" className="text-miss font-bold">{error}</p>}
          <Button type="submit" disabled={busy} className="text-lg px-7 py-3">{busy ? "Creating…" : "Create my queue"}</Button>
        </form>
        <p className="mt-10 text-ink-soft text-[0.9rem]">
          Just looking? <Link to="/#demo" className="underline underline-offset-4">Try the live demo</Link> instead.
        </p>
      </main>
    </div>
  );
}
