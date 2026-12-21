// Bildverarbeitung und PDF-Ausgabe des Buchscanners. Keine Abhängigkeit von der Oberfläche.
const Core = (() => {
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];

  // Rahmen: p = 6 Punkte [oben links, oben Falz, oben rechts, unten rechts, unten Falz, unten links]
  //         b = 4 Wölbungen als Versatz der Kantenmitte [oben links, oben rechts, unten rechts, unten links]
  // Alle Koordinaten relativ zur Bildgröße (0..1).
  const defaultFrame = () => ({
    p: [[.08, .1], [.5, .1], [.92, .1], [.92, .9], [.5, .9], [.08, .9]],
    b: [[0, 0], [0, 0], [0, 0], [0, 0]]
  });
  const cloneFrame = f => JSON.parse(JSON.stringify(f));
  const mixFrame = (f, g, t) => ({ p: f.p.map((q, i) => mix(q, g.p[i], t)), b: f.b.map((q, i) => mix(q, g.b[i], t)) });

  // Gültiger Rahmen für Foto i: eigener Rahmen, sonst gleitend zwischen den gesetzten Rahmen davor und danach.
  function frameFor(photos, i) {
    if (photos[i].solo) return photos[i].solo;
    if (photos[i].key) return photos[i].key;
    let a = -1, z = -1;
    for (let k = i - 1; k >= 0; k--) if (photos[k].key) { a = k; break; }
    for (let k = i + 1; k < photos.length; k++) if (photos[k].key) { z = k; break; }
    if (a < 0 && z < 0) return defaultFrame();
    if (a < 0) return photos[z].key;
    if (z < 0) return photos[a].key;
    return mixFrame(photos[a].key, photos[z].key, (i - a) / (z - a));
  }

  // Projektive Abbildung Einheitsquadrat -> Viereck [ol, or, ur, ul]
  function homography([a, b, c, d]) {
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0];
    const dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h];
  }
  const apply = (m, u, v) => { const w = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w]; };

  const quad = (f, side) => side === 0
    ? { q: [f.p[0], f.p[1], f.p[4], f.p[5]], top: f.b[0], bot: f.b[3] }
    : { q: [f.p[1], f.p[2], f.p[3], f.p[4]], top: f.b[1], bot: f.b[2] };

  function pageSize(f, side, W, H, maxH) {
    const q = quad(f, side).q.map(p => [p[0] * W, p[1] * H]);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
    const s = Math.min(1.1, maxH / h);
    return [Math.max(16, Math.round(w * s)), Math.max(16, Math.round(h * s))];
  }

  // Entzerrt eine Buchseite. src = ImageData, Ergebnis = {data,w,h} RGBA
  function warp(src, f, side, maxH = 2400) {
    const W = src.width, H = src.height, S = src.data;
    const { q, top, bot } = quad(f, side);
    const m = homography(q.map(p => [p[0] * W, p[1] * H]));
    const [w, h] = pageSize(f, side, W, H, maxH);
    const out = new Uint8ClampedArray(w * h * 4);
    const tx = top[0] * W * 4, ty = top[1] * H * 4, bx = bot[0] * W * 4, by = bot[1] * H * 4;
    let o = 0;
    for (let y = 0; y < h; y++) {
      const v = (y + .5) / h;
      for (let x = 0; x < w; x++, o += 4) {
        const u = (x + .5) / w, k = m[6] * u + m[7] * v + 1, c = u * (1 - u);
        let X = (m[0] * u + m[1] * v + m[2]) / k + c * ((1 - v) * tx + v * bx) - .5;
        let Y = (m[3] * u + m[4] * v + m[5]) / k + c * ((1 - v) * ty + v * by) - .5;
        X = X < 0 ? 0 : X > W - 1.001 ? W - 1.001 : X; Y = Y < 0 ? 0 : Y > H - 1.001 ? H - 1.001 : Y;
        const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, i = (y0 * W + x0) * 4, j = i + W * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), e = (1 - fx) * fy, g = fx * fy;
        out[o] = S[i] * a + S[i + 4] * b + S[j] * e + S[j + 4] * g;
        out[o + 1] = S[i + 1] * a + S[i + 5] * b + S[j + 1] * e + S[j + 5] * g;
        out[o + 2] = S[i + 2] * a + S[i + 6] * b + S[j + 2] * e + S[j + 6] * g;
        out[o + 3] = 255;
      }
    }
    return { data: out, w, h };
  }

  // Gleicht Schatten (vor allem am Falz) aus: Papierhelligkeit je Rasterfeld schätzen, Bildflächen überbrücken.
  function clean(img, mode) {
    if (mode === 'raw') return img;
    const { data: D, w, h } = img, gx = 20, gy = 28, n = gx * gy, bg = [0, 1, 2].map(() => new Float32Array(n)), lum = new Float32Array(n);
    for (let cy = 0; cy < gy; cy++) for (let cx = 0; cx < gx; cx++) {
      const x0 = cx * w / gx | 0, x1 = (cx + 1) * w / gx | 0, y0 = cy * h / gy | 0, y1 = (cy + 1) * h / gy | 0, hist = new Uint32Array(256), st = Math.max(1, (x1 - x0) / 24 | 0);
      let cnt = 0;
      for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const i = (y * w + x) * 4; hist[(D[i] * 77 + D[i + 1] * 151 + D[i + 2] * 28) >> 8]++; cnt++; }
      let t = 255, acc = 0; while (t > 0 && (acc += hist[t]) < cnt * .2) t--;
      let r = 0, g = 0, b = 0, c = 0;
      for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const i = (y * w + x) * 4; if (((D[i] * 77 + D[i + 1] * 151 + D[i + 2] * 28) >> 8) >= t) { r += D[i]; g += D[i + 1]; b += D[i + 2]; c++; } }
      const k = cy * gx + cx; bg[0][k] = r / c; bg[1][k] = g / c; bg[2][k] = b / c; lum[k] = t;
    }
    const white = [...lum].sort((a, b) => a - b)[n * .85 | 0];
    // Papier = hell genug und nahezu farblos; am Falz darf es dunkler sein
    const paper = lum.map((l, k) => { const c = Math.max(bg[0][k], bg[1][k], bg[2][k]) - Math.min(bg[0][k], bg[1][k], bg[2][k]), col = k % gx, edge = col < 2 || col > gx - 3; return l > white * (edge ? .5 : .74) && c < 60 ? 1 : 0; });
    const share = paper.reduce((a, b) => a + b, 0) / n;
    if (white < 90 || share < .12) return img; // ganzseitiges Foto: unverändert lassen
    for (const ch of bg) {
      let mean = 0, c = 0; for (let k = 0; k < n; k++) if (paper[k]) { mean += ch[k]; c++; } mean /= c;
      for (let k = 0; k < n; k++) if (!paper[k]) ch[k] = mean;
      for (let it = 0; it < 60; it++) for (let k = 0; k < n; k++) if (!paper[k]) {
        const x = k % gx, y = k / gx | 0; let s = 0, z = 0;
        if (x) { s += ch[k - 1]; z++; } if (x < gx - 1) { s += ch[k + 1]; z++; } if (y) { s += ch[k - gx]; z++; } if (y < gy - 1) { s += ch[k + gx]; z++; }
        ch[k] = s / z;
      }
    }
    const lut = new Uint8ClampedArray(1024); // Tonwerte: Papier auf Weiß, Schrift kräftiger
    for (let i = 0; i < 1024; i++) { const v = i / 1000; lut[i] = mode === 'bw' ? 255 * Math.min(1, Math.max(0, (v - .3) / .58)) : 255 * Math.min(1, Math.max(0, (v - .05) / .9)); }
    for (let y = 0; y < h; y++) {
      const gyf = Math.min(gy - 1.001, Math.max(0, (y + .5) / h * gy - .5)), r0 = gyf | 0, fy = gyf - r0;
      for (let x = 0; x < w; x++) {
        const gxf = Math.min(gx - 1.001, Math.max(0, (x + .5) / w * gx - .5)), c0 = gxf | 0, fx = gxf - c0, k = r0 * gx + c0, i = (y * w + x) * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), e = (1 - fx) * fy, g = fx * fy;
        const R = lut[Math.min(1023, D[i] * 1000 / (bg[0][k] * a + bg[0][k + 1] * b + bg[0][k + gx] * e + bg[0][k + gx + 1] * g)) | 0];
        const G = lut[Math.min(1023, D[i + 1] * 1000 / (bg[1][k] * a + bg[1][k + 1] * b + bg[1][k + gx] * e + bg[1][k + gx + 1] * g)) | 0];
        const B = lut[Math.min(1023, D[i + 2] * 1000 / (bg[2][k] * a + bg[2][k + 1] * b + bg[2][k + gx] * e + bg[2][k + gx + 1] * g)) | 0];
        if (mode === 'bw') { const l = (R * 77 + G * 151 + B * 28) >> 8; D[i] = D[i + 1] = D[i + 2] = l; } else { D[i] = R; D[i + 1] = G; D[i + 2] = B; }
      }
    }
    return img;
  }

  // Anteil dunkler Bildpunkte; dient zum Erkennen leerer Seiten
  function ink(img) {
    const { data: D, w, h } = img, hist = new Uint32Array(766); let c = 0, n = 0;
    for (let y = h * .04 | 0; y < h * .96; y += 2) for (let x = w * .06 | 0; x < w * .94; x += 2) { const i = (y * w + x) * 4; n++; hist[D[i] + D[i + 1] + D[i + 2]]++; }
    let m = 0, k = 0; while ((k += hist[m]) < n / 2) m++; // dunkler als das Papier, auch bei blassem Druck
    for (let i = 0; i < m - 110; i++) c += hist[i];
    return c / n;
  }

  // Vorschlag für den Rahmen: äußerste durchgehende Kanten auf hellem Grund, Falz = dunkelste Spalte der Mitte.
  function suggest(src) {
    const W = src.width, H = src.height, D = src.data, g = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = (D[i * 4] * 77 + D[i * 4 + 1] * 151 + D[i * 4 + 2] * 28) / 256;
    const s = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let a = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) a += g[(y + j) * W + x + i]; s[y * W + x] = a / 9; }
    const grad = (x, y, dx, dy) => Math.abs(s[(y + dy) * W + x + dx] - s[(y - dy) * W + x - dx]);
    const sample = []; for (let y = 6; y < H - 6; y += 5) for (let x = 6; x < W - 6; x += 5) sample.push(grad(x, y, 2, 0));
    sample.sort((a, b) => a - b); const t = Math.max(3.5, sample[sample.length * .4 | 0] * 3.5);
    // sucht vom Rand nach innen; vert = senkrechte Kante, [a,b] = Abschnitt entlang der Kante
    const scan = (vert, rev, a, b, lim) => {
      const L = vert ? W : H, M = vert ? H : W, a0 = a * M | 0, b0 = b * M | 0;
      for (let k = 5; k < L * lim; k++) {
        const c = rev ? L - 1 - k : k; let hit = 0, n = 0;
        for (let j = Math.max(4, a0); j < Math.min(M - 4, b0); j += 2) { n++; for (let e = -1; e < 2; e++) { const cc = c + e; if (cc < 4 || cc > L - 5) continue; if ((vert ? grad(cc, j, 2, 0) : grad(j, cc, 0, 2)) > t) { hit++; break; } } }
        if (hit > n * .55) { // auf die stärkste Stelle der gefundenen Kante einrasten
          let best = -1, at = c;
          for (let e = 0; e < 11; e++) { const cc = rev ? c - e : c + e; if (cc < 4 || cc > L - 5) break; let m = 0; for (let j = Math.max(4, a0); j < Math.min(M - 4, b0); j += 2) m += Math.min(40, vert ? grad(cc, j, 1, 0) : grad(j, cc, 0, 1)); if (m > best) { best = m; at = cc; } }
          return (at + .5) / L;
        }
      }
      return null;
    };
    const line = (vert, rev, [a, b], [c, d], lim) => { const p = scan(vert, rev, a, b, lim), q = scan(vert, rev, c, d, lim); if (p == null || q == null || Math.abs(p - q) > .07) return null; const m1 = (a + b) / 2, m2 = (c + d) / 2; return { k: (q - p) / (m2 - m1), c: p - (q - p) / (m2 - m1) * m1 }; };
    const L = line(true, false, [.25, .45], [.55, .75], .42), R = line(true, true, [.25, .45], [.55, .75], .42);
    const fold = (a, b) => { let best = 1e9, bx = .5; for (let x = W * .4 | 0; x < W * .6; x++) { let m = 0, n = 0; for (let y = a * H | 0; y < b * H; y += 2) for (let e = -1; e < 2; e++) { m += s[y * W + x + e]; n++; } if (m / n < best) { best = m / n; bx = x / W; } } return bx; };
    const f1 = fold(.25, .45), f2 = fold(.55, .75), okF = Math.abs(f1 - f2) < .02;
    const F = okF ? { k: (f2 - f1) / .3, c: f1 - (f2 - f1) / .3 * .35 } : { k: 0, c: .5 };
    const l0 = L ? L.c + L.k * .5 : .1, r0 = R ? R.c + R.k * .5 : .9, f0 = F.c + F.k * .5, seg = (a, b, u, v) => [lerp(a, b, u), lerp(a, b, v)];
    const T1 = line(false, false, seg(l0, f0, .1, .4), seg(l0, f0, .55, .85), .45), T2 = line(false, false, seg(f0, r0, .15, .45), seg(f0, r0, .6, .9), .45);
    const B1 = line(false, true, seg(l0, f0, .1, .4), seg(l0, f0, .55, .85), .45), B2 = line(false, true, seg(f0, r0, .15, .45), seg(f0, r0, .6, .9), .45);
    const found = [L, R, T1, T2, B1, B2].filter(Boolean).length + (okF ? 1 : 0);
    const cross = (v, hz, dy, dx) => { v = v || { k: 0, c: dx }; hz = hz || { k: 0, c: dy }; const y = (hz.k * v.c + hz.c) / (1 - hz.k * v.k); return [v.k * y + v.c, y]; };
    const top1 = T1 || T2, top2 = T2 || T1, bot1 = B1 || B2, bot2 = B2 || B1;
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const p = [cross(L, top1, .1, .08), mid(cross(F, top1, .1, .5), cross(F, top2, .1, .5)), cross(R, top2, .1, .92), cross(R, bot2, .9, .92), mid(cross(F, bot1, .9, .5), cross(F, bot2, .9, .5)), cross(L, bot1, .9, .08)];
    const ok = p.every(q => q.every(v => isFinite(v) && v > -.02 && v < 1.02)) && p[1][0] - p[0][0] > .15 && p[2][0] - p[1][0] > .15 && p[5][1] - p[0][1] > .25;
    if (!ok) return { frame: defaultFrame(), found: 0 };
    return { frame: { p: p.map(q => q.map(v => Math.min(1, Math.max(0, v)))), b: defaultFrame().b }, found };
  }

  // Aufnahmezeit aus den EXIF-Daten (JPEG), sonst null
  async function shotTime(file) {
    try {
      const v = new DataView(await file.slice(0, 131072).arrayBuffer()); if (v.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o < v.byteLength - 10) {
        const mk = v.getUint16(o), len = v.getUint16(o + 2);
        if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const T = o + 10, le = v.getUint16(T) === 0x4949, u16 = p => v.getUint16(T + p, le), u32 = p => v.getUint32(T + p, le);
          const find = (ifd, tag) => { for (let i = 0, n = u16(ifd); i < n; i++) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12; };
          const str = (e) => { let s = ''; const n = u32(e + 4), p = n > 4 ? u32(e + 8) : e + 8; for (let i = 0; i < n - 1; i++) s += String.fromCharCode(v.getUint8(T + p + i)); return s; };
          const ex = find(u32(4), 0x8769); if (!ex) return null; const sub = u32(ex + 8), d = find(sub, 0x9003), ms = find(sub, 0x9291);
          return d ? str(d) + '.' + (ms ? str(ms) : '0') : null;
        }
        if ((mk & 0xFF00) !== 0xFF00) return null; o += 2 + len;
      }
    } catch { } return null;
  }

  const A4 = [841.89, 595.28];

  // Schreibt ein PDF nur aus JPEGs; die Bilder bleiben Blobs, damit auch dicke Bücher in den Speicher passen.
  // sheets = [{w,h,items:[{blob,w,h,x,y,dw,dh}]}] (Punkt, Ursprung oben links)
  function imagePdf(sheets, title) {
    const enc = new TextEncoder(), parts = [], off = []; let pos = 0;
    const put = x => { if (typeof x === 'string') x = enc.encode(x); parts.push(x); pos += x.size ?? x.length; };
    const obj = (n, fn) => { off[n] = pos; put(`${n} 0 obj\n`); fn(); put('\nendobj\n'); };
    const hex = 'FEFF' + [...title].flatMap(c => c.length > 1 ? [c.charCodeAt(0), c.charCodeAt(1)] : [c.charCodeAt(0)]).map(c => c.toString(16).padStart(4, '0')).join('');
    put('%PDF-1.4\n'); put(new Uint8Array([37, 200, 201, 202, 10]));
    let next = 4; const kids = [];
    for (const s of sheets) {
      const page = next++, cont = next++, ids = s.items.map(() => next++); kids.push(page);
      const c = s.items.map((it, i) => `q ${it.dw.toFixed(2)} 0 0 ${it.dh.toFixed(2)} ${it.x.toFixed(2)} ${(s.h - it.y - it.dh).toFixed(2)} cm /I${i} Do Q`).join('\n');
      obj(page, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${s.w} ${s.h}]/Contents ${cont} 0 R/Resources<</XObject<<${ids.map((d, i) => `/I${i} ${d} 0 R`).join('')}>>>>>>`));
      obj(cont, () => put(`<</Length ${c.length}>>stream\n${c}\nendstream`));
      s.items.forEach((it, i) => obj(ids[i], () => { put(`<</Type/XObject/Subtype/Image/Width ${it.w}/Height ${it.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${it.blob.size}>>stream\n`); put(it.blob); put('\nendstream'); }));
    }
    obj(1, () => put('<</Type/Catalog/Pages 2 0 R/PageLayout/SinglePage>>'));
    obj(2, () => put(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`));
    obj(3, () => put(`<</Title<${hex}>/Producer(Buchscanner)>>`));
    const x = pos; put(`xref\n0 ${next}\n0000000000 65535 f \n`); for (let i = 1; i < next; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
    put(`trailer<</Size ${next}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  // --- Satz der deutschen Fassung -------------------------------------------------
  // Eine Buchseite = eine Hälfte des A4-Querformats. Passt der Text nicht, folgt ein Fortsetzungsblatt statt Textverlust.
  const HALF = A4[0] / 2, PAD = { x: 34, top: 34, bot: 40 };
  const STYLE = { h1: { s: 1.7, l: 1.15, f: 'b', a: 1.1 }, h2: { s: 1.18, l: 1.25, f: 'b', a: .45, pre: .5 }, p: { s: 1, l: 1.38, f: 'r', a: .55 }, list: { s: 1, l: 1.35, f: 'r', a: .3, ind: 1.3 }, quote: { s: 1, l: 1.38, f: 'i', a: .7, ind: 1.6 }, caption: { s: .82, l: 1.3, f: 'r', a: .8, grey: 1 }, note: { s: .78, l: 1.3, f: 'r', a: .3, grey: 1 }, label: { s: .82, l: 1.3, f: 'r', a: .8, grey: 1 } };

  function runs(text, base) { // **fett** und *kursiv*
    const out = []; let bold = false, it = false;
    for (const tok of String(text).split(/(\*\*|\*)/)) { if (tok === '**') bold = !bold; else if (tok === '*') it = !it; else if (tok) out.push([tok, bold || base === 'b' ? 'b' : it !== (base === 'i') ? 'i' : 'r']); }
    return out;
  }
  // Wortbreiten merken: dasselbe Wort kommt im Buch tausendfach vor und wird je Seite in mehreren Größen probiert
  const wide = (f, t, size) => { const m = f.seen ||= new Map(); let w = m.get(t); if (w === undefined) m.set(t, w = f.widthOfTextAtSize(t, 1000) / 1000); return w * size; };
  function wrap(text, st, size, width, fonts) {
    const lines = [];
    for (const para of String(text).split('\n')) {
      let line = [], w = 0; const words = [];
      for (const [t, f] of runs(para, st.f)) for (const part of t.split(/( +)/)) if (part) words.push([part, f]);
      const push = () => { while (line.length && /^ +$/.test(line.at(-1)[0])) line.pop(); lines.push(line); line = []; w = 0; };
      for (let [t, f] of words) {
        let tw = wide(fonts[f], t, size); const sp = /^ +$/.test(t);
        if (w + tw > width && !sp && line.length) push();
        while (tw > width) { let n = t.length - 1; while (n > 1 && wide(fonts[f], t.slice(0, n), size) > width) n--; line.push([t.slice(0, n), f, 0]); push(); t = t.slice(n); tw = wide(fonts[f], t, size); }
        if (sp && !line.length) continue;
        line.push([t, f, w]); w += tw;
      }
      if (line.length) push();
    }
    return lines;
  }
  function flow(blocks, size, figK, fonts) {
    const W = HALF - 2 * PAD.x, H = A4[1] - PAD.top - PAD.bot, pages = [[]]; let y = 0;
    const brk = () => { pages.push([]); y = 0; };
    blocks.forEach((b, i) => {
      if (b.t === 'fig') {
        const cap = blocks[i + 1]?.t === 'caption' ? size * 2.4 : 0, alone = blocks.length === 1;
        let h = alone ? H : Math.min(H - cap, b.fh * H * figK), w = h * b.ar; if (w > W) { w = W; h = w / b.ar; }
        if (y && y + h + cap > H + 1) brk();
        pages.at(-1).push({ fig: b, x: alone ? (W - w) / 2 : 0, y, w, h }); y += h + size * .8; return;
      }
      const st = STYLE[b.t] || STYLE.p, s = size * st.s, lh = s * st.l, ind = (st.ind || 0) * size;
      if (y && st.pre) y += size * st.pre;
      if ((b.t === 'h1' || b.t === 'h2') && y && y + lh + size * 3 > H) brk();
      wrap(b.de, st, s, W - ind, fonts).forEach((l, k) => { if (y + lh > H + 1) brk(); pages.at(-1).push({ line: l, x: ind, y, s, lh, grey: st.grey, dot: b.t === 'list' && !k && !/^\d+[.)]/.test(b.de) }); y += lh; });
      y += size * st.a;
    });
    return pages;
  }
  function fit(blocks, fonts) {
    for (const [s, k] of [[10, 1], [9.5, 1], [9, .95], [8.6, .85], [8.2, .75], [8, .65], [7.8, .55]]) { const p = flow(blocks, s, k, fonts); if (p.length === 1) return p; }
    return flow(blocks, 8.6, .85, fonts);
  }

  // spreads = [[seite, seite]]; seite = {no, blocks} | {empty:true} | {missing:true}; figure(si,side,box) liefert {blob,w,h}
  async function textPdf(spreads, { title, fontBytes, figure, progress }) {
    const { PDFDocument, rgb } = PDFLib, doc = await PDFDocument.create(); doc.registerFontkit(fontkit); doc.setTitle(title); doc.setLanguage?.('de-DE');
    const fonts = {}; for (const k of ['r', 'b', 'i']) fonts[k] = await doc.embedFont(fontBytes[k], { subset: false });
    const sets = Object.fromEntries(Object.entries(fonts).map(([k, f]) => [k, new Set(f.getCharacterSet())]));
    const safe = t => [...String(t).normalize('NFC').replace(/[\u00a0\u2009\u202f\t]/g, ' ').replace(/[\u00ad\u200b]/g, '').replace(/\u2011/g, '-')].map(c => c === '\n' || sets.r.has(c.codePointAt(0)) ? c : c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split('').map(d => sets.r.has(d.codePointAt(0)) ? d : '?').join('')).join('');
    const ink = rgb(.09, .08, .08), grey = rgb(.36, .34, .34), rule = rgb(.8, .78, .78);
    for (let i = 0; i < spreads.length; i++) {
      const cols = [];
      for (let side = 0; side < 2; side++) {
        const pg = spreads[i][side]; if (!pg || !pg.blocks) { cols.push([[]]); continue; }
        const bl = [];
        for (const b of pg.blocks) {
          if (b.t !== 'fig') { if (String(b.de || '').trim()) bl.push({ ...b, de: safe(b.de) }); continue; }
          const im = await figure(i, side, b.box); if (!im) continue;
          bl.push({ t: 'fig', ar: im.w / im.h, fh: (b.box[3] - b.box[1]) / 1000, img: await doc.embedJpg(await im.blob.arrayBuffer()) });
        }
        cols.push(fit(bl, fonts));
      }
      for (let k = 0; k < Math.max(cols[0].length, cols[1].length); k++) {
        const P = doc.addPage(A4); P.drawLine({ start: { x: HALF, y: 26 }, end: { x: HALF, y: A4[1] - 26 }, thickness: .4, color: rule });
        for (let side = 0; side < 2; side++) {
          const X = side * HALF + PAD.x, pg = spreads[i][side];
          for (const it of cols[side][k] || []) {
            if (it.fig) { P.drawImage(it.fig.img, { x: X + it.x, y: A4[1] - PAD.top - it.y - it.h, width: it.w, height: it.h }); continue; }
            const by = A4[1] - PAD.top - it.y - it.lh / 2 - it.s * .32; if (it.dot) P.drawText('•', { x: X, y: by, size: it.s, font: fonts.r, color: ink });
            const run = []; for (const [t, f, x] of it.line) { const l = run.at(-1); if (l && l[1] === f) l[0] += t; else run.push([t, f, x]); }
            for (const [t, f, x] of run) if (t.trim()) P.drawText(t, { x: X + it.x + x, y: by, size: it.s, font: fonts[f], color: it.grey ? grey : ink });
          }
          const foot = k && !cols[side][k] ? '' : pg?.missing ? 'Noch nicht übersetzt' : [pg?.no ? 'Buchseite ' + safe(pg.no) : '', k ? 'Fortsetzung' : ''].filter(Boolean).join(' – ');
          if (foot) { const fw = fonts.r.widthOfTextAtSize(foot, 7.5); P.drawText(foot, { x: side ? A4[0] - PAD.x - fw : PAD.x, y: 20, size: 7.5, font: fonts.r, color: grey }); }
        }
      }
      progress?.(i + 1); await new Promise(r => setTimeout(r));
    }
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }

  return { defaultFrame, cloneFrame, frameFor, homography, apply, quad, warp, clean, ink, suggest, shotTime, imagePdf, textPdf, A4 };
})();
