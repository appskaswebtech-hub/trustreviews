// app/components/SetupPrompts.jsx
// Dismissible banners that stand in for the two popups that used to open by
// themselves (Built for Shopify 4.3.3: no modal on page load). The merchant
// decides: click the button and the very same wizard / plan dialog opens, or
// dismiss the banner. Which behaviour is live is controlled from the
// database — AppSetting "onboarding.popup" and "upsell.popup" (see
// app/utils/appSettings.server.js). When a flag is "on", app.jsx opens the
// popup directly and this component gets nothing to show.
import { useState } from "react";
import { useFetcher, useLocation } from "react-router";
import AlertBanner from "./AlertBanner";
import EmbeddedOnboardingModal from "./EmbeddedOnboardingModal";
import FreePlanUpsellModal from "./FreePlanUpsellModal";
import { BRAND } from "../utils/brand";

const ACTION_URL = "/app/onboarding-embed";
const button = {
  minHeight: 36, padding: "0 14px", borderRadius: 8, border: "none", cursor: "pointer",
  background: BRAND.blue, color: BRAND.onBlue, fontSize: 14, fontWeight: 600, fontFamily: "inherit",
};
const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, justifyContent: "space-between" };

export default function SetupPrompts({ onboardingPrompt, upsellPrompt }) {
  const { pathname } = useLocation();
  const fetcher = useFetcher();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [upsellOpen, setUpsellOpen] = useState(false);

  const post = (actionType) => {
    const fd = new FormData();
    fd.append("actionType", actionType);
    fetcher.submit(fd, { method: "post", action: ACTION_URL });
  };

  // Only on the home page: nothing to interrupt on the other screens.
  const onHome = pathname === "/app" || pathname === "/app/";

  return (
    <>
      {onHome && onboardingPrompt && !wizardOpen && (
        <div style={{ padding: "12px 16px 0" }}>
          <AlertBanner tone="info" title="Finish setting up Trust Reviews" onDismiss={() => post("dismissPopup")}>
            <div style={row}>
              <span>Answer two quick questions and pick your plan. You can skip this and come back any time.</span>
              <button type="button" style={button} onClick={() => setWizardOpen(true)}>Continue setup</button>
            </div>
          </AlertBanner>
        </div>
      )}

      {onHome && !onboardingPrompt && upsellPrompt && !upsellOpen && (
        <div style={{ padding: "12px 16px 0" }}>
          <AlertBanner tone="info" title="Get more from Trust Reviews with Advanced" onDismiss={() => post("dismissUpsell")}>
            <div style={row}>
              <span>Advanced adds integrations, product groups, review coupons and more, with a 10-day free trial.</span>
              <button type="button" style={button} onClick={() => setUpsellOpen(true)}>See Advanced plan</button>
            </div>
          </AlertBanner>
        </div>
      )}

      {/* Opened by the merchant, so closing it only closes it — the banner stays. */}
      {wizardOpen && onboardingPrompt && (
        <EmbeddedOnboardingModal {...onboardingPrompt} persistDismiss={false} onClose={() => setWizardOpen(false)} />
      )}
      {upsellOpen && <FreePlanUpsellModal onClose={() => setUpsellOpen(false)} />}
    </>
  );
}
