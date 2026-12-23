// Public privacy policy: /privacy-policy
// No loader and no authenticate.admin(), so anyone can open it without a
// shop session (Shopify App Store listing, merchants, shoppers).
//
// Same structure as our other apps' policies (KAS Web Tech Solutions), with
// Trust Reviews' own facts. Keep the text in step with what the app really
// does: when a new service starts receiving data, add it to SERVICES.

const LOGO_URL = "/images/trust-reviews-icon.png";
const APP_NAME = "Trust Reviews";
const COMPANY = "KAS Web Tech Solutions";
const HOME_URL = "/home";
const LAST_UPDATED = "22 December 2026";
const CONTACT_EMAIL = "apps.kaswebtech@gmail.com";

export const links = () => [{ rel: "icon", type: "image/png", href: LOGO_URL }];

export const meta = () => [
  { title: `Privacy Policy | ${APP_NAME}` },
  { name: "description", content: `How ${APP_NAME} by ${COMPANY} collects, uses, stores and deletes information.` },
  { name: "robots", content: "index, follow" },
];

const SERVICES = [
  ["Shopify", <>We use the Shopify Admin API to authenticate merchants and read the store, product and customer email data the app needs. Shopify&apos;s own <a href="https://www.shopify.com/legal/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> applies to data processed through their platform.</>],
  ["Anthropic (Claude AI)", "Review text is sent to write review summaries and detect review sentiment, only when the merchant uses these features."],
  ["Microsoft Azure Translator", "Review, reply and Q&A text is sent to show it in the shopper's language, only if the merchant connects it."],
  ["Klaviyo, Omnisend, Mailchimp, HubSpot", "Reviewer name, email, rating, review text and product are sent so the merchant can run email and SMS automations, only if the merchant connects them."],
  ["Zapier or a custom webhook URL", "Review events are sent to the address the merchant enters, only if the merchant sets it up."],
  ["Shopify Flow", "Review events trigger the merchant's own Flow workflows, only if the merchant enables it."],
  ["Google (Merchant Center, Business Profile, Places)", "Approved reviews are shared with Google Shopping, and the store's public Google reviews can be imported, only if the merchant connects them."],
  ["Instagram and Facebook (Meta)", "Used to show the merchant's own media in storefront widgets, only if the merchant connects them."],
  ["Supportly", "Handles messages and files the merchant sends through the in-app support chat."],
];

const CSS = `
html, body { margin:0; padding:0; }
.pp { --text:#303030; --muted:#616161; --border:#e3e3e3; --bg:#f1f1f1; --navy:#10224A; --accent:#303030;
  min-height:100vh; background:var(--bg); color:var(--text);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height:1.7; }
.pp * { box-sizing:border-box; }
.pp a { color:#2B6CB0; }
.pp a:focus-visible { outline:2px solid #005bd3; outline-offset:2px; }

.pp-top { background:#fff; border-bottom:1px solid var(--border); }
.pp-top-in { max-width:1120px; margin:0 auto; padding:12px 24px; display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:12px; }
.pp .pp-brand { display:inline-flex; align-items:center; gap:10px; font-weight:700; font-size:17px; color:var(--navy); text-decoration:none; }
.pp-brand img { width:30px; height:30px; border-radius:8px; object-fit:contain; }
.pp .pp-back { font-size:13px; color:var(--muted); text-decoration:none; }
.pp .pp-back:hover { color:var(--text); }
.pp .pp-cta { justify-self:end; display:inline-flex; align-items:center; min-height:34px; padding:0 16px; border-radius:8px; background:var(--accent); color:#fff; font-size:13px; font-weight:600; text-decoration:none; }
.pp .pp-cta:hover { background:#1a1a1a; }

.pp-hero { text-align:center; padding:48px 20px 36px; }
.pp-pill { display:inline-block; font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:var(--muted); background:#fff; border:1px solid var(--border); border-radius:999px; padding:4px 12px; }
.pp-hero h1 { font-size:40px; line-height:1.2; color:var(--navy); margin:18px 0 10px; letter-spacing:-.01em; }
.pp-hero h1 span { color:#2B6CB0; font-style:italic; }
.pp-updated { font-size:13px; color:var(--muted); margin:0; }

.pp-main { max-width:720px; margin:0 auto; padding:0 20px 56px; display:flex; flex-direction:column; gap:20px; }
.pp-sec { background:#fff; border:1px solid var(--border); border-radius:14px; padding:26px 30px; }
.pp-sec h2 { font-size:20px; color:var(--navy); margin:0 0 16px; padding-bottom:14px; border-bottom:1px solid var(--border); }
.pp-sec h2 .n { color:#2B6CB0; margin-right:4px; }
.pp-sec p, .pp-sec li { font-size:14.5px; }
.pp-sec p { margin:0 0 12px; }
.pp-sec p:last-child { margin-bottom:0; }
.pp-sec ul { list-style:none; padding:0; margin:0 0 14px; display:flex; flex-direction:column; gap:10px; }
.pp-sec li { position:relative; padding-left:18px; }
.pp-sec li::before { content:""; position:absolute; left:2px; top:.7em; width:6px; height:6px; border-radius:50%; background:#2B6CB0; }
.pp-sec code { font-size:12.5px; background:#f1f1f1; border:1px solid var(--border); border-radius:4px; padding:1px 5px; }

.pp-mail { display:flex; align-items:center; gap:14px; background:#f7f7f7; border:1px solid var(--border); border-radius:10px; padding:14px 16px; margin:4px 0 14px; }
.pp-mail-icon { width:38px; height:38px; border-radius:8px; background:#fff; border:1px solid var(--border); display:flex; align-items:center; justify-content:center; color:var(--text); flex-shrink:0; }
.pp-mail small { display:block; font-size:10.5px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; color:var(--muted); line-height:1.4; }
.pp-mail a { font-weight:600; text-decoration:none; word-break:break-all; }

.pp-foot { border-top:1px solid var(--border); background:#fff; }
.pp-foot-in { max-width:1120px; margin:0 auto; padding:18px 24px; display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:12px; font-size:12.5px; color:var(--muted); }
.pp-foot nav { display:flex; flex-wrap:wrap; justify-content:center; gap:6px 18px; }
.pp .pp-foot nav a { color:var(--muted); text-decoration:none; }
.pp .pp-foot nav a:hover { color:var(--text); }
.pp-foot .copy { justify-self:end; }

@media (max-width:700px) {
  .pp-top-in { grid-template-columns:1fr auto; }
  .pp .pp-back { display:none; }
  .pp-hero { padding:32px 16px 24px; }
  .pp-hero h1 { font-size:30px; }
  .pp-main { padding:0 12px 40px; gap:14px; }
  .pp-sec { padding:20px 18px; }
  .pp-foot-in { grid-template-columns:1fr; justify-items:center; text-align:center; }
  .pp-foot .copy { justify-self:center; }
}
@media print {
  .pp { background:#fff; }
  .pp .pp-cta, .pp .pp-back { display:none; }
  .pp-sec { border:none; padding:0 0 12px; }
}
`;

// Plain render helper (not a component): one card per policy section.
function sec(n, title, children) {
  return (
    <section className="pp-sec" aria-labelledby={`s${n}`}>
      <h2 id={`s${n}`}><span className="n">{n}.</span> {title}</h2>
      {children}
    </section>
  );
}

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

export default function PrivacyPolicy() {
  return (
    <div className="pp">
      {/* Static CSS set as HTML, so its quotes aren't escaped (that broke hydration). */}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <header className="pp-top">
        <div className="pp-top-in">
          <a className="pp-brand" href={HOME_URL}>
            <img src={LOGO_URL} alt="" width={30} height={30} />
            {APP_NAME}
          </a>
          <a className="pp-back" href={HOME_URL}>← Back to Home</a>
          <a className="pp-cta" href={`mailto:${CONTACT_EMAIL}`}>Contact Support</a>
        </div>
      </header>

      <div className="pp-hero">
        <span className="pp-pill">Legal</span>
        <h1>Privacy <span>Policy</span></h1>
        <p className="pp-updated">Last updated: {LAST_UPDATED}</p>
      </div>

      <main className="pp-main">
        {sec(1, "Introduction", <>
          <p>
            Welcome to {APP_NAME} (&quot;the App&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;), a Shopify application developed
            and operated by {COMPANY}. This Privacy Policy explains how we collect, use, disclose, and protect information
            when you install and use the {APP_NAME} app on your Shopify store, and when your customers view or write
            reviews and questions on your store.
          </p>
          <p>
            By installing or using {APP_NAME}, you agree to the collection and use of information as described in this
            policy. If you do not agree, please uninstall the app from your Shopify store.
          </p>
        </>)}

        {sec(2, "Information We Collect", <>
          <p>We collect the following types of information in order to provide and improve our service:</p>
          <ul>
            <li><strong>Store Information:</strong> your Shopify store domain (e.g. your-store.myshopify.com), store name, language, plan, installed date, and the app access token required to communicate with the Shopify Admin API.</li>
            <li><strong>Product Data:</strong> product IDs, titles, images and handles, used to link reviews to the right products.</li>
            <li><strong>Reviews and Questions:</strong> the name, email address, star rating, review title and text, photos or videos, and question text that your customers submit on your storefront.</li>
            <li><strong>Customer Identifiers:</strong> Shopify customer IDs (numeric) of logged-in shoppers and an anonymous guest identifier stored in the browser&apos;s localStorage, used for helpful votes. When you open a customer in your Shopify admin, the app reads that customer&apos;s email to show the reviews they wrote.</li>
            <li><strong>Session Data:</strong> OAuth session tokens used to authenticate your merchant account with Shopify.</li>
            <li><strong>Store Settings:</strong> configuration preferences you set within the app (e.g. widget designs, colours, review form, coupons, custom code) and API keys for services you choose to connect.</li>
            <li><strong>Spam Protection:</strong> the IP address of a person submitting a review, question or upload, kept in server memory for about 10 minutes to limit repeated submissions. It is not saved to our database.</li>
          </ul>
          <p>We do not collect payment card details. Billing for the app is handled entirely by Shopify.</p>
        </>)}

        {sec(3, "How We Use Your Information", <>
          <p>The information we collect is used exclusively to provide the {APP_NAME} service:</p>
          <ul>
            <li>To collect, display and manage product reviews, ratings, photos and Q&amp;A on your storefront.</li>
            <li>To let you approve, reply to, hide, import and export reviews from your merchant dashboard.</li>
            <li>To send review-reward coupon codes and review events when you turn these features on.</li>
            <li>To create review summaries, sentiment labels and translations when you use these features.</li>
            <li>To prevent spam and abuse, and to maintain your store&apos;s customisation settings within the app.</li>
            <li>To authenticate and maintain a secure session between the app and your Shopify store.</li>
          </ul>
          <p>We do not sell, rent, or share your data or your customers&apos; data with any third parties for marketing or advertising purposes.</p>
        </>)}

        {sec(4, "Data Storage & Security", <>
          <p>All data collected by {APP_NAME}, including uploaded review photos and videos, is stored in a secured database and storage on our servers. We implement industry-standard security measures including:</p>
          <ul>
            <li>HTTPS/TLS encryption for all data in transit.</li>
            <li>Signed Shopify app proxy requests for the storefront, and a valid Shopify session for the admin.</li>
            <li>Access controls limiting who can access the production database.</li>
          </ul>
          <p>While we take all reasonable precautions to protect your data, no method of transmission over the internet is 100% secure. We cannot guarantee absolute security.</p>
        </>)}

        {sec(5, "Data Retention", <>
          <p>We retain your store&apos;s data for as long as {APP_NAME} is installed on your Shopify store, so your reviews keep showing. You can delete any review, question or photo from the app at any time.</p>
          <ul>
            <li>When a customer asks Shopify to delete their data, we delete that customer&apos;s reviews, questions and uploaded photos or videos for your store.</li>
            <li>When you uninstall the app, OAuth session tokens are invalidated by Shopify automatically.</li>
            <li>48 hours after you uninstall, Shopify asks us to delete your store&apos;s data, and we permanently delete your store&apos;s reviews, questions, settings, connections and uploaded files.</li>
          </ul>
          <p>To request earlier deletion of your store&apos;s data, please contact us at {mail}.</p>
        </>)}

        {sec(6, "Third-Party Services", <>
          <p>{APP_NAME} works with the following third-party services. Apart from Shopify and Supportly, each one is used only when you turn on or connect the related feature:</p>
          <ul>
            {SERVICES.map(([name, text]) => (
              <li key={name}><strong>{name}:</strong> {text}</li>
            ))}
          </ul>
          <p>Each service handles data under its own privacy policy. We do not use any third-party analytics, advertising, or tracking services within the {APP_NAME} app.</p>
        </>)}

        {sec(7, "Cookies & Local Storage", <>
          <p>
            {APP_NAME} uses the browser&apos;s <code>localStorage</code> on your customers&apos; devices to store an anonymous voter
            identifier and their own helpful votes, so the same vote is not counted twice.
          </p>
          <p>No tracking cookies are placed on your customers&apos; devices by {APP_NAME}. Inside the Shopify admin, Shopify uses its own session cookies to keep you signed in.</p>
        </>)}

        {sec(8, "Your Rights", <>
          <p>As a merchant using {APP_NAME}, you have the right to:</p>
          <ul>
            <li>Access the data we hold about your store at any time by contacting us.</li>
            <li>Request correction of any inaccurate data.</li>
            <li>Request deletion of all your store&apos;s data by uninstalling the app and contacting us.</li>
            <li>Restrict or object to certain types of data processing.</li>
          </ul>
          <p>
            Your customers also have the right to access, correct or delete the reviews and questions they submitted. You
            can action this on their behalf in the app, or direct them to contact us. Depending on where they live (for
            example under the GDPR or the CCPA), these rights may be protected by law, and we will not treat anyone
            differently for using them.
          </p>
        </>)}

        {sec(9, "Children's Privacy", <>
          <p>{APP_NAME} is not directed at children under the age of 13. We do not knowingly collect personal information from children. If you believe a child has provided personal information through your store&apos;s use of our app, please contact us so we can delete it.</p>
        </>)}

        {sec(10, "Changes to This Policy", <>
          <p>We may update this Privacy Policy from time to time. We will notify you of any significant changes by updating the &quot;Last updated&quot; date at the top of this page. We encourage you to review this policy periodically.</p>
          <p>Continued use of the {APP_NAME} app after changes are made constitutes acceptance of the updated policy.</p>
        </>)}

        {sec(11, "Contact Us", <>
          <p>If you have any questions, concerns, or requests regarding this Privacy Policy or your data, please reach out to us:</p>
          <div className="pp-mail">
            <span className="pp-mail-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
            </span>
            <div>
              <small>Support email</small>
              {mail}
            </div>
          </div>
          <p>We aim to respond to all enquiries within 2 business days.</p>
        </>)}
      </main>

      <footer className="pp-foot">
        <div className="pp-foot-in">
          <a className="pp-brand" href={HOME_URL}>
            <img src={LOGO_URL} alt="" width={30} height={30} />
            {APP_NAME}
          </a>
          <nav aria-label="Footer">
            <a href={HOME_URL}>Home</a>
            <a href="/about">About</a>
            <a href="/how-to-install-widgets">Setup Guide</a>
            <a href="/privacy-policy">Privacy Policy</a>
            <a href={`mailto:${CONTACT_EMAIL}`}>Support</a>
          </nav>
          <span className="copy">© 2026 {COMPANY}. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}
