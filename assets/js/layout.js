// Site header markup. Shared by site.js (in the browser) and the page generator,
// which writes the same header into every HTML page so it shows from the first paint.
import { esc, LOGO_SVG, icon } from "./common.js";

export const NAV = [
  ["index.html", "home", "প্রথম পাতা", "Home"],
  ["about.html", "about", "আমাদের সম্পর্কে", "About"],
  ["academics.html", "academics", "একাডেমিক", "Academics"],
  ["admission.html", "admission", "ভর্তি", "Admission"],
  ["results.html", "results", "ফলাফল", "Results"],
  ["notices.html", "notices", "নোটিশ", "Notices"],
  ["teachers.html", "teachers", "শিক্ষকমণ্ডলী", "Teachers"],
  ["gallery.html", "gallery", "গ্যালারি", "Gallery"],
  ["downloads.html", "downloads", "ডাউনলোড", "Downloads"],
  ["contact.html", "contact", "যোগাযোগ", "Contact"]
];

export function headerHTML(S, page) {
  return `
  <div class="topbar"><div class="container topbar-in">
    <span class="tb-left"><span data-s="phone-line"></span><span data-s="email-line"></span></span>
    <span class="tb-right"><a href="admin.html" class="tb-admin">${icon("lock", "sm")}<span data-en="Admin Portal">অ্যাডমিন পোর্টাল</span></a><span class="tb-sep" aria-hidden="true"></span><button class="lang-btn" id="langBtn" type="button" data-lang-toggle data-no-tr>English</button></span>
  </div></div>
  <header class="site-header"><div class="container header-in">
    <a class="brand" href="index.html">${LOGO_SVG}<span class="brand-txt"><strong data-s="nameBn">${esc(S.nameBn)}</strong><small data-s="nameEn">${esc(S.nameEn)}</small></span></a>
    <nav class="main-nav" id="mainNav" aria-label="প্রধান মেনু">${NAV.map(([h, k, bn, en]) => `<a href="${h}" class="${k === page ? "active" : ""}"${k === page ? ' aria-current="page"' : ""} data-en="${en}">${bn}</a>`).join("")}
      <div class="nav-extra"><a class="btn btn-gold btn-block" href="admission.html"><span data-en="Apply now">ভর্তি আবেদন</span></a><a class="nav-admin" href="admin.html">${icon("lock", "sm")}<span data-en="Admin Portal">অ্যাডমিন পোর্টাল</span></a></div>
    </nav>
    <div class="header-actions">
      <a class="btn btn-gold hdr-cta" href="admission.html"><span data-en="Apply now">ভর্তি আবেদন</span></a>
      <button class="lang-btn lang-mini" type="button" data-lang-toggle data-short data-no-tr aria-label="View in English">EN</button>
      <button class="menu-btn" id="menuBtn" type="button" aria-label="মেনু" aria-expanded="false" aria-controls="mainNav"><span></span><span></span><span></span></button>
    </div>
  </div></header>
  <div class="ticker" id="ticker" hidden><div class="container ticker-in"><b data-en="Latest">সর্বশেষ</b><div class="ticker-track"><div class="ticker-move" id="tickerMove"></div></div></div></div>`;
}
