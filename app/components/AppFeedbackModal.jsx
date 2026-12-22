// Admin feedback popup: "How are you finding Trust Reviews?"
// Rules (server side, utils/appFeedback.server.js): opens 30 minutes after
// first use, at most 3 times a day; the X closes it for good, Submit saves the
// rating + opinion in the AppFeedback table. While it is open the page behind
// is blurred and can't be clicked or reached with the keyboard (inert).
// UI: Polaris web components (<s-*>, loaded by AppProvider) — only the star
// picker is custom, since Polaris has no rating input.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const STAR_PATH = "M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z";
const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
const GUARD = { position: "fixed", width: 1, height: 1, overflow: "hidden", opacity: 0 };

async function post(fields) {
  const body = new FormData();
  Object.entries(fields).forEach(([k, v]) => body.append(k, String(v)));
  // App Bridge adds the session token to same-origin fetches.
  const res = await fetch("/app/feedback", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, ...data };
}

export default function AppFeedbackModal({ showInMs }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const askedRef = useRef(false);
  const textRef = useRef(null);
  const firstStarRef = useRef(null);
  const dialogRef = useRef(null);
  const [host, setHost] = useState(null);

  // Wait until the popup is due, then ask the server (which counts the
  // showing and re-checks the daily limit) before opening.
  useEffect(() => {
    if (showInMs == null || askedRef.current) return undefined;
    const timer = setTimeout(async () => {
      if (askedRef.current) return;
      askedRef.current = true;
      try {
        const r = await post({ intent: "shown" });
        if (r.show) setOpen(true);
      } catch {
        // Network error: just don't show it this time.
      }
    }, Math.min(showInMs, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [showInMs]);

  // Portal host + page lock while open: everything else in <body> becomes
  // inert (no clicks, no focus), and the page can't scroll.
  useEffect(() => {
    if (!open) return undefined;
    const el = document.createElement("div");
    el.className = "tr-feedback-host";
    document.body.appendChild(el);
    setHost(el);
    const others = Array.from(document.body.children).filter((n) => n !== el && !n.hasAttribute("inert"));
    others.forEach((n) => n.setAttribute("inert", ""));
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      others.forEach((n) => n.removeAttribute("inert"));
      document.documentElement.style.overflow = prevOverflow;
      el.remove();
      setHost(null);
    };
  }, [open]);

  useEffect(() => {
    if (host) setTimeout(() => firstStarRef.current?.focus(), 50);
  }, [host]);

  // <s-text-area> is a web component: read its value from the input event.
  useEffect(() => {
    const node = textRef.current;
    if (!node) return undefined;
    const onInput = (e) => setMessage(e.currentTarget.value ?? e.target.value ?? "");
    node.addEventListener("input", onInput);
    node.addEventListener("change", onInput);
    return () => {
      node.removeEventListener("input", onInput);
      node.removeEventListener("change", onInput);
    };
  }, [host, done]);

  // Focus guards before and after the dialog send Tab / Shift+Tab back
  // inside, so keyboard focus can't leave the popup while it is open.
  const focusEdge = (edge) => {
    const d = dialogRef.current;
    if (!d) return;
    const items = Array.from(d.querySelectorAll("button, s-button, s-text-area, [tabindex='0']"))
      .filter((n) => !n.hasAttribute("disabled") && n.getAttribute("tabindex") !== "-1");
    const target = edge === "first" ? items[0] : items[items.length - 1];
    target?.focus();
  };

  const close = useCallback(() => setOpen(false), []);

  const dismiss = useCallback(() => {
    setOpen(false);
    if (!done) post({ intent: "dismiss" }).catch(() => {});
  }, [done]);

  const submit = useCallback(async () => {
    if (!rating) { setError("Please choose a star rating."); return; }
    setSending(true);
    setError("");
    try {
      const r = await post({ intent: "submit", rating, message });
      if (r.ok) setDone(true);
      else setError(r.error || "Something went wrong. Please try again.");
    } catch {
      setError("Couldn't send your feedback. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }, [rating, message]);

  // Arrow keys move between stars, like a radio group.
  const onStarKey = (e, n) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); const v = Math.min(5, n + 1); setRating(v); e.currentTarget.parentElement.children[v - 1]?.focus(); }
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); const v = Math.max(1, n - 1); setRating(v); e.currentTarget.parentElement.children[v - 1]?.focus(); }
  };

  if (!open || !host) return null;
  const shown = hover || rating;

  return createPortal(
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 2147483000,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        background: "rgba(17, 17, 17, 0.35)",
        backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
      }}
      // Clicking the blurred area does nothing and keeps focus in the popup.
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}
    >
      {/* Focus guard (not a control): sends Tab back into the popup. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <span tabIndex={0} onFocus={() => focusEdge("last")} style={GUARD} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={done ? "Thank you for your feedback" : "How are you finding Trust Reviews?"}
        style={{
          width: "100%", maxWidth: 480, maxHeight: "calc(100vh - 32px)", overflowY: "auto",
          background: "#fff", borderRadius: 16, padding: 20, boxSizing: "border-box",
          boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
        }}
      >
        {done ? (
          <s-stack gap="base">
            <s-heading>Thank you for your feedback!</s-heading>
            <s-text color="subdued">We read every message. It helps us make Trust Reviews better for your store.</s-text>
            <s-stack direction="inline" justifyContent="end">
              <s-button variant="primary" onClick={close}>Close</s-button>
            </s-stack>
          </s-stack>
        ) : (
          <s-stack gap="base">
            <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small-200">
              <s-heading>How are you finding Trust Reviews?</s-heading>
              <s-button variant="tertiary" icon="x" accessibilityLabel="Close" onClick={dismiss} />
            </s-stack>
            <s-text color="subdued">Your feedback helps us improve the app. It only takes a few seconds.</s-text>

            <div>
              <div role="radiogroup" aria-label="Your rating" tabIndex={-1} style={{ display: "flex", gap: 6 }} onMouseLeave={() => setHover(0)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    ref={n === 1 ? firstStarRef : undefined}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} star${n > 1 ? "s" : ""} – ${LABELS[n]}`}
                    tabIndex={rating ? (rating === n ? 0 : -1) : (n === 1 ? 0 : -1)}
                    onClick={() => { setRating(n); setError(""); }}
                    onMouseEnter={() => setHover(n)}
                    onKeyDown={(e) => onStarKey(e, n)}
                    style={{ background: "none", border: "none", padding: 2, cursor: "pointer", borderRadius: 6, lineHeight: 0 }}
                  >
                    <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">
                      <path d={STAR_PATH} fill={n <= shown ? "#FFB800" : "#FFFFFF"} stroke={n <= shown ? "#8A6100" : "#8A8A8A"} strokeWidth="1.3" strokeLinejoin="round" />
                    </svg>
                  </button>
                ))}
              </div>
              <div style={{ minHeight: 20, marginTop: 4 }}>
                <s-text color="subdued">{shown ? LABELS[shown] : "Tap a star to rate"}</s-text>
              </div>
            </div>

            <s-text-area
              ref={textRef}
              label="Your opinion"
              placeholder="What do you like? What should we improve?"
              rows={4}
              maxLength={2000}
            />

            {error && <s-banner tone="critical">{error}</s-banner>}

            <s-stack direction="inline" justifyContent="end">
              <s-button
                variant="primary"
                onClick={submit}
                loading={sending ? "" : undefined}
                disabled={sending ? "" : undefined}
              >
                Submit
              </s-button>
            </s-stack>
          </s-stack>
        )}
      </div>
      {/* Focus guard (not a control): sends Tab back into the popup. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <span tabIndex={0} onFocus={() => focusEdge("first")} style={GUARD} aria-hidden="true" />
    </div>,
    host,
  );
}
