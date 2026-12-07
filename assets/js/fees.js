// ফি ও পেমেন্ট — student fees (admin).
// Each due is one record in the admin-only "invoices" collection:
//   { studentRef, studentId, studentName, className, roll, category, title, period, amount,
//     dueDate, status: "unpaid" | "paid", paidAt, paidAmount, method, tranId, receiptNo, note }
// Dues are created in bulk (one class or all classes, for a month / exam) or one by one.
// Cash collected at the office is recorded here, with a printable receipt. Online
// payments (student portal, own server only) are marked paid by the server itself.
import { $, $$, esc, bnNum, fmtDate, CLASSES, EXAMS, toast, modal, icon, emptyState } from "./common.js";
import * as store from "./store.js";

export const FEE_CATS = ["ভর্তি ফি", "মাসিক বেতন", "পরীক্ষা ফি", "অন্যান্য ফি"];
const CAT_CODE = { "ভর্তি ফি": "adm", "মাসিক বেতন": "mon", "পরীক্ষা ফি": "exm", "অন্যান্য ফি": "oth" };
const RATE_CATS = ["ভর্তি ফি", "মাসিক বেতন", "পরীক্ষা ফি"];
const METHODS = ["নগদ", "ব্যাংক", "বিকাশ", "নগদ (মোবাইল)", "রকেট", "অন্যান্য"];
const CLASS_NAMES = CLASSES.map(c => c.name);
const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const tk = n => "৳ " + bnNum((Math.round(Number(n || 0) * 100) / 100).toLocaleString("en-IN"));
const monthLabel = ym => { const [y, m] = String(ym || "").split("-"); return m ? `${MONTHS[Number(m) - 1]} ${bnNum(y)}` : ""; };
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const isActive = s => !s.status || s.status === "অধ্যয়নরত";
const slug = s => String(s || "").trim().toLowerCase().replace(/[\s\/\\]+/g, "-").slice(0, 60);
const overdue = i => i.status !== "paid" && i.dueDate && i.dueDate < today();
const receiptNo = () => "R" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + Math.random().toString(36).slice(2, 6).toUpperCase();

export async function feesView(root, { S }) {
  let [students, invoices, rates] = await Promise.all([store.list("students"), store.list("invoices"), store.get("settings", "fees").catch(() => null)]);
  rates = rates || {};
  const onServer = (await store.ready, store.MODE === "api");
  const pay = onServer ? await store.portalAdmin.payments().catch(() => ({ rows: [], gateway: "none" })) : { rows: [], gateway: "none" };
  const reload = async () => { invoices = await store.list("invoices"); draw(); };
  const gwText = { none: "অনলাইন পেমেন্ট বন্ধ — শিক্ষার্থীরা পোর্টালে বকেয়া দেখবে, অফিসে জমা দেবে", sslcommerz: "অনলাইন পেমেন্ট চালু (SSLCommerz" + (pay.sandbox ? " — স্যান্ডবক্স/পরীক্ষামূলক" : "") + ")", demo: "পরীক্ষামূলক গেটওয়ে চালু — আসল সাইটে ব্যবহার করবেন না" }[pay.gateway] || "";

  root.innerHTML = `
    ${onServer ? `<div class="private-note">${icon("wallet")}<div><b>অনলাইন পেমেন্ট</b><br><span>${esc(gwText)}</span><br><span>চালু/বন্ধ করতে সার্ভারের</span> <code>api/config.php</code> <span>ফাইলের</span> <code>payment</code> <span>অংশ দেখুন।</span></div></div>`
      : `<div class="private-note">${icon("info")}<div><b>শুধু অফিস আদায়</b><br><span>ফির হিসাব এখানে রাখা যাবে। শিক্ষার্থী পোর্টাল ও অনলাইন পেমেন্ট নিজস্ব সার্ভারে (PHP হোস্টিং) চালু হবে।</span></div></div>`}
    <div class="stat-cards fee-stats" id="fStats"></div>
    <div class="toolbar">
      <div class="search grow">${icon("search")}<input type="search" id="fq" placeholder="নাম, আইডি, রোল বা রসিদ নম্বর…"></div>
      <select id="fClass" aria-label="শ্রেণি"><option value="">সকল শ্রেণি</option>${CLASS_NAMES.map(c => `<option>${esc(c)}</option>`).join("")}</select>
      <select id="fCat" aria-label="ফির ধরন"><option value="">সকল ফি</option>${FEE_CATS.map(c => `<option>${esc(c)}</option>`).join("")}</select>
      <select id="fStatus" aria-label="অবস্থা"><option value="unpaid">বকেয়া</option><option value="overdue">মেয়াদোত্তীর্ণ</option><option value="paid">পরিশোধিত</option><option value="">সব</option></select>
      <span class="spacer"></span>
      <button class="btn btn-ghost" id="fRates">${icon("settings")}ফির হার</button>
      ${onServer ? `<button class="btn btn-ghost" id="fOnline">${icon("list")}অনলাইন লেনদেন</button>` : ""}
      <button class="btn btn-ghost" id="fOne">${icon("plus")}একক ফি</button>
      <button class="btn btn-primary" id="fBulk">${icon("plus")}ফি তৈরি করুন</button>
    </div>
    <p class="muted small" id="fCount"></p>
    <div class="table-wrap"><table class="table fee-table"><thead><tr><th class="sl">ক্রম</th><th>শিক্ষার্থী</th><th>শ্রেণি · রোল</th><th>ফির বিবরণ</th><th>পরিমাণ</th><th>শেষ তারিখ</th><th>অবস্থা</th><th></th></tr></thead><tbody id="fBody"></tbody></table></div>`;

  const filtered = () => {
    const q = $("#fq", root).value.trim().toLowerCase(), cls = $("#fClass", root).value, cat = $("#fCat", root).value, st = $("#fStatus", root).value;
    return invoices.filter(i => (!cls || i.className === cls) && (!cat || i.category === cat)
      && (!st || (st === "overdue" ? overdue(i) : st === "paid" ? i.status === "paid" : i.status !== "paid"))
      && (!q || [i.studentName, i.studentId, i.roll, i.receiptNo, i.tranId, i.title].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => String(b.dueDate || "").localeCompare(String(a.dueDate || "")) || CLASS_NAMES.indexOf(a.className) - CLASS_NAMES.indexOf(b.className) || (Number(a.roll) || 0) - (Number(b.roll) || 0));
  };
  const stats = () => {
    const due = invoices.filter(i => i.status !== "paid"), paid = invoices.filter(i => i.status === "paid");
    const m = thisMonth(), monthPaid = paid.filter(i => i.paidAt && new Date(i.paidAt).toISOString().slice(0, 7) === m);
    const sum = l => l.reduce((t, i) => t + Number(i.paidAmount ?? i.amount ?? 0), 0);
    $("#fStats", root).innerHTML = [["wallet", "মোট বকেয়া", tk(sum(due.map(i => ({ amount: i.amount }))))], ["alert", "মেয়াদোত্তীর্ণ ফি", bnNum(due.filter(overdue).length) + "টি"], ["check", "এ মাসে আদায়", tk(sum(monthPaid))], ["chart", "মোট আদায়", tk(sum(paid))]]
      .map(([i, l, n], j) => `<div class="stat-card tone-${j + 1}"><span class="stat-ic">${icon(i)}</span><div><b>${n}</b><small>${l}</small></div></div>`).join("");
  };
  const draw = () => {
    stats();
    const list = filtered();
    $("#fCount", root).textContent = `মোট (${bnNum(list.length)}) · ${tk(list.reduce((t, i) => t + Number(i.amount || 0), 0))}`;
    $("#fBody", root).innerHTML = list.length ? list.map((i, n) => `<tr data-id="${esc(i.id)}">
        <td class="sl">${bnNum(n + 1)}</td>
        <td><b>${esc(i.studentName || "")}</b><br><small class="muted">${esc(i.studentId || "")}</small></td>
        <td>${esc(i.className || "")}<br><small class="muted">রোল: ${esc(bnNum(i.roll || "—"))}</small></td>
        <td>${esc(i.title || i.category)}<br><small class="muted">${esc(i.category || "")}</small></td>
        <td><b>${tk(i.amount)}</b></td>
        <td>${i.dueDate ? fmtDate(i.dueDate, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
        <td>${i.status === "paid" ? `<span class="badge ok">পরিশোধিত</span><br><small class="muted">${esc(i.method || "")}</small>` : overdue(i) ? `<span class="badge no">মেয়াদোত্তীর্ণ</span>` : `<span class="badge warn">বকেয়া</span>`}</td>
        <td class="row-actions">${i.status === "paid"
          ? `<button class="btn btn-sm btn-ghost" data-rcpt title="রসিদ">${icon("printer")}রসিদ</button>`
          : `<button class="btn btn-sm btn-primary" data-collect>${icon("check")}আদায়</button><button class="btn btn-sm btn-ghost" data-edit title="সম্পাদনা">${icon("edit")}</button>`}
          <button class="btn btn-sm btn-ghost danger" data-del title="মুছুন">${icon("trash")}</button></td></tr>`).join("")
      : `<tr><td colspan="8">${emptyState("wallet", "কোনো ফি পাওয়া যায়নি", invoices.length ? "ফিল্টার পরিবর্তন করে দেখুন" : "“ফি তৈরি করুন” থেকে শ্রেণিভিত্তিক মাসিক বেতন, পরীক্ষা ফি ইত্যাদি তৈরি করুন")}</td></tr>`;
  };
  ["#fq", "#fClass", "#fCat", "#fStatus"].forEach(s => $(s, root).addEventListener("input", draw));
  $("#fBody", root).addEventListener("click", async e => {
    const b = e.target.closest("button"), id = e.target.closest("tr")?.dataset.id; if (!b || !id) return;
    const inv = invoices.find(i => i.id === id); if (!inv) return;
    if (b.hasAttribute("data-collect")) collect(inv, S, reload);
    if (b.hasAttribute("data-rcpt")) printReceipt([inv], S);
    if (b.hasAttribute("data-edit")) editInvoice(inv, students, reload);
    if (b.hasAttribute("data-del")) {
      if (!confirm(inv.status === "paid" ? "এই ফি পরিশোধিত। তবুও রেকর্ডটি মুছে ফেলবেন?" : "এই ফি মুছে ফেলবেন?")) return;
      try { await store.remove("invoices", id); toast("মুছে ফেলা হয়েছে"); reload(); } catch (err) { toast(err.message, "err"); }
    }
  });
  $("#fBulk", root).onclick = () => bulkCreate(students, invoices, rates, reload);
  $("#fOne", root).onclick = () => editInvoice(null, students, reload);
  $("#fRates", root).onclick = () => editRates(rates, r => { rates = r; });
  if (onServer) $("#fOnline", root).onclick = () => onlineLog(pay, students);
  draw();
}

/** Default amounts per class (settings/fees): { "<class>": { "ভর্তি ফি": 500, ... } } */
function editRates(rates, done) {
  const m = modal(`<h2 class="modal-title">ফির হার (শ্রেণিভিত্তিক)</h2>
    <p class="muted small">নতুন ফি তৈরির সময় এই পরিমাণ স্বয়ংক্রিয়ভাবে বসবে (পরে বদলানো যাবে)।</p>
    <form class="rate-form"><div class="table-wrap"><table class="table"><thead><tr><th>শ্রেণি</th>${RATE_CATS.map(c => `<th>${c} (৳)</th>`).join("")}</tr></thead><tbody>
      ${CLASS_NAMES.map(c => `<tr><td>${esc(c)}</td>${RATE_CATS.map(k => `<td><input type="number" min="0" step="1" inputmode="numeric" data-c="${esc(c)}" data-k="${k}" value="${esc(rates[c]?.[k] ?? "")}" aria-label="${esc(c)} ${k}"></td>`).join("")}</tr>`).join("")}
    </tbody></table></div>
    <div class="form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল</button><button class="btn btn-primary">সংরক্ষণ করুন</button></div></form>`, { wide: true });
  const f = $("form", m.el);
  $("[data-cancel]", f).onclick = m.close;
  f.onsubmit = async e => {
    e.preventDefault();
    const r = {};
    $$("input[data-c]", f).forEach(i => { if (i.value !== "") (r[i.dataset.c] ||= {})[i.dataset.k] = Number(i.value); });
    try { await store.set("settings", "fees", r); done(r); toast("ফির হার সংরক্ষিত হয়েছে"); m.close(); } catch (err) { toast(err.message, "err"); }
  };
}

/** Create the same due for every studying student of one class (or of all classes). */
function bulkCreate(students, invoices, rates, done) {
  const years = (() => { const y = new Date().getFullYear() + 1; return [y, y - 1, y - 2].map(String); })();
  const m = modal(`<h2 class="modal-title">ফি তৈরি করুন</h2>
    <p class="muted small">নির্বাচিত শ্রেণির সকল অধ্যয়নরত শিক্ষার্থীর জন্য ফি তৈরি হবে। একই ফি আগে তৈরি করা থাকলে আবার তৈরি হবে না।</p>
    <form class="form-grid">
      <label>ফির ধরন<select name="category">${FEE_CATS.map(c => `<option ${c === "মাসিক বেতন" ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label>শ্রেণি<select name="className"><option value="">সকল শ্রেণি</option>${CLASS_NAMES.map(c => `<option>${esc(c)}</option>`).join("")}</select></label>
      <label data-for="mon">মাস<input type="month" name="month" value="${thisMonth()}"></label>
      <label data-for="exm">পরীক্ষা<select name="exam">${EXAMS.map(x => `<option>${esc(x)}</option>`).join("")}</select></label>
      <label data-for="exm adm">বছর<select name="year">${years.map(y => `<option value="${y}" ${y === String(new Date().getFullYear()) ? "selected" : ""}>${bnNum(y)}</option>`).join("")}</select></label>
      <label data-for="oth">ফির নাম<input name="title" placeholder="যেমন: ক্রীড়া ফি, সেশন চার্জ"></label>
      <label>পরিমাণ (৳)<input type="number" name="amount" min="1" step="1" inputmode="numeric" placeholder="ফির হার থেকে"></label>
      <label>পরিশোধের শেষ তারিখ<input type="date" name="dueDate" required></label>
      <p class="muted small full" id="bInfo"></p>
      <div class="form-actions full"><button type="button" class="btn btn-ghost" data-cancel>বাতিল</button><button class="btn btn-primary">${icon("plus")}তৈরি করুন</button></div>
    </form>`);
  const f = $("form", m.el);
  const plan = () => {
    const cat = f.category.value, code = CAT_CODE[cat], cls = f.className.value;
    const period = code === "mon" ? f.month.value : code === "exm" ? `${f.year.value} ${f.exam.value}` : code === "adm" ? f.year.value : slug(f.title.value);
    const title = code === "mon" ? `মাসিক বেতন — ${monthLabel(f.month.value)}` : code === "exm" ? `${f.exam.value} ফি — ${bnNum(f.year.value)}` : code === "adm" ? `ভর্তি ফি — ${bnNum(f.year.value)}` : f.title.value.trim();
    const list = students.filter(s => isActive(s) && s.studentId && (!cls || s.className === cls));
    const noId = students.filter(s => isActive(s) && !s.studentId && (!cls || s.className === cls)).length;
    const amountFor = s => Number(f.amount.value) || Number(rates[s.className]?.[cat]) || 0;
    const items = list.map(s => ({ s, id: `${code}_${period}_${s.id}`.replace(/[\/\\\s]+/g, "_"), amount: amountFor(s) }));
    const exists = new Set(invoices.map(i => i.id));
    return { cat, period, title, items, fresh: items.filter(x => !exists.has(x.id) && x.amount > 0), noAmount: items.filter(x => !x.amount).length, noId };
  };
  const sync = () => {
    const code = CAT_CODE[f.category.value];
    $$("[data-for]", f).forEach(l => l.hidden = !l.dataset.for.split(" ").includes(code));
    if (code === "mon" && !f.dueDate.dataset.touched && f.month.value) f.dueDate.value = f.month.value + "-10";
    const p = plan();
    $("#bInfo", f).innerHTML = `শিক্ষার্থী: <b>${bnNum(p.items.length)}</b> জন · নতুন তৈরি হবে: <b>${bnNum(p.fresh.length)}</b>টি`
      + (p.items.length - p.fresh.length - p.noAmount > 0 ? ` · আগে থেকে আছে: ${bnNum(p.items.length - p.fresh.length - p.noAmount)}` : "")
      + (p.noAmount ? ` · <span class="no">পরিমাণ নেই: ${bnNum(p.noAmount)} (ফির হার দিন বা পরিমাণ লিখুন)</span>` : "")
      + (p.noId ? ` · <span class="no">স্টুডেন্ট আইডি নেই: ${bnNum(p.noId)} জন (বাদ যাবে)</span>` : "");
  };
  f.dueDate.addEventListener("input", () => { f.dueDate.dataset.touched = 1; });
  f.addEventListener("input", sync); sync();
  $("[data-cancel]", f).onclick = m.close;
  f.onsubmit = async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const p = plan();
    if (CAT_CODE[p.cat] === "oth" && !p.title) return toast("ফির নাম লিখুন", "err");
    if (!p.fresh.length) return toast("নতুন কোনো ফি তৈরি করার নেই", "err");
    const now = Date.now();
    try {
      await store.batchSet(p.fresh.map(({ s, id, amount }) => ({ col: "invoices", id, data: {
        studentRef: s.id, studentId: s.studentId, studentName: s.name || "", className: s.className || "", roll: s.roll || "",
        category: p.cat, title: p.title, period: p.period, amount, dueDate: f.dueDate.value, status: "unpaid", createdAt: now } })));
      toast(`${bnNum(p.fresh.length)}টি ফি তৈরি হয়েছে`); m.close(); done();
    } catch (err) { toast(err.message, "err"); }
  };
}

/** One due for one student (new or edit). */
function editInvoice(inv, students, done) {
  const active = students.filter(s => s.studentId).sort((a, b) => CLASS_NAMES.indexOf(a.className) - CLASS_NAMES.indexOf(b.className) || (Number(a.roll) || 0) - (Number(b.roll) || 0));
  const m = modal(`<h2 class="modal-title">${inv ? "ফি সম্পাদনা" : "একক ফি যোগ করুন"}</h2>
    <form class="form-grid">
      <label class="full">শিক্ষার্থী<select name="studentRef" required ${inv ? "disabled" : ""}><option value="">— নির্বাচন করুন —</option>${active.map(s => `<option value="${esc(s.id)}" ${inv?.studentRef === s.id ? "selected" : ""}>${esc(s.studentId)} — ${esc(s.name)} (${esc(s.className || "")}, রোল ${esc(bnNum(s.roll || "—"))})</option>`).join("")}</select></label>
      <label>ফির ধরন<select name="category">${FEE_CATS.map(c => `<option ${inv?.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label>ফির বিবরণ<input name="title" required value="${esc(inv?.title || "")}" placeholder="যেমন: মাসিক বেতন — জানুয়ারি"></label>
      <label>পরিমাণ (৳)<input type="number" name="amount" min="1" step="1" required value="${esc(inv?.amount ?? "")}"></label>
      <label>পরিশোধের শেষ তারিখ<input type="date" name="dueDate" required value="${esc(inv?.dueDate || today())}"></label>
      <label class="full">মন্তব্য<input name="note" value="${esc(inv?.note || "")}"></label>
      <div class="form-actions full"><button type="button" class="btn btn-ghost" data-cancel>বাতিল</button><button class="btn btn-primary">সংরক্ষণ করুন</button></div>
    </form>`);
  const f = $("form", m.el);
  $("[data-cancel]", f).onclick = m.close;
  f.onsubmit = async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const d = { category: f.category.value, title: f.title.value.trim(), amount: Number(f.amount.value), dueDate: f.dueDate.value, note: f.note.value.trim() };
    try {
      if (inv) await store.update("invoices", inv.id, d);
      else {
        const s = students.find(x => x.id === f.studentRef.value);
        await store.add("invoices", { ...d, studentRef: s.id, studentId: s.studentId, studentName: s.name || "", className: s.className || "", roll: s.roll || "", period: "", status: "unpaid", createdAt: Date.now() });
      }
      toast("সংরক্ষিত হয়েছে"); m.close(); done();
    } catch (err) { toast(err.message, "err"); }
  };
}

/** Record a payment received at the office, then offer the receipt. */
function collect(inv, S, done) {
  const m = modal(`<h2 class="modal-title">ফি আদায়</h2>
    <p><b>${esc(inv.studentName)}</b> (${esc(inv.studentId || "")}) — ${esc(inv.title)}</p>
    <form class="form-grid">
      <label>পরিমাণ (৳)<input type="number" name="paidAmount" min="1" step="1" required value="${esc(inv.amount)}"></label>
      <label>মাধ্যম<select name="method">${METHODS.map(x => `<option>${x}</option>`).join("")}</select></label>
      <label>তারিখ<input type="date" name="date" required value="${today()}" max="${today()}"></label>
      <label>লেনদেন / চেক নম্বর<input name="tranId" placeholder="ঐচ্ছিক"></label>
      <div class="form-actions full"><button type="button" class="btn btn-ghost" data-cancel>বাতিল</button><button class="btn btn-primary">${icon("check")}আদায় সম্পন্ন</button></div>
    </form>`);
  const f = $("form", m.el);
  $("[data-cancel]", f).onclick = m.close;
  f.onsubmit = async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const at = new Date(f.date.value + "T" + new Date().toTimeString().slice(0, 8)).getTime();
    const d = { status: "paid", paidAmount: Number(f.paidAmount.value), method: f.method.value, paidAt: isNaN(at) ? Date.now() : at, tranId: f.tranId.value.trim(), receiptNo: receiptNo() };
    try {
      await store.update("invoices", inv.id, d);
      toast("আদায় সম্পন্ন হয়েছে"); m.close(); done();
      if (confirm("রসিদ প্রিন্ট করবেন?")) printReceipt([{ ...inv, ...d }], S);
    } catch (err) { toast(err.message, "err"); }
  };
}

/** Money receipt — two copies (office + student) on one A4 page. */
export function printReceipt(list, S) {
  const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
  const one = (i, copy) => `<div class="r"><div class="h"><h1>${esc(S.nameBn || "")}</h1><div>${esc(S.address || "")}</div><h2>মানি রসিদ <small>(${copy})</small></h2></div>
    <table><tr><th>রসিদ নম্বর</th><td>${esc(i.receiptNo || i.tranId || "")}</td><th>তারিখ</th><td>${i.paidAt ? fmtDate(i.paidAt) : ""}</td></tr>
      <tr><th>শিক্ষার্থী</th><td>${esc(i.studentName)}</td><th>আইডি</th><td>${esc(i.studentId || "")}</td></tr>
      <tr><th>শ্রেণি</th><td>${esc(i.className || "")}</td><th>রোল</th><td>${esc(bnNum(i.roll || ""))}</td></tr>
      <tr><th>ফির বিবরণ</th><td colspan="3">${esc(i.title || i.category)}</td></tr>
      <tr><th>পরিমাণ</th><td><b>${tk(i.paidAmount ?? i.amount)}</b></td><th>মাধ্যম</th><td>${esc(i.method || "")}${i.tranId && i.tranId !== i.receiptNo ? " · " + esc(i.tranId) : ""}</td></tr></table>
    <div class="sig"><span>জমাদাতা</span><span>আদায়কারী</span></div></div>`;
  w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>রসিদ</title><style>body{font-family:"Noto Sans","Noto Serif Bengali",sans-serif;color:#111;margin:0}.r{border:1px dashed #888;padding:14px 18px;margin:0 0 14mm;page-break-inside:avoid}.h{text-align:center}h1{margin:0;font-size:20px}h2{font-size:16px;margin:6px 0 10px;display:inline-block;border:1px solid #333;padding:2px 14px}h2 small{font-weight:400}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:5px 8px;text-align:left;font-size:14px}th{background:#f2f4f8;width:18%;font-weight:600}.sig{display:flex;justify-content:space-between;margin-top:34px;font-size:13px}.sig span{border-top:1px solid #333;padding-top:3px;min-width:120px;text-align:center}@page{size:A4;margin:12mm}</style></head><body>
    ${list.map(i => one(i, "অফিস কপি") + one(i, "শিক্ষার্থী কপি")).join("")}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

function onlineLog(pay, students) {
  const name = Object.fromEntries(students.map(s => [s.id, `${s.name} (${s.studentId || ""})`]));
  const st = { paid: ["সফল", "ok"], pending: ["অসম্পূর্ণ", "warn"], failed: ["ব্যর্থ", "no"], cancelled: ["বাতিল", "no"] };
  modal(`<h2 class="modal-title">অনলাইন লেনদেন</h2>
    <div class="table-wrap"><table class="table"><thead><tr><th>সময়</th><th>লেনদেন নম্বর</th><th>শিক্ষার্থী</th><th>পরিমাণ</th><th>মাধ্যম</th><th>অবস্থা</th></tr></thead><tbody>
    ${pay.rows.length ? pay.rows.map(r => `<tr><td>${fmtDate(Number(r.created_at), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</td><td><code>${esc(r.tran_id)}</code></td><td>${esc(name[r.student_ref] || r.student_ref)}</td><td>${tk(r.amount)}</td><td>${esc(r.method || r.gateway)}</td><td><span class="badge ${(st[r.status] || ["", "warn"])[1]}">${(st[r.status] || [r.status])[0]}</span></td></tr>`).join("")
      : `<tr><td colspan="6">${emptyState("list", "এখনো কোনো অনলাইন লেনদেন নেই")}</td></tr>`}
    </tbody></table></div>`, { wide: true });
}

/** Fee summary + portal account controls inside the student profile. */
export async function studentFeesBox(box, x, S) {
  const [inv, accounts] = await Promise.all([store.list("invoices", { where: { studentRef: x.id } }).catch(() => []), store.portalAdmin.accounts().catch(() => [])]);
  const onServer = store.MODE === "api";
  const acc = accounts.find(a => a.student_ref === x.id);
  const due = inv.filter(i => i.status !== "paid"), sum = due.reduce((t, i) => t + Number(i.amount || 0), 0);
  box.innerHTML = `<div class="stu-portal">
      <div><h4>${icon("wallet")}ফি</h4><p>${due.length ? `বকেয়া: <b class="no">${tk(sum)}</b> (${bnNum(due.length)}টি ফি)` : `<span class="ok">কোনো বকেয়া নেই</span>`} · পরিশোধিত: ${bnNum(inv.length - due.length)}টি</p></div>
      <div><h4>${icon("key")}শিক্ষার্থী পোর্টাল</h4>${!onServer ? `<p class="muted small">নিজস্ব সার্ভারে (PHP হোস্টিং) চালু হবে।</p>`
        : !x.studentId ? `<p class="muted small">আগে স্টুডেন্ট আইডি দিন।</p>`
        : `<p>${acc ? `অ্যাকাউন্ট চালু · লগইন আইডি: <b>${esc(acc.sid)}</b>${acc.must_change == 1 ? ` · <span class="badge warn">প্রথম লগইন বাকি</span>` : ""}${Number(acc.last_login) ? `<br><small class="muted">সর্বশেষ লগইন: ${fmtDate(Number(acc.last_login))}</small>` : ""}` : `<span class="muted">অ্যাকাউন্ট নেই</span>`}</p>
          <div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-preset>${icon("key")}${acc ? "নতুন পাসওয়ার্ড দিন" : "অ্যাকাউন্ট তৈরি করুন"}</button>${acc ? `<button type="button" class="btn btn-sm btn-ghost danger" data-poff>বন্ধ করুন</button>` : ""}</div>`}</div>
    </div>`;
  $("[data-preset]", box)?.addEventListener("click", async () => {
    if (acc && !confirm("আগের পাসওয়ার্ড আর কাজ করবে না। নতুন পাসওয়ার্ড তৈরি করবেন?")) return;
    try { const r = await store.portalAdmin.reset(x.id); printSlip(x, r, S); studentFeesBox(box, x, S); } catch (err) { toast(err.message, "err"); }
  });
  $("[data-poff]", box)?.addEventListener("click", async () => {
    if (!confirm("এই শিক্ষার্থীর পোর্টাল অ্যাকাউন্ট বন্ধ করবেন?")) return;
    try { await store.portalAdmin.disable(x.id); toast("অ্যাকাউন্ট বন্ধ করা হয়েছে"); studentFeesBox(box, x, S); } catch (err) { toast(err.message, "err"); }
  });
}

/** The login slip handed to the student / guardian (the password is shown only here). */
function printSlip(x, r, S) {
  const url = new URL("portal.html", location.href).href;
  const m = modal(`<h2 class="modal-title">পোর্টাল লগইন তথ্য</h2>
    <p>এই তথ্য শিক্ষার্থী/অভিভাবককে দিন। পাসওয়ার্ডটি আর দেখা যাবে না — প্রিন্ট করুন বা লিখে রাখুন। প্রথম লগইনে পাসওয়ার্ড বদলাতে হবে।</p>
    <table class="table kv"><tr><th>শিক্ষার্থী</th><td>${esc(x.name)}</td></tr><tr><th>লগইন আইডি</th><td><b>${esc(r.sid)}</b></td></tr><tr><th>পাসওয়ার্ড</th><td><b class="pw-show">${esc(r.password)}</b></td></tr><tr><th>ঠিকানা</th><td>${esc(url)}</td></tr></table>
    <div class="form-actions"><button class="btn btn-ghost" data-close>বন্ধ করুন</button><button class="btn btn-primary" data-pr>${icon("printer")}স্লিপ প্রিন্ট</button></div>`);
  $("[data-close]", m.el).onclick = m.close;
  $("[data-pr]", m.el).onclick = () => {
    const w = window.open("", "_blank"); if (!w) return toast("পপ-আপ চালু করুন", "err");
    w.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>লগইন স্লিপ</title><style>body{font-family:"Noto Sans","Noto Serif Bengali",sans-serif;margin:0}.s{border:1px dashed #666;padding:16px 20px;max-width:150mm;margin:10mm auto}h1{font-size:18px;margin:0;text-align:center}h2{font-size:15px;text-align:center;margin:4px 0 12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{width:34%;background:#f2f4f8}p{font-size:13px}b{font-size:16px;letter-spacing:.5px}</style></head><body><div class="s">
      <h1>${esc(S.nameBn || "")}</h1><h2>শিক্ষার্থী পোর্টাল — লগইন তথ্য</h2>
      <table><tr><th>শিক্ষার্থী</th><td>${esc(x.name)} (${esc(x.className || "")}, রোল ${esc(bnNum(x.roll || ""))})</td></tr><tr><th>লগইন আইডি</th><td><b>${esc(r.sid)}</b></td></tr><tr><th>পাসওয়ার্ড</th><td><b>${esc(r.password)}</b></td></tr><tr><th>ওয়েবসাইট</th><td>${esc(url)}</td></tr></table>
      <p>প্রথমবার লগইনের পর নিজের পাসওয়ার্ড দিন। পাসওয়ার্ড কাউকে জানাবেন না। ভুলে গেলে অফিসে যোগাযোগ করুন।</p></div><script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  };
}
