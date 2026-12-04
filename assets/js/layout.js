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
    <span class="tb-right"><a href="admission.html" class="tb-cta">ভর্তি আবেদন</a><a href="admin.html" class="tb-admin">${icon("lock")}<span data-en="Admin Portal">অ্যাডমিন পোর্টাল</span></a><button class="lang-btn" id="langBtn" type="button" data-no-tr>English</button></span>
  </div></div>
  <header class="site-header"><div class="container header-in">
    <a class="brand" href="index.html">${LOGO_SVG}<span><strong data-s="nameBn">${esc(S.nameBn)}</strong><small data-s="nameEn">${esc(S.nameEn)}</small></span></a>
    <button class="menu-btn" id="menuBtn" type="button" aria-label="মেনু" aria-expanded="false"><span></span><span></span><span></span></button>
    <nav class="main-nav" id="mainNav" aria-label="প্রধান মেনু">${NAV.map(([h, k, bn, en]) => `<a href="${h}" class="${k === page ? "active" : ""}" data-en="${en}">${bn}</a>`).join("")}</nav>
  </div></header>
  <div class="ticker" id="ticker" hidden><div class="container ticker-in"><b data-en="Latest">সর্বশেষ</b><div class="ticker-track"><div class="ticker-move" id="tickerMove"></div></div></div></div>`;
}
