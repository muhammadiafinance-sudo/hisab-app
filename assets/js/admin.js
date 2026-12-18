// Admin portal
import { ADM_REQ_FIELDS, admRequired } from "./common.js";
import { $, $$, esc, safeUrl, bnNum, fmtDate, CLASSES, GROUPS, EXAMS, NOTICE_CATS, DEFAULT_SUBJECTS, subjectsFor, normSubject, defaultPass, computeResult, toast, modal, avatar, downloadFile, toCSV, parseCSV, LOGO_SVG, logoHtml, icon, hydrateIcons, emptyState, watchVersion, BANKS, RELATIONS, onStipend, joinAddress } from "./common.js";
import * as store from "./store.js";
import { screenSheet, printSheets } from "./marksheet.js";
import { certificatesView } from "./certificates.js";
import { importantDocsView } from "./docs.js";
import { feesView, studentFeesBox } from "./fees.js";
import { openStaffForm, printStaffForms, exportStaffCSV, staffProgress, STAFF_DOCS, STAFF_EXTRA } from "./staff.js";

let STAFF = {}; // teacherId → private staff record (admin only)
const loadStaff = async () => { STAFF = Object.fromEntries((await store.list("staffRecords")).map(r => [r.teacherId || r.id, r])); };
import { DEFAULT_SETTINGS } from "./config.js";
import { initLang, setLang, isEn, addDict, translatePage, tr, trHTML } from "./i18n.js";
import { ADMIN_DICT } from "./admin-dict.js";

// ===================================================================== Language
// The admin portal has its own Bangla / English choice, separate from the website's.
initLang("siam_admin_lang");
if (isEn()) {
  addDict(ADMIN_DICT);
  translatePage();
  // Browser dialogs and print pages are not part of the page, so translate them too.
  for (const f of ["alert", "confirm", "prompt"]) { const o = window[f].bind(window); window[f] = (m, ...a) => o(tr(m), ...a); }
  const open = window.open.bind(window);
  window.open = (...a) => {
    const w = open(...a);
    if (w) try { const d = w.document, write = d.write.bind(d); d.write = (...h) => write(...h.map(x => trHTML(String(x)))); } catch { }
    return w;
  };
}
$$("[data-admin-lang]").forEach(b => {
  b.textContent = isEn() ? "বাংলা" : "English";
  b.title = isEn() ? "বাংলায় দেখুন" : "View in English";
  b.addEventListener("click", () => setLang(isEn() ? "bn" : "en"));
});

let S = null, USER = null;
const view = () => $("#view");
const CLASS_NAMES = CLASSES.map(c => c.name);
const YEARS = (() => { const y = new Date().getFullYear() + 1; return Array.from({ length: 10 }, (_, i) => String(y - i)); })();
const confirmDel = (what = "এই রেকর্ড") => confirm(`${what} স্থায়ীভাবে মুছে ফেলতে চান?`);
const yesNo = v => v ? `<span class="badge ok">প্রকাশিত</span>` : `<span class="badge warn">খসড়া</span>`;
const STATUS = { Pending: ["অপেক্ষমাণ", "warn"], Approved: ["অনুমোদিত", "ok"], Admitted: ["ভর্তি সম্পন্ন", "ok"], Rejected: ["বাতিল", "no"] };
// Documents sent with an online application (admin-only files).
const ADM_DOCS = [["birthCertFile", "জন্ম নিবন্ধন সনদ"], ["fatherNidFile", "পিতার NID"], ["motherNidFile", "মাতার NID"]];
/** Bank / mobile banking name of a stipend account ("অন্যান্য" → the name typed in). */
const bankName = x => x?.stipendBank === "অন্যান্য" ? (x.stipendBankOther || "অন্যান্য") : (x?.stipendBank || "");
/** Who holds the account: the student, or the relation chosen on the form. */
const holderRelation = x => x?.stipendOwn === "1" || x?.stipendRelation === "শিক্ষার্থী নিজে" ? "শিক্ষার্থী নিজে" : (x?.stipendRelation || "");
const BANK_OPTIONS = ["", ...Object.values(BANKS).flat()];
const statusBadge = s => { const x = STATUS[s] || [s, "warn"]; return `<span class="badge ${x[1]}">${x[0]}</span>`; };

// ===================================================================== Auth
(async function boot() {
  hydrateIcons();
  await store.ready;
  const lf = $("#loginForm"), userInput = lf.elements.user;
  const note = $("#modeNote");
  if (store.MODE === "none") {
    note.innerHTML = `<b>সার্ভারের সাথে সংযোগ নেই।</b> ইন্টারনেট সংযোগ দেখে পেজটি আবার লোড করুন।`;
    note.classList.add("err");
  } else note.remove();
  userInput.required = true;
  if (store.MODE === "firebase") $("#resetBtn").hidden = false;
  const loginError = err => {
    const c = String(err && (err.code || err.status) || "");
    if (/too-many-requests|429/.test(c)) return "অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।";
    if (/network|failed-to-fetch/.test(c) || /Failed to fetch|NetworkError/i.test(err && err.message || "")) return "ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।";
    if (/user-disabled/.test(c)) return "এই অ্যাকাউন্টটি বন্ধ করা আছে।";
    return "ইউজার আইডি বা পাসওয়ার্ড ভুল";
  };
  lf.addEventListener("submit", async e => {
    e.preventDefault(); const b = lf.querySelector("[type=submit]");
    b.disabled = true; $("#loginMsg").textContent = ""; $("#loginMsg").classList.remove("ok");
    const codeBox = $("#loginCode");
    try { await store.login(userInput.value.trim(), lf.password.value, codeBox && !codeBox.hidden ? lf.code.value.trim() : ""); if (store.MODE !== "firebase") location.reload(); }
    catch (err) {
      if (err.totpRequired && codeBox) {
        // Password was right; this account also needs the 6-digit code from the authenticator app.
        codeBox.hidden = false; lf.code.required = true; lf.code.focus();
        $("#loginMsg").textContent = "মোবাইলের Authenticator অ্যাপে দেখানো ৬ সংখ্যার কোডটি দিন";
      } else if (codeBox && !codeBox.hidden && /কোড/.test(err.message || "")) { $("#loginMsg").textContent = err.message; lf.code.value = ""; lf.code.focus(); }
      else { $("#loginMsg").textContent = loginError(err); lf.password.value = ""; lf.password.focus(); }
    }
    b.disabled = false;
  });
  $("#resetBtn").addEventListener("click", async () => {
    const email = userInput.value.trim(); if (!email) { $("#loginMsg").textContent = "প্রথমে ইউজার আইডি (ইমেইল) লিখুন"; return; }
    try { await store.sendReset(email); $("#loginMsg").textContent = "পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে।"; $("#loginMsg").classList.add("ok"); } catch (err) { $("#loginMsg").textContent = err.message; }
  });
  $("#setupForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.currentTarget, b = f.querySelector("[type=submit]");
    if (f.password.value !== f.password2.value) { $("#setupMsg").textContent = "দুটি পাসওয়ার্ড মেলেনি"; return; }
    b.disabled = true; $("#setupMsg").textContent = "";
    try { await store.setupAdmin(f.username.value.trim(), f.password.value, f.name.value.trim()); location.reload(); }
    catch (err) { $("#setupMsg").textContent = err.message; b.disabled = false; }
  });
  $("#logoutBtn").addEventListener("click", () => store.logout());
  setupShell();
  watchVersion();

  try {
    await store.onAuth(onUser);
  } catch (err) {
    console.error(err);
    $("#loginView").hidden = false;
    $("#loginMsg").textContent = "সার্ভারের সাথে সংযোগ করা যায়নি: " + err.message;
  }
})();

async function onUser(user, info = {}) {
    if (!user && info.needsSetup) { $("#setupView").hidden = false; $("#loginView").hidden = true; $("#appView").hidden = true; return; }
    if (!user) { $("#loginView").hidden = false; $("#appView").hidden = true; return; }
    if (!user.isAdmin) {
      $("#loginView").hidden = false; $("#appView").hidden = true;
      const why = {
        "rules": "Firestore-এর নিরাপত্তা নিয়ম (Rules) এখনো Publish করা হয়নি, তাই অ্যাডমিন যাচাই করা যাচ্ছে না। Firestore Database → Rules-এ নিয়ম পেস্ট করে Publish করুন।",
        "no-doc": "Firestore-এ এই অ্যাকাউন্টের অ্যাডমিন ডকুমেন্ট পাওয়া যায়নি। Firestore Database → Data → collection <code>users</code>-এ নিচের UID-কে Document ID করে field <code>role</code> = <code>admin</code> (string) যোগ করুন।",
        "role": `ডকুমেন্ট পাওয়া গেছে, কিন্তু <code>role</code>-এর মান "${esc(info.role ?? "")}" — এটি ঠিক <code>admin</code> (ছোট হাতের, string) হতে হবে।`,
        "error": "অ্যাডমিন যাচাই করা যায়নি: " + esc(info.error || "")
      }[info.reason] || "Firestore-এ <code>users/{UID}</code> ডকুমেন্টে <code>role: admin</code> যোগ করুন।";
      $("#loginMsg").innerHTML = `<b>এই অ্যাকাউন্টটি অ্যাডমিন হিসেবে অনুমোদিত নয়।</b><br><small>${why}</small>
        <span class="uid-row"><small>UID:</small><input readonly value="${esc(user.uid)}" aria-label="UID"><button type="button" class="btn btn-sm btn-ghost" id="copyUid">কপি</button></span>
        <small>তারপর আবার লগইন করুন।</small>`;
      $("#copyUid").onclick = async () => { const i = $(".uid-row input"); i.select(); try { await navigator.clipboard.writeText(i.value); } catch { document.execCommand("copy"); } $("#copyUid").textContent = "কপি হয়েছে"; };
      await store.logout(); return;
    }
    USER = user; S = await store.getSettings(true);
    $("#loginView").hidden = true; $("#setupView").hidden = true; $("#appView").hidden = false;
    $("#userEmail").textContent = user.name || user.email;
    $("#userPopName").textContent = (user.email || user.name || "") + (store.MODE === "api" ? (user.isSuper ? " · প্রধান অ্যাডমিন" : " · স্টাফ") : "");
    $("#sbName").textContent = (isEn() ? S.nameEn : S.nameBn) || S.nameBn || $("#sbName").textContent;
    { const lg = safeUrl(S.logo); if (lg) { const el = document.querySelector(".sb-logo"); if (el) { el.innerHTML = `<img src="${esc(lg)}" alt="">`; el.style.background = "transparent"; el.style.borderColor = "transparent"; } const fav = document.querySelector('link[rel="icon"]'); if (fav) fav.href = lg; } }
    buildNav(); route();
}

// ===================================================================== Navigation
const SECTIONS = [
  ["dashboard", "grid", "ড্যাশবোর্ড"],
  ["notices", "bell", "নোটিশ"],
  ["results", "chart", "ফলাফল"],
  ["subjects", "book", "বিষয় ও নম্বর"],
  ["admissions", "inbox", "ভর্তি আবেদন"],
  ["students", "cap", "শিক্ষার্থী"],
  ["fees", "receipt", "ফি ও পেমেন্ট"],
  ["stipend", "wallet", "উপবৃত্তি"],
  ["certificates", "award", "সনদ বিতরণ"],
  ["documents", "folder", "গুরুত্বপূর্ণ কাগজপত্র"],
  ["teachers", "users", "শিক্ষক ও কমিটি"],
  ["events", "calendar", "অনুষ্ঠান / ক্যালেন্ডার"],
  ["routines", "clock", "রুটিন"],
  ["gallery", "image", "গ্যালারি"],
  ["downloads", "download", "ডাউনলোড"],
  ["messages", "mail", "বার্তা"],
  ["settings", "settings", "সেটিংস"],
  ["backup", "database", "ব্যাকআপ"],
  ["activity", "clock", "অ্যাক্টিভিটি লগ"]
];
// Sections only the main admin sees (own server: role 'admin'; staff have role 'staff').
const SUPER_ONLY = ["activity"];
const navSections = () => SECTIONS.filter(([k]) => !SUPER_ONLY.includes(k) || (USER?.isSuper && store.MODE === "api"));
// ---- Shell: collapsible sidebar (desktop), slide-in menu (phone), profile menu
const isPhone = () => matchMedia("(max-width: 900px)").matches;
function setMenu(open) {
  $("#sidebar").classList.toggle("open", open); $("#sideShade").hidden = !open;
  $("#sideToggle").setAttribute("aria-expanded", open);
}
function setupShell() {
  const app = $("#appView");
  try { app.classList.toggle("collapsed", localStorage.getItem("siam_side") === "min"); } catch { }
  $("#sideToggle").addEventListener("click", () => {
    if (isPhone()) return setMenu(!$("#sidebar").classList.contains("open"));
    const min = app.classList.toggle("collapsed");
    try { localStorage.setItem("siam_side", min ? "min" : ""); } catch { }
  });
  $("#sideShade").addEventListener("click", () => setMenu(false));
  const btn = $("#userBtn"), pop = $("#userPop");
  const showPop = on => { pop.hidden = !on; btn.setAttribute("aria-expanded", on); };
  btn.addEventListener("click", e => { e.stopPropagation(); showPop(pop.hidden); });
  document.addEventListener("click", e => { if (!pop.hidden && !e.target.closest(".user-menu")) showPop(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { showPop(false); if (isPhone()) setMenu(false); } });
  pop.addEventListener("click", e => { if (e.target.closest("a")) showPop(false); });
  document.addEventListener("click", e => { const a = e.target.closest("a[data-goto]"); if (a) GOTO = a.dataset.goto; });
}
let GOTO = "";  // element to scroll to after the next page loads (profile menu → password)


function buildNav() {
  $("#sideNav").innerHTML = navSections().map(([k, i, t]) => `<a href="#${k}" data-k="${k}" title="${t}">${icon(i)}<span>${t}</span><em data-badge="${k}"></em></a>`).join("");
  window.addEventListener("hashchange", route);
  refreshBadges();
}
async function refreshBadges() {
  try {
    const [a, m] = await Promise.all([store.list("admissions", { where: { status: "Pending" } }), store.list("messages", { where: { status: "New" } })]);
    const set = (k, n) => { const e = $(`[data-badge="${k}"]`); if (e) e.textContent = n ? bnNum(n) : ""; };
    set("admissions", a.length); set("messages", m.length);
  } catch (e) { console.warn(e); }
}
async function route() {
  const k = (location.hash.slice(1) || "dashboard").split("?")[0];
  const sec = navSections().find(s => s[0] === k) || SECTIONS[0];
  $$("#sideNav a").forEach(a => a.classList.toggle("active", a.dataset.k === sec[0]));
  $("#viewTitle").innerHTML = `<span class="vt-ic">${icon(sec[1])}</span><span>${sec[2]}</span>`;
  if (isPhone()) setMenu(false);
  view().innerHTML = `<div class="loading">লোড হচ্ছে…</div>`;
  try {
    await (VIEWS[sec[0]] || VIEWS.dashboard)();
    if (GOTO) { const el = document.getElementById(GOTO); GOTO = ""; if (el?.tagName === "BUTTON") el.click(); else if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.querySelector("input")?.focus({ preventScroll: true }); } }
  }
  catch (e) { console.error(e); view().innerHTML = `<div class="empty">লোড করা যায়নি: ${esc(e.message)}<br><small>Firebase rules ও ইন্টারনেট সংযোগ যাচাই করুন।</small></div>`; }
}

// ===================================================================== Generic form helpers
function fieldHtml(f, rec) {
  const has = rec && rec[f.name] !== undefined;
  const val = has ? rec[f.name] : (typeof f.default === "function" ? f.default() : f.default ?? "");
  const req = f.required ? "required" : "";
  const lab = esc(f.label) + (f.required ? " *" : "");
  const cls = f.full ? "full" : "";
  const help = f.help ? `<small class="help">${f.help}</small>` : "";
  switch (f.type) {
    case "heading": return `<h3 class="full form-sec">${f.icon ? icon(f.icon) : ""}${esc(f.label)}</h3>`;
    case "addr": return addrHtml(f.name, rec || {});
    case "privdoc": return `<div class="privdoc ${cls}" data-privdoc="${f.name}" data-kind="${f.kind}"><input type="hidden" name="${f.name}" value="${esc(val)}">
        <span class="flabel">${icon("file")}${esc(f.label)}</span><span class="pd-state">${val ? `<button type="button" class="linkish" data-pd-open>${icon("eye", "sm")}দেখুন</button>` : `<span class="muted small">যুক্ত নেই</span>`}</span>
        <label class="btn btn-sm btn-ghost file-btn">${icon("upload")}<span>${val ? "বদলান" : "যুক্ত করুন"}</span><input type="file" data-pd-file accept="image/jpeg,image/png,image/webp,application/pdf"></label></div>`;
    case "textarea": return `<label class="${cls}">${lab}<textarea name="${f.name}" rows="${f.rows || 4}" ${req}>${esc(val)}</textarea>${help}</label>`;
    case "select": {
      let opts = typeof f.options === "function" ? f.options() : f.options;
      if (val !== "" && val != null && !opts.some(o => String(Array.isArray(o) ? o[0] : o) === String(val))) opts = [...opts, [val, val]];  // keep a saved value that is not in the list
      return `<label class="${cls}">${lab}<select name="${f.name}" ${req}>${opts.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(val) ? "selected" : ""}>${esc(ol)}</option>`; }).join("")}</select>${help}</label>`;
    }
    case "checkbox": return `<label class="check ${cls}"><input type="checkbox" name="${f.name}" ${val === true || val === "true" ? "checked" : ""}> ${esc(f.label)}</label>`;
    case "file": {
      const u = safeUrl(val), isImg = f.accept === "image/*";
      return `<div class="file-field ${cls}"><span class="flabel">${lab}</span><input type="hidden" name="${f.name}" value="${esc(val)}">
        <div class="file-row"><input type="text" inputmode="url" autocapitalize="none" spellcheck="false" data-urlfor="${f.name}" placeholder="লিংক (https://…) দিন অথবা ফাইল বাছাই করুন" value="${u && !u.startsWith("data:") ? esc(u) : ""}"><label class="btn btn-sm btn-ghost upl">${icon("upload")}আপলোড<input type="file" data-upload="${f.name}" accept="${f.accept || "*/*"}" hidden></label></div>
        <div class="file-prev" data-prev="${f.name}">${u ? (isImg ? `<img src="${esc(u)}" alt="">` : `<span>${icon("check", "sm")}ফাইল সংযুক্ত</span>`) + ` <button type="button" class="linkish" data-clear="${f.name}">সরান</button>` : ""}</div>${help}<small class="help">${isImg ? "ছবি নিজে থেকেই ১০০ KB-এর নিচে ছোট করা হবে" : "ছবি ১০০ KB-এর নিচে ছোট করা হবে · PDF / অন্য ফাইল সর্বোচ্চ ৫০০ KB"}</small></div>`;
    }
    default: return `<label class="${cls}">${lab}<input type="${f.type || "text"}" name="${f.name}" value="${esc(val)}" ${req} ${f.attrs || ""}>${help}</label>`;
  }
}
function bindFileFields(form, folder) {
  form.addEventListener("input", e => {
    const n = e.target.dataset.urlfor; if (!n) return;
    form.elements[n].value = e.target.value.trim();
    $(`[data-prev="${n}"]`, form).innerHTML = "";
  });
  form.addEventListener("click", e => {
    const n = e.target.dataset.clear; if (!n) return;
    form.elements[n].value = ""; $(`[data-urlfor="${n}"]`, form).value = ""; $(`[data-prev="${n}"]`, form).innerHTML = "";
  });
  form.addEventListener("change", async e => {
    const n = e.target.dataset.upload; if (!n) return;
    const file = e.target.files[0]; if (!file) return;
    const prev = $(`[data-prev="${n}"]`, form), save = form.querySelector("[type=submit]");
    prev.innerHTML = `<span class="muted">আপলোড হচ্ছে…</span>`; if (save) save.disabled = true;
    try {
      const url = await store.upload(file, folder, { keepType: n === "logo" });
      form.elements[n].value = url; $(`[data-urlfor="${n}"]`, form).value = url.startsWith("data:") ? "" : url;
      prev.innerHTML = (file.type.startsWith("image/") ? `<img src="${esc(url)}" alt="">` : `<span>${icon("check", "sm")}${esc(file.name)}</span>`) + ` <button type="button" class="linkish" data-clear="${n}">সরান</button>`;
    } catch (err) { prev.innerHTML = ""; toast("আপলোড ব্যর্থ: " + err.message, "err"); }
    if (save) save.disabled = false;
  });
}
// ---- Detailed address (same as the online admission form): division → district → upazila
const ADDR_PARTS = ["Division", "District", "Upazila", "UpazilaOther", "PostOffice", "PostCode", "Village"];
function addrHtml(p, rec) {
  const v = k => esc(rec[p + k] || "");
  const same = p === "per" ? `<label class="check full"><input type="checkbox" name="sameAddress" ${rec.sameAddress === "1" ? "checked" : ""}> বর্তমান ঠিকানার মতোই</label>` : "";
  return `${same}<div class="full form-grid three addr" data-addr="${p}">
    <label>বিভাগ<select name="${p}Division" data-val="${v("Division")}"></select></label>
    <label>জেলা<select name="${p}District" data-val="${v("District")}"></select></label>
    <label>উপজেলা / থানা<select name="${p}Upazila" data-val="${v("Upazila")}"></select></label>
    <label data-other hidden>উপজেলা / থানার নাম<input name="${p}UpazilaOther" value="${v("UpazilaOther")}"></label>
    <label>ডাকঘর<input name="${p}PostOffice" value="${v("PostOffice")}"></label>
    <label>পোস্ট কোড<input name="${p}PostCode" value="${v("PostCode")}" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" title="৪ অঙ্কের পোস্ট কোড (ইংরেজি অঙ্কে)"></label>
    <label class="span2">গ্রাম / মহল্লা / বাড়ি<input name="${p}Village" value="${v("Village")}"></label>
    ${rec[p === "pre" ? "address" : "permanentAddress"] && !rec[p + "Division"] ? `<p class="full help muted small">আগে সংরক্ষিত ঠিকানা: ${esc(rec[p === "pre" ? "address" : "permanentAddress"])}</p>` : ""}
  </div>`;
}
async function bindAddr(form) {
  if (!form.querySelector("[data-addr]")) return;
  const { BD_GEO } = await import("./bd-geo.js");
  const opt = (v, t = v) => `<option value="${esc(v)}">${esc(t)}</option>`, pick = (l, v) => l.find(x => x[0] === v), OTHER = "অন্যান্য";
  const keep = (sel, v) => { if (v && ![...sel.options].some(o => o.value === v)) sel.insertAdjacentHTML("beforeend", opt(v)); sel.value = v || ""; };
  const parts = {};
  for (const p of ["pre", "per"]) {
    const box = $(`[data-addr="${p}"]`, form); if (!box) continue;
    const dv = form.elements[p + "Division"], ds = form.elements[p + "District"], up = form.elements[p + "Upazila"], other = $("[data-other]", box);
    const fillD = () => { const d = pick(BD_GEO, dv.value); ds.innerHTML = opt("", "— জেলা —") + (d ? d[2].map(x => opt(x[0])).join("") : ""); fillU(); };
    const fillU = () => { const d = pick(BD_GEO, dv.value), x = d && pick(d[2], ds.value); up.innerHTML = opt("", "— উপজেলা / থানা —") + (x ? x[2].map(u => opt(u[0])).join("") + opt(OTHER, "অন্যান্য (সিটি এলাকা / থানা)") : ""); tog(); };
    const tog = () => { other.hidden = up.value !== OTHER; };
    dv.innerHTML = opt("", "— বিভাগ —") + BD_GEO.map(d => opt(d[0])).join("");
    keep(dv, dv.dataset.val); fillD(); keep(ds, ds.dataset.val); fillU(); keep(up, up.dataset.val); tog();
    dv.onchange = fillD; ds.onchange = fillU; up.onchange = tog;
    parts[p] = { box, fillD, fillU, tog };
  }
  const same = form.elements.sameAddress; if (!same || !parts.per) return;
  const copy = () => {
    const P = parts.per;
    if (same.checked) {
      form.elements.perDivision.value = form.elements.preDivision.value; P.fillD();
      form.elements.perDistrict.value = form.elements.preDistrict.value; P.fillU();
      form.elements.perUpazila.value = form.elements.preUpazila.value; P.tog();
      for (const k of ["UpazilaOther", "PostOffice", "PostCode", "Village"]) form.elements["per" + k].value = form.elements["pre" + k].value;
    }
    $$("select,input", P.box).forEach(el => { el.disabled = same.checked; });
  };
  same.onchange = copy; parts.pre && parts.pre.box.addEventListener("change", () => same.checked && copy()); parts.pre?.box.addEventListener("input", () => same.checked && copy());
  copy();
}
/** Confidential documents inside a form (birth certificate, NID copies): admin-only uploads. */
function bindPrivDocs(form, key) {
  $$("[data-privdoc]", form).forEach(box => {
    const name = box.dataset.privdoc, hid = form.elements[name], save = form.querySelector("[type=submit]");
    const draw = () => { $(".pd-state", box).innerHTML = hid.value ? `<button type="button" class="linkish" data-pd-open>${icon("eye", "sm")}দেখুন</button>` : `<span class="muted small">যুক্ত নেই</span>`; $(".file-btn span", box).textContent = hid.value ? "বদলান" : "যুক্ত করুন"; };
    box.addEventListener("click", e => { if (e.target.closest("[data-pd-open]")) store.openPrivate(hid.value).catch(err => toast(err.message, "err")); });
    $("[data-pd-file]", box).addEventListener("change", async e => {
      const file = e.target.files[0]; e.target.value = ""; if (!file) return;
      $(".pd-state", box).innerHTML = `<span class="muted small">আপলোড হচ্ছে…</span>`; if (save) save.disabled = true;
      try { hid.value = await store.uploadStudentDoc(key, box.dataset.kind, file); toast("কাগজ যুক্ত হয়েছে"); }
      catch (err) { toast("আপলোড ব্যর্থ: " + err.message, "err"); }
      draw(); if (save) save.disabled = false;
    });
  });
}
function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === "addr") { for (const k of ADDR_PARTS) out[f.name + k] = String(form.elements[f.name + k]?.value || "").trim(); if (f.name === "per") out.sameAddress = form.elements.sameAddress.checked ? "1" : ""; continue; }
    const el = form.elements[f.name]; if (!el) continue;
    if (f.type === "checkbox") out[f.name] = el.checked;
    else if (f.type === "number") out[f.name] = el.value === "" ? "" : Number(el.value);
    else out[f.name] = String(el.value).trim();
  }
  return out;
}

// ===================================================================== Generic CRUD
const RES = {
  notices: {
    title: "নোটিশ", folder: "notices", emptyTitle: "কোনো নোটিশ নেই", emptySub: "নতুন নোটিশ প্রকাশ করুন",
    fields: [
      { name: "title", label: "শিরোনাম", required: true, full: true },
      { name: "category", label: "ক্যাটাগরি", type: "select", options: NOTICE_CATS },
      { name: "createdAt", label: "প্রকাশের তারিখ", type: "date", default: () => new Date().toISOString().slice(0, 10) },
      { name: "body", label: "বিস্তারিত", type: "textarea", full: true, rows: 6 },
      { name: "fileUrl", label: "সংযুক্তি (PDF / ছবি)", type: "file", full: true },
      { name: "pinned", label: "উপরে পিন করুন", type: "checkbox" },
      { name: "published", label: "ওয়েবসাইটে প্রকাশ করুন", type: "checkbox", default: true }
    ],
    cols: [["শিরোনাম", x => `${x.pinned ? `<span class="pin" title="পিন করা">${icon("pinned", "sm")}</span>` : ""}<b>${esc(x.title)}</b>`], ["ক্যাটাগরি", x => esc(x.category)], ["তারিখ", x => fmtDate(x.createdAt)], ["অবস্থা", x => yesNo(x.published)]],
    search: x => x.title + " " + x.body, dateField: "createdAt"
  },
  events: {
    title: "অনুষ্ঠান", folder: "events", emptyTitle: "কোনো অনুষ্ঠান নেই", emptySub: "নতুন অনুষ্ঠান বা কার্যক্রম যোগ করুন",
    fields: [
      { name: "title", label: "অনুষ্ঠান / কার্যক্রম", required: true, full: true },
      { name: "date", label: "তারিখ", type: "date", required: true },
      { name: "place", label: "স্থান" },
      { name: "published", label: "প্রকাশ করুন", type: "checkbox", default: true }
    ],
    cols: [["অনুষ্ঠান", x => `<b>${esc(x.title)}</b>`], ["তারিখ", x => fmtDate(x.date)], ["স্থান", x => esc(x.place)], ["অবস্থা", x => yesNo(x.published)]],
    sort: (a, b) => (b.date || "").localeCompare(a.date || ""), search: x => x.title
  },
  routines: {
    title: "রুটিন", folder: "routines", emptyTitle: "কোনো রুটিন নেই", emptySub: "ক্লাস বা পরীক্ষার রুটিন যোগ করুন",
    fields: [
      { name: "title", label: "শিরোনাম", required: true, full: true, attrs: 'placeholder="যেমন: ২০২৭ শিক্ষাবর্ষের ক্লাস রুটিন"' },
      { name: "type", label: "ধরন", type: "select", options: ["ক্লাস রুটিন", "পরীক্ষার সময়সূচি", "সিলেবাস", "অন্যান্য"] },
      { name: "className", label: "শ্রেণি", type: "select", options: [["", "সকল শ্রেণি"], ...CLASS_NAMES] },
      { name: "fileUrl", label: "ফাইল (PDF / ছবি)", type: "file", full: true },
      { name: "details", label: "লিখিত রুটিন (ঐচ্ছিক)", type: "textarea", full: true, rows: 6, help: "ফাইল না থাকলে এখানে রুটিন লিখে দিতে পারেন" },
      { name: "published", label: "প্রকাশ করুন", type: "checkbox", default: true }
    ],
    cols: [["শিরোনাম", x => `<b>${esc(x.title)}</b>`], ["ধরন", x => esc(x.type)], ["শ্রেণি", x => esc(x.className || "সকল")], ["অবস্থা", x => yesNo(x.published)]],
    search: x => x.title
  },
  gallery: {
    title: "ছবি", folder: "gallery", emptyTitle: "গ্যালারিতে কোনো ছবি নেই", emptySub: "নতুন ছবি যোগ করুন",
    fields: [
      { name: "imageUrl", label: "ছবি", type: "file", accept: "image/*", required: true, full: true },
      { name: "title", label: "ক্যাপশন" },
      { name: "album", label: "অ্যালবাম", attrs: 'list="albums" placeholder="যেমন: বার্ষিক ক্রীড়া ২০২৬"' },
      { name: "slider", label: "প্রথম পাতার বড় স্লাইডারে দেখান (চওড়া ছবি দিন, যেমন মাদ্রাসা ভবন)", type: "checkbox", full: true },
      { name: "published", label: "প্রকাশ করুন", type: "checkbox", default: true }
    ],
    cols: [["ছবি", x => safeUrl(x.imageUrl) ? `<img class="thumb" src="${esc(safeUrl(x.imageUrl))}" alt="">` : ""], ["ক্যাপশন", x => esc(x.title)], ["অ্যালবাম", x => esc(x.album)], ["স্লাইডার", x => x.slider ? `<span class="badge ok">হ্যাঁ</span>` : ""], ["অবস্থা", x => yesNo(x.published)]],
    search: x => (x.title || "") + " " + (x.album || "")
  },
  downloads: {
    title: "ফাইল", folder: "downloads", emptyTitle: "কোনো ফাইল নেই", emptySub: "ডাউনলোডের জন্য নতুন ফাইল যোগ করুন",
    fields: [
      { name: "title", label: "শিরোনাম", required: true, full: true },
      { name: "category", label: "ক্যাটাগরি", attrs: 'placeholder="যেমন: ফরম, সিলেবাস, প্রজ্ঞাপন"' },
      { name: "url", label: "ফাইল", type: "file", required: true, full: true },
      { name: "published", label: "প্রকাশ করুন", type: "checkbox", default: true }
    ],
    cols: [["শিরোনাম", x => `<b>${esc(x.title)}</b>`], ["ক্যাটাগরি", x => esc(x.category)], ["তারিখ", x => fmtDate(x.createdAt)], ["অবস্থা", x => yesNo(x.published)]],
    search: x => x.title + " " + (x.category || "")
  },
  teachers: {
    title: "ব্যক্তি", folder: "people", emptyTitle: "কোনো শিক্ষক/কর্মচারী নেই", emptySub: "নতুন শিক্ষক, কর্মচারী বা কমিটি সদস্য যোগ করুন",
    fields: [
      { name: "category", label: "ধরন", type: "select", options: [["teacher", "শিক্ষক-শিক্ষিকা"], ["staff", "কর্মচারী"], ["committee", "পরিচালনা কমিটি"]] },
      { name: "name", label: "নাম", required: true },
      { name: "designation", label: "পদবি", required: true, attrs: 'list="designations"' },
      { name: "subject", label: "বিষয় / দায়িত্ব" },
      { name: "qualification", label: "শিক্ষাগত যোগ্যতা" },
      { name: "phone", label: "মোবাইল", type: "tel" },
      { name: "email", label: "ইমেইল", type: "email" },
      { name: "joinDate", label: "যোগদানের তারিখ", type: "date" },
      { name: "order", label: "ক্রম (ছোট সংখ্যা আগে দেখাবে)", type: "number" },
      { name: "photoUrl", label: "ছবি", type: "file", accept: "image/*", full: true },
      { name: "bio", label: "সংক্ষিপ্ত পরিচিতি", type: "textarea", full: true, rows: 3 },
      { name: "published", label: "ওয়েবসাইটে দেখান", type: "checkbox", default: true }
    ],
    cols: [["", x => avatar(x.photoUrl, x.name)], ["নাম", x => `<b>${esc(x.name)}</b><br><small class="muted">${esc(x.subject || "")}</small>`], ["পদবি", x => esc(x.designation)], ["ধরন", x => ({ teacher: "শিক্ষক", staff: "কর্মচারী", committee: "কমিটি" }[x.category] || "শিক্ষক")], ["ক্রম", x => esc(x.order)], ["তথ্য ছক", x => { if ((x.category || "teacher") === "committee") return ""; const p = staffProgress(STAFF[x.id]); return `<button type="button" class="badge ${p.done === p.total ? "ok" : p.done ? "warn" : "no"} badge-btn" data-staff="${esc(x.id)}" title="তথ্য ছক খুলুন">${bnNum(p.done)}/${bnNum(p.total)}</button>`; }], ["অবস্থা", x => yesNo(x.published)]],
    rowActions: x => (x.category || "teacher") === "committee" ? "" : `<button class="icon-btn" data-staff="${esc(x.id)}" title="তথ্য ছক">${icon("idcard")}</button>`,
    filter: { name: "category", label: "ধরন", options: [["", "সব"], ["teacher", "শিক্ষক"], ["staff", "কর্মচারী"], ["committee", "কমিটি"]] },
    sort: (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999), search: x => x.name + " " + x.designation + " " + (x.subject || "")
  },
  students: {
    title: "শিক্ষার্থী", folder: "students", emptyTitle: "কোনো শিক্ষার্থী নেই", emptySub: "নতুন শিক্ষার্থী যোগ করুন অথবা CSV থেকে আমদানি করুন",
    fields: [
      { type: "heading", name: "_h1", label: "শিক্ষার্থীর তথ্য", icon: "user" },
      { name: "photoUrl", label: "শিক্ষার্থীর ছবি", type: "file", accept: "image/*", full: true },
      { name: "name", label: "নাম (বাংলা)", required: true },
      { name: "nameEn", label: "Name (English)" },
      { name: "dob", label: "জন্ম তারিখ", type: "date" },
      { name: "birthReg", label: "জন্ম নিবন্ধন নম্বর", attrs: 'inputmode="numeric" maxlength="17"' },
      { name: "gender", label: "লিঙ্গ", type: "select", options: ["", "ছাত্র", "ছাত্রী"] },
      { name: "blood", label: "রক্তের গ্রুপ", type: "select", options: ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
      { type: "heading", name: "_h2", label: "শ্রেণি ও ভর্তি", icon: "cap" },
      { name: "className", label: "শ্রেণি", type: "select", options: CLASS_NAMES, required: true },
      { name: "group", label: "বিভাগ", type: "select", options: [["", "প্রযোজ্য নয়"], ...GROUPS] },
      { name: "roll", label: "রোল", attrs: 'inputmode="numeric"' },
      { name: "session", label: "শিক্ষাবর্ষ", default: () => String(new Date().getFullYear()) },
      { name: "studentId", label: "স্টুডেন্ট আইডি", help: "খালি রাখলে স্বয়ংক্রিয়ভাবে তৈরি হবে (সাল + শ্রেণি + ক্রমিক নম্বর)" },
      { name: "status", label: "অবস্থা", type: "select", options: ["অধ্যয়নরত", "ছাড়পত্র নিয়েছে", "উত্তীর্ণ"] },
      { name: "prevInstitution", label: "পূর্ববর্তী শিক্ষা প্রতিষ্ঠান" },
      { name: "prevResult", label: "সর্বশেষ পরীক্ষার ফলাফল" },
      { type: "heading", name: "_h3", label: "পিতা-মাতা / অভিভাবক", icon: "users" },
      { name: "fatherName", label: "পিতার নাম" },
      { name: "fatherNid", label: "পিতার NID নম্বর", attrs: 'inputmode="numeric" maxlength="17"' },
      { name: "motherName", label: "মাতার নাম" },
      { name: "motherNid", label: "মাতার NID নম্বর", attrs: 'inputmode="numeric" maxlength="17"' },
      { name: "guardianPhone", label: "অভিভাবকের মোবাইল", type: "tel" },
      { name: "guardianJob", label: "অভিভাবকের পেশা" },
      { type: "heading", name: "_h4", label: "বর্তমান ঠিকানা", icon: "home" },
      { type: "addr", name: "pre" },
      { type: "heading", name: "_h5", label: "স্থায়ী ঠিকানা", icon: "home" },
      { type: "addr", name: "per" },
      { type: "heading", name: "_h6", label: "উপবৃত্তি", icon: "wallet" },
      { name: "stipend", label: "উপবৃত্তি পাচ্ছে", type: "checkbox", full: true },
      { name: "stipendBank", label: "ব্যাংক / মোবাইল ব্যাংকিং", type: "select", options: () => BANK_OPTIONS.map(b => [b, b || "—"]) },
      { name: "stipendBankOther", label: "ব্যাংকের নাম (অন্যান্য)" },
      { name: "stipendAccountNo", label: "হিসাব নম্বর", attrs: 'inputmode="numeric" maxlength="30"' },
      { name: "stipendAccountName", label: "হিসাবধারীর নাম" },
      { name: "stipendRelation", label: "হিসাবধারী (শিক্ষার্থীর সাথে সম্পর্ক)", type: "select", options: ["", "শিক্ষার্থী নিজে", ...RELATIONS] },
      { type: "heading", name: "_h7", label: "কাগজপত্র (গোপন — শুধু অ্যাডমিন দেখতে পারবেন)", icon: "lock" },
      { type: "privdoc", name: "birthCertFile", kind: "birth", label: "জন্ম নিবন্ধন সনদ", full: true },
      { type: "privdoc", name: "fatherNidFile", kind: "fnid", label: "পিতার জাতীয় পরিচয়পত্র", full: true },
      { type: "privdoc", name: "motherNidFile", kind: "mnid", label: "মাতার জাতীয় পরিচয়পত্র", full: true },
      { name: "notes", label: "অন্যান্য তথ্য / মন্তব্য", type: "textarea", rows: 2, full: true }
    ],
    cols: [["", x => avatar(x.photoUrl, x.name)], ["রোল", x => esc(bnNum(x.roll))], ["নাম", x => `<b>${esc(x.name)}</b><br><small class="muted">${esc(x.studentId || "")}</small>`], ["শ্রেণি", x => esc(x.className) + (x.group ? ` <small>(${esc(x.group)})</small>` : "")], ["অভিভাবক", x => esc(x.fatherName || "") + `<br><small>${esc(x.guardianPhone || "")}</small>`], ["অবস্থা", x => esc(x.status || "অধ্যয়নরত") + (onStipend(x) ? ` <span class="badge ok">উপবৃত্তি</span>` : "")]],
    filter: { name: "className", label: "শ্রেণি", options: [["", "সকল শ্রেণি"], ...CLASS_NAMES.map(c => [c, c])] },
    sort: (a, b) => CLASS_NAMES.indexOf(a.className) - CLASS_NAMES.indexOf(b.className) || (Number(a.roll) || 9999) - (Number(b.roll) || 9999) || String(a.studentId).localeCompare(String(b.studentId)),
    search: x => [x.name, x.nameEn, x.roll, x.studentId, x.fatherName, x.guardianPhone].join(" "),
    table: (list, cls) => studentTable(list, cls),
    beforeSave: async d => {
      // full address text, built from the detailed parts (like the admission form)
      if (d.sameAddress === "1") for (const k of ADDR_PARTS) d["per" + k] = d["pre" + k];
      const pre = joinAddress(d, "pre"), per = joinAddress(d, "per");
      if (pre) d.address = pre; else delete d.address;            // keep an older free-text address
      if (per) d.permanentAddress = per; else delete d.permanentAddress;
      if (d.stipendBank !== "অন্যান্য") d.stipendBankOther = "";
      return studentIdAllocator(await store.list("students"))(d);
    },
    bind: form => {
      const bank = form.elements.stipendBank, other = form.elements.stipendBankOther.closest("label");
      const t = () => { other.hidden = bank.value !== "অন্যান্য"; }; bank.addEventListener("change", t); t();
    },
    extra: true
  }
};
const DESIGNATIONS = ["অধ্যক্ষ", "উপাধ্যক্ষ", "প্রভাষক", "সহকারী অধ্যাপক", "সিনিয়র শিক্ষক", "সহকারী শিক্ষক", "সহকারী মৌলভী", "ইবতেদায়ী প্রধান", "কম্পিউটার শিক্ষক", "অফিস সহকারী", "হিসাবরক্ষক", "পরিচ্ছন্নতা কর্মী", "নৈশ প্রহরী", "সভাপতি", "সদস্য", "সদস্য সচিব"];

function crudView(key) {
  const R = RES[key];
  return async function () {
    let all = await store.list(key);
    if (key === "students") {  // every student gets an ID: give one to any record without it
      const missing = all.filter(x => !String(x.studentId || "").trim());
      if (missing.length) {
        const alloc = studentIdAllocator(all);
        for (const x of [...missing].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) { alloc(x); await store.update("students", x.id, { studentId: x.studentId }); }
        toast(`${bnNum(missing.length)} জন শিক্ষার্থীকে আইডি দেওয়া হয়েছে`);
      }
    }
    if (R.sort) all.sort(R.sort);
    if (key === "teachers") await loadStaff();
    view().innerHTML = `
      <div class="toolbar">
        <div class="search grow">${icon("search")}<input type="search" id="q" placeholder="খুঁজুন…"></div>
        ${R.filter ? `<select id="flt">${R.filter.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select>` : ""}
        <span class="spacer"></span>
        ${R.extra ? `<button class="btn btn-ghost" id="impBtn">${icon("upload")}CSV আমদানি</button><button class="btn btn-ghost" id="expBtn">${icon("download")}CSV রপ্তানি</button><button class="btn btn-ghost" id="idBtn">${icon("idcard")}আইডি কার্ড</button>` : ""}
        ${key === "teachers" ? `<button class="btn btn-ghost" id="staffPrint">${icon("printer")}সব তথ্য ছক প্রিন্ট</button><button class="btn btn-ghost" id="staffCsv">${icon("download")}তথ্য ছক CSV</button>` : ""}
        <button class="btn btn-primary" id="addBtn">${icon("plus")}নতুন ${R.title}</button>
      </div>
      <p class="muted small" id="count"></p>
      <div class="table-wrap" id="tbl"></div>
      <datalist id="designations">${DESIGNATIONS.map(d => `<option>${d}</option>`).join("")}</datalist>
      <datalist id="albums">${[...new Set(all.map(x => x.album).filter(Boolean))].map(a => `<option>${esc(a)}</option>`).join("")}</datalist>`;
    const filtered = () => {
      const q = $("#q").value.trim().toLowerCase(), fv = $("#flt")?.value || "";
      return all.filter(x => (!fv || (x[R.filter.name] || (R.filter.name === "category" ? "teacher" : "")) === fv) && (!q || String(R.search(x)).toLowerCase().includes(q)));
    };
    const secIcon = (SECTIONS.find(x => x[0] === key) || [, "file"])[1];
    const noData = () => all.length
      ? emptyState("search", "কিছু পাওয়া যায়নি", "অন্য কিছু লিখে খুঁজে দেখুন", "in-card")
      : emptyState(secIcon, R.emptyTitle || "কোনো তথ্য নেই", R.emptySub || `"+ নতুন ${R.title}" বাটনে ক্লিক করে যোগ করুন।`, "in-card");
    const draw = () => {
      const f = filtered();
      $("#count").textContent = f.length ? `মোট ${bnNum(f.length)}টি` : "";
      if (R.table) { $("#tbl").innerHTML = f.length ? R.table(f, $("#flt")?.value || "") : `${noData()}`; return; }
      $("#tbl").innerHTML = f.length ? `<table class="table"><thead><tr>${R.cols.map(c => `<th>${c[0]}</th>`).join("")}<th class="act">কার্যক্রম</th></tr></thead><tbody>${f.map(x => `<tr>${R.cols.map(c => `<td>${c[1](x) ?? ""}</td>`).join("")}<td class="act">
        ${"published" in x || R.fields.some(f => f.name === "published") ? `<button class="icon-btn" data-toggle="${esc(x.id)}" title="${x.published ? "অপ্রকাশ" : "প্রকাশ"} করুন">${icon(x.published ? "eyeOff" : "eye")}</button>` : ""}
        ${R.rowActions ? R.rowActions(x) : ""}<button class="icon-btn" data-edit="${esc(x.id)}" title="সম্পাদনা">${icon("edit")}</button><button class="icon-btn danger" data-del="${esc(x.id)}" title="মুছুন">${icon("trash")}</button></td></tr>`).join("")}</tbody></table>` : noData();
    };
    $("#q").addEventListener("input", draw); $("#flt")?.addEventListener("change", draw); draw();
    const reload = async () => { all = await store.list(key); if (R.sort) all.sort(R.sort); draw(); };
    $("#addBtn").onclick = () => editRecord(key, null, reload);
    $("#tbl").addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.edit) editRecord(key, all.find(x => x.id === b.dataset.edit), reload);
      if (b.dataset.view) viewStudent(all.find(x => x.id === b.dataset.view), reload);
      if (b.dataset.staff) { const t = all.find(x => x.id === b.dataset.staff); openStaffForm(t, S, async () => { await loadStaff(); draw(); }); }
      if (b.dataset.del && confirmDel()) {
        await store.remove(key, b.dataset.del);
        if (key === "teachers" && STAFF[b.dataset.del]) {  // also remove the private record and its scanned files
          const rec = STAFF[b.dataset.del];
          for (const list of Object.values(rec.docs || {})) for (const d of list || []) await store.removePrivate(d.ref);
          await store.remove("staffRecords", b.dataset.del); await loadStaff();
        }
        toast("মুছে ফেলা হয়েছে"); reload();
      }
      if (b.dataset.toggle) { const x = all.find(r => r.id === b.dataset.toggle); await store.update(key, x.id, { published: !x.published }); toast(x.published ? "অপ্রকাশিত করা হয়েছে" : "প্রকাশিত হয়েছে"); reload(); }
    });
    if (key === "teachers") {
      const staffOnly = () => filtered().filter(t => (t.category || "teacher") !== "committee");
      $("#staffPrint").onclick = () => { const f = staffOnly(); if (!f.length) return toast("কোনো শিক্ষক/কর্মচারী নেই", "err"); printStaffForms(f.map(t => ({ teacher: t, rec: STAFF[t.id] || { nameBn: t.name, designation: t.designation } })), S); };
      $("#staffCsv").onclick = () => exportStaffCSV(staffOnly(), Object.values(STAFF));
    }
    if (key === "students") {
      $("#expBtn").onclick = () => { downloadFile(`students-${Date.now()}.csv`, toCSV(filtered(), STUDENT_CSV.map(k => [k, x => x[k]])), "text/csv"); };
      $("#impBtn").onclick = () => importStudents(reload);
      $("#idBtn").onclick = () => { const f = filtered(); if (!f.length) return toast("কোনো শিক্ষার্থী নেই", "err"); printIdCards(f); };
    }
  };
}

function editRecord(key, rec, done) {
  const R = RES[key];
  if (key === "teachers") {
    // One form: public profile (website) + private তথ্য ছক (admins only)
    const pub = {
      html: R.fields.map(f => fieldHtml(f, rec)).join(""),
      bind: form => bindFileFields(form, R.folder),
      read: form => readForm(form, R.fields),
      validate: form => { const bad = R.fields.map(f => form.elements[f.name]).find(el => el && el.willValidate && !el.checkValidity()); if (bad) { bad.reportValidity(); return false; } return true; },
      user: USER.email
    };
    openStaffForm(rec, S, async () => { await loadStaff(); done?.(); }, pub);
    return;
  }
  const recForForm = rec && R.fields.some(f => f.name === "createdAt") ? { ...rec, createdAt: new Date(rec.createdAt || Date.now()).toISOString().slice(0, 10) } : rec;
  const m = modal(`<h2 class="modal-title">${rec ? "সম্পাদনা" : "নতুন " + R.title}</h2>
    <form class="form-grid admin-form">${R.fields.map(f => fieldHtml(f, recForForm)).join("")}
    <div class="full form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-primary" type="submit">সংরক্ষণ করুন</button></div></form>`, { wide: true });
  const form = $("form", m.el);
  bindFileFields(form, R.folder);
  bindAddr(form); bindPrivDocs(form, rec?.id || "new-" + Date.now().toString(36));
  R.bind?.(form);
  $("[data-cancel]", form).onclick = m.close;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    for (const f of R.fields) if (f.required && f.type === "file" && !form.elements[f.name].value) { toast(`${f.label} প্রয়োজন`, "err"); return; }
    if (!form.reportValidity()) return;
    let d = readForm(form, R.fields);
    if ("createdAt" in d) d.createdAt = d.createdAt ? new Date(d.createdAt + "T09:00:00").getTime() : Date.now();
    if (R.beforeSave) d = await R.beforeSave(d);
    const b = form.querySelector("[type=submit]"); b.disabled = true;
    try {
      if (rec) await store.update(key, rec.id, { ...d, updatedAt: Date.now() });
      else await store.add(key, { createdAt: Date.now(), ...d, createdBy: USER.email });
      m.close(); toast("সংরক্ষিত হয়েছে"); done?.();
    } catch (err) { console.error(err); toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); b.disabled = false; }
  });
}

// ===================================================================== Students CSV / ID cards
// ===================================================================== Students: class-wise list and profile
const ageText = dob => { if (!dob) return ""; const d = new Date(dob), n = new Date(); let y = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) y--; return isNaN(y) ? "" : `${bnNum(y)} বছর`; };
/** One table per class: serial no., photo, then the student's details. */
function studentTable(list, cls) {
  const groups = CLASS_NAMES.map(c => [c, list.filter(x => x.className === c)]).filter(([, l]) => l.length);
  const other = list.filter(x => !CLASS_NAMES.includes(x.className)); if (other.length) groups.push(["অন্যান্য", other]);
  const row = (x, i) => `<tr>
    <td class="sl">${bnNum(i + 1)}</td>
    <td>${avatar(x.photoUrl, x.name, "avatar sq")}</td>
    <td>${esc(bnNum(x.roll || "—"))}</td>
    <td><button class="linkish stu-name" data-view="${esc(x.id)}">${esc(x.name)}</button>${x.nameEn ? `<br><small class="muted">${esc(x.nameEn)}</small>` : ""}</td>
    <td>${x.studentId ? `<code>${esc(x.studentId)}</code>` : ""}${x.group ? `<br><small>${esc(x.group)}</small>` : ""}</td>
    <td>${esc(x.fatherName || "")}${x.motherName ? `<br><small class="muted">${esc(x.motherName)}</small>` : ""}</td>
    <td>${x.guardianPhone ? `<a href="tel:${esc(x.guardianPhone)}">${esc(x.guardianPhone)}</a>` : ""}</td>
    <td>${x.dob ? `${esc(fmtDate(x.dob))}<br><small class="muted">${ageText(x.dob)}</small>` : ""}</td>
    <td>${esc(x.status || "অধ্যয়নরত")}${onStipend(x) ? `<br><span class="badge ok">উপবৃত্তি</span>` : ""}</td>
    <td class="act"><button class="icon-btn" data-view="${esc(x.id)}" title="সম্পূর্ণ তথ্য">${icon("eye")}</button><button class="icon-btn" data-edit="${esc(x.id)}" title="সম্পাদনা">${icon("edit")}</button><button class="icon-btn danger" data-del="${esc(x.id)}" title="মুছুন">${icon("trash")}</button></td></tr>`;
  const head = `<thead><tr><th class="sl">ক্রম</th><th>ছবি</th><th>রোল</th><th>নাম</th><th>আইডি</th><th>পিতা / মাতা</th><th>মোবাইল</th><th>জন্ম তারিখ</th><th>অবস্থা</th><th class="act">কার্যক্রম</th></tr></thead>`;
  return groups.map(([c, l]) => `<section class="class-block">${cls ? "" : `<h3>${esc(c)} <span class="muted">(${bnNum(l.length)} জন)</span></h3>`}<div class="table-wrap"><table class="table stu-table">${head}<tbody>${l.map(row).join("")}</tbody></table></div></section>`).join("");
}
const STU_DOCS = [["birthCertFile", "birth", "জন্ম নিবন্ধন সনদ"], ["fatherNidFile", "fnid", "পিতার NID"], ["motherNidFile", "mnid", "মাতার NID"]];
/** Full profile of one student (admin only): every field, stipend account and documents. */
function viewStudent(x, reload) {
  if (!x) return;
  const kv = rows => `<table class="table kv">${rows.filter(r => r[1]).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</table>`;
  const docs = () => STU_DOCS.map(([k, kind, l]) => `<div class="doc-line"><span>${icon("file")}<b>${l}</b></span>
      ${x[k] ? `<button type="button" class="btn btn-sm btn-ghost" data-open="${k}">${icon("eye")}দেখুন</button>` : `<span class="muted small">যুক্ত নেই</span>`}
      <label class="btn btn-sm btn-ghost file-btn">${icon("upload")}<span>${x[k] ? "বদলান" : "যুক্ত করুন"}</span><input type="file" data-up="${k}" data-kind="${kind}" accept="image/jpeg,image/png,image/webp,application/pdf"></label></div>`).join("");
  const m = modal(`<div class="stu-profile">
      <div class="stu-head">${avatar(x.photoUrl, x.name, "avatar sq lg-sq")}
        <div><h2 class="modal-title">${esc(x.name)}</h2>${x.nameEn ? `<p class="muted">${esc(x.nameEn)}</p>` : ""}
          <p class="stu-tags"><span class="badge">${esc(x.className || "")}${x.group ? " · " + esc(x.group) : ""}</span><span class="badge">রোল: ${esc(bnNum(x.roll || "—"))}</span><span class="badge">আইডি: ${esc(x.studentId || "—")}</span>${onStipend(x) ? `<span class="badge ok">উপবৃত্তি</span>` : ""}</p></div></div>
      <div class="stu-grid">
        <section><h4>ব্যক্তিগত তথ্য</h4>${kv([["শিক্ষাবর্ষ", x.session], ["জন্ম তারিখ", x.dob ? fmtDate(x.dob) + (ageText(x.dob) ? ` (${ageText(x.dob)})` : "") : ""], ["লিঙ্গ", x.gender], ["রক্তের গ্রুপ", x.blood], ["জন্ম নিবন্ধন নম্বর", x.birthReg], ["অবস্থা", x.status || "অধ্যয়নরত"], ["ভর্তি আবেদন", x.admissionId]])}</section>
        <section><h4>পিতা-মাতা / অভিভাবক</h4>${kv([["পিতার নাম", x.fatherName], ["পিতার NID", x.fatherNid], ["মাতার নাম", x.motherName], ["মাতার NID", x.motherNid], ["অভিভাবকের মোবাইল", x.guardianPhone], ["অভিভাবকের পেশা", x.guardianJob]])}</section>
        <section><h4>ঠিকানা</h4>${kv([["বর্তমান ঠিকানা", x.address], ["স্থায়ী ঠিকানা", x.permanentAddress]])}</section>
        ${x.prevInstitution || x.prevResult || x.notes ? `<section><h4>পূর্ববর্তী শিক্ষা ও অন্যান্য</h4>${kv([["পূর্ববর্তী প্রতিষ্ঠান", x.prevInstitution], ["সর্বশেষ ফলাফল", x.prevResult], ["অন্যান্য তথ্য", x.notes]])}</section>` : ""}
        <section><h4>উপবৃত্তি / ব্যাংক হিসাব</h4>${kv([["উপবৃত্তি", onStipend(x) ? "পাচ্ছে" : "না"], ["ব্যাংক / মোবাইল ব্যাংকিং", bankName(x)], ["হিসাব নম্বর", x.stipendAccountNo], ["হিসাবধারীর নাম", x.stipendAccountName], ["হিসাবধারী", x.stipendRelation]])}</section>
      </div>
      <section><h4>সংযুক্ত কাগজপত্র</h4><div class="doc-list" id="stuDocs">${docs()}</div></section>
      <section id="stuFees"></section>
      <div class="form-actions"><button class="btn btn-ghost" data-print>${icon("printer")}প্রিন্ট</button><span class="spacer"></span><button class="btn btn-primary" data-editstu>${icon("edit")}সম্পাদনা</button></div>
    </div>`, { wide: true });
  const bind = () => {
    $$("[data-open]", m.el).forEach(b => b.onclick = () => store.openPrivate(x[b.dataset.open]).catch(err => toast(err.message, "err")));
    $$("[data-up]", m.el).forEach(inp => inp.onchange = async () => {
      const file = inp.files[0]; if (!file) return;
      const k = inp.dataset.up, old = x[k];
      try {
        toast("আপলোড হচ্ছে…");
        const ref = await store.uploadStudentDoc(x.id, inp.dataset.kind, file);
        await store.update("students", x.id, { [k]: ref }); x[k] = ref;
        if (old && old !== ref && !old.startsWith("fsfile:admissionFiles/SIAM")) await store.removePrivate(old);  // keep the original admission copy
        $("#stuDocs", m.el).innerHTML = docs(); hydrateIcons(m.el); bind(); toast("কাগজ যুক্ত হয়েছে"); reload?.();
      } catch (err) { toast(err.message, "err"); }
    });
  };
  bind();
  studentFeesBox($("#stuFees", m.el), x, S).then(() => hydrateIcons(m.el)).catch(() => { });
  $("[data-editstu]", m.el).onclick = () => { m.close(); editRecord("students", x, reload); };
  $("[data-print]", m.el).onclick = () => printStudentProfile(x);
}
function printStudentProfile(x) {
  const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
  const r = (k, v) => v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "";
  const photo = safeUrl(x.photoUrl) ? `<img src="${esc(safeUrl(x.photoUrl))}" alt="">` : `<div class="ph">ছবি</div>`;
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(x.name)}</title><style>body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;max-width:760px;margin:20px auto;padding:0 16px;color:#111}h1,h2{text-align:center;margin:2px}.top{display:flex;gap:18px;align-items:center;margin:16px 0}.top img,.ph{width:30mm;height:30mm;object-fit:cover;border:1px solid #999;display:grid;place-items:center;color:#999}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}th{width:34%;background:#f2f4f8;font-weight:600}h3{margin:16px 0 0;font-size:15px}@page{size:A4;margin:14mm}</style></head><body>
    <h1>${esc(S.nameBn)}</h1><h2 style="font-weight:400">শিক্ষার্থীর তথ্য</h2>
    <div class="top">${photo}<div><h2 style="text-align:left">${esc(x.name)}</h2><div>${esc(x.nameEn || "")}</div><div>${esc(x.className || "")}${x.group ? " (" + esc(x.group) + ")" : ""} · রোল: ${esc(bnNum(x.roll || "—"))} · আইডি: ${esc(x.studentId || "")}</div></div></div>
    <h3>ব্যক্তিগত তথ্য</h3><table>${r("শিক্ষাবর্ষ", x.session)}${r("জন্ম তারিখ", x.dob && fmtDate(x.dob))}${r("লিঙ্গ", x.gender)}${r("রক্তের গ্রুপ", x.blood)}${r("জন্ম নিবন্ধন নম্বর", x.birthReg)}${r("অবস্থা", x.status)}</table>
    <h3>পিতা-মাতা / অভিভাবক</h3><table>${r("পিতার নাম", x.fatherName)}${r("পিতার NID", x.fatherNid)}${r("মাতার নাম", x.motherName)}${r("মাতার NID", x.motherNid)}${r("অভিভাবকের মোবাইল", x.guardianPhone)}</table>
    <h3>ঠিকানা</h3><table>${r("বর্তমান ঠিকানা", x.address)}${r("স্থায়ী ঠিকানা", x.permanentAddress)}</table>
    ${onStipend(x) || x.stipendAccountNo ? `<h3>উপবৃত্তি / ব্যাংক হিসাব</h3><table>${r("উপবৃত্তি", onStipend(x) ? "পাচ্ছে" : "")}${r("ব্যাংক / মোবাইল ব্যাংকিং", bankName(x))}${r("হিসাব নম্বর", x.stipendAccountNo)}${r("হিসাবধারীর নাম", x.stipendAccountName)}${r("হিসাবধারী", x.stipendRelation)}</table>` : ""}
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

/** Student IDs: YY (session) + CC (class number) + NNN, numbered in order within the
 *  session and class and never reused, e.g. 2704007. An ID already given is kept. */
/** A student record built from an online application (every field is carried over). */
function studentFromApplication(a, roll = "") {
  return { name: a.studentNameBn, nameEn: a.studentName, className: a.className, group: a.group || "", roll: roll.trim(), session: a.session || String(new Date().getFullYear()), studentId: "", gender: a.gender === "ছাত্রী" ? "ছাত্রী" : a.gender ? "ছাত্র" : "", dob: a.dob, blood: a.blood, fatherName: a.fatherName, motherName: a.motherName, guardianPhone: a.guardianPhone, address: a.address, photoUrl: a.photo || "", status: "অধ্যয়নরত", admissionId: a.id,
          birthReg: a.birthReg || "", fatherNid: a.fatherNid || "", motherNid: a.motherNid || "", permanentAddress: a.permanentAddress || "",
          birthCertFile: a.birthCertFile || "", fatherNidFile: a.fatherNidFile || "", motherNidFile: a.motherNidFile || "",
          stipend: onStipend(a), stipendBank: bankName(a), stipendAccountNo: a.stipendAccountNo || "", stipendAccountName: a.stipendAccountName || "", stipendRelation: a.stipendAccountNo ? holderRelation(a) : "",
          guardianJob: a.guardianJob || "", prevInstitution: a.prevInstitution || "", prevResult: a.prevResult || "", notes: a.notes || "", sameAddress: a.sameAddress || "",
          ...Object.fromEntries(["pre", "per"].flatMap(p => ADDR_PARTS.map(k => [p + k, a[p + k] || ""]))) };
}
function studentIdAllocator(existing) {
  const used = new Set(existing.map(x => String(x.studentId || "")).filter(Boolean));
  return d => {
    if (String(d.studentId || "").trim()) { used.add(String(d.studentId).trim()); return d; }
    const prefix = String(d.session || new Date().getFullYear()).slice(-2) + String(CLASSES.find(c => c.name === d.className)?.num || 0).padStart(2, "0");
    const nums = [...used].filter(id => id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length)) && id.length >= prefix.length + 3).map(id => Number(id.slice(prefix.length)));
    d.studentId = prefix + String(Math.max(0, ...nums) + 1).padStart(3, "0");
    used.add(d.studentId); return d;
  };
}
const STUDENT_CSV = ["roll", "name", "nameEn", "className", "group", "session", "studentId", "gender", "dob", "blood", "fatherName", "motherName", "guardianPhone", "address", "status",
  "birthReg", "fatherNid", "motherNid", "permanentAddress", "stipend", "stipendBank", "stipendAccountNo", "stipendAccountName", "stipendRelation", "guardianJob", "prevInstitution", "prevResult", "notes"];
function importStudents(done) {
  const m = modal(`<h2 class="modal-title">শিক্ষার্থী CSV আমদানি</h2>
    <p>Excel-এ তালিকা তৈরি করে <b>CSV (UTF-8)</b> হিসেবে সেভ করুন। প্রথম সারিতে কলামের নাম থাকবে: <code>${STUDENT_CSV.join(", ")}</code>। <code>name</code>, <code>roll</code> ও <code>className</code> আবশ্যক। className হবে: ${CLASS_NAMES.join(", ")}।</p>
    <p><button class="btn btn-sm btn-ghost" id="tpl">${icon("download")}টেমপ্লেট ডাউনলোড</button></p>
    <input type="file" accept=".csv,text/csv" id="csvFile"><div id="csvPrev"></div>
    <div class="form-actions"><button class="btn btn-primary" id="doImp" disabled>আমদানি করুন</button></div>`, { wide: true });
  let rows = [];
  $("#tpl", m.el).onclick = () => downloadFile("students-template.csv", toCSV([{ roll: "1", name: "মোঃ উদাহরণ", className: "ষষ্ঠ শ্রেণি", session: new Date().getFullYear(), status: "অধ্যয়নরত" }], STUDENT_CSV.map(k => [k, x => x[k]])), "text/csv");
  $("#csvFile", m.el).onchange = async e => {
    const t = await e.target.files[0].text(), p = parseCSV(t);
    const head = p[0].map(h => h.trim());
    rows = p.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()]))).filter(r => r.name && r.roll && CLASS_NAMES.includes(r.className));
    $("#csvPrev", m.el).innerHTML = `<p>${bnNum(rows.length)}টি সঠিক সারি পাওয়া গেছে (মোট ${bnNum(p.length - 1)})।</p>`;
    $("#doImp", m.el).disabled = !rows.length;
  };
  $("#doImp", m.el).onclick = async () => {
    const alloc = studentIdAllocator(await store.list("students"));
    const items = rows.map(r => { const d = alloc({ ...Object.fromEntries(STUDENT_CSV.map(k => [k, r[k] || ""])), status: r.status || "অধ্যয়নরত", createdAt: Date.now() }); return { col: "students", id: "st_" + d.studentId.replace(/\W/g, "") + "_" + Math.random().toString(36).slice(2, 6), data: d }; });
    try { await store.batchSet(items); toast(`${bnNum(items.length)} জন শিক্ষার্থী যুক্ত হয়েছে`); m.close(); done(); } catch (err) { toast(err.message, "err"); }
  };
}
function printIdCards(list) {
  const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600&family=Noto+Serif+Bengali:wght@400;600&display=swap"><title>আইডি কার্ড</title><style>
  body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;margin:10mm}.grid{display:grid;grid-template-columns:repeat(3,54mm);gap:6mm}
  .c{width:54mm;height:86mm;border:1px solid #162c55;border-radius:3mm;overflow:hidden;page-break-inside:avoid;text-align:center;font-size:8.5pt}
  .h{background:#162c55;color:#fff;padding:2mm;font-size:8pt;line-height:1.25}.h svg{width:9mm;height:9mm;display:block;margin:0 auto 1mm}
  .p{width:20mm;height:24mm;object-fit:cover;border:1px solid #ccc;margin:2mm auto 1mm;display:grid;place-items:center;color:#999;font-size:7pt}
  b{display:block;font-size:10pt;color:#162c55}table{margin:1mm auto;font-size:8pt;text-align:left}td{padding:0 1mm}.f{background:#d4af5a;color:#162c55;font-size:7pt;padding:1mm;margin-top:1mm}
  </style></head><body><div class="grid">${list.map(s => `<div class="c"><div class="h">${logoHtml(S)}${esc(S.nameBn)}</div>
  ${safeUrl(s.photoUrl) ? `<img class="p" src="${esc(safeUrl(s.photoUrl))}">` : `<div class="p">ছবি</div>`}<b>${esc(s.name)}</b>
  <table><tr><td>আইডি</td><td>: ${esc(s.studentId)}</td></tr><tr><td>শ্রেণি</td><td>: ${esc(s.className)}</td></tr><tr><td>রোল</td><td>: ${esc(s.roll)}</td></tr><tr><td>শিক্ষাবর্ষ</td><td>: ${esc(s.session)}</td></tr><tr><td>রক্ত</td><td>: ${esc(s.blood || "—")}</td></tr><tr><td>মোবাইল</td><td>: ${esc(s.guardianPhone || "—")}</td></tr></table>
  <div class="f">স্টুডেন্ট আইডি কার্ড</div></div>`).join("")}</div><script>window.onload=()=>document.fonts.ready.then(()=>window.print())<\/script></body></html>`);
  w.document.close();
}

// ===================================================================== Views
const VIEWS = {
  certificates: () => certificatesView(view(), { S, USER }),
  documents: () => importantDocsView(view(), { USER }),
  fees: () => feesView(view(), { S, USER }),
  async dashboard() {
    const cols = ["students", "admissions", "notices", "results", "teachers", "messages"];
    const data = Object.fromEntries(await Promise.all(cols.map(async c => [c, await store.list(c)])));
    const pending = data.admissions.filter(a => a.status === "Pending"), newMsg = data.messages.filter(m => m.status === "New");
    const counts = CLASS_NAMES.map(c => data.students.filter(s => s.className === c).length), mx = Math.max(1, ...counts);
    const panel = (ic, title, href, body, cls = "") => `<section class="dpanel ${cls}"><header><h3>${icon(ic)}<span>${title}</span></h3>${href ? `<a href="${href}">বিস্তারিত দেখুন ${icon("arrowRight", "sm")}</a>` : ""}</header><div class="dp-body">${body}</div></section>`;
    view().innerHTML = `
      <div class="stat-cards">
        ${[["cap", "শিক্ষার্থী", data.students.length, "students"], ["inbox", "অপেক্ষমাণ আবেদন", pending.length, "admissions"], ["bell", "নোটিশ", data.notices.length, "notices"], ["chart", "ফলাফল রেকর্ড", data.results.length, "results"], ["users", "শিক্ষক-কর্মচারী", data.teachers.length, "teachers"], ["mail", "নতুন বার্তা", newMsg.length, "messages"]]
        .map(([i, l, n, k], j) => `<a class="stat-card tone-${j + 1}" href="#${k}"><span class="stat-ic">${icon(i)}</span><div><b>${bnNum(n)}</b><small>${l}</small></div></a>`).join("")}
      </div>
      <div class="quick-actions"><a class="btn btn-primary" href="#notices" data-goto="addBtn">${icon("plus")}নতুন নোটিশ</a><a class="btn btn-ghost" href="#results" data-goto="rAdd">${icon("plus")}নতুন ফলাফল</a><a class="btn btn-ghost" href="#students">${icon("cap")}শিক্ষার্থী তালিকা</a><a class="btn btn-ghost" href="#admissions">${icon("inbox")}ভর্তি আবেদন</a><a class="btn btn-ghost" href="#settings">${icon("settings")}সেটিংস</a><a class="btn btn-ghost" href="index.html" target="_blank" rel="noopener">${icon("external")}ওয়েবসাইট দেখুন</a></div>
      <div class="dash-grid">
        ${panel("inbox", "সাম্প্রতিক ভর্তি আবেদন", "#admissions", data.admissions.slice(0, 6).map(a => `<a class="mini-row" href="#admissions"><span class="mr-av">${esc((a.studentNameBn || a.studentName || "?").trim().charAt(0))}</span><span class="mr-t">${esc(a.studentNameBn || a.studentName)}<small>${esc(a.className)} · ${fmtDate(a.createdAt)}</small></span>${statusBadge(a.status)}</a>`).join("") || emptyState("inbox", "কোনো আবেদন নেই", "অনলাইনে ভর্তি আবেদন জমা হলে এখানে দেখা যাবে"))}
        ${panel("bell", "সাম্প্রতিক নোটিশ", "#notices", data.notices.slice(0, 6).map(n => `<a class="mini-row" href="#notices"><span class="mr-ic">${icon("file")}</span><span class="mr-t">${esc(n.title)}<small>${fmtDate(n.createdAt)}</small></span>${yesNo(n.published)}</a>`).join("") || emptyState("bell", "কোনো নোটিশ নেই", "নতুন নোটিশ প্রকাশ করুন"))}
        ${panel("chart", "শ্রেণিভিত্তিক শিক্ষার্থী", "#students", (data.students.length ? "" : `<p class="muted small dp-note">এখনো কোনো শিক্ষার্থী যোগ করা হয়নি</p>`) + CLASS_NAMES.map((c, i) => `<div class="bar-row"><span>${c}</span><div class="bar"><i style="width:${(counts[i] / mx) * 100}%"></i></div><b>${bnNum(counts[i])}</b></div>`).join(""))}
        ${panel("mail", "সাম্প্রতিক বার্তা", "#messages", data.messages.slice(0, 6).map(m => `<a class="mini-row" href="#messages"><span class="mr-ic">${icon("mail")}</span><span class="mr-t">${esc(m.name)}<small>${esc((m.subject || m.message || "").slice(0, 60))}</small></span>${m.status === "New" ? `<span class="badge warn">নতুন</span>` : ""}</a>`).join("") || emptyState("mail", "কোনো বার্তা নেই", "ওয়েবসাইটের যোগাযোগ ফরম থেকে বার্তা এলে এখানে দেখা যাবে"))}
      </div>`;
  },
  notices: crudView("notices"), events: crudView("events"), routines: crudView("routines"), gallery: crudView("gallery"),
  downloads: crudView("downloads"), teachers: crudView("teachers"), students: crudView("students"),

  // ----------------------------------------------------------------- Results
  async results() {
    const st = JSON.parse(sessionStorage.getItem("siam_rf") || "null") || { year: String(new Date().getFullYear()), exam: EXAMS[3], className: CLASS_NAMES[0] };
    view().innerHTML = `
      <div class="toolbar">
        <select id="rYear">${YEARS.map(y => `<option ${y === st.year ? "selected" : ""}>${y}</option>`).join("")}</select>
        <select id="rExam">${EXAMS.map(y => `<option ${y === st.exam ? "selected" : ""}>${y}</option>`).join("")}</select>
        <select id="rClass">${CLASS_NAMES.map(y => `<option ${y === st.className ? "selected" : ""}>${y}</option>`).join("")}</select>
        <span class="spacer"></span>
        <button class="btn btn-primary" id="rAdd">${icon("plus")}নতুন ফলাফল</button>
      </div>
      <div class="toolbar sub">
        <button class="btn btn-sm btn-ghost" id="rImp">${icon("upload")}CSV থেকে আমদানি</button>
        <button class="btn btn-sm btn-ghost" id="rPos">${icon("award")}মেধাস্থান নির্ণয়</button>
        <button class="btn btn-sm btn-ghost" id="rPub">${icon("eye")}সব প্রকাশ</button>
        <button class="btn btn-sm btn-ghost" id="rUnpub">${icon("eyeOff")}সব অপ্রকাশ</button>
        <button class="btn btn-sm btn-ghost" id="rPrintAll">${icon("printer")}সব মার্কশিট প্রিন্ট (A4)</button>
        <button class="btn btn-sm btn-ghost" id="rTab">${icon("printer")}টেবুলেশন শিট</button>
        <button class="btn btn-sm btn-ghost" id="rExp">${icon("download")}CSV রপ্তানি</button>
      </div>
      <div id="rSummary" class="r-summary"></div>
      <div class="table-wrap" id="rTbl"></div>`;
    let rows = [];
    const combo = () => ({ year: $("#rYear").value, exam: $("#rExam").value, className: $("#rClass").value });
    const load = async () => {
      const c = combo(); sessionStorage.setItem("siam_rf", JSON.stringify(c));
      $("#rTbl").innerHTML = `<div class="loading">লোড হচ্ছে…</div>`;
      rows = (await store.list("results", { where: { year: Number(c.year), exam: c.exam, className: c.className } }))
        .map(r => ({ ...r, _c: computeResult(r.subjects) })).sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
      const pass = rows.filter(r => r._c.passed).length, ap = rows.filter(r => r._c.grade === "A+").length, pub = rows.filter(r => r.published).length;
      $("#rSummary").innerHTML = rows.length ? `<span>মোট: <b>${bnNum(rows.length)}</b></span><span>উত্তীর্ণ: <b>${bnNum(pass)}</b></span><span>অনুত্তীর্ণ: <b>${bnNum(rows.length - pass)}</b></span><span>পাসের হার: <b>${bnNum(((pass / rows.length) * 100).toFixed(1))}%</b></span><span>A+: <b>${bnNum(ap)}</b></span><span>প্রকাশিত: <b>${bnNum(pub)}</b></span>` : "";
      $("#rTbl").innerHTML = rows.length ? `<table class="table"><thead><tr><th>রোল</th><th>নাম</th><th>মোট নম্বর</th><th>জিপিএ</th><th>গ্রেড</th><th>মেধাস্থান</th><th>অবস্থা</th><th class="act">কার্যক্রম</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(bnNum(r.roll))}</td><td><b>${esc(r.studentName)}</b></td><td>${bnNum(r._c.total)}/${bnNum(r._c.fullTotal)}</td><td>${r._c.gpa.toFixed(2)}</td><td><span class="badge ${r._c.passed ? "ok" : "no"}">${r._c.grade}</span></td><td>${r.position ? bnNum(r.position) : "—"}</td><td>${yesNo(r.published)}</td>
        <td class="act"><button class="icon-btn" data-view="${esc(r.id)}" title="মার্কশিট">${icon("file")}</button><button class="icon-btn" data-toggle="${esc(r.id)}" title="প্রকাশ/অপ্রকাশ">${icon(r.published ? "eyeOff" : "eye")}</button><button class="icon-btn" data-edit="${esc(r.id)}" title="সম্পাদনা">${icon("edit")}</button><button class="icon-btn danger" data-del="${esc(r.id)}" title="মুছুন">${icon("trash")}</button></td></tr>`).join("")}</tbody></table>`
        : `<div class="table-empty">${emptyState("chart", "কোনো ফলাফল নেই", `"+ নতুন ফলাফল" অথবা "CSV থেকে আমদানি" ব্যবহার করুন।`, "in-card")}</div>`;
    };
    ["#rYear", "#rExam", "#rClass"].forEach(s => $(s).addEventListener("change", load));
    await load();
    $("#rAdd").onclick = () => editResult(null, combo(), load);
    $("#rImp").onclick = () => importResults(combo(), load);
    $("#rTbl").addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      const r = rows.find(x => x.id === (b.dataset.view || b.dataset.edit || b.dataset.del || b.dataset.toggle));
      if (b.dataset.view) { const { _c, ...plain } = r; const m = modal(`${screenSheet(plain, S)}<div class="form-actions"><a class="btn btn-ghost" target="_blank" href="results.html?${new URLSearchParams({ year: r.year, exam: r.exam, className: r.className, roll: r.roll })}">পাবলিক পাতায় দেখুন ${icon("external", "sm")}</a><button type="button" class="btn btn-primary" data-ps>${icon("printer")}প্রিন্ট (A4)</button></div>`, { wide: true }); $("[data-ps]", m.el).onclick = () => printSheets([plain], S); }
      if (b.dataset.edit) editResult(r, combo(), load);
      if (b.dataset.del && confirmDel("এই ফলাফল")) { await store.remove("results", r.id); toast("মুছে ফেলা হয়েছে"); load(); }
      if (b.dataset.toggle) { await store.update("results", r.id, { published: !r.published }); load(); }
    });
    const bulk = async (fn, msg) => {
      if (!rows.length) return toast("কোনো ফলাফল নেই", "err");
      await store.batchSet(rows.map(r => { const { id, _c, ...d } = r; return { col: "results", id, data: fn(d, r) }; }));
      toast(msg); load();
    };
    $("#rPub").onclick = () => bulk(d => ({ ...d, published: true }), "সব ফলাফল প্রকাশিত হয়েছে");
    $("#rUnpub").onclick = () => bulk(d => ({ ...d, published: false }), "সব ফলাফল অপ্রকাশিত করা হয়েছে");
    $("#rPos").onclick = () => {
      const ranked = [...rows].sort((a, b) => (b._c.passed - a._c.passed) || (b._c.gpa - a._c.gpa) || (b._c.total - a._c.total));
      const pos = new Map(ranked.map((r, i) => [r.id, i + 1]));
      bulk((d, r) => ({ ...d, position: pos.get(r.id) }), "মেধাস্থান নির্ণয় করা হয়েছে (জিপিএ, তারপর মোট নম্বর অনুযায়ী)");
    };
    $("#rTab").onclick = () => printTabulation(rows, combo());
    $("#rPrintAll").onclick = () => { if (!rows.length) return toast("কোনো ফলাফল নেই", "err"); printSheets(rows.map(({ _c, ...plain }) => plain), S); };
    $("#rExp").onclick = () => {
      const subs = [...new Set(rows.flatMap(r => r.subjects.map(s => s.subject)))];
      downloadFile(`result-${combo().className}-${combo().exam}-${combo().year}.csv`, toCSV(rows, [["roll", r => r.roll], ["studentName", r => r.studentName], ["fatherName", r => r.fatherName], ...subs.map(s => [s, r => r.subjects.find(x => x.subject === s)?.marks ?? ""]), ["total", r => r._c.total], ["gpa", r => r._c.gpa.toFixed(2)], ["grade", r => r._c.grade], ["position", r => r.position || ""]]), "text/csv");
    };
  },

  // ----------------------------------------------------------------- Admissions
  async admissions() {
    let all = await store.list("admissions");
    store.syncAdmissionStatus(all).catch(e => console.warn("status sync", e));
    const sessions = [...new Set(all.map(a => a.session).filter(Boolean))].sort().reverse();
    view().innerHTML = `
      <div class="toolbar">
        <div class="search">${icon("search")}<input type="search" id="q" placeholder="নাম, ট্র্যাকিং আইডি বা মোবাইল…"></div>
        <select id="fStatus"><option value="">সকল অবস্থা</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select>
        <select id="fClass"><option value="">সকল শ্রেণি</option>${CLASS_NAMES.map(c => `<option>${c}</option>`).join("")}</select>
        <select id="fSession"><option value="">সকল শিক্ষাবর্ষ</option>${sessions.map(s => `<option>${esc(s)}</option>`).join("")}</select>
        <span class="spacer"></span><button class="btn btn-ghost" id="aExp">${icon("download")}CSV রপ্তানি</button>
      </div>
      <div class="bulk-bar" id="bulkBar" hidden><span id="bulkCount"></span><button class="btn btn-sm btn-primary" id="bulkAdmit">${icon("check")}নির্বাচিতদের ভর্তি করুন</button><button class="btn btn-sm btn-ghost" id="bulkClear">বাতিল</button></div>
      <p class="muted small" id="count"></p><div class="table-wrap" id="tbl"></div>`;
    const filtered = () => {
      const q = $("#q").value.trim().toLowerCase(), s = $("#fStatus").value, c = $("#fClass").value, se = $("#fSession").value;
      return all.filter(a => (!s || a.status === s) && (!c || a.className === c) && (!se || a.session === se) && (!q || [a.id, a.studentName, a.studentNameBn, a.guardianPhone, a.fatherName].join(" ").toLowerCase().includes(q)));
    };
    const draw = () => {
      const f = filtered(); $("#count").textContent = `মোট ${bnNum(f.length)}টি আবেদন`;
      $("#tbl").innerHTML = f.length ? `<table class="table adm-table"><thead><tr><th class="chk"><input type="checkbox" id="chkAll" title="সব অপেক্ষমাণ নির্বাচন"></th><th></th><th>ট্র্যাকিং আইডি</th><th>শিক্ষার্থী</th><th>শ্রেণি</th><th>মোবাইল</th><th>তারিখ</th><th>অবস্থা</th><th class="act"></th></tr></thead><tbody>${f.map(a => `<tr><td class="chk">${a.status === "Admitted" ? "" : `<input type="checkbox" data-chk="${esc(a.id)}" ${picked.has(a.id) ? "checked" : ""}>`}</td><td>${avatar(a.photo, a.studentNameBn || a.studentName)}</td><td><code>${esc(a.id)}</code></td><td><b>${esc(a.studentNameBn || a.studentName)}</b>${a.studentNameBn && a.studentName && a.studentNameBn !== a.studentName ? `<br><small class="muted">${esc(a.studentName)}</small>` : ""}</td><td>${esc(a.className)}${a.group ? `<br><small>${esc(a.group)}</small>` : ""}</td><td><a href="tel:${esc(a.guardianPhone)}">${esc(a.guardianPhone)}</a></td><td>${fmtDate(a.createdAt)}</td><td>${statusBadge(a.status)}</td><td class="act"><div class="row-btns">${a.status === "Admitted" ? "" : `<button class="btn btn-sm btn-ok" data-admit="${esc(a.id)}" title="তথ্য না দেখেই ভর্তি করে শিক্ষার্থী তালিকায় যুক্ত করুন">${icon("check", "sm")}ভর্তি করুন</button>`}<button class="btn btn-sm btn-ghost" data-open="${esc(a.id)}">${icon("eye", "sm")}দেখুন</button></div></td></tr>`).join("")}</tbody></table>` : emptyState("inbox", "কোনো আবেদন পাওয়া যায়নি।", "", "in-card");
    };
    // ---- Quick admission (approve without opening the application): one row or many at once
    const picked = new Set();
    const syncBulk = () => { $("#bulkBar").hidden = !picked.size; $("#bulkCount").textContent = `${bnNum(picked.size)}টি আবেদন নির্বাচিত`; };
    const admitMany = async list => {
      const alloc = studentIdAllocator(await store.list("students")); let ok = 0;
      for (const a of list) {
        try { const d = alloc(studentFromApplication(a)); await store.add("students", { createdAt: Date.now(), ...d }); await store.updateAdmission(a.id, { status: "Admitted", studentId: d.studentId }, a); ok++; }
        catch (err) { console.error(err); toast(`${a.studentNameBn}: ভর্তি ব্যর্থ — ${err.message}`, "err"); }
      }
      all = await store.list("admissions"); picked.clear(); syncBulk(); draw(); refreshBadges();
      return ok;
    };
    $("#tbl").addEventListener("change", e => {
      if (e.target.id === "chkAll") { $$("[data-chk]", $("#tbl")).forEach(c => { c.checked = e.target.checked; c.checked ? picked.add(c.dataset.chk) : picked.delete(c.dataset.chk); }); syncBulk(); return; }
      const c = e.target.closest("[data-chk]"); if (!c) return; c.checked ? picked.add(c.dataset.chk) : picked.delete(c.dataset.chk); syncBulk();
    });
    $("#tbl").addEventListener("click", async e => {
      const b = e.target.closest("[data-admit]"); if (!b) return;
      const a = all.find(x => x.id === b.dataset.admit); if (!a) return;
      if (!confirm(`${a.studentNameBn} (${a.className}) — ভর্তি সম্পন্ন করে শিক্ষার্থী তালিকায় যুক্ত করবেন?\nস্টুডেন্ট আইডি স্বয়ংক্রিয়ভাবে তৈরি হবে। রোল পরে দেওয়া যাবে।`)) return;
      b.disabled = true; b.textContent = "ভর্তি হচ্ছে…";
      if (await admitMany([a])) toast(`${a.studentNameBn} — ভর্তি সম্পন্ন`);
    });
    $("#bulkAdmit").onclick = async () => {
      const list = all.filter(a => picked.has(a.id) && a.status !== "Admitted"); if (!list.length) return;
      if (!confirm(`${bnNum(list.length)}টি আবেদন ভর্তি সম্পন্ন করে শিক্ষার্থী তালিকায় যুক্ত করবেন?`)) return;
      $("#bulkAdmit").disabled = true; const n = await admitMany(list); $("#bulkAdmit").disabled = false;
      toast(`${bnNum(n)} জন শিক্ষার্থী ভর্তি সম্পন্ন`);
    };
    $("#bulkClear").onclick = () => { picked.clear(); syncBulk(); draw(); };
    ["#q", "#fStatus", "#fClass", "#fSession"].forEach(s => $(s).addEventListener("input", draw)); draw();
    $("#aExp").onclick = () => downloadFile(`admissions-${Date.now()}.csv`, toCSV(filtered(), [["trackingId", a => a.id], ["status", a => a.status], ["session", a => a.session], ["className", a => a.className], ["group", a => a.group], ["studentNameBn", a => a.studentNameBn], ["studentName", a => a.studentName], ["dob", a => a.dob], ["birthReg", a => a.birthReg], ["gender", a => a.gender], ["fatherName", a => a.fatherName], ["motherName", a => a.motherName], ["guardianPhone", a => a.guardianPhone], ["fatherNid", a => a.fatherNid], ["motherNid", a => a.motherNid], ["address", a => a.address], ["permanentAddress", a => a.permanentAddress],
      ["preDivision", a => a.preDivision], ["preDistrict", a => a.preDistrict], ["preUpazila", a => a.preUpazila === "অন্যান্য" ? a.preUpazilaOther : a.preUpazila], ["prePostOffice", a => a.prePostOffice], ["prePostCode", a => a.prePostCode], ["preVillage", a => a.preVillage],
      ["stipend", a => onStipend(a) ? "হ্যাঁ" : ""], ["stipendBank", a => bankName(a)], ["stipendAccountNo", a => a.stipendAccountNo], ["stipendAccountName", a => a.stipendAccountName], ["stipendRelation", a => holderRelation(a)],
      ["prevInstitution", a => a.prevInstitution], ["prevResult", a => a.prevResult], ["date", a => new Date(a.createdAt).toISOString().slice(0, 10)]]), "text/csv");
    $("#tbl").addEventListener("click", e => {
      const b = e.target.closest("[data-open]"); if (!b) return;
      const a = all.find(x => x.id === b.dataset.open);
      const row = (k, v) => v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "";
      const m = modal(`<div class="adm-view"><div>${avatar(a.photo, a.studentNameBn, "avatar xl")}</div><div><h2 class="modal-title">${esc(a.studentNameBn)}</h2><p><code>${esc(a.id)}</code> ${statusBadge(a.status)}</p></div></div>
        <table class="table kv">${row("Student name", a.studentName)}${row("শ্রেণি", a.className + (a.group ? ` (${a.group})` : ""))}${row("শিক্ষাবর্ষ", a.session)}${row("স্টুডেন্ট আইডি", a.studentId)}${row("জন্ম তারিখ", a.dob)}${row("জন্ম নিবন্ধন", a.birthReg)}${row("লিঙ্গ", a.gender)}${row("রক্তের গ্রুপ", a.blood)}${row("পিতা", a.fatherName)}${row("পিতার NID", a.fatherNid)}${row("মাতা", a.motherName)}${row("মাতার NID", a.motherNid)}${row("মোবাইল", a.guardianPhone)}${row("অভিভাবকের পেশা", a.guardianJob)}${row("বর্তমান ঠিকানা", a.address)}${row("স্থায়ী ঠিকানা", a.sameAddress === "1" ? "বর্তমান ঠিকানার মতো" : a.permanentAddress)}${row("উপবৃত্তি", onStipend(a) ? "পাচ্ছে" : "")}${row("ব্যাংক / মোবাইল ব্যাংকিং", bankName(a))}${row("হিসাব নম্বর", a.stipendAccountNo)}${row("হিসাবধারীর নাম", a.stipendAccountName)}${row("হিসাবধারী", a.stipendAccountNo ? holderRelation(a) : "")}${row("পূর্ববর্তী প্রতিষ্ঠান", a.prevInstitution)}${row("সর্বশেষ ফলাফল", a.prevResult)}${row("অন্যান্য", a.notes)}${row("আবেদনের তারিখ", fmtDate(a.createdAt))}</table>
        <div class="doc-btns"><b>জমা দেওয়া কাগজ:</b> ${ADM_DOCS.map(([k, l]) => a[k] ? `<button type="button" class="btn btn-sm btn-ghost" data-doc="${k}">${icon("file")}${l}</button>` : "").join("") || `<span class="muted">কোনো কাগজ আপলোড করা হয়নি</span>`}</div>
        <form class="form-grid adm-form"><label>অবস্থা<select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${v[0]}</option>`).join("")}</select></label>
        <label>আবেদনকারীর জন্য মন্তব্য<input name="adminNote" value="${esc(a.adminNote || "")}" placeholder="যেমন: ১০ জানুয়ারি সাক্ষাৎকারে আসুন"></label>
        <div class="full form-actions"><button type="button" class="btn btn-danger" data-del>${icon("trash")}মুছুন</button><span class="spacer"></span><button type="button" class="btn btn-ghost" data-stu>${icon("cap")}শিক্ষার্থী তালিকায় যুক্ত করুন</button><button class="btn btn-primary" type="submit">হালনাগাদ করুন</button></div></form>`, { wide: true });
      const f = $("form", m.el);
      $$("[data-doc]", m.el).forEach(b => b.onclick = () => store.openPrivate(a[b.dataset.doc]).catch(err => toast(err.message, "err")));
      f.addEventListener("submit", async ev => { ev.preventDefault(); await store.updateAdmission(a.id, { status: f.status.value, adminNote: f.adminNote.value.trim() }, a); toast("হালনাগাদ হয়েছে"); m.close(); all = await store.list("admissions"); draw(); refreshBadges(); });
      $("[data-del]", f).onclick = async () => { if (!confirmDel("এই আবেদন ও এর কাগজপত্র")) return; await store.removeAdmission(a); m.close(); all = await store.list("admissions"); draw(); refreshBadges(); };
      $("[data-stu]", f).onclick = async () => {
        if (a.status === "Admitted" && !confirm("এই আবেদন আগেই শিক্ষার্থী তালিকায় যুক্ত হয়েছে। আবার যুক্ত করবেন?")) return;
        const roll = prompt("এই শিক্ষার্থীর রোল নম্বর দিন (পরে দিতে চাইলে খালি রাখুন):"); if (roll === null) return;
        const d = studentIdAllocator(await store.list("students"))(studentFromApplication(a, roll));
        await store.add("students", { createdAt: Date.now(), ...d }); await store.updateAdmission(a.id, { status: "Admitted", studentId: d.studentId }, a);
        toast(`শিক্ষার্থী যুক্ত হয়েছে (আইডি: ${d.studentId})`); m.close(); all = await store.list("admissions"); draw(); refreshBadges();
      };
    });
  },

  // ----------------------------------------------------------------- Stipend list
  // Students marked "উপবৃত্তি পাচ্ছে" (from the admission form or the student record), class by class.
  async stipend() {
    const all = (await store.list("students")).filter(onStipend)
      .sort((a, b) => CLASS_NAMES.indexOf(a.className) - CLASS_NAMES.indexOf(b.className) || (Number(a.roll) || 0) - (Number(b.roll) || 0));
    view().innerHTML = `
      <div class="toolbar">
        <div class="search">${icon("search")}<input type="search" id="q" placeholder="নাম, রোল বা হিসাব নম্বর…"></div>
        <select id="fClass"><option value="">সকল শ্রেণি</option>${CLASS_NAMES.map(c => `<option>${c}</option>`).join("")}</select>
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="sCsv">${icon("download")}CSV রপ্তানি</button><button class="btn btn-ghost" id="sPrint">${icon("printer")}প্রিন্ট</button>
      </div>
      <p class="muted small" id="count"></p><div id="sList"></div>
      <p class="muted small">কোনো শিক্ষার্থীকে তালিকায় যোগ করতে "শিক্ষার্থী" অংশে তার তথ্য সম্পাদনা করে "উপবৃত্তি পাচ্ছে" চিহ্নিত করুন। অনলাইন আবেদনে উপবৃত্তি চিহ্নিত থাকলে শিক্ষার্থী তালিকায় যুক্ত করার সময় স্বয়ংক্রিয়ভাবে আসে।</p>`;
    const filtered = () => {
      const q = $("#q").value.trim().toLowerCase(), c = $("#fClass").value;
      return all.filter(x => (!c || x.className === c) && (!q || [x.name, x.nameEn, x.roll, x.studentId, x.stipendAccountNo, x.stipendAccountName].join(" ").toLowerCase().includes(q)));
    };
    const groups = list => CLASS_NAMES.map(c => [c, list.filter(x => x.className === c)]).filter(([, l]) => l.length);
    const table = l => `<table class="table"><thead><tr><th>রোল</th><th>শিক্ষার্থী</th><th>পিতা / মোবাইল</th><th>ব্যাংক / মোবাইল ব্যাংকিং</th><th>হিসাব নম্বর</th><th>হিসাবধারী</th></tr></thead><tbody>${l.map(x => `<tr>
      <td>${esc(bnNum(x.roll || ""))}</td><td><b>${esc(x.name)}</b>${x.group ? ` <small>(${esc(x.group)})</small>` : ""}<br><small class="muted">${esc(x.studentId || "")}</small></td>
      <td>${esc(x.fatherName || "")}<br><small>${esc(x.guardianPhone || "")}</small></td><td>${esc(bankName(x) || "—")}</td><td><code>${esc(x.stipendAccountNo || "—")}</code></td>
      <td>${esc(x.stipendAccountName || "")}${x.stipendRelation ? `<br><small class="muted">${esc(x.stipendRelation)}</small>` : ""}</td></tr>`).join("")}</tbody></table>`;
    const draw = () => {
      const f = filtered();
      $("#count").textContent = `উপবৃত্তিপ্রাপ্ত মোট ${bnNum(f.length)} জন শিক্ষার্থী`;
      $("#sList").innerHTML = f.length ? groups(f).map(([c, l]) => `<section class="stipend-class"><h3>${esc(c)} <span class="muted">(${bnNum(l.length)} জন)</span></h3><div class="table-wrap">${table(l)}</div></section>`).join("")
        : `<div class="table-empty">${emptyState("wallet", "কোনো উপবৃত্তিপ্রাপ্ত শিক্ষার্থী নেই।", "", "in-card")}</div>`;
    };
    $("#q").addEventListener("input", draw); $("#fClass").addEventListener("change", draw); draw();
    $("#sCsv").onclick = () => downloadFile(`stipend-${Date.now()}.csv`, toCSV(filtered(), [["className", x => x.className], ["group", x => x.group], ["roll", x => x.roll], ["studentId", x => x.studentId], ["name", x => x.name], ["nameEn", x => x.nameEn],
      ["fatherName", x => x.fatherName], ["motherName", x => x.motherName], ["guardianPhone", x => x.guardianPhone], ["bank", x => bankName(x)], ["accountNo", x => x.stipendAccountNo], ["accountName", x => x.stipendAccountName], ["relation", x => x.stipendRelation]]), "text/csv");
    $("#sPrint").onclick = () => {
      const f = filtered(); if (!f.length) return toast("তালিকা খালি", "err");
      const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
      w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>উপবৃত্তি তালিকা</title><style>body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;margin:16px;color:#111}h1,h2{text-align:center;margin:2px}h3{margin:18px 0 6px;break-after:avoid}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef1f7}tr{break-inside:avoid}small{color:#555}code{font-family:monospace}@page{size:A4 landscape;margin:12mm}</style></head><body>
        <h1>${esc(S.nameBn)}</h1><h2 style="font-weight:400">উপবৃত্তিপ্রাপ্ত শিক্ষার্থীদের তালিকা</h2><p style="text-align:center">মোট ${bnNum(f.length)} জন · ${fmtDate(Date.now())}</p>
        ${groups(f).map(([c, l]) => `<h3>${esc(c)} (${bnNum(l.length)} জন)</h3>${table(l)}`).join("")}
        <script>window.onload=()=>window.print()<\/script></body></html>`);
      w.document.close();
    };
  },

  // ----------------------------------------------------------------- Messages
  async messages() {
    let all = await store.list("messages");
    const draw = () => {
      view().innerHTML = all.length ? `<div class="msg-list">${all.map(m => `<div class="msg ${m.status === "New" ? "new" : ""}"><div class="msg-head"><span class="mr-av">${esc((m.name || "?").trim().charAt(0))}</span><div class="mh-t"><b>${esc(m.name)}</b><span class="muted">${esc(m.contact)}</span></div><span class="muted small mh-date">${fmtDate(m.createdAt, { dateStyle: "medium", timeStyle: "short" })}</span>${m.status === "New" ? `<span class="badge warn">নতুন</span>` : ""}</div>${m.subject ? `<h4>${esc(m.subject)}</h4>` : ""}<p class="pre">${esc(m.message)}</p><div class="btn-row">${m.status === "New" ? `<button class="btn btn-sm btn-ghost" data-read="${esc(m.id)}">${icon("check")}পড়া হয়েছে</button>` : `<span class="badge ok">পঠিত</span>`}<button class="btn btn-sm btn-ghost" data-del="${esc(m.id)}">${icon("trash")}মুছুন</button></div></div>`).join("")}</div>` : `<div class="table-empty">${emptyState("mail", "কোনো বার্তা নেই", "ওয়েবসাইটের যোগাযোগ ফরম থেকে বার্তা এলে এখানে দেখা যাবে", "in-card")}</div>`;
    };
    draw();
    view().addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.read) await store.update("messages", b.dataset.read, { status: "Read" });
      else if (b.dataset.del && confirmDel("এই বার্তা")) await store.remove("messages", b.dataset.del);
      else return;
      all = await store.list("messages"); draw(); refreshBadges();
    });
  },

  // ----------------------------------------------------------------- Subjects & marks (per class)
  async subjects() {
    S = await store.getSettings(true);
    let cls = sessionStorage.getItem("siam_subj_cls") || CLASS_NAMES[0];
    let rows = [];          // working copy for the selected class
    let dirty = false;
    view().innerHTML = `
      <div class="toolbar">
        <select id="sCls" aria-label="শ্রেণি">${CLASS_NAMES.map(c => `<option value="${esc(c)}" ${c === cls ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="sCopy">${icon("download")}অন্য শ্রেণি থেকে কপি</button>
        <button class="btn btn-ghost" id="sDefault">${icon("list")}ডিফল্ট তালিকা যোগ</button>
        <button class="btn btn-primary" id="sAdd">${icon("plus")}নতুন বিষয়</button>
      </div>
      <p class="muted small">প্রতিটি শ্রেণির বিষয়, বিষয় কোড, পূর্ণমান ও পাস নম্বর এখানে ঠিক করুন। ফলাফল এন্ট্রি, CSV আমদানি, মার্কশিট ও ওয়েবসাইটের একাডেমিক পাতায় এই তালিকা ব্যবহৃত হবে। পাস নম্বরের কম পেলে সেই বিষয়ে F হবে। <b>বিভাগ</b> "সবার জন্য" হলে সব শিক্ষার্থীর, নইলে শুধু সেই বিভাগের শিক্ষার্থীর ফলাফলে বিষয়টি আসবে।</p>
      <form id="subjForm" novalidate>
        <div class="table-wrap"><table class="table subj-admin"><thead><tr><th class="w-ord">ক্রম</th><th class="w-code">বিষয় কোড</th><th>বিষয়ের নাম (বাংলা) *</th><th>Subject name (English)</th><th class="w-num">পূর্ণমান</th><th class="w-num">পাস নম্বর</th><th class="w-grp">বিভাগ</th><th class="act"></th></tr></thead><tbody id="sRows"></tbody></table></div>
        <p class="muted small" id="sCount"></p>
        <div class="sticky-save"><span class="dirty-note" id="sDirty" hidden>অসংরক্ষিত পরিবর্তন আছে</span><button class="btn btn-primary btn-lg" type="submit">${icon("check")}সংরক্ষণ করুন</button></div>
      </form>`;
    const tb = $("#sRows");
    const groupSel = g => `<select data-k="group"><option value="" ${!g ? "selected" : ""}>সবার জন্য</option>${GROUPS.map(x => `<option value="${esc(x)}" ${g === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
    const rowHtml = (r, i) => `<tr data-i="${i}">
      <td class="w-ord">${bnNum(i + 1)}</td>
      <td class="w-code"><input data-k="code" value="${esc(r.code)}" placeholder="যেমন: 101" maxlength="12"></td>
      <td><input data-k="name" value="${esc(r.name)}" required maxlength="80"></td>
      <td><input data-k="nameEn" value="${esc(r.nameEn)}" maxlength="80" placeholder="optional"></td>
      <td class="w-num"><input data-k="full" type="number" min="1" max="1000" value="${esc(r.full)}" required></td>
      <td class="w-num"><input data-k="pass" type="number" min="0" max="1000" value="${esc(r.pass)}" required></td>
      <td class="w-grp">${groupSel(r.group)}</td>
      <td class="act"><button type="button" class="icon-btn" data-up="${i}" title="ওপরে" ${i === 0 ? "disabled" : ""}>${icon("arrowRight", "rot-up")}</button><button type="button" class="icon-btn" data-down="${i}" title="নিচে" ${i === rows.length - 1 ? "disabled" : ""}>${icon("arrowRight", "rot-down")}</button><button type="button" class="icon-btn danger" data-del="${i}" title="মুছুন">${icon("trash")}</button></td></tr>`;
    const draw = () => {
      tb.innerHTML = rows.length ? rows.map(rowHtml).join("") : `<tr><td colspan="8"><div class="empty">এই শ্রেণিতে কোনো বিষয় নেই। "নতুন বিষয়" বাটনে ক্লিক করে যোগ করুন।</div></td></tr>`;
      const fullSum = rows.reduce((a, r) => a + (Number(r.full) || 0), 0);
      $("#sCount").textContent = `${cls}: মোট ${bnNum(rows.length)}টি বিষয় · মোট পূর্ণমান ${bnNum(fullSum)}`;
      $("#sDirty").hidden = !dirty;
    };
    // keep the working copy in sync with the inputs
    const readRows = () => { $$("tr[data-i]", tb).forEach(tr => { const r = rows[tr.dataset.i]; $$("[data-k]", tr).forEach(el => { r[el.dataset.k] = el.value; }); }); };
    const load = () => { rows = subjectsFor(S, cls).map(s => ({ ...s })); dirty = false; draw(); };
    load();

    tb.addEventListener("input", e => {
      dirty = true; $("#sDirty").hidden = false;
      // when full marks change and pass marks were the default, keep pass at 33%
      if (e.target.dataset.k === "full") {
        const tr = e.target.closest("tr"), r = rows[tr.dataset.i], passEl = $('[data-k="pass"]', tr);
        if (Number(passEl.value) === defaultPass(r.full)) passEl.value = defaultPass(e.target.value);
        r.full = e.target.value;
      }
    });
    tb.addEventListener("change", () => { dirty = true; $("#sDirty").hidden = false; });
    tb.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      readRows();
      const swap = (a, c) => { [rows[a], rows[c]] = [rows[c], rows[a]]; };
      if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
      else if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
      else if (b.dataset.del) { if (!confirm(`"${rows[+b.dataset.del].name || "এই বিষয়"}" তালিকা থেকে সরাবেন?`)) return; rows.splice(+b.dataset.del, 1); }
      else return;
      dirty = true; draw();
    });
    $("#sAdd").onclick = () => { readRows(); rows.push({ code: "", name: "", nameEn: "", full: 100, pass: defaultPass(100), group: "" }); dirty = true; draw(); $$('[data-k="code"]', tb).pop()?.focus(); };
    $("#sDefault").onclick = () => {
      readRows();
      const have = new Set(rows.map(r => r.name.trim()));
      const add = (DEFAULT_SUBJECTS[cls] || []).map(normSubject).filter(s => !have.has(s.name));
      if (!add.length) return toast("ডিফল্ট তালিকার সব বিষয় আগে থেকেই আছে");
      rows.push(...add); dirty = true; draw(); toast(`${bnNum(add.length)}টি বিষয় যোগ হয়েছে — সংরক্ষণ করতে ভুলবেন না`);
    };
    $("#sCopy").onclick = () => {
      const m = modal(`<h2 class="modal-title">অন্য শ্রেণি থেকে বিষয় কপি</h2><p class="muted">নির্বাচিত শ্রেণির সব বিষয় (কোড, নম্বরসহ) <b>${esc(cls)}</b>-এ কপি হবে।</p>
        <form class="form-grid"><label class="full">কোন শ্রেণি থেকে<select name="from">${CLASS_NAMES.filter(c => c !== cls).map(c => `<option value="${esc(c)}">${esc(c)} (${bnNum(subjectsFor(S, c).length)}টি বিষয়)</option>`).join("")}</select></label>
        <label class="check full"><input type="checkbox" name="replace" checked> বর্তমান তালিকা মুছে প্রতিস্থাপন করুন</label>
        <div class="full form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-primary">কপি করুন</button></div></form>`);
      const f = $("form", m.el); $("[data-cancel]", f).onclick = m.close;
      f.addEventListener("submit", e => {
        e.preventDefault(); readRows();
        const src = subjectsFor(S, f.from.value).map(s => ({ ...s }));
        rows = f.replace.checked ? src : rows.concat(src.filter(s => !rows.some(r => r.name.trim() === s.name)));
        dirty = true; draw(); m.close(); toast("কপি হয়েছে — সংরক্ষণ করতে ভুলবেন না");
      });
    };
    $("#sCls").addEventListener("change", e => {
      readRows();
      if (dirty && !confirm("এই শ্রেণির অসংরক্ষিত পরিবর্তন বাদ দিয়ে অন্য শ্রেণিতে যাবেন?")) { e.target.value = cls; return; }
      cls = e.target.value; sessionStorage.setItem("siam_subj_cls", cls); load();
    });

    $("#subjForm").addEventListener("submit", async e => {
      e.preventDefault(); readRows();
      const toNum = v => Number(String(v).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)));
      const clean = rows.map(r => ({ code: String(r.code).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)).trim(), name: String(r.name).trim(), nameEn: String(r.nameEn).trim(), full: toNum(r.full), pass: toNum(r.pass), group: r.group || "" }));
      const bad = clean.findIndex(r => !r.name || !(r.full > 0) || isNaN(r.pass) || r.pass < 0 || r.pass > r.full);
      if (bad >= 0) {
        const tr = $$("tr[data-i]", tb)[bad]; tr?.classList.add("row-err"); tr?.scrollIntoView({ block: "center" });
        return toast(`ক্রম ${bnNum(bad + 1)}: বিষয়ের নাম দিন, পূর্ণমান ০-এর বেশি এবং পাস নম্বর ০ থেকে পূর্ণমানের মধ্যে হতে হবে`, "err");
      }
      const names = clean.map(r => r.name), codes = clean.map(r => r.code).filter(Boolean);
      const dupName = names.find((n, i) => names.indexOf(n) !== i), dupCode = codes.find((c, i) => codes.indexOf(c) !== i);
      if (dupName) return toast(`"${dupName}" বিষয়টি দুবার আছে`, "err");
      if (dupCode) return toast(`বিষয় কোড ${dupCode} দুবার ব্যবহার হয়েছে`, "err");
      const all = {};
      // keep every class's list explicit once the admin starts managing subjects
      for (const c of CLASS_NAMES) all[c] = c === cls ? clean : subjectsFor(S, c);
      try { await store.saveSettings({ subjects: all }); S = await store.getSettings(true); rows = clean.map(r => ({ ...r })); dirty = false; draw(); toast(`${cls}-এর বিষয় তালিকা সংরক্ষিত হয়েছে`); }
      catch (err) { toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); }
    });
  },

  // ----------------------------------------------------------------- Settings
  async settings() {
    S = await store.getSettings(true);
    const F = [
      ["প্রতিষ্ঠানের তথ্য", [
        { name: "nameBn", label: "প্রতিষ্ঠানের নাম (বাংলা)", required: true }, { name: "nameEn", label: "প্রতিষ্ঠানের নাম (English)", required: true },
        { name: "slogan", label: "স্লোগান" }, { name: "estd", label: "প্রতিষ্ঠার সাল" }, { name: "eiin", label: "EIIN নম্বর" }, { name: "madrasaCode", label: "মাদ্রাসা কোড" },
        { name: "logo", label: "প্রতিষ্ঠানের লোগো", type: "file", accept: "image/*", full: true, help: "বর্গাকার ছবি (PNG/JPG)। স্বচ্ছ ব্যাকগ্রাউন্ডের PNG হলে সবচেয়ে ভালো। না দিলে ডিফল্ট লোগো থাকবে। হেডার, ফুটার, মার্কশিট ও সনদে বসবে।" },
        { name: "address", label: "ঠিকানা", full: true }, { name: "phone", label: "ফোন" }, { name: "email", label: "ইমেইল", type: "email" },
        { name: "facebook", label: "Facebook পেজ লিংক", type: "url" }, { name: "youtube", label: "YouTube লিংক", type: "url" },
        { name: "mapEmbed", label: "Google Map embed লিংক", full: true, help: "Google Maps → Share → Embed a map → src=\"…\" অংশের লিংকটি দিন (https://www.google.com/maps/embed?...)" }
      ]],
      ["অধ্যক্ষ ও পরিচিতি", [
        { name: "principalName", label: "অধ্যক্ষের নাম" }, { name: "principalTitle", label: "পদবি" },
        { name: "principalPhoto", label: "অধ্যক্ষের ছবি", type: "file", accept: "image/*", full: true },
        { name: "principalMessage", label: "অধ্যক্ষের বাণী", type: "textarea", full: true, rows: 5 },
        { name: "about", label: "প্রতিষ্ঠান পরিচিতি (সংক্ষেপে)", type: "textarea", full: true, rows: 3 },
        { name: "history", label: "ইতিহাস", type: "textarea", full: true, rows: 5 },
        { name: "mission", label: "লক্ষ্য", type: "textarea", rows: 3 }, { name: "vision", label: "উদ্দেশ্য", type: "textarea", rows: 3 }
      ]],
      ["প্রথম পাতার পরিসংখ্যান ও স্ক্রলিং বার্তা", [
        { name: "statStudents", label: "মোট শিক্ষার্থী (যেমন: ৬৫০+)" }, { name: "statTeachers", label: "মোট শিক্ষক" }, { name: "statPass", label: "পাসের হার (যেমন: ৯৮%)" },
        { name: "noticeTicker", label: "স্ক্রলিং বার্তা (ঐচ্ছিক)", full: true }
      ]],
      ["ভর্তি", [
        { name: "admissionOpen", label: "অনলাইন ভর্তি আবেদন চালু", type: "checkbox" }, { name: "admissionSession", label: "শিক্ষাবর্ষ" },
        { name: "admissionLastDate", label: "আবেদনের শেষ তারিখ", type: "date" },
        { name: "admissionInfo", label: "ভর্তি তথ্য ও প্রয়োজনীয় কাগজপত্র", type: "textarea", full: true, rows: 5 }
      ]],
      ["ইংরেজি সংস্করণ (দর্শক English বাছলে যা দেখাবে)", [
        { name: "sloganEn", label: "Slogan (English)", help: "খালি রাখলে ডিফল্ট ইংরেজি লেখা দেখাবে (যদি বাংলা লেখা পরিবর্তন না করে থাকেন)" },
        { name: "addressEn", label: "Address (English)", full: true },
        { name: "principalNameEn", label: "Principal's name (English)" }, { name: "principalTitleEn", label: "Principal's title (English)" },
        { name: "principalMessageEn", label: "Principal's message (English)", type: "textarea", full: true, rows: 4 },
        { name: "aboutEn", label: "About the institution (English)", type: "textarea", full: true, rows: 3 },
        { name: "historyEn", label: "History (English)", type: "textarea", full: true, rows: 4 },
        { name: "missionEn", label: "Mission (English)", type: "textarea", rows: 3 }, { name: "visionEn", label: "Vision (English)", type: "textarea", rows: 3 },
        { name: "admissionInfoEn", label: "Admission information (English)", type: "textarea", full: true, rows: 4 },
        { name: "noticeTickerEn", label: "Scrolling message (English)", full: true }
      ]]
    ];
    const all = F.flatMap(g => g[1]);
    const reqPanel = `<section class="panel"><h3>ভর্তি আবেদন ফরম — বাধ্যতামূলক ঘর</h3>
        <p class="muted small">টিক দেওয়া ঘরগুলো পূরণ না করলে আবেদন জমা দেওয়া যাবে না (ফরমে <b>*</b> চিহ্ন দেখাবে)। টিক না থাকলে ঘরটি ঐচ্ছিক। শিক্ষার্থীর নাম, ভর্তিচ্ছু শ্রেণি ও অভিভাবকের মোবাইল নম্বর সবসময় বাধ্যতামূলক।</p>
        <div class="req-grid">${(() => { const R = admRequired(S); return ADM_REQ_FIELDS.map(([k, l]) => `<label class="check"><input type="checkbox" data-req="${k}" ${R[k] ? "checked" : ""}> ${l}</label>`).join(""); })()}</div></section>`;
    const sup = USER.isSuper || store.MODE !== "api";
    const roleLbl = r => r === "admin" ? `<span class="badge ok">প্রধান অ্যাডমিন</span>` : `<span class="badge">স্টাফ</span>`;
    view().innerHTML = (sup ? "" : `<section class="panel"><p class="muted">আপনি স্টাফ হিসেবে লগইন করেছেন। প্রতিষ্ঠানের সেটিংস, বিষয়/ফি হার, ব্যবহারকারী ও ব্যাকআপ পুনরুদ্ধার শুধু প্রধান অ্যাডমিন পরিবর্তন করতে পারেন। নিচে নিজের পাসওয়ার্ড ও দুই-ধাপের লগইন ঠিক করতে পারবেন।</p></section>`) + `${sup ? `<form id="setForm" class="settings">
      ${F.map(([t, fs]) => `<section class="panel"><h3>${t}</h3><div class="form-grid">${fs.map(f => fieldHtml(f, S)).join("")}</div></section>` + (t === "ভর্তি" ? reqPanel : "")).join("")}
      <section class="panel"><h3>শ্রেণিভিত্তিক বিষয়সমূহ</h3><p class="muted small">বিষয়, বিষয় কোড, পূর্ণমান ও পাস নম্বর এখন আলাদা পাতায়: <a class="link" href="#subjects">বিষয় ও নম্বর ${icon("arrowRight", "sm")}</a></p></section>
      <div class="sticky-save"><button class="btn btn-primary btn-lg" type="submit">${icon("check")}সেটিংস সংরক্ষণ করুন</button></div></form>` : ""}
      ${store.MODE === "firebase"
        ? `<section class="panel"><h3>অ্যাডমিন অ্যাকাউন্ট</h3><p>লগইন: <b>${esc(USER.email)}</b>। নতুন অ্যাডমিন যোগ করতে Firebase Console → Authentication → Add user, তারপর তার UID দিয়ে Firestore-এ <code>users/{UID}</code> ডকুমেন্টে <code>role: "admin"</code> যোগ করুন।</p></section>`
        : ""}
      ${`<section class="panel"><h3>আমার পাসওয়ার্ড পরিবর্তন</h3><form id="pwForm" class="form-grid">
            <label>বর্তমান পাসওয়ার্ড<input type="password" name="current" required autocomplete="current-password"></label>
            <label>নতুন পাসওয়ার্ড<input type="password" name="pw" required minlength="8" autocomplete="new-password"></label>
            <div class="full form-actions"><button class="btn btn-primary">পাসওয়ার্ড পরিবর্তন</button></div></form></section>`}
      ${store.MODE === "api" ? `<section class="panel" id="totpPanel"><h3>দুই-ধাপের লগইন (2FA)</h3><div id="totpBody"></div></section>` : ""}
      ${store.MODE === "api" && sup ? `<section class="panel"><h3>অ্যাডমিন ব্যবহারকারী</h3><p class="muted small">যাঁরা অ্যাডমিন পোর্টালে লগইন করতে পারবেন। প্রত্যেকের আলাদা অ্যাকাউন্ট দিন। <b>প্রধান অ্যাডমিন</b> সব কিছু করতে পারেন; <b>স্টাফ</b> দৈনন্দিন কাজ (নোটিশ, ফলাফল, ভর্তি, শিক্ষার্থী, ফি ইত্যাদি) করতে পারেন, কিন্তু সেটিংস, ব্যবহারকারী, ব্যাকআপ পুনরুদ্ধার ও অ্যাক্টিভিটি লগ দেখতে পারেন না।</p><div class="table-wrap" id="userTbl"><div class="loading">লোড হচ্ছে…</div></div>
          <h4 style="margin-top:18px">নতুন অ্যাডমিন যোগ করুন</h4><form id="userForm" class="form-grid">
            <label>নাম<input name="name" maxlength="120"></label>
            <label>ইউজারনেম *<input name="username" required pattern="[A-Za-z0-9._@\\-]{3,60}" title="ইংরেজি অক্ষর, সংখ্যা, . _ - @ (৩–৬০ অক্ষর)" autocapitalize="none"></label>
            <label>পাসওয়ার্ড * <small class="help">কমপক্ষে ৮ অক্ষর</small><input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
            <label>ভূমিকা<select name="role"><option value="staff">স্টাফ</option><option value="admin">প্রধান অ্যাডমিন</option></select></label>
            <div class="form-actions" style="align-self:end"><button class="btn btn-primary">${icon("plus")}যোগ করুন</button></div></form></section>` : ""}`;
    const form = $("#setForm");
    if (form) bindFileFields(form, "settings");
    form?.addEventListener("submit", async e => {
      e.preventDefault(); if (!form.reportValidity()) return;
      const d = readForm(form, all);
      d.admissionRequired = Object.fromEntries($$("[data-req]", form).map(c => [c.dataset.req, c.checked]));
      try { await store.saveSettings(d); S = await store.getSettings(true); toast("সেটিংস সংরক্ষিত হয়েছে"); } catch (err) { toast(err.message, "err"); }
    });
    $("#pwForm")?.addEventListener("submit", async e => { e.preventDefault(); const f = e.target; try { await store.changePassword(f.current.value, f.pw.value); f.reset(); toast("পাসওয়ার্ড পরিবর্তন হয়েছে"); } catch (err) { toast(err.message, "err"); } });
    if (store.MODE === "api") drawTotp();
    if (store.MODE === "api" && sup) {
      const drawUsers = async () => {
        const list = await store.users.list();
        $("#userTbl").innerHTML = `<table class="table"><thead><tr><th>নাম</th><th>ইউজারনেম</th><th>ভূমিকা</th><th>2FA</th><th>যোগ করা হয়েছে</th><th class="act"></th></tr></thead><tbody>${list.map(u => `<tr><td>${esc(u.name || "—")}</td><td><code>${esc(u.username)}</code>${u.username === USER.email ? ` <span class="badge ok">আপনি</span>` : ""}</td><td>${roleLbl(u.role)}</td><td>${Number(u.totp) ? `<span class="badge ok">চালু</span>` : `<span class="muted">—</span>`}</td><td>${fmtDate(Number(u.created_at))}</td><td class="act">${u.username === USER.email ? "" : `<button class="btn btn-sm btn-ghost" data-role="${u.id}" data-to="${u.role === "admin" ? "staff" : "admin"}">${u.role === "admin" ? "স্টাফ করুন" : "প্রধান অ্যাডমিন করুন"}</button> <button class="btn btn-sm btn-ghost" data-reset="${u.id}">পাসওয়ার্ড রিসেট</button> <button class="icon-btn danger" data-udel="${u.id}" title="মুছুন">${icon("trash")}</button>`}</td></tr>`).join("")}</tbody></table>`;
      };
      await drawUsers();
      $("#userTbl").addEventListener("click", async e => {
        const b = e.target.closest("button"); if (!b) return;
        try {
          if (b.dataset.udel && confirmDel("এই অ্যাডমিন অ্যাকাউন্ট")) { await store.users.remove(Number(b.dataset.udel)); toast("মুছে ফেলা হয়েছে"); }
          if (b.dataset.reset) { const pw = prompt("নতুন পাসওয়ার্ড দিন (কমপক্ষে ৮ অক্ষর)। রিসেট করলে তাঁর দুই-ধাপের লগইনও বন্ধ হবে:"); if (!pw) return; await store.users.resetPassword(Number(b.dataset.reset), pw); toast("পাসওয়ার্ড রিসেট হয়েছে"); }
          if (b.dataset.role) { await store.users.setRole(Number(b.dataset.role), b.dataset.to); toast("ভূমিকা পরিবর্তন হয়েছে"); }
          await drawUsers();
        } catch (err) { toast(err.message, "err"); }
      });
      $("#userForm").addEventListener("submit", async e => {
        e.preventDefault(); const f = e.target;
        try { await store.users.add(f.username.value.trim(), f.password.value, f.name.value.trim(), f.role.value); f.reset(); toast("অ্যাডমিন যোগ হয়েছে"); await drawUsers(); } catch (err) { toast(err.message, "err"); }
      });
    }
  },

  // ----------------------------------------------------------------- Backup
  async backup() {
    view().innerHTML = `
      <section class="panel"><h3>ব্যাকআপ ডাউনলোড</h3><p>সকল তথ্য (নোটিশ, ফলাফল, শিক্ষার্থী, ভর্তি আবেদন, সেটিংস ইত্যাদি) একটি JSON ফাইলে ডাউনলোড করুন। নিয়মিত ব্যাকআপ রাখুন।</p><button class="btn btn-primary" id="bExp">ব্যাকআপ ডাউনলোড</button></section>
      ${USER.isSuper || store.MODE !== "api" ? `<section class="panel"><h3>ব্যাকআপ থেকে পুনরুদ্ধার</h3><p>পূর্বে ডাউনলোড করা ব্যাকআপ ফাইল থেকে তথ্য ফিরিয়ে আনুন। একই আইডির তথ্য প্রতিস্থাপিত হবে। Firebase থেকে নিজস্ব সার্ভারে (PHP হোস্টিং) তথ্য স্থানান্তরের জন্যও এটি ব্যবহার করা যায়।</p><input type="file" id="bFile" accept=".json,application/json"> <button class="btn btn-ghost" id="bImp">পুনরুদ্ধার করুন</button></section>` : `<section class="panel"><p class="muted">ব্যাকআপ থেকে পুনরুদ্ধার শুধু প্রধান অ্যাডমিন করতে পারেন।</p></section>`}
`;
    $("#bExp").onclick = async () => { const d = await store.exportAll(); downloadFile(`madrasha-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 1), "application/json"); };
    if ($("#bImp")) $("#bImp").onclick = async () => {
      const f = $("#bFile").files[0]; if (!f) return toast("ফাইল বাছাই করুন", "err");
      if (!confirm("ব্যাকআপ থেকে তথ্য পুনরুদ্ধার করবেন?")) return;
      try { const n = await store.importAll(JSON.parse(await f.text())); toast(`${bnNum(n)}টি রেকর্ড পুনরুদ্ধার হয়েছে`); } catch (err) { toast("ব্যর্থ: " + err.message, "err"); }
    };
  },

  // ----------------------------------------------------------------- Activity log (main admin)
  async activity() {
    const ACT = {
      login: ["লগইন সফল", "ok"], login_failed: ["ভুল লগইন চেষ্টা", "no"], setup: ["অ্যাকাউন্ট সেটআপ/পুনরুদ্ধার", "warn"],
      create: ["যোগ", "ok"], edit: ["পরিবর্তন", ""], delete: ["মুছে ফেলা", "no"], bulk_save: ["একসাথে সংরক্ষণ", ""],
      upload: ["ফাইল আপলোড", ""], delete_file: ["ফাইল মুছে ফেলা", "no"], public_admission: ["অনলাইন ভর্তি আবেদন", "ok"], spam_blocked: ["স্প্যাম আটকানো", "warn"],
      password_change: ["নিজের পাসওয়ার্ড পরিবর্তন", "warn"], password_reset: ["পাসওয়ার্ড রিসেট", "warn"],
      user_add: ["ব্যবহারকারী যোগ", "warn"], user_delete: ["ব্যবহারকারী মুছে ফেলা", "no"], user_role: ["ভূমিকা পরিবর্তন", "warn"],
      totp_on: ["2FA চালু", "ok"], totp_off: ["2FA বন্ধ", "warn"], portal_reset: ["পোর্টাল পাসওয়ার্ড রিসেট", "warn"], portal_disable: ["পোর্টাল বন্ধ", "warn"]
    };
    const sec = Object.fromEntries(SECTIONS.map(([k, , t]) => [k, t]));
    const colLbl = c => c ? esc(String(c).split(",").map(x => sec[x] || x).join(", ")) : "";
    let rows = [], more = true;
    view().innerHTML = `<section class="panel"><p class="muted small">কে, কখন, কী করেছেন — শেষ এক বছরের তথ্য রাখা হয়। সন্দেহজনক কিছু দেখলে সংশ্লিষ্ট অ্যাকাউন্টের পাসওয়ার্ড রিসেট করুন।</p>
      <div class="form-grid" style="margin-bottom:12px"><label>খুঁজুন<input id="actQ" placeholder="ইউজারনেম, কাজ বা বিষয়"></label></div>
      <div class="table-wrap" id="actTbl"><div class="loading">লোড হচ্ছে…</div></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn btn-ghost" id="actMore" hidden>আরও দেখুন</button></div></section>`;
    const draw = () => {
      const q = $("#actQ").value.trim().toLowerCase();
      const list = rows.filter(r => !q || [r.username, r.action, (ACT[r.action] || [])[0], r.col, r.doc, r.info].join(" ").toLowerCase().includes(q));
      $("#actTbl").innerHTML = list.length ? `<table class="table"><thead><tr><th>সময়</th><th>ব্যবহারকারী</th><th>কাজ</th><th>বিষয়</th><th>বিস্তারিত</th><th>IP</th></tr></thead><tbody>${list.map(r => {
        const a = ACT[r.action] || [r.action, ""];
        return `<tr><td><small>${esc(new Date(Number(r.at)).toLocaleString("bn-BD"))}</small></td><td>${r.username ? `<code>${esc(r.username)}</code>` : `<span class="muted">দর্শক</span>`}</td><td><span class="badge ${a[1]}">${esc(a[0])}</span></td><td>${colLbl(r.col)}${r.doc ? `<br><small class="muted">${esc(r.doc)}</small>` : ""}</td><td><small>${esc(r.info || "")}</small></td><td><small class="muted">${esc(r.ip || "")}</small></td></tr>`;
      }).join("")}</tbody></table>` : `<div class="empty">কোনো তথ্য নেই</div>`;
      $("#actMore").hidden = !more;
    };
    const load = async () => {
      const got = await store.auditLog(rows.length ? rows[rows.length - 1].id : 0) || [];
      rows = rows.concat(got); more = got.length >= 300; draw();
    };
    $("#actQ").addEventListener("input", draw);
    $("#actMore").onclick = () => load().catch(err => toast(err.message, "err"));
    await load();
  }
};

// ===================================================================== Two-step login (own server)
async function drawTotp() {
  const box = $("#totpBody"); if (!box) return;
  if (USER.totp) {
    box.innerHTML = `<p><span class="badge ok">চালু আছে</span> লগইনের সময় পাসওয়ার্ডের পরে মোবাইলের Authenticator অ্যাপের ৬ সংখ্যার কোড লাগে।</p>
      <form id="totpOff" class="form-grid"><label>বন্ধ করতে পাসওয়ার্ড দিন<input type="password" name="password" required autocomplete="current-password"></label>
      <div class="form-actions" style="align-self:end"><button class="btn btn-ghost">দুই-ধাপের লগইন বন্ধ করুন</button></div></form>`;
    $("#totpOff").addEventListener("submit", async e => {
      e.preventDefault();
      try { await store.totp.disable(e.target.password.value); USER.totp = false; toast("দুই-ধাপের লগইন বন্ধ হয়েছে"); drawTotp(); } catch (err) { toast(err.message, "err"); }
    });
    return;
  }
  box.innerHTML = `<p class="muted small">চালু করলে কেউ পাসওয়ার্ড জেনে গেলেও আপনার মোবাইল ছাড়া লগইন করতে পারবে না। মোবাইলে <b>Google Authenticator</b> বা <b>Microsoft Authenticator</b> অ্যাপ লাগবে। মোবাইল হারালে প্রধান অ্যাডমিন পাসওয়ার্ড রিসেট করে দিলে এটি বন্ধ হয়ে যাবে।</p>
    <button class="btn btn-primary" id="totpStart">চালু করুন</button>`;
  $("#totpStart").onclick = async () => {
    try {
      const r = await store.totp.begin();
      const key = r.secret.replace(/(.{4})/g, "$1 ").trim();
      box.innerHTML = `<ol class="small" style="padding-inline-start:20px;line-height:1.8">
          <li>মোবাইলে Authenticator অ্যাপ খুলে <b>+</b> → <b>Enter a setup key</b> (সেটআপ কী লিখুন) বাছুন।</li>
          <li>Account name: <code>${esc(USER.email)}</code>, Key: <code style="user-select:all;word-break:break-all">${esc(key)}</code> (Time based)।<br><a class="link" href="${esc(r.uri)}">এই মোবাইলেই অ্যাপ থাকলে এখানে চাপুন</a></li>
          <li>অ্যাপে যে ৬ সংখ্যার কোড দেখাচ্ছে সেটি নিচে লিখুন।</li></ol>
        <form id="totpOn" class="form-grid"><label>৬ সংখ্যার কোড<input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9০-৯ ]{6,7}" maxlength="7"></label>
        <div class="form-actions" style="align-self:end"><button class="btn btn-primary">যাচাই করে চালু করুন</button></div></form>`;
      $("#totpOn").addEventListener("submit", async e => {
        e.preventDefault();
        try { await store.totp.enable(e.target.code.value); USER.totp = true; toast("দুই-ধাপের লগইন চালু হয়েছে"); drawTotp(); } catch (err) { toast(err.message, "err"); }
      });
    } catch (err) { toast(err.message, "err"); }
  };
}

// ===================================================================== Results editor
const toResultRows = (cls, group) => subjectsFor(S, cls, group).map(s => ({ code: s.code, subject: s.name, subjectEn: s.nameEn, full: s.full, pass: s.pass, marks: "" }));

function editResult(rec, combo, done) {
  const base = rec || { ...combo, roll: "", studentName: "", fatherName: "", group: "", remarks: "", published: false, subjects: toResultRows(combo.className) };
  const m = modal(`<h2 class="modal-title">${rec ? "ফলাফল সম্পাদনা" : "নতুন ফলাফল"}</h2>
    <form class="res-form">
      <div class="form-grid four">
        <label>সাল<select name="year">${YEARS.map(y => `<option ${String(base.year) === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
        <label>পরীক্ষা<select name="exam">${EXAMS.map(y => `<option ${base.exam === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
        <label>শ্রেণি<select name="className">${CLASS_NAMES.map(y => `<option ${base.className === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
        <label>বিভাগ<select name="group"><option value="">—</option>${GROUPS.map(g => `<option ${base.group === g ? "selected" : ""}>${g}</option>`).join("")}</select></label>
        <label>রোল *<input name="roll" required value="${esc(base.roll)}" inputmode="numeric"></label>
        <label>শিক্ষার্থীর নাম *<input name="studentName" required value="${esc(base.studentName)}"></label>
        <label>পিতার নাম<input name="fatherName" value="${esc(base.fatherName || "")}"></label>
        <label>মন্তব্য<input name="remarks" value="${esc(base.remarks || "")}"></label>
      </div>
      <p class="muted small" id="stuHint">রোল লিখলে শিক্ষার্থী তালিকা থেকে নাম স্বয়ংক্রিয়ভাবে আসবে। অনুপস্থিত হলে নম্বরের ঘরে <b>AB</b> লিখুন।</p>
      <div class="table-wrap"><table class="table subj-table"><thead><tr><th style="width:90px">কোড</th><th>বিষয়</th><th style="width:90px">পূর্ণমান</th><th style="width:90px">পাস নম্বর</th><th style="width:120px">প্রাপ্ত নম্বর</th><th style="width:64px">গ্রেড</th><th style="width:44px"></th></tr></thead><tbody id="subRows"></tbody></table></div>
      <div class="btn-row"><button type="button" class="btn btn-sm btn-ghost" id="addSub">+ বিষয় যোগ</button><button type="button" class="btn btn-sm btn-ghost" id="loadSub">শ্রেণির বিষয় তালিকা লোড</button></div>
      <div class="live-sum" id="liveSum"></div>
      <label class="check"><input type="checkbox" name="published" ${base.published ? "checked" : ""}> ওয়েবসাইটে প্রকাশ করুন</label>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-primary" type="submit">সংরক্ষণ করুন</button></div>
    </form>`, { wide: true });
  const f = $("form", m.el), tb = $("#subRows", f);
  const rowHtml = s => { const full = s.full || 100; const pass = s.pass === "" || s.pass == null ? defaultPass(full) : s.pass;
    return `<tr data-en="${esc(s.subjectEn || "")}"><td><input data-k="code" value="${esc(s.code || "")}"></td><td><input data-k="subject" value="${esc(s.subject)}" required></td><td><input data-k="full" type="number" min="1" value="${esc(full)}"></td><td><input data-k="pass" type="number" min="0" value="${esc(pass)}"></td><td><input data-k="marks" value="${esc(s.marks)}" placeholder="০–${bnNum(full)} / AB"></td><td class="g"></td><td><button type="button" class="icon-btn" data-rm title="সরান">${icon("x")}</button></td></tr>`; };
  const setRows = list => { tb.innerHTML = list.map(rowHtml).join(""); calc(); };
  const read = () => $$("tr", tb).map(tr => ({ code: $('[data-k="code"]', tr).value.trim().replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)), subject: $('[data-k="subject"]', tr).value.trim(), subjectEn: tr.dataset.en || "", full: Number($('[data-k="full"]', tr).value) || 100, pass: $('[data-k="pass"]', tr).value === "" ? defaultPass(Number($('[data-k="full"]', tr).value) || 100) : Number($('[data-k="pass"]', tr).value), marks: (v => v === "" ? "" : /^ab$/i.test(v) ? "AB" : Number(v.replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d))))($('[data-k="marks"]', tr).value.trim()) })).filter(s => s.subject);
  function calc() {
    const subs = read(), c = computeResult(subs.map(s => ({ ...s, marks: s.marks === "" ? 0 : s.marks })));
    $$("tr", tb).forEach((tr, i) => { const r = c.rows[i]; $(".g", tr).innerHTML = r ? `<span class="badge ${r.grade === "F" ? "no" : "ok"}">${r.grade}</span>` : ""; });
    $("#liveSum", f).innerHTML = `মোট: <b>${bnNum(c.total)}/${bnNum(c.fullTotal)}</b> · জিপিএ: <b>${c.gpa.toFixed(2)}</b> · গ্রেড: <b>${c.grade}</b> · ${c.passed ? "<b class='ok'>উত্তীর্ণ</b>" : "<b class='no'>অনুত্তীর্ণ</b>"}`;
  }
  setRows(base.subjects);
  tb.addEventListener("input", calc);
  tb.addEventListener("click", e => { if (e.target.closest("[data-rm]")) { e.target.closest("tr").remove(); calc(); } });
  $("#addSub", f).onclick = () => { tb.insertAdjacentHTML("beforeend", rowHtml({ code: "", subject: "", full: 100, marks: "" })); };
  const reloadSubjects = () => setRows(toResultRows(f.elements.className.value, f.group.value));
  $("#loadSub", f).onclick = () => { if (!read().some(s => s.marks !== "") || confirm("বর্তমান বিষয় ও নম্বর মুছে যাবে। চালিয়ে যাবেন?")) reloadSubjects(); };
  // a new result follows the class/group's subject list until marks are typed in
  [f.elements.className, f.group].forEach(el => el.addEventListener("change", () => { if (!rec && !read().some(s => s.marks !== "")) reloadSubjects(); }));
  $("[data-cancel]", f).onclick = m.close;
  f.roll.addEventListener("change", async () => {
    if (f.studentName.value) return;
    try {
      const s = (await store.list("students", { where: { className: f.elements.className.value } })).find(x => String(x.roll) === f.roll.value.trim());
      if (s) { f.studentName.value = s.name; f.fatherName.value = s.fatherName || ""; if (s.group) f.group.value = s.group; $("#stuHint", f).textContent = "শিক্ষার্থী তালিকা থেকে তথ্য নেওয়া হয়েছে"; }
    } catch { }
  });
  f.addEventListener("submit", async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const subjects = read();
    if (!subjects.length) return toast("কমপক্ষে একটি বিষয় দিন", "err");
    const bad = subjects.find(s => s.marks !== "AB" && s.marks !== "" && (isNaN(s.marks) || s.marks < 0 || s.marks > s.full));
    if (bad) return toast(`"${bad.subject}" বিষয়ের নম্বর সঠিক নয়`, "err");
    const d = { year: Number(f.year.value), exam: f.exam.value, className: f.elements.className.value, group: f.group.value, roll: f.roll.value.trim().replace(/[০-৯]/g, x => "০১২৩৪৫৬৭৮৯".indexOf(x)), studentName: f.studentName.value.trim(), fatherName: f.fatherName.value.trim(), remarks: f.remarks.value.trim(), subjects: subjects.map(s => ({ ...s, marks: s.marks === "" ? "AB" : s.marks })), published: f.published.checked, position: rec?.position || null, createdAt: rec?.createdAt || Date.now(), updatedAt: Date.now() };
    const id = store.resultId(d.year, d.exam, d.className, d.roll);
    try {
      if (!rec || rec.id !== id) { const ex = await store.get("results", id); if (ex && !confirm("এই রোলের ফলাফল আগে থেকেই আছে। প্রতিস্থাপন করবেন?")) return; }
      await store.set("results", id, d);
      if (rec && rec.id !== id) await store.remove("results", rec.id);
      toast("ফলাফল সংরক্ষিত হয়েছে");
      if (!rec && confirm("সংরক্ষিত হয়েছে। একই পরীক্ষার পরবর্তী শিক্ষার্থীর ফলাফল দিবেন?")) {
        f.roll.value = String((Number(d.roll) || 0) + 1); f.studentName.value = ""; f.fatherName.value = ""; f.remarks.value = "";
        $$('[data-k="marks"]', tb).forEach(i => i.value = ""); calc(); f.roll.dispatchEvent(new Event("change")); f.roll.focus(); done(); return;
      }
      m.close(); done();
    } catch (err) { console.error(err); toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); }
  });
}

function importResults(combo, done) {
  const subs = subjectsFor(S, combo.className);
  const m = modal(`<h2 class="modal-title">CSV থেকে ফলাফল আমদানি</h2>
    <p><b>${esc(combo.className)}</b> · ${esc(combo.exam)} · ${esc(combo.year)}</p>
    <ol class="steps"><li>টেমপ্লেট ডাউনলোড করে Excel-এ খুলুন।</li><li>প্রতি সারিতে একজন শিক্ষার্থীর রোল, নাম, বিভাগ (দাখিল/আলিমে) ও বিষয়ভিত্তিক নম্বর লিখুন। পরীক্ষায় অনুপস্থিত হলে <b>AB</b> লিখুন; যে বিষয় শিক্ষার্থীর নেই সেটির ঘর খালি রাখুন।</li><li>বিষয় কোড, পূর্ণমান ও পাস নম্বর "বিষয় ও নম্বর" পাতা থেকে নেওয়া হবে — কলামের শিরোনাম পরিবর্তন করবেন না।</li><li><b>CSV UTF-8</b> হিসেবে সেভ করে এখানে আপলোড করুন।</li></ol>
    <p><button class="btn btn-sm btn-ghost" id="tpl">${icon("download")}টেমপ্লেট ডাউনলোড</button></p>
    <input type="file" accept=".csv,text/csv" id="csvFile"><div id="csvPrev"></div>
    <label class="check"><input type="checkbox" id="pubNow"> আমদানির সাথে সাথে প্রকাশ করুন</label>
    <div class="form-actions"><button class="btn btn-primary" id="doImp" disabled>আমদানি করুন</button></div>`, { wide: true });
  let items = [];
  const colName = x => x.code ? `${x.code} - ${x.name}` : x.name;
  $("#tpl", m.el).onclick = () => downloadFile(`result-template-${combo.className}.csv`, toCSV([{}], [["roll", () => "1"], ["studentName", () => ""], ["fatherName", () => ""], ["group", () => ""], ...subs.map(x => [colName(x), () => ""])]), "text/csv");
  $("#csvFile", m.el).onchange = async e => {
    const p = parseCSV(await e.target.files[0].text());
    if (p.length < 2) { $("#csvPrev", m.el).innerHTML = `<p class="err">ফাইলে কোনো তথ্য নেই</p>`; return; }
    const head = p[0].map(h => h.trim()), iRoll = head.indexOf("roll"), iName = head.indexOf("studentName"), iFather = head.indexOf("fatherName"), iGroup = head.indexOf("group");
    if (iRoll < 0 || iName < 0) { $("#csvPrev", m.el).innerHTML = `<p class="err">"roll" ও "studentName" কলাম পাওয়া যায়নি</p>`; return; }
    // match each column to the class's subject list: "code - name", the name, or the code; older "name|full" headers still work
    const subCols = head.map((h, i) => [h, i]).filter(([h, i]) => h && ![iRoll, iName, iFather, iGroup].includes(i)).map(([h, i]) => {
      const [label, fullTxt] = h.split("|"), t = label.trim();
      const known = subs.find(x => colName(x) === t || x.name === t || (x.code && (x.code === t || t.startsWith(x.code + " - "))));
      return known ? { code: known.code, name: known.name, nameEn: known.nameEn, full: known.full, pass: known.pass, i } : { code: "", name: t, nameEn: "", full: Number(fullTxt) || 100, pass: defaultPass(Number(fullTxt) || 100), i };
    });
    const errs = [];
    items = p.slice(1).filter(r => (r[iRoll] || "").trim()).map((r, n) => {
      const roll = r[iRoll].trim().replace(/[০-৯]/g, x => "০১২৩৪৫৬৭৮৯".indexOf(x));
      // empty cell = the student does not take this subject; AB = absent
      const subjects = subCols.filter(s => (r[s.i] || "").trim() !== "").map(s => { const v = (r[s.i] || "").trim(); const marks = /^ab$/i.test(v) ? "AB" : Number(v.replace(/[০-৯]/g, x => "০১২৩৪৫৬৭৮৯".indexOf(x))); if (marks !== "AB" && (isNaN(marks) || marks < 0 || marks > s.full)) errs.push(`সারি ${n + 2}: ${s.name}`); return { code: s.code, subject: s.name, subjectEn: s.nameEn, full: s.full, pass: s.pass, marks }; });
      if (!subjects.length) errs.push(`সারি ${n + 2}: কোনো নম্বর নেই`);
      const d = { year: Number(combo.year), exam: combo.exam, className: combo.className, group: iGroup >= 0 && GROUPS.includes((r[iGroup] || "").trim()) ? r[iGroup].trim() : "", roll, studentName: (r[iName] || "").trim(), fatherName: iFather >= 0 ? (r[iFather] || "").trim() : "", remarks: "", subjects, published: false, position: null, createdAt: Date.now() };
      return { col: "results", id: store.resultId(d.year, d.exam, d.className, roll), data: d };
    });
    $("#csvPrev", m.el).innerHTML = `<p>${bnNum(items.length)} জন শিক্ষার্থী, ${bnNum(subCols.length)}টি বিষয় পাওয়া গেছে।</p>${errs.length ? `<p class="err">ভুল নম্বর: ${esc(errs.slice(0, 8).join(", "))}${errs.length > 8 ? "…" : ""}</p>` : ""}`;
    $("#doImp", m.el).disabled = !items.length || errs.length > 0;
  };
  $("#doImp", m.el).onclick = async () => {
    const pub = $("#pubNow", m.el).checked; items.forEach(i => i.data.published = pub);
    try { await store.batchSet(items); toast(`${bnNum(items.length)}টি ফলাফল আমদানি হয়েছে`); m.close(); done(); } catch (err) { toast(err.message, "err"); }
  };
}

function printTabulation(rows, c) {
  if (!rows.length) return toast("কোনো ফলাফল নেই", "err");
  const subs = [...new Set(rows.flatMap(r => r.subjects.map(s => s.subject)))];
  const codeOf = name => rows.flatMap(r => r.subjects).find(s => s.subject === name && s.code)?.code || "";
  const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600&family=Noto+Serif+Bengali:wght@400;600&display=swap"><title>টেবুলেশন শিট</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;font-size:9pt}h1,h2{text-align:center;margin:2px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #555;padding:3px;text-align:center}th{background:#eee}td.l{text-align:left}.f{color:#b00;font-weight:700}.sign{display:flex;justify-content:space-between;margin-top:50px}.sign span{border-top:1px solid #000;padding-top:3px}</style></head><body>
  <h1>${esc(S.nameBn)}</h1><h2>টেবুলেশন শিট — ${esc(c.exam)} ${esc(c.year)} · ${esc(c.className)}</h2>
  <table><thead><tr><th>রোল</th><th>নাম</th>${subs.map(s => `<th>${codeOf(s) ? `<small>${esc(codeOf(s))}</small><br>` : ""}${esc(s)}</th>`).join("")}<th>মোট</th><th>GPA</th><th>গ্রেড</th><th>স্থান</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.roll)}</td><td class="l">${esc(r.studentName)}</td>${subs.map(s => { const x = r._c.rows.find(k => k.subject === s); return `<td class="${x?.grade === "F" ? "f" : ""}">${x ? `${x.marks}<br><small>${x.grade}</small>` : ""}</td>`; }).join("")}<td>${r._c.total}</td><td>${r._c.gpa.toFixed(2)}</td><td class="${r._c.passed ? "" : "f"}">${r._c.grade}</td><td>${r.position || ""}</td></tr>`).join("")}
  </tbody></table><div class="sign"><span>শ্রেণি শিক্ষক</span><span>পরীক্ষা নিয়ন্ত্রক</span><span>অধ্যক্ষ</span></div><script>window.onload=()=>document.fonts.ready.then(()=>window.print())<\/script></body></html>`);
  w.document.close();
}
