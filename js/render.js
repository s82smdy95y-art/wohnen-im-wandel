// Darstellung der Fragebogenelemente. Antworten werden in `A` (Objekt) gehalten; `changed()` speichert.
import { h } from './dom.js?v=20261209v8f';
let uid = 0; const nid = (p) => `${p}-${++uid}`;

export function renderItem(item, A, ctx) {
  // A: Antwortobjekt des Kontexts (bei Gruppen: Unterobjekt); ctx: { changed, explanations, showNr, photo, errors, child }
  const showNr = ctx.showNr && item.nr && !ctx.child;
  const wrap = h('section.q', { id: 'q-' + (ctx.prefix || '') + item.id, class: [ctx.child ? 'child' : '', ctx.errors?.[item.id] ? 'error' : ''].join(' ') });
  if (item.label && !(item.inline && item.type === 'text')) {
    const lid = nid('l');
    wrap.append(h('div.q-head', { class: showNr ? '' : 'nonr' }, showNr ? h('span.q-nr', { 'aria-hidden': 'true' }, item.nr) : null, h(ctx.child ? 'h4.q-label.sub' : 'h3.q-label', { id: lid }, item.label)));
    wrap.dataset.labelId = lid;
  }
  if (item.desc) wrap.append(h('p.desc', {}, item.desc));
  if (item.hint) wrap.append(h('p.hint', {}, item.hint));
  const ex = ctx.explanations?.[item.id];
  if (ex) {
    const box = h('div.explain', { hidden: true, id: nid('ex') }, ex);
    const btn = h('button.explain-btn', { type: 'button', 'aria-expanded': 'false', 'aria-controls': box.id, onclick: () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); } }, 'Was ist damit gemeint?');
    wrap.append(btn, box);
  }
  const body = h('div.q-body');
  const W = widgets[item.type]; if (W) W(item, A, ctx, body, wrap);
  if (body.childNodes.length) wrap.append(body);
  if (item.example) wrap.append(h('p.example', {}, h('span', {}, 'Beispiel: '), item.example));
  if (ctx.errors?.[item.id]) { wrap.classList.add('error'); const m = h('p.errmsg', { role: 'alert' }, ctx.errors[item.id]); const clearErr = () => { wrap.classList.remove('error'); m.remove(); delete ctx.errors[item.id]; wrap.removeEventListener('input', clearErr); wrap.removeEventListener('change', clearErr); }; wrap.addEventListener('input', clearErr); wrap.addEventListener('change', clearErr); const after = wrap.querySelector(':scope > .q-label, :scope > legend, :scope > h3, :scope > label'); after ? after.after(m) : wrap.prepend(m); }
  return wrap;
}

const groupLabel = (wrap, item) => wrap.dataset.labelId ? { 'aria-labelledby': wrap.dataset.labelId } : { 'aria-label': item.aria || item.label || item.id };

const widgets = {
  info() {},
  text(item, A, ctx, body, wrap) {
    const id = nid('t');
    const el = item.lines > 1 || !item.inline ? h('textarea', { id, rows: Math.max(2, item.lines || 2), 'aria-labelledby': wrap.dataset.labelId }) : h('input', { id, type: 'text' });
    el.value = A[item.id] || '';
    el.addEventListener('input', () => { A[item.id] = el.value; ctx.changed(); });
    if (item.inline) body.append(h('div.inline-text', {}, h('label', { for: id, style: item.strong ? { fontWeight: 700 } : {} }, item.label), el));
    else body.append(el);
  },
  choice(item, A, ctx, body, wrap) { choiceLike(item, A, ctx, body, wrap, false); },
  multi(item, A, ctx, body, wrap) { choiceLike(item, A, ctx, body, wrap, true); },
  fields(item, A, ctx, body) {
    const v = A[item.id] ||= {};
    const row = h('div.fields');
    for (const f of item.fields) {
      const id = nid('f'); let inp;
      if (f.input === 'select') { inp = h('select', { id }, h('option', { value: '' }, '–'), f.options.map(o => h('option', { value: o }, o))); inp.value = v[f.id] || ''; inp.addEventListener('change', () => { v[f.id] = inp.value; ctx.changed(); }); }
      else { inp = h('input', { id, type: 'text', inputmode: f.input === 'number' ? 'decimal' : 'text' }); inp.value = v[f.id] ?? ''; inp.addEventListener('input', () => { v[f.id] = inp.value; ctx.changed(); }); }
      const fe = h('div.field', { class: f.size === 's' || f.input === 'number' ? 's' : '' }, h('label.fl', { for: id }, f.label.replace(/:\s*$/, ''), f.suffix ? h('span.unit', {}, ` (in ${f.suffix === 'Jahre' ? 'Jahren' : f.suffix})`) : null, /\?\s*$/.test(f.label) ? '' : ':'), h('div.fin', {}, inp, f.suffix ? h('span.suffix', {}, f.suffix) : null));
      if (f.unknown) {
        const cb = h('input', { type: 'checkbox', id: nid('u') }); cb.checked = !!v[f.id + '_unknown'];
        const sync = () => { inp.disabled = cb.checked; }; sync();
        cb.addEventListener('change', () => { v[f.id + '_unknown'] = cb.checked; if (cb.checked) { v[f.id] = ''; inp.value = ''; } sync(); ctx.changed(); });
        fe.append(h('label.unk', { for: cb.id }, cb, h('span', {}, f.unknown)));
      }
      row.append(fe);
    }
    body.append(row);
    if (item.note) body.append(h('p.hint', {}, item.note));
  },
  matrix(item, A, ctx, body, wrap) {
    const v = A[item.id] ||= {};
    const stars = A[item.id + ':star'] ||= [];
    const tbl = h('table.tbl.cards.matrix', groupLabel(wrap, item));
    tbl.append(h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, item.rowHeader || ''), item.columns.map(c => h('th.c', { scope: 'col' }, c.label)), item.star ? h('th.c', { scope: 'col' }, '★ ' + item.star.label) : null)));
    const tb = h('tbody');
    const starBoxes = [];
    for (const r of item.rows) {
      const name = nid('m');
      const tr = h('tr', {}, h('th', { scope: 'row', id: name + '-l' }, r.label));
      for (const c of item.columns) {
        const inp = h('input', { type: 'radio', name, value: c.v, 'aria-label': `${r.label}: ${c.label}` }); inp.checked = v[r.id] === c.v;
        inp.addEventListener('click', () => { if (v[r.id] === c.v) { delete v[r.id]; inp.checked = false; } else v[r.id] = c.v; ctx.changed(); });
        tr.append(h('td.c', { 'data-label': c.label }, h('label.cell-radio', {}, inp)));
      }
      if (item.star) {
        const cb = h('input', { type: 'checkbox', 'aria-label': `${r.label}: persönliche Priorität (Stern)` }); cb.checked = stars.includes(r.id); starBoxes.push([cb, r.id]);
        cb.addEventListener('change', () => { const i = stars.indexOf(r.id); if (cb.checked && i < 0) stars.push(r.id); if (!cb.checked && i >= 0) stars.splice(i, 1); limit(); ctx.changed(); });
        tr.append(h('td.c.star', { 'data-label': '★ Priorität' }, h('label.cell-radio', {}, cb)));
      }
      tb.append(tr);
    }
    const limit = () => { if (!item.star) return; const full = stars.length >= item.star.max; for (const [cb] of starBoxes) cb.disabled = full && !cb.checked; };
    limit();
    tbl.append(tb); body.append(tbl);
    body.append(h('p.small.muted.no-print', {}, 'Eine erneute Auswahl desselben Feldes hebt die Angabe wieder auf.'));
  },
  table(item, A, ctx, body, wrap) {
    const fixed = !!item.rows;
    const v = A[item.id] ||= (fixed ? {} : []);
    const tbl = h('table.tbl.cards', groupLabel(wrap, item));
    tbl.append(h('thead', {}, h('tr', {}, fixed ? h('th', { scope: 'col' }, item.rowHeader || '') : h('th', { scope: 'col', class: 'sr-col' }, '#'), item.columns.map(c => h('th', { scope: 'col' }, c.label)))));
    const tb = h('tbody'); tbl.append(tb);
    const cell = (rowObj, c, rowLabel) => {
      let inp; const al = `${rowLabel}: ${c.label}`;
      if (c.select) { inp = h('select', { 'aria-label': al }, h('option', { value: '' }, '–'), c.select.map(([val, l]) => h('option', { value: val }, l))); inp.value = rowObj[c.id] || ''; inp.addEventListener('change', () => { rowObj[c.id] = inp.value; ctx.changed(); }); }
      else { inp = c.multiline ? h('textarea', { rows: 2, 'aria-label': al }) : h('input', { type: 'text', 'aria-label': al }); inp.value = rowObj[c.id] || ''; inp.addEventListener('input', () => { rowObj[c.id] = inp.value; ctx.changed(); }); }
      return h('td', { 'data-label': c.label }, inp);
    };
    if (fixed && item.layout === 'radios') {
      const list = h('div.radio-rows', groupLabel(wrap, item));
      for (const r of item.rows) {
        const ro = v[r.id] ||= {};
        const block = h('div.radio-row', {}, h('p.radio-row-label', {}, r.label));
        for (const c of item.columns) {
          if (!c.select) { block.append(h('div.field', {}, h('label', {}, c.label), cell(ro, c, r.label).firstChild)); continue; }
          const name = nid('rr'); const boxes = [];
          const grid = h('div.opts.radio-line', { role: 'radiogroup', 'aria-label': `${r.label}: ${c.label}`, style: { '--cols': c.select.length } });
          for (const [val, l] of c.select) {
            const inp = h('input', { type: 'radio', name, value: val }); inp.checked = ro[c.id] === val; boxes.push(inp);
            inp.addEventListener('click', () => { if (ro[c.id] === val && inp.dataset.was === '1') { delete ro[c.id]; inp.checked = false; } else ro[c.id] = val; boxes.forEach(b => b.dataset.was = b.checked ? '1' : ''); ctx.changed(); });
            inp.dataset.was = inp.checked ? '1' : '';
            grid.append(h('label.opt', {}, inp, h('span.ol', {}, l)));
          }
          block.append(h('p.radio-col-label', {}, c.label), grid);
        }
        list.append(block);
      }
      body.append(list, h('p.small.muted.no-print', {}, 'Ein zweites Antippen derselben Antwort hebt sie wieder auf.'));
      return;
    }
    if (fixed) {
      for (const r of item.rows) {
        const ro = v[r.id] ||= {};
        const th = h('th.rowlabel', { scope: 'row' }, r.label);
        if (r.other) { const li = h('input', { type: 'text', 'aria-label': 'Sonstiges – Bezeichnung' }); li.value = ro._label || ''; li.addEventListener('input', () => { ro._label = li.value; ctx.changed(); }); th.append(li); }
        tb.append(h('tr', {}, th, item.columns.map(c => cell(ro, c, r.label))));
      }
    } else {
      const filled = v.filter(r => r && Object.values(r).some(x => String(x || '').trim())).length;
      let shown = Math.min(item.rowCount, Math.max(filled + 1, 2, v.length));
      while (v.length < shown) v.push({});
      const draw = () => {
        while (tb.firstChild) tb.firstChild.remove();
        for (let i = 0; i < shown; i++) tb.append(h('tr', {}, h('th', { scope: 'row' }, `${i + 1}`), item.columns.map(c => cell(v[i], c, `${item.rowLabel || 'Zeile'} ${i + 1}`))));
        add.hidden = shown >= item.rowCount;
      };
      const add = h('button.btn.secondary.small.add-row.no-print', { type: 'button', onclick: () => { if (shown < item.rowCount) { shown++; while (v.length < shown) v.push({}); draw(); tb.lastChild.querySelector('input,select,textarea')?.focus(); } } }, `Weitere ${item.rowLabel || 'Zeile'} hinzufügen (max. ${item.rowCount})`);
      draw();
      body.append(tbl, add); return;
    }
    body.append(tbl);
  },
  group(item, A, ctx, body) {
    const v = A[item.id] ||= {};
    let target = body;
    if (item.collapsed) {
      const filled = JSON.stringify(v).replace(/[{}\[\]":,]|false|true/g, '').trim().length > 0;
      const det = h('details.group-more', { open: filled }, h('summary', {}, 'Ausfüllen (freiwillig)'));
      body.append(det); target = det;
    }
    for (const sub of item.items) target.append(renderItem(sub, v, { ...ctx, child: true, prefix: item.id + '-', errors: null }));
  },
  photo(item, A, ctx, body, wrap) { ctx.photo(item, body, wrap); widgets.text({ ...item, inline: false, lines: item.lines || 3, label: '' }, A, ctx, body, wrap); body.lastChild.setAttribute('aria-label', 'Beschreibung zu ' + item.label); body.lastChild.setAttribute('placeholder', 'Beschreibung (optional)'); },
  sketch(item, A, ctx, body, wrap) { ctx.photo(item, body, wrap); },
};

function choiceLike(item, A, ctx, body, wrap, multi) {
  const name = nid('c');
  const grid = h('div.opts', { role: multi ? 'group' : 'radiogroup', style: { '--cols': item.cols || 3 }, ...groupLabel(wrap, item) });
  const get = () => multi ? (A[item.id] ||= []) : A[item.id];
  const boxes = [];
  for (const o of item.options) {
    const inp = h('input', { type: multi ? 'checkbox' : 'radio', name, value: o.v });
    inp.checked = multi ? get().includes(o.v) : get() === o.v;
    boxes.push(inp);
    const lab = h('label.opt', { class: o.other ? 'other' : '' }, inp, h('span.ol', {}, o.label));
    if (o.other) {
      const t = h('input', { type: 'text', 'aria-label': `${item.label || item.aria} – ${o.label} (Text)` }); t.value = A[item.id + ':other'] || '';
      t.addEventListener('input', () => { A[item.id + ':other'] = t.value; if (t.value && !inp.checked) { inp.checked = true; inp.dispatchEvent(new Event('change')); } ctx.changed(); });
      lab.append(t);
    }
    inp.addEventListener('change', () => {
      if (multi) { const arr = get(); const i = arr.indexOf(o.v); if (inp.checked && i < 0) arr.push(o.v); if (!inp.checked && i >= 0) arr.splice(i, 1); limit(); }
      else { A[item.id] = o.v; clr.hidden = false; }
      ctx.changed();
    });
    grid.append(lab);
  }
  const limit = () => { if (!item.max) return; const full = get().length >= item.max; for (const b of boxes) b.disabled = full && !b.checked; maxNote.textContent = `${get().length} von höchstens ${item.max} ausgewählt`; };
  const maxNote = h('p.small.muted', { 'aria-live': 'polite' });
  const clr = h('button.clear.no-print', { type: 'button', hidden: multi || !get(), onclick: () => { delete A[item.id]; for (const b of boxes) b.checked = false; clr.hidden = true; ctx.changed(); } }, 'Auswahl aufheben');
  body.classList.toggle('scale', !!item.scale);
  body.append(grid);
  if (item.max) { body.append(maxNote); limit(); }
  if (!multi) body.append(clr);
}
