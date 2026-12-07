// Gemeinsame Logik für Browser und Server: Antworten lesen, prüfen und mit Fragenreferenz darstellen.
// Jede Angabe erhält eine eindeutige Referenz (z. B. "q04_taetigkeiten.kochen_essen.ort"), über die
// Befunde, Interpretationen und Anforderungen auf die Originalantwort zurückgeführt werden.

export const optLabel = (item, v) => (item.options || []).find(o => o.v === v)?.label ?? v;
const empty = v => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(empty));
export const isEmpty = empty;

export function allItems(q, { internal = true } = {}) {
  const out = [];
  for (const p of q.pages) for (const it of p.items) if (internal || !it.internal) out.push({ page: p, item: it });
  return out;
}
export const findItem = (q, id) => { for (const p of q.pages) for (const it of p.items) if (it.id === id) return { page: p, item: it }; return null; };

function choiceText(item, val, other) {
  if (empty(val)) return null;
  const arr = Array.isArray(val) ? val : [val];
  return arr.map(v => { const o = (item.options || []).find(x => x.v === v); const l = o ? o.label : v; return (o && o.other || v === 'sonstiges') && other ? `${l.replace(/:$/, '')}: ${other}` : l.replace(/:$/, ''); }).join('; ');
}
const qLabel = (item, fallback) => (item.label || item.aria || fallback || '').replace(/:$/, '');

/** Liefert alle beantworteten Einzelangaben: { ref, nr, itemId, frage, wert } */
export function flatten(q, answers = {}, { internal = false } = {}) {
  const out = [];
  const push = (ref, nr, itemId, frage, wert) => { if (wert !== null && wert !== undefined && String(wert).trim() !== '') out.push({ ref, nr, itemId, frage, wert: String(wert).trim() }); };
  const visit = (it, val, nr, prefix, ctxLabel, src, topId = it.id) => {
    const ref = prefix ? `${prefix}.${it.id}` : it.id;
    const label = [ctxLabel, qLabel(it)].filter(Boolean).join(' – ');
    switch (it.type) {
      case 'choice': case 'multi': push(ref, nr, topId, label, choiceText(it, val, src[it.id + ':other'])); break;
      case 'text': case 'photo': push(ref, nr, topId, label, val); break;
      case 'fields': for (const f of it.fields) {
        const v = val?.[f.id]; const unk = val?.[f.id + '_unknown'];
        const fl = label ? `${label} – ${f.label.replace(/:$/, '')}` : f.label.replace(/:$/, '');
        push(`${ref}.${f.id}`, nr, topId, fl, unk ? (f.unknown || 'unbekannt') : (empty(v) ? null : `${v}${f.suffix ? ' ' + f.suffix : ''}`));
      } break;
      case 'matrix': for (const r of it.rows) {
        const v = val?.[r.id]; const starred = (src[it.id + ':star'] || []).includes(r.id);
        if (!empty(v) || starred) push(`${ref}.${r.id}`, nr, topId, `${label} – ${r.label}`, [v ? optLabelFrom(it.columns, v) : null, starred ? '★ Priorität' : null].filter(Boolean).join(' · '));
      } break;
      case 'table':
        if (it.rows) for (const r of it.rows) {
          const row = val?.[r.id] || {}; const rl = r.other && row._label ? `${r.label.replace(/:$/, '')}: ${row._label}` : r.label;
          for (const c of it.columns) push(`${ref}.${r.id}.${c.id}`, nr, topId, `${label} – ${rl} – ${c.label}`, cellText(c, row[c.id]));
          if (r.other && row._label && it.columns.every(c => empty(row[c.id]))) push(`${ref}.${r.id}._label`, nr, topId, `${label} – ${r.label}`, row._label);
        } else (val || []).forEach((row, i) => { for (const c of it.columns) push(`${ref}.${i + 1}.${c.id}`, nr, topId, `${label} – ${it.rowLabel || 'Zeile'} ${i + 1} – ${c.label}`, cellText(c, row?.[c.id])); });
        break;
      case 'group': for (const sub of it.items) visit(sub, val?.[sub.id], nr, ref, '', val || {}, topId); break;
    }
  };
  for (const { item } of allItems(q, { internal })) visit(item, answers[item.id], item.nr, '', '', answers);
  return out;
}
const optLabelFrom = (opts, v) => (opts || []).find(o => o.v === v)?.label ?? v;
function cellText(c, v) { if (empty(v)) return null; if (c.select) { const s = c.select.find(x => x[0] === v); return s ? s[1] : v; } return v; }

/** Prüft Antworten auf Formregeln (z. B. "bis zu drei"). Gibt Liste von Fehlern { itemId, page, msg } zurück. */
const toNum = (x) => Number(String(x).replace(/ca\.?|circa|m²|qm|m2|jahre?|ungefähr|~/gi, '').replace(',', '.').trim());
export function validate(q, answers = {}) {
  const errors = [];
  for (const { page, item } of allItems(q, { internal: false })) {
    const v = answers[item.id];
    if (item.required && empty(v)) errors.push({ itemId: item.id, page: page.id, msg: 'Diese Angabe ist erforderlich.' });
    if (item.type === 'multi' && item.max && Array.isArray(v) && v.length > item.max) errors.push({ itemId: item.id, page: page.id, msg: `Bitte höchstens ${item.max} Aspekte auswählen.` });
    if (item.type === 'matrix' && item.star && (answers[item.id + ':star'] || []).length > item.star.max) errors.push({ itemId: item.id, page: page.id, msg: `Bitte höchstens ${item.star.max} Prioritäten markieren.` });
    if (item.type === 'fields') for (const f of item.fields) { const x = v?.[f.id]; if (f.input === 'number' && !empty(x) && !(toNum(x) >= 0 && toNum(x) < 100000)) errors.push({ itemId: item.id, page: page.id, msg: `${f.label.replace(/:$/, '')}: bitte eine Zahl angeben.` }); }
  }
  return errors;
}

/** Entfernt unbekannte Schlüssel und begrenzt Längen (serverseitige Bereinigung). */
export function sanitize(q, answers = {}) {
  const out = {}; const allowed = new Set();
  for (const { item } of allItems(q, { internal: false })) { allowed.add(item.id); allowed.add(item.id + ':other'); allowed.add(item.id + ':star'); }
  const clean = (x, depth = 0) => {
    if (depth > 5) return null;
    if (typeof x === 'string') return x.slice(0, 5000);
    if (typeof x === 'number' || typeof x === 'boolean' || x === null) return x;
    if (Array.isArray(x)) return x.slice(0, 50).map(y => clean(y, depth + 1));
    if (typeof x === 'object') { const o = {}; for (const [k, v] of Object.entries(x).slice(0, 100)) o[String(k).slice(0, 80)] = clean(v, depth + 1); return o; }
    return null;
  };
  for (const [k, v] of Object.entries(answers || {})) if (allowed.has(k)) out[k] = clean(v);
  return out;
}

export function answeredCount(q, answers) {
  let n = 0, total = 0;
  for (const { item } of allItems(q, { internal: false })) { if (item.type === 'info' || item.type === 'sketch') continue; total++; if (!empty(answers[item.id]) || !empty(answers[item.id + ':star'])) n++; }
  return { n, total };
}
