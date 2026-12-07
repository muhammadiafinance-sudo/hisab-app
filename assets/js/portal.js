// শিক্ষার্থী পোর্টাল — student / guardian portal (portal.html).
// Login with the student ID and the password from the madrasha office; the first
// login asks for a new password. Then: profile, results (marksheets), fees with
// online payment (when the server has a gateway switched on), notices and routines.
// Works only with the madrasha's own server (PHP); see api/portal.php.
import { $, $$, esc, safeUrl, bnNum, fmtDate, toast, icon, hydrateIcons, avatar } from "./common.js";
import { addDict, L } from "./i18n.js";
import * as store from "./store.js";
import { screenSheet, printSheets } from "./marksheet.js";
import { printReceipt } from "./fees.js";

const tk = n => "৳ " + bnNum((Math.round(Number(n || 0) * 100) / 100).toLocaleString("en-IN"));
const TABS = [["profile", "user", "প্রোফাইল"], ["results", "chart", "ফলাফল"], ["fees", "wallet", "ফি ও পেমেন্ট"], ["notices", "bell", "নোটিশ ও রুটিন"]];
const toLatin = s => String(s).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));

addDict({
  "শিক্ষার্থী লগইন": "Student login", "স্টুডেন্ট আইডি": "Student ID", "পাসওয়ার্ড": "Password", "লগইন করুন": "Log in", "লগআউট": "Log out",
  "আইডি ও প্রথম পাসওয়ার্ড মাদ্রাসা অফিস থেকে সংগ্রহ করুন। পাসওয়ার্ড ভুলে গেলে অফিসে যোগাযোগ করুন।": "Collect your ID and first password from the madrasha office. If you forget your password, contact the office.",
  "নতুন পাসওয়ার্ড দিন": "Set a new password", "নিরাপত্তার জন্য প্রথমবার লগইনের পর নিজের পাসওয়ার্ড দিন।": "For your security, please set your own password after the first login.",
  "বর্তমান পাসওয়ার্ড": "Current password", "নতুন পাসওয়ার্ড": "New password", "নতুন পাসওয়ার্ড আবার লিখুন": "Repeat new password", "পাসওয়ার্ড সংরক্ষণ করুন": "Save password",
  "কমপক্ষে ৬ অক্ষর": "At least 6 characters", "দুটি পাসওয়ার্ড মেলেনি": "The two passwords do not match", "পাসওয়ার্ড পরিবর্তন হয়েছে": "Password changed",
  "প্রোফাইল": "Profile", "ফি ও পেমেন্ট": "Fees & payment", "নোটিশ ও রুটিন": "Notices & routine", "পাসওয়ার্ড পরিবর্তন": "Change password",
  "ব্যক্তিগত তথ্য": "Personal details", "পিতা-মাতা / অভিভাবক": "Parents / guardian", "ঠিকানা": "Address",
  "শিক্ষাবর্ষ": "Session", "জন্ম তারিখ": "Date of birth", "লিঙ্গ": "Gender", "রক্তের গ্রুপ": "Blood group", "অবস্থা": "Status", "পিতার নাম": "Father's name", "মাতার নাম": "Mother's name",
  "অভিভাবকের মোবাইল": "Guardian's mobile", "বর্তমান ঠিকানা": "Present address", "স্থায়ী ঠিকানা": "Permanent address", "বিভাগ": "Group",
  "তথ্যে ভুল থাকলে মাদ্রাসা অফিসে জানান।": "If any detail is wrong, please inform the madrasha office.",
  "এখনো কোনো প্রকাশিত ফলাফল নেই": "No published results yet", "ফলাফল প্রকাশিত হলে এখানে দেখা যাবে।": "Results will appear here once published.",
  "মার্কশিট প্রিন্ট": "Print marksheet", "জিপিএ": "GPA",
  "মোট বকেয়া": "Total due", "বকেয়া ফি": "Fees due", "পরিশোধিত ফি": "Paid fees", "কোনো বকেয়া নেই": "Nothing due", "শেষ তারিখ": "Due date", "পরিমাণ": "Amount",
  "মেয়াদোত্তীর্ণ": "Overdue", "বকেয়া": "Due", "পরিশোধিত": "Paid", "রসিদ": "Receipt", "সব বাছাই করুন": "Select all",
  "অনলাইনে পরিশোধ করুন": "Pay online", "বাছাই করা ফি": "Selected fees", "পেমেন্ট পাতায় যাওয়া হচ্ছে…": "Going to the payment page…",
  "বিকাশ, নগদ, রকেট বা কার্ডে পরিশোধ করা যাবে।": "You can pay with bKash, Nagad, Rocket or a card.",
  "অনলাইন পেমেন্ট এখনো চালু হয়নি — ফি মাদ্রাসা অফিসে জমা দিন।": "Online payment is not available yet — please pay the fees at the madrasha office.",
  "পরীক্ষামূলক পেমেন্ট — কোনো টাকা কাটা হবে না।": "Test payment — no money will be charged.",
  "পেমেন্ট সফল হয়েছে। ধন্যবাদ!": "Payment successful. Thank you!", "পেমেন্ট সম্পন্ন হয়নি। আবার চেষ্টা করুন।": "The payment was not completed. Please try again.", "পেমেন্ট বাতিল করা হয়েছে।": "The payment was cancelled.",
  "অনলাইন লেনদেন": "Online transactions", "লেনদেন নম্বর": "Transaction no.", "সফল": "Successful", "অসম্পূর্ণ": "Incomplete", "ব্যর্থ": "Failed", "বাতিল": "Cancelled",
  "এখনো কোনো ফি নেই": "No fees yet", "সাম্প্রতিক নোটিশ": "Recent notices", "রুটিন": "Routine", "কোনো নোটিশ নেই": "No notices", "কোনো রুটিন নেই": "No routine",
  "সকল": "All", "প্রোফাইল, ফলাফল, ফি পরিশোধ, নোটিশ ও রুটিন": "Profile, results, fee payment, notices and routine", "দেখুন": "View", "রোল": "Roll", "আইডি": "ID",
  "শিক্ষার্থী পোর্টাল শুধু মাদ্রাসার নিজস্ব সার্ভারে চালু হয়।": "The student portal works only on the madrasha's own server.",
  "শিক্ষার্থী পোর্টাল শীঘ্রই চালু হবে": "The student portal is coming soon", "তথ্য লোড করা যায়নি। পরে আবার চেষ্টা করুন।": "Could not load the information. Please try again later."
});

export async function portalPage({ S, noticeItem, showNotice }) {
  const root = $("#portal");
  if (!(await store.portal.available().catch(() => false))) {
    root.innerHTML = `<div class="card portal-off">${icon("lock")}<h2>শিক্ষার্থী পোর্টাল শীঘ্রই চালু হবে</h2><p class="muted">শিক্ষার্থী পোর্টাল শুধু মাদ্রাসার নিজস্ব সার্ভারে চালু হয়।</p></div>`;
    return;
  }
  let me;
  try { me = await store.portal.me(); } catch { root.innerHTML = `<div class="empty">তথ্য লোড করা যায়নি। পরে আবার চেষ্টা করুন।</div>`; return; }
  if (!me.student) return loginForm();
  if (me.mustChange) return passwordForm(true);
  return dashboard();

  function loginForm() {
    root.innerHTML = `<div class="card portal-login">
      <h2>${icon("key")}<span>শিক্ষার্থী লগইন</span></h2>
      <form id="pLogin" class="form-grid one">
        <label>স্টুডেন্ট আইডি<input name="sid" required inputmode="numeric" autocomplete="username" placeholder="যেমন: 2601001"></label>
        <label>পাসওয়ার্ড<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn btn-primary btn-block">লগইন করুন</button>
      </form>
      <p class="muted small">আইডি ও প্রথম পাসওয়ার্ড মাদ্রাসা অফিস থেকে সংগ্রহ করুন। পাসওয়ার্ড ভুলে গেলে অফিসে যোগাযোগ করুন।</p></div>`;
    hydrateIcons(root);
    const f = $("#pLogin");
    f.onsubmit = async e => {
      e.preventDefault();
      const b = $("button", f); b.disabled = true;
      try {
        const r = await store.portal.login(toLatin(f.sid.value.trim()), f.password.value);
        if (r.mustChange) passwordForm(true, f.password.value); else dashboard();
      } catch (err) { toast(err.message, "err"); b.disabled = false; }
    };
  }

  function passwordForm(first, current = "", box = root) {
    box.innerHTML = `<div class="card portal-login">
      <h2>${icon("lock")}<span>${first ? "নতুন পাসওয়ার্ড দিন" : "পাসওয়ার্ড পরিবর্তন"}</span></h2>
      ${first ? `<p class="muted small">নিরাপত্তার জন্য প্রথমবার লগইনের পর নিজের পাসওয়ার্ড দিন।</p>` : ""}
      <form class="form-grid one">
        <label ${current ? "hidden" : ""}>বর্তমান পাসওয়ার্ড<input name="current" type="password" ${current ? "" : "required"} autocomplete="current-password"></label>
        <label>নতুন পাসওয়ার্ড<input name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="কমপক্ষে ৬ অক্ষর"></label>
        <label>নতুন পাসওয়ার্ড আবার লিখুন<input name="password2" type="password" required minlength="6" autocomplete="new-password"></label>
        <button class="btn btn-primary btn-block">পাসওয়ার্ড সংরক্ষণ করুন</button>
      </form></div>`;
    hydrateIcons(box);
    const f = $("form", box);
    f.onsubmit = async e => {
      e.preventDefault();
      if (f.password.value !== f.password2.value) return toast(L("দুটি পাসওয়ার্ড মেলেনি", "The two passwords do not match"), "err");
      try { await store.portal.changePassword(current || f.current.value, f.password.value); toast(L("পাসওয়ার্ড পরিবর্তন হয়েছে", "Password changed")); if (first) dashboard(); else f.reset(); }
      catch (err) { toast(err.message, "err"); }
    };
  }

  async function dashboard() {
    root.innerHTML = `<div class="loading">${L("লোড হচ্ছে…", "Loading…")}</div>`;
    let D;
    try { D = await store.portal.data(); } catch (err) { if (err.status === 401) return loginForm(); root.innerHTML = `<div class="empty">তথ্য লোড করা যায়নি। পরে আবার চেষ্টা করুন।</div>`; return; }
    const p = D.profile;
    root.innerHTML = `
      <div class="card portal-head">
        ${avatar(p.photoUrl, p.name, "avatar portal-av")}
        <div class="ph-txt"><h2>${esc(p.name || "")}</h2>${p.nameEn ? `<p class="muted">${esc(p.nameEn)}</p>` : ""}
          <p class="ph-tags"><span class="chip">${esc(p.className || "")}${p.group ? " · " + esc(p.group) : ""}</span><span class="chip"><span>রোল</span>: ${esc(bnNum(p.roll || "—"))}</span><span class="chip"><span>আইডি</span>: ${esc(p.studentId || "")}</span></p></div>
        <button class="btn btn-ghost" id="pOut">${icon("logout")}লগআউট</button>
      </div>
      <div class="portal-tabs" role="tablist">${TABS.map(([k, i, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="false">${icon(i)}<span>${t}</span></button>`).join("")}</div>
      <div id="pTab" class="portal-body"></div>`;
    hydrateIcons(root);
    $("#pOut").onclick = async () => { await store.portal.logout().catch(() => { }); history.replaceState(null, "", location.pathname); loginForm(); };
    const show = k => {
      if (!TABS.some(t => t[0] === k)) k = "profile";
      $$("[data-tab]", root).forEach(b => b.setAttribute("aria-selected", b.dataset.tab === k));
      const tb = $(".portal-tabs", root), on = $(`[data-tab="${k}"]`, tb); tb.scrollLeft = Math.max(0, on.offsetLeft - 16);
      const box = $("#pTab");
      ({ profile, results, fees, notices })[k](box);
      hydrateIcons(box);
    };
    $(".portal-tabs", root).addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) { history.replaceState(null, "", "#" + b.dataset.tab); show(b.dataset.tab); } });
    const [tab, q] = location.hash.slice(1).split("?");
    show(tab || "profile");
    // back from the payment gateway
    const ret = new URLSearchParams(q || "").get("pay");
    if (ret) {
      toast(ret === "success" ? L("পেমেন্ট সফল হয়েছে। ধন্যবাদ!", "Payment successful. Thank you!") : ret === "cancel" ? L("পেমেন্ট বাতিল করা হয়েছে।", "The payment was cancelled.") : L("পেমেন্ট সম্পন্ন হয়নি। আবার চেষ্টা করুন।", "The payment was not completed. Please try again."), ret === "success" ? "ok" : "err");
      history.replaceState(null, "", location.pathname + "#fees");
    }

    function profile(box) {
      const kv = rows => `<table class="table kv">${rows.filter(r => r[1]).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</table>`;
      box.innerHTML = `<div class="portal-grid">
        <section class="card"><h3>ব্যক্তিগত তথ্য</h3>${kv([["শিক্ষাবর্ষ", p.session], ["জন্ম তারিখ", p.dob ? fmtDate(p.dob) : ""], ["লিঙ্গ", p.gender], ["রক্তের গ্রুপ", p.blood], ["অবস্থা", p.status || "অধ্যয়নরত"]])}</section>
        <section class="card"><h3>পিতা-মাতা / অভিভাবক</h3>${kv([["পিতার নাম", p.fatherName], ["মাতার নাম", p.motherName], ["অভিভাবকের মোবাইল", p.guardianPhone]])}</section>
        <section class="card"><h3>ঠিকানা</h3>${kv([["বর্তমান ঠিকানা", p.address], ["স্থায়ী ঠিকানা", p.permanentAddress]])}</section>
        <section id="pPass"></section>
      </div><p class="muted small">তথ্যে ভুল থাকলে মাদ্রাসা অফিসে জানান।</p>`;
      passwordForm(false, "", $("#pPass", box));
    }

    function results(box) {
      const list = [...D.results].sort((a, b) => (b.year || 0) - (a.year || 0) || (b.createdAt || 0) - (a.createdAt || 0));
      if (!list.length) { box.innerHTML = `<div class="empty"><b>এখনো কোনো প্রকাশিত ফলাফল নেই</b><br>ফলাফল প্রকাশিত হলে এখানে দেখা যাবে।</div>`; return; }
      box.innerHTML = `<div class="portal-results"><div class="pr-list">${list.map((r, i) => `<button type="button" data-r="${i}" class="pr-item"><b>${esc(r.exam)}</b><small>${bnNum(r.year)} · ${esc(r.className)}</small></button>`).join("")}</div><div id="pSheet"></div></div>`;
      const open = i => {
        $$("[data-r]", box).forEach(b => b.classList.toggle("active", b.dataset.r == i));
        const r = list[i];
        $("#pSheet", box).innerHTML = `<p class="no-print"><button class="btn btn-primary" data-pr>${icon("printer")}মার্কশিট প্রিন্ট</button></p>${screenSheet(r, S)}`;
        hydrateIcons(box);
        $("[data-pr]", box).onclick = () => printSheets([r], S);
      };
      box.onclick = e => { const b = e.target.closest("[data-r]"); if (b) open(Number(b.dataset.r)); };
      open(0);
    }

    function fees(box) {
      const unpaid = D.invoices.filter(i => i.status !== "paid"), paid = D.invoices.filter(i => i.status === "paid");
      const today = new Date().toISOString().slice(0, 10);
      const canPay = D.gateway !== "none" && unpaid.length;
      const st = { paid: ["সফল", "ok"], pending: ["অসম্পূর্ণ", "warn"], failed: ["ব্যর্থ", "no"], cancelled: ["বাতিল", "no"] };
      box.innerHTML = `
        <div class="fee-sum card"><div><small>মোট বকেয়া</small><b>${tk(unpaid.reduce((t, i) => t + Number(i.amount || 0), 0))}</b></div>
          <p class="muted small">${D.gateway === "none" ? "অনলাইন পেমেন্ট এখনো চালু হয়নি — ফি মাদ্রাসা অফিসে জমা দিন।" : D.gateway === "demo" ? "পরীক্ষামূলক পেমেন্ট — কোনো টাকা কাটা হবে না।" : "বিকাশ, নগদ, রকেট বা কার্ডে পরিশোধ করা যায়।"}</p></div>
        <section class="card"><h3>বকেয়া ফি</h3>${unpaid.length ? `
          <div class="table-wrap"><table class="table"><thead><tr>${canPay ? `<th class="sl"><input type="checkbox" id="pAll" checked aria-label="সব বাছাই করুন"></th>` : ""}<th>ফির বিবরণ</th><th>শেষ তারিখ</th><th>পরিমাণ</th></tr></thead><tbody>
          ${unpaid.map(i => `<tr>${canPay ? `<td class="sl"><input type="checkbox" data-inv="${esc(i.id)}" checked aria-label="${esc(i.title)}"></td>` : ""}<td>${esc(i.title)}${i.dueDate && i.dueDate < today ? ` <span class="badge no">মেয়াদোত্তীর্ণ</span>` : ""}</td><td>${i.dueDate ? fmtDate(i.dueDate) : "—"}</td><td><b>${tk(i.amount)}</b></td></tr>`).join("")}</tbody></table></div>
          ${canPay ? `<div class="pay-bar"><span>বাছাই করা ফি: <b id="pTotal"></b></span><button class="btn btn-primary" id="pPay">${icon("wallet")}অনলাইনে পরিশোধ করুন</button></div>` : ""}`
          : `<div class="empty">কোনো বকেয়া নেই</div>`}</section>
        <section class="card"><h3>পরিশোধিত ফি</h3>${paid.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>ফির বিবরণ</th><th>তারিখ</th><th>পরিমাণ</th><th></th></tr></thead><tbody>
          ${paid.map(i => `<tr><td>${esc(i.title)}<br><small class="muted">${esc(i.method || "")}</small></td><td>${i.paidAt ? fmtDate(i.paidAt) : ""}</td><td>${tk(i.paidAmount ?? i.amount)}</td><td><button class="btn btn-sm btn-ghost" data-rc="${esc(i.id)}">${icon("printer")}রসিদ</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">এখনো কোনো ফি নেই</div>`}</section>
        ${D.payments.length ? `<section class="card"><h3>অনলাইন লেনদেন</h3><div class="table-wrap"><table class="table"><thead><tr><th>তারিখ</th><th>লেনদেন নম্বর</th><th>পরিমাণ</th><th>অবস্থা</th></tr></thead><tbody>
          ${D.payments.map(r => `<tr><td>${fmtDate(Number(r.created_at))}</td><td><code>${esc(r.tran_id)}</code></td><td>${tk(r.amount)}</td><td><span class="badge ${(st[r.status] || ["", "warn"])[1]}">${(st[r.status] || [r.status])[0]}</span></td></tr>`).join("")}</tbody></table></div></section>` : ""}`;
      const boxes = () => $$("[data-inv]", box);
      const total = () => { const sel = boxes().filter(c => c.checked).map(c => c.dataset.inv); const t = $("#pTotal", box); if (t) t.textContent = tk(unpaid.filter(i => sel.includes(i.id)).reduce((s, i) => s + Number(i.amount || 0), 0)); const b = $("#pPay", box); if (b) b.disabled = !sel.length; return sel; };
      $("#pAll", box)?.addEventListener("change", e => { boxes().forEach(c => c.checked = e.target.checked); total(); });
      box.addEventListener("change", e => { if (e.target.matches("[data-inv]")) total(); });
      total();
      $("#pPay", box)?.addEventListener("click", async e => {
        const sel = total(); if (!sel.length) return;
        e.target.disabled = true;
        try { toast(L("পেমেন্ট পাতায় যাওয়া হচ্ছে…", "Going to the payment page…")); const r = await store.portal.pay(sel); location.href = r.url; }
        catch (err) { toast(err.message, "err"); e.target.disabled = false; }
      });
      box.addEventListener("click", e => { const b = e.target.closest("[data-rc]"); if (b) printReceipt([{ ...D.invoices.find(i => i.id === b.dataset.rc), studentName: p.name, studentId: p.studentId, className: p.className, roll: p.roll }], S); });
    }

    function notices(box) {
      box.innerHTML = `<div class="portal-grid two">
        <section class="card"><h3>সাম্প্রতিক নোটিশ</h3><div class="list" id="pNotices">${D.notices.length ? D.notices.slice(0, 15).map(noticeItem).join("") : `<div class="empty">কোনো নোটিশ নেই</div>`}</div></section>
        <section class="card"><h3>রুটিন</h3>${D.routines.length ? `<div class="table-wrap"><table class="table"><tbody>${D.routines.map(x => `<tr><td><b>${esc(x.title)}</b><br><small class="muted">${esc(x.className || "সকল")} · ${esc(x.type || "ক্লাস রুটিন")}</small>${x.details ? `<div class="prose pre small">${esc(x.details)}</div>` : ""}</td><td>${safeUrl(x.fileUrl) ? `<a class="btn btn-sm btn-ghost" href="${esc(safeUrl(x.fileUrl))}" target="_blank" rel="noopener">দেখুন</a>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">কোনো রুটিন নেই</div>`}</section>
      </div>`;
      $("#pNotices", box).addEventListener("click", e => { const a = e.target.closest(".notice-item"); if (!a) return; e.preventDefault(); const x = D.notices.find(n => n.id === new URL(a.href).searchParams.get("id")); if (x) showNotice(x); });
    }
  }
}
