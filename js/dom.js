// Kleine DOM-Hilfen (kein Framework, keine externen Abhängigkeiten)
export function h(tag, attrs = {}, ...kids) {
  const [t0, ...cls] = tag.split('.');
  const [t, id] = t0.split('#'); // „p#name.klasse“: Safari lehnt „#“ im Elementnamen ab
  const el = document.createElement(t || 'div');
  if (id) el.id = id;
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk.startsWith('--') ? sk : sk.replace(/[A-Z]/g, m => '-' + m.toLowerCase()), sv);
    else if (k === 'html') throw new Error('kein innerHTML');
    else if (v === true) el.setAttribute(k, '');
    else if (k in el && !['list', 'form', 'type'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const fmtDate = (s) => s ? new Date(s).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '–';
export const fmtDay = (s) => s ? new Date(s).toLocaleDateString('de-DE') : '–';
export async function api(url, opts = {}) {
  const o = { ...opts, headers: { ...(opts.headers || {}) } };
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(url, o);
  if (!r.ok) { let e = {}; try { e = await r.json(); } catch {} const err = new Error(e.error || `Fehler ${r.status}`); err.status = r.status; err.data = e; throw err; }
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r;
}
