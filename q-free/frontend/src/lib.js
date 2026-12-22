import { useEffect, useRef, useState } from "react";

export function navigate(to) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- API
async function handle(r) {
  if (!r.ok) {
    let msg = `Something went wrong (${r.status}).`;
    try { msg = (await r.json()).detail || msg; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return r.json();
}
export const api = {
  get: (p, key) => fetch(p, { headers: key ? { "X-Staff-Key": key } : {} }).then(handle),
  post: (p, body, key) =>
    fetch(p, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { "X-Staff-Key": key } : {}) },
      body: JSON.stringify(body ?? {}),
    }).then(handle),
};

// ---------------------------------------------------------------- Live queue (WebSocket with auto-reconnect)
export function useLiveQueue(slug, onEvent) {
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!slug) return;
    let ws, ping, retry, alive = true, attempt = 0;
    const open = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${location.host}/ws/places/${slug}`);
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        ping = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25000);
      };
      ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        if (msg.type === "state") {
          setState(msg.state);
          setError("");
          if (msg.event) onEventRef.current?.(msg.event, msg.state);
        }
      };
      ws.onclose = (e) => {
        clearInterval(ping);
        setConnected(false);
        if (e.code === 4404) { setError("We couldn't find that queue. Check the link or QR code."); return; }
        if (alive) retry = setTimeout(open, Math.min(1000 * 2 ** attempt++, 15000));
      };
    };
    // First paint from REST (fast, works even if WebSockets are blocked), then go live.
    api.get(`/api/places/${slug}`).then(setState).catch((e) => setError(e.message));
    open();
    return () => { alive = false; clearTimeout(retry); clearInterval(ping); ws?.close(); };
  }, [slug]);

  return { state, error, connected };
}

// ---------------------------------------------------------------- Wait estimate, same model as the server
export function etaFor(ahead, state) {
  if (!state || ahead == null) return null;
  if (ahead <= 0) return { low: 0, mid: 0, high: 0 };
  const m = state.model, c = Math.max(1, state.counters_open);
  const exp = ahead * (1 - m.no_show_rate);
  const low = Math.floor((exp * m.low_min) / c);
  const mid = Math.round((exp * m.mean_min) / c);
  const high = Math.max(Math.ceil((ahead * m.high_min) / c), low + 1, mid);
  return { low, mid: Math.max(mid, low), high };
}

// ---------------------------------------------------------------- Storage that never throws
export const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ---------------------------------------------------------------- Sound and speech
let audioCtx;
export function chime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    [880, 1175].forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.22);
      o.stop(t + i * 0.22 + 0.55);
    });
  } catch { /* no audio available */ }
}

const VOICE_LANG = { en: "en-US", ur: "ur-PK", ar: "ar-SA", es: "es-ES", fr: "fr-FR", sw: "sw-KE" };
export function speak(text, lang = "en") {
  try {
    if (!("speechSynthesis" in window)) return false;
    const u = new SpeechSynthesisUtterance(text);
    const want = VOICE_LANG[lang] || "en-US";
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.lang === want) || voices.find((x) => x.lang.startsWith(want.slice(0, 2)));
    if (!v && lang !== "en") return false; // no voice for this language on this device
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = "en-US"; }
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  } catch { return false; }
}

/** Say a translated sentence; fall back to English if the device has no voice for the language. */
export function say(t, lang, key, vars) {
  return speak(t(lang, key, vars), lang) || speak(t("en", key, vars), "en");
}

/** "G-007" -> "G 7", which every voice reads naturally. */
export const spoken = (label) => label.replace(/-0*/, " ");

export function buzz() {
  try { navigator.vibrate?.([300, 150, 300, 150, 600]); } catch { /* not supported */ }
}

export async function askNotify() {
  try {
    if (!("Notification" in window)) return "unsupported";
    if (Notification.permission === "granted") return "granted";
    return await Notification.requestPermission();
  } catch { return "unsupported"; }
}
export function notify(title, body) {
  try { if (Notification.permission === "granted") new Notification(title, { body, icon: "/favicon.svg" }); } catch { /* ignore */ }
}

export const minutes = (n) => (n == null ? "" : n < 1 ? "<1" : String(n));
