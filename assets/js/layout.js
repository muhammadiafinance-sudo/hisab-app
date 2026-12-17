// Site header markup. Shared by site.js (in the browser) and the page generator,
// which writes the same header into every HTML page so it shows from the first paint.
import { esc, LOGO_SVG, logoHtml, icon } from "./common.js";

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
  ["contact.html", "contact", "যোগাযোগ", "Contact"],
  ["portal.html", "portal", "শিক্ষার্থী পোর্টাল", "Student Portal"]
];

/** Main menu: single links and drop-down groups. [href, page key, Bangla, English] */
export const MENU = [
  ["index.html", "home", "প্রথম পাতা", "Home"],
  { bn: "প্রতিষ্ঠান", en: "Institution", items: [
    ["about.html", "about", "আমাদের সম্পর্কে", "About us"],
    ["about.html#committee", "", "পরিচালনা কমিটি", "Managing committee"],
    ["teachers.html", "teachers", "শিক্ষকমণ্ডলী", "Teachers"],
    ["gallery.html", "gallery", "গ্যালারি", "Gallery"]] },
  { bn: "একাডেমিক", en: "Academics", items: [
    ["academics.html", "academics", "শ্রেণি ও পাঠ্যক্রম", "Classes & curriculum"],
    ["academics.html#routine", "", "ক্লাস রুটিন", "Class routine"],
    ["academics.html#calendar", "", "একাডেমিক ক্যালেন্ডার", "Academic calendar"],
    ["downloads.html", "downloads", "ডাউনলোড", "Downloads"]] },
  { bn: "ভর্তি", en: "Admission", items: [
    ["admission.html", "admission", "অনলাইন আবেদন", "Apply online"],
    ["admission.html#trackForm", "", "আবেদনের অবস্থা", "Application status"]] },
  ["results.html", "results", "ফলাফল", "Results"],
  ["notices.html", "notices", "নোটিশ", "Notices"],
  ["contact.html", "contact", "যোগাযোগ", "Contact"]
];
const navLink = ([h, k, bn, en], page) => `<a href="${h}" class="${k && k === page ? "active" : ""}"${k && k === page ? ' aria-current="page"' : ""} data-en="${en}">${bn}</a>`;
const navHTML = page => MENU.map((m, i) => Array.isArray(m) ? navLink(m, page)
  : `<div class="nav-dd${m.items.some(x => x[1] && x[1] === page) ? " active" : ""}"><button type="button" class="nav-dd-btn" aria-expanded="false" aria-controls="dd${i}"><span data-en="${m.en}">${m.bn}</span>${icon("chevronDown", "sm")}</button><div class="nav-dd-menu" id="dd${i}">${m.items.map(x => navLink(x, page)).join("")}</div></div>`).join("");

export function headerHTML(S, page) {
  return `
  <div class="topbar"><div class="container topbar-in">
    <span class="tb-left"><span data-s="phone-line"></span><span data-s="email-line"></span></span>
    <span class="tb-right"><a href="portal.html" class="tb-admin tb-portal">${icon("user", "sm")}<span data-en="Student login">শিক্ষার্থী লগইন</span></a><span class="tb-sep" aria-hidden="true"></span><a href="admin.html" class="tb-admin">${icon("lock", "sm")}<span data-en="Admin Portal">অ্যাডমিন পোর্টাল</span></a><span class="tb-sep" aria-hidden="true"></span><button class="lang-btn" id="langBtn" type="button" data-lang-toggle data-no-tr>English</button></span>
  </div></div>
  <header class="site-header"><div class="container header-in">
    <a class="brand" href="index.html">${logoHtml(S)}<span class="brand-txt"><strong data-s="nameBn">${esc(S.nameBn)}</strong><small data-s="nameEn">${esc(S.nameEn)}</small></span></a>
    <nav class="main-nav" id="mainNav" aria-label="প্রধান মেনু">${navHTML(page)}
      <div class="nav-extra"><a class="btn btn-gold btn-block" href="admission.html"><span data-en="Apply now">ভর্তি আবেদন</span></a><a class="nav-admin" href="portal.html">${icon("user", "sm")}<span data-en="Student login">শিক্ষার্থী লগইন</span></a><a class="nav-admin" href="admin.html">${icon("lock", "sm")}<span data-en="Admin Portal">অ্যাডমিন পোর্টাল</span></a></div>
    </nav>
    <div class="header-actions">
      <a class="btn btn-gold hdr-cta" href="admission.html"><span data-en="Apply now">ভর্তি আবেদন</span></a>
      <button class="lang-btn lang-mini" type="button" data-lang-toggle data-short data-no-tr aria-label="View in English">EN</button>
      <button class="menu-btn" id="menuBtn" type="button" aria-label="মেনু" aria-expanded="false" aria-controls="mainNav"><span></span><span></span><span></span></button>
    </div>
  </div></header>
  <div class="ticker" id="ticker" hidden><div class="container ticker-in"><b data-en="Latest">সর্বশেষ</b><div class="ticker-track"><div class="ticker-move" id="tickerMove"></div></div></div></div>`;
}
