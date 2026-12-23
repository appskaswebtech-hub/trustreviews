import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useSearchParams } from "react-router";

export default function App() {
  const [params] = useSearchParams();
  const shop = params.get("shop") ?? "";
  // The embedded admin (/app/*) has its own chat (components/SupportlyChat).
  // Supportly's widget.js is a ~530 KB bundle (its own React + socket.io);
  // loading it there too blocked the main thread and hurt INP/LCP in the
  // Built for Shopify Core Web Vitals check, so it stays off admin pages.
  const { pathname } = useLocation();
  const loadSupportlyWidget = Boolean(shop) && !pathname.startsWith("/app");

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://cdn.shopify.com/" />
        <link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css" />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
        {loadSupportlyWidget && (
          <script
            defer
            src="https://supportly.kaswebtechsolutions.com/widget.js"
            data-shop={shop}
          />
        )}
      </body>
    </html>
  );
}