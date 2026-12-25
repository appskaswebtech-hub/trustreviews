// Design A/B tests card on the Analytics page: running tests with their
// results, a form to start one, and the last ended tests.
import { useEffect, useMemo, useState } from "react";
import { useFetcher } from "react-router";
import LocalDate from "./LocalDate";
import PolarisSelect from "./PolarisSelect";
import { useActionFeedback } from "../utils/useActionFeedback";
import { AB_STYLES, AB_MIN_VIEWS } from "../utils/abTests";

const INK = "#191919";
const MUTED = "#5C5F62";
const box = { border: "1px solid #E4E7EC", borderRadius: 12, padding: 16 };
const fmtRate = (r) => (r == null ? "–" : `${r}%`);

const fmtConfidence = (c) => (c >= 99.9 ? "over 99.9%" : `${c}%`);

function verdictText(test) {
  const r = test.result;
  if (r.verdict === "early") {
    return `Too early to tell: each design needs at least ${AB_MIN_VIEWS} views (A has ${test.viewsA}, B has ${test.viewsB}).`;
  }
  if (r.verdict === "b") return `Design B gets more clicks (${fmtConfidence(r.confidence)} confidence). You can switch to it.`;
  if (r.verdict === "a") return `Design A gets more clicks (${fmtConfidence(r.confidence)} confidence). Keeping it is the better choice.`;
  return "No clear winner yet. Let it run longer, or end it if the designs do about the same.";
}

function ResultTable({ test }) {
  const row = (arm, label, views, clicks, rate, win) => (
    <s-table-row>
      <s-table-cell>{`${arm} · ${label}`}</s-table-cell>
      <s-table-cell>{views.toLocaleString("en-US")}</s-table-cell>
      <s-table-cell>{clicks.toLocaleString("en-US")}</s-table-cell>
      <s-table-cell>{win ? <s-badge tone="success">{fmtRate(rate)}</s-badge> : fmtRate(rate)}</s-table-cell>
    </s-table-row>
  );
  const r = test.result;
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header>Design</s-table-header>
        <s-table-header>Views</s-table-header>
        <s-table-header>Clicks</s-table-header>
        <s-table-header>Click rate</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {row("A", test.styleALabel, test.viewsA, test.clicksA, r.rateA, r.verdict === "a")}
        {row("B", test.styleBLabel, test.viewsB, test.clicksB, r.rateB, r.verdict === "b")}
      </s-table-body>
    </s-table>
  );
}

export default function AbTests({ tests: initial }) {
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data, { success: "Saved" });
  const tests = (fetcher.data?.ok && fetcher.data.tests) || initial;
  const busy = fetcher.state !== "idle";
  const startable = useMemo(() => tests?.startable || [], [tests]);
  const [widgetKey, setWidgetKey] = useState(startable[0]?.key || "");
  const chosen = startable.find((w) => w.key === widgetKey) || startable[0];
  const styleOptions = useMemo(() => AB_STYLES.filter((s) => s.value !== chosen?.style), [chosen]);
  const [styleB, setStyleB] = useState(styleOptions[0]?.value || "");

  useEffect(() => {
    if (!startable.some((w) => w.key === widgetKey)) setWidgetKey(startable[0]?.key || "");
  }, [startable, widgetKey]);
  useEffect(() => {
    if (!styleOptions.some((s) => s.value === styleB)) setStyleB(styleOptions[0]?.value || "");
  }, [styleOptions, styleB]);

  if (!tests?.available) {
    return <p style={{ margin: 0, fontSize: 14, color: MUTED }}>Design tests become available after the latest app update is installed.</p>;
  }
  const submit = (data) => fetcher.submit(data, { method: "post", action: "/app/ab-tests" });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {tests.running.map((t) => (
        <div key={t.id} style={{ ...box, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: INK }}>{t.widgetLabel}</div>
              <div style={{ fontSize: 12, color: MUTED }}>Running since <LocalDate value={t.startedAt} /></div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <s-button onClick={() => submit({ intent: "end", id: String(t.id), useB: "0" })} disabled={busy ? "" : undefined}>Keep design A</s-button>
              <s-button variant="primary" onClick={() => submit({ intent: "end", id: String(t.id), useB: "1" })} disabled={busy ? "" : undefined}>Use design B</s-button>
            </div>
          </div>
          {t.paused && (
            <s-banner tone="warning">
              Paused: this widget&apos;s design was changed after the test started, so every shopper now sees the new design. End this test and start a new one.
            </s-banner>
          )}
          <ResultTable test={t} />
          <span style={{ fontSize: 13, color: INK }}>{verdictText(t)}</span>
        </div>
      ))}

      {startable.length > 0 ? (
        <div style={{ ...box, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: INK }}>Start a test</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <PolarisSelect
              label="Widget"
              value={chosen?.key || ""}
              onChange={setWidgetKey}
              options={startable.map((w) => ({ value: w.key, label: w.label }))}
              details={chosen ? `Design A (now): ${chosen.styleLabel}` : undefined}
            />
            <PolarisSelect label="Design B" value={styleB} onChange={setStyleB} options={styleOptions} />
          </div>
          <div>
            <s-button variant="primary" loading={busy ? "" : undefined} onClick={() => submit({ intent: "start", widgetKey: chosen.key, styleB })}>
              Start test
            </s-button>
          </div>
          <span style={{ fontSize: 12, color: MUTED }}>
            Half of your shoppers will see design B; each shopper keeps seeing the same one. Don&apos;t change the widget&apos;s design while the test runs.
          </span>
        </div>
      ) : (
        tests.running.length === 0 && (
          <p style={{ margin: 0, fontSize: 14, color: MUTED }}>
            Save one of your review showcase widgets (Widgets page) to test its design here.
          </p>
        )
      )}

      {tests.ended.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: MUTED }}>Ended tests</div>
          {tests.ended.map((t) => (
            <div key={t.id} style={{ fontSize: 13, color: INK }}>
              {t.widgetLabel}: {t.styleALabel} ({fmtRate(t.result.rateA)}) vs {t.styleBLabel} ({fmtRate(t.result.rateB)}) — kept{" "}
              <strong>{t.winner === "b" ? t.styleBLabel : t.styleALabel}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
