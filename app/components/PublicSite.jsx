// Shared pieces for the public marketing pages (/home, /about, /privacy-policy):
// header, footer, base CSS and the scroll-reveal animation. These pages have
// no loader and no authenticate.admin(), so they open without a shop session.
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

export const SITE = {
  appName: "Trust Reviews",
  company: "KAS Web Tech Solutions",
  email: "apps.kaswebtech@gmail.com",
  logo: "/images/trust-reviews-icon.png",
  // Where every "Add to Shopify" / pricing button goes: the App Store listing.
  installUrl: "https://apps.shopify.com/trust-reviews",
  installGuide: "/how-to-install-widgets",
  sisterApp: { name: "WishKeeper", url: "https://wishkeeper.kaswebtechsolutions.com/home" },
};

export const widgetImage = (name) => `/images/${encodeURIComponent(name)}.png`;

const NAV = [
  { href: "/home#features", label: "Features" },
  { href: "/home#how-it-works", label: "How it works" },
  { href: "/home#pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: SITE.installGuide, label: "Setup Guide" },
];

export const SITE_CSS = `
html, body { margin:0; padding:0; }
body { overflow-x:hidden; }
.ps [id] { scroll-margin-top:84px; }
.ps { --text:#303030; --muted:#616161; --border:#e3e3e3; --bg:#f6f6f7; --navy:#10224A; --blue:#2B6CB0; --accent:#303030;
  background:var(--bg); color:var(--text); min-height:100vh;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height:1.6; overflow-x:clip; }
.ps * { box-sizing:border-box; }
.ps a { color:var(--blue); }
.ps a:focus-visible, .ps button:focus-visible, .ps summary:focus-visible { outline:2px solid #005bd3; outline-offset:2px; }
.ps-wrap { max-width:1120px; margin:0 auto; padding:0 24px; }

/* Header */
.ps-top { position:sticky; top:0; z-index:50; background:rgba(255,255,255,.86); backdrop-filter:saturate(1.4) blur(10px); -webkit-backdrop-filter:saturate(1.4) blur(10px); border-bottom:1px solid transparent; transition:border-color .25s ease, box-shadow .25s ease; }
.ps-top.scrolled { border-bottom-color:var(--border); box-shadow:0 4px 18px rgba(16,34,74,.06); }
.ps-top-in { display:flex; align-items:center; gap:20px; height:64px; }
.ps .ps-brand { display:inline-flex; align-items:center; gap:10px; font-weight:700; font-size:17px; color:var(--navy); text-decoration:none; }
.ps-brand img { width:32px; height:32px; border-radius:8px; object-fit:contain; }
.ps-nav { display:flex; gap:4px; margin-left:auto; }
.ps .ps-nav a { font-size:14px; color:var(--muted); text-decoration:none; padding:6px 10px; border-radius:8px; transition:color .2s, background .2s; }
.ps .ps-nav a:hover, .ps .ps-nav a.on { color:var(--text); background:#f1f1f1; }

/* Buttons */
.ps .ps-btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; padding:0 20px; border-radius:10px; font-size:15px; font-weight:600; text-decoration:none; cursor:pointer; border:none; font-family:inherit; transition:transform .2s ease, box-shadow .2s ease, background .2s ease; }
.ps .ps-btn:hover { transform:translateY(-2px); }
.ps .ps-btn-primary { background:var(--accent); color:#fff; box-shadow:0 6px 18px rgba(48,48,48,.18); }
.ps .ps-btn-primary:hover { background:#1a1a1a; box-shadow:0 10px 24px rgba(48,48,48,.24); }
.ps .ps-btn-secondary { background:#fff; color:var(--text); border:1px solid #c9c9c9; }
.ps .ps-btn-secondary:hover { background:#fafafa; }
.ps .ps-btn-sm { min-height:36px; padding:0 14px; font-size:13.5px; border-radius:8px; }
.ps .ps-btn .arr { transition:transform .2s ease; }
.ps .ps-btn:hover .arr { transform:translateX(3px); }

/* Section headings */
.ps-sec { padding:88px 0; }
.ps-eyebrow { display:inline-block; font-size:12px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:var(--blue); background:#eaf3fe; border-radius:999px; padding:5px 12px; }
.ps-h2 { font-size:38px; line-height:1.2; color:var(--navy); margin:14px 0 12px; letter-spacing:-.015em; }
.ps-h2 em { color:var(--blue); font-style:italic; }
.ps-lead { font-size:17px; color:var(--muted); max-width:620px; margin:0 auto; }
.ps-center { text-align:center; }

/* Cards */
.ps-card { background:#fff; border:1px solid var(--border); border-radius:16px; padding:26px; transition:transform .3s ease, box-shadow .3s ease, border-color .3s ease; }
.ps-card:hover { transform:translateY(-4px); box-shadow:0 14px 34px rgba(16,34,74,.09); border-color:#d4d4d4; }

/* Footer */
.ps-foot { background:#fff; border-top:1px solid var(--border); }
.ps-foot-in { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:16px; padding:22px 24px; font-size:13px; color:var(--muted); }
.ps-foot nav { display:flex; flex-wrap:wrap; justify-content:center; gap:6px 20px; }
.ps .ps-foot nav a { color:var(--muted); text-decoration:none; }
.ps .ps-foot nav a:hover { color:var(--text); }
.ps-foot .copy { justify-self:end; }

/* Scroll reveal: only hidden once JS is running, so content never stays invisible. */
.ps-anim .rv { opacity:0; transform:translateY(26px); transition:opacity .7s cubic-bezier(.2,.7,.2,1), transform .7s cubic-bezier(.2,.7,.2,1); transition-delay:var(--d, 0s); }
.ps-anim .rv.in { opacity:1; transform:none; }

/* Mobile menu */
.ps-burger { display:none; width:40px; height:40px; border-radius:10px; border:1px solid var(--border); background:#fff; color:var(--text); cursor:pointer; align-items:center; justify-content:center; flex-shrink:0; -webkit-tap-highlight-color:transparent; }
.ps-burger span, .ps-burger span::before, .ps-burger span::after { display:block; width:18px; height:2px; border-radius:2px; background:currentColor; position:relative; transition:transform .25s ease, background .25s ease; }
.ps-burger span::before, .ps-burger span::after { content:""; position:absolute; left:0; }
.ps-burger span::before { top:-6px; } .ps-burger span::after { top:6px; }
.ps-burger[aria-expanded="true"] span { background:transparent; }
.ps-burger[aria-expanded="true"] span::before { transform:translateY(6px) rotate(45deg); }
.ps-burger[aria-expanded="true"] span::after { transform:translateY(-6px) rotate(-45deg); }
.ps-mnav { display:none; }

@media (max-width:860px) {
  .ps-nav { display:none; }
  .ps-top-in .ps-btn { margin-left:auto; }
  .ps-burger { display:inline-flex; }
  .ps-mnav { display:block; position:absolute; left:0; right:0; top:100%; background:#fff; border-bottom:1px solid var(--border); box-shadow:0 14px 28px rgba(16,34,74,.1); padding:8px 16px 16px;
    opacity:0; transform:translateY(-8px); visibility:hidden; transition:opacity .2s ease, transform .2s ease, visibility 0s linear .2s; }
  .ps-mnav.open { opacity:1; transform:none; visibility:visible; transition:opacity .2s ease, transform .2s ease; }
  .ps .ps-mnav a.lnk { display:block; padding:13px 8px; font-size:16px; color:var(--text); text-decoration:none; border-bottom:1px solid #f1f1f1; -webkit-tap-highlight-color:transparent; }
  .ps .ps-mnav a.lnk.on { font-weight:600; }
  .ps-mnav .ps-btn { width:100%; margin-top:14px; }
  .ps-sec { padding:64px 0; }
  .ps-h2 { font-size:30px; }
  .ps-foot-in { grid-template-columns:1fr; justify-items:center; text-align:center; }
  .ps-foot .copy { justify-self:center; }
}
@media (max-width:480px) {
  .ps-top-in > .ps-btn { display:none; }
  .ps-burger { margin-left:auto; }
}
@media (prefers-reduced-motion: reduce) {
  .ps *, .ps *::before, .ps *::after { animation:none !important; transition:none !important; }
  .ps-anim .rv { opacity:1; transform:none; }
}
`;

// Adds the reveal animation to every .rv element as it scrolls into view.
export function useReveal() {
  useEffect(() => {
    const root = document.querySelector(".ps");
    if (!root) return undefined;
    const els = root.querySelectorAll(".rv");
    if (!("IntersectionObserver" in window)) return undefined;
    root.classList.add("ps-anim");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

// Scroll to a section ourselves, below the sticky header. Letting the browser
// jump to "#id" races React Router's own scroll handling, which in Safari
// often left the page where it was.
function scrollToSection(id, smooth = true) {
  const el = id && document.getElementById(id);
  if (!el) return false;
  const header = document.querySelector(".ps-top");
  const offset = (header ? header.getBoundingClientRect().height : 64) + 12;
  const top = el.getBoundingClientRect().top + window.pageYOffset - offset;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: Math.max(0, top), behavior: smooth && !reduce ? "smooth" : "auto" });
  return true;
}

export function PublicHeader() {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Arriving from another page with a #section (e.g. /about -> /home#pricing):
  // scroll there once the page has laid out.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return undefined;
    const t = setTimeout(() => scrollToSection(id, false), 60);
    return () => clearTimeout(t);
  }, []);

  // Close the mobile menu with Escape or when the screen gets wide.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    const onResize = () => { if (window.innerWidth > 860) setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); };
  }, [menuOpen]);

  // Same-page "#section" links scroll smoothly without a navigation; links to
  // other pages load normally.
  const onNavClick = (e, href) => {
    setMenuOpen(false);
    const url = new URL(href, window.location.href);
    if (url.pathname === window.location.pathname && url.hash) {
      e.preventDefault();
      if (scrollToSection(url.hash.slice(1))) {
        window.history.replaceState(window.history.state, "", url.hash);
      }
    }
  };

  const isOn = (href) => (href.startsWith("/") && !href.includes("#") && pathname === href);

  return (
    <header className={`ps-top${scrolled ? " scrolled" : ""}`}>
      <div className="ps-wrap ps-top-in">
        <a className="ps-brand" href="/home">
          <img src={SITE.logo} alt="" width={32} height={32} />
          {SITE.appName}
        </a>
        <nav className="ps-nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className={isOn(n.href) ? "on" : undefined} onClick={(e) => onNavClick(e, n.href)}>{n.label}</a>
          ))}
        </nav>
        <a className="ps-btn ps-btn-primary ps-btn-sm" href={SITE.installUrl}>Add to Shopify <span className="arr">→</span></a>
        <button
          type="button"
          className="ps-burger"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="ps-mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span />
        </button>
      </div>
      <nav id="ps-mobile-menu" className={`ps-mnav${menuOpen ? " open" : ""}`} aria-label="Mobile">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} className={`lnk${isOn(n.href) ? " on" : ""}`} tabIndex={menuOpen ? undefined : -1} onClick={(e) => onNavClick(e, n.href)}>{n.label}</a>
        ))}
        <a className="ps-btn ps-btn-primary" href={SITE.installUrl} tabIndex={menuOpen ? undefined : -1}>Add to Shopify <span className="arr">→</span></a>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="ps-foot">
      <div className="ps-wrap ps-foot-in">
        <a className="ps-brand" href="/home">
          <img src={SITE.logo} alt="" width={32} height={32} />
          {SITE.appName}
        </a>
        <nav aria-label="Footer">
          <a href="/home">Home</a>
          <a href="/about">About</a>
          <a href={SITE.installGuide}>Setup Guide</a>
          <a href="/privacy-policy">Privacy Policy</a>
          <a href={`mailto:${SITE.email}`}>Support</a>
        </nav>
        <span className="copy">© 2026 {SITE.company}. All rights reserved.</span>
      </div>
    </footer>
  );
}
