// WOHNEN IM WANDEL – öffentliche Befragung.
// Antworten werden auf dem Gerät zwischengespeichert und mit „Absenden“ direkt übermittelt:
// 1) als E-Mail an Ken (Web3Forms) – Mailtext in der Verwaltung unter „Import“ einfügen;
// 2) zur Sicherung an Kens Google-Formular (in Teilstücken „WIWP.<schlüssel>.<k>.<n>.<daten>“, max. ca. 30.000 Zeichen je Feld).
// Der private Verwaltungsbereich setzt die Teilstücke beim Import wieder zu den WIW1-Codes zusammen.
import { h, $, clear, fmtDate } from './dom.js?v=20261209v8d';
import { renderItem } from './render.js?v=20261209v8d';
import { flatten, validate, answeredCount } from './answers.js?v=20261209v8d';
import { CONTACT, FORM, MAIL } from './config.js?v=20261209v8d';

const app = $('#app');
const LS = 'wiw_umfrage_v1';
const S = { q: null, answers: {}, consent: {}, photos: [], step: 'start', page: 0, errors: {}, test: false, id: null, started: null, done: null, sent: null };

// ---------- Zwischenspeicher auf diesem Gerät ----------
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS)); } catch { return null; } },
  set(v) { try { localStorage.setItem(LS, JSON.stringify(v)); return true; } catch { return false; } },
  clear() { try { localStorage.removeItem(LS); } catch {} },
};
let saveTimer;
function persist() {
  const full = { id: S.id, test: S.test, started: S.started, qvStart: S.qvStart, answers: S.answers, consent: S.consent, photos: S.photos, step: S.step, page: S.page, done: S.done, sent: S.sent, at: Date.now() };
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

// ---------- Vorschau: kompletter Bogen auf einer Seite (nichts wird gespeichert oder gesendet) ----------
function viewPreview() {
  S.step = 'preview';
  const A = {}; // nur für die Vorschau, wird nie gespeichert
  const ctx = { changed: () => {}, explanations: {}, photo: (item, body) => body.append(h('p.small.muted', {}, item.type === 'sketch' ? '[Hier kann ein Foto der Skizze aufgenommen oder hochgeladen werden.]' : '[Hier kann ein Foto aufgenommen oder hochgeladen werden.]')), errors: {} };
  const pages = S.q.pages.map((p, i) => {
    const content = h('div'); let lastNr = null;
    for (const it of p.items) {
      const showNr = it.nr !== '00' && it.nr !== lastNr; lastNr = it.nr; const el = renderItem(it, A, { ...ctx, showNr, indent: p.id !== 'p00' });
      // Auswahllisten sind im Ausdruck zugeklappt – Antwortmöglichkeiten deshalb darunter aufführen
      const lists = [...(it.columns || []).filter(c => c.select && it.layout !== 'radios').map(c => [c.label, c.select.map(x => x[1])]), ...(it.items || []).flatMap(x => (x.fields || []).filter(f => f.input === 'select').map(f => [f.label, f.options]))];
      if (lists.length) el.append(h('p.small.muted', {}, 'Auswahl: ' + lists.map(([l, o]) => `${l.replace(/:$/, '')}: ${o.join(' · ')}`).join(' | ')));
      content.append(el);
    }
    return h('section.preview-page', {}, h('p.small.muted', {}, `Abschnitt ${i + 1} von ${S.q.pages.length}`), h('div.section-head', {}, h('h2', {}, p.section), h('p.sub', {}, p.sub), p.intro ? h('p.page-intro', {}, p.intro) : null), content);
  });
  frame(
    h('div.box.stack.no-print', {}, h('p', {}, h('strong', {}, 'Vorschau des kompletten Fragebogens (Fassung ' + S.q.version + ')')),
      h('p.small', {}, 'Hier sehen Sie alle Fragen auf einer Seite. Sie können probeweise etwas anklicken – es wird nichts gespeichert und nichts gesendet.'),
      h('div.btnrow', {}, h('button.btn', { type: 'button', onclick: () => window.print() }, 'Drucken / als PDF speichern'), h('a.btn.secondary', { href: './' }, 'Zur Befragung'))),
    h('div.section-head.stack', {}, h('h2', {}, 'Einführung'), h('h3', { style: { marginTop: '24px' } }, S.q.intro.heading), S.q.intro.paragraphs.map(p => h('p', {}, p))),
    pages);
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
      h('p', {}, 'Am Ende tippen Sie auf „Absenden“ – Ihre Antworten werden dann direkt an Ken Venâncio übermittelt. Keine Registrierung, kein Kopieren, keine Telefonnummer nötig.')),
    saved?.done ? (saved.sent
      ? h('div.notice', { style: { marginTop: '24px' } }, `Sie haben die Befragung auf diesem Gerät bereits abgeschlossen und übermittelt (${saved.id}). Vielen Dank!`)
      : h('div.notice', { style: { marginTop: '24px' } }, `Ihre Befragung (${saved.id}) ist abgeschlossen, wurde aber noch nicht übermittelt. `, h('button.btn.link', { type: 'button', onclick: () => { Object.assign(S, saved); S.photos ||= []; viewSend(); } }, 'Jetzt übermitteln'))) : null,
    h('div.nav', {},
      open ? h('button.btn.secondary', { type: 'button', onclick: async () => { if (await ask('Bisherige Angaben auf diesem Gerät verwerfen und neu beginnen?', 'Neu beginnen')) { store.clear(); reset(); viewConsent(); } } }, 'Neu beginnen') : h('span'),
      h('div.right', {}, open ? h('button.btn', { type: 'button', onclick: () => { Object.assign(S, saved, { done: null, sent: null }); S.photos ||= []; S.step === 'review' ? viewReview() : viewPage(Math.min(S.page || 0, S.q.pages.length - 1)); } }, 'Befragung fortsetzen')
        : h('button.btn', { type: 'button', onclick: () => { if (saved?.done) { store.clear(); } reset(); viewConsent(); } }, saved?.done ? 'Neue Befragung beginnen' : 'Befragung beginnen'))));
}
function reset() { Object.assign(S, { qvStart: null, answers: {}, consent: {}, photos: [], page: 0, errors: {}, id: null, started: null, done: null, sent: null }); }

// ---------- Hinweise und Einverständnis ----------
function viewConsent() {
  S.step = 'consent';
  const c = { ...S.consent };
  const cb = (key, text, req) => { const i = h('input', { type: 'checkbox', id: 'c-' + key }); i.checked = !!c[key]; i.addEventListener('change', () => { c[key] = i.checked; }); return h('label.opt', { for: 'c-' + key }, i, h('span.ol', {}, text, req ? h('strong', {}, ' (erforderlich)') : ' (freiwillig)')); };
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Kurz vorab'),
      h('p', {}, 'Die Befragung gehört zur Masterthesis „Das Haus wird mehr.“ von Ken Venâncio an der HafenCity Universität Hamburg. Die Teilnahme ist freiwillig; Namen oder Adressen werden nicht abgefragt.')),
    h('dl.kv', { style: { marginTop: '24px' } },
      h('dt', {}, 'Was passiert mit den Antworten?'), h('dd', {}, 'Sie werden beim Absenden direkt an Ken übermittelt (per E-Mail über den Dienst Web3Forms und zur Sicherung in sein Google-Konto) und für die Thesis ausgewertet – auch mit Unterstützung von KI (Claude). Veröffentlicht werden nur zusammengefasste Ergebnisse ohne Namen.'),
      h('dt', {}, 'Fotos'), h('dd', {}, 'Freiwillig. Bitte keine Gesichter oder Hausnummern fotografieren. Standortdaten der Fotos werden automatisch entfernt.'),
      h('dt', {}, 'Löschung'), h('dd', {}, `Die Angaben werden spätestens 6 Monate nach der Teilnahme gelöscht – auf Wunsch jederzeit früher: kurze Nachricht an Ken (${CONTACT.email}).`)),
    h('div.stack', { style: { marginTop: '32px' } },
      h('p', {}, h('strong', {}, 'Mit „Einverstanden und beginnen“ stimmen Sie zu, dass Ihre Antworten für die Masterthesis ausgewertet werden.')),
      cb('fotos', 'Ich bin einverstanden, dass meine Fotos (falls ich welche hinzufüge) für die Thesis verwendet werden.', false),
    ),
    h('div.nav', {}, h('button.btn.secondary', { type: 'button', onclick: viewStart }, 'Zurück'),
      h('div.right', {}, h('button.btn', { type: 'button', onclick: () => {
        try {
          c.teilnahme = true;
          if (!S.id) { S.id = newId(); S.started = new Date().toISOString(); S.qvStart = S.q.version; }
          S.consent = { ...c, zeit: new Date().toISOString() }; persist(); viewPage(0);
        } catch (e) { (window.wiwErr || console.error)('Start: ' + (e && e.message || e) + (e && e.stack ? ' | ' + String(e.stack).split('\n')[0] : '')); }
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
// Verkleinert so weit, dass das Foto klein bleibt (Code ≤ 55.000 Zeichen). Neu zeichnen entfernt alle Metadaten (GPS/EXIF).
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
    h('div.section-head', {}, h('h2', {}, p.section), h('p.sub', {}, p.sub), p.intro ? h('p.page-intro', {}, p.intro) : null),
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
    h('div.box', { style: { marginTop: '40px' } }, h('p', {}, 'Mit „Absenden“ werden Ihre Antworten direkt übermittelt.'), errs.length ? h('p.small', {}, 'Hinweise oben können Sie korrigieren – Absenden geht aber auch so.') : null),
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
  const qvStart = S.qvStart || 'V07'; // ältere Zwischenstände stammen aus V07
  const payload = { v: 1, id: S.id, qv: qvStart === S.q.version ? S.q.version : `${qvStart}/${S.q.version}`, test: S.test, started: S.started, submitted: S.done, consent: S.consent, answers: S.answers, photos: S.photos.map(p => ({ slot: p.slot, w: p.w, h: p.h })) };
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
async function viewSend() {
  S.step = 'send';
  const state = h('p', { 'aria-live': 'polite', role: 'status' });
  const retry = h('button.btn', { type: 'button', hidden: true, onclick: () => submit() }, 'Erneut senden');
  const fallback = h('div.stack', { hidden: true, style: { marginTop: '24px' } });
  const back = h('button.btn.secondary', { type: 'button', onclick: () => { S.done = null; S.sent = null; viewReview(); } }, 'Antworten noch ändern');
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Antworten werden übermittelt'), h('p', {}, `Interview ${S.id}`)),
    h('section.box.stack', { style: { marginTop: '24px' } }, state, h('div.btnrow', {}, retry)),
    fallback,
    h('div.nav', {}, back, h('span')));
  async function submit() {
    retry.hidden = true; fallback.hidden = true; back.disabled = true;
    state.textContent = 'Wird gesendet … bitte die Seite geöffnet lassen.';
    try {
      const { main, photos } = await messages();
      // Nur die Codes übertragen (Zeichen A–Z, 0–9, . _ -), getrennt durch „~“
      const codes = [main, ...(S.consent.fotos ? photos.map(p => p.text) : [])].map(t => t.slice(t.indexOf('WIW1.'))).join('~');
      const key = S.id + '-' + Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
      const mailOk = await sendMail(main, codes).catch(() => false);
      const size = 25000; const n = Math.ceil(codes.length / size);
      for (let k = 0; k < n; k++) {
        state.textContent = n > 1 ? `Wird gesendet … (${k + 1} von ${n}) – bitte die Seite geöffnet lassen.` : 'Wird gesendet … bitte die Seite geöffnet lassen.';
        const part = `WIWP.${key}.${k + 1}.${n}.${codes.slice(k * size, (k + 1) * size)}`;
        try { await sendPart(part); } catch (e) { if (!mailOk) throw e; break; }
      }
      S.sent = new Date().toISOString(); persist(); viewThanks();
    } catch (e) {
      back.disabled = false;
      state.textContent = 'Das Senden hat nicht geklappt – meist liegt es an der Internetverbindung. Ihre Antworten sind auf diesem Gerät gespeichert. Bitte versuchen Sie es noch einmal.';
      retry.hidden = false;
      const file = await bundle().catch(() => null);
      clear(fallback);
      if (file) fallback.append(h('details', {}, h('summary', {}, 'Klappt weiterhin nicht?'),
        h('p.small', {}, `Speichern Sie Ihre Antworten als Datei und schicken Sie sie per E-Mail an ${CONTACT.email}.`),
        h('div.btnrow', {}, h('a.btn.secondary', { href: URL.createObjectURL(file), download: file.name }, 'Datei speichern'),
          h('a.btn.secondary', { href: `mailto:${CONTACT.email}?subject=${encodeURIComponent('Wohnen im Wandel – ' + S.id)}` }, 'E-Mail öffnen'))));
      fallback.hidden = !file;
    }
  }
  submit();
}

async function sendMail(main, codes) {
  // Erst komplett mit Fotos; ist das zu groß, nur die Antworten (Fotos liegen dann im Google-Formular)
  if (await sendMailOnce(main, codes.replace(/~/g, '\n\n'), '')) return true;
  const n = (codes.match(/~/g) || []).length;
  return n ? sendMailOnce(main, main.slice(main.indexOf('WIW1.')), `Hinweis: Die ${n} Foto(s) waren zu groß für diese Mail. Sie liegen im Google-Formular (Antworten herunterladen → Verwaltung → Import).`) : false;
}
async function sendMailOnce(main, body, note) {
  const head = main.slice(0, main.indexOf('WIW1.')).replace(/Dazu \d+ Foto-Nachricht(en)?\.\n/, '').replace('Bitte unverändert senden.', '').trim();
  const message = `${head}\n${note ? '\n' + note + '\n' : ''}\nSo importieren – am Laptop: Mail über „…“ → „Herunterladen“ als Datei speichern → Verwaltung → Import → Datei hineinziehen. Am Handy: Text lang drücken → „Alles auswählen“ → „Kopieren“ → Verwaltung → Import → einfügen.\n\n${body}`;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60000);
  try {
    // FormData statt JSON: einfache Anfrage ohne CORS-Vorabprüfung
    const fd = new FormData();
    fd.append('access_key', MAIL.key); fd.append('subject', `Wohnen im Wandel – Antworten ${S.id}${S.test ? ' (TEST)' : ''}`);
    fd.append('from_name', 'Wohnen im Wandel – Befragung'); fd.append('message', message);
    const r = await fetch(MAIL.url, { method: 'POST', headers: { Accept: 'application/json' }, body: fd, signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    return !!j.success;
  } catch { return false; } finally { clearTimeout(t); }
}

// Google-Formulare antworten ohne CORS-Freigabe: Die Antwort ist nicht lesbar, ein Netzwerkfehler wird aber erkannt.
async function sendPart(text) {
  for (let attempt = 1; ; attempt++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60000);
    try {
      await fetch(FORM.url, { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ [FORM.field]: text }), signal: ctl.signal });
      return;
    } catch (e) { if (attempt >= 3) throw e; await new Promise(r => setTimeout(r, 1500 * attempt)); }
    finally { clearTimeout(t); }
  }
}

function viewThanks() {
  S.step = 'thanks';
  frame(
    h('div.section-head.stack', {}, h('h2', {}, 'Vielen Dank für Ihre Teilnahme!'),
      h('p', {}, `Ihre Antworten sind angekommen (Interview ${S.id}). Sie müssen nichts weiter tun und können diese Seite schließen.`)),
    h('p.small', { style: { marginTop: '24px' } }, `Möchten Sie Ihre Angaben später löschen lassen? Schreiben Sie unter Angabe der Interview-ID an ${CONTACT.email}.`));
}

// ---------- Start ----------
(async function init() {
  try { S.q = await (await fetch('./questionnaire.json?v=20261209v8d')).json(); }
  catch { app.textContent = 'Die Befragung konnte nicht geladen werden. Bitte laden Sie die Seite neu.'; return; }
  S.test = location.hash === '#test';
  window.addEventListener('hashchange', () => { if (location.hash === '#vorschau' || S.step === 'preview') location.reload(); });
  if (location.hash === '#vorschau') { viewPreview(); return; }
  // Zurück-Taste des Geräts/Browsers: einen Schritt zurück innerhalb der Befragung statt die Seite zu verlassen
  history.replaceState({ wiw: 'base' }, ''); history.pushState({ wiw: 'app' }, '');
  window.addEventListener('popstate', () => {
    if (location.hash === '#vorschau') return; // Wechsel in die Vorschau: lädt neu (siehe hashchange)
    if (S.step === 'start') { history.back(); return; }
    history.pushState({ wiw: 'app' }, '');
    if (S.step === 'consent') viewStart();
    else if (S.step === 'page') S.page > 0 ? viewPage(S.page - 1) : viewConsent();
    else if (S.step === 'review') viewPage(S.q.pages.length - 1);
    else if (S.step === 'send') { S.done = null; persist(); viewReview(); }
    else if (S.step === 'thanks') viewStart();
  });
  viewStart();
})();
