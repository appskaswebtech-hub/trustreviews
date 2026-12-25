// app/routes/app.settings.jsx
// "Settings" in the app sidebar. The settings pages keep their own URLs and
// share a left menu (components/SettingsLayout), so this opens the first one.
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";

export async function loader({ request }) {
  await authenticate.admin(request);
  const url = new URL(request.url);
  return redirect(`/app/collect-reviews${url.search}`);
}

export default function SettingsIndex() {
  return null;
}
