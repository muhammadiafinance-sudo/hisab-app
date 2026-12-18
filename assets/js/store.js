// Data layer: one API for two real back ends (there is no demo/offline mode).
//   "api"      — the madrasha's own PHP server (api/index.php), used on PHP hosting
//   "firebase" — Google Firebase (config.js), used where PHP is not available (e.g. GitHub Pages)
// If neither is reachable, MODE is "none" and every call fails with a clear message.
import { FIREBASE, DEFAULT_SETTINGS, BACKEND, API_URL } from "./config.js";

const FB_VER = "10.14.1";
const fbConfigured = !Object.values(FIREBASE).some(v => !v || String(v).includes("YOUR_"));

export let MODE = "none";
/** Cloudflare Turnstile site key when the own server has it set up ("" = off). */
export let TURNSTILE = "";
// Remember a Firebase host for a week so later page loads skip the PHP probe
// and start loading the SDK at once.
const MODE_KEY = "siam_mode";
function rememberedMode() {
  try { const m = JSON.parse(localStorage.getItem(MODE_KEY)); return m && (m.mode === "api" || Date.now() - m.t < 7 * 864e5) ? m.mode : null; } catch { return null; }
}
// Firebase is only a fallback for the static copy (GitHub Pages, or a local test server).
// Anywhere else the site is on its own PHP host and must never show Firebase data, even
// when the first probe fails because the server is briefly slow.
const FB_HOST = typeof location !== "undefined" && /(^|\.)github\.io$|^(localhost|127\.0\.0\.1)$/i.test(location.hostname);
async function detect() {
  if (BACKEND === "firebase") return MODE = fbConfigured ? "firebase" : "none";
  if (BACKEND === "auto" && FB_HOST && fbConfigured && rememberedMode() === "firebase") { queueMicrotask(fb); return MODE = "firebase"; }
  if (BACKEND === "auto" || BACKEND === "php") {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(API_URL + "?a=ping", { signal: ctl.signal, cache: "no-store", credentials: "same-origin" });
      clearTimeout(t);
      const j = await r.json();
      if (j?.ok && j.data?.backend === "php") { TURNSTILE = String(j.data.turnstile || ""); try { localStorage.setItem(MODE_KEY, JSON.stringify({ mode: "api", t: Date.now() })); } catch { } return MODE = "api"; }
    } catch { /* not a PHP host (e.g. GitHub Pages) */ }
    if (BACKEND === "php") console.warn("PHP backend not reachable at", API_URL);
    // This browser has used this site's own PHP server before: a failed probe means the
    // server is briefly down — never switch to the old Firebase data in the meantime.
    if (BACKEND === "auto" && (!FB_HOST || rememberedMode() === "api")) return MODE = "none";
  }
  if (fbConfigured) try { localStorage.setItem(MODE_KEY, JSON.stringify({ mode: "firebase", t: Date.now() })); } catch { }
  return MODE = fbConfigured ? "firebase" : "none";
}

// Public pages show the last copy of public data instantly (stale-while-revalidate):
// the saved copy renders at once and a fresh copy is fetched for the next view.
// The admin portal always reads live data, and any admin write clears the saved copies.
const PUBLIC_PAGE = typeof location !== "undefined" && !/\/admin(\.html)?$/.test(location.pathname);
const CK = "siam_c_";
function swr(key, fetcher) {
  if (!PUBLIC_PAGE) return fetcher();
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CK + key)); } catch { }
  const fresh = fetcher().then(d => { try { localStorage.setItem(CK + key, JSON.stringify({ t: Date.now(), d })); } catch { } return d; });
  if (cached && Date.now() - cached.t < 7 * 864e5) { fresh.catch(() => { }); return Promise.resolve(cached.d); }
  return fresh;
}
function clearCache() {
  try { Object.keys(localStorage).filter(k => k.startsWith(CK)).forEach(k => localStorage.removeItem(k)); } catch { }
}
const noBackend = () => new Error("সার্ভারের সাথে সংযোগ নেই। নিজস্ব সার্ভার (PHP) বা Firebase কনফিগারেশন ঠিক আছে কিনা দেখুন।");
/** Resolves once the back end is known. Every function below awaits it. */
export const ready = detect();

// ---------------------------------------------------------------- PHP API
let csrf = null;
async function api(action, body = {}) {
  const r = await fetch(API_URL + "?a=" + action, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
    body: JSON.stringify(body)
  });
  let j;
  try { j = await r.json(); } catch { throw new Error("সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি (" + r.status + ")"); }
  if (!j.ok) { const e = new Error(j.error || "Error"); e.status = r.status; throw e; }
  return j.data;
}

// ---------------------------------------------------------------- Firebase
let fbPromise = null;
function fb() {
  if (!fbPromise) {
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
    fbPromise = Promise.all(["firebase-app", "firebase-auth", "firebase-firestore", "firebase-storage"].map(m => import(base + m + ".js")))
      .then(([app, auth, fs, st]) => {
        const a = app.initializeApp(FIREBASE);
        return { auth, fs, st, A: auth.getAuth(a), D: fs.getFirestore(a), S: st.getStorage(a) };
      });
  }
  return fbPromise;
}

// ---------------------------------------------------------------- Public API
export function resultId(year, exam, className, roll) {
  return [year, exam, className, String(roll).trim()].join("_").replace(/[\/\s]+/g, "-");
}

/** list(col, {publicOnly, where:{field:value}}) → array of {id,...} newest first */
export function list(col, opt = {}) {
  if (opt.publicOnly && !opt.where) return swr("l_" + col, () => listLive(col, opt));
  return listLive(col, opt);
}
async function listLive(col, opt) {
  await ready;
  let out;
  if (MODE === "api") {
    out = await api("list", { col, publicOnly: !!opt.publicOnly, where: opt.where || {} });
  } else if (MODE === "firebase") {
    const { fs, D } = await fb();
    const cons = [];
    if (opt.publicOnly) cons.push(fs.where("published", "==", true));
    for (const [k, v] of Object.entries(opt.where || {})) cons.push(fs.where(k, "==", v));
    const snap = await fs.getDocs(cons.length ? fs.query(fs.collection(D, col), ...cons) : fs.collection(D, col));
    out = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } else throw noBackend();
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function get(col, id) {
  await ready;
  if (MODE === "api") return api("get", { col, id });
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    try {
      const s = await fs.getDoc(fs.doc(D, col, id));
      return s.exists() ? { id: s.id, ...s.data() } : null;
    } catch (e) { if (e.code === "permission-denied") return null; throw e; }
  }
  throw noBackend();
}

export async function set(col, id, data, merge = false) {
  await ready; clearCache();
  if (MODE === "api") return api("set", { col, id, data, merge });
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    await fs.setDoc(fs.doc(D, col, id), data, { merge });
    return id;
  }
  throw noBackend();
}

export async function add(col, data) {
  await ready; clearCache();
  data = { createdAt: Date.now(), ...data };
  if (MODE === "api") return api("add", { col, data });
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    return (await fs.addDoc(fs.collection(D, col), data)).id;
  }
  throw noBackend();
}

export async function update(col, id, data) {
  await ready; clearCache();
  if (MODE === "api") { await api("update", { col, id, data }); return; }
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    await fs.updateDoc(fs.doc(D, col, id), data); return;
  }
  throw noBackend();
}

export async function remove(col, id) {
  await ready; clearCache();
  if (MODE === "api") { await api("remove", { col, id }); return; }
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    await fs.deleteDoc(fs.doc(D, col, id)); return;
  }
  throw noBackend();
}

/** Write many docs at once: items = [{col,id,data}]. Split into chunks by count and by
 *  size (scanned documents can be large), to stay under the server's request limits. */
function chunks(items, maxN, maxBytes) {
  const out = []; let cur = [], size = 0;
  for (const it of items) {
    const n = JSON.stringify(it).length;
    if (cur.length && (cur.length >= maxN || size + n > maxBytes)) { out.push(cur); cur = []; size = 0; }
    cur.push(it); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}
export async function batchSet(items) {
  await ready; clearCache();
  if (MODE === "api") {
    for (const c of chunks(items, 500, 8e6)) await api("batch", { items: c });
    return;
  }
  if (MODE === "firebase") {
    const { fs, D } = await fb();
    for (const c of chunks(items, 400, 8e6)) {
      const b = fs.writeBatch(D);
      c.forEach(it => b.set(fs.doc(D, it.col, it.id), it.data));
      await b.commit();
    }
    return;
  }
  throw noBackend();
}

// ---------------------------------------------------------------- Settings
let settingsCache = null;
export async function getSettings(fresh = false) {
  if (settingsCache && !fresh) return settingsCache;
  let s = null;
  try { s = await swr("settings", () => get("settings", "main")); } catch (e) { console.warn(e); }
  settingsCache = { ...DEFAULT_SETTINGS, ...(s || {}) };
  delete settingsCache.id;
  return settingsCache;
}
export async function saveSettings(data) {
  await set("settings", "main", data, true);
  settingsCache = null;
}

// ---------------------------------------------------------------- Files
/** Resize an image file → JPEG data URL */
export function imageToDataUrl(file, max = 900, quality = 0.78) {
  return new Promise((res, rej) => {
    const img = new Image(), r = new FileReader();
    r.onload = () => { img.src = r.result; };
    r.onerror = rej;
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => rej(new Error("ছবিটি পড়া যায়নি"));
    r.readAsDataURL(file);
  });
}
// Size limits for everything that is uploaded.
export const IMG_MAX = 100 * 1024;    // every photo / scan is compressed to under 100 KB
export const FILE_MAX = 500 * 1024;   // PDF / Word / other attachments must be under 500 KB
const kb = n => Math.ceil(n / 1024) + " KB";
const dataUrlBytes = u => Math.floor((u.length - u.indexOf(",") - 1) * 3 / 4);
/** Shrink a photo until the JPEG is under IMG_MAX: lower the quality first, then the size. */
export async function compressImage(file, max = 1280, limit = IMG_MAX) {
  let data = "";
  for (let dim = max; dim >= 160; dim = Math.round(dim * 0.8)) {
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      data = await imageToDataUrl(file, dim, q);
      if (dataUrlBytes(data) <= limit) return data;
    }
  }
  return data;
}
/** Attachments (non-image files) must be under FILE_MAX. */
function checkFileSize(file) {
  if (file.size > FILE_MAX) throw new Error(`ফাইলটি ${kb(file.size)} — ৫০০ KB-এর বেশি ফাইল দেওয়া যাবে না। ফাইলটি ছোট করে (compress করে) আবার দিন।`);
}
const jpgName = f => f.name.replace(/\.\w+$/, "") + ".jpg";
function dataUrlToBlob(u) {
  const [h, b] = u.split(","), bin = atob(b), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: h.slice(5, h.indexOf(";")) });
}

/** Upload a file (admin) → URL. Large photos are shrunk before upload. */
/** Upload a confidential document (admin only). Returns a reference, not a public link:
 *  own server → "private:<name>" (served only to admins), Firebase → "fbprivate:<path>".
 *  Open it with openPrivate(ref). */
export async function uploadPrivate(file, { imgLimit = IMG_MAX } = {}) {
  await ready;
  const isImg = /^image\/(jpeg|png|webp)$/.test(file.type);
  if (!isImg) checkFileSize(file);
  // A JPEG that is already small enough is kept as it is (sharper scans).
  const keep = file.type === "image/jpeg" && file.size <= imgLimit;
  if (MODE === "api") {
    const fd = new FormData();
    if (isImg && !keep) fd.append("file", dataUrlToBlob(await compressImage(file, imgLimit > IMG_MAX ? 2200 : 1600, imgLimit)), jpgName(file));
    else fd.append("file", file);
    fd.append("private", "1");
    const r = await fetch(API_URL + "?a=upload", { method: "POST", body: fd, credentials: "same-origin", headers: csrf ? { "X-CSRF-Token": csrf } : {} });
    let j; try { j = await r.json(); } catch { throw new Error("আপলোড ব্যর্থ (" + r.status + ")"); }
    if (!j.ok) throw new Error(j.error || "আপলোড ব্যর্থ");
    return j.data;
  }
  if (MODE === "firebase") {
    // Scans (image/PDF) go to an admin-only Firestore record: no Cloud Storage needed.
    if (ADM_DOC_TYPES.includes(file.type)) return fsDocUpload(`STAFF_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`, file, imgLimit);
    const { st, S } = await fb();
    const path = `private/staff/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, "_")}`;
    try { await withTimeout(st.uploadBytes(st.ref(S, path), file, { contentType: file.type })); } catch (e) { throw storageError(e); }
    return "fbprivate:" + path;
  }
  throw noBackend();
}
/** Readable message when Firebase Storage is not set up (it needs the Blaze plan) or rules block it. */
/** Firebase Storage keeps retrying for minutes when it is not set up; give up after 20 s. */
function withTimeout(p, ms = 20000) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => { const e = new Error("timeout"); e.code = "storage/retry-limit-exceeded"; rej(e); }, ms))]);
}
function storageError(e) {
  const c = e?.code || "";
  if (c === "storage/unauthorized") return new Error("ফাইল রাখার অনুমতি নেই — Firebase Storage-এর Rules ঠিক আছে কিনা দেখুন।");
  if (c === "storage/unknown" || c === "storage/bucket-not-found" || c === "storage/project-not-found" || c === "storage/retry-limit-exceeded")
    return new Error("Firebase Storage চালু নেই, তাই ফাইল আপলোড হচ্ছে না। ফাইলটি Google Drive-এ রেখে লিংক দিন, অথবা Firebase-এ Storage চালু করুন।");
  return e;
}
// ---------------------------------------------------------------- Admission documents
// Birth certificate and parents' NID scans sent with an online application. Only
// admins can open them: own server → api/data/private ("private:<name>"); Firebase →
// an admin-only Firestore record ("fsfile:admissionFiles/<id>"), which works on the
// free Firebase plan (no Cloud Storage needed).
export const ADM_DOC_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export async function uploadAdmissionDoc(admId, kind, file) {
  await ready;
  if (!ADM_DOC_TYPES.includes(file.type)) throw new Error("শুধু ছবি (JPG/PNG) অথবা PDF ফাইল দিন");
  const isPdf = file.type === "application/pdf";
  if (isPdf) checkFileSize(file);
  if (MODE === "api") {
    const fd = new FormData();
    if (!isPdf) fd.append("file", dataUrlToBlob(await compressImage(file, 1600)), kind + ".jpg");
    else fd.append("file", file, kind + ".pdf");
    fd.append("kind", kind);
    const r = await fetch(API_URL + "?a=admupload", { method: "POST", body: fd, credentials: "same-origin" });
    let j; try { j = await r.json(); } catch { throw new Error("ফাইল আপলোড ব্যর্থ (" + r.status + ")"); }
    if (!j.ok) throw new Error(j.error || "ফাইল আপলোড ব্যর্থ");
    return j.data;
  }
  if (MODE === "firebase") return fsDocUpload(`${admId}_${kind}`, file);
  throw noBackend();
}
/** Firebase: keep a document as an admin-only Firestore record (no Cloud Storage needed). */
async function fsDocUpload(id, file, imgLimit = IMG_MAX) {
  const isPdf = file.type === "application/pdf";
  {
    let data;
    const readRaw = () => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    if (isPdf) {
      checkFileSize(file);
      data = await readRaw();
    } else if (file.type === "image/jpeg" && file.size <= imgLimit) {
      data = await readRaw();  // already small enough: keep the original scan
    } else {
      data = await compressImage(file, imgLimit > IMG_MAX ? 2200 : 1600, imgLimit);
    }
    const { fs, D } = await fb();
    await fs.setDoc(fs.doc(D, "admissionFiles", id), { data, name: file.name.slice(0, 150), type: isPdf ? "application/pdf" : "image/jpeg", createdAt: Date.now() });
    return "fsfile:admissionFiles/" + id;
  }
}
/** Admin: attach a document (birth certificate, NID copy…) to a student record. */
export async function uploadStudentDoc(studentKey, kind, file) {
  await ready;
  if (!ADM_DOC_TYPES.includes(file.type)) throw new Error("শুধু ছবি (JPG/PNG) অথবা PDF ফাইল দিন");
  if (MODE === "api") return uploadPrivate(file);
  if (MODE === "firebase") return fsDocUpload(`STU-${studentKey}_${kind}_${Date.now().toString(36)}`, file);
  throw noBackend();
}
/** The public part of an application, used for status tracking by tracking ID. */
const trackFields = r => ({ studentNameBn: r.studentNameBn || "", studentName: r.studentName || "", className: r.className || "", status: r.status || "Pending", adminNote: r.adminNote || "", createdAt: r.createdAt || Date.now() });
/** Submit an application. On Firebase the full record is admin-only and a small
 *  status record (name, class, status) is what the tracking box can read. */
export async function submitAdmission(id, rec) {
  await ready;
  if (MODE === "api") return api("set", { col: "admissions", id, data: rec });
  if (MODE === "firebase") {
    const { fs, D } = await fb(), b = fs.writeBatch(D);
    b.set(fs.doc(D, "admissions", id), rec);
    b.set(fs.doc(D, "admissionStatus", id), trackFields(rec));
    await b.commit(); return id;
  }
  throw noBackend();
}
export async function trackAdmission(id) {
  await ready;
  if (MODE === "api") return api("get", { col: "admissions", id });
  if (MODE === "firebase") return get("admissionStatus", id);
  throw noBackend();
}
/** Admin: change status / note, keeping the tracking record in step. */
export async function updateAdmission(id, data, rec) {
  await update("admissions", id, data);
  if (MODE === "firebase") await set("admissionStatus", id, trackFields({ ...rec, ...data }), true);
}
/** Admin: delete an application with its documents and tracking record. */
export async function removeAdmission(a) {
  for (const k of ["birthCertFile", "fatherNidFile", "motherNidFile"]) if (a[k]) await removePrivate(a[k]);
  await remove("admissions", a.id);
  if (MODE === "firebase") await remove("admissionStatus", a.id).catch(() => { });
}
/** Admin: make sure every application has its tracking record (older ones were created without it). */
export async function syncAdmissionStatus(all) {
  if (MODE !== "firebase" || !all.length) return;
  const have = new Set((await list("admissionStatus")).map(x => x.id));
  const missing = all.filter(a => !have.has(a.id));
  if (missing.length) await batchSet(missing.map(a => ({ col: "admissionStatus", id: a.id, data: trackFields(a) })));
}
async function fsFileDataUrl(ref) {
  const [col, id] = ref.slice(7).split("/");
  const d = await get(col, id);
  if (!d?.data) throw new Error("ফাইল পাওয়া যায়নি");
  return d.data;
}

/** Open a confidential document in a new tab (admin only). */
export async function openPrivate(ref) {
  await ready;
  if (!ref) return;
  const w = window.open("about:blank", "_blank");
  let url = ref;
  if (ref.startsWith("private:")) url = API_URL + "?a=file&n=" + encodeURIComponent(ref.slice(8));
  else if (ref.startsWith("fbprivate:")) { const { st, S } = await fb(); url = await st.getDownloadURL(st.ref(S, ref.slice(10))); }
  else if (ref.startsWith("data:")) { url = URL.createObjectURL(dataUrlToBlob(ref)); }
  else if (ref.startsWith("fsfile:")) {
    try { url = URL.createObjectURL(dataUrlToBlob(await fsFileDataUrl(ref))); }
    catch (e) { if (w) w.close(); throw e; }
  }
  if (w) w.location.href = url; else location.href = url;
}
/** Delete a confidential document that is no longer referenced. */
export async function removePrivate(ref) {
  await ready;
  try {
    if (ref?.startsWith("private:")) await api("removeFile", { n: ref.slice(8) });
    else if (ref?.startsWith("fbprivate:")) { const { st, S } = await fb(); await st.deleteObject(st.ref(S, ref.slice(10))); }
    else if (ref?.startsWith("fsfile:")) { const [col, id] = ref.slice(7).split("/"); await remove(col, id); }
  } catch (e) { console.warn("Could not delete old file", e); }
}
/** Image (e.g. the staff photo) that can be shown inline in the admin panel / print. */
export async function privateImageSrc(ref) {
  if (!ref) return "";
  if (ref.startsWith("data:")) return ref;
  if (ref.startsWith("private:")) return API_URL + "?a=file&n=" + encodeURIComponent(ref.slice(8));
  if (ref.startsWith("fbprivate:")) { const { st, S } = await fb(); return st.getDownloadURL(st.ref(S, ref.slice(10))); }
  if (ref.startsWith("fsfile:")) return fsFileDataUrl(ref);
  return "";
}

export async function upload(file, folder = "files", opts = {}) {
  await ready;
  const isImg = /^image\/(jpeg|png|webp)$/.test(file.type);
  const maxDim = folder === "students" || folder === "people" ? 480 : folder === "settings" ? 1600 : 1280;
  // Logos etc.: keep the original PNG/WebP (so transparency survives) when it is small
  // enough; otherwise images are compressed to JPEG as usual.
  const keep = opts.keepType && /^image\/(png|webp)$/.test(file.type) && file.size <= 480 * 1024;
  if (!isImg) checkFileSize(file);
  if (MODE === "api") {
    const fd = new FormData();
    if (isImg && !keep) fd.append("file", dataUrlToBlob(await compressImage(file, maxDim)), jpgName(file));
    else fd.append("file", file);
    fd.append("folder", folder);
    const r = await fetch(API_URL + "?a=upload", { method: "POST", body: fd, credentials: "same-origin", headers: csrf ? { "X-CSRF-Token": csrf } : {} });
    let j; try { j = await r.json(); } catch { throw new Error("আপলোড ব্যর্থ (" + r.status + ")। ফাইলটি হয়তো সার্ভারের সীমার চেয়ে বড়।"); }
    if (!j.ok) throw new Error(j.error || "আপলোড ব্যর্থ");
    return j.data;
  }
  if (MODE === "firebase") {
    // Photos are kept inside the record itself as a compressed image, so they work on the
    // free Firebase plan (Cloud Storage needs the paid Blaze plan).
    if (keep) return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    if (isImg) return compressImage(file, maxDim);
    // Other files (PDF, Word, Excel…): kept in Firestore in pieces and opened through
    // file.html, so attachments also work without Cloud Storage.
    return uploadPublicFile(file);
  }
  throw noBackend();
}
const CHUNK = 540 * 1024;           // raw bytes per piece (≈720 KB as text, under Firestore's 1 MB)
const bytesToB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
/** Firebase: a public attachment stored as file record + pieces; returns a link to file.html. */
async function uploadPublicFile(file) {
  checkFileSize(file);
  const { fs, D } = await fb();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
  for (let i = 0; i < n; i++) await fs.setDoc(fs.doc(D, "publicFiles", `${id}_${i}`), { data: bytesToB64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) });
  await fs.setDoc(fs.doc(D, "publicFiles", id), { name: file.name.slice(0, 150), type: file.type || "application/octet-stream", size: file.size, chunks: n, createdAt: Date.now() });
  return "file.html?f=" + id;
}
/** Read a file saved by uploadPublicFile (used by file.html). */
export async function readPublicFile(id) {
  const meta = await get("publicFiles", id);
  if (!meta || !meta.chunks) return null;
  const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => get("publicFiles", `${id}_${i}`)));
  const arrays = parts.map(p => { const bin = atob(p?.data || ""); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; });
  return { ...meta, blob: new Blob(arrays, { type: meta.type }) };
}

// ---------------------------------------------------------------- Auth
/** user: username (own server) or email (Firebase) */
export async function login(user, password, code) {
  await ready;
  if (MODE === "api") {
    try { const r = await api("login", { username: user, password, ...(code ? { code } : {}) }); csrf = r.csrf; return; }
    catch (e) { if (e.message === "totp_required") e.totpRequired = true; throw e; }
  }
  if (MODE === "firebase") {
    const { auth, A } = await fb();
    await auth.signInWithEmailAndPassword(A, user, password);
    return;
  }
  throw noBackend();
}
/** First-run: create the first admin account on the own server. */
export async function setupAdmin(username, password, name) {
  await ready;
  const r = await api("setup", { username, password, name }); csrf = r.csrf;
}
export async function changePassword(current, pw) {
  await ready;
  if (MODE === "api") return api("changePassword", { current, password: pw });
  if (MODE !== "firebase") throw noBackend();
  // Firebase: confirm the current password, then set the new one.
  if (pw.length < 8) throw new Error("পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে");
  const { auth, A } = await fb();
  const u = A.currentUser;
  if (!u) throw new Error("আবার লগইন করুন");
  try {
    await auth.reauthenticateWithCredential(u, auth.EmailAuthProvider.credential(u.email, current));
    await auth.updatePassword(u, pw);
  } catch (e) {
    if (e.code === "auth/invalid-credential" || e.code === "auth/wrong-password") throw new Error("বর্তমান পাসওয়ার্ড ভুল");
    if (e.code === "auth/weak-password") throw new Error("পাসওয়ার্ড খুব দুর্বল — আরও লম্বা পাসওয়ার্ড দিন");
    if (e.code === "auth/too-many-requests") throw new Error("অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন");
    throw e;
  }
}
export async function logout() {
  await ready;
  if (MODE === "api") { await api("logout").catch(() => { }); csrf = null; location.reload(); return; }
  if (MODE === "firebase") { const { auth, A } = await fb(); await auth.signOut(A); return; }
}
/** cb(user|null, info). user = {email, uid, name, isAdmin}; info.needsSetup on own server */
export async function onAuth(cb) {
  await ready;
  if (MODE === "api") {
    const r = await api("me");
    csrf = r.csrf;
    cb(r.user ? { email: r.user.username, uid: r.user.username, name: r.user.name, isAdmin: ["admin", "staff"].includes(r.user.role), isSuper: r.user.role === "admin", role: r.user.role, totp: !!r.user.totp } : null, { needsSetup: r.needsSetup });
    return;
  }
  if (MODE === "firebase") {
    const { auth, A, fs, D } = await fb();
    auth.onAuthStateChanged(A, async u => {
      if (!u) return cb(null, {});
      try {
        const r = await fs.getDoc(fs.doc(D, "users", u.uid));
        const role = r.exists() ? r.data().role : undefined;
        // reason tells the login page what exactly is missing
        cb({ email: u.email, uid: u.uid, isAdmin: role === "admin", isSuper: role === "admin" }, { reason: !r.exists() ? "no-doc" : role !== "admin" ? "role" : "", role });
      } catch (e) { cb({ email: u.email, uid: u.uid, isAdmin: false }, { reason: e.code === "permission-denied" ? "rules" : "error", error: e.message }); }
    });
    return;
  }
  throw noBackend();
}
export async function sendReset(email) {
  await ready;
  if (MODE !== "firebase") throw new Error("এই মোডে প্রযোজ্য নয়");
  const { auth, A } = await fb();
  await auth.sendPasswordResetEmail(A, email);
}
// Admin account management (own server only)
export const users = {
  list: () => api("users"),
  add: (username, password, name, role) => api("addUser", { username, password, name, role }),
  remove: id => api("deleteUser", { id }),
  setRole: (id, role) => api("setUserRole", { id, role }),
  resetPassword: (id, password) => api("resetUserPassword", { id, password })
};
/** Activity log (main admin, own server only). */
export async function auditLog(before = 0) { await ready; return MODE === "api" ? api("audit", { limit: 300, before }) : null; }
/** Two-step login for the signed-in user (own server only). */
export const totp = {
  begin: () => api("totp_begin"),
  enable: code => api("totp_enable", { code }),
  disable: password => api("totp_disable", { password })
};

// ------------------------------------------------- Student portal & fees (own server only)
const needServer = () => { if (MODE !== "api") throw new Error("শিক্ষার্থী পোর্টাল ও অনলাইন পেমেন্ট শুধু নিজস্ব সার্ভারে (PHP হোস্টিং) চালু হয়।"); };
export const portalAdmin = {
  accounts: async () => { await ready; return MODE === "api" ? api("portal_accounts") : []; },
  reset: async studentRef => { await ready; needServer(); return api("portal_reset", { studentRef }); },
  disable: async studentRef => { await ready; needServer(); return api("portal_disable", { studentRef }); },
  payments: async () => { await ready; return MODE === "api" ? api("payments_log") : { rows: [], gateway: "none" }; }
};
let ptoken = null;
async function papi(action, body = {}) {
  const r = await fetch(API_URL + "?a=" + action, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(ptoken ? { "X-Portal-Token": ptoken } : {}) },
    body: JSON.stringify(body)
  });
  let j;
  try { j = await r.json(); } catch { throw new Error("সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি (" + r.status + ")"); }
  if (!j.ok) { const e = new Error(j.error || "Error"); e.status = r.status; throw e; }
  return j.data;
}
/** Student / guardian side of the portal. */
export const portal = {
  available: async () => { await ready; return MODE === "api"; },
  me: async () => { const d = await papi("portal_me"); ptoken = d.token || null; return d; },
  login: async (sid, password) => { const d = await papi("portal_login", { sid, password }); ptoken = d.token; return d; },
  logout: async () => { await papi("portal_logout"); ptoken = null; },
  changePassword: (current, password) => papi("portal_password", { current, password }),
  data: () => papi("portal_data"),
  pay: invoices => papi("portal_pay", { invoices })
};

// ---------------------------------------------------------------- Backup
export const COLLECTIONS = ["notices", "events", "results", "admissions", "students", "teachers", "gallery", "downloads", "routines", "messages", "settings", "staffRecords", "admissionStatus", "admissionFiles", "publicFiles", "certificates", "importantDocs", "invoices"];
export async function exportAll() {
  await ready;
  const out = { exportedAt: new Date().toISOString(), mode: MODE };
  for (const c of COLLECTIONS) out[c] = await list(c);
  return out;
}
export async function importAll(data) {
  const items = [];
  for (const c of COLLECTIONS) for (const d of data[c] || []) { const { id, ...rest } = d; if (id) items.push({ col: c, id, data: rest }); }
  await batchSet(items);
  settingsCache = null;
  return items.length;
}
