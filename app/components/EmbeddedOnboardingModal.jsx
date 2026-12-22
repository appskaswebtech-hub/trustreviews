// app/components/EmbeddedOnboardingModal.jsx
//
// Dismissible onboarding popup shown INSIDE the embedded app (rendered from
// app.jsx, alongside the normal Outlet — never blocks the rest of the app).
// Shown on every load after the one-time standalone page
// (routes/onboarding.jsx) has already been shown once, for as long as
// onboarding isn't finished. Resumes at whatever step/sub-step the merchant
// last reached. Posts to routes/app.onboarding-embed.jsx's action.

import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { STEPS, flatStepFor, OnboardingCard } from "./onboardingWizardUI";

const ACTION_URL = "/app/onboarding-embed";

// persistDismiss=false is for when the merchant opened it themselves from the
// "Finish setup" banner: closing then just closes it, and the banner stays.
export default function EmbeddedOnboardingModal({ initial, initialStep, isDevStore: devStore, persistDismiss = true, onClose }) {
  const [dismissed, setDismissed] = useState(false);
  const fetcher = useFetcher();
  const progressFetcher = useFetcher();
  const [step, setStep] = useState(initialStep >= 2 ? initialStep - 1 : 0);
  // The Business step has a second question ("Are you a dropshipper?") that
  // reveals only after the business-type question is answered — a sub-step
  // within step 0, not a new entry in STEPS/the step indicator.
  const [businessSubStep, setBusinessSubStep] = useState(initialStep === 1 ? 1 : 0);
  const [form, setForm] = useState(initial);
  const [pendingAction, setPendingAction] = useState(null);

  const confirmationUrl = fetcher.data?.confirmationUrl;
  // Still "busy" after the response arrives while we leave for Shopify's
  // approval screen, so the button doesn't flash back to normal first.
  const isSubmitting = fetcher.state !== "idle" || Boolean(confirmationUrl);

  // Breaking out to Shopify's real subscription-approval screen — same
  // App-Bridge-cooperative technique app.jsx's OnboardingBounce uses. A
  // raw window.top.location.href write throws SecurityError from inside a
  // cross-origin iframe; window.open(url, "_top") is allowed once App
  // Bridge (already loaded by AppProvider in app.jsx) has initialized.
  // In an effect, once — not on every render.
  const openedRef = useRef(false);
  useEffect(() => {
    if (confirmationUrl && !openedRef.current) {
      openedRef.current = true;
      window.open(confirmationUrl, "_top");
    }
  }, [confirmationUrl]);

  // Finalized (Free or dev-Advance) — hide right away instead of waiting for
  // app.jsx's loader to revalidate and stop passing this component down.
  if (fetcher.data?.done || dismissed) return null;

  const canNext = () => {
    if (step === 0) return businessSubStep === 0 ? form.businessType.trim() : form.isDropshipper.trim();
    if (step === 1) return true; // widgets step — informational only
    return true;
  };

  const saveProgress = (flatStep, extra = {}) => {
    const fd = new FormData();
    fd.append("actionType", "saveProgress");
    fd.append("onboardingStep", String(flatStep));
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    progressFetcher.submit(fd, { method: "post", action: ACTION_URL });
  };

  const advance = () => {
    if (step === 0 && businessSubStep === 0) {
      setBusinessSubStep(1);
      saveProgress(1, { businessType: form.businessType });
      return;
    }
    const next = Math.min(step + 1, STEPS.length - 1);
    const extra = step === 0 ? { isDropshipper: form.isDropshipper } : {};
    setBusinessSubStep(0);
    setStep(next);
    saveProgress(flatStepFor(next, 0), extra);
  };

  const goNext = () => canNext() && advance();
  const goBack = () => {
    if (step === 0 && businessSubStep === 1) { setBusinessSubStep(0); return; }
    setStep((s) => Math.max(s - 1, 0));
  };
  const skipStep = () => advance();

  const submitPlan = (actionType) => {
    if (isSubmitting) return;
    setPendingAction(actionType);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    fd.append("actionType", actionType);
    fetcher.submit(fd, { method: "post", action: ACTION_URL });
  };

  // Persist the dismiss so app.jsx stops showing this popup on later opens —
  // otherwise a refresh re-mounts the component with dismissed reset to
  // false and the popup comes right back.
  const dismiss = () => {
    setDismissed(true);
    onClose?.();
    if (!persistDismiss) return;
    const fd = new FormData();
    fd.append("actionType", "dismissPopup");
    progressFetcher.submit(fd, { method: "post", action: ACTION_URL });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trw-onboarding-title"
      className="trw-modal-overlay"
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,.5)",
        backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
        fontFamily: "var(--app-font-family)",
        animation: "trwOverlayIn 180ms ease",
      }}
    >
      <style className="trw-modal-styles">{`
        @keyframes trwOverlayIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes trwModalIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .trw-modal-close:hover { background: #f1f1f1 !important; }
        .trw-modal-close:focus-visible { outline: 2px solid #005bd3; outline-offset: 1px; }
        @media (max-width: 640px) { .trw-modal-overlay { padding: 10px !important; } .trw-modal-body { padding: 16px !important; } }
      `}</style>
      <div
        className="trw-modal-container"
        style={{
          background: "#fff", borderRadius: 16, width: "100%", maxWidth: 640, maxHeight: "92vh",
          display: "flex", flexDirection: "column", overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,.25)",
          animation: "trwModalIn 220ms ease",
        }}
      >
        <div className="trw-modal-header" style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
          padding: "14px 16px 14px 20px", borderBottom: "1px solid #e3e3e3", background: "#f7f7f7",
        }}>
          <div className="trw-modal-heading">
            <h2 id="trw-onboarding-title" className="trw-modal-title" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#303030" }}>
              Quick store setup
            </h2>
            <div className="trw-modal-subtitle" style={{ fontSize: 12.5, color: "#616161", marginTop: 2 }}>
              Takes less than a minute. You can skip any step.
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close"
            className="trw-modal-close"
            style={{
              width: 32, height: 32, borderRadius: 8, flexShrink: 0, border: "none",
              background: "transparent", color: "#4a4a4a", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M13.97 15.03a.75.75 0 1 0 1.06-1.06L11.06 10l3.97-3.97a.75.75 0 0 0-1.06-1.06L10 8.94 6.03 4.97a.75.75 0 0 0-1.06 1.06L8.94 10l-3.97 3.97a.75.75 0 1 0 1.06 1.06L10 11.06l3.97 3.97Z" /></svg>
          </button>
        </div>

        <div className="trw-modal-body" style={{ padding: 20, overflowY: "auto" }}>
          <OnboardingCard
            step={step}
            businessSubStep={businessSubStep}
            form={form}
            setForm={setForm}
            devStore={devStore}
            isSubmitting={isSubmitting}
            pendingAction={pendingAction}
            canNext={canNext()}
            goNext={goNext}
            goBack={goBack}
            skipStep={skipStep}
            onAdvance={() => submitPlan("advance")}
            onFree={() => submitPlan("free")}
          />
        </div>
      </div>
    </div>
  );
}
