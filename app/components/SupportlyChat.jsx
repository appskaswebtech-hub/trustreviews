// Floating message button in the admin app. Click opens a chat panel that talks
// to Supportly through /api/supportly-chat (our server adds the shop, so the
// browser never names it). The only floating element; the help link is an
// inline footer (HelpButton).
//
// Replies are picked up by polling while the panel is open. Supportly also
// offers socket.io for push, but that would have to run from the browser
// straight to their origin — polling keeps everything behind our own route.
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { BRAND } from "../utils/brand";

const ENDPOINT = "/api/supportly-chat";
const EVENTS = "/api/supportly-events";
const POLL_MS = 8000;
const TYPING_IDLE_MS = 2000;

const fileSize = (bytes) => (
  bytes < 1024 ? `${bytes} B`
    : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
);

const timeOf = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const QUICK = [
  "How do I add reviews to my store?",
  "How do I import reviews?",
  "Reviews are not showing on my store",
];

export default function SupportlyChat() {
  const history = useFetcher();
  // Sending uses a plain fetch, not a fetcher: a fetcher POST makes React Router
  // reload every loader on the page afterwards, which looked like a refresh.
  const [sending, setSending] = useState(false);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState(null);
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [agentTyping, setAgentTyping] = useState(false);

  const listRef = useRef(null);
  const fileRef = useRef(null);
  const typingOffRef = useRef(null);
  const typingSentAt = useRef(0);
  const typingStopTimer = useRef(null);

  // Listeners below are long-lived, so they call through a ref instead of
  // capturing the first render's fetcher.
  const reloadRef = useRef(null);
  reloadRef.current = () => history.load(ENDPOINT);
  const historyState = useRef(history.state);
  historyState.current = history.state;

  // Signature of what's on screen. Every poll returns a brand new array, so
  // without this the list would be replaced — and scrolled back to the bottom —
  // every few seconds even when nothing changed.
  const shownRef = useRef("");
  const [loadedOnce, setLoadedOnce] = useState(false);

  // Load the conversation the first time the panel opens, then poll for replies
  // while it stays open and the tab is in front.
  useEffect(() => {
    if (!open) return undefined;

    history.load(ENDPOINT);
    const timer = setInterval(() => {
      if (historyState.current === "idle" && !document.hidden) history.load(ENDPOINT);
    }, POLL_MS);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Live events (agent typing, new replies) come from our own server over SSE,
  // because Supportly's socket only accepts connections from its own origin.
  // EventSource can't send headers, so App Bridge's session token goes in the
  // query string — it expires in a minute, hence a fresh one per connect.
  useEffect(() => {
    if (!open) return undefined;

    let source = null;
    let retry = null;
    let stopped = false;

    const showTyping = (on) => {
      setAgentTyping(on);
      clearTimeout(typingOffRef.current);
      // Clear it ourselves if stop_typing never arrives.
      if (on) typingOffRef.current = setTimeout(() => setAgentTyping(false), 8000);
    };

    const connect = async () => {
      if (stopped) return;
      try {
        const token = await window.shopify?.idToken?.();
        if (!token || stopped) return;

        source = new EventSource(`${EVENTS}?id_token=${encodeURIComponent(token)}`);
        source.addEventListener("typing", (e) => showTyping(JSON.parse(e.data).typing));
        source.addEventListener("message", () => { showTyping(false); reloadRef.current(); });
        source.addEventListener("closed", () => reloadRef.current());
        source.onerror = () => {
          source?.close();
          showTyping(false);
          if (!stopped) retry = setTimeout(connect, 5000);
        };
      } catch {
        if (!stopped) retry = setTimeout(connect, 10000);
      }
    };

    connect();

    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(typingOffRef.current);
      source?.close();
      setAgentTyping(false);
    };
  }, [open]);

  // Both the poll and a send come back with the full conversation, and either
  // can be the newer one — they're applied separately because a sent message
  // would otherwise pin the list to that one response forever.
  useEffect(() => {
    if (!history.data) return;
    setLoadedOnce(true);
    apply(history.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.data]);

  function apply(data) {
    setError(data.ok ? null : data.error);
    if (!data.ok) return;

    const next = data.messages || [];
    const sig = next.map((m) => `${m.id}:${m.body}:${(m.attachments || []).length}`).join("|");
    if (sig === shownRef.current) return;

    shownRef.current = sig;
    setMessages(next);
  }

  // Only runs when the list actually changed, so an unchanged poll no longer
  // yanks the panel back down while the merchant is reading.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, agentTyping]);

  // Tell the agent we're typing, at most once every couple of seconds, and say
  // we stopped once the keyboard goes quiet.
  const pingTyping = (on) => {
    const fd = new FormData();
    fd.append("intent", "typing");
    fd.append("typing", on ? "1" : "0");
    fetch(ENDPOINT, { method: "post", body: fd }).catch(() => {});
  };

  const onDraftChange = (value) => {
    setDraft(value);

    if (Date.now() - typingSentAt.current > TYPING_IDLE_MS) {
      typingSentAt.current = Date.now();
      pingTyping(true);
    }

    clearTimeout(typingStopTimer.current);
    typingStopTimer.current = setTimeout(() => {
      typingSentAt.current = 0;
      pingTyping(false);
    }, TYPING_IDLE_MS);
  };

  const stopTyping = () => {
    clearTimeout(typingStopTimer.current);
    if (typingSentAt.current) {
      typingSentAt.current = 0;
      pingTyping(false);
    }
  };

  // Files go up one at a time through our own route — Supportly's /api/uploads
  // only allows its own origin, so the browser can't post there directly.
  const pickFiles = async (picked) => {
    if (!picked.length) return;
    setUploading(true);

    for (const file of picked) {
      const fd = new FormData();
      fd.append("intent", "upload");
      fd.append("file", file);

      try {
        const res = await fetch(ENDPOINT, { method: "post", body: fd });
        const data = await res.json();
        if (data.ok) setFiles((prev) => [...prev, data.attachment]);
        else setError(data.error);
      } catch {
        setError("Upload failed.");
      }
    }

    setUploading(false);
  };

  const submit = async (e, preset) => {
    e?.preventDefault();
    const body = (preset ?? draft).trim();
    if ((!body && files.length === 0) || sending || uploading) return;

    // Show it straight away; the server's reply replaces the whole list.
    setMessages((prev) => [
      ...prev,
      { id: `local-${Date.now()}`, body, fromVisitor: true, pending: true, attachments: files, createdAt: new Date().toISOString() },
    ]);
    const sent = files;
    setDraft("");
    setFiles([]);
    stopTyping();

    const fd = new FormData();
    fd.append("body", body);
    fd.append("attachments", JSON.stringify(sent));
    setSending(true);
    try {
      const res = await fetch(ENDPOINT, { method: "post", body: fd });
      apply(await res.json());
    } catch {
      setError("Message not sent. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <style>{`
        .tr-chat-btn { position: fixed; right: 18px; bottom: 18px; z-index: 400; width: 60px; height: 60px;
          border: none; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center;
          background: ${BRAND.blue}; color: #fff; box-shadow: 0 6px 18px rgba(42,116,201,.38);
          transition: transform .15s ease, box-shadow .15s ease; }
        .tr-chat-btn:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(42,116,201,.48); }
        .tr-chat-btn:focus-visible { outline: 2px solid ${BRAND.navy}; outline-offset: 3px; }
button.tr-chat-btn svg {
    width: 30px !important;
    height: 30px !important;
}
        .tr-chat-panel { position: fixed; right: 18px; bottom: 88px; z-index: 401; width: 370px; max-width: calc(100vw - 36px);
          height: 540px; max-height: calc(100vh - 120px); background: #fff; border-radius: 16px;
          box-shadow: 0 24px 60px rgba(16,24,40,.22), 0 0 0 1px rgba(16,24,40,.06); display: flex; flex-direction: column; overflow: hidden;
          font-family: var(--app-font-family); animation: tr-chat-in .18s ease-out; }
        @keyframes tr-chat-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .tr-chat-head { padding: 16px 16px 18px; background: linear-gradient(135deg, #1a1a1a 0%, #3a3a3a 100%); color: #fff;
          display: flex; align-items: center; gap: 12px; }
        .tr-chat-avatar { width: 40px; height: 40px; border-radius: 12px; background: #fff; flex-shrink: 0; overflow: hidden;
          display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px rgba(255,255,255,.18); }
        .tr-chat-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .tr-chat-title { font-size: 15px; font-weight: 700; line-height: 1.3; }
        .tr-chat-status { font-size: 12px; color: rgba(255,255,255,.78); display: flex; align-items: center; gap: 6px; margin-top: 2px; }
        .tr-chat-dot { width: 8px; height: 8px; border-radius: 50%; background: #34C759; box-shadow: 0 0 0 2px rgba(52,199,89,.25); }
        .tr-chat-close { margin-left: auto; border: none; background: rgba(255,255,255,.12); color: #fff; width: 30px; height: 30px;
          border-radius: 8px; cursor: pointer; font-size: 18px; line-height: 1; display: flex; align-items: center; justify-content: center; }
        .tr-chat-close:hover { background: rgba(255,255,255,.22); }
        .tr-chat-list { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #F7F7F8; }
        .tr-chat-row { display: flex; flex-direction: column; max-width: 82%; }
        .tr-chat-row-me { align-self: flex-end; align-items: flex-end; }
        .tr-chat-row-them { align-self: flex-start; align-items: flex-start; }
        .tr-chat-msg { padding: 9px 13px; border-radius: 14px; font-size: 13.5px; line-height: 1.45;
          white-space: pre-wrap; word-break: break-word; }
        .tr-chat-msg-me { background: #303030; color: #fff; border-bottom-right-radius: 4px; }
        .tr-chat-msg-them { background: #fff; color: #101828; border-bottom-left-radius: 4px; box-shadow: 0 1px 2px rgba(16,24,40,.08); }
        .tr-chat-time { font-size: 11px; color: #8A8D91; margin-top: 4px; padding: 0 4px; }
        .tr-chat-welcome { background: #fff; border-radius: 14px; padding: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.08); }
        .tr-chat-welcome h3 { margin: 0 0 4px; font-size: 15px; color: #101828; }
        .tr-chat-welcome p { margin: 0; font-size: 13px; color: #5C5F62; line-height: 1.45; }
        .tr-chat-quick { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
        .tr-chat-quick button { text-align: left; border: 1px solid #E3E3E3; background: #fff; border-radius: 10px; padding: 9px 12px;
          font: inherit; font-size: 13px; color: #303030; cursor: pointer; }
        .tr-chat-quick button:hover { background: #F1F1F1; border-color: #CCCCCC; }
        .tr-chat-form { border-top: 1px solid #EBEBEB; padding: 10px 12px; display: flex; gap: 8px; align-items: flex-end; background: #fff; }
        .tr-chat-input { flex: 1; resize: none; border: 1px solid #D0D5DD; border-radius: 20px; padding: 9px 14px;
          font: inherit; font-size: 13.5px; line-height: 1.4; max-height: 90px; font-family: inherit; background: #F7F7F8; }
        .tr-chat-input:focus { outline: none; border-color: #303030; background: #fff; box-shadow: 0 0 0 3px rgba(48,48,48,.10); }
        .tr-chat-send { border: none; border-radius: 50%; width: 38px; height: 38px; flex-shrink: 0; cursor: pointer;
          background: #303030; color: #fff; display: flex; align-items: center; justify-content: center; }
        .tr-chat-send:hover:not(:disabled) { background: #1a1a1a; }
        .tr-chat-send:disabled { opacity: .35; cursor: default; }

        .tr-chat-attach { border: none; background: transparent; border-radius: 50%; width: 38px; height: 38px;
          cursor: pointer; color: #475467; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .tr-chat-attach:disabled { opacity: .55; cursor: default; }
        .tr-chat-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px 0; }
        .tr-chat-chip { display: flex; align-items: center; gap: 6px; max-width: 150px; background: #F2F4F7;
          border-radius: 8px; padding: 4px 6px; font-size: 11.5px; color: #344054; }
        .tr-chat-chip img { width: 22px; height: 22px; object-fit: cover; border-radius: 4px; }
        .tr-chat-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tr-chat-chip button { border: none; background: none; cursor: pointer; color: #667085; font-size: 13px; line-height: 1; padding: 0; }
        .tr-chat-files { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
        .tr-chat-files img { max-width: 100%; border-radius: 8px; display: block; }
        .tr-chat-file { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px;
          color: inherit; text-decoration: underline; word-break: break-all; }

        .tr-chat-typing { align-self: flex-start; background: #fff; box-shadow: 0 1px 2px rgba(16,24,40,.08); border-radius: 12px;
          border-bottom-left-radius: 4px; padding: 11px 12px; display: flex; gap: 4px; }
        .tr-chat-typing span { width: 6px; height: 6px; border-radius: 50%; background: #98A2B3;
          animation: tr-chat-bounce 1.2s infinite ease-in-out; }
        .tr-chat-typing span:nth-child(2) { animation-delay: .15s; }
        .tr-chat-typing span:nth-child(3) { animation-delay: .3s; }
        @keyframes tr-chat-bounce { 0%, 60%, 100% { opacity: .35; transform: translateY(0); }
          30% { opacity: 1; transform: translateY(-3px); } }
        @media (prefers-reduced-motion: reduce) { .tr-chat-typing span { animation: none; } }
      `}</style>

      <button
        className="tr-chat-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Close support chat" : "Open support chat"}
      >
        {open ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>

      {open && (
        <div className="tr-chat-panel" role="dialog" aria-label="Support chat">
          <div className="tr-chat-head">
            <div className="tr-chat-avatar"><img src="/apple-touch-icon.png" alt="" /></div>
            <div>
              <div className="tr-chat-title">Trust Reviews Support</div>
              <div className="tr-chat-status"><span className="tr-chat-dot" />We usually reply within a few hours</div>
            </div>
            <button className="tr-chat-close" onClick={() => setOpen(false)} aria-label="Close support chat">×</button>
          </div>

          <div className="tr-chat-list" ref={listRef}>
            {messages.length === 0 && !error && !loadedOnce && (
              <div style={{ fontSize: 13, color: "#5C5F62", margin: "auto 0", textAlign: "center" }}>Loading…</div>
            )}

            {messages.length === 0 && !error && loadedOnce && (
              <div className="tr-chat-welcome">
                <h3>Hi there 👋</h3>
                <p>Ask us anything about Trust Reviews. A real person from our team will reply right here.</p>
                <div className="tr-chat-quick">
                  {QUICK.map((q) => (
                    <button key={q} type="button" onClick={() => submit(null, q)}>{q}</button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`tr-chat-row ${m.fromVisitor ? "tr-chat-row-me" : "tr-chat-row-them"}`}>
              <div
                className={`tr-chat-msg ${m.fromVisitor ? "tr-chat-msg-me" : "tr-chat-msg-them"}`}
                style={m.pending ? { opacity: 0.65 } : undefined}
              >
                {m.body}
                {(m.attachments || []).length > 0 && (
                  <div className="tr-chat-files">
                    {m.attachments.map((a) => (
                      <a key={a.url} href={a.url} target="_blank" rel="noreferrer"
                        className={a.mimetype.startsWith("image/") ? undefined : "tr-chat-file"}>
                        {a.mimetype.startsWith("image/")
                          ? <img src={a.url} alt={a.name} />
                          : `📄 ${a.name} (${fileSize(a.size)})`}
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <div className="tr-chat-time">{m.pending ? "Sending…" : timeOf(m.createdAt)}</div>
              </div>
            ))}

            {agentTyping && (
              <div className="tr-chat-typing" aria-live="polite">
                <span /><span /><span />
              </div>
            )}

            {error && (
              <div style={{ fontSize: 12.5, color: "#B42318", lineHeight: 1.45 }}>{error}</div>
            )}
          </div>

          {(files.length > 0 || uploading) && (
            <div className="tr-chat-chips">
              {files.map((a, i) => (
                <div className="tr-chat-chip" key={`${a.url}-${i}`}>
                  {a.mimetype.startsWith("image/") && <img src={a.url} alt="" />}
                  <span title={a.name}>{a.name}</span>
                  <button type="button" aria-label={`Remove ${a.name}`}
                    onClick={() => setFiles((prev) => prev.filter((_, n) => n !== i))}>
                    ×
                  </button>
                </div>
              ))}
              {uploading && <div className="tr-chat-chip">Uploading…</div>}
            </div>
          )}

          <form className="tr-chat-form" onSubmit={submit}>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              onChange={(e) => { pickFiles(Array.from(e.target.files || [])); e.target.value = ""; }}
            />
            <button
              type="button"
              className="tr-chat-attach"
              onClick={() => fileRef.current?.click()}
              disabled={uploading || sending}
              aria-label="Attach a file"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M21 11.5l-8.8 8.8a5 5 0 0 1-7.1-7.1l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8.3-8.3"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <textarea
              className="tr-chat-input"
              rows={1}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onBlur={stopTyping}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter makes a new line.
                if (e.key === "Enter" && !e.shiftKey) submit(e);
              }}
              placeholder="Write a message…"
              aria-label="Message"
            />
            <button
              className="tr-chat-send"
              type="submit"
              aria-label="Send"
              disabled={sending || uploading || (!draft.trim() && files.length === 0)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </>
  );
}
