// গুরুত্বপূর্ণ কাগজপত্র — the institution's important documents (admin only).
// Each record in the private "importantDocs" collection holds a title, category, date,
// memo / reference number, a note and one or more scanned files (PDF or JPEG, each under
// 500 KB). The files are stored the same way as staff documents (store.uploadPrivate):
// admin-only, never published on the website.
import { $, $$, esc, bnNum, fmtDate, toast, modal, icon, emptyState } from "./common.js";
import * as store from "./store.js";

export const DOC_CATS = ["প্রতিষ্ঠান ও স্বীকৃতি", "এমপিও ও সরকারি চিঠি", "বোর্ড ও পরীক্ষা", "কমিটি ও রেজুলেশন", "জমি ও সম্পত্তি", "হিসাব ও অডিট", "চুক্তি ও অন্যান্য দলিল", "অন্যান্য"];
const LIMIT = 500 * 1024;
const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const kb = n => bnNum(Math.max(1, Math.round(n / 1024))) + " KB";
const isPdf = f => /pdf$/i.test(f.type || "") || /\.pdf$/i.test(f.name || "");

export async function importantDocsView(root, { USER }) {
  let all = await store.list("importantDocs");
  root.innerHTML = `
    <div class="private-note">${icon("lock")}<div><b>গোপন সংরক্ষণ</b><br><span>প্রতিষ্ঠানের গুরুত্বপূর্ণ কাগজপত্র (স্বীকৃতি, এমপিও, জমির দলিল, রেজুলেশন ইত্যাদি) PDF বা JPEG আকারে রাখুন — প্রতিটি ফাইল ৫০০ KB-এর মধ্যে। শুধু লগইন করা অ্যাডমিন দেখতে পারবেন, ওয়েবসাইটে প্রকাশিত হবে না।</span></div></div>
    <div class="toolbar">
      <div class="search grow">${icon("search")}<input type="search" id="dq" placeholder="শিরোনাম, স্মারক নম্বর বা মন্তব্য…"></div>
      <select id="dCat"><option value="">সকল ধরন</option>${DOC_CATS.map(c => `<option>${esc(c)}</option>`).join("")}</select>
      <span class="spacer"></span>
      <button class="btn btn-primary" id="dAdd">${icon("plus")}নতুন কাগজ যোগ করুন</button>
    </div>
    <p class="muted small" id="dCount"></p>
    <div id="dList"></div>`;

  const filtered = () => {
    const q = $("#dq", root).value.trim().toLowerCase(), cat = $("#dCat", root).value;
    return all.filter(d => (!cat || d.category === cat) && (!q || [d.title, d.refNo, d.note, d.category, ...(d.files || []).map(f => f.name)].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => String(b.docDate || "").localeCompare(String(a.docDate || "")) || (b.createdAt || 0) - (a.createdAt || 0));
  };
  const card = d => {
    const files = d.files || [], size = files.reduce((n, f) => n + (f.size || 0), 0);
    return `<article class="doc-card">
      <div class="dc-top"><span class="dc-ic">${icon(files.some(f => !isPdf(f)) && !files.some(isPdf) ? "image" : "file")}</span>
        <div class="dc-t"><h3>${esc(d.title)}</h3><span class="chip">${esc(d.category || "অন্যান্য")}</span></div></div>
      <dl class="dc-meta">
        ${d.docDate ? `<div><dt>তারিখ</dt><dd>${fmtDate(d.docDate)}</dd></div>` : ""}
        ${d.refNo ? `<div><dt>স্মারক / নম্বর</dt><dd>${esc(d.refNo)}</dd></div>` : ""}
        <div><dt>ফাইল</dt><dd>${bnNum(files.length)}${size ? ` · ${kb(size)}` : ""}</dd></div>
      </dl>
      ${d.note ? `<p class="dc-note">${esc(d.note)}</p>` : ""}
      <div class="dc-files">${files.map((f, i) => `<button type="button" class="doc-chip" data-open="${esc(d.id)}:${i}" title="খুলুন">${icon(isPdf(f) ? "file" : "image", "sm")}<span>${esc(f.name || "ফাইল " + bnNum(i + 1))}</span></button>`).join("") || `<span class="muted small">কোনো ফাইল নেই</span>`}</div>
      <div class="dc-act"><button class="btn btn-sm btn-ghost" data-edit="${esc(d.id)}">${icon("edit")}সম্পাদনা</button><button class="btn btn-sm btn-ghost danger-txt" data-del="${esc(d.id)}">${icon("trash")}মুছুন</button></div>
    </article>`;
  };
  const draw = () => {
    const f = filtered();
    $("#dCount", root).textContent = f.length ? `মোট ${bnNum(f.length)}টি কাগজ` : "";
    $("#dList", root).innerHTML = f.length ? `<div class="doc-grid">${f.map(card).join("")}</div>`
      : `<div class="table-empty">${all.length ? emptyState("search", "কিছু পাওয়া যায়নি", "অন্য কিছু লিখে খুঁজে দেখুন", "in-card") : emptyState("folder", "এখনো কোনো কাগজ রাখা হয়নি", "\"নতুন কাগজ যোগ করুন\" বাটনে ক্লিক করে প্রতিষ্ঠানের গুরুত্বপূর্ণ কাগজপত্র রাখুন", "in-card")}</div>`;
  };
  const reload = async () => { all = await store.list("importantDocs"); draw(); };
  $("#dq", root).addEventListener("input", draw);
  $("#dCat", root).addEventListener("change", draw);
  $("#dAdd", root).onclick = () => editDoc(null, reload, USER);
  $("#dList", root).addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.open) { const [id, i] = b.dataset.open.split(":"); const d = all.find(x => x.id === id); store.openPrivate(d?.files?.[i]?.ref).catch(err => toast(err.message, "err")); }
    if (b.dataset.edit) editDoc(all.find(x => x.id === b.dataset.edit), reload, USER);
    if (b.dataset.del) {
      const d = all.find(x => x.id === b.dataset.del);
      if (!confirm(`"${d.title}" ও এর সব ফাইল স্থায়ীভাবে মুছে ফেলবেন?`)) return;
      try {
        await store.remove("importantDocs", d.id);
        for (const f of d.files || []) await store.removePrivate(f.ref);
        toast("মুছে ফেলা হয়েছে"); reload();
      } catch (err) { toast(err.message, "err"); }
    }
  });
  draw();
}

function editDoc(rec, onSaved, USER) {
  const files = JSON.parse(JSON.stringify(rec?.files || []));
  const removed = [], added = [];  // refs to delete on save / on cancel
  const m = modal(`<h2 class="modal-title">${rec ? "কাগজ — সম্পাদনা" : "নতুন গুরুত্বপূর্ণ কাগজ"}</h2>
    <form class="form-grid admin-form" novalidate>
      <label class="full">শিরোনাম *<input name="title" required maxlength="150" value="${esc(rec?.title || "")}" placeholder="যেমন: মাদ্রাসার স্বীকৃতিপত্র"></label>
      <label>ধরন<select name="category">${DOC_CATS.map(c => `<option ${c === (rec?.category || "") ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label>তারিখ<input type="date" name="docDate" value="${esc(rec?.docDate || "")}"></label>
      <label class="full">স্মারক / দলিল নম্বর<input name="refNo" maxlength="120" value="${esc(rec?.refNo || "")}" placeholder="যেমন: ৩৭.০২.০০০০.১০৫.১৮.০০১"></label>
      <label class="full">মন্তব্য<textarea name="note" rows="2" maxlength="1000" placeholder="যেমন: মূল কপি অফিসের আলমারিতে">${esc(rec?.note || "")}</textarea></label>
      <div class="full doc-upl">
        <span class="flabel">ফাইল * <small class="help">PDF বা JPEG · প্রতিটি সর্বোচ্চ ৫০০ KB · একাধিক পাতা হলে একাধিক ফাইল দিন</small></span>
        <div class="doc-files" data-files></div>
        <label class="btn btn-sm btn-ghost upl">${icon("upload")}ফাইল যোগ করুন<input type="file" hidden multiple accept="application/pdf,image/jpeg,image/png" data-file></label>
      </div>
      <div class="full form-actions"><button type="button" class="btn btn-ghost" data-cancel>বাতিল করুন</button><button class="btn btn-primary" type="submit">${icon("check")}সংরক্ষণ করুন</button></div>
    </form>`, { wide: true, onClose: () => { if (!saved) added.forEach(ref => store.removePrivate(ref)); } });
  let saved = false;
  const form = $("form", m.el), box = $("[data-files]", form), save = form.querySelector("[type=submit]");
  const drawFiles = () => {
    box.innerHTML = files.length ? files.map((f, i) => `<span class="doc-chip">${icon(isPdf(f) ? "file" : "image", "sm")}<button type="button" class="linkish" data-open="${i}">${esc(f.name)}</button><small class="muted">${kb(f.size || 0)}</small><button type="button" class="icon-btn danger" data-rm="${i}" title="সরান">${icon("x")}</button></span>`).join("")
      : `<span class="muted small">কোনো ফাইল যোগ করা হয়নি</span>`;
  };
  drawFiles();
  $("[data-file]", form).addEventListener("change", async e => {
    const list = [...e.target.files]; e.target.value = ""; if (!list.length) return;
    save.disabled = true; box.insertAdjacentHTML("beforeend", `<span class="muted small" data-busy> আপলোড হচ্ছে…</span>`);
    for (const f of list) {
      try {
        if (!TYPES.includes(f.type)) throw new Error(`"${f.name}" — শুধু PDF বা JPEG ফাইল দেওয়া যাবে`);
        if (isPdf(f) && f.size > LIMIT) throw new Error(`"${f.name}" ${kb(f.size)} — ৫০০ KB-এর বেশি PDF দেওয়া যাবে না। ফাইলটি ছোট করে (compress করে) আবার দিন।`);
        const ref = await store.uploadPrivate(f, { imgLimit: LIMIT });
        const size = isPdf(f) ? f.size : Math.min(f.size, LIMIT);
        files.push({ ref, name: isPdf(f) ? f.name : f.name.replace(/\.\w+$/, "") + ".jpg", type: isPdf(f) ? "application/pdf" : "image/jpeg", size, at: Date.now() });
        added.push(ref);
      } catch (err) { toast(err.message, "err"); }
    }
    save.disabled = false; drawFiles();
  });
  box.addEventListener("click", e => {
    const o = e.target.closest("[data-open]"), r = e.target.closest("[data-rm]");
    if (o) store.openPrivate(files[o.dataset.open].ref).catch(err => toast(err.message, "err"));
    if (r && confirm("ফাইলটি সরাবেন?")) { removed.push(files[r.dataset.rm].ref); files.splice(+r.dataset.rm, 1); drawFiles(); }
  });
  $("[data-cancel]", form).onclick = m.close;  // files uploaded in this form are removed again (onClose)
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!form.title.value.trim()) { form.title.reportValidity(); return; }
    if (!files.length) { toast("কমপক্ষে একটি ফাইল দিন", "err"); return; }
    const d = { title: form.title.value.trim(), category: form.category.value, docDate: form.docDate.value, refNo: form.refNo.value.trim(), note: form.note.value.trim(), files, updatedAt: Date.now() };
    save.disabled = true;
    try {
      if (rec) await store.update("importantDocs", rec.id, d);
      else await store.add("importantDocs", { ...d, createdAt: Date.now(), createdBy: USER?.email || "" });
      for (const ref of removed) await store.removePrivate(ref);
      saved = true;
      toast("সংরক্ষিত হয়েছে"); m.close(); onSaved?.();
    } catch (err) { toast("সংরক্ষণ ব্যর্থ: " + err.message, "err"); save.disabled = false; }
  });
}
