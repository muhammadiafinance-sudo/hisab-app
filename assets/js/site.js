// Public website: shared layout + page-specific behaviour.
import { pageUrl, $, $$, esc, safeUrl, bnNum, fmtDate, CLASSES, GROUPS, BANKS, RELATIONS, joinAddress, EXAMS, NOTICE_CATS, computeResult, ADM_REQ_FIELDS, admRequired, toast, modal, avatar, LOGO_SVG, icon, hydrateIcons, monthShort, logoHtml, watchVersion } from "./common.js";
import { initLang, setLang, isEn, translatePage, tr, L } from "./i18n.js";
import { DEFAULT_SETTINGS, DEFAULT_SETTINGS_EN } from "./config.js";
import * as store from "./store.js";
import { screenSheet, printSheets } from "./marksheet.js";
import { NAV, headerHTML } from "./layout.js";

const page = document.body.dataset.page;

let S = null; // settings

// ---------------------------------------------------------------- Layout
function renderLayout() {
  const head = $("#site-header");
  // The header is already written into each HTML page so it shows from the first
  // paint; only fill in the madrasha's own name here (or build it if missing).
  if (head && !head.firstElementChild) head.innerHTML = headerHTML(S, page);
  $$('#site-header [data-s="nameBn"]').forEach(e => { if (e.textContent !== S.nameBn) e.textContent = S.nameBn; });
  $$('#site-header [data-s="nameEn"]').forEach(e => { if (e.textContent !== S.nameEn) e.textContent = S.nameEn; });
  // Custom institution logo (Admin → Settings): swap the default mark and the tab icon.
  const logoU = safeUrl(S.logo);
  if (logoU) {
    $$('#site-header .brand .logo').forEach(el => { el.outerHTML = `<img class="logo logo-img" src="${esc(logoU)}" alt="">`; });
    const fav = document.querySelector('link[rel="icon"]'); if (fav) fav.href = logoU;
  }

  const foot = $("#site-footer");
  if (foot) foot.innerHTML = `
  <footer class="site-footer"><div class="container footer-grid">
    <div><a class="brand light" href="index.html">${logoHtml(S)}<span><strong>${esc(S.nameBn)}</strong><small>${esc(S.nameEn)}</small></span></a>
      <p class="muted-light">${esc(S.slogan)}</p>
      <p class="muted-light small">${S.eiin ? `EIIN: ${esc(S.eiin)}` : ""}${S.madrasaCode ? ` · ${L("মাদ্রাসা কোড", "Madrasha code")}: ${esc(S.madrasaCode)}` : ""}${S.estd ? ` · ${L("স্থাপিত", "Established")}: ${esc(bnNum(S.estd))}` : ""}</p></div>
    <div><h4 data-en="Quick links">দ্রুত লিংক</h4><ul>${NAV.slice(1, 6).map(([h, , bn, en]) => `<li><a href="${h}" data-en="${en}">${bn}</a></li>`).join("")}</ul></div>
    <div><h4 data-en="Resources">তথ্যসেবা</h4><ul>${NAV.slice(6).map(([h, , bn, en]) => `<li><a href="${h}" data-en="${en}">${bn}</a></li>`).join("")}<li><a href="https://www.bmeb.gov.bd" target="_blank" rel="noopener">মাদ্রাসা শিক্ষা বোর্ড ${icon("external", "sm")}</a></li></ul></div>
    <div><h4 data-en="Contact">যোগাযোগ</h4><ul class="contact-list">
      ${S.address ? `<li>${icon("pin")}<span>${esc(S.address)}</span></li>` : ""}${S.phone ? `<li>${icon("phone")}<a href="tel:${esc(S.phone)}">${esc(S.phone)}</a></li>` : ""}${S.email ? `<li>${icon("mail")}<a href="mailto:${esc(S.email)}">${esc(S.email)}</a></li>` : ""}
      ${!S.address && !S.phone && !S.email ? `<li><a href="contact.html">যোগাযোগ পাতা দেখুন</a></li>` : ""}</ul>
      <div class="socials">${safeUrl(S.facebook) ? `<a href="${esc(safeUrl(S.facebook))}" target="_blank" rel="noopener">Facebook</a>` : ""}${safeUrl(S.youtube) ? `<a href="${esc(safeUrl(S.youtube))}" target="_blank" rel="noopener">YouTube</a>` : ""}</div></div>
  </div>
  <div class="footer-bottom"><div class="container">© ${bnNum(new Date().getFullYear())} ${esc(S.nameBn)} · ${L("সর্বস্বত্ব সংরক্ষিত", "All rights reserved")}</div></div></footer>`;

  $$('[data-s="phone-line"]').forEach(e => e.innerHTML = S.phone ? icon("phone") + esc(S.phone) : "");
  $$('[data-s="email-line"]').forEach(e => e.innerHTML = S.email ? icon("mail") + esc(S.email) : "");

  // Re-check that the menu fits once the real fonts and the madrasha's name are in.
  const fit = window.__fitNav || (() => { });
  fit(); document.fonts?.ready.then(fit);
  let rt; addEventListener("resize", () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(fit); });

  // Mobile menu: a panel under the header; closes on Escape, on a tap outside or on a link.
  const btn = $("#menuBtn"), nav = $("#mainNav"), root = document.documentElement;
  // Drop-down groups: open on hover (wide screens) or on a tap / Enter; in the phone menu they fold open.
  const dds = nav ? $$(".nav-dd", nav) : [];
  const setDD = (d, o) => { d.classList.toggle("open", o); $(".nav-dd-btn", d).setAttribute("aria-expanded", o); };
  const closeDD = except => dds.forEach(d => d !== except && d.classList.contains("open") && setDD(d, false));
  dds.forEach(d => $(".nav-dd-btn", d).addEventListener("click", () => { const o = !d.classList.contains("open"); closeDD(d); setDD(d, o); }));
  document.addEventListener("click", e => { if (!e.target.closest(".nav-dd, #menuBtn")) closeDD(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && dds.some(d => d.classList.contains("open"))) { const d = dds.find(x => x.classList.contains("open")); closeDD(); $(".nav-dd-btn", d)?.focus(); } });
  const setMenu = o => { nav?.classList.toggle("open", o); root.classList.toggle("menu-open", o); btn?.setAttribute("aria-expanded", o); closeDD(); if (o) dds.filter(d => d.classList.contains("active")).forEach(d => setDD(d, true)); };
  btn?.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && nav?.classList.contains("open")) { setMenu(false); btn.focus(); } });
  document.addEventListener("click", e => { if (nav?.classList.contains("open") && !e.target.closest("#mainNav, #menuBtn")) setMenu(false); });
  nav?.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("resize", () => { if (nav?.classList.contains("open") && getComputedStyle(btn).display === "none") setMenu(false); });
  setupLang();
}

function applyLang() {
  if (isEn()) $$("[data-en]").forEach(el => { el.textContent = el.dataset.en; });
  $$("[data-lang-toggle]").forEach(b => { b.textContent = "short" in b.dataset ? (isEn() ? "বাং" : "EN") : (isEn() ? "বাংলা" : "English"); b.setAttribute("data-no-tr", ""); b.setAttribute("aria-label", isEn() ? "বাংলায় দেখুন" : "View in English"); });
}
function setupLang() {
  $$("[data-lang-toggle]").forEach(b => b.addEventListener("click", () => setLang(isEn() ? "bn" : "en")));
  applyLang();
}

async function ticker() {
  try {
    const items = [];
    if (S.noticeTicker) items.push(`<span>${esc(S.noticeTicker)}</span>`);
    const n = (await store.list("notices", { publicOnly: true })).slice(0, 6);
    n.forEach(x => items.push(`<a href="notices.html?id=${encodeURIComponent(x.id)}">${esc(x.title)}</a>`));
    if (!items.length) return;
    $("#tickerMove").innerHTML = items.join('<i class="sep"></i>') + '<i class="sep"></i>' + items.join('<i class="sep"></i>');
    $("#ticker").hidden = false;
  } catch (e) { console.warn(e); }
}

// ---------------------------------------------------------------- Shared renderers
const noticeItem = x => {
  const d = new Date(x.createdAt || Date.now());
  return `<a class="notice-item" href="notices.html?id=${encodeURIComponent(x.id)}">
    <div class="n-date"><b>${bnNum(d.getDate())}</b><span>${monthShort(d)}</span></div>
    <div class="n-body"><h3>${x.pinned ? `<span class="pin" title="পিন করা">${icon("pinned")}</span>` : ""}${esc(x.title)}</h3><p><span class="chip">${esc(x.category || "সাধারণ")}</span> ${fmtDate(x.createdAt)}${x.fileUrl ? ` · <span class="att">${icon("clip", "sm")}সংযুক্তি</span>` : ""}</p></div></a>`;
};
const sortNotices = a => a.sort((x, y) => (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0) || (y.createdAt || 0) - (x.createdAt || 0));
const empty = t => `<div class="empty">${t}</div>`;
const errBox = e => { console.error(e); return empty("তথ্য লোড করা যায়নি। পরে আবার চেষ্টা করুন।"); };

const isImg = u => u.startsWith("data:image") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(u);
function showNotice(x) {
  const u = safeUrl(x.fileUrl);
  const link = pageUrl("notices.html?id=" + encodeURIComponent(x.id || "")).href;
  const m = modal(`<article class="nv">
    <header class="nv-head"><span class="chip">${esc(x.category || "সাধারণ")}</span><span class="nv-date">${icon("calendar", "sm")}${fmtDate(x.createdAt)}</span></header>
    <h2 class="modal-title nv-title">${esc(x.title)}</h2>
    ${x.body ? `<div class="prose nv-body">${esc(x.body)}</div>` : ""}
    ${u && isImg(u) ? `<img class="notice-img" src="${esc(u)}" alt="${esc(x.title)}">` : ""}
    ${u ? `<a class="nv-file" href="${esc(u)}" target="_blank" rel="noopener" ${u.startsWith("data:") ? "download" : ""}><span class="nv-file-ic">${icon(isImg(u) ? "image" : "file")}</span><span><b>সংযুক্তি</b><small>${isImg(u) ? "ছবি দেখুন / ডাউনলোড" : "PDF / ফাইল খুলুন বা ডাউনলোড করুন"}</small></span>${icon("download", "sm")}</a>` : ""}
    <footer class="nv-actions no-print">
      <button type="button" class="btn btn-primary" data-nprint>${icon("printer")}প্রিন্ট করুন</button>
      ${x.id ? `<button type="button" class="btn btn-ghost" data-ncopy>${icon("link")}লিংক কপি</button>` : ""}
    </footer></article>`, { wide: true });
  $("[data-nprint]", m.el).onclick = () => printNotice(x);
  $("[data-ncopy]", m.el)?.addEventListener("click", async () => {
    try { if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ title: x.title, url: link }); else { await navigator.clipboard.writeText(link); toast(L("লিংক কপি হয়েছে", "Link copied")); } }
    catch (err) { if (err?.name !== "AbortError") prompt(L("লিংকটি কপি করুন:", "Copy this link:"), link); }
  });
}
/** A notice on the madrasha's letterhead, ready for A4 printing. */
function printNotice(x) {
  const w = window.open("", "_blank"); if (!w) return toast(L("পপ-আপ চালু করুন", "Please allow pop-ups"), "err");
  const u = safeUrl(x.fileUrl), abs = u && !u.startsWith("data:") ? new URL(u, location.href).href : u;
  const ids = [S.eiin ? `EIIN: ${esc(S.eiin)}` : "", S.madrasaCode ? `${L("মাদ্রাসা কোড", "Madrasha code")}: ${esc(S.madrasaCode)}` : "", S.estd ? `${L("স্থাপিত", "Estd.")}: ${esc(bnNum(S.estd))}` : ""].filter(Boolean).join(" · ");
  const contact = [S.phone && `${L("ফোন", "Phone")}: ${esc(S.phone)}`, S.email && `${L("ইমেইল", "Email")}: ${esc(S.email)}`].filter(Boolean).join(" · ");
  const tail = String(x.body || "").slice(-80);
  const signed = /আদেশক্রমে|অধ্যক্ষ|সুপার|Principal/i.test(tail) || (S.principalTitle && tail.includes(S.principalTitle));
  const T = s => esc(tr(s));
  w.document.write(`<!doctype html><html lang="${isEn() ? "en" : "bn"}"><head><meta charset="utf-8"><title>${esc(x.title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700&family=Noto+Serif+Bengali:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;font-family:"Noto Serif Bengali","Noto Sans",serif;color:#111;font-size:12.5pt;line-height:1.75}
.page{position:relative;isolation:isolate;max-width:186mm;margin:0 auto;padding:6mm 2mm;min-height:270mm;display:flex;flex-direction:column}
.wm{position:absolute;inset:0;z-index:-1;display:grid;place-items:center;pointer-events:none;opacity:.045}.wm svg{width:120mm;height:120mm}
.lh{display:grid;grid-template-columns:22mm 1fr 22mm;align-items:center;gap:4mm;text-align:center}.lh svg{width:20mm;height:20mm}
.lh h1{margin:0;font-size:21pt;color:#052E59;line-height:1.3}.lh .en{font-family:"Noto Sans",sans-serif;font-size:10.5pt;letter-spacing:.06em;text-transform:uppercase;color:#333}
.lh .sub{font-size:10pt;color:#444;line-height:1.5}
.rule{height:0;border-top:2.5pt solid #052E59;border-bottom:1pt solid #E8B742;padding-top:1.2pt;margin:3mm 0 5mm}
.meta{display:flex;justify-content:space-between;font-size:11pt}
.kind{text-align:center;margin:6mm 0 4mm}.kind span{display:inline-block;border:1.2pt solid #052E59;padding:1mm 9mm;font-size:15pt;font-weight:700;color:#052E59;letter-spacing:.04em}
.subj{font-weight:700;margin:0 0 4mm}.body{white-space:pre-wrap;text-align:justify}
.att{margin-top:5mm}.att img{max-width:100%;max-height:120mm;display:block;margin:2mm auto;border:1px solid #ccc}.att p{font-size:10.5pt;color:#444}
.sign{margin-top:auto;padding-top:22mm;display:flex;justify-content:flex-end}.sign div{text-align:center;min-width:60mm;border-top:1pt solid #333;padding-top:1.5mm;font-size:11.5pt;line-height:1.5}
.foot{margin-top:8mm;border-top:.6pt solid #bbb;padding-top:2mm;font-size:8.5pt;color:#666;display:flex;justify-content:space-between;gap:4mm;font-family:"Noto Sans",sans-serif}
@page{size:A4;margin:12mm}@media screen{body{background:#eee}.page{background:#fff;margin:10mm auto;padding:14mm;box-shadow:0 2px 10px #0003}}
</style></head><body><div class="page">
<div class="wm">${LOGO_SVG}</div>
<header class="lh">${LOGO_SVG}<div><h1>${esc(S.nameBn)}</h1>${S.nameEn && S.nameEn !== S.nameBn ? `<div class="en">${esc(S.nameEn)}</div>` : ""}${S.address ? `<div class="sub">${esc(S.address)}</div>` : ""}${ids ? `<div class="sub">${ids}</div>` : ""}${contact ? `<div class="sub">${contact}</div>` : ""}</div><span></span></header>
<div class="rule"></div>
<div class="meta"><span>${T("বিষয়ের ধরন")}: ${T(x.category || "সাধারণ")}</span><span>${T("তারিখ")}: ${fmtDate(x.createdAt)}</span></div>
<div class="kind"><span>${T("নোটিশ")}</span></div>
<p class="subj">${T("বিষয়")}: ${esc(x.title)}</p>
${x.body ? `<div class="body">${esc(x.body)}</div>` : ""}
${u ? `<div class="att">${isImg(u) ? `<img src="${esc(abs)}" alt="">` : `<p>${T("সংযুক্তি")}: ${esc(abs.startsWith("data:") ? T("ওয়েবসাইটে দেখুন") : abs)}</p>`}</div>` : ""}
${signed ? "" : `<div class="sign"><div>${S.principalName ? esc(S.principalName) + "<br>" : ""}${esc(S.principalTitle || L("অধ্যক্ষ", "Principal"))}<br>${esc(S.nameBn)}</div></div>`}
<footer class="foot"${signed ? ' style="margin-top:auto"' : ""}><span>${esc(location.host ? pageUrl("notices.html").href : "")}</span><span>${T("প্রিন্টের তারিখ")}: ${fmtDate(Date.now())}</span></footer>
</div><script>(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { const im = [...document.images].filter(i => !i.complete); Promise.all(im.map(i => new Promise(r => { i.onload = i.onerror = r; }))).then(() => setTimeout(() => window.print(), 150)); });<\/script></body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------- Pages
const pages = {
  async home() {
    // ---- static texts from settings
    $("#principalMsg").textContent = S.principalMessage;
    $("#principalName").textContent = S.principalName || "";
    $("#principalTitle").textContent = S.principalTitle || "অধ্যক্ষ";
    $("#principalPhoto").innerHTML = avatar(S.principalPhoto, S.principalName || "অধ্যক্ষ", "principal-img");
    $("#aboutShort").textContent = S.about;
    if (!S.admissionOpen) $("#heroAdmission").textContent = "ভর্তি তথ্য";
    $("#admissionBadge").textContent = S.admissionOpen ? L(`${bnNum(S.admissionSession)} শিক্ষাবর্ষে ভর্তি চলছে`, `Admission open for ${S.admissionSession}`) : "স্বাগতম";
    $("#admSlideTitle").innerHTML = S.admissionOpen ? L(`${esc(bnNum(S.admissionSession))} শিক্ষাবর্ষে <span>ভর্তি চলছে</span>`, `Admission open <span>for ${esc(S.admissionSession)}</span>`) : L(`ভর্তি <span>তথ্য</span>`, `Admission <span>information</span>`);

    // ---- statistics with count-up
    const years = /^\d{4}$/.test(String(S.estd).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d))) ? new Date().getFullYear() - Number(String(S.estd).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d))) : 0;
    const stats = [[S.statStudents, "শিক্ষার্থী", "users"], [S.statTeachers, "শিক্ষক-শিক্ষিকা", "user"], [String(CLASSES.length), "শ্রেণি (১ম–আলিম)", "book"], [S.statPass, "পাসের হার", "award"], [years > 0 ? String(years) + "+" : "", "বছরের পথচলা", "calendar"],
      [String(new Set(CLASSES.map(c => c.level)).size), "শিক্ষা স্তর (ইবতেদায়ী, নিম্ন মাধ্যমিক, দাখিল, আলিম)", "cap"], ["2", "বিভাগ (সাধারণ ও বিজ্ঞান)", "list"]].filter(s => s[0]).slice(0, 4);
    $("#stats").innerHTML = stats.map(([v, l, ic]) => `<div class="stat"><span class="stat-ic">${icon(ic)}</span><div><b data-count="${esc(v)}">${esc(bnNum(v))}</b><span>${l}</span></div></div>`).join("");
    countUp($$("#stats [data-count]"));

    // ---- class strip with level filter
    const levels = ["সব", ...new Set(CLASSES.map(c => c.level))];
    const drawClasses = lv => {
      $$("#levelTabs button").forEach(b => b.classList.toggle("active", b.dataset.lv === lv));
      $("#classStrip").innerHTML = CLASSES.filter(c => lv === "সব" || c.level === lv).map(c => `<a class="class-pill" href="academics.html#${encodeURIComponent(c.name)}"><b>${c.short}</b><span>${c.name}</span><small>${c.level}</small><i class="cp-go">${icon("arrowRight", "sm")}</i></a>`).join("");
    };
    $("#levelTabs").innerHTML = levels.map(l => `<button type="button" role="tab" data-lv="${esc(l)}">${esc(l === "সব" ? "সকল শ্রেণি" : l)}</button>`).join("");
    $("#levelTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) drawClasses(b.dataset.lv); });
    drawClasses("সব");

    // ---- admission countdown
    const deadline = S.admissionOpen && S.admissionLastDate ? new Date(S.admissionLastDate + "T23:59:59") : null;
    if (deadline && deadline > new Date()) {
      $("#admCard").hidden = false;
      $("#admCardTitle").textContent = L(`${bnNum(S.admissionSession)} শিক্ষাবর্ষে ভর্তির শেষ সময়`, `Admission deadline for ${S.admissionSession}`);
      $("#countdown").hidden = false;
      startCountdown(deadline, [$("#countdown"), $("#countdown2")]);
    }

    // ---- data
    let gallery = [];
    try {
      const [n, ev, g] = await Promise.all([store.list("notices", { publicOnly: true }), store.list("events", { publicOnly: true }), store.list("gallery", { publicOnly: true })]);
      gallery = g;
      const sorted = sortNotices(n);
      const cats = ["সব", ...new Set(sorted.map(x => x.category || "সাধারণ"))].slice(0, 6);
      const drawNotices = c => {
        $$("#noticeTabs button").forEach(b => b.classList.toggle("active", b.dataset.c === c));
        const f = sorted.filter(x => c === "সব" || (x.category || "সাধারণ") === c).slice(0, 5);
        $("#homeNotices").innerHTML = f.length ? f.map(noticeItem).join("") : empty("এই বিভাগে কোনো নোটিশ নেই।");
      };
      $("#noticeTabs").innerHTML = cats.length > 2 ? cats.map(c => `<button type="button" role="tab" data-c="${esc(c)}">${esc(c)}</button>`).join("") : "";
      $("#noticeTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) drawNotices(b.dataset.c); });
      if (sorted.length) drawNotices("সব"); else $("#homeNotices").innerHTML = empty("এখনো কোনো নোটিশ প্রকাশিত হয়নি।");
      const today = new Date().toISOString().slice(0, 10);
      const up = ev.filter(e => (e.date || "") >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
      $("#homeEvents").innerHTML = up.length ? up.map(eventItem).join("") : empty("আসন্ন কোনো অনুষ্ঠান নেই।");
      const pics = g.filter(x => !x.slider).concat(g.filter(x => x.slider));
      $("#homeGallery").innerHTML = pics.length ? pics.slice(0, 5).map(galleryItem).join("") : empty("গ্যালারিতে ছবি যোগ করা হলে এখানে দেখা যাবে।");
      bindGallery(g);
    } catch (e) { $("#homeNotices").innerHTML = errBox(e); }

    // ---- hero slider (photos marked "show on home slider" in admin → gallery)
    heroSlider(gallery.filter(x => x.slider && safeUrl(x.imageUrl)).map(x => safeUrl(x.imageUrl)));
  },

  async about() {
    $("#aboutText").textContent = S.about;
    $("#historyText").textContent = S.history || "";
    $("#historyBlock").hidden = !S.history;
    $("#missionText").textContent = S.mission;
    $("#visionText").textContent = S.vision;
    $("#aboutPrincipalMsg").textContent = S.principalMessage;
    $("#aboutPrincipalName").textContent = [S.principalName, S.principalTitle].filter(Boolean).join(" — ");
    $("#aboutPrincipalPhoto").innerHTML = avatar(S.principalPhoto, S.principalName || "অধ্যক্ষ", "principal-img");
    const facts = [["প্রতিষ্ঠার সাল", S.estd], ["EIIN", S.eiin], ["মাদ্রাসা কোড", S.madrasaCode], ["শিক্ষা বোর্ড", "বাংলাদেশ মাদ্রাসা শিক্ষা বোর্ড"], ["শ্রেণি", "প্রথম শ্রেণি থেকে আলিম"], ["ঠিকানা", S.address]].filter(f => f[1]);
    $("#facts").innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
    try {
      const c = (await store.list("teachers", { publicOnly: true })).filter(t => t.category === "committee");
      $("#committee").innerHTML = c.length ? sortPeople(c).map(personCard).join("") : empty("পরিচালনা কমিটির তথ্য শিগগির যোগ করা হবে।");
    } catch (e) { $("#committee").innerHTML = errBox(e); }
  },

  async academics() {
    const { subjectsFor } = await import("./common.js");
    $("#classCards").innerHTML = CLASSES.map(c => `<article class="class-card" id="${esc(c.name)}">
      <div class="cc-head"><b>${c.short}</b><div><h3>${c.name}</h3><small>${L(`${c.en} · ${c.level}${c.groups ? " · বিভাগ: " + GROUPS.join(", ") : ""}`, `${tr(c.level)}${c.groups ? " · Groups: " + GROUPS.map(tr).join(", ") : ""}`)}</small></div></div>
      <details><summary>${L(`বিষয়সমূহ (${bnNum(subjectsFor(S, c.name).length)}টি)`, `Subjects (${subjectsFor(S, c.name).length})`)}</summary><ol>${subjectsFor(S, c.name).map(s => `<li>${s.code ? `<span class="subj-code">${esc(bnNum(s.code))}</span>` : ""}<span>${esc(isEn() && s.nameEn ? s.nameEn : s.name)}</span> <small class="muted">· ${L("পূর্ণমান", "Full marks")} ${bnNum(s.full)}${s.group ? ` · ${esc(tr(s.group))}` : ""}</small></li>`).join("")}</ol></details></article>`).join("");
    try {
      const [r, ev] = await Promise.all([store.list("routines", { publicOnly: true }), store.list("events", { publicOnly: true })]);
      $("#routines").innerHTML = r.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>শিরোনাম</th><th>শ্রেণি</th><th>ধরন</th><th></th></tr></thead><tbody>${r.map(x => `<tr><td>${esc(x.title)}</td><td>${esc(x.className || "সকল")}</td><td>${esc(x.type || "ক্লাস রুটিন")}</td><td>${linkBtn(x.fileUrl, "দেখুন")}${x.details ? ` <button class="btn btn-sm btn-ghost" data-rt="${esc(x.id)}">বিস্তারিত</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : empty("রুটিন প্রকাশিত হলে এখানে দেখা যাবে।");
      $("#routines").addEventListener("click", e => { const b = e.target.closest("[data-rt]"); if (!b) return; const x = r.find(i => i.id === b.dataset.rt); modal(`<h2 class="modal-title">${esc(x.title)}</h2><div class="prose pre">${esc(x.details)}</div>`, { wide: true }); });
      const evs = ev.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      $("#calendar").innerHTML = evs.length ? evs.map(eventItem).join("") : empty("একাডেমিক ক্যালেন্ডার শিগগির প্রকাশ করা হবে।");
    } catch (e) { $("#routines").innerHTML = errBox(e); }
  },

  async notices() {
    const list = $("#noticeList"), q = $("#nSearch"), cat = $("#nCat");
    cat.innerHTML = `<option value="">সকল ক্যাটাগরি</option>` + NOTICE_CATS.map(c => `<option value="${c}">${c}</option>`).join("");
    let all = [];
    try { all = sortNotices(await store.list("notices", { publicOnly: true })); } catch (e) { list.innerHTML = errBox(e); return; }
    const draw = () => {
      const t = q.value.trim().toLowerCase(), c = cat.value;
      const f = all.filter(x => (!c || x.category === c) && (!t || (x.title + " " + (x.body || "")).toLowerCase().includes(t)));
      list.innerHTML = f.length ? f.map(noticeItem).join("") : empty("কোনো নোটিশ পাওয়া যায়নি।");
    };
    q.addEventListener("input", draw); cat.addEventListener("change", draw); draw();
    list.addEventListener("click", e => { const a = e.target.closest(".notice-item"); if (!a) return; e.preventDefault(); const id = new URL(a.href).searchParams.get("id"); const x = all.find(n => n.id === id); if (x) { history.replaceState(null, "", "?id=" + encodeURIComponent(id)); showNotice(x); } });
    const id = new URLSearchParams(location.search).get("id");
    if (id) { const x = all.find(n => n.id === id) || await store.get("notices", id).catch(() => null); if (x && x.published) showNotice(x); }
  },

  async portal() { await (await import("./portal.js")).portalPage({ S, noticeItem, showNotice }); },

  async results() {
    const f = $("#resultForm");
    f.elements.className.innerHTML = CLASSES.map(c => `<option value="${c.name}">${c.name}</option>`).join("");
    f.exam.innerHTML = EXAMS.map(c => `<option value="${c}">${c}</option>`).join("");
    const y = new Date().getFullYear();
    f.year.innerHTML = Array.from({ length: 8 }, (_, i) => `<option value="${y - i}">${bnNum(y - i)}</option>`).join("");
    const qs = new URLSearchParams(location.search);
    ["className", "exam", "year", "roll"].forEach(k => qs.get(k) && (f.elements[k].value = qs.get(k)));
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const out = $("#resultOut"); out.innerHTML = `<div class="loading">${L("অনুসন্ধান করা হচ্ছে…", "Searching…")}</div>`;
      const roll = f.roll.value.trim().replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));
      try {
        const r = await store.get("results", store.resultId(f.year.value, f.exam.value, f.elements.className.value, roll));
        if (!r || !r.published) { out.innerHTML = empty("এই তথ্যের সঙ্গে মিলে এমন কোনো প্রকাশিত ফলাফল পাওয়া যায়নি। শ্রেণি, পরীক্ষা, সাল ও রোল যাচাই করুন।"); return; }
        out.innerHTML = marksheet(r);
        $("[data-print-sheet]", out).onclick = () => printSheets([r], S);
        const link = pageUrl("results.html"); link.search = new URLSearchParams({ year: r.year, exam: r.exam, className: r.className, roll: r.roll });
        history.replaceState(null, "", link.pathname + link.search);
        $("[data-copy-link]", out).onclick = async e => {
          try { if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ title: document.title, url: link.href }); else { await navigator.clipboard.writeText(link.href); toast(L("লিংক কপি হয়েছে", "Link copied")); } }
          catch (err) { if (err?.name !== "AbortError") prompt(L("লিংকটি কপি করুন:", "Copy this link:"), link.href); }
        };
        $("[data-new-search]", out).onclick = () => { out.innerHTML = ""; f.roll.value = ""; f.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => f.roll.focus({ preventScroll: true }), 350); };
        requestAnimationFrame(() => out.scrollIntoView({ behavior: "smooth", block: "start" }));
      } catch (err) { out.innerHTML = errBox(err); }
    });
    if (qs.get("roll")) f.requestSubmit();
  },

  async admission() {
    const f = $("#admForm"), E = f.elements;
    $("#admInfo").textContent = S.admissionInfo;
    $("#admSession").textContent = bnNum(S.admissionSession);
    $("#admLast").textContent = S.admissionLastDate ? fmtDate(S.admissionLastDate) : "অফিসে যোগাযোগ করুন";
    $("#admStatusBadge").innerHTML = S.admissionOpen ? `<span class="badge ok">ভর্তি চলছে</span>` : `<span class="badge no">অনলাইন আবেদন বর্তমানে বন্ধ</span>`;
    const opt = (v, t = v) => `<option value="${esc(v)}">${esc(t)}</option>`;
    E.className.innerHTML = opt("", "— নির্বাচন করুন —") + CLASSES.map(c => opt(c.name)).join("");
    E.group.innerHTML = opt("", "প্রযোজ্য নয়") + GROUPS.map(g => opt(g)).join("");
    E.className.addEventListener("change", () => { const c = CLASSES.find(c => c.name === E.className.value); $("#groupWrap").hidden = !c?.groups; if (!c?.groups) E.group.value = ""; });

    // ---- Address: division → district → upazila (option values stay Bangla in both languages)
    const { BD_GEO } = await import("./bd-geo.js");
    const pick = (list, v) => list.find(x => x[0] === v);
    const nm = x => isEn() ? x[1] : x[0];
    const OTHER = "অন্যান্য";
    for (const p of ["pre", "per"]) {
      const dv = E[p + "Division"], ds = E[p + "District"], up = E[p + "Upazila"], other = $(`[data-addr="${p}"] [data-other]`);
      dv.innerHTML = opt("", "— বিভাগ —") + BD_GEO.map(d => opt(d[0], nm(d))).join("");
      const fillDistricts = () => {
        const d = pick(BD_GEO, dv.value);
        ds.innerHTML = opt("", "— জেলা —") + (d ? d[2].map(x => opt(x[0], nm(x))).join("") : ""); ds.disabled = !d || dv.disabled;
        fillUpazilas();
      };
      const fillUpazilas = () => {
        const d = pick(BD_GEO, dv.value), x = d && pick(d[2], ds.value);
        up.innerHTML = opt("", "— উপজেলা / থানা —") + (x ? x[2].map(u => opt(u[0], nm(u))).join("") + opt(OTHER, L("অন্যান্য (সিটি এলাকা / থানা)", "Other (city area / thana)")) : ""); up.disabled = !x || dv.disabled;
        toggleOther();
      };
      const toggleOther = () => { const on = up.value === OTHER; other.hidden = !on; other.querySelector("input").required = on && !dv.disabled && dv.required; };
      dv.addEventListener("change", fillDistricts); ds.addEventListener("change", fillUpazilas); up.addEventListener("change", toggleOther);
      dv._fill = { fillDistricts, fillUpazilas, toggleOther };
    }
    // "Same as present address": copy the present address and lock the permanent one.
    const FIELDS = ["Division", "District", "Upazila", "UpazilaOther", "PostOffice", "PostCode", "Village"];
    const syncSame = () => {
      const same = E.sameAddress.checked, w = $("#perWrap");
      w.setAttribute("aria-disabled", same);
      $$("input,select", w).forEach(el => { el.disabled = same; });
      if (same) {
        E.perDivision.value = E.preDivision.value; E.perDivision._fill.fillDistricts();
        E.perDistrict.value = E.preDistrict.value; E.perDivision._fill.fillUpazilas();
        E.perUpazila.value = E.preUpazila.value; E.perDivision._fill.toggleOther();
        for (const k of ["UpazilaOther", "PostOffice", "PostCode", "Village"]) E["per" + k].value = E["pre" + k].value;
        $$("input,select", w).forEach(el => { el.disabled = true; });
      } else {  // keep the copied values so they can be edited
        E.perDistrict.disabled = !E.perDivision.value; E.perUpazila.disabled = !E.perDistrict.value;
        E.perDivision._fill.toggleOther();
      }
    };
    E.sameAddress.addEventListener("change", syncSame);
    $('[data-addr="pre"]').addEventListener("change", () => E.sameAddress.checked && syncSame());
    $('[data-addr="pre"]').addEventListener("input", () => E.sameAddress.checked && syncSame());

    // ---- Stipend account
    E.stipendBank.innerHTML = opt("", "— নির্বাচন করুন —") + Object.entries(BANKS).map(([g, list]) => g === "অন্যান্য" ? opt(list[0]) : `<optgroup label="${esc(L(g, g === "ব্যাংক" ? "Banks" : "Mobile banking"))}">${list.map(b => opt(b)).join("")}</optgroup>`).join("");
    E.stipendRelation.innerHTML = opt("", "— নির্বাচন করুন —") + RELATIONS.map(r => opt(r)).join("");
    const syncStipend = () => {
      const need = E.stipend.checked;
      $$("[data-stipend]", f).forEach(el => { el.required = need; });
      $("#bankOtherWrap").hidden = E.stipendBank.value !== "অন্যান্য"; E.stipendBankOther.required = need && !$("#bankOtherWrap").hidden;
      $("#relationWrap").hidden = E.stipendOwn.checked; E.stipendRelation.required = !E.stipendOwn.checked;
      if (E.stipendOwn.checked) E.stipendRelation.value = "";
    };
    [E.stipend, E.stipendBank, E.stipendOwn].forEach(el => el.addEventListener("change", syncStipend)); syncStipend();
    // Fill the holder's name from the student's name when the account is the student's own.
    E.stipendOwn.addEventListener("change", () => { if (E.stipendOwn.checked && !E.stipendAccountName.value) E.stipendAccountName.value = E.studentName.value; });

    // ---- Which fields must be filled in (chosen in Admin → Settings → ভর্তি)
    const REQ = admRequired(S);
    const star = (holder, on) => {
      const em = holder.querySelector(":scope > em");
      if (on && !em) { const x = document.createElement("em"); x.textContent = "*"; holder.insertBefore(x, holder.firstChild.nextSibling); holder.insertBefore(document.createTextNode(" "), x); }
      if (!on && em) em.remove();
    };
    const setReq = (el, on) => { el.required = on; const lab = el.closest("label"); if (lab) star(lab, on); };
    for (const k of ["dob", "birthReg", "gender", "blood", "fatherName", "fatherNid", "motherName", "motherNid", "guardianJob", "prevInstitution", "prevResult"]) setReq(E[k], REQ[k]);
    for (const k of ["birthCertDoc", "fatherNidDoc", "motherNidDoc"]) { const box = E[k].closest(".doc-up"); if (REQ[k]) box.dataset.required = "1"; else delete box.dataset.required; star($(".flabel", box), REQ[k]); }
    star($(".adm-photo-txt b"), REQ.photo);
    const ADDR_REQ = { pre: REQ.address, per: REQ.permanentAddress };
    for (const p of ["pre", "per"]) {
      for (const k of ["Division", "District", "Upazila", "PostOffice", "Village"]) setReq(E[p + k], ADDR_REQ[p]);
      setReq(E[p + "PostCode"], REQ.postCode);
      star($(`[data-addr="${p}"] [data-other]`), ADDR_REQ[p]);
    }

    // ---- Bangla digits typed into number fields become English digits
    $$("[data-digits]", f).forEach(el => el.addEventListener("input", () => { const v = toLatin(el.value).replace(/\D/g, ""); if (v !== el.value) el.value = v; }));

    // ---- Photo (top of the form)
    let photo = "";
    E.photo.addEventListener("change", async () => {
      const file = E.photo.files[0]; if (!file) return;
      if (!file.type.startsWith("image/")) { toast("শুধু ছবি (JPG/PNG) দিন", "err"); E.photo.value = ""; return; }
      photo = await store.compressImage(file, 360);
      $("#photoPrev").innerHTML = `<img src="${photo}" alt="">`; $("#photoPrev").classList.add("has");
      $(".adm-photo .file-btn span").textContent = tr("ছবি পরিবর্তন করুন");
    });

    // ---- Documents: birth certificate and parents' NID (image or PDF)
    const DOCS = [["birthCertDoc", "birth", "birthCertFile", "জন্ম নিবন্ধন সনদ"], ["fatherNidDoc", "fnid", "fatherNidFile", "পিতার জাতীয় পরিচয়পত্র"], ["motherNidDoc", "mnid", "motherNidFile", "মাতার জাতীয় পরিচয়পত্র"]];
    for (const [name] of DOCS) {
      const input = E[name], box = input.closest(".doc-up"), txt = $(".doc-txt", box);
      input.addEventListener("change", () => {
        const file = input.files[0];
        box.classList.remove("done"); $(".doc-thumb", box)?.remove();
        if (!file) { txt.textContent = tr("ছবি (JPG/PNG) অথবা PDF (সর্বোচ্চ ৫০০ KB) বাছাই করুন"); return; }
        if (!store.ADM_DOC_TYPES.includes(file.type)) { toast("শুধু ছবি (JPG/PNG) অথবা PDF ফাইল দিন", "err"); input.value = ""; txt.textContent = tr("ছবি (JPG/PNG) অথবা PDF (সর্বোচ্চ ৫০০ KB) বাছাই করুন"); return; }
        if (file.type === "application/pdf" && file.size > store.FILE_MAX) { toast("PDF ফাইলটি ৫০০ KB-এর বেশি। ছোট PDF দিন অথবা কাগজটির ছবি তুলে JPG দিন।", "err"); input.value = ""; txt.textContent = tr("ছবি (JPG/PNG) অথবা PDF (সর্বোচ্চ ৫০০ KB) বাছাই করুন"); return; }
        box.classList.add("done");
        txt.textContent = `${file.name} · ${file.size > 1048576 ? (file.size / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(file.size / 1024)) + " KB"}`;
        if (file.type.startsWith("image/")) { const img = document.createElement("img"); img.className = "doc-thumb"; img.alt = ""; img.src = URL.createObjectURL(file); $(".doc-drop", box).appendChild(img); }
      });
    }

    if (!S.admissionOpen) { f.querySelectorAll("input,select,textarea,button").forEach(i => i.disabled = true); }
    // ---- Step-by-step form: one section at a time
    const stepOf = el => el.closest("fieldset[data-step]")?.dataset.step || "5";
    const STEPS = 5; let cur = 1;
    const stepLinks = $$(".form-steps a", f);
    const goStep = (n, scroll = true) => {
      cur = Math.min(STEPS, Math.max(1, n));
      $$("fieldset[data-step]", f).forEach(fs => fs.classList.toggle("wiz-off", Number(fs.dataset.step) !== cur));
      $(".form-submit", f).classList.toggle("wiz-off", cur !== STEPS);
      stepLinks.forEach(a => { const on = Number(a.dataset.step) === cur; a.classList.toggle("current", on); if (on) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current"); });
      $("#wizPrev").style.visibility = cur > 1 ? "" : "hidden";
      $("#wizNext").hidden = cur === STEPS;
      $("#wizCount").textContent = `${L("ধাপ", "Step")} ${bnNum(cur)} / ${bnNum(STEPS)}`;
      const a = stepLinks[cur - 1]; a?.parentElement.scrollTo?.({ left: a.offsetLeft - 16, behavior: "smooth" });
      if (scroll) $(".form-steps", f).scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      markSteps();
    };
    const markSteps = () => stepLinks.forEach(a => {
      const req = $$("fieldset[data-step]", f).filter(s => s.dataset.step === a.dataset.step).flatMap(s => $$("[required]", s)).filter(el => !el.disabled && !el.closest("[hidden]"));
      a.classList.toggle("done", Number(a.dataset.step) !== cur && req.length > 0 && req.every(el => el.type === "checkbox" ? el.checked : String(el.value).trim() && el.checkValidity()));
    });
    f.addEventListener("input", markSteps); f.addEventListener("change", markSteps);

    const bad = (el, msg) => { if (Number(stepOf(el)) !== cur) goStep(Number(stepOf(el)), false); toast(msg, "err"); el.focus(); el.scrollIntoView?.({ block: "center", behavior: "smooth" }); return false; };
    /** Check the whole form, or only one step (only = "1" … "5"). */
    const check = only => {
      const inS = el => !only || stepOf(el) === String(only);
      // required fields first, top to bottom
      const first = [...f.elements].find(el => el.willValidate && !el.checkValidity() && inS(el));
      if (first) { if (Number(stepOf(first)) !== cur) goStep(Number(stepOf(first)), false); first.reportValidity(); first.scrollIntoView?.({ block: "center", behavior: "smooth" }); return false; }
      if (REQ.photo && !photo && inS(E.photo)) return bad(E.photo, "শিক্ষার্থীর ছবি দিন");
      for (const [name, , , label] of DOCS) { const el = E[name]; if (inS(el) && el.closest(".doc-up").dataset.required && !el.files[0]) return bad(el, `${tr(label)} ${tr("আপলোড করুন")}`); }
      const digits = el => toLatin(el.value).replace(/\D/g, "");
      if (inS(E.birthReg) && (E.birthReg.value || E.birthReg.required) && !/^\d{17}$/.test(digits(E.birthReg))) return bad(E.birthReg, "জন্ম নিবন্ধন নম্বর ১৭ অঙ্কের হতে হবে");
      for (const el of [E.fatherNid, E.motherNid]) if (inS(el) && el.value && !/^(\d{10}|\d{13}|\d{17})$/.test(digits(el))) return bad(el, "জাতীয় পরিচয়পত্র নম্বর ১০, ১৩ বা ১৭ অঙ্কের হতে হবে");
      for (const el of [E.prePostCode, E.perPostCode]) if (inS(el) && el.value && !/^\d{4}$/.test(digits(el))) return bad(el, "পোস্ট কোড ৪ অঙ্কের হতে হবে");
      if (inS(E.guardianPhone) && !/^01[3-9]\d{8}$/.test(toLatin(E.guardianPhone.value).replace(/[\s-]/g, "").replace(/^\+?88/, ""))) return bad(E.guardianPhone, "সঠিক মোবাইল নম্বর দিন (০১XXXXXXXXX)");
      return true;
    };
    const next = () => { if (E.sameAddress.checked) syncSame(); if (check(cur)) goStep(cur + 1); };
    $("#wizNext").addEventListener("click", next);
    $("#wizPrev").addEventListener("click", () => goStep(cur - 1));
    // Step bar: go back freely; going forward checks each step on the way.
    stepLinks.forEach(a => a.addEventListener("click", e => {
      e.preventDefault(); const n = Number(a.dataset.step);
      if (E.sameAddress.checked) syncSame();
      for (let k = cur; k < n; k++) if (!check(k)) return;
      goStep(n);
    }));
    // Enter in a text box moves to the next step instead of submitting early.
    f.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input:not([type=checkbox]):not([type=file])") && cur < STEPS) { e.preventDefault(); next(); } });
    goStep(1, false);
    /** All answers as they will be saved (files are uploaded separately). */
    const collect = () => {
      const same = E.sameAddress.checked;
      if (same) $$("#perWrap input, #perWrap select").forEach(el => { el.disabled = false; });
      const data = Object.fromEntries(new FormData(f));
      if (same) $$("#perWrap input, #perWrap select").forEach(el => { el.disabled = true; });
      for (const k of ["photo", "agree", "birthCertDoc", "fatherNidDoc", "motherNidDoc"]) delete data[k];
      for (const k of Object.keys(data)) if (k.startsWith("_") || k.startsWith("cf-")) delete data[k];
      Object.keys(data).forEach(k => data[k] = String(data[k]).trim().slice(0, 600));
      for (const k of ["birthReg", "fatherNid", "motherNid", "prePostCode", "perPostCode"]) data[k] = toLatin(data[k] || "").replace(/\D/g, "");
      data.sameAddress = same ? "1" : ""; data.stipend = E.stipend.checked ? "1" : ""; data.stipendOwn = E.stipendOwn.checked ? "1" : "";
      if (data.stipendOwn) data.stipendRelation = "";
      if (data.stipendBank !== "অন্যান্য") data.stipendBankOther = "";
      for (const p of ["pre", "per"]) if (data[p + "Upazila"] !== "অন্যান্য") data[p + "UpazilaOther"] = "";
      data.studentNameBn = data.studentName;  // the form now asks for one name only (kept for older records / other pages)
      data.address = joinAddress(data, "pre");
      data.permanentAddress = joinAddress(data, "per");
      return data;
    };

    /** Final preview of everything entered; the application is sent only after "OK". */
    const preview = () => {
      const d = collect(), dash = "—";
      const v = x => x ? esc(tr(x)) : `<span class="muted">${dash}</span>`;
      const file = name => { const x = E[name].files[0]; return x ? `${icon("check", "sm")} ${esc(x.name)}` : `<span class="muted">${L("দেওয়া হয়নি", "Not given")}</span>`; };
      const rows = list => `<dl class="pv-rows">${list.map(([k, val]) => `<div><dt>${esc(tr(k))}</dt><dd>${val}</dd></div>`).join("")}</dl>`;
      const sec = (n, title, list) => `<section class="pv-sec"><header><h3><b>${bnNum(n)}</b>${esc(tr(title))}</h3><button type="button" class="btn btn-sm btn-ghost" data-edit="${n}">${icon("edit", "sm")}${L("সম্পাদনা", "Edit")}</button></header>${rows(list)}</section>`;
      const dob = d.dob ? fmtDate(d.dob) : "";
      const html = `<div class="pv">
        <div class="pv-top">
          ${photo ? `<img class="pv-photo" src="${photo}" alt="">` : `<div class="pv-photo empty">${icon("user")}<small>${L("ছবি নেই", "No photo")}</small></div>`}
          <div><p class="eyebrow">${L("চূড়ান্ত প্রিভিউ", "Final preview")}</p><h2 class="modal-title">${esc(d.studentNameBn || d.studentName)}</h2>
          <p class="muted">${esc(tr(d.className))}${d.group ? ` · ${esc(tr(d.group))}` : ""} · ${L("শিক্ষাবর্ষ", "Academic year")} ${esc(bnNum(S.admissionSession))}</p></div>
        </div>
        <p class="pv-note">${icon("info", "sm")}<span>${L("জমা দেওয়ার আগে সব তথ্য ভালোভাবে মিলিয়ে নিন। কোনো ভুল থাকলে “সংশোধন করুন” বা “সম্পাদনা” চাপুন।", "Check every detail before submitting. If something is wrong, press “Make changes” or “Edit”.")}</span></p>
        ${sec(1, "শিক্ষার্থীর তথ্য", [["শিক্ষার্থীর নাম (ইংরেজিতে)", v(d.studentName)], ["জন্ম তারিখ", v(dob)], ["জন্ম নিবন্ধন নম্বর", v(d.birthReg)], ["লিঙ্গ", v(d.gender)], ["রক্তের গ্রুপ", v(d.blood)], ["ভর্তিচ্ছু শ্রেণি", v(d.className)], ...(d.group ? [["বিভাগ", v(d.group)]] : []), ["জন্ম নিবন্ধন সনদ", file("birthCertDoc")]])}
        ${sec(2, "পিতা-মাতা ও অভিভাবকের তথ্য", [["পিতার নাম", v(d.fatherName)], ["পিতার জাতীয় পরিচয়পত্র (NID) নম্বর", v(d.fatherNid)], ["পিতার জাতীয় পরিচয়পত্রের কপি", file("fatherNidDoc")], ["মাতার নাম", v(d.motherName)], ["মাতার জাতীয় পরিচয়পত্র (NID) নম্বর", v(d.motherNid)], ["মাতার জাতীয় পরিচয়পত্রের কপি", file("motherNidDoc")], ["অভিভাবকের মোবাইল", v(d.guardianPhone)], ["অভিভাবকের পেশা", v(d.guardianJob)]])}
        ${sec(3, "ঠিকানা", [["বর্তমান ঠিকানা", v(d.address)], ["স্থায়ী ঠিকানা", d.sameAddress ? `${v(d.permanentAddress)} <small class="muted">(${L("বর্তমান ঠিকানার মতো", "same as present")})</small>` : v(d.permanentAddress)]])}
        ${sec(4, "উপবৃত্তি ও ব্যাংক হিসাব", d.stipend || d.stipendAccountNo ? [["উপবৃত্তি", d.stipend ? L("পাচ্ছে", "Receiving") : L("পাচ্ছে না", "Not receiving")], ["ব্যাংক / মোবাইল ব্যাংকিং", v(d.stipendBank === "অন্যান্য" ? d.stipendBankOther : d.stipendBank)], ["হিসাব নম্বর", v(d.stipendAccountNo)], ["হিসাবধারীর নাম", v(d.stipendAccountName)], ["হিসাবধারীর সম্পর্ক", d.stipendOwn ? L("শিক্ষার্থী নিজে", "The student") : v(d.stipendRelation)]] : [["উপবৃত্তি", L("পাচ্ছে না", "Not receiving")]])}
        ${sec(5, "পূর্ববর্তী শিক্ষা", [["পূর্ববর্তী প্রতিষ্ঠানের নাম", v(d.prevInstitution)], ["সর্বশেষ পরীক্ষার ফলাফল / জিপিএ", v(d.prevResult)], ["অন্যান্য তথ্য", v(d.notes)]])}
        <div class="pv-actions"><button type="button" class="btn btn-ghost" data-fix>${icon("arrowLeft", "sm")}${L("সংশোধন করুন", "Make changes")}</button><button type="button" class="btn btn-gold btn-lg" data-ok>${icon("check", "sm")}${L("ঠিক আছে, আবেদন জমা দিন", "OK, submit application")}</button></div>
      </div>`;
      const m = modal(html, { wide: true });
      m.el.classList.add("pv-modal");
      m.el.querySelector("[data-fix]").onclick = () => m.close();
      m.el.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => { m.close(); goStep(Number(b.dataset.edit)); });
      m.el.querySelector("[data-ok]").onclick = () => { m.close(); send(); };
      m.el.querySelector("[data-ok]").focus();
    };

    f.addEventListener("submit", e => {
      e.preventDefault();
      if (E.sameAddress.checked) syncSame();
      if (!check()) return;
      preview();
    });

    const guard = spamGuard(f);
    const send = async () => {
      const btn = f.querySelector("[type=submit]"); btn.disabled = true;
      if (guard.trapped()) { btn.disabled = false; return; }
      const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", rnd = crypto.getRandomValues(new Uint8Array(7));
      const id = "SIAM" + String(new Date().getFullYear()).slice(2) + "-" + [...rnd].map(b => alpha[b % alpha.length]).join("");
      try {
        // 1) documents
        const files = {};
        for (const [name, kind, field, label] of DOCS) {
          const file = E[name].files[0]; if (!file) continue;
          btn.textContent = `${tr(label)} ${tr("আপলোড হচ্ছে…")}`;
          try { files[field] = await store.uploadAdmissionDoc(id, kind, file); }
          catch (err) { err.message = `${tr(label)}: ${err.message}`; throw err; }
        }
        // 2) the application (disabled permanent-address fields are copied explicitly)
        btn.textContent = tr("জমা হচ্ছে…");
        const data = collect();
        const rec = { ...data, ...files, photo, session: String(S.admissionSession), status: "Pending", adminNote: "", createdAt: Date.now() };
        await store.submitAdmission(id, { ...rec, ...guard.extra() });
        $("#admDone").hidden = false; f.hidden = true;
        $("#admDone").innerHTML = `<div class="success-card"><div class="big-check">${icon("check")}</div><h2>আবেদন সফলভাবে জমা হয়েছে</h2>
          <p>আপনার ট্র্যাকিং আইডি সংরক্ষণ করুন:</p><div class="tracking">${id}</div>
          <p class="muted">এই আইডি দিয়ে নিচের "আবেদনের অবস্থা" অংশে খোঁজ নিতে পারবেন। প্রয়োজনীয় কাগজপত্রসহ মাদ্রাসা অফিসে যোগাযোগ করুন।</p>
          <div class="btn-row"><button class="btn btn-primary" id="printApp">${icon("printer")}আবেদনপত্র প্রিন্ট</button><a class="btn btn-ghost" href="admission.html">নতুন আবেদন</a></div></div>`;
        $("#printApp").onclick = () => printApplication({ id, ...rec });
        $("#trackId").value = id;
        window.scrollTo({ top: $("#admDone").offsetTop - 120, behavior: "smooth" });
      } catch (err) {
        console.error(err);
        toast(err.message && !/permission|insufficient/i.test(err.message) ? err.message : "আবেদন জমা হয়নি। আবার চেষ্টা করুন।", "err");
        guard.reset();
        btn.disabled = false; btn.textContent = tr("আবেদন জমা দিন");
      }
    };
    $("#trackForm").addEventListener("submit", async e => {
      e.preventDefault();
      const out = $("#trackOut"), id = $("#trackId").value.trim().toUpperCase();
      out.innerHTML = `<div class="loading">খোঁজা হচ্ছে…</div>`;
      try {
        const a = id ? await store.trackAdmission(id) : null;
        if (!a) { out.innerHTML = empty("এই ট্র্যাকিং আইডির কোনো আবেদন পাওয়া যায়নি।"); return; }
        const st = { Pending: ["অপেক্ষমাণ", "warn"], Approved: ["অনুমোদিত", "ok"], Rejected: ["বাতিল", "no"], Admitted: ["ভর্তি সম্পন্ন", "ok"] }[a.status] || [a.status, "warn"];
        out.innerHTML = `<div class="track-card"><div><b>${esc(a.studentNameBn || a.studentName)}</b><p class="muted"><span>${esc(a.className)}</span> · ${L("আবেদন", "Applied")}: ${fmtDate(a.createdAt)}</p></div><span class="badge ${st[1]}">${st[0]}</span>${a.adminNote ? `<p class="note">অফিসের মন্তব্য: ${esc(a.adminNote)}</p>` : ""}</div>`;
      } catch (err) { out.innerHTML = errBox(err); }
    });
  },

  async teachers() {
    const box = $("#people"), tabs = $("#peopleTabs");
    let all = [];
    try { all = sortPeople(await store.list("teachers", { publicOnly: true })); } catch (e) { box.innerHTML = errBox(e); return; }
    const draw = cat => {
      $$("button", tabs).forEach(b => b.classList.toggle("active", b.dataset.cat === cat));
      const f = all.filter(t => (t.category || "teacher") === cat);
      box.innerHTML = f.length ? f.map(personCard).join("") : empty("তথ্য শিগগির যোগ করা হবে।");
    };
    tabs.addEventListener("click", e => { const b = e.target.closest("button"); if (b) draw(b.dataset.cat); });
    draw(new URLSearchParams(location.search).get("cat") || "teacher");
    box.addEventListener("click", e => {
      const c = e.target.closest("[data-person]"); if (!c) return;
      const t = all.find(x => x.id === c.dataset.person);
      modal(`<div class="person-modal">${avatar(t.photoUrl, t.name, "avatar xl")}<div><h2 class="modal-title">${esc(t.name)}</h2><p><b>${esc(t.designation)}</b>${t.subject ? ` · <span>${esc(t.subject)}</span>` : ""}</p>
        ${t.qualification ? `<p class="meta">${icon("cap")}${esc(t.qualification)}</p>` : ""}${t.joinDate ? `<p class="meta">${icon("calendar")}${L("যোগদান", "Joined")}: ${fmtDate(t.joinDate)}</p>` : ""}${t.phone ? `<p class="meta">${icon("phone")}<a href="tel:${esc(t.phone)}">${esc(t.phone)}</a></p>` : ""}${t.email ? `<p class="meta">${icon("mail")}${esc(t.email)}</p>` : ""}
        ${t.bio ? `<p class="prose">${esc(t.bio)}</p>` : ""}</div></div>`);
    });
  },

  async gallery() {
    const box = $("#galleryGrid"), tabs = $("#galTabs");
    let all = [];
    try { all = await store.list("gallery", { publicOnly: true }); } catch (e) { box.innerHTML = errBox(e); return; }
    const albums = [...new Set(all.map(g => g.album || "সাধারণ"))];
    tabs.innerHTML = [`<button class="active" data-a="">সব</button>`, ...albums.map(a => `<button data-a="${esc(a)}">${esc(a)}</button>`)].join("");
    const draw = a => {
      $$("button", tabs).forEach(b => b.classList.toggle("active", b.dataset.a === a));
      const f = all.filter(g => !a || (g.album || "সাধারণ") === a);
      box.innerHTML = f.length ? f.map(galleryItem).join("") : empty("এখনো কোনো ছবি যোগ করা হয়নি।");
    };
    tabs.addEventListener("click", e => { const b = e.target.closest("button"); if (b) draw(b.dataset.a); });
    draw(""); bindGallery(all);
  },

  async downloads() {
    const box = $("#dlList");
    try {
      const all = await store.list("downloads", { publicOnly: true });
      const cats = [...new Set(all.map(d => d.category || "অন্যান্য"))];
      box.innerHTML = all.length ? cats.map(c => `<h3 class="dl-cat">${esc(c)}</h3><div class="dl-grid">${all.filter(d => (d.category || "অন্যান্য") === c).map(d => `<div class="dl-card"><div class="dl-icon">${icon("file")}</div><div><h4>${esc(d.title)}</h4><p class="muted">${fmtDate(d.createdAt)}</p></div>${linkBtn(d.url, "ডাউনলোড")}</div>`).join("")}</div>`).join("") : empty("ডাউনলোডযোগ্য ফাইল প্রকাশিত হলে এখানে দেখা যাবে।");
    } catch (e) { box.innerHTML = errBox(e); }
  },

  async contact() {
    $("#cAddress").textContent = S.address || "—";
    $("#cPhone").innerHTML = S.phone ? `<a href="tel:${esc(S.phone)}">${esc(S.phone)}</a>` : "—";
    $("#cEmail").innerHTML = S.email ? `<a href="mailto:${esc(S.email)}">${esc(S.email)}</a>` : "—";
    const m = safeUrl(S.mapEmbed);
    if (m && /^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed/.test(m)) $("#map").innerHTML = `<iframe src="${esc(m)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="মানচিত্র"></iframe>`;
    const f = $("#contactForm"), guard = spamGuard(f);
    f.addEventListener("submit", async e => {
      e.preventDefault(); if (!f.reportValidity()) return;
      const d = Object.fromEntries(new FormData(f)); Object.keys(d).forEach(k => d[k] = String(d[k]).trim().slice(0, 2000));
      for (const k of Object.keys(d)) if (k.startsWith("_") || k.startsWith("cf-")) delete d[k];
      if (guard.trapped()) { f.reset(); toast("আপনার বার্তা পাঠানো হয়েছে। ধন্যবাদ!"); return; }
      const b = f.querySelector("[type=submit]"); b.disabled = true;
      try { await store.add("messages", { ...d, ...guard.extra(), status: "New", createdAt: Date.now() }); f.reset(); guard.reset(); toast("আপনার বার্তা পাঠানো হয়েছে। ধন্যবাদ!"); }
      catch (err) { console.error(err); toast(err.status === 429 || err.status === 400 ? err.message : "বার্তা পাঠানো যায়নি", "err"); guard.reset(); }
      b.disabled = false;
    });
  }
};

// ---------------------------------------------------------------- Spam protection
/** Public forms: a hidden trap field that people never see (bots fill it in) and, when
 *  the own server has Cloudflare Turnstile set up, the "I am human" check. */
function spamGuard(form) {
  const trap = document.createElement("div");
  trap.setAttribute("aria-hidden", "true");
  trap.style.cssText = "position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden";
  trap.innerHTML = `<label>Leave this empty<input type="text" name="_hp" tabindex="-1" autocomplete="off"></label>`;
  form.append(trap);
  const hp = trap.querySelector("input");
  let wid = null;
  if (store.TURNSTILE && store.MODE === "api") {
    const box = document.createElement("div");
    box.className = "ts-box"; box.style.margin = "10px 0";
    const at = form.querySelector("[type=submit]");
    (at?.closest(".form-actions, .btn-row, .adm-nav") || at || form.lastChild).before(box);
    const draw = () => { wid = window.turnstile.render(box, { sitekey: store.TURNSTILE, language: isEn() ? "en" : "bn" }); };
    if (window.turnstile) draw();
    else { const sc = document.createElement("script"); sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; sc.async = true; sc.onload = draw; document.head.append(sc); }
  }
  return {
    trapped: () => hp.value.trim() !== "",
    extra: () => store.MODE === "api" ? { _hp: hp.value, ...(wid !== null ? { _ts: window.turnstile.getResponse(wid) || "" } : {}) } : {},
    reset: () => { if (wid !== null) try { window.turnstile.reset(wid); } catch { } }
  };
}

// ---------------------------------------------------------------- Small renderers
function linkBtn(url, label) {
  const u = safeUrl(url); if (!u) return "";
  return `<a class="btn btn-sm btn-primary" href="${esc(u)}" target="_blank" rel="noopener" ${u.startsWith("data:") ? "download" : ""}>${icon("download", "sm")}${label}</a>`;
}
function eventItem(e) {
  const d = new Date((e.date || "") + "T00:00:00");
  return `<div class="event-item"><div class="ev-date"><b>${isNaN(d) ? "" : bnNum(d.getDate())}</b><span>${isNaN(d) ? "" : monthShort(d)}</span></div><div><h4>${esc(e.title)}</h4><p class="muted">${fmtDate(e.date)}${e.place ? ` · <span>${esc(e.place)}</span>` : ""}</p></div></div>`;
}
const ORDER = ["অধ্যক্ষ", "উপাধ্যক্ষ", "সুপার", "সভাপতি"];
function sortPeople(a) { return a.sort((x, y) => (Number(x.order) || 999) - (Number(y.order) || 999) || ((ORDER.indexOf(x.designation) + 1 || 99) - (ORDER.indexOf(y.designation) + 1 || 99))); }
function personCard(t) {
  return `<button class="person" data-person="${esc(t.id)}" type="button">${avatar(t.photoUrl, t.name, "avatar lg")}<h3>${esc(t.name)}</h3><p>${esc(t.designation || "")}</p>${t.subject ? `<small>${esc(t.subject)}</small>` : ""}</button>`;
}
function galleryItem(g) {
  const u = safeUrl(g.imageUrl); if (!u) return "";
  return `<button class="g-item" type="button" data-g="${esc(g.id)}"><img src="${esc(u)}" alt="${esc(g.title || "")}" loading="lazy">${g.title ? `<span>${esc(g.title)}</span>` : ""}</button>`;
}
function bindGallery(all) {
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-g]"); if (!b) return;
    const g = all.find(x => x.id === b.dataset.g); if (!g) return;
    modal(`<img class="lightbox-img" src="${esc(safeUrl(g.imageUrl))}" alt="${esc(g.title || "")}"><p class="center"><b>${esc(g.title || "")}</b> ${g.album ? `<span class="chip">${esc(g.album)}</span>` : ""}</p>`, { wide: true });
  });
}

/** Result view: a summary card, a subject list (easy to read on a phone) and the
 *  formal sheet (shown on wider screens and used for printing). */
export function marksheet(r) {
  const c = computeResult(r.subjects);
  const pct = c.fullTotal ? (c.total / c.fullTotal) * 100 : 0;
  const chips = [[L("শ্রেণি", "Class"), tr(r.className) + (r.group ? ` (${tr(r.group)})` : "")], [L("রোল", "Roll"), bnNum(r.roll)], [L("পরীক্ষা", "Exam"), tr(r.exam)], [L("সাল", "Year"), bnNum(r.year)]];
  const stats = [[L("মোট নম্বর", "Total marks"), `${bnNum(c.total)}<small>/${bnNum(c.fullTotal)}</small>`], [L("শতকরা", "Percentage"), bnNum(pct.toFixed(1)) + "%"], [L("লেটার গ্রেড", "Letter grade"), c.grade]];
  if (r.position) stats.push([L("মেধাস্থান", "Merit position"), bnNum(r.position)]);
  if (c.failed) stats.push([L("অকৃতকার্য বিষয়", "Failed subjects"), bnNum(c.failed)]);
  const subj = c.rows.map(s => {
    const p = s.marks === "AB" ? 0 : Math.max(0, Math.min(100, (s.marks / s.full) * 100));
    return `<li class="${s.grade === "F" ? "f" : ""}"><div class="rv-sub"><b>${esc(isEn() && s.subjectEn ? s.subjectEn : tr(s.subject))}</b><span>${s.marks === "AB" ? L("অনুপস্থিত", "Absent") : `${bnNum(s.marks)} / ${bnNum(s.full)}`}</span></div>
      <div class="rv-bar"><i style="width:${p.toFixed(1)}%"></i></div><span class="rv-g">${s.grade}<small>${bnNum(s.gp.toFixed(2))}</small></span></li>`;
  }).join("");
  return `<div class="rv" id="resultView">
    <section class="rv-hero ${c.passed ? "pass" : "fail"}">
      <div class="rv-gpa" style="--p:${Math.min(100, (c.gpa / 5) * 100).toFixed(1)}"><div><small>${L("জিপিএ", "GPA")}</small><b>${bnNum(c.gpa.toFixed(2))}</b><i>${c.grade}</i></div></div>
      <div class="rv-who">
        <span class="rv-status">${icon(c.passed ? "check" : "x", "sm")}${c.passed ? L("উত্তীর্ণ", "Passed") : L("অনুত্তীর্ণ", "Not passed")}</span>
        <h2>${esc(r.studentName)}</h2>${r.fatherName ? `<p class="rv-father">${L("পিতা", "Father")}: ${esc(r.fatherName)}</p>` : ""}
        <div class="rv-chips">${chips.map(([k, v]) => `<span><small>${k}</small>${esc(v)}</span>`).join("")}</div>
      </div>
    </section>
    <div class="rv-stats">${stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
    ${r.remarks ? `<p class="rv-remark"><b>${L("মন্তব্য", "Remarks")}:</b> ${esc(r.remarks)}</p>` : ""}
    <div class="no-print rv-actions"><button type="button" class="btn btn-primary" data-print-sheet>${icon("printer")}${L("মার্কশিট প্রিন্ট / PDF", "Print / PDF marksheet")}</button><button type="button" class="btn btn-ghost" data-copy-link>${icon("link")}${L("লিংক কপি করুন", "Copy link")}</button><button type="button" class="btn btn-ghost" data-new-search>${icon("search")}${L("অন্য ফলাফল দেখুন", "Check another result")}</button></div>
    <section class="rv-list"><h3>${L("বিষয়ভিত্তিক ফলাফল", "Subject-wise result")}</h3><ul>${subj}</ul></section>
    <div class="ms-wrap"><h3>${L("মার্কশিট", "Marksheet")}</h3>${screenSheet(r, S)}</div>
  </div>`;
}

function printApplication(a) {
  const w = window.open("", "_blank");
  if (!w) { toast("পপ-আপ চালু করুন", "err"); return; }
  const row = (k, v) => v ? `<tr><th>${tr(k)}</th><td>${esc(tr(v))}</td></tr>` : "";
  w.document.write(`<!doctype html><html lang="${isEn() ? "en" : "bn"}"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600&family=Noto+Serif+Bengali:wght@400;600&display=swap"><title>${L("ভর্তি আবেদন", "Admission application")} ${esc(a.id)}</title>
  <style>body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;max-width:760px;margin:24px auto;color:#111;padding:0 16px}h1,h2{text-align:center;margin:4px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #999;padding:7px 10px;text-align:left;vertical-align:top}th{width:34%;background:#f3f3f3}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.ph{width:110px;height:130px;border:1px solid #999;object-fit:cover;display:grid;place-items:center;font-size:12px}.sign{display:flex;justify-content:space-between;margin-top:70px}.sign span{border-top:1px solid #333;padding-top:4px}</style></head><body>
  <h1>${esc(S.nameBn)}</h1><h2 style="font-weight:400">${esc(S.nameEn)}</h2><p style="text-align:center">${esc(S.address || "")}</p><hr>
  <div class="top"><div><h2 style="text-align:left">${L(`ভর্তি আবেদন — শিক্ষাবর্ষ ${esc(a.session)}`, `Admission Application — Academic year ${esc(a.session)}`)}</h2><p>${L("ট্র্যাকিং আইডি", "Tracking ID")}: <b>${esc(a.id)}</b><br>${L("তারিখ", "Date")}: ${fmtDate(a.createdAt)}</p></div>${a.photo ? `<img class="ph" src="${a.photo}">` : `<div class="ph">${L("ছবি", "Photo")}</div>`}</div>
  <table>${a.studentNameBn && a.studentNameBn !== a.studentName ? row("শিক্ষার্থীর নাম (বাংলা)", a.studentNameBn) : ""}${row("শিক্ষার্থীর নাম (ইংরেজিতে)", a.studentName)}${row("জন্ম তারিখ", a.dob)}${row("জন্ম নিবন্ধন নম্বর", a.birthReg)}${row("লিঙ্গ", a.gender)}${row("রক্তের গ্রুপ", a.blood)}${row("ভর্তিচ্ছু শ্রেণি", a.className)}${row("বিভাগ", a.group)}${row("পিতার নাম", a.fatherName)}${row("পিতার জাতীয় পরিচয়পত্র নম্বর", a.fatherNid)}${row("মাতার নাম", a.motherName)}${row("মাতার জাতীয় পরিচয়পত্র নম্বর", a.motherNid)}${row("অভিভাবকের মোবাইল", a.guardianPhone)}${row("বর্তমান ঠিকানা", a.address)}${row("স্থায়ী ঠিকানা", a.permanentAddress)}${row(L("পূর্ববর্তী প্রতিষ্ঠান", "Previous institution"), a.prevInstitution)}${row(L("সর্বশেষ ফলাফল", "Last result"), a.prevResult)}${row("অন্যান্য তথ্য", a.notes)}${row("উপবৃত্তি", a.stipend === "1" ? "পাচ্ছে" : "")}${row("ব্যাংক / মোবাইল ব্যাংকিং", a.stipendBank === "অন্যান্য" ? a.stipendBankOther : a.stipendBank)}${row("হিসাব নম্বর", a.stipendAccountNo)}${row("হিসাবধারীর নাম", a.stipendAccountName)}${row("হিসাবধারীর সম্পর্ক", a.stipendAccountNo ? (a.stipendOwn === "1" ? "শিক্ষার্থী নিজে" : a.stipendRelation) : "")}${row("জমা দেওয়া কাগজ", [a.birthCertFile && "জন্ম নিবন্ধন সনদ", a.fatherNidFile && "পিতার জাতীয় পরিচয়পত্র", a.motherNidFile && "মাতার জাতীয় পরিচয়পত্র"].filter(Boolean).map(tr).join(", "))}</table>
  <div class="sign"><span>${L("অভিভাবকের স্বাক্ষর", "Guardian's signature")}</span><span>${L("গ্রহণকারীর স্বাক্ষর", "Received by")}</span><span>${L("অধ্যক্ষের স্বাক্ষর", "Principal's signature")}</span></div>
  <script>window.onload=()=>document.fonts.ready.then(()=>window.print())<\/script></body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------- Interactive helpers
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const toLatin = s => String(s).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));

/** Animate numbers like "650+", "৯৮%" from 0 when they scroll into view. */
function countUp(els) {
  const run = el => {
    const m = toLatin(el.dataset.count).match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/);
    if (!m || reduceMotion) return;
    const [, pre, num, suf] = m, target = Number(num), dec = (num.split(".")[1] || "").length, t0 = performance.now(), dur = 1400;
    const step = t => {
      const k = Math.min(1, (t - t0) / dur), v = target * (1 - Math.pow(1 - k, 3));
      el.textContent = bnNum(pre + v.toFixed(dec) + suf);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } }), { threshold: .6 });
  els.forEach(el => io.observe(el));
}

/** Days / hours / minutes / seconds until the admission deadline. */
function startCountdown(deadline, boxes) {
  const units = [["দিন", 86400], ["ঘণ্টা", 3600], ["মিনিট", 60], ["সেকেন্ড", 1]];
  const tick = () => {
    let s = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
    const html = units.map(([l, n]) => { const v = Math.floor(s / n); s -= v * n; return `<div><b>${bnNum(String(v).padStart(2, "0"))}</b><span>${l}</span></div>`; }).join("");
    boxes.forEach(b => b && (b.innerHTML = html));
  };
  tick(); setInterval(tick, 1000);
}

/** Hero carousel: rotating text slides + optional background photos. */
function heroSlider(images) {
  const hero = $("#hero"), slides = $$(".hero-slide", hero), bg = $("#heroBg"), dots = $("#heroDots");
  if (!hero || !slides.length) return;
  bg.innerHTML = images.map((u, i) => `<div class="bg-img${i === 0 ? " on" : ""}" style="background-image:url('${esc(u).replace(/'/g, "%27")}')"></div>`).join("");
  hero.classList.toggle("has-photo", images.length > 0);
  dots.innerHTML = slides.map((_, i) => `<button type="button" role="tab" aria-label="${L("স্লাইড", "Slide")} ${bnNum(i + 1)}"></button>`).join("");
  let i = 0, timer = null;
  const go = n => {
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => { s.classList.toggle("active", k === i); s.setAttribute("aria-hidden", k !== i); s.inert = k !== i; });
    $$("button", dots).forEach((d, k) => { d.classList.toggle("active", k === i); d.setAttribute("aria-selected", k === i); });
    if (images.length) $$(".bg-img", bg).forEach((b, k) => b.classList.toggle("on", k === i % images.length));
  };
  const play = () => { stop(); if (!reduceMotion) timer = setInterval(() => go(i + 1), 7000); };
  const stop = () => clearInterval(timer);
  $("#heroPrev").onclick = () => { go(i - 1); play(); };
  $("#heroNext").onclick = () => { go(i + 1); play(); };
  dots.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { go([...dots.children].indexOf(b)); play(); } });
  hero.addEventListener("mouseenter", stop); hero.addEventListener("mouseleave", play);
  hero.addEventListener("focusin", stop); hero.addEventListener("focusout", play);
  hero.addEventListener("keydown", e => { if (e.target.closest("input,select,textarea")) return; if (e.key === "ArrowLeft") go(i - 1); if (e.key === "ArrowRight") go(i + 1); });
  let x0 = null;
  $("#heroSlides").addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  $("#heroSlides").addEventListener("touchend", e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) { go(i + (dx < 0 ? 1 : -1)); play(); } x0 = null; });
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : play());
  go(0); play();
}

/** Fade sections in as they scroll into view. */
function setupReveal() {
  const els = $$(".reveal");
  if (reduceMotion || !("IntersectionObserver" in window)) { els.forEach(e => e.classList.add("in")); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12, rootMargin: "0px 0px -40px 0px" });
  els.forEach(e => io.observe(e));
}

function backToTop() {
  const b = document.createElement("button");
  b.type = "button"; b.className = "to-top"; b.setAttribute("aria-label", "উপরে যান"); b.innerHTML = icon("arrowRight");
  b.onclick = () => scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  document.body.append(b);
  const header = $(".site-header");
  const onScroll = () => { b.classList.toggle("show", scrollY > 600); header?.classList.toggle("scrolled", scrollY > 10); };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
}

/** Load the next page in the background as soon as the visitor points at
    (or touches) a link, so the click itself opens it almost at once. */
function prefetchOnIntent() {
  const done = new Set([location.pathname]);
  const go = e => {
    const a = e.target.closest?.("a[href]"); if (!a || a.target === "_blank") return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== location.origin || !/\.html$|\/$/.test(u.pathname) || done.has(u.pathname)) return;
    done.add(u.pathname);
    const l = document.createElement("link"); l.rel = "prefetch"; l.href = u.pathname; document.head.appendChild(l);
  };
  document.addEventListener("pointerover", go, { passive: true });
  document.addEventListener("touchstart", go, { passive: true });
  document.addEventListener("focusin", go);
}

/** This repository used to host another app with a service worker at the same
    address; remove any such leftover worker so it can't serve stale pages. */
function cleanupOldServiceWorkers() {
  const base = new URL(".", location.href).href;
  navigator.serviceWorker?.getRegistrations?.().then(rs => rs.forEach(r => { if (r.scope.startsWith(base)) r.unregister(); })).catch(() => { });
}

// ---------------------------------------------------------------- Boot
/** Settings as shown in English: the admin's English text if given, otherwise the
 *  English default when the Bangla text is still the default, otherwise the Bangla text. */
/** Re-apply the logo, tab icon and names to the header & footer from the current S. */
function applyBranding() {
  const markup = logoHtml(S);
  $$('#site-header .brand .logo, #site-footer .brand .logo').forEach(el => { el.outerHTML = markup; });
  const u = safeUrl(S.logo); if (u) { const fav = document.querySelector('link[rel="icon"]'); if (fav) fav.href = u; }
  $$('[data-s="nameBn"]').forEach(e => { if (e.textContent !== S.nameBn) e.textContent = S.nameBn; });
  $$('[data-s="nameEn"]').forEach(e => { if (e.textContent !== S.nameEn) e.textContent = S.nameEn; });
}
/** Public pages cache settings for speed; a returning device can show an old logo/name.
 *  Fetch the live copy once and update the branding if it changed. */
async function revalidateBranding() {
  try {
    const fresh = await store.get("settings", "main");
    if (!fresh) return;
    const merged = { ...DEFAULT_SETTINGS, ...fresh }; delete merged.id;
    if ((merged.logo || "") === (S.logo || "") && merged.nameBn === S.nameBn && merged.nameEn === S.nameEn) return;
    S = isEn() ? englishSettings(merged) : merged;
    applyBranding();
  } catch { }
}
function englishSettings(s) {
  const out = { ...s };
  for (const k of ["slogan", "principalTitle", "principalMessage", "about", "mission", "vision", "admissionInfo", "history", "address", "principalName", "noticeTicker"]) {
    const en = String(s[k + "En"] || "").trim();
    if (en) out[k] = en;
    else if (DEFAULT_SETTINGS_EN[k] && s[k] === DEFAULT_SETTINGS[k]) out[k] = DEFAULT_SETTINGS_EN[k];
  }
  out.nameBn = s.nameEn || s.nameBn;  // the main name in the header, footer and result sheet
  return out;
}

document.documentElement.classList.add("js");
initLang();
(async function boot() {
  try { S = await store.getSettings(); } catch { S = (await import("./config.js")).DEFAULT_SETTINGS; }
  if (isEn()) S = englishSettings(S);
  translatePage();  // translates the static page now and anything rendered later
  renderLayout();
  hydrateIcons();
  $$("[data-s-text]").forEach(el => { const v = S[el.dataset.sText]; if (v) el.textContent = v; });
  ticker();
  setupReveal();
  backToTop();
  watchVersion();
  revalidateBranding();
  cleanupOldServiceWorkers(); prefetchOnIntent();
  try { await pages[page]?.(); } catch (e) { console.error(e); }
  applyLang(); // re-apply language after dynamic content
})();
