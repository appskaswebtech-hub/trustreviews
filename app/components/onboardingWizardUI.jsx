// app/components/onboardingWizardUI.jsx
//
// Shared visual pieces for the onboarding wizard, used by BOTH:
//  - app/routes/onboarding.jsx — the standalone page (own domain, outside
//    the Shopify admin iframe) shown the very first time a shop opens the app.
//  - app/components/EmbeddedOnboardingModal.jsx — the dismissible popup shown
//    inside the embedded app on every visit after that, until onboarding is
//    actually completed (an explicit plan choice, or the auto-finalize rule
//    after they've already seen the Plan step once).
//
// Each caller keeps its own state/data-fetching wiring (token-based vs
// session-based, different navigation on plan submit) — only the presentation
// lives here.

import { Fragment } from "react";
import { BRAND } from "../utils/brand";

export const C = {
  bg: "#f6f6f8", surface: "#ffffff", border: "#e5e4ec",
  text: BRAND.navy, muted: "#5C5F62", accent: BRAND.blue,
  onAccent: BRAND.onBlue, accentText: BRAND.blueText,
};

export const labelStyle = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  color: C.muted,
  marginBottom: 6,
};

// Polish that plain inline styles can't do (hover/focus states, entrance
// animations). Injected once from each wizard root.
export const WIZARD_CSS = `
@keyframes trwStepIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
@keyframes trwPopIn { from { opacity: 0; transform: scale(.8); } to { opacity: 1; transform: scale(1); } }
@keyframes trwSpin { to { transform: rotate(360deg); } }
.trw-spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: trwSpin .7s linear infinite; flex-shrink: 0; }
.trw-step { animation: trwStepIn 320ms cubic-bezier(.2,.7,.3,1); }
.trw-dot { transition: background-color 280ms ease, border-color 280ms ease, color 280ms ease, box-shadow 280ms ease, transform 280ms ease; }
.trw-dot-check { animation: trwPopIn 220ms cubic-bezier(.3,1.5,.5,1); }
.trw-connector-fill { transition: transform 380ms cubic-bezier(.4,0,.2,1); transform-origin: left; }
.trw-input:hover, .trw-select:hover, .trw-textarea:hover { border-color: #c7c7d1; }
.trw-input:focus, .trw-select:focus, .trw-textarea:focus { border-color: #111827 !important; box-shadow: 0 0 0 3px rgba(17,24,39,.08); }
.trw-btn-primary { transition: opacity 150ms ease, transform 120ms ease, box-shadow 150ms ease; }
.trw-btn-primary:hover:not(:disabled) { background: #1a1a1a !important; }
.trw-btn-ghost { transition: color 150ms ease, gap 150ms ease, border-color 150ms ease; }
.trw-radio { transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease, transform 160ms ease; }
.trw-radio:hover { border-color: #8a8a8a; background: #fafafa; }
.trw-radio:focus-visible, .trw-btn-primary:focus-visible, .trw-btn-secondary:focus-visible, .trw-btn-ghost:focus-visible { outline: 2px solid #005bd3; outline-offset: 1px; }
.trw-radio-selected:hover { border-color: #303030; }
.trw-btn-secondary:hover:not(:disabled) { background: #f7f7f7 !important; }
.trw-btn-ghost:hover:not(:disabled) { background: #f1f1f1 !important; }
@media (max-width: 520px) { .trw-dropshipper-options { flex-direction: column; } .trw-step-indicator-label { display: none; } }
`;

// Small inline icons — no icon library needed for a handful of glyphs.
const svg = (props) => ({ width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", ...props });
export const IconChevronRight = () => <svg className="trw-icon-chevron-right" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path className="trw-icon-chevron-right-path" d="m9 6 6 6-6 6" /></svg>;
export const IconChevronLeft = () => <svg className="trw-icon-chevron-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path className="trw-icon-chevron-left-path" d="m15 6-6 6 6 6" /></svg>;
export const IconCheck = ({ size = 12 }) => <svg className="trw-icon-check" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path className="trw-icon-check-path" d="M20 6 9 17l-5-5" /></svg>;
const IconRocket = () => <svg className="trw-icon-rocket" {...svg()}><path className="trw-icon-rocket-path" d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z" /><path className="trw-icon-rocket-path-2" d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 19 2c0 2.5-.5 6.5-4 9a22.35 22.35 0 0 1-3 2Z" /><path className="trw-icon-rocket-path-3" d="M9 12H4s.55-3.03 2-4a5 5 0 0 1 2.6-1" /><path className="trw-icon-rocket-path-4" d="M12 15v5s3.03-.55 4-2a5 5 0 0 0 1-2.6" /></svg>;
const IconStorefront = () => <svg className="trw-icon-storefront" {...svg()}><path className="trw-icon-storefront-path" d="M3 9h18M4 9l1-5h14l1 5M4 9v10h16V9M9 19v-6h6v6" /></svg>;
const IconUsers = () => <svg className="trw-icon-users" {...svg()}><path className="trw-icon-users-path" d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle className="trw-icon-users-circle" cx="9" cy="7" r="4" /><path className="trw-icon-users-path-2" d="M23 21v-2a4 4 0 0 0-3-3.87" /><path className="trw-icon-users-path-3" d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
const IconSprout = () => <svg className="trw-icon-sprout" {...svg()}><path className="trw-icon-sprout-path" d="M7 20h10" /><path className="trw-icon-sprout-path-2" d="M10 20c0-4 .5-8-3-9M7 8c0 3 3 3 3 6" /><path className="trw-icon-sprout-path-3" d="M14 20c0-6-1-11 4-13M18 6c0 4-4 4-4 8" /></svg>;
const IconTruck = () => <svg className="trw-icon-truck" {...svg()}><rect className="trw-icon-truck-rect" x="1" y="6" width="14" height="11" rx="1.5" /><path className="trw-icon-truck-path" d="M15 10h4l3 3.5V17h-7z" /><circle className="trw-icon-truck-circle" cx="6" cy="19" r="1.6" /><circle className="trw-icon-truck-circle-2" cx="17.5" cy="19" r="1.6" /></svg>;
const IconBox = () => <svg className="trw-icon-box" {...svg()}><path className="trw-icon-box-path" d="m21 8-9-5-9 5 9 5 9-5Z" /><path className="trw-icon-box-path-2" d="M3 8v8l9 5 9-5V8" /><path className="trw-icon-box-path-3" d="M12 13v8" /></svg>;

export const BUSINESS_TYPES = [
  { value: "My main focus", hint: "Running this full-time", icon: <IconRocket /> },
  { value: "Scaled brand, $1M+/year", hint: "A mature, established operation", icon: <IconStorefront /> },
  { value: "Part-time venture", hint: "Selling alongside other work", icon: <IconUsers /> },
  { value: "New here", hint: "Just getting started", icon: <IconSprout /> },
];

export function RadioCard({ label, hint, icon, selected, onClick }) {
  return (
    <div
      onClick={onClick}
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
      className={`trw-radio ${selected ? "trw-radio-selected" : ""}`}
      style={{
        display: "flex", alignItems: "center", gap: 13,
        padding: "11px 14px", borderRadius: 10, cursor: "pointer",
        border: selected ? `1.5px solid ${C.accent}` : "1px solid #e3e3e3",
        background: selected ? "#f7f7f7" : "#fff",
        boxShadow: selected ? `inset 0 0 0 0.5px ${C.accent}` : "none",
      }}
    >
      {icon && (
        <span className="trw-radio-icon" style={{
          width: 32, height: 32, borderRadius: 8, flexShrink: 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          background: selected ? C.accent : "#f3f4f6",
          color: selected ? C.onAccent : "#6b7280",
          transition: "background 160ms ease, color 160ms ease",
        }}>{icon}</span>
      )}
      <div className="trw-radio-content" style={{ flex: 1 }}>
        <div className="trw-radio-label" style={{ fontSize: 13.5, fontWeight: 600, color: C.text }}>{label}</div>
        {hint && <div className="trw-radio-hint" style={{ fontSize: 11.5, color: C.muted, marginTop: 1 }}>{hint}</div>}
      </div>
      <span className="trw-radio-indicator" style={{
        width: 20, height: 20, borderRadius: "50%", flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        border: selected ? "none" : "1.5px solid #c9c9c9",
        background: selected ? C.accent : "transparent",
        color: C.onAccent,
        boxSizing: "border-box",
      }}>
        {selected && <span className="trw-dot-check"><IconCheck /></span>}
      </span>
    </div>
  );
}

export const STEPS = ["Business", "Widgets", "Plan"];

// Flat position across the whole wizard: 0=business type, 1=dropshipper
// question, 2=widgets, 3=plan. Persisted to Store.onboardingStep so a
// merchant who closes the tab (or dismisses the popup) resumes exactly here
// next time, instead of restarting from step 1.
export const flatStepFor = (step, subStep) => (step === 0 ? subStep : step + 1);

/* ── Preview step: shows that the widget needs no code, right in Customize ── */
export function WidgetPreviewStep() {
  const menuItems = ["Image", "Rich text", "Featured product"];
  return (
    <div className="trw-widget-preview">
      <div className="trw-widget-preview-title" style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 4 }}>
        Your widget is already there
      </div>
      <p className="trw-widget-preview-description" style={{ fontSize: 13, color: C.muted, margin: "0 0 16px", lineHeight: 1.55 }}>
        No code to paste anywhere. Once setup is done, open your theme&apos;s <strong className="trw-widget-preview-customize">Customize</strong> editor,
        add a block, and Trust Reviews is right there under Apps.
      </p>

      <div className="trw-widget-preview-window" style={{
        border: "1px solid #e3e3e3", borderRadius: 10, overflow: "hidden", marginBottom: 16,
      }}>
        <div className="trw-widget-preview-toolbar" style={{
          background: "#f3f4f6", padding: "9px 14px", display: "flex", gap: 6, alignItems: "center",
          borderBottom: `1px solid ${C.border}`,
        }}>
          <span className="trw-widget-preview-window-close" style={{ width: 8, height: 8, borderRadius: "50%", background: "#f28b82" }} />
          <span className="trw-widget-preview-window-minimize" style={{ width: 8, height: 8, borderRadius: "50%", background: "#fbbc04" }} />
          <span className="trw-widget-preview-window-maximize" style={{ width: 8, height: 8, borderRadius: "50%", background: "#81c995" }} />
          <span className="trw-widget-preview-toolbar-title" style={{ fontSize: 11, color: C.muted, marginLeft: 8 }}>Theme customizer — Add block</span>
        </div>
        <div className="trw-widget-preview-menu" style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
          {menuItems.map((label) => (
            <div className="trw-widget-preview-menu-item" key={label} style={{
              padding: "8px 10px", borderRadius: 7, fontSize: 12.5, color: "#6b7280",
              background: "#fafafa", border: "1px solid transparent",
            }}>
              {label}
            </div>
          ))}
          <div className="trw-dot-check" style={{
            padding: "8px 10px", borderRadius: 7, fontSize: 12.5, fontWeight: 600, color: C.accentText,
            background: "#f7f7f7", border: `1.5px solid ${C.accent}`,
            display: "flex", alignItems: "center", justifyContent: "space-between",
          }}>
            <span className="trw-widget-preview-app-name">⭐ Trust Reviews</span>
            <span className="trw-widget-preview-app-badge" style={{
              fontSize: 9.5, fontWeight: 700, letterSpacing: ".03em", color: C.onAccent,
              background: C.accent, borderRadius: 20, padding: "2px 7px",
            }}>APPS</span>
          </div>
        </div>
      </div>

      <ul className="trw-widget-preview-benefits" style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {["No code required", "Works with any theme", "Customize colors & layout anytime"].map((f) => (
          <li className="trw-widget-preview-benefit" key={f} style={{ fontSize: 13, color: "#303030", display: "flex", gap: 7 }}>
            <span className="trw-widget-preview-benefit-check" style={{ color: "#1f7a4d", fontWeight: 600 }}>✓</span>{f}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Plan step ── */
// isSubmitting = a plan choice is in flight (or we're already leaving for
// Shopify's approval screen); pendingAction = which button was pressed, so
// only that one shows the spinner. Buttons keep a fixed size while loading.
export function PlanStep({ devStore, isSubmitting, pendingAction, onAdvance, onFree }) {
  const advancing = isSubmitting && pendingAction === "advance";
  const choosingFree = isSubmitting && pendingAction === "free";
  return (
    <div className="trw-plan-step" style={{ textAlign: "center" }}>
      <div className="trw-plan-title" style={{ fontSize: 18, fontWeight: 600, color: C.text, marginBottom: 6 }}>
        All set! Let&apos;s get your first review faster.
      </div>
      <p className="trw-plan-description" style={{ fontSize: 13, color: C.muted, marginBottom: 22, lineHeight: 1.6, maxWidth: 400, marginLeft: "auto", marginRight: "auto" }}>
        Your Free plan already includes unlimited reviews &amp; storefront widgets.{" "}
        {devStore ? "Development stores get Advanced free:" : "Try Advanced free for 10 days:"}
      </p>

      <div className="trw-plan-features-card" style={{
        background: "#f7f7f7", border: "1px solid #e3e3e3", borderRadius: 10,
        padding: "14px 18px", marginBottom: 20, textAlign: "left",
      }}>
        <ul className="trw-plan-features" style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          {[
            "Product Grouping & custom CSS/JS",
            "Google Reviews sync + unlimited integrations",
            "Review-reward coupons to boost repeat sales",
          ].map((f) => (
            <li className="trw-plan-feature" key={f} style={{ fontSize: 13, color: "#303030", display: "flex", gap: 10, alignItems: "flex-start" }}>
              <span className="trw-plan-feature-check" style={{
                width: 18, height: 18, borderRadius: "50%", background: "#1f7a4d", color: "#fff",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700,
                flexShrink: 0, marginTop: 1,
              }}>✓</span>
              {f}
            </li>
          ))}
        </ul>
      </div>

      <span className="trw-plan-trial-badge" style={{
        display: "inline-block", fontSize: 10.5, fontWeight: 700, letterSpacing: ".05em",
        color: "#1f7a4d", background: "#e7f4ec", borderRadius: 20, padding: "4px 12px",
        marginBottom: 12, textTransform: "uppercase",
      }}>
        {devStore ? "Free for development stores" : "10-day free trial"}
      </span>

      <div className="trw-plan-advance-action">
        <button
          onClick={onAdvance}
          disabled={isSubmitting}
          aria-busy={advancing}
          className="trw-btn-primary"
          style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
            minWidth: 220, minHeight: 40,
            border: "none", borderRadius: 8, padding: "0 24px",
            background: C.accent, fontFamily: "inherit",
            color: "#fff", fontSize: 14, fontWeight: 600,
            cursor: isSubmitting ? "default" : "pointer",
            opacity: isSubmitting && !advancing ? 0.55 : 1,
            transition: "opacity .2s ease",
          }}
        >
          {advancing ? "Starting your trial…" : devStore ? "Try Advanced" : "Try Advanced for $0"}
          {advancing ? <span className="trw-spinner" aria-hidden="true" /> : <IconChevronRight />}
        </button>
      </div>
      <div className="trw-plan-pricing-note" style={{ fontSize: 11.5, color: C.muted, marginTop: 12 }}>
        {devStore ? "Free for development and testing." : "Free for 10 days. Then $9.99/month. Cancel anytime."}
      </div>

      <div className="trw-plan-free-action" style={{ marginTop: 14 }}>
        <button
          onClick={onFree}
          disabled={isSubmitting}
          aria-busy={choosingFree}
          className="trw-btn-ghost"
          style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            border: "none", background: "none", cursor: isSubmitting ? "default" : "pointer",
            color: "#303030", fontSize: 13, fontWeight: 600, padding: "6px 10px", borderRadius: 8, fontFamily: "inherit",
            textDecoration: "underline", textUnderlineOffset: 3,
            opacity: isSubmitting && !choosingFree ? 0.55 : 1, transition: "opacity .2s ease",
          }}
        >
          Continue with the Free plan
          {choosingFree && <span className="trw-spinner" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

/* ── Step indicator + card + nav buttons — the reusable wizard body ── */
export function OnboardingCard({
  step, businessSubStep, form, setForm,
  devStore, isSubmitting, pendingAction,
  canNext, goNext, goBack, skipStep,
  onAdvance, onFree,
}) {
  const lastStep = STEPS.length - 1;
  const atStart = step === 0 && businessSubStep === 0;
  const title = { fontSize: 16, fontWeight: 600, color: C.text, margin: "0 0 4px" };
  const desc = { fontSize: 13, color: C.muted, margin: "0 0 16px", lineHeight: 1.55 };

  return (
    <>
      <style className="trw-wizard-styles">{WIZARD_CSS}</style>

      {/* Step indicator */}
      <div className="trw-step-indicator" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 22 }}>
        {STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <Fragment key={label}>
              <div className="trw-step-indicator-item" style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span className="trw-dot" style={{
                  width: 24, height: 24, borderRadius: "50%", flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, fontWeight: 600, boxSizing: "border-box",
                  background: done || active ? C.accent : "#fff",
                  color: done || active ? C.onAccent : "#8A8A8A",
                  border: done || active ? "none" : "1.5px solid #c9c9c9",
                }}>
                  {done ? <span className="trw-dot-check" style={{ display: "flex" }}><IconCheck size={13} /></span> : i + 1}
                </span>
                <span className="trw-step-indicator-label" style={{ fontSize: 13, fontWeight: active ? 600 : 500, color: done || active ? C.text : "#8A8A8A", whiteSpace: "nowrap" }}>
                  {label}
                </span>
              </div>
              {i < STEPS.length - 1 && (
                <div className="trw-step-connector" style={{ flex: 1, minWidth: 16, height: 2, borderRadius: 2, background: "#e3e3e3", overflow: "hidden" }}>
                  <div className="trw-connector-fill" style={{ height: "100%", background: C.accent, transform: done ? "scaleX(1)" : "scaleX(0)" }} />
                </div>
              )}
            </Fragment>
          );
        })}
      </div>

      <div className="trw-onboarding-card">
        <div key={`${step}-${businessSubStep}`} className="trw-step">
          {step === 0 && businessSubStep === 0 && (
            <div className="trw-business-step">
              <h2 className="trw-business-title" style={title}>What best describes your business?</h2>
              <p className="trw-business-description" style={desc}>
                This just helps us tailor setup tips to your store. Nothing here affects your plan or pricing.
              </p>
              <div className="trw-business-options" role="radiogroup" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {BUSINESS_TYPES.map((t) => (
                  <RadioCard
                    key={t.value}
                    label={t.value}
                    hint={t.hint}
                    icon={t.icon}
                    selected={form.businessType === t.value}
                    onClick={() => setForm((f) => ({ ...f, businessType: t.value }))}
                  />
                ))}
              </div>
            </div>
          )}

          {step === 0 && businessSubStep === 1 && (
            <div className="trw-dropshipper-step">
              <h2 className="trw-dropshipper-title" style={title}>Are you a dropshipper?</h2>
              <p className="trw-dropshipper-description" style={desc}>
                We&apos;ll match review-request timing to how orders reach your customers.
              </p>
              <div className="trw-dropshipper-options" role="radiogroup" style={{ display: "flex", gap: 8 }}>
                {[
                  { opt: "Yes", icon: <IconTruck />, hint: "Ships from a supplier" },
                  { opt: "No", icon: <IconBox />, hint: "I ship it myself" },
                ].map(({ opt, icon, hint }) => (
                  <div key={opt} style={{ flex: 1 }}>
                    <RadioCard
                      label={opt}
                      hint={hint}
                      icon={icon}
                      selected={form.isDropshipper === opt}
                      onClick={() => setForm((f) => ({ ...f, isDropshipper: opt }))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 1 && <WidgetPreviewStep />}

          {step === 2 && (
            <PlanStep
              devStore={devStore}
              isSubmitting={isSubmitting}
              pendingAction={pendingAction}
              onAdvance={onAdvance}
              onFree={onFree}
            />
          )}
        </div>

        {step < lastStep && (
          <div className="trw-wizard-navigation" style={{
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
            marginTop: 22, paddingTop: 16, borderTop: "1px solid #e3e3e3",
          }}>
            <button
              type="button"
              onClick={goBack}
              disabled={atStart}
              className="trw-btn-secondary"
              style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                minHeight: 32, padding: "0 12px", borderRadius: 8, fontSize: 13, fontWeight: 600, fontFamily: "inherit",
                border: "1px solid #c9c9c9", background: "#fff",
                color: atStart ? "#b5b5b5" : "#303030", cursor: atStart ? "default" : "pointer",
              }}
            >
              <IconChevronLeft /> Back
            </button>
            <div className="trw-wizard-navigation-actions" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={skipStep}
                className="trw-btn-ghost"
                style={{
                  minHeight: 32, padding: "0 12px", borderRadius: 8, border: "none", background: "none",
                  cursor: "pointer", color: C.muted, fontSize: 13, fontWeight: 600, fontFamily: "inherit",
                }}
              >
                Skip
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={!canNext}
                className="trw-btn-primary"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  minHeight: 32, padding: "0 14px", borderRadius: 8, border: "none",
                  background: canNext ? C.accent : "#d4d4d4",
                  color: C.onAccent, fontSize: 13, fontWeight: 600, fontFamily: "inherit",
                  cursor: canNext ? "pointer" : "default",
                }}
              >
                {step === 1 ? "Got it, continue" : "Continue"} <IconChevronRight />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
