// WOHNEN IM WANDEL – öffentliche Befragung (Claude-Seite, ohne Server).
// Antworten werden auf dem Gerät zwischengespeichert und am Ende als WhatsApp-Nachricht (bzw. E-Mail) an Ken gesendet.
// Die Nachricht enthält einen Code, den der private Verwaltungsbereich einliest.
import { h, $, clear, fmtDate } from './dom.js';
import { renderItem } from './render.js';
import { flatten, validate, answeredCount } from './answers.js';
import { CONTACT } from './config.js';

const app = $('#app');
const LS = 'wiw_umfrage_v1';
const S = { q: null, answers: {}, consent: {}, photos: [], step: 'start', page: 0, errors: {}, test: false, id: null, started: null, done: null };

// ---------- Zwischenspeicher auf diesem Gerät ----------
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS)); } catch { return null; } },
  set(v) { try { localStorage.setItem(LS, JSON.stringify(v)); return true; } catch { return false; } },
  clear() { try { localStorage.removeItem(LS); } catch {} },
};
let saveTimer;
function persist() {
  const full = { id: S.id, test: S.test, started: S.started, answers: S.answers, consent: S.consent, photos: S.photos, step: S.step, page: S.page, done: S.done, at: Date.now() };
  // Fotos passen evtl. nicht in den Speicher – dann zumindest die Antworten sichern
  if (!store.set(full)) store.set({ ...full, photos: [] });
}
function changed() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { persist(); setSave('Automatisch auf diesem Gerät gespeichert.'); }, 500); }
function setSave(t) { const el = $('#savestate'); if (el) el.textContent = t; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.id) persist(); });

const newId = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(6)); return 'WIW-' + [...r].map(x => a[x % a.length]).join(''); };

// ---------- Rahmen ----------
function frame(...content) {
  clear(app);
  if (S.test) app.append(h('div.testbar', { role: 'status' }, 'TESTMODUS – FIKTIVE DATEN. Wird im Verwaltungsbereich als Test markiert und nicht ausgewertet.'));
  app.append(h('div.wrap', {},
    h('header.masthead', {}, h('span.title', {}, S.q.title), h('p.kicker', {}, S.q.kicker)),
    h('main', { id: 'main' }, ...content),
    h('footer.footer', {}, h('span', {}, `${S.id ? 'Interview-ID: ' + S.id + '  |  ' : ''}${S.q.footer}`), h('span', {}, `Fragen? ${CONTACT.email}`))));
  window.scrollTo(0, 0);
  const f = $('main h2'); if (f) { f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); }
}
// Eigene Dialoge (alert/confirm sind in dieser Umgebung gesperrt)
function ask(text, yes = 'Ja', no = 'Abbrechen') {
  return new Promise(res => {
    const close = (v) => { ov.remove(); res(v); };
    const ov = h('div.dialog', { role: 'dialog', 'aria-modal': 'true' }, h('div.dialog-box', {}, h('p', {}, text),
      h('div.btnrow', {}, h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, no), h('button.btn', { type: 'button', onclick: () => close(true) }, yes))));
    document.body.append(ov); ov.querySelector('.btn').focus();
  });
}

// ---------- Start ----------
function viewStart() {
  S.step = 'start';
  const saved = store.get();
  const open = saved?.id && !saved.done;
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Einführung'), h('h3', { style: { marginTop: '24px' } }, S.q.intro.heading), S.q.intro.paragraphs.map(p => h('p', {}, p))),
    h('div.box.grey.stack', { style: { marginTop: '32px' } },
      h('h4', {}, 'So funktioniert es'),
      h('p', {}, `Der Fragebogen hat ${S.q.pages.length} Abschnitte. Sie können vor- und zurückgehen und jederzeit unterbrechen – Ihre Angaben bleiben auf diesem Gerät gespeichert. Fragen, die Sie nicht beantworten möchten, lassen Sie einfach aus.`),
      h('p', {}, 'Am Ende tippen Sie auf „Absenden“: Ihre Antworten werden dann als fertige WhatsApp-Nachricht an Ken Venâncio vorbereitet, die Sie nur noch abschicken. Keine Registrierung nötig.')),
    saved?.done ? h('div.notice', { style: { marginTop: '24px' } }, `Sie haben die Befragung auf diesem Gerät bereits abgeschlossen (${saved.id}). `, h('button.btn.link', { type: 'button', onclick: () => { Object.assign(S, saved); viewSend(); } }, 'Nachricht erneut anzeigen')) : null,
    h('div.nav', {},
      open ? h('button.btn.secondary', { type: 'button', onclick: async () => { if (await ask('Bisherige Angaben auf diesem Gerät verwerfen und neu beginnen?', 'Neu beginnen')) { store.clear(); reset(); viewConsent(); } } }, 'Neu beginnen') : h('span'),
      h('div.right', {}, open ? h('button.btn', { type: 'button', onclick: () => { Object.assign(S, saved, { done: null }); S.photos ||= []; S.step === 'review' ? viewReview() : viewPage(Math.min(S.page || 0, S.q.pages.length - 1)); } }, 'Befragung fortsetzen')
        : h('button.btn', { type: 'button', onclick: () => { if (saved?.done) { store.clear(); } reset(); viewConsent(); } }, saved?.done ? 'Neue Befragung beginnen' : 'Befragung beginnen'))));
}
function reset() { Object.assign(S, { answers: {}, consent: {}, photos: [], page: 0, errors: {}, id: null, started: null, done: null }); }

// ---------- Hinweise und Einverständnis ----------
function viewConsent() {
  S.step = 'consent';
  const c = { ...S.consent };
  const cb = (key, text, req) => { const i = h('input', { type: 'checkbox', id: 'c-' + key }); i.checked = !!c[key]; i.addEventListener('change', () => { c[key] = i.checked; }); return h('label.opt', { for: 'c-' + key }, i, h('span.ol', {}, text, req ? h('strong', {}, ' (erforderlich)') : ' (freiwillig)')); };
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Kurz vorab'),
      h('p', {}, 'Die Befragung gehört zur Masterthesis „Das Haus wird mehr.“ von Ken Venâncio an der HafenCity Universität Hamburg. Die Teilnahme ist freiwillig; Namen oder Adressen werden nicht abgefragt.')),
    h('dl.kv', { style: { marginTop: '24px' } },
      h('dt', {}, 'Was passiert mit den Antworten?'), h('dd', {}, 'Sie gehen per WhatsApp (oder E-Mail) an Ken und werden für die Thesis ausgewertet – auch mit Unterstützung von KI (Claude). Veröffentlicht werden nur zusammengefasste Ergebnisse ohne Namen.'),
      h('dt', {}, 'Fotos'), h('dd', {}, 'Freiwillig. Bitte keine Gesichter oder Hausnummern fotografieren. Standortdaten der Fotos werden automatisch entfernt.'),
      h('dt', {}, 'Löschung'), h('dd', {}, `Die Angaben werden spätestens 6 Monate nach der Teilnahme gelöscht – auf Wunsch jederzeit früher: kurze Nachricht an Ken (${CONTACT.email}).`)),
    h('div.stack', { style: { marginTop: '32px' } },
      h('p', {}, h('strong', {}, 'Mit „Einverstanden und beginnen“ stimmen Sie zu, dass Ihre Antworten für die Masterthesis ausgewertet werden.')),
      cb('fotos', 'Ich bin einverstanden, dass meine Fotos (falls ich welche hinzufüge) für die Thesis verwendet werden.', false),
    ),
    h('div.nav', {}, h('button.btn.secondary', { type: 'button', onclick: viewStart }, 'Zurück'),
      h('div.right', {}, h('button.btn', { type: 'button', onclick: () => {
        c.teilnahme = true;
        if (!S.id) { S.id = newId(); S.started = new Date().toISOString(); }
        S.consent = { ...c, zeit: new Date().toISOString() }; persist(); viewPage(0);
      } }, 'Einverstanden und beginnen'))));
}

// ---------- Fotos ----------
function readImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Dieses Bildformat kann auf diesem Gerät nicht gelesen werden. Bitte ein JPEG- oder PNG-Foto wählen.')); };
    img.src = url;
  });
}
// Verkleinert so weit, dass das Foto in eine WhatsApp-Nachricht passt (Code ≤ 55.000 Zeichen). Neu zeichnen entfernt alle Metadaten (GPS/EXIF).
async function shrink(file) {
  const img = await readImage(file);
  for (const [max, q] of [[1000, 0.72], [900, 0.66], [800, 0.6], [720, 0.55], [640, 0.5], [560, 0.45]]) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', q);
    if (data.length - 23 <= 55000) return { data, w: c.width, h: c.height };
  }
  throw new Error('Das Foto ist zu groß. Bitte ein anderes wählen.');
}
const photoDraws = new Set(); // alle Foto-Felder der aktuellen Seite
function photoWidget(item, body) {
  const slot = item.type === 'sketch' ? 'skizze' : String(item.slot);
  const label = item.type === 'sketch' ? 'Skizze' : 'Foto';
  const box = h('div.photo-box'); const msg = h('p.small', { 'aria-live': 'polite' });
  const file = (capture) => { const i = h('input', { type: 'file', accept: 'image/*', class: 'sr', 'aria-label': label + ' wählen' }); if (capture) i.setAttribute('capture', 'environment'); i.addEventListener('change', () => { if (i.files[0]) add(i.files[0]); i.value = ''; }); return i; };
  const camIn = file(true), upIn = file(false);
  const draw = () => {
    clear(box);
    if (!S.consent.fotos) {
      const i = h('input', { type: 'checkbox', id: 'pc-' + slot });
      i.addEventListener('change', () => { if (i.checked) { S.consent.fotos = true; persist(); photoDraws.forEach(d => d()); } });
      box.append(h('p.small', {}, 'Für Fotos ist Ihr Einverständnis nötig:'), h('label.opt', { for: i.id }, i, h('span.ol', {}, 'Ich bin einverstanden, dass meine Fotos für die Thesis verwendet werden.')));
      return;
    }
    const ph = S.photos.find(p => p.slot === slot);
    if (ph) box.append(h('img', { src: ph.data, alt: `Vorschau ${label}` }), h('p.small.muted', {}, `${ph.w} × ${ph.h} px · Standortdaten entfernt`));
    box.append(h('div.photo-actions', {},
      h('label.btn', { for: 'cam-' + slot }, ph ? `${label} neu aufnehmen` : `${label} aufnehmen`),
      h('label.btn.secondary', { for: 'up-' + slot }, ph ? `${label} ersetzen` : `${label} hochladen`),
      ph ? h('button.btn.link', { type: 'button', onclick: async () => { if (await ask('Bild entfernen?', 'Entfernen')) { S.photos = S.photos.filter(p => p.slot !== slot); persist(); draw(); } } }, 'Entfernen') : null),
      Object.assign(camIn, { id: 'cam-' + slot }), Object.assign(upIn, { id: 'up-' + slot }), msg);
  };
  const add = async (f) => {
    msg.textContent = 'Bild wird vorbereitet …';
    try { const r = await shrink(f); S.photos = S.photos.filter(p => p.slot !== slot).concat([{ slot, ...r }]); persist(); draw(); msg.textContent = 'Bild hinzugefügt.'; }
    catch (e) { msg.textContent = e.message; }
  };
  photoDraws.add(draw); draw(); body.append(box);
}

// ---------- Fragebogenseiten ----------
function viewPage(i) {
  S.step = 'page'; S.page = i; persist(); photoDraws.clear();
  const p = S.q.pages[i]; const n = S.q.pages.length;
  const content = h('div'); let lastNr = null;
  for (const it of p.items) {
    const showNr = it.nr !== '00' && it.nr !== lastNr; lastNr = it.nr;
    content.append(renderItem(it, S.answers, { changed, explanations: S.q.explanations || {}, showNr, indent: p.id !== 'p00', photo: photoWidget, errors: S.errors }));
  }
  const go = (j) => { persist(); j >= n ? viewReview() : viewPage(j); };
  frame(
    h('div.progress', {}, h('div.meta', {}, h('span', {}, `Abschnitt ${i + 1} von ${n}`), h('span', {}, `${Math.round(i / n * 100)} %`)), h('div.bar', { role: 'progressbar', 'aria-label': 'Fortschritt', 'aria-valuemin': 0, 'aria-valuemax': n, 'aria-valuenow': i }, h('span', { style: { width: `${i / n * 100}%` } }))),
    h('div.section-head', {}, h('h2', {}, p.section), h('p.sub', {}, p.sub)),
    content,
    h('p#savestate.savestate', { 'aria-live': 'polite' }),
    h('div.nav', {},
      h('button.btn.secondary', { type: 'button', onclick: () => i === 0 ? viewConsent() : go(i - 1) }, 'Zurück'),
      h('div.right', {}, h('button.btn.secondary', { type: 'button', onclick: () => go(n) }, 'Zur Übersicht'), h('button.btn', { type: 'button', onclick: () => go(i + 1) }, i === n - 1 ? 'Weiter zur Übersicht' : 'Weiter'))));
  if (Object.keys(S.errors).length) document.querySelector('.q.error')?.scrollIntoView({ block: 'center' });
}

// ---------- Übersicht ----------
function viewReview() {
  S.step = 'review'; persist();
  const flat = flatten(S.q, S.answers);
  const errs = validate(S.q, S.answers);
  S.errors = Object.fromEntries(errs.map(e => [e.itemId, e.msg]));
  const cnt = answeredCount(S.q, S.answers);
  const pages = S.q.pages.map((p, i) => {
    const ids = new Set(p.items.map(x => x.id));
    const rows = flat.filter(f => ids.has(f.ref.split('.')[0]));
    const photos = S.photos.filter(ph => p.items.some(x => (x.type === 'photo' && String(x.slot) === ph.slot) || (x.type === 'sketch' && ph.slot === 'skizze')));
    return h('section.review-page', {},
      h('div.btnrow', { style: { justifyContent: 'space-between' } }, h('h3', {}, `${p.section} · ${p.sub.split('·').pop().trim()}`), h('button.btn.secondary.small', { type: 'button', onclick: () => viewPage(i) }, 'Bearbeiten')),
      errs.filter(e => e.page === p.id).map(e => h('p.errmsg', {}, e.msg)),
      rows.length ? rows.map(r => h('div.review-row', {}, h('div', {}, `${r.nr !== '00' ? r.nr + ' ' : ''}${r.frage}`), h('div.a', {}, r.wert))) : h('p.small.muted', { style: { marginTop: '8px' } }, 'Keine Angaben.'),
      photos.length ? h('div.thumbs', {}, photos.map(ph => h('img', { src: ph.data, alt: ph.slot === 'skizze' ? 'Skizze' : 'Bild 0' + ph.slot }))) : null);
  });
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Übersicht vor dem Absenden'),
      h('p', {}, `Sie haben ${cnt.n} von ${cnt.total} Fragen beantwortet. Über „Bearbeiten“ können Sie jede Angabe korrigieren.`)),
    errs.length ? h('div.box.stack', {}, h('p', {}, h('strong', {}, 'Bitte kurz prüfen:')),
      errs.map(e => { const i = S.q.pages.findIndex(p => p.id === e.page); const it = S.q.pages[i]?.items.find(x => x.id === e.itemId); return h('div', {}, h('p', {}, `${it?.nr && it.nr !== '00' ? it.nr + ' ' : ''}${it?.label || ''} – ${e.msg}`), h('button.btn.secondary.small', { type: 'button', onclick: () => viewPage(i) }, 'Zur Frage')); }),
      h('p.small', {}, 'Sie können auch ohne Korrektur absenden.')) : null,
    pages,
    h('div.box', { style: { marginTop: '40px' } }, h('p', {}, 'Nach dem Absenden wird Ihre Antwort-Nachricht für WhatsApp vorbereitet.'), errs.length ? h('p.small', {}, 'Hinweise oben können Sie korrigieren – Absenden geht aber auch so.') : null),
    h('div.nav', {}, h('button.btn.secondary', { type: 'button', onclick: () => viewPage(S.q.pages.length - 1) }, 'Zurück'),
      h('div.right', {}, h('button.btn', { type: 'button', onclick: () => { S.done = new Date().toISOString(); persist(); viewSend(); } }, 'Absenden'))));
}

// ---------- Nachricht erzeugen ----------
const b64url = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') return 'J' + b64url(raw);
  try {
    const out = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    return 'Z' + b64url(out);
  } catch { return 'J' + b64url(raw); } // ältere Browser: unkomprimiert
}
async function messages() {
  const payload = { v: 1, id: S.id, qv: S.q.version, test: S.test, started: S.started, submitted: S.done, consent: S.consent, answers: S.answers, photos: S.photos.map(p => ({ slot: p.slot, w: p.w, h: p.h })) };
  const code = await pack(payload);
  const n = S.photos.length;
  const main = `WOHNEN IM WANDEL – Antworten\nInterview ${S.id}${S.test ? ' (TEST)' : ''} · ${fmtDate(S.done)}\n${n ? `Dazu ${n} Foto-Nachricht${n > 1 ? 'en' : ''}.\n` : ''}Bitte unverändert senden.\n\nWIW1.A.${S.id}.${code}`;
  const photos = S.photos.map(p => ({ slot: p.slot, text: `WOHNEN IM WANDEL – ${p.slot === 'skizze' ? 'Skizze' : 'Foto ' + p.slot} zu ${S.id}\n\nWIW1.F.${S.id}.${p.slot}.${p.data.split(',')[1].replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}` }));
  return { main, photos };
}
// ---------- Alles in EINER Datei (ZIP: Code-Datei für den Import + Fotos zum Ansehen) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) { // [{name, data: Uint8Array}] – unkomprimiert gespeichert (Fotos und Code sind schon komprimiert)
  const enc = new TextEncoder(); const parts = []; const central = []; let off = 0;
  const d = new Date(); const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name); const crc = crc32(f.data); const n = f.data.length;
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true); lh.setUint32(18, n, true); lh.setUint32(22, n, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, f.data);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true); ch.setUint32(20, n, true); ch.setUint32(24, n, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name); off += 30 + name.length + n;
  }
  const csize = central.reduce((a, x) => a + x.length, 0);
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
async function bundle() {
  const { main, photos } = await messages(); const enc = new TextEncoder();
  const files = [{ name: `${S.id}_import.txt`, data: enc.encode([main, ...photos.map(p => p.text)].join('\n\n')) }];
  for (const p of S.photos) files.push({ name: `${S.id}_${p.slot === 'skizze' ? 'skizze' : 'foto_' + p.slot}.jpg`, data: Uint8Array.from(atob(p.data.split(',')[1]), c => c.charCodeAt(0)) });
  return new File([zip(files)], `Wohnen-im-Wandel_${S.id}${S.test ? '_TEST' : ''}.zip`, { type: 'application/zip' });
}
const waLink = (text) => `https://wa.me/${CONTACT.whatsapp || ''}?text=${encodeURIComponent(text)}`;

async function viewSend() {
  S.step = 'send';
  const { main, photos } = await messages();
  const block = (title, text, i, total) => {
    const ta = h('textarea.msg', { readonly: true, rows: 4, 'aria-label': title }); ta.value = text;
    const status = h('span.small', { 'aria-live': 'polite' });
    const copy = h('button.btn', { type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(text); status.textContent = '✓ Kopiert – jetzt in WhatsApp einfügen und senden.'; }
      catch { ta.focus(); ta.select(); status.textContent = 'Bitte den markierten Text lang drücken und „Kopieren“ wählen.'; }
    } }, 'Kopieren');
    const short = text.length < 7000;
    return h('section.box.stack', { style: { marginTop: '24px' } },
      h('h3', {}, `${total > 1 ? `Nachricht ${i} von ${total}: ` : ''}${title}`),
      short ? h('p', {}, 'Tippen Sie auf „In WhatsApp öffnen“, wählen Sie Ken als Empfänger und senden Sie die vorbereitete Nachricht. Falls der Text dort fehlt: „Kopieren“ und in WhatsApp einfügen.')
        : h('p', {}, 'Tippen Sie auf „Kopieren“, öffnen Sie den Chat mit Ken in WhatsApp, fügen Sie den Text ein und senden Sie ihn.'),
      h('div.btnrow', {}, short ? h('a.btn', { href: waLink(text), target: '_blank', rel: 'noopener' }, 'In WhatsApp öffnen') : null, copy, short ? null : h('a.btn.secondary', { href: waLink(''), target: '_blank', rel: 'noopener' }, 'WhatsApp öffnen')),
      status, ta);
  };
  const total = 1 + photos.length;
  const file = await bundle().catch(() => null);
  const canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  const shareState = h('p', { 'aria-live': 'polite', style: { fontWeight: '700' } });
  const oneStep = file ? h('section.box.stack', { style: { marginTop: '24px' } },
    h('h3', {}, 'Senden – alles in einer Nachricht'),
    canShare ? h('p', {}, 'Tippen Sie auf „Jetzt senden“. Wählen Sie dann „WhatsApp“ und Ken als Empfänger – und senden. Ihre Antworten und Fotos stecken zusammen in einer Datei.')
      : h('p', {}, 'Tippen Sie auf „Datei speichern“ und schicken Sie die Datei Ken per WhatsApp (Büroklammer bzw. Plus → Dokument) oder per E-Mail. Ihre Antworten und Fotos stecken zusammen in dieser einen Datei.'),
    h('div.btnrow', {}, canShare ? h('button.btn', { type: 'button', onclick: async () => {
      try { await navigator.share({ files: [file] }); /* nur die Datei – mit Zusatztext verschickt WhatsApp am iPhone teils nur den Text */ shareState.textContent = '✓ Geteilt. Vielen Dank!'; }
      catch (e) { if (e?.name !== 'AbortError') shareState.textContent = 'Das hat nicht geklappt. Bitte „Datei speichern“ oder die andere Möglichkeit unten nutzen.'; }
    } }, 'Jetzt senden (WhatsApp)') : null,
      h('a.btn' + (canShare ? '.secondary' : ''), { href: URL.createObjectURL(file), download: file.name }, 'Datei speichern')),
    shareState) : null;
  frame(

    h('div.section-head.stack', {}, h('h2', {}, 'Fast geschafft – bitte jetzt senden'),
      h('p', {}, `Ihre Antworten sind fertig vorbereitet (Interview ${S.id}).`)),
    oneStep,
    (() => {
      const alt = h('div.stack', {}, h('p.small', {}, `Als Textnachricht${total > 1 ? `en (${total} Stück)` : ''}: Der lange Code enthält Ihre Antworten – bitte nicht verändern.`), block('Antworten', main, 1, total), photos.map((p, k) => block(p.slot === 'skizze' ? 'Skizze' : `Foto ${p.slot}`, p.text, k + 2, total)));
      return oneStep ? h('details', { style: { marginTop: '24px' } }, h('summary', {}, 'Klappt nicht? Andere Möglichkeit'), alt) : alt;
    })(),

    h('div.notice.small', { style: { marginTop: '24px' } }, `Kein WhatsApp? Dann den Text per E-Mail an ${CONTACT.email} schicken. `, h('a', { href: `mailto:${CONTACT.email}?subject=${encodeURIComponent('Wohnen im Wandel – ' + S.id)}` }, 'E-Mail öffnen')),
    h('div.section-head.stack', { style: { marginTop: '40px' } }, h('h3', {}, 'Vielen Dank für Ihre Teilnahme!'),
      h('p.small', {}, 'Diese Seite bleibt auf Ihrem Gerät gespeichert. Sie können sie erneut öffnen, falls eine Nachricht nicht angekommen ist.')),
    h('div.nav', {}, h('button.btn.secondary', { type: 'button', onclick: () => { S.done = null; viewReview(); } }, 'Antworten noch ändern'), h('span')));
}

// ---------- Start ----------
(async function init() {
  try { S.q = await (await fetch('./questionnaire.json')).json(); }
  catch { app.textContent = 'Die Befragung konnte nicht geladen werden. Bitte laden Sie die Seite neu.'; return; }
  S.test = location.hash === '#test';
  // Zurück-Taste des Geräts/Browsers: einen Schritt zurück innerhalb der Befragung statt die Seite zu verlassen
  history.replaceState({ wiw: 'base' }, ''); history.pushState({ wiw: 'app' }, '');
  window.addEventListener('popstate', () => {
    if (S.step === 'start') { history.back(); return; }
    history.pushState({ wiw: 'app' }, '');
    if (S.step === 'consent') viewStart();
    else if (S.step === 'page') S.page > 0 ? viewPage(S.page - 1) : viewConsent();
    else if (S.step === 'review') viewPage(S.q.pages.length - 1);
    else if (S.step === 'send') { S.done = null; persist(); viewReview(); }
  });
  viewStart();
})();
