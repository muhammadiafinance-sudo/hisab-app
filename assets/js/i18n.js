// Bangla / English for the public website.
// Bangla is written directly in the pages and scripts. In English mode every
// text node (and placeholder/title/alt/aria-label) whose text is a key of the
// dictionary below is swapped for its English — including content that is
// added later (lists, modals, the result sheet) via a MutationObserver.
// Numbers and dates follow the language (see common.js). The admin portal
// has its own language choice (a separate key), so switching one does not
// switch the other.
import { DICT } from "./i18n-dict.js";

let LANG = "bn", KEY = "siam_lang", D = DICT, PATS = [];
export const getLang = () => LANG;
export const isEn = () => LANG === "en";

/** Read the saved choice. The public site uses "siam_lang", the admin portal its own key. */
export function initLang(key = "siam_lang") {
  KEY = key;
  try { LANG = localStorage.getItem(KEY) === "en" ? "en" : "bn"; } catch { LANG = "bn"; }
  document.documentElement.lang = LANG;
  return LANG;
}
export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { }
  location.reload();
}
/** Add more translations. Keys containing {} are patterns ({} = any value,
 *  itself translated if it is a known word); in the English, {} are filled in order. */
export function addDict(extra) {
  D = { ...D, ...extra };
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  PATS = Object.keys(D).filter(k => k.includes("{}") && k.replace(/{}/g, "").trim())
    .sort((a, b) => b.length - a.length)
    .map(k => [new RegExp("^" + k.split("{}").map(esc).join("(.+?)") + "$", "s"), D[k]]);
}
const BN_RE = /[\u0980-\u09FF]/;
/** A filled-in value that is only a number (no other Bangla) gets English digits. */
const enDigits = v => /^[^\u0980-\u09E5\u09F0-\u09FF]*$/.test(v) ? v.replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)) : v;
function trPat(t) {
  for (const [re, en] of PATS) {
    const m = t.match(re);
    if (m) { let i = 1; return en.replace(/\{\}/g, () => enDigits(tr(m[i++] ?? ""))); }
  }
  return null;
}

/** Translate one string: exact match, then trimmed match (keeping surrounding spaces), then patterns. */
export function tr(s) {
  if (LANG !== "en" || s == null) return s;
  s = String(s);
  if (D[s] !== undefined) return D[s];
  const t = s.trim();
  if (t && D[t] !== undefined) return s.replace(t, () => D[t]);
  if (t && PATS.length && BN_RE.test(t)) { const r = trPat(t); if (r != null) return s.replace(t, () => r); }
  return s;
}
/** Translate every text segment of an HTML string (used for print pages, which
 *  are separate documents without the live translator). */
export function trHTML(html) {
  if (LANG !== "en") return html;
  return html.replace(/>([^<>]+)</g, (m, t) => ">" + tr(t) + "<");
}
/** Pick the English or Bangla variant. */
export const L = (bn, en) => (LANG === "en" ? en : bn);

/** An <option> without a value attribute submits its text — pin the original (Bangla)
 *  text as its value before translating, so forms keep saving the same data in English mode. */
function keepOptionValue(el) { if (el?.tagName === "OPTION" && !el.hasAttribute("value")) el.setAttribute("value", el.value); }
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "NOSCRIPT"]);
const ATTRS = ["placeholder", "title", "aria-label", "alt", "data-bn-label", "data-l"];
function walk(node) {
  if (node.nodeType === 3) {
    if (node.parentElement?.closest("[data-no-tr]")) return;
    const v = node.nodeValue, nv = tr(v);
    if (nv !== v) { keepOptionValue(node.parentElement); node.nodeValue = nv; }
    return;
  }
  if (node.nodeType !== 1 || node.hasAttribute("data-no-tr")) return;
  if (node.tagName === "TEXTAREA") { const v = node.getAttribute("placeholder"); if (v) node.setAttribute("placeholder", tr(v)); return; }
  if (SKIP.has(node.tagName)) return;
  for (const a of ATTRS) if (node.hasAttribute(a)) { const v = node.getAttribute(a), nv = tr(v); if (nv !== v) node.setAttribute(a, nv); }
  if (node.tagName === "INPUT" && (node.type === "submit" || node.type === "button") && node.value) node.value = tr(node.value);
  for (const c of node.childNodes) walk(c);
}

/** Translate the page now and keep translating whatever is added later. */
export function translatePage() {
  if (LANG !== "en") return;
  document.title = document.title.split(" | ").map(tr).join(" | ");
  walk(document.body);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === "childList") m.addedNodes.forEach(walk);
      else if (m.type === "characterData") { if (m.target.parentElement?.closest("[data-no-tr]")) continue; const v = m.target.nodeValue, nv = tr(v); if (nv !== v) { keepOptionValue(m.target.parentElement); m.target.nodeValue = nv; } }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
