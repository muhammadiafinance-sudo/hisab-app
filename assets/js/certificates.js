// সনদ বিতরণ — certificate register (admin only).
// Every certificate the madrasa holds (board certificates, mark sheets, testimonials…) is
// one record in the private "certificates" collection. When it is handed over, the
// receiver's details are stored on the same record. Admins can search by student name and
// passing year to see at once whether a certificate is still here or who took it.
import { $, $$, esc, bnNum, fmtDate, toast, modal, icon, emptyState, downloadFile, toCSV, parseCSV, LOGO_SVG, logoHtml } from "./common.js";
import * as store from "./store.js";
import { tr } from "./i18n.js";

export const CERT_EXAMS = ["দাখিল", "আলিম", "জেডিসি", "ইবতেদায়ী সমাপনী", "অভ্যন্তরীণ পরীক্ষা", "অন্যান্য"];
export const CERT_TYPES = ["মূল সনদপত্র", "নম্বরপত্র (মার্কশিট)", "প্রশংসাপত্র", "ছাড়পত্র (টিসি)", "রেজিস্ট্রেশন কার্ড", "প্রবেশপত্র", "অন্যান্য"];
const RECEIVER_REL = ["শিক্ষার্থী নিজে", "পিতা", "মাতা", "ভাই", "বোন", "চাচা", "মামা", "দাদা", "নানা", "অন্যান্য অভিভাবক"];
const CSV_COLS = ["studentName", "fatherName", "exam", "passYear", "roll", "regNo", "group", "result", "certType", "serialNo", "receivedDate", "note"];
const toLatin = s => String(s ?? "").replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)).trim();
const norm = s => toLatin(s).toLowerCase().replace(/\s+/g, " ").replace(/^(মোঃ|মোহাম্মদ|md\.?|mohammad|muhammad)\s*/i, "").trim();
const isOut = c => c.status === "distributed";
const today = () => new Date().toISOString().slice(0, 10);
/** GPA → letter grade (Bangladesh board scale); text such as "A+" is shown as it is. */
const gradeOf = r => { const g = parseFloat(toLatin(r)); if (!/^\d+(\.\d+)?$/.test(toLatin(r)) || g > 5) return ""; return g >= 5 ? "A+" : g >= 4 ? "A" : g >= 3.5 ? "A-" : g >= 3 ? "B" : g >= 2 ? "C" : g >= 1 ? "D" : "F"; };
const gpaText = r => { if (!r) return ""; const g = gradeOf(r); return g ? `${bnNum(r)} (${g})` : bnNum(r); };
const dash = '<span class="muted">—</span>';
/** Newest hand-over first. */
const byDelivery = (a, b) => String(b.deliveredAt || "").localeCompare(String(a.deliveredAt || "")) || (b.updatedAt || 0) - (a.updatedAt || 0);
/** One person can hold several certificates (registration card, mark sheet, certificate…).
 *  Entries added together or from "আরেকটি সনদ যোগ করুন" share a personId; older entries are
 *  matched by the same name + father's name, or the same name + registration number. */
const personKey = c => c.personId || c.id;
const samePerson = (a, b) => a.id !== b.id && (personKey(a) === personKey(b)
  || (norm(a.studentName) && norm(a.studentName) === norm(b.studentName)
    && ((norm(a.fatherName) && norm(a.fatherName) === norm(b.fatherName)) || (toLatin(a.regNo) && toLatin(a.regNo) === toLatin(b.regNo)))));
const PERSON_FIELDS = ["studentName", "studentNameEn", "fatherName", "motherName", "exam", "passYear", "roll", "regNo", "group", "result"];
const opt = (list, v) => list.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("");

export async function certificatesView(root, { S, USER }) {
  let all = await store.list("certificates");
  const years = () => [...new Set(all.map(c => String(c.passYear || "")).filter(Boolean))].sort().reverse();
  root.innerHTML = `
    <section class="cert-finder">
      <h3>${icon("search")}সনদ খুঁজুন — প্রতিষ্ঠানে আছে কি না দেখুন</h3>
      <div class="cert-search">
        <label>শিক্ষার্থীর নাম / রোল / রেজি. নম্বর<input type="search" id="cName" placeholder="যেমন: আব্দুল্লাহ" autocomplete="off"></label>
        <label>পাসের সাল<input id="cYear" inputmode="numeric" maxlength="4" placeholder="যেমন: 2024" list="cYears"><datalist id="cYears"></datalist></label>
        <label>পরীক্ষা<select id="cExam"><option value="">সকল পরীক্ষা</option>${opt(CERT_EXAMS)}</select></label>
      </div>
      <p class="muted small cert-hint">নাম, রোল বা রেজিস্ট্রেশন নম্বর ও পাসের সাল লিখলেই সঙ্গে সঙ্গে জানাবে — সনদ প্রতিষ্ঠানে আছে, নাকি আগেই দেওয়া হয়েছে (কে, কবে নিয়েছেন)।</p>
      <div id="cAnswer" class="cert-answer" hidden></div>
    </section>
    <div class="toolbar">
      <div class="cert-stats" id="cStats"></div><span class="spacer"></span>
      <button class="btn btn-ghost" id="cImp">${icon("upload")}CSV আমদানি</button>
      <button class="btn btn-ghost" id="cExp">${icon("download")}CSV রপ্তানি</button>
      <button class="btn btn-ghost" id="cPrint">${icon("printer")}রেজিস্টার প্রিন্ট</button>
      <button class="btn btn-primary" id="cAdd">${icon("plus")}নতুন সনদ</button>
    </div>
    <div class="tabs cert-tabs" id="cTabs" role="tablist"></div>
    <p class="muted small" id="cCount"></p>
    <div class="table-wrap" id="cTbl"></div>`;

  // Tabs: the latest hand-overs (default), certificates still here, or everything.
  let tab = "recent";
  const TABS = [["recent", "সর্বশেষ বিতরণ"], ["available", "প্রতিষ্ঠানে আছে"], ["all", "সব সনদ"]];
  const q = () => ({ name: norm($("#cName", root).value), year: toLatin($("#cYear", root).value), exam: $("#cExam", root).value });
  /** Search matches regardless of the tab — the answer box always looks at every certificate. */
  const matched = () => {
    const f = q();
    return all.filter(c => (!f.year || String(c.passYear) === f.year) && (!f.exam || c.exam === f.exam)
      && (!f.name || [c.studentName, c.studentNameEn, c.fatherName, c.roll, c.regNo, c.serialNo].some(v => norm(v).includes(f.name))));
  };
  const filtered = () => {
    const list = matched();
    if (tab === "recent") return list.filter(isOut).sort(byDelivery);
    if (tab === "available") return list.filter(c => !isOut(c)).sort((a, b) => String(b.passYear).localeCompare(String(a.passYear)) || String(a.studentName).localeCompare(String(b.studentName), "bn"));
    // all: certificates still here first, then the hand-overs (newest first)
    return list.sort((a, b) => isOut(a) - isOut(b) || (isOut(a) ? byDelivery(a, b) : String(b.passYear).localeCompare(String(a.passYear)) || String(a.studentName).localeCompare(String(b.studentName), "bn")));
  };

  const answer = list => {
    const f = q(), box = $("#cAnswer", root);
    if (!f.name && !f.year) { box.hidden = true; return; }
    box.hidden = false;
    const who = [f.name && `“${esc($("#cName", root).value.trim())}”`, f.year && `${bnNum(f.year)} সালে পাস`].filter(Boolean).join(", ");
    if (!list.length) { box.className = "cert-answer none"; box.innerHTML = `${icon("alert")}<div><b>কোনো সনদ পাওয়া যায়নি</b><span>${who} — এই তথ্যে কোনো সনদ রেজিস্টারে নেই। নামের বানান বা সাল পরিবর্তন করে দেখুন।</span></div>`; return; }
    const here = list.filter(c => !isOut(c)), out = list.filter(isOut);
    box.className = "cert-answer " + (here.length ? "yes" : "out");
    box.innerHTML = here.length
      ? `${icon("check")}<div><b>হ্যাঁ, ${bnNum(here.length)}টি সনদ প্রতিষ্ঠানে আছে</b><span>${who}${out.length ? ` · আরও ${bnNum(out.length)}টি আগেই বিতরণ করা হয়েছে` : ""} — নিচের তালিকায় বিস্তারিত।</span></div>`
      : `${icon("info")}<div><b>সনদ আগেই বিতরণ করা হয়েছে</b><span>${who} — ${out.slice(0, 3).map(c => `${esc(c.certType)}: ${esc(c.receiverName || "")} (${esc(c.receiverRelation || "")}), ${c.deliveredAt ? fmtDate(c.deliveredAt) : ""}`).join("; ")}</span></div>`;
  };

  const row = (c, i) => `<tr class="${isOut(c) ? "is-out" : ""}">
    <td class="sl" data-l="ক্রম">${bnNum(i + 1)}</td>
    <td class="c-name" data-l="নাম"><button class="linkish stu-name" data-view="${esc(c.id)}">${esc(c.studentName)}</button>${(n => n > 1 ? `<span class="cert-more" title="এই শিক্ষার্থীর মোট সনদ">${icon("award", "sm")}${bnNum(n)}</span>` : "")(personCount(c))}${c.fatherName ? `<small class="muted">পিতা: ${esc(c.fatherName)}</small>` : ""}</td>
    <td data-l="পরীক্ষা">${esc(c.exam || "")}${c.group ? ` <small class="muted">(${esc(c.group)})</small>` : ""}</td>
    <td class="num" data-l="রেজি. নম্বর">${c.regNo ? esc(bnNum(c.regNo)) : dash}</td>
    <td class="num" data-l="রোল">${c.roll ? esc(bnNum(c.roll)) : dash}</td>
    <td class="num" data-l="পাসের সাল"><b>${esc(bnNum(c.passYear || ""))}</b></td>
    <td class="num" data-l="জিপিএ / গ্রেড">${c.result ? esc(gpaText(c.result)) : dash}</td>
    <td data-l="সনদের ধরন">${esc(c.certType || "")}${c.serialNo ? `<small class="muted">ফাইল: ${esc(c.serialNo)}</small>` : ""}</td>
    <td data-l="গ্রহীতার নাম">${isOut(c) ? `<b>${esc(c.receiverName || "")}</b>${c.receiverRelation ? `<small class="muted">${esc(c.receiverRelation)}${c.receiverPhone ? " · " + esc(bnNum(c.receiverPhone)) : ""}</small>` : ""}` : dash}</td>
    <td class="num" data-l="বিতরণের তারিখ">${isOut(c) && c.deliveredAt ? fmtDate(c.deliveredAt) : dash}</td>
    <td data-l="অবস্থা">${isOut(c) ? `<span class="badge no">বিতরণ হয়েছে</span>` : `<span class="badge ok">প্রতিষ্ঠানে আছে</span>`}</td>
    <td class="act"><div class="row-btns">${isOut(c) ? `<button class="btn btn-sm btn-ghost" data-receipt="${esc(c.id)}">${icon("printer", "sm")}রসিদ</button>` : `<button class="btn btn-sm btn-ok" data-give="${esc(c.id)}">${icon("check", "sm")}বিতরণ করুন</button>`}
      <button class="icon-btn" data-edit="${esc(c.id)}" title="সম্পাদনা">${icon("edit")}</button><button class="icon-btn danger" data-del="${esc(c.id)}" title="মুছুন">${icon("trash")}</button></div></td></tr>`;

  // how many certificates each person holds (same rules as samePerson, via lookup tables)
  let idx = null;
  const keysOf = c => { const n = norm(c.studentName); return ["p:" + personKey(c), n && norm(c.fatherName) && "f:" + n + "|" + norm(c.fatherName), n && toLatin(c.regNo) && "r:" + n + "|" + toLatin(c.regNo)].filter(Boolean); };
  const personCount = c => { const ids = new Set(); for (const k of keysOf(c)) for (const id of idx.get(k) || []) ids.add(id); return ids.size; };
  const draw = () => {
    idx = new Map(); for (const c of all) for (const k of keysOf(c)) { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(c.id); }
    const base = matched(), list = filtered(), here = all.filter(c => !isOut(c)).length;
    $("#cYears", root).innerHTML = years().map(y => `<option value="${esc(y)}">`).join("");
    $("#cStats", root).innerHTML = `<span class="badge">মোট ${bnNum(all.length)}টি</span><span class="badge ok">প্রতিষ্ঠানে আছে ${bnNum(here)}</span><span class="badge no">বিতরণ হয়েছে ${bnNum(all.length - here)}</span>`;
    const n = { recent: base.filter(isOut).length, available: base.filter(c => !isOut(c)).length, all: base.length };
    $("#cTabs", root).innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? "active" : ""}" aria-selected="${k === tab}">${t} <span class="tab-n">${bnNum(n[k])}</span></button>`).join("");
    const searching = q().name || q().year || q().exam;
    $("#cCount", root).textContent = tab === "recent" && !searching ? `সবশেষে দেওয়া সনদ আগে — মোট ${bnNum(list.length)}টি বিতরণ` : `তালিকায় ${bnNum(list.length)}টি সনদ`;
    const empty = !all.length ? `রেজিস্টারে এখনো কোনো সনদ নেই। "নতুন সনদ" বা "CSV আমদানি" দিয়ে যোগ করুন।`
      : tab === "recent" && !searching ? `এখনো কোনো সনদ বিতরণ করা হয়নি। "প্রতিষ্ঠানে আছে" ট্যাব থেকে সনদ বিতরণ করুন।` : "এই অনুসন্ধানে কোনো সনদ নেই।";
    $("#cTbl", root).innerHTML = list.length ? `<table class="table cert-table"><thead><tr><th class="sl">ক্রম</th><th>নাম</th><th>পরীক্ষা</th><th>রেজি. নম্বর</th><th>রোল</th><th>পাসের সাল</th><th>জিপিএ / গ্রেড</th><th>সনদের ধরন</th><th>গ্রহীতার নাম</th><th>বিতরণের তারিখ</th><th>অবস্থা</th><th class="act"></th></tr></thead><tbody>${list.map(row).join("")}</tbody></table>`
      : emptyState("award", all.length ? "কোনো সনদ পাওয়া যায়নি" : "রেজিস্টার খালি", empty, "in-card");
    answer(base);
  };
  const reload = async () => { all = await store.list("certificates"); draw(); };
  // Typing a search shows every matching certificate, whether it is here or already given.
  // Clearing the search goes back to the latest hand-overs.
  let auto = false;
  ["#cName", "#cYear", "#cExam"].forEach(s => $(s, root).addEventListener("input", () => {
    const searching = !!(q().name || q().year);
    if (searching && tab === "recent") { tab = "all"; auto = true; }
    else if (!searching && auto) { tab = "recent"; auto = false; }
    draw();
  }));
  $("#cTabs", root).addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; auto = false; draw(); } });
  draw(); setTimeout(() => $("#cName", root).focus({ preventScroll: true }), 50);

  const ctx = { all: () => all, done: reload, S, USER };
  $("#cAdd", root).onclick = () => editCert(null, ctx);
  $("#cImp", root).onclick = () => importCerts(reload);
  $("#cExp", root).onclick = () => downloadFile(`certificates-${Date.now()}.csv`, toCSV(filtered(), [...CSV_COLS.map(k => [k, c => c[k]]), ["grade", c => gradeOf(c.result)],
    ["status", c => isOut(c) ? "বিতরণ হয়েছে" : "প্রতিষ্ঠানে আছে"], ["receiverName", c => c.receiverName], ["receiverRelation", c => c.receiverRelation], ["receiverPhone", c => c.receiverPhone], ["receiverNid", c => c.receiverNid], ["deliveredAt", c => c.deliveredAt], ["deliveredBy", c => c.deliveredBy]]), "text/csv");
  $("#cPrint", root).onclick = () => printRegister(filtered(), S);
  $("#cTbl", root).addEventListener("click", async e => {
    const b = e.target.closest("[data-view],[data-give],[data-receipt],[data-edit],[data-del]"); if (!b) return;
    const c = all.find(x => x.id === (b.dataset.view || b.dataset.give || b.dataset.receipt || b.dataset.edit || b.dataset.del)); if (!c) return;
    if (b.dataset.view) viewCert(c, ctx);
    else if (b.dataset.give) giveCert(c, ctx);
    else if (b.dataset.receipt) printReceipt(sameDelivery(c, all), S);
    else if (b.dataset.edit) editCert(c, ctx);
    else if (b.dataset.del && confirm(`${c.studentName} — ${c.certType} রেজিস্টার থেকে মুছে ফেলবেন?`)) { await store.remove("certificates", c.id); toast("মুছে ফেলা হয়েছে"); reload(); }
  });
}

/** Add / edit a certificate in the register.
 *  New entry: several certificate types can be ticked at once (one record each).
 *  `from`: start a new entry for the same person, with their details filled in. */
function editCert(c, ctx, from = null) {
  const { USER, done } = ctx;
  const src = c || from;
  const v = k => esc(src?.[k] ?? "");
  const others = c ? ctx.all().filter(x => samePerson(c, x)) : from ? [from, ...ctx.all().filter(x => samePerson(from, x))] : [];
  const held = new Set(others.filter(x => !from || (x.exam === from.exam && String(x.passYear) === String(from.passYear))).map(x => x.certType));
  const firstFree = CERT_TYPES.find(t => !held.has(t)) || CERT_TYPES[0];
  const sibs = list => list.length ? `<ul class="cert-sibs">${list.map(x => `<li><span class="cs-t"><b>${esc(x.certType || "")}</b><small class="muted">${esc(x.exam || "")} ${esc(bnNum(x.passYear || ""))}${x.serialNo ? " · " + esc(x.serialNo) : ""}</small></span>${isOut(x) ? `<span class="badge no">বিতরণ হয়েছে</span>` : `<span class="badge ok">প্রতিষ্ঠানে আছে</span>`}${c ? `<button type="button" class="btn btn-sm btn-ghost" data-sib="${esc(x.id)}">${icon("edit", "sm")}খুলুন</button>` : ""}</li>`).join("")}</ul>` : "";
  const typeField = c ? `<label>সনদের ধরন *<select name="certType" required>${opt(CERT_TYPES, c.certType)}</select></label>`
    : `<div class="full cert-types" role="group" aria-label="সনদের ধরন"><span class="ct-h">সনদের ধরন * <small class="muted">— একাধিক বাছাই করা যাবে, প্রতিটি আলাদা এন্ট্রি হবে</small></span><div class="ct-list">
        ${CERT_TYPES.map(t => `<label class="check"><input type="checkbox" name="certTypes" value="${esc(t)}" ${t === (from ? firstFree : "মূল সনদপত্র") ? "checked" : ""}><span>${esc(t)}${held.has(t) ? ` <small class="muted">(আগে যোগ করা)</small>` : ""}</span></label>`).join("")}</div></div>`;
  const m = modal(`<h2 class="modal-title">${c ? "সনদ — সম্পাদনা" : from ? "একই শিক্ষার্থীর আরেকটি সনদ" : "নতুন সনদ রেজিস্টারে যোগ"}</h2>
    ${from ? `<div class="cert-sum">${icon("user")}<div><b>${esc(from.studentName)}</b>${from.fatherName ? `<span>পিতা: ${esc(from.fatherName)}</span>` : ""}<span>শিক্ষার্থীর তথ্য আগের এন্ট্রি থেকে নেওয়া হয়েছে — প্রয়োজনে পরিবর্তন করুন</span></div></div>` : ""}
    <form class="form-grid admin-form">
      <h3 class="full form-sec">${icon("user")}শিক্ষার্থী</h3>
      <label>শিক্ষার্থীর নাম *<input name="studentName" required value="${v("studentName")}"></label>
      <label>Name (English)<input name="studentNameEn" value="${v("studentNameEn")}"></label>
      <label>পিতার নাম<input name="fatherName" value="${v("fatherName")}"></label>
      <label>মাতার নাম<input name="motherName" value="${v("motherName")}"></label>
      <h3 class="full form-sec">${icon("award")}পরীক্ষা ও সনদ</h3>
      <label>পরীক্ষা *<select name="exam" required>${opt(CERT_EXAMS, src?.exam || "দাখিল")}</select></label>
      <label>পাসের সাল *<input name="passYear" required inputmode="numeric" maxlength="4" pattern="[0-9০-৯]{4}" value="${v("passYear")}" placeholder="যেমন: 2024"></label>
      <label>রোল নম্বর<input name="roll" inputmode="numeric" value="${v("roll")}"></label>
      <label>রেজিস্ট্রেশন নম্বর<input name="regNo" inputmode="numeric" value="${v("regNo")}"></label>
      <label>বিভাগ<input name="group" value="${v("group")}" list="certGroups" placeholder="যেমন: সাধারণ / বিজ্ঞান"><datalist id="certGroups"><option value="সাধারণ"><option value="বিজ্ঞান"><option value="মুজাব্বিদ"><option value="হিফজুল কুরআন"></datalist></label>
      <label>জিপিএ / গ্রেড<input name="result" value="${v("result")}" placeholder="যেমন: 4.83"></label>
      ${typeField}
      <label>ক্রমিক / ফাইল নম্বর<input name="serialNo" value="${c ? v("serialNo") : ""}" placeholder="কোথায় রাখা আছে"></label>
      <label>বোর্ড থেকে প্রাপ্তির তারিখ<input type="date" name="receivedDate" value="${c ? v("receivedDate") : ""}"></label>
      <label class="full">মন্তব্য<textarea name="note" rows="2">${c ? v("note") : ""}</textarea></label>
      ${c ? `<section class="full cert-person">
        <h3 class="form-sec">${icon("award")}এই শিক্ষার্থীর সব সনদ <small class="muted">(${bnNum(others.length + 1)})</small></h3>
        ${sibs(others) || `<p class="muted small">এই শিক্ষার্থীর আর কোনো সনদ রেজিস্টারে নেই।</p>`}
        <button type="button" class="btn btn-sm btn-ghost add-extra" data-another>${icon("plus")}এই শিক্ষার্থীর আরেকটি সনদ যোগ করুন</button>
      </section>` : from && others.length ? `<section class="full cert-person"><h3 class="form-sec">${icon("award")}আগে যোগ করা সনদ</h3>${sibs(others)}</section>` : ""}
      <div class="full form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-primary" type="submit">সংরক্ষণ করুন</button></div>
    </form>`, { wide: true });
  const f = $("form", m.el);
  $("[data-cancel]", f).onclick = m.close;
  const read = () => {
    const d = Object.fromEntries([...PERSON_FIELDS, "serialNo", "receivedDate", "note"].map(k => [k, String(f.elements[k].value).trim()]));
    ["passYear", "roll", "regNo", "result"].forEach(k => d[k] = toLatin(d[k]));
    return d;
  };
  // open another certificate of the same person
  f.addEventListener("click", e => {
    const s = e.target.closest("[data-sib]"); if (!s) return;
    const x = ctx.all().find(y => y.id === s.dataset.sib); if (x) { m.close(); editCert(x, ctx); }
  });
  // "add another" — keeps unsaved changes to this certificate first
  $("[data-another]", f)?.addEventListener("click", async () => {
    const d = read(), changed = Object.keys(d).some(k => String(c[k] ?? "") !== d[k]);
    if (changed) {
      if (!f.reportValidity()) return;
      try { await store.update("certificates", c.id, { ...d, certType: f.elements.certType.value, updatedAt: Date.now() }); } catch (err) { return toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); }
    }
    m.close();
    editCert(null, ctx, { ...c, ...d, certType: f.elements.certType.value });
    if (changed) done();
  });
  f.addEventListener("submit", async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const d = read();
    const types = c ? [f.elements.certType.value] : $$("[name=certTypes]:checked", f).map(i => i.value);
    if (!types.length) { toast("কমপক্ষে একটি সনদের ধরন বাছাই করুন", "err"); $("[name=certTypes]", f).focus(); return; }
    const b = f.querySelector("[type=submit]"); b.disabled = true;
    try {
      if (c) await store.update("certificates", c.id, { ...d, certType: types[0], updatedAt: Date.now() });
      else {
        const personId = from ? personKey(from) : "P" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        if (from && !from.personId) await store.update("certificates", from.id, { personId });
        for (const t of types) await store.add("certificates", { ...d, certType: t, personId, status: "available", createdAt: Date.now(), createdBy: USER?.email || "" });
      }
      toast(types.length > 1 ? `${bnNum(types.length)}টি সনদ যুক্ত হয়েছে` : "সংরক্ষিত হয়েছে"); m.close(); done();
    } catch (err) { toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); b.disabled = false; }
  });
}

/** Hand certificates over: record who received them. Like adding, several certificates of
 *  the same student (still at the institution) can be ticked and given in one go — every
 *  ticked record gets the same receiver details and one shared receipt (deliveryId). */
function giveCert(c, { all, done, S, USER }) {
  const pool = [c, ...(all ? all().filter(x => samePerson(c, x) && !isOut(x)) : [])];
  const line = x => `${esc(tr(x.certType || ""))} <small class="muted">— ${esc(tr(x.exam || ""))} ${esc(bnNum(x.passYear || ""))}${x.serialNo ? " · " + esc(x.serialNo) : ""}</small>`;
  const m = modal(`<h2 class="modal-title">সনদ বিতরণ — গ্রহীতার তথ্য</h2>
    <div class="cert-sum">${icon("award")}<div><b>${esc(c.studentName)}</b><span>${c.fatherName ? `পিতা: ${esc(c.fatherName)} · ` : ""}${esc(tr(c.exam))} ${esc(bnNum(c.passYear))}${c.roll ? " · " + tr("রোল") + " " + esc(bnNum(c.roll)) : ""}</span></div></div>
    <form class="form-grid admin-form">
      <div class="full cert-types" role="group" aria-label="যে সনদ দেওয়া হচ্ছে"><span class="ct-h">যে সনদ দেওয়া হচ্ছে * ${pool.length > 1 ? `<small class="muted">— এই শিক্ষার্থীর প্রতিষ্ঠানে থাকা ${bnNum(pool.length)}টি সনদ; একসাথে দিতে টিক দিন</small> <button type="button" class="linkish" data-allc>সব বাছাই করুন</button>` : ""}</span>
        <div class="ct-list give-list">${pool.map((x, i) => `<label class="check"><input type="checkbox" name="certIds" value="${esc(x.id)}" ${i === 0 ? "checked" : ""}><span>${line(x)}</span></label>`).join("")}</div></div>
      <label>গ্রহীতা *<select name="receiverRelation" required>${opt(RECEIVER_REL, "শিক্ষার্থী নিজে")}</select></label>
      <label>গ্রহীতার নাম *<input name="receiverName" required value="${esc(c.studentName)}"></label>
      <label>মোবাইল নম্বর *<input name="receiverPhone" type="tel" required pattern="(01[3-9][0-9]{8})|(০১[৩-৯][০-৯]{8})" placeholder="01XXXXXXXXX" title="১১ অঙ্কের মোবাইল নম্বর"></label>
      <label>জাতীয় পরিচয়পত্র নম্বর (NID)<input name="receiverNid" inputmode="numeric" maxlength="17" placeholder="১০, ১৩ বা ১৭ অঙ্ক"></label>
      <label class="full">ঠিকানা<input name="receiverAddress"></label>
      <label>বিতরণের তারিখ *<input type="date" name="deliveredAt" required value="${today()}"></label>
      <label>বিতরণকারী<input name="deliveredBy" value="${esc(USER?.name || USER?.email || "")}"></label>
      <label class="full">মন্তব্য<input name="receiverNote" placeholder="যেমন: অভিভাবকের অনুমতিপত্রসহ গ্রহণ করেছেন"></label>
      <label class="check full"><input type="checkbox" name="printNow" checked> সংরক্ষণের পর প্রাপ্তি স্বীকার রসিদ প্রিন্ট করুন</label>
      <div class="full form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-ok" type="submit">${icon("check")}<span data-gbtn>বিতরণ সম্পন্ন করুন</span></button></div>
    </form>`, { wide: true });
  const f = $("form", m.el);
  $("[data-cancel]", f).onclick = m.close;
  const picked = () => $$("[name=certIds]:checked", f).map(i => pool.find(x => x.id === i.value));
  const sync = () => { const n = picked().length; $("[data-gbtn]", f).textContent = n > 1 ? `${bnNum(n)}টি সনদ বিতরণ সম্পন্ন করুন` : "বিতরণ সম্পন্ন করুন"; };
  $("[data-allc]", f)?.addEventListener("click", () => { $$("[name=certIds]", f).forEach(i => i.checked = true); sync(); });
  f.addEventListener("change", e => { if (e.target.name === "certIds") sync(); });
  // "শিক্ষার্থী নিজে" → the student's own name; otherwise the father's / mother's name when known
  f.receiverRelation.addEventListener("change", () => {
    const r = f.receiverRelation.value, n = f.receiverName;
    n.value = r === "শিক্ষার্থী নিজে" ? c.studentName : r === "পিতা" ? (c.fatherName || "") : r === "মাতা" ? (c.motherName || "") : "";
    if (!n.value) n.focus();
  });
  f.addEventListener("submit", async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const list = picked();
    if (!list.length) { toast("কমপক্ষে একটি সনদ বাছাই করুন", "err"); $("[name=certIds]", f).focus(); return; }
    const d = { status: "distributed", receiverRelation: f.receiverRelation.value, receiverName: f.receiverName.value.trim(), receiverPhone: toLatin(f.receiverPhone.value), receiverNid: toLatin(f.receiverNid.value),
      receiverAddress: f.receiverAddress.value.trim(), deliveredAt: f.deliveredAt.value, deliveredBy: f.deliveredBy.value.trim(), receiverNote: f.receiverNote.value.trim(), deliveredLoggedBy: USER?.email || "",
      deliveryId: "D" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), updatedAt: Date.now() };
    const b = f.querySelector("[type=submit]"); b.disabled = true;
    try {
      for (const x of list) await store.update("certificates", x.id, d);
      toast(list.length > 1 ? `${bnNum(list.length)}টি সনদ বিতরণ সম্পন্ন হয়েছে` : "সনদ বিতরণ সম্পন্ন হয়েছে"); m.close();
      if (f.printNow.checked) printReceipt(list.map(x => ({ ...x, ...d })), S);
      done();
    } catch (err) { toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); b.disabled = false; done(); }
  });
}
/** Every certificate handed over together with this one (same receipt). */
const sameDelivery = (c, all) => c.deliveryId ? all.filter(x => x.deliveryId === c.deliveryId && isOut(x)) : [c];

/** Full details of one certificate, with undo for a wrong hand-over entry. */
function viewCert(c, ctx) {
  const { done, S } = ctx, others = ctx.all().filter(x => samePerson(c, x));
  const kv = rows => `<table class="table kv">${rows.filter(r => r[1]).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
  const m = modal(`<h2 class="modal-title">${esc(c.studentName)}</h2>
    <p>${isOut(c) ? `<span class="badge no">বিতরণ হয়েছে</span>` : `<span class="badge ok">প্রতিষ্ঠানে আছে</span>`}</p>
    <div class="stu-grid">
      <section><h4>সনদের তথ্য</h4>${kv([["সনদের ধরন", c.certType], ["পরীক্ষা", c.exam], ["পাসের সাল", bnNum(c.passYear)], ["রোল", c.roll], ["রেজিস্ট্রেশন", c.regNo], ["বিভাগ", c.group], ["জিপিএ / গ্রেড", gpaText(c.result)], ["পিতার নাম", c.fatherName], ["মাতার নাম", c.motherName], ["ক্রমিক / ফাইল", c.serialNo], ["বোর্ড থেকে প্রাপ্তি", c.receivedDate ? fmtDate(c.receivedDate) : ""], ["মন্তব্য", c.note]])}</section>
      ${isOut(c) ? `<section><h4>গ্রহীতার তথ্য</h4>${kv([["গ্রহীতা", c.receiverRelation], ["নাম", c.receiverName], ["মোবাইল", c.receiverPhone], ["NID", c.receiverNid], ["ঠিকানা", c.receiverAddress], ["বিতরণের তারিখ", c.deliveredAt ? fmtDate(c.deliveredAt) : ""], ["বিতরণকারী", c.deliveredBy], ["মন্তব্য", c.receiverNote]])}</section>` : ""}
    </div>
    ${others.length ? `<section class="cert-person"><h4>এই শিক্ষার্থীর অন্যান্য সনদ <small class="muted">(${bnNum(others.length)})</small></h4><ul class="cert-sibs">${others.map(x => `<li><span class="cs-t"><b>${esc(x.certType || "")}</b><small class="muted">${esc(x.exam || "")} ${esc(bnNum(x.passYear || ""))}</small></span>${isOut(x) ? `<span class="badge no">বিতরণ হয়েছে</span>` : `<span class="badge ok">প্রতিষ্ঠানে আছে</span>`}<button type="button" class="btn btn-sm btn-ghost" data-sib="${esc(x.id)}">খুলুন</button></li>`).join("")}</ul></section>` : ""}
    <div class="form-actions"><button class="btn btn-ghost" data-edit>${icon("edit")}সম্পাদনা</button><button class="btn btn-ghost" data-another>${icon("plus")}আরেকটি সনদ যোগ করুন</button>${isOut(c) ? `<button class="btn btn-ghost" data-undo>বিতরণ বাতিল করুন</button><span class="spacer"></span><button class="btn btn-primary" data-receipt>${icon("printer")}রসিদ প্রিন্ট</button>` : `<span class="spacer"></span><button class="btn btn-ok" data-give>${icon("check")}বিতরণ করুন</button>`}</div>`, { wide: true });
  $("[data-receipt]", m.el)?.addEventListener("click", () => printReceipt(sameDelivery(c, ctx.all()), S));
  $("[data-give]", m.el)?.addEventListener("click", () => { m.close(); giveCert(c, ctx); });
  $("[data-edit]", m.el).addEventListener("click", () => { m.close(); editCert(c, ctx); });
  $("[data-another]", m.el).addEventListener("click", () => { m.close(); editCert(null, ctx, c); });
  m.el.addEventListener("click", e => { const s = e.target.closest("[data-sib]"); const x = s && ctx.all().find(y => y.id === s.dataset.sib); if (x) { m.close(); viewCert(x, ctx); } });
  $("[data-undo]", m.el)?.addEventListener("click", async () => {
    if (!confirm("ভুল করে বিতরণ লেখা হয়েছিল? সনদটি আবার \"প্রতিষ্ঠানে আছে\" হিসেবে দেখানো হবে।")) return;
    await store.update("certificates", c.id, { status: "available", receiverName: "", receiverRelation: "", receiverPhone: "", receiverNid: "", receiverAddress: "", deliveredAt: "", deliveredBy: "", receiverNote: "", deliveryId: "", updatedAt: Date.now() });
    toast("বিতরণ বাতিল করা হয়েছে"); m.close(); done();
  });
}

function importCerts(done) {
  const m = modal(`<h2 class="modal-title">সনদ তালিকা CSV আমদানি</h2>
    <p>বোর্ড থেকে আসা সনদের তালিকা Excel-এ তৈরি করে <b>CSV (UTF-8)</b> হিসেবে সেভ করুন। কলাম: <code>${CSV_COLS.join(", ")}</code>। <code>studentName</code> ও <code>passYear</code> আবশ্যক।<br>exam: ${CERT_EXAMS.join(", ")} · certType: ${CERT_TYPES.join(", ")}</p>
    <p><button class="btn btn-sm btn-ghost" id="tpl">${icon("download")}টেমপ্লেট ডাউনলোড</button></p>
    <input type="file" accept=".csv,text/csv" id="csvFile"><div id="csvPrev"></div>
    <div class="form-actions"><button class="btn btn-primary" id="doImp" disabled>আমদানি করুন</button></div>`, { wide: true });
  let rows = [];
  $("#tpl", m.el).onclick = () => downloadFile("certificates-template.csv", toCSV([{ studentName: "মোঃ উদাহরণ", fatherName: "মোঃ পিতা", exam: "দাখিল", passYear: new Date().getFullYear() - 1, roll: "123456", regNo: "1234567890", group: "সাধারণ", result: "4.50", certType: "মূল সনদপত্র", serialNo: "ফাইল-১", receivedDate: "", note: "" }], CSV_COLS.map(k => [k, r => r[k]])), "text/csv");
  $("#csvFile", m.el).onchange = async e => {
    const p = parseCSV(await e.target.files[0].text()), head = p[0].map(h => h.trim());
    rows = p.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()]))).filter(r => r.studentName && /^\d{4}$/.test(toLatin(r.passYear)));
    $("#csvPrev", m.el).innerHTML = `<p>${bnNum(rows.length)}টি সঠিক সারি পাওয়া গেছে (মোট ${bnNum(p.length - 1)})।</p>`;
    $("#doImp", m.el).disabled = !rows.length;
  };
  $("#doImp", m.el).onclick = async () => {
    const t = Date.now();
    const items = rows.map((r, i) => ({ col: "certificates", id: `C${t.toString(36)}${i.toString(36).padStart(3, "0")}`, data: { ...Object.fromEntries(CSV_COLS.map(k => [k, r[k] || ""])), passYear: toLatin(r.passYear), roll: toLatin(r.roll), regNo: toLatin(r.regNo), exam: r.exam || "দাখিল", certType: r.certType || "মূল সনদপত্র", status: "available", createdAt: t + i } }));
    try { await store.batchSet(items); toast(`${bnNum(items.length)}টি সনদ যুক্ত হয়েছে`); m.close(); done(); } catch (err) { toast(err.message, "err"); }
  };
}

const PRINT_HEAD = (title, S) => `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700&family=Noto+Serif+Bengali:wght@400;600;700&display=swap">
<style>body{font-family:"Noto Sans","SutonnyOMJ","Noto Serif Bengali",sans-serif;color:#111;margin:0;padding:12mm;font-size:11pt}
.hd{display:flex;align-items:center;gap:4mm;border-bottom:2px solid #162c55;padding-bottom:3mm;margin-bottom:5mm}.hd svg{width:16mm;height:16mm}.hd h1{margin:0;font-size:16pt;color:#162c55}.hd p{margin:0;font-size:9pt;color:#444}
h2{text-align:center;margin:2mm 0 5mm;font-size:13pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:2mm 3mm;text-align:left;vertical-align:top}th{background:#f1f3f6;font-weight:600}
.sign{display:flex;justify-content:space-between;gap:10mm;margin-top:22mm}.sign span{flex:1;border-top:1px solid #333;padding-top:1.5mm;text-align:center;font-size:10pt}
.copy{border:1px dashed #999;padding:6mm;margin-bottom:8mm;page-break-inside:avoid}.tag{float:right;font-size:9pt;border:1px solid #162c55;color:#162c55;padding:.5mm 3mm;border-radius:3mm}
@media print{body{padding:6mm}.np{display:none}.copy{padding:4mm;margin-bottom:5mm}.copy th,.copy td{padding:1mm 2.5mm;font-size:9.5pt}.copy .sign{margin-top:12mm}.copy .hd{margin-bottom:2mm}.copy h2{margin:1mm 0 3mm}}</style></head><body>
<div class="np" style="text-align:center;margin-bottom:6mm"><button onclick="print()" style="font:inherit;padding:6px 18px">প্রিন্ট করুন</button></div>`;
const PRINT_TOP = S => `<div class="hd">${logoHtml(S)}<div><h1>${esc(S.nameBn)}</h1><p>${esc(S.nameEn || "")}${S.address ? " · " + esc(S.address) : ""}${S.eiin ? " · EIIN: " + esc(S.eiin) : ""}</p></div></div>`;
function openPrint(html) {
  const w = window.open("", "_blank"); if (!w) { toast("প্রিন্ট পাতা খুলতে পপ-আপ চালু করুন", "err"); return; }
  w.document.write(html + `<script>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>print(),300))<\/script></body></html>`); w.document.close();
}
/** Receipt in two copies: one for the office file, one for the receiver.
 *  `list`: the certificates handed over together (one student, one receiver). */
function printReceipt(list, S) {
  list = Array.isArray(list) ? list : [list];
  const c = list[0], many = list.length > 1;
  const t = r => `<tr><th style="width:38%">${r[0]}</th><td>${r[2] ? r[1] : esc(r[1] || "—")}</td></tr>`;
  list = [...list].sort((a, b) => CERT_TYPES.indexOf(a.certType) - CERT_TYPES.indexOf(b.certType));
  const certs = many ? `<div>${list.map((x, i) => `<div>${bnNum(i + 1)}. ${esc(tr(x.certType || ""))}${x.exam !== c.exam || String(x.passYear) !== String(c.passYear) ? ` (${esc(tr(x.exam || ""))} ${esc(bnNum(x.passYear || ""))})` : ""}${x.serialNo ? ` — ${esc(x.serialNo)}` : ""}</div>`).join("")}</div>` : esc(tr(c.certType || ""));
  const copy = who => `<div class="copy"><span class="tag">${who}</span>${PRINT_TOP(S)}<h2>সনদ প্রাপ্তি স্বীকার রসিদ</h2>
    <table>${[["শিক্ষার্থীর নাম", c.studentName], ["পিতার নাম", c.fatherName], ["পরীক্ষা ও সাল", `${tr(c.exam || "")} ${bnNum(c.passYear || "")}`], ["রোল / রেজিস্ট্রেশন", [c.roll && bnNum(c.roll), c.regNo && bnNum(c.regNo)].filter(Boolean).join(" / ")], ["জিপিএ / গ্রেড", gpaText(c.result)], [many ? `সনদের ধরন (${bnNum(list.length)}টি)` : "সনদের ধরন", certs, true],
      ["গ্রহীতার নাম", c.receiverName], ["শিক্ষার্থীর সাথে সম্পর্ক", c.receiverRelation], ["মোবাইল", c.receiverPhone], ["NID", c.receiverNid], ["ঠিকানা", c.receiverAddress], ["বিতরণের তারিখ", c.deliveredAt ? fmtDate(c.deliveredAt) : ""], ["বিতরণকারী", c.deliveredBy]].map(t).join("")}</table>
    <p style="font-size:10pt;margin-top:4mm">${many ? `আমি উপরোক্ত ${bnNum(list.length)}টি সনদ বুঝে পেলাম।` : "আমি উপরোক্ত সনদটি বুঝে পেলাম।"}</p>
    <div class="sign"><span>গ্রহীতার স্বাক্ষর ও তারিখ</span><span>বিতরণকারীর স্বাক্ষর</span><span>অধ্যক্ষের স্বাক্ষর ও সীল</span></div></div>`;
  openPrint(PRINT_HEAD("সনদ প্রাপ্তি রসিদ — " + c.studentName, S) + copy("অফিস কপি") + copy("গ্রহীতার কপি"));
}
function printRegister(list, S) {
  if (!list.length) return toast("তালিকায় কোনো সনদ নেই", "err");
  openPrint(PRINT_HEAD("সনদ বিতরণ রেজিস্টার", S).replace("@media print{", "@page{size:A4 landscape;margin:8mm}td,th{font-size:9pt}@media print{") + PRINT_TOP(S) + `<h2>সনদ বিতরণ রেজিস্টার</h2>
    <table><thead><tr><th>ক্রম</th><th>শিক্ষার্থী / পিতা</th><th>পরীক্ষা, সাল</th><th>রোল / রেজি.</th><th>জিপিএ</th><th>সনদের ধরন</th><th>অবস্থা</th><th>গ্রহীতা (সম্পর্ক)</th><th>মোবাইল / NID</th><th>তারিখ</th><th>গ্রহীতার স্বাক্ষর</th></tr></thead><tbody>
    ${list.map((c, i) => `<tr><td>${bnNum(i + 1)}</td><td>${esc(c.studentName)}<br><small>${esc(c.fatherName || "")}</small></td><td>${esc(tr(c.exam || ""))} ${esc(bnNum(c.passYear || ""))}</td><td>${esc(bnNum(c.roll || ""))}<br><small>${esc(bnNum(c.regNo || ""))}</small></td><td>${esc(gpaText(c.result))}</td><td>${esc(c.certType || "")}</td><td>${isOut(c) ? "বিতরণ হয়েছে" : "প্রতিষ্ঠানে আছে"}</td><td>${esc(c.receiverName || "")}${c.receiverRelation ? ` (${esc(c.receiverRelation)})` : ""}</td><td>${esc(c.receiverPhone || "")}<br><small>${esc(c.receiverNid || "")}</small></td><td>${c.deliveredAt ? fmtDate(c.deliveredAt) : ""}</td><td style="min-width:28mm"></td></tr>`).join("")}</tbody></table>`);
}
