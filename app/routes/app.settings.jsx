// app/routes/app.settings.jsx
// "Settings" in the app sidebar. The settings pages keep their own URLs and
// share a left menu (components/SettingsLayout), so this opens the first one.
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { SETTINGS_SECTIONS } from "../components/SettingsLayout";

// The first page that opens inside the settings layout. "standalone" links
// (Widgets, Collect reviews) open on their own, without the settings menu.
export const FIRST_SETTINGS_PAGE = SETTINGS_SECTIONS
  .flatMap((s) => s.links)
  .find((l) => !l.standalone && !l.promo).to;

export async function loader({ request }) {
  await authenticate.admin(request);
  const url = new URL(request.url);
  return redirect(`${FIRST_SETTINGS_PAGE}${url.search}`);
}

export default function SettingsIndex() {
  return null;
}
