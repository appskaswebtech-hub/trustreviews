// Public marketing home page: /home
// No loader and no authenticate.admin(), so it opens without a shop session.
// Only real facts here: no made-up store counts, ratings or testimonials.
import { PublicFooter, PublicHeader, SITE, SITE_CSS, useReveal, widgetImage } from "../components/PublicSite";

export const links = () => [{ rel: "icon", type: "image/png", href: SITE.logo }];

export const meta = () => [
  { title: `${SITE.appName} – Product Reviews, Photos & Q&A for Shopify` },
  { name: "description", content: "Collect product reviews with photos and videos, show star ratings across your store, and answer customer questions. 30+ widget designs, no coding needed." },
];

const STATS = [
  ["30+", "Widget designs"],
  ["15", "Storefront languages"],
  ["Free", "Plan to start"],
  ["10-day", "Advanced free trial"],
];

const FEATURES = [
  { icon: "★", title: "Reviews with photos & videos", text: "Shoppers leave star ratings, written reviews and photos or videos right on your product pages. Real customer content builds trust and lifts conversions." },
  { icon: "◎", title: "Star ratings everywhere", text: "Show stars on product pages, collection grids and your homepage, plus a store-wide rating badge, so trust is visible from the first click." },
  { icon: "?", title: "Questions & Answers", text: "Let shoppers ask questions on any product and answer them from your dashboard. Every answer helps the next customer decide." },
  { icon: "▦", title: "30+ widget designs", text: "Sliders, grids, walls, pop-ups, a side tab and a full reviews page. Add them in the Shopify theme editor and match your brand in a few clicks." },
  { icon: "✓", title: "Easy moderation", text: "Approve, hide, reply to and tag reviews. Import and export with CSV, and auto-publish the reviews you trust." },
  { icon: "✦", title: "AI summaries & translations", text: "Turn many reviews into a short summary shoppers can scan, and show reviews in each shopper's language." },
];

const STEPS = [
  ["01", "Install Trust Reviews", "Add the app to your Shopify store. The review widgets work with any theme that supports app blocks, with no code to paste."],
  ["02", "Add and customise widgets", "Open your theme's Customize editor, add a Trust Reviews block and choose its design, colours and layout."],
  ["03", "Collect reviews and grow", "Customers leave reviews and photos, you approve them, and every new review adds trust that helps the next shopper buy."],
];

const SHOWCASE = [
  "Review Widget", "Cards Carousel", "Testimonial Carousel", "Reviews Grid", "Review Wall", "Homepage Reviews",
  "Questions & Answers", "Star Rating Badge", "Pop-up Reviews", "Happy Customers widget", "Coverflow Carousel",
  "Hero Quote Carousel", "AI Reviews Summary", "Trust Medals", "Floating Reviews Tab", "Summary + List",
];

const FREE_FEATURES = [
  "Product reviews with photos & videos",
  "Star ratings on product & collection pages",
  "All Reviews page & Homepage Reviews",
  "Questions & Answers widget",
  "CSV import / export & bulk moderation",
  "15-language storefront",
  "SEO rich snippets (review schema)",
  "PageFly & GemPages support",
];

const ADVANCED_FEATURES = [
  "Everything in Free, plus:",
  "Review-reward coupons for customers",
  "Integrations: Klaviyo, Omnisend, Mailchimp, HubSpot, Zapier & Shopify Flow",
  "Custom design builder with 20+ blocks",
  "Product groups to share reviews",
  "Custom CSS / JS",
  "Google Reviews widget",
  "Advanced layouts: Instagram-style Stories, Photo + Review Slider",
  "Priority support",
];

const FAQ = [
  ["Do I need to know coding?", "No. You add every widget from the Shopify theme editor and change its look with simple settings."],
  ["Will it work with my theme?", "Trust Reviews works with any Shopify theme that supports app blocks (Online Store 2.0 themes). Our Setup Guide shows each widget step by step."],
  ["Is there a free plan?", "Yes. The Free plan includes reviews, photos, star ratings, Q&A and the core widgets. Advanced adds coupons, integrations and more, with a 10-day free trial."],
  ["Can I import my existing reviews?", "Yes. You can import reviews from a CSV file and export them at any time."],
  ["What happens to my data if I uninstall?", "Your store's data is deleted 48 hours after you uninstall, when Shopify asks us to. See our Privacy Policy for details."],
];

const CSS = `
/* Hero */
.hm-hero { position:relative; padding:80px 0 64px; overflow:hidden; }
.hm-hero::before { content:""; position:absolute; inset:-30% -10% auto -10%; height:120%; background:radial-gradient(40% 45% at 18% 30%, #eaf3fe 0%, transparent 70%), radial-gradient(35% 40% at 85% 20%, #f1ecff 0%, transparent 70%); animation:hmGlow 14s ease-in-out infinite alternate; pointer-events:none; }
@keyframes hmGlow { from { transform:translate3d(0,0,0) scale(1); } to { transform:translate3d(2%,3%,0) scale(1.06); } }
.hm-hero-in { position:relative; display:grid; grid-template-columns:1.1fr .9fr; gap:48px; align-items:center; }
.hm-hero h1 { font-size:54px; line-height:1.08; letter-spacing:-.025em; color:var(--navy); margin:18px 0 18px; }
.hm-hero h1 em { font-style:italic; padding:0 .14em 0 .02em; margin-right:-.1em; -webkit-box-decoration-break:clone; box-decoration-break:clone; background:linear-gradient(90deg, #2B6CB0, #6b46c1); -webkit-background-clip:text; background-clip:text; color:transparent; }
.hm-hero p.sub { font-size:18px; color:var(--muted); margin:0 0 28px; max-width:540px; }
.hm-ctas { display:flex; flex-wrap:wrap; gap:12px; }
.hm-support { font-size:13.5px; color:var(--muted); margin-top:18px; }

.hm-stats { display:grid; grid-template-columns:repeat(4, 1fr); gap:14px; margin-top:44px; }
.hm-stat { background:#fff; border:1px solid var(--border); border-radius:14px; padding:16px; text-align:center; }
.hm-stat b { display:block; font-size:24px; color:var(--navy); letter-spacing:-.01em; }
.hm-stat span { font-size:12.5px; color:var(--muted); }

/* Hero visual: floating review cards */
.hm-visual { position:relative; height:440px; }
.hm-float { position:absolute; background:#fff; border:1px solid var(--border); border-radius:16px; box-shadow:0 20px 50px rgba(16,34,74,.12); padding:18px; animation:hmFloat 6s ease-in-out infinite; }
.hm-float.a { top:10px; left:0; width:300px; }
.hm-float.b { top:170px; right:0; width:280px; animation-delay:-2s; }
.hm-float.c { bottom:0; left:40px; width:250px; animation-delay:-4s; }
@keyframes hmFloat { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-12px); } }
.hm-stars { color:#f5a623; letter-spacing:2px; font-size:16px; }
.hm-stars i { font-style:normal; display:inline-block; animation:hmStar .5s ease both; }
.hm-stars i:nth-child(2){animation-delay:.1s} .hm-stars i:nth-child(3){animation-delay:.2s} .hm-stars i:nth-child(4){animation-delay:.3s} .hm-stars i:nth-child(5){animation-delay:.4s}
@keyframes hmStar { from { opacity:0; transform:scale(.3) rotate(-30deg); } to { opacity:1; transform:none; } }
.hm-float h4 { margin:8px 0 4px; font-size:15px; color:var(--navy); }
.hm-float p { margin:0; font-size:13px; color:var(--muted); }
.hm-who { display:flex; align-items:center; gap:8px; margin-top:12px; font-size:12.5px; color:var(--muted); }
.hm-avatar { width:26px; height:26px; border-radius:50%; background:#303030; color:#fff; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; }
.hm-verified { color:#1f7a4d; font-weight:600; }
.hm-big { font-size:44px; font-weight:800; color:var(--navy); line-height:1; }
.hm-bars { margin-top:10px; display:flex; flex-direction:column; gap:5px; }
.hm-bar { display:flex; align-items:center; gap:8px; font-size:11.5px; color:var(--muted); }
.hm-bar div { flex:1; height:6px; background:#f1f1f1; border-radius:6px; overflow:hidden; }
.hm-bar div span { display:block; height:100%; background:#f5a623; border-radius:6px; transform-origin:left; animation:hmGrow 1.4s cubic-bezier(.2,.7,.2,1) both .4s; }
@keyframes hmGrow { from { transform:scaleX(0); } to { transform:scaleX(1); } }
.hm-q { display:flex; gap:10px; align-items:flex-start; font-size:13px; }
.hm-q b { width:22px; height:22px; border-radius:6px; background:#eaf3fe; color:var(--blue); display:flex; align-items:center; justify-content:center; font-size:12px; flex-shrink:0; }
.hm-q + .hm-q { margin-top:10px; }

/* Features */
.hm-grid3 { display:grid; grid-template-columns:repeat(3, 1fr); gap:20px; margin-top:48px; }
.hm-ico { width:46px; height:46px; border-radius:12px; background:#303030; color:#fff; display:flex; align-items:center; justify-content:center; font-size:20px; margin-bottom:16px; transition:transform .3s ease; }
.ps-card:hover .hm-ico { transform:rotate(-6deg) scale(1.06); }
.hm-grid3 h3 { margin:0 0 8px; font-size:18px; color:var(--navy); }
.hm-grid3 p { margin:0; font-size:14.5px; color:var(--muted); }

/* Steps */
.hm-steps { display:grid; grid-template-columns:repeat(3, 1fr); gap:20px; margin-top:48px; position:relative; }
.hm-step-n { font-size:42px; font-weight:800; color:#e3e3e3; line-height:1; margin-bottom:12px; transition:color .3s ease; }
.ps-card:hover .hm-step-n { color:var(--blue); }

/* Showcase marquee */
.hm-marquee { overflow:hidden; margin-top:44px; -webkit-mask-image:linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); mask-image:linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); }
.hm-track { display:flex; gap:18px; width:max-content; animation:hmScroll 60s linear infinite; }
.hm-marquee:hover .hm-track { animation-play-state:paused; }
@keyframes hmScroll { from { transform:translateX(0); } to { transform:translateX(-50%); } }
.hm-shot { width:260px; flex-shrink:0; background:#fff; border:1px solid var(--border); border-radius:14px; overflow:hidden; transition:transform .3s ease, box-shadow .3s ease; }
.hm-shot:hover { transform:translateY(-4px); box-shadow:0 12px 28px rgba(16,34,74,.1); }
.hm-shot img { display:block; width:100%; height:160px; object-fit:cover; object-position:top; background:#f1f1f1; }
.hm-shot span { display:block; padding:10px 14px; font-size:13.5px; font-weight:600; color:var(--navy); }

/* Pricing */
.hm-prices { display:grid; grid-template-columns:repeat(2, minmax(0, 420px)); justify-content:center; gap:24px; margin-top:48px; }
.hm-plan { position:relative; display:flex; flex-direction:column; }
.hm-plan.pop { border:2px solid #303030; box-shadow:0 18px 44px rgba(16,34,74,.12); }
.hm-tag { position:absolute; top:-13px; left:50%; transform:translateX(-50%); background:#303030; color:#fff; font-size:11.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; padding:5px 12px; border-radius:999px; white-space:nowrap; }
.hm-plan h3 { margin:0; font-size:20px; color:var(--navy); }
.hm-plan .note { font-size:13.5px; color:var(--muted); margin:4px 0 16px; }
.hm-price { font-size:44px; font-weight:800; color:var(--navy); letter-spacing:-.02em; line-height:1; }
.hm-price small { font-size:15px; font-weight:500; color:var(--muted); }
.hm-plan ul { list-style:none; padding:0; margin:22px 0 26px; display:flex; flex-direction:column; gap:10px; flex:1; }
.hm-plan li { display:flex; gap:10px; font-size:14.5px; }
.hm-plan li::before { content:"✓"; width:20px; height:20px; border-radius:50%; background:#e7f4ec; color:#1f7a4d; font-size:11px; font-weight:800; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:2px; }
.hm-plan li.head { font-weight:600; }
.hm-plan li.head::before { visibility:hidden; }
.hm-price-foot { text-align:center; font-size:13.5px; color:var(--muted); margin-top:22px; }

/* FAQ */
.hm-faq { max-width:760px; margin:40px auto 0; display:flex; flex-direction:column; gap:12px; }
.hm-faq details { background:#fff; border:1px solid var(--border); border-radius:12px; padding:0 20px; transition:box-shadow .25s ease; }
.hm-faq details[open] { box-shadow:0 8px 22px rgba(16,34,74,.07); }
.hm-faq summary { cursor:pointer; list-style:none; padding:18px 0; font-weight:600; color:var(--navy); display:flex; justify-content:space-between; align-items:center; gap:12px; }
.hm-faq summary::-webkit-details-marker { display:none; }
.hm-faq summary::after { content:"+"; font-size:22px; font-weight:400; color:var(--muted); transition:transform .25s ease; }
.hm-faq details[open] summary::after { transform:rotate(45deg); }
.hm-faq p { margin:0 0 18px; color:var(--muted); font-size:14.5px; animation:hmFade .35s ease; }
@keyframes hmFade { from { opacity:0; transform:translateY(-4px); } to { opacity:1; transform:none; } }

/* Final CTA */
.hm-cta { background:#10224A; color:#fff; border-radius:24px; padding:56px 32px; text-align:center; position:relative; overflow:hidden; }
.hm-cta::before { content:""; position:absolute; width:420px; height:420px; border-radius:50%; background:radial-gradient(circle, rgba(43,108,176,.55), transparent 70%); top:-200px; right:-120px; animation:hmGlow 10s ease-in-out infinite alternate; }
.hm-cta > * { position:relative; }
.hm-cta h2 { font-size:36px; margin:0 0 12px; letter-spacing:-.015em; }
.hm-cta p { color:rgba(255,255,255,.78); margin:0 auto 26px; max-width:560px; font-size:16.5px; }
.ps .hm-cta .ps-btn-primary { background:#fff; color:#10224A; }
.ps .hm-cta .ps-btn-primary:hover { background:#f1f1f1; }
.ps .hm-cta a.mail { color:#fff; }

@media (max-width:960px) {
  .hm-hero-in { grid-template-columns:1fr; }
  .hm-visual { height:400px; max-width:460px; width:100%; margin:0 auto; }
}
@media (max-width:860px) {
  .hm-hero { padding:48px 0 40px; }
  .hm-hero h1 { font-size:38px; }
  .hm-stats { grid-template-columns:repeat(2, 1fr); }
  .hm-grid3, .hm-steps { grid-template-columns:1fr; }
  .hm-prices { grid-template-columns:minmax(0, 1fr); }
  .hm-cta h2 { font-size:28px; }
}
@media (max-width:480px) {
  .hm-float.a { width:260px; } .hm-float.b { width:240px; } .hm-float.c { width:220px; left:10px; }
}
`;

export default function Home() {
  useReveal();
  const shots = [...SHOWCASE, ...SHOWCASE]; // doubled for a seamless loop

  return (
    <div className="ps">
      {/* Static CSS set as HTML, so its quotes aren't escaped (keeps hydration clean). */}
      <style dangerouslySetInnerHTML={{ __html: SITE_CSS + CSS }} />
      <PublicHeader />

      <main>
        <section className="hm-hero">
          <div className="ps-wrap hm-hero-in">
            <div>
              <span className="ps-eyebrow rv">Product reviews app for Shopify</span>
              <h1 className="rv" style={{ "--d": ".08s" }}>Turn happy customers into <em>your best salespeople</em></h1>
              <p className="sub rv" style={{ "--d": ".16s" }}>
                Collect product reviews with photos and videos, show star ratings across your store, and answer
                shopper questions. Build trust that turns visitors into buyers.
              </p>
              <div className="hm-ctas rv" style={{ "--d": ".24s" }}>
                <a className="ps-btn ps-btn-primary" href={SITE.installUrl}>Add to Shopify, Free <span className="arr">→</span></a>
                <a className="ps-btn ps-btn-secondary" href={SITE.installGuide}>Setup Guide</a>
              </div>
              <div className="hm-support rv" style={{ "--d": ".3s" }}>
                Support: <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
              </div>
              <div className="hm-stats">
                {STATS.map(([n, l], i) => (
                  <div key={l} className="hm-stat rv" style={{ "--d": `${0.32 + i * 0.07}s` }}><b>{n}</b><span>{l}</span></div>
                ))}
              </div>
            </div>

            {/* Illustration of the widgets (sample text, not real customer reviews). */}
            <div className="hm-visual rv" style={{ "--d": ".2s" }} aria-hidden="true">
              <div className="hm-float a">
                <div className="hm-stars"><i>★</i><i>★</i><i>★</i><i>★</i><i>★</i></div>
                <h4>Your review widget</h4>
                <p>Ratings, written reviews and customer photos, styled to match your store.</p>
                <div className="hm-who"><span className="hm-avatar">TR</span> Customer name · <span className="hm-verified">✓ Verified buyer</span></div>
              </div>
              <div className="hm-float b">
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div className="hm-big">4.8</div>
                  <div><div className="hm-stars"><i>★</i><i>★</i><i>★</i><i>★</i><i>★</i></div><div style={{ fontSize: 12, color: "#616161" }}>Rating summary</div></div>
                </div>
                <div className="hm-bars">
                  {[["5", 86], ["4", 62], ["3", 30], ["2", 14], ["1", 8]].map(([s, w]) => (
                    <div key={s} className="hm-bar">{s}★<div><span style={{ width: `${w}%` }} /></div></div>
                  ))}
                </div>
              </div>
              <div className="hm-float c">
                <div className="hm-q"><b>Q</b><span>Questions shoppers ask on the product page</span></div>
                <div className="hm-q"><b>A</b><span>Your answers, shown for every future shopper</span></div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="ps-sec">
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">Features</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Everything you need to <em>build trust</em></h2>
              <p className="ps-lead rv" style={{ "--d": ".12s" }}>
                {SITE.appName} collects reviews, shows them beautifully and helps you act on them, all from one simple app.
              </p>
            </div>
            <div className="hm-grid3">
              {FEATURES.map((f, i) => (
                <div key={f.title} className="ps-card rv" style={{ "--d": `${(i % 3) * 0.08}s` }}>
                  <div className="hm-ico" aria-hidden="true">{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="ps-sec" style={{ background: "#fff", borderTop: "1px solid #e3e3e3", borderBottom: "1px solid #e3e3e3" }}>
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">How it works</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Up and running in <em>minutes</em></h2>
            </div>
            <div className="hm-steps">
              {STEPS.map(([n, t, d], i) => (
                <div key={n} className="ps-card rv" style={{ "--d": `${i * 0.1}s` }}>
                  <div className="hm-step-n">{n}</div>
                  <h3 style={{ margin: "0 0 8px", fontSize: 18, color: "#10224A" }}>{t}</h3>
                  <p style={{ margin: 0, fontSize: 14.5, color: "#616161" }}>{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="widgets" className="ps-sec">
          <div className="ps-wrap ps-center">
            <span className="ps-eyebrow rv">Widgets</span>
            <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>A design for <em>every page</em></h2>
            <p className="ps-lead rv" style={{ "--d": ".12s" }}>Product pages, collections, your homepage or a full reviews page. Pick a style and make it yours.</p>
          </div>
          <div className="hm-marquee rv" style={{ "--d": ".16s" }}>
            <div className="hm-track">
              {shots.map((name, i) => (
                <div key={`${name}-${i}`} className="hm-shot" aria-hidden={i >= SHOWCASE.length ? "true" : undefined}>
                  <img src={widgetImage(name)} alt={i < SHOWCASE.length ? `${name} widget` : ""} loading="lazy" width={260} height={160} />
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="ps-sec" style={{ background: "#fff", borderTop: "1px solid #e3e3e3", borderBottom: "1px solid #e3e3e3" }}>
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">Pricing</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Simple, transparent <em>pricing</em></h2>
              <p className="ps-lead rv" style={{ "--d": ".12s" }}>Start free. Upgrade when you want more, with a 10-day free trial. Cancel anytime.</p>
            </div>
            <div className="hm-prices">
              <div className="ps-card hm-plan rv">
                <h3>Free</h3>
                <div className="note">Everything you need to start collecting reviews</div>
                <div className="hm-price">$0 <small>/ month</small></div>
                <ul>{FREE_FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
                <a className="ps-btn ps-btn-secondary" href={SITE.installUrl}>Install for free</a>
              </div>
              <div className="ps-card hm-plan pop rv" style={{ "--d": ".1s" }}>
                <span className="hm-tag">10-day free trial</span>
                <h3>Advanced</h3>
                <div className="note">For stores that want more growth tools</div>
                <div className="hm-price">$9.99 <small>/ month</small></div>
                <ul>{ADVANCED_FEATURES.map((f, i) => <li key={f} className={i === 0 ? "head" : undefined}>{f}</li>)}</ul>
                <a className="ps-btn ps-btn-primary" href={SITE.installUrl}>Start free trial <span className="arr">→</span></a>
              </div>
            </div>
            <p className="ps-center hm-price-foot rv">Billed through Shopify. Development stores get Advanced free. <a href={SITE.installUrl}>View {SITE.appName} on the Shopify App Store →</a></p>
          </div>
        </section>

        <section id="faq" className="ps-sec">
          <div className="ps-wrap">
            <div className="ps-center">
              <span className="ps-eyebrow rv">FAQ</span>
              <h2 className="ps-h2 rv" style={{ "--d": ".06s" }}>Questions, <em>answered</em></h2>
            </div>
            <div className="hm-faq">
              {FAQ.map(([q, a], i) => (
                <details key={q} className="rv" style={{ "--d": `${i * 0.05}s` }}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="ps-sec" style={{ paddingTop: 0 }}>
          <div className="ps-wrap">
            <div className="hm-cta rv">
              <h2>Start collecting reviews today</h2>
              <p>Install {SITE.appName} for free and add your first review widget in minutes. No coding needed.</p>
              <a className="ps-btn ps-btn-primary" href={SITE.installUrl}>Add {SITE.appName} to Shopify <span className="arr">→</span></a>
              <p style={{ margin: "20px 0 0", fontSize: 14 }}>Need help? <a className="mail" href={`mailto:${SITE.email}`}>{SITE.email}</a></p>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
