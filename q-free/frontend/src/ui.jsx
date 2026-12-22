import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { navigate } from "./lib.js";

export function Logo({ light = false, small = false }) {
  return (
    <span className={`inline-flex items-center gap-2 ${light ? "text-white" : "text-ink"}`}>
      <svg aria-hidden="true" width={small ? 24 : 28} height={small ? 24 : 28} viewBox="0 0 32 32">
        <rect width="32" height="32" rx="6" fill={light ? "#F4B000" : "#0F2533"} />
        <path d="M7 9h18v4a3 3 0 0 0 0 6v4H7v-4a3 3 0 0 0 0-6z" fill={light ? "#0B1C2C" : "#F4B000"} />
        <path d="M13 13h6v6h-6z" fill={light ? "#F4B000" : "#0F2533"} />
      </svg>
      <span className={`cond font-extrabold tracking-tight ${small ? "text-lg" : "text-xl"}`}>Q-Free</span>
    </span>
  );
}

export function Link({ to, children, className = "", ...rest }) {
  return (
    <a href={to} className={className} {...rest}
       onClick={(e) => {
         if (e.metaKey || e.ctrlKey || e.shiftKey || rest.target) return;
         e.preventDefault();
         navigate(to);
       }}>
      {children}
    </a>
  );
}

export function SiteHeader({ children }) {
  return (
    <header className="mx-auto w-full max-w-6xl px-5 pt-5 pb-3 flex items-center justify-between gap-4">
      <Link to="/" aria-label="Q-Free home"><Logo /></Link>
      <nav className="flex items-center gap-4 text-[0.95rem]">{children}</nav>
    </header>
  );
}

export function QR({ value, size = 180, dark = "#0F2533", light = "#FFFFFF", label }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark, light } })
      .then(setSvg).catch(() => setSvg(""));
  }, [value, dark, light]);
  return (
    <div role="img" aria-label={label || `QR code for ${value}`} style={{ width: size, height: size }}
         className="[&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

export function Button({ kind = "primary", className = "", ...rest }) {
  const styles = {
    primary: "bg-act text-white hover:bg-act-dark",
    dark: "bg-ink text-white hover:bg-ink/90",
    outline: "border-2 border-ink text-ink hover:bg-ink hover:text-white",
    quiet: "text-ink-soft hover:text-ink hover:bg-white",
    danger: "border-2 border-miss text-miss hover:bg-miss hover:text-white",
  };
  return (
    <button {...rest}
            className={`rounded-xl font-bold px-5 py-2.5 transition-colors disabled:opacity-50 disabled:pointer-events-none ${styles[kind]} ${className}`} />
  );
}

export function CopyLink({ url, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch gap-2 min-w-0">
      <input readOnly value={url} aria-label={label} onFocus={(e) => e.target.select()}
             className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-[0.9rem] text-ink-soft" />
      <button type="button"
              onClick={async () => {
                try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* select instead */ }
              }}
              className="shrink-0 rounded-lg border-2 border-ink px-3 font-bold text-[0.9rem] hover:bg-ink hover:text-white">
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function LiveBadge({ connected, live = "Live", reconnecting = "Reconnecting…", light = false }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[0.85rem] ${light ? "text-white/70" : "text-ink-soft"}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${connected ? "bg-act live-dot" : "bg-amber"}`} />
      {connected ? live : reconnecting}
    </span>
  );
}

export function NotFound({ message = "We couldn't find that page." }) {
  return (
    <div className="mx-auto max-w-xl px-5 py-24">
      <Logo />
      <h1 className="num text-[3rem] mt-10">Not here</h1>
      <p className="mt-3 text-ink-soft">{message}</p>
      <Link to="/" className="mt-6 inline-block font-bold underline underline-offset-4">Go to the Q-Free home page</Link>
    </div>
  );
}
