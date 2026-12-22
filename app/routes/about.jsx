// Public About page: /about
// No loader and no authenticate.admin(), so it opens without a shop session.
import { PublicFooter, PublicHeader, SITE, SITE_CSS, useReveal } from "../components/PublicSite";

export const links = () => [{ rel: "icon", type: "image/png", href: SITE.logo }];

export const meta = () => [
  { title: `About | ${SITE.appName}` },
  { name: "description", content: `${SITE.appName} is a Shopify product reviews app built by ${SITE.company}.` },
];

const VALUES = [
  { icon: "✓", title: "Real reviews only", text: "Shoppers only ever see reviews from real customers. Sample content is used just for previews in the theme editor, never on your live store." },
  { icon: "⚡", title: "Fast storefronts", text: "Our widgets load lightly and only where you place them, so your pages stay quick for shoppers on any device." },
  { icon: "🔒", title: "Privacy first", text: "We use data only to run the app, never sell it, and delete a store's data after uninstall when Shopify asks us to." },
  { icon: "✎", title: "No code needed", text: "Everything is set up from the Shopify theme editor and simple settings, so any merchant can make it look right." },
];

const CSS = `
.ab-hero { position:relative; padding:84px 0 56px; text-align:center; overflow:hidden; }
.ab-hero::before { content:""; position:absolute; inset:-40% -10% auto; height:140%; background:radial-gradient(40% 45% at 30% 30%, #eaf3fe 0%, transparent 70%), radial-gradient(35% 40% at 75% 25%, #f1ecff 0%, transparent 70%); animation:abGlow 14s ease-in-out infinite alternate; pointer-events:none; }
@keyframes abGlow { from { transform:translate3d(0,0,0) scale(1); } to { transform:translate3d(-2%,3%,0) scale(1.06); } }
.ab-hero > * { position:relative; }
.ab-hero h1 { font-size:50px; line-height:1.1; letter-spacing:-.025em; color:var(--navy); margin:16px auto 16px; max-width:760px; }
.ab-hero h1 em { font-style:italic; padding:0 .14em 0 .02em; margin-right:-.1em; -webkit-box-decoration-break:clone; box-decoration-break:clone; background:linear-gradient(90deg, #2B6CB0, #6b46c1); -webkit-background-clip:text; background-clip:text; color:transparent; }
.ab-hero p { font-size:18px; color:var(--muted); max-width:640px; margin:0 auto; }

.ab-story { display:grid; grid-template-columns:1fr 1fr; gap:40px; align-items:center; }
.ab-story h2 { margin-top:0; }
.ab-story p { font-size:16px; color:var(--muted); margin:0 0 14px; }
.ab-panel { background:#fff; border:1px solid var(--border); border-radius:20px; padding:28px; box-shadow:0 18px 44px rgba(16,34,74,.08); }
.ab-panel ul { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:14px; }
.ab-panel li { display:flex; gap:12px; align-items:flex-start; font-size:15px; }
.ab-panel li b { width:28px; height:28px; border-radius:8px; background:#303030; color:#fff; display:flex; align-items:center; justify-content:center; font-size:13px; flex-shrink:0; }

.ab-values { display:grid; grid-template-columns:repeat(4, 1fr); gap:18px; margin-top:44px; }
.ab-ico { width:44px; height:44px; border-radius:12px; background:#eaf3fe; display:flex; align-items:center; justify-content:center; font-size:20px; margin-bottom:14px; transition:transform .3s ease; }
.ps-card:hover .ab-ico { transform:scale(1.08) rotate(-4deg); }
.ab-values h3 { margin:0 0 8px; font-size:17px; color:var(--navy); }
.ab-values p { margin:0; font-size:14px; color:var(--muted); }

.ab-apps { display:grid; grid-template-columns:repeat(2, minmax(0, 420px)); justify-content:center; gap:20px; margin-top:40px; }
.ab-app { display:flex; flex-direction:column; gap:10px; }
.ab-app h3 { margin:0; font-size:19px; color:var(--navy); }
.ab-app p { margin:0; color:var(--muted); font-size:14.5px; flex:1; }
.ab-app .here { font-size:12px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:#1f7a4d; }
.ps .ab-app a.link { font-weight:600; text-decoration:none; }
.ps .ab-app a.link:hover { text-decoration:underline; }

.ab-contact { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:20px; background:#10224A; color:#fff; border-radius:24px; padding:40px; position:relative; overflow:hidden; }
.ab-contact::before { content:""; position:absolute; width:380px; height:380px; border-radius:50%; background:radial-gradient(circle, rgba(43,108,176,.55), transparent 70%); top:-180px; right:-100px; animation:abGlow 10s ease-in-out infinite alternate; }
.ab-contact > * { position:relative; }
.ab-contact h2 { margin:0 0 6px; font-size:28px; }
.ab-contact p { margin:0; color:rgba(255,255,255,.78); }
.ps .ab-contact .ps-btn-primary { background:#fff; color:#10224A; }
.ps .ab-contact .ps-btn-primary:hover { background:#f1f1f1; }

@media (max-width:960px) { .ab-values { grid-template-columns:repeat(2, 1fr); } }
@media (max-width:860px) {
  .ab-hero { padding:52px 0 36px; }
  .ab-hero h1 { font-size:36px; }
  .ab-story { grid-template-columns:1fr; }
  .ab-apps { grid-template-columns:minmax(0, 1fr); }
  .ab-contact { padding:28px; }
}
@media (max-width:520px) { .ab-values { grid-template-columns:1fr; } }
`;

export default function About() {
  useReveal();

  return (
    <div className="ps">
      {/* Static CSS set as HTML, so its quotes aren't escaped (keeps hydration clean). */}
      <style dangerouslySetInnerHTML={{ __html: SITE_CSS + CSS }} />
      <PublicHeader />

      <main>
        <section className="ab-hero">
          <div className="ps-wrap">
            <span className="ps-eyebrow rv">About us</span>
            <h1 className="rv" style={{ "--d": ".08s" }}>Helping Shopify stores <em>earn trust</em>, one review at a time</h1>
            <p className="rv" style={{ "--d": ".16s" }}>
              {SITE.appName} is a product reviews app for Shopify, built by {SITE.company}. We make it simple for
              merchants to collect honest feedback and show it where it matters.
            </p>
          </div>
        </section>

        <section className="ps-sec" style={{ paddingTop: 32 }}>
          <div className="ps-wrap ab-story">
            <div>
              <span className="ps-eyebrow rv">Our story</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Why we built <em>{SITE.appName}</em></h2>
              <p className="rv" style={{ "--d": ".12s" }}>
                Shoppers trust other shoppers. Before they buy, they look for ratings, photos and real answers. Many
                stores struggle to collect that proof and show it well without slowing their site or hiring a developer.
              </p>
              <p className="rv" style={{ "--d": ".18s" }}>
                We built {SITE.appName} to fix that: one app to collect reviews with photos and videos, answer customer
                questions, and display it all in designs that fit any brand, set up in minutes from the Shopify theme editor.
              </p>
            </div>
            <div className="ab-panel rv" style={{ "--d": ".14s" }}>
              <ul>
                <li><b>1</b><span><strong>Collect</strong> ratings, reviews, photos and videos from your customers.</span></li>
                <li><b>2</b><span><strong>Moderate</strong> with approvals, replies, tags and CSV import / export.</span></li>
                <li><b>3</b><span><strong>Display</strong> with 30+ widgets across product, collection and home pages.</span></li>
                <li><b>4</b><span><strong>Grow</strong> with Q&amp;A, review coupons, AI summaries and integrations.</span></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="ps-sec" style={{ background: "#fff", borderTop: "1px solid #e3e3e3", borderBottom: "1px solid #e3e3e3" }}>
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">What we believe</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>The principles behind <em>every feature</em></h2>
            </div>
            <div className="ab-values">
              {VALUES.map((v, i) => (
                <div key={v.title} className="ps-card rv" style={{ "--d": `${i * 0.08}s` }}>
                  <div className="ab-ico" aria-hidden="true">{v.icon}</div>
                  <h3>{v.title}</h3>
                  <p>{v.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="ps-sec">
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">Our apps</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Made by <em>{SITE.company}</em></h2>
              <p className="ps-lead rv" style={{ "--d": ".12s" }}>We build focused Shopify apps that are easy to set up and kind to your storefront.</p>
            </div>
            <div className="ab-apps">
              <div className="ps-card ab-app rv">
                <span className="here">You are here</span>
                <h3>{SITE.appName}</h3>
                <p>Product reviews with photos and videos, star ratings, Q&amp;A and 30+ widget designs.</p>
                <a className="link" href="/home">Explore {SITE.appName} →</a>
              </div>
              <div className="ps-card ab-app rv" style={{ "--d": ".1s" }}>
                <span className="here" style={{ color: "#616161" }}>Wishlist app</span>
                <h3>{SITE.sisterApp.name}</h3>
                <p>Let shoppers save their favourite products to a wishlist and come back to buy.</p>
                <a className="link" href={SITE.sisterApp.url} target="_blank" rel="noreferrer">Visit {SITE.sisterApp.name} →</a>
              </div>
            </div>
          </div>
        </section>

        <section className="ps-sec" style={{ paddingTop: 0 }}>
          <div className="ps-wrap">
            <div className="ab-contact rv">
              <div>
                <h2>Let&apos;s talk</h2>
                <p>Questions, feedback or need help setting up? We aim to reply within 2 business days.</p>
              </div>
              <a className="ps-btn ps-btn-primary" href={`mailto:${SITE.email}`}>{SITE.email}</a>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
