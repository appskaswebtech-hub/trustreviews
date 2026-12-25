// AI topic heatmap for the Analytics page: products (rows) x topics
// (columns). Each cell shows how many reviews mention the topic; its color
// shows whether they praise it (blue) or complain about it (red), gray when
// mixed. Hover or tab to a cell for the numbers; click it to see the reviews.
// Made on request (POST /app/ai-topics), like the improvement report.
import { useState } from "react";
import { useFetcher, Link } from "react-router";
import LocalDate from "./LocalDate";
import { useActionFeedback } from "../utils/useActionFeedback";
import { TOPICS, TONES, cellTone, cellSummary } from "../utils/reviewTopics";

const INK = "#191919";
const MUTED = "#5C5F62";
const SIGN_LABEL = { neg: "Complaint", pos: "Praise", mixed: "Mixed" };
const SIGN_TONE = { neg: "critical", pos: "success", mixed: undefined };

export default function TopicHeatmap({ report, aiEnabled }) {
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data, { success: "Heatmap ready" });
  const busy = fetcher.state !== "idle";
  const current = (fetcher.data?.ok && fetcher.data.report) || report;
  const rows = current?.rows || [];
  const [hover, setHover] = useState(null);
  const [picked, setPicked] = useState(null);

  const find = (ref) => {
    if (!ref) return null;
    const row = rows.find((r) => r.key === ref.row);
    const topic = TOPICS.find((t) => t.key === ref.topic);
    return row && topic ? { row, topic, cell: row.cells[topic.key] } : null;
  };
  const shown = find(hover) || find(picked);
  const generate = () => fetcher.submit({}, { method: "post", action: "/app/ai-topics" });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 13, color: MUTED }}>
          {current ? (
            <>
              Made from {current.reviewCount} review{current.reviewCount === 1 ? "" : "s"} · <LocalDate value={current.generatedAt} />
            </>
          ) : (
            "Uses up to 300 of your newest reviews from the last 90 days."
          )}
        </span>
        {aiEnabled && (
          <s-button onClick={generate} loading={busy ? "" : undefined}>
            {current ? "Make a new heatmap" : "Make heatmap"}
          </s-button>
        )}
      </div>

      {!aiEnabled && <s-banner tone="warning">Connect your AI (ChatGPT, Claude or Gemini) under <s-link href="/app/integrations">Integrations</s-link> to use this.</s-banner>}

      {!current && aiEnabled && !busy && (
        <p style={{ margin: 0, fontSize: 14, color: MUTED }}>No heatmap yet. Make one to see what customers praise and complain about.</p>
      )}

      {current && !current.tagged && (
        <p style={{ margin: 0, fontSize: 14, color: MUTED }}>The AI didn&apos;t find any of these topics in your reviews yet.</p>
      )}

      {current && current.tagged > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "separate", borderSpacing: 2, minWidth: 760, width: "100%" }}>
              <thead>
                <tr>
                  <th scope="col" style={{ textAlign: "left", fontSize: 12, fontWeight: 600, color: MUTED, padding: "4px 8px" }}>Product</th>
                  {TOPICS.map((t) => (
                    <th key={t.key} scope="col" style={{ fontSize: 12, fontWeight: 600, color: MUTED, padding: "4px 4px", width: 84 }}>{t.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" style={{
                      textAlign: "left", fontSize: 13, fontWeight: row.key === "all" ? 700 : 500, color: INK,
                      padding: "0 8px", maxWidth: 220, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                    }} title={row.title}>
                      {row.title}
                      <span style={{ display: "block", fontSize: 11, fontWeight: 400, color: MUTED }}>{row.reviews} review{row.reviews === 1 ? "" : "s"}</span>
                    </th>
                    {TOPICS.map((t) => {
                      const cell = row.cells[t.key];
                      const tone = cellTone(cell);
                      const isPicked = picked?.row === row.key && picked?.topic === t.key;
                      const ref = { row: row.key, topic: t.key };
                      return (
                        <td key={t.key} style={{ padding: 0 }}>
                          <button
                            type="button"
                            aria-label={`${t.label}, ${row.title}: ${cellSummary(cell)}`}
                            aria-pressed={isPicked}
                            disabled={!tone}
                            onMouseEnter={() => setHover(ref)}
                            onMouseLeave={() => setHover(null)}
                            onFocus={() => setHover(ref)}
                            onBlur={() => setHover(null)}
                            onClick={() => setPicked(isPicked ? null : ref)}
                            style={{
                              display: "block", width: "100%", height: 40, borderRadius: 4, cursor: tone ? "pointer" : "default",
                              border: isPicked ? `2px solid ${INK}` : tone ? "2px solid transparent" : "1px solid #e7e7e7",
                              background: tone ? tone.bg : "#ffffff", color: tone ? tone.fg : "#9c9c9c",
                              fontSize: 13, fontWeight: 600, fontFamily: "inherit",
                            }}
                          >
                            {tone ? cell.n : "–"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", fontSize: 12, color: MUTED }}>
            {TONES.map((t) => (
              <span key={t.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 3, background: t.bg }} />
                {t.label}
              </span>
            ))}
            <span>– Not mentioned · numbers are reviews mentioning the topic</span>
          </div>

          <div aria-live="polite" style={{ minHeight: 44, background: "#f7f7f7", borderRadius: 12, padding: 14 }}>
            {shown ? (
              <CellDetail {...shown} showExamples={!hover || (picked && hover.row === picked.row && hover.topic === picked.topic)} />
            ) : (
              <span style={{ fontSize: 13, color: MUTED }}>Hover over a square for its numbers, or click it to read the reviews.</span>
            )}
          </div>

          <span style={{ fontSize: 12, color: MUTED }}>
            Made by AI from your reviews; it can make mistakes, so read the reviews before acting. Not affected by the filters above.
          </span>
        </>
      )}
    </div>
  );
}

function CellDetail({ row, topic, cell, showExamples }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 14, color: INK }}>
        <strong>{topic.label}</strong> · {row.title}
        <span style={{ color: MUTED }}> — {cellSummary(cell)}</span>
      </div>
      {showExamples && cell.examples?.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {cell.examples.map((ex) => (
            <div key={`${ex.id}-${ex.sign}`} style={{ background: "#fff", border: "1px solid #E4E7EC", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, fontSize: 12, color: MUTED }}>
                <s-badge tone={SIGN_TONE[ex.sign]}>{SIGN_LABEL[ex.sign]}</s-badge>
                <span>{ex.rating}/5 stars</span>
                <Link to={`/app/reviews/${ex.id}`} style={{ marginLeft: "auto", color: "#2370cd" }}>Open review</Link>
              </div>
              <div style={{ fontSize: 13, color: INK, lineHeight: 1.5 }}>{ex.text}</div>
            </div>
          ))}
          {cell.n > cell.examples.length && (
            <span style={{ fontSize: 12, color: MUTED }}>Showing {cell.examples.length} of {cell.n}.</span>
          )}
        </div>
      )}
    </div>
  );
}
