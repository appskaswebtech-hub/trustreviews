// Public privacy policy: /privacy-policy
// No loader and no authenticate.admin(), so anyone can open it without a
// shop session (Shopify App Store listing, merchants, shoppers).
//
// Keep this text in step with what the app really does. When a new service
// starts receiving data, add it to the "Services we use" list below.

const LOGO_URL = "/images/trust-reviews-logo.png";
const APP_NAME = "Trust Reviews";
const WEBSITE = "https://trustreviews.kaswebtechsolutions.com";
const LAST_UPDATED = "December 22, 2026";
// Privacy questions go here. Leave empty to point people to the in-app
// support chat instead.
const CONTACT_EMAIL = "apps.kaswebtech@gmail.com";

export const links = () => [{ rel: "icon", type: "image/png", href: LOGO_URL }];

export const meta = () => [
  { title: `Privacy Policy | ${APP_NAME}` },
  { name: "description", content: `How ${APP_NAME} collects, uses, shares and deletes information for Shopify merchants and their customers.` },
  { name: "robots", content: "index, follow" },
];

const SECTIONS = [
  { id: "overview", title: "1. Overview" },
  { id: "collect", title: "2. Information we collect" },
  { id: "use", title: "3. How we use information" },
  { id: "share", title: "4. Services we use and sharing" },
  { id: "cookies", title: "5. Cookies and browser storage" },
  { id: "retention", title: "6. Data retention and deletion" },
  { id: "rights", title: "7. Your rights" },
  { id: "security", title: "8. Security" },
  { id: "transfers", title: "9. International transfers" },
  { id: "children", title: "10. Children" },
  { id: "changes", title: "11. Changes to this policy" },
  { id: "contact", title: "12. Contact us" },
];

const SERVICES = [
  ["Shopify", "Hosts your store, handles app installation and billing, and sends us the store, product and customer information the app needs.", "Always"],
  ["Our hosting provider", "Runs our servers and database where app data and uploaded review photos and videos are stored.", "Always"],
  ["Anthropic (Claude AI)", "Review text, to write review summaries and detect review sentiment.", "Only if the merchant uses AI summary or sentiment features"],
  ["Microsoft Azure Translator", "Review, reply and Q&A text, to show it in the shopper's language.", "Only if the merchant connects it"],
  ["Klaviyo, Omnisend, Mailchimp, HubSpot", "Reviewer name, email, rating, review text and product, so the merchant can run email and SMS automations.", "Only if the merchant connects them"],
  ["Zapier or a custom webhook URL", "Review events (reviewer name, email, rating, review text, product) sent to the address the merchant enters.", "Only if the merchant sets it up"],
  ["Shopify Flow", "Review events, to trigger the merchant's own Flow workflows.", "Only if the merchant enables it"],
  ["Google (Merchant Center, Business Profile, Places)", "Approved reviews for Google Shopping, and importing the store's public Google reviews.", "Only if the merchant connects them"],
  ["Instagram and Facebook (Meta)", "Access to the merchant's own media, to show it in storefront widgets.", "Only if the merchant connects them"],
  ["Supportly", "Messages and files the merchant sends through the in-app support chat.", "Only when the merchant uses support chat"],
];

const CSS = `
html, body { margin:0; padding:0; }
.pp-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; }
.pp { --text:#303030; --muted:#616161; --border:#e3e3e3; --bg:#f1f1f1; --navy:#10224A;
  margin:0; min-height:100vh; background:var(--bg); color:var(--text);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height:1.65; }
.pp * { box-sizing:border-box; }
.pp-top { background:#fff; border-bottom:1px solid var(--border); }
.pp-top-in { max-width:960px; margin:0 auto; padding:14px 20px; display:flex; align-items:center; gap:10px; }
.pp-logo { width:32px; height:32px; border-radius:8px; object-fit:contain; }
.pp-brand { font-weight:600; font-size:16px; color:var(--navy); text-decoration:none; }
.pp-wrap { max-width:960px; margin:0 auto; padding:28px 20px 56px; display:grid; grid-template-columns:220px minmax(0,1fr); gap:24px; align-items:start; }
.pp-toc { position:sticky; top:20px; background:#fff; border:1px solid var(--border); border-radius:12px; padding:14px; }
.pp-toc strong { display:block; font-size:12px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); margin-bottom:8px; }
.pp-toc a { display:block; font-size:13px; color:var(--text); text-decoration:none; padding:4px 6px; border-radius:6px; }
.pp-toc a:hover { background:#f7f7f7; }
.pp-card { background:#fff; border:1px solid var(--border); border-radius:12px; padding:28px 32px; }
.pp h1 { font-size:28px; line-height:1.25; color:var(--navy); margin:0 0 6px; }
.pp-updated { font-size:13px; color:var(--muted); margin:0 0 20px; }
.pp-summary { background:#f7f7f7; border:1px solid var(--border); border-radius:10px; padding:14px 18px; margin:0 0 8px; font-size:14px; }
.pp-summary ul { margin:6px 0 0; padding-left:20px; }
.pp h2 { font-size:18px; color:var(--navy); margin:30px 0 8px; scroll-margin-top:16px; }
.pp h3 { font-size:15px; margin:18px 0 6px; }
.pp p, .pp li { font-size:14.5px; }
.pp ul { padding-left:22px; margin:6px 0 12px; }
.pp li { margin:3px 0; }
.pp a { color:#2B6CB0; }
.pp-table { width:100%; border-collapse:collapse; margin:10px 0 6px; font-size:13.5px; }
.pp-table th, .pp-table td { text-align:left; vertical-align:top; padding:10px 12px; border-bottom:1px solid var(--border); }
.pp-table th { background:#f7f7f7; font-weight:600; }
.pp-table td:first-child { font-weight:600; width:28%; }
.pp-table td:last-child { width:24%; color:var(--muted); }
.pp-foot { max-width:960px; margin:0 auto; padding:0 20px 40px; font-size:12.5px; color:var(--muted); text-align:center; }
@media (max-width:780px) {
  .pp-wrap { grid-template-columns:minmax(0,1fr); padding:16px 12px 40px; }
  .pp-toc { position:static; }
  .pp-card { padding:22px 18px; }
  .pp-table { min-width:560px; }
}
`;

export default function PrivacyPolicy() {
  const contact = CONTACT_EMAIL
    ? <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    : <>the <strong>Support</strong> chat inside the {APP_NAME} app in your Shopify admin</>;

  return (
    <div className="pp">
      <style>{CSS}</style>

      <header className="pp-top">
        <div className="pp-top-in">
          <img className="pp-logo" src={LOGO_URL} alt="" width={32} height={32} />
          <a className="pp-brand" href={WEBSITE}>{APP_NAME}</a>
        </div>
      </header>

      <div className="pp-wrap">
        <nav className="pp-toc" aria-label="Contents">
          <strong>Contents</strong>
          {SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}
        </nav>

        <main className="pp-card">
          <h1>Privacy Policy</h1>
          <p className="pp-updated">Last updated: {LAST_UPDATED}</p>

          <div className="pp-summary">
            <strong>In short</strong>
            <ul>
              <li>{APP_NAME} is a Shopify app that collects and shows product reviews and Q&amp;A on Shopify stores.</li>
              <li>We only use data to run the app for the merchant who installed it. We do not sell personal information.</li>
              <li>Data goes to other services only when needed to run the app, or when the merchant connects that service.</li>
              <li>When a merchant uninstalls the app, their store&apos;s data is deleted when Shopify asks us to (48 hours after uninstall).</li>
            </ul>
          </div>

          <h2 id="overview">1. Overview</h2>
          <p>
            This policy explains how {APP_NAME} (&quot;we&quot;, &quot;us&quot;, &quot;the app&quot;) handles information when a Shopify
            merchant installs and uses the app, and when that merchant&apos;s customers (&quot;shoppers&quot;) view or write
            reviews and questions on the merchant&apos;s store.
          </p>
          <p>
            For shopper information, the merchant decides how it is used and is the data controller. We process it on the
            merchant&apos;s behalf, as a data processor, to provide the app. Shoppers with questions about a store&apos;s
            reviews can also contact that store directly.
          </p>

          <h2 id="collect">2. Information we collect</h2>
          <h3>From merchants</h3>
          <ul>
            <li><strong>Store details from Shopify:</strong> shop domain, store name, store language, plan and the access token Shopify gives the app.</li>
            <li><strong>Product details:</strong> product IDs, titles, images and handles, used to link reviews to products. This uses the <em>read_products</em> permission.</li>
            <li><strong>Customer email lookup:</strong> when a merchant opens a customer in their Shopify admin, the app reads that customer&apos;s email to show the reviews they wrote. This uses the <em>read_customers</em> permission. We do not read orders or payment details.</li>
            <li><strong>App settings:</strong> widget designs, review form settings, coupons, custom code and other choices made in the app.</li>
            <li><strong>Integration keys:</strong> API keys or connection tokens for services the merchant connects (for example Klaviyo or Google).</li>
            <li><strong>Support and feedback:</strong> messages sent through the in-app support chat and answers to in-app feedback questions.</li>
          </ul>
          <h3>From shoppers</h3>
          <ul>
            <li><strong>Reviews:</strong> name, email address, star rating, review title and text, photos or videos, the product reviewed and the date.</li>
            <li><strong>Questions:</strong> name, email address and question text.</li>
            <li><strong>Helpful votes:</strong> the Shopify customer ID of a logged-in shopper, or a random ID stored in the browser for guests, so each person votes once.</li>
            <li><strong>Spam protection:</strong> the IP address and customer ID of a person submitting a review, question or upload. It is kept in server memory for about 10 minutes to limit repeated submissions, and is not saved to our database.</li>
          </ul>
          <p>We do not collect payment card details. Billing for the app is handled entirely by Shopify.</p>

          <h2 id="use">3. How we use information</h2>
          <ul>
            <li>Show reviews, ratings, photos and Q&amp;A on the merchant&apos;s storefront.</li>
            <li>Let the merchant approve, reply to, hide, import, export and manage reviews.</li>
            <li>Send review-reward coupon codes and review events, when the merchant turns these features on.</li>
            <li>Create review summaries, sentiment labels and translations, when the merchant uses these features.</li>
            <li>Prevent spam and abuse, and keep the app secure.</li>
            <li>Provide support, fix problems and improve the app.</li>
          </ul>
          <p>We do not sell personal information, and we do not use shopper data for our own advertising.</p>

          <h2 id="share">4. Services we use and sharing</h2>
          <p>We share information only with the services below, and only as described:</p>
          <div className="pp-table-wrap">
          <table className="pp-table">
            <thead>
              <tr><th scope="col">Service</th><th scope="col">What it receives and why</th><th scope="col">When</th></tr>
            </thead>
            <tbody>
              {SERVICES.map(([name, what, when]) => (
                <tr key={name}><td>{name}</td><td>{what}</td><td>{when}</td></tr>
              ))}
            </tbody>
          </table>
          </div>
          <p>
            Each of these services handles data under its own privacy policy. We may also share information if the law
            requires it, to protect our rights or users, or as part of a business transfer such as a merger, under the
            same protections described here.
          </p>

          <h2 id="cookies">5. Cookies and browser storage</h2>
          <p>
            The storefront widgets do not use advertising or tracking cookies. They save a random voter ID and the
            shopper&apos;s own helpful votes in the browser&apos;s local storage, so the same vote is not counted twice. A
            shopper can clear this at any time by clearing their browser data. Inside the Shopify admin, Shopify uses its
            own session cookies to keep merchants signed in.
          </p>

          <h2 id="retention">6. Data retention and deletion</h2>
          <ul>
            <li>We keep data while the merchant has the app installed, so the reviews keep showing on their store.</li>
            <li>A merchant can delete any review, question or photo from the app at any time.</li>
            <li>
              <strong>Shopper deletion requests:</strong> when Shopify sends us a customer data deletion request, we delete
              that shopper&apos;s reviews, questions and uploaded photos or videos for that store.
            </li>
            <li>
              <strong>Shopper data requests:</strong> the only shopper data we hold is the reviews and questions they
              submitted. The merchant can see and export these in the app at any time to answer a request, and we will
              help if asked.
            </li>
            <li>
              <strong>Uninstall:</strong> 48 hours after a merchant uninstalls the app, Shopify asks us to delete the
              store&apos;s data, and we delete the store&apos;s reviews, questions, settings, connections and uploaded files.
            </li>
            <li>Server logs and backups may keep copies for a limited time for security and recovery.</li>
          </ul>

          <h2 id="rights">7. Your rights</h2>
          <p>
            Depending on where you live (for example under the GDPR in the EU and UK, or the CCPA in California), you may
            have the right to access, correct, delete or export your personal information, and to object to or limit some
            uses of it.
          </p>
          <ul>
            <li><strong>Shoppers:</strong> please contact the store where you left the review. The store can edit or delete it in the app, or ask us to help. You can also contact us directly.</li>
            <li><strong>Merchants:</strong> you can manage your data in the app at any time, or contact us.</li>
          </ul>
          <p>We will respond within the time required by law, and we will not treat you differently for using these rights.</p>

          <h2 id="security">8. Security</h2>
          <p>
            Data is sent over encrypted HTTPS connections. Storefront requests are verified with Shopify&apos;s signed app
            proxy, admin access requires a valid Shopify session, and access to our servers and database is restricted.
            No system is completely secure, but we work to protect your information and fix problems quickly.
          </p>

          <h2 id="transfers">9. International transfers</h2>
          <p>
            Our servers and the services listed above may be located in countries other than yours, including the United
            States. When data moves between countries, we rely on the protections provided by those services and by
            applicable law.
          </p>

          <h2 id="children">10. Children</h2>
          <p>
            The app is meant for businesses and is not directed at children. We do not knowingly collect information from
            children under 16. If you believe a child has submitted personal information, contact us and we will delete it.
          </p>

          <h2 id="changes">11. Changes to this policy</h2>
          <p>
            We may update this policy when the app changes or the law requires it. The &quot;Last updated&quot; date at the top
            shows when it last changed. Continuing to use the app after a change means the updated policy applies.
          </p>

          <h2 id="contact">12. Contact us</h2>
          <p>
            For privacy questions or requests, contact us through {contact}.
            You can also visit <a href={WEBSITE}>{WEBSITE.replace("https://", "")}</a>.
          </p>
        </main>
      </div>

      <footer className="pp-foot">© 2026 {APP_NAME}. All rights reserved.</footer>
    </div>
  );
}
