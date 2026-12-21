// Entzerrt Doppelseiten im Hintergrund: UVDoc (MIT) sagt je Buchseite ein Gitter voraus, das die Wölbung beschreibt.
importScripts('core.js?v=8');
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/';
let ses = null, tried = false, dir = null;
const runtime = () => { if (typeof ort === 'undefined') importScripts(ORT + 'ort.wasm.min.js'); ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1; };
const turnQuad = (q, t) => q.map((_, i) => q[(i + t) % 4]);
// Leserichtung (RapidOrientation, Apache 2.0): beide Buchhälften in allen vier Lagen prüfen und die Punkte zusammenzählen
async function direction(S, W, H, quad) {
  try { runtime(); dir ||= await ort.InferenceSession.create(new URL('orient.onnx', self.location).href, { executionProviders: ['wasm'] }); } catch { return null; }
  const P = quad.map(p => [p[0] * W, p[1] * H]), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), w = (d(P[0], P[1]) + d(P[3], P[2])) / 2, h = (d(P[0], P[3]) + d(P[1], P[2])) / 2, wide = w >= h, pw = wide ? w / 2 : w, ph = wide ? h : h / 2, px = Math.min(pw, ph) / 256, m = Core.homography(quad), N = 224, ss = Math.max(2, Math.min(6, Math.round(px))), o = [0, 0, 0], votes = [0, 0, 0, 0], ME = [.485, .456, .406], SD = [.229, .224, .225];
  for (const half of [0, 1]) {
    const cx = wide ? (half ? .75 : .25) : .5, cy = wide ? .5 : (half ? .75 : .25), g = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 0, b = 0, c = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const [X, Y] = Core.apply(m, cx + (x + (i + .5) / ss - N / 2) * px / w, cy + (y + (j + .5) / ss - N / 2) * px / h); sample(S, W, H, X * W, Y * H, o); a += o[2]; b += o[1]; c += o[0]; } const k = (y * N + x) * 3, n = ss * ss * 255; g[k] = (a / n - ME[0]) / SD[0]; g[k + 1] = (b / n - ME[1]) / SD[1]; g[k + 2] = (c / n - ME[2]) / SD[2]; }
    for (let t = 0; t < 4; t++) {
      const T = new Float32Array(3 * N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [u, v] = t === 0 ? [x, y] : t === 1 ? [y, N - 1 - x] : t === 2 ? [N - 1 - x, N - 1 - y] : [N - 1 - y, x], k = (v * N + u) * 3, q = y * N + x; T[q] = g[k]; T[q + N * N] = g[k + 1]; T[q + 2 * N * N] = g[k + 2]; }
      const res = (await dir.run({ [dir.inputNames[0]]: new ort.Tensor('float32', T, [1, 3, N, N]) }))[dir.outputNames[0]].data; for (let l = 0; l < 4; l++) votes[(l - t + 4) % 4] += res[l] / 8;
    }
  }
  // Hochformatiges Viereck = Buch liegt quer im Bild, sonst nur aufrecht oder kopfüber
  for (let l = 0; l < 4; l++) if ((l % 2 === 1) === wide) votes[l] *= .3;
  return votes;
}
async function model() {
  if (tried) return ses; tried = true;
  try { runtime(); ses = await ort.InferenceSession.create(new URL('uvdoc.onnx', self.location).href, { executionProviders: ['wasm'] }); } catch (e) { postMessage({ warn: String(e.message || e) }); tried = false; ses = null; }
  return ses;
}
const f16 = new Uint16Array(256); // k/255 als Gleitkommazahl mit halber Genauigkeit
{ const f = new Float32Array(1), u = new Uint32Array(f.buffer); for (let i = 1; i < 256; i++) { f[0] = i / 255; const x = u[0], e = (x >> 23 & 255) - 112; f16[i] = (e << 10 | x >> 13 & 1023) + (x >> 12 & 1); } }
const from16 = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024; };
const sample = (S, W, H, X, Y, o) => { X = X < 0 ? 0 : X > W - 1.001 ? W - 1.001 : X; Y = Y < 0 ? 0 : Y > H - 1.001 ? H - 1.001 : Y; const x = X | 0, y = Y | 0, fx = X - x, fy = Y - y, i = (y * W + x) * 4, j = i + W * 4, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy; o[0] = S[i] * a + S[i + 4] * b + S[j] * c + S[j + 4] * d; o[1] = S[i + 1] * a + S[i + 5] * b + S[j + 1] * c + S[j + 5] * d; o[2] = S[i + 2] * a + S[i + 6] * b + S[j + 2] * c + S[j + 6] * d; };

// Falz im entzerrten Buch: Spalte, an der sich die Helligkeit über die ganze Höhe hinweg ändert
function fold(S, W, H, m) {
  const n = 400, r = 90, g = new Float32Array(n * r), o = [0, 0, 0];
  for (let y = 0; y < r; y++) for (let x = 0; x < n; x++) { const [X, Y] = Core.apply(m, (x + .5) / n, .06 + .88 * y / r); sample(S, W, H, X * W, Y * H, o); g[y * n + x] = (o[0] + o[1] + o[2]) / 3; }
  let best = 0, at = .5;
  for (let x = n * .44 | 0; x < n * .56; x++) { const step = [], dip = []; for (let y = 0; y < r; y++) { const k = y * n + x, l = (g[k - 5] + g[k - 6] + g[k - 7]) / 3, q = (g[k + 5] + g[k + 6] + g[k + 7]) / 3, c = (g[k - 1] + g[k] + g[k + 1]) / 3; step.push(q - l); dip.push((l + q) / 2 - c); } const med = a => a.sort((p, q) => p - q)[a.length >> 1]; const s = Math.max(Math.abs(med(step)), med(dip) * 1.5) * (1 - Math.abs(x / n - .5) * 3); if (s > best) { best = s; at = (x + .5) / n; } }
  return best > 2 ? at : .5;
}
const N1 = 45 * 31, off = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
async function small(blob) { const b = await createImageBitmap(blob), k = 240 / b.width, c = new OffscreenCanvas(240, Math.round(b.height * k)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.convertToBlob({ type: 'image/jpeg', quality: .75 }); }
async function job({ id, blob, quad: base, mode, turn, prior, probe, hint, thumb }) {
  if (thumb) return { id, thumb: true, th: await small(thumb) };
  const bm = probe || await createImageBitmap(blob), W = bm.width, H = bm.height, c = new OffscreenCanvas(W, H), cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(bm, 0, 0); bm.close(); const S = cx.getImageData(0, 0, W, H).data; c.width = 1;
  const votes = await direction(S, W, H, base); if (probe) return { id: 0, votes };
  if (turn == null) { const v = (votes || [0, 0, 0, 0]).map((x, i) => x + (prior?.[i] || 0)); turn = v.indexOf(Math.max(...v)); if (!votes && !prior) turn = 0; }
  const quad = turnQuad(base, turn);
  const m = Core.homography(quad), f0 = fold(S, W, H, m), f = hint && Math.abs(f0 - hint.f) > .012 ? hint.f : f0, Gs = [null, null], hinted = [false, false], sane = [false, false], P = quad.map(p => [p[0] * W, p[1] * H]), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const bw = (d(P[0], P[1]) + d(P[3], P[2])) / 2, bh = (d(P[0], P[3]) + d(P[1], P[2])) / 2, k = Math.min(1.25, 2400 / bh), h = Math.round(bh * k), w = Math.round(bw * k / 2), net = await model(), out = new OffscreenCanvas(w * 2, h), ox = out.getContext('2d'), o = [0, 0, 0];
  for (const side of [0, 1]) {
    const M = net ? .06 : 0, u0 = side ? f - (net ? .004 : 0) : -M * .6, u1 = side ? 1 + M * .6 : f + (net ? .004 : 0), v0 = -M, v1 = 1 + M; let G = null;
    if (net) {
      const T = new Uint16Array(3 * 712 * 488), ss = 2;
      for (let y = 0; y < 712; y++) for (let x = 0; x < 488; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const [X, Y] = Core.apply(m, u0 + (u1 - u0) * (x + (i + .5) / ss) / 488, v0 + (v1 - v0) * (y + (j + .5) / ss) / 712); sample(S, W, H, X * W, Y * H, o); r += o[0]; g += o[1]; b += o[2]; } const q = y * 488 + x; T[q] = f16[r / 4 + .5 | 0]; T[q + 347456] = f16[g / 4 + .5 | 0]; T[q + 694912] = f16[b / 4 + .5 | 0]; }
      const res = await net.run({ input: new ort.Tensor('float16', typeof Float16Array === 'undefined' ? T : new Float16Array(T.buffer), [1, 3, 712, 488]) }), t = res[net.outputNames[0]].data;
      G = t instanceof Uint16Array ? Float32Array.from(t, from16) : Float32Array.from(t);
      Gs[side] = G;
      // Plausibel: Ecken nahe an den Seitenecken, Spalten in richtiger Reihenfolge
      const U = i => u0 + (u1 - u0) * (G[i] + 1) / 2, V = i => v0 + (v1 - v0) * (G[i + N1] + 1) / 2, L = side ? f : 0, R = side ? 1 : f; let good = true, err = 0;
      for (const [i, a, b] of [[0, L, 0], [30, R, 0], [44 * 31, L, 1], [N1 - 1, R, 1]]) { err = Math.max(err, Math.abs(U(i) - a) / .035, Math.abs(V(i) - b) / .055); } good = err < 1;
      for (let r = 0; r < 45 && good; r += 4) for (let c = 0; c < 30; c++) if (G[r * 31 + c + 1] < G[r * 31 + c]) { good = false; break; }
      sane[side] = good;
      // Das Buch ist immer gleich gewölbt: Weicht das Gitter von den Nachbarseiten ab (Bilder täuschen das Modell), gilt deren Form
      const hg = hint?.G[side]; if (hg) { if (off(G, hg) > (good ? .04 : .02)) { G = hg; hinted[side] = true; } } else if (!good) { G = null; hinted[side] = true; }
    }
    const img = new Uint8ClampedArray(w * h * 4); let q = 0;
    for (let y = 0; y < h; y++) {
      const gy = y / (h - 1) * 44, r = Math.min(43, gy | 0), fy = gy - r;
      for (let x = 0; x < w; x++, q += 4) {
        let u, v;
        if (G) { const gx = x / (w - 1) * 30, cc = Math.min(29, gx | 0), fx = gx - cc, i = r * 31 + cc, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), e = (1 - fx) * fy, g = fx * fy; u = u0 + (u1 - u0) * ((G[i] * a + G[i + 1] * b + G[i + 31] * e + G[i + 32] * g) + 1) / 2; const j = i + 1395; v = v0 + (v1 - v0) * ((G[j] * a + G[j + 1] * b + G[j + 31] * e + G[j + 32] * g) + 1) / 2; }
        else { const lo = side ? f : 0, hi = side ? 1 : f; u = lo + (hi - lo) * x / w; v = y / h; }
        const z = m[6] * u + m[7] * v + 1; sample(S, W, H, (m[0] * u + m[1] * v + m[2]) / z * W, (m[3] * u + m[4] * v + m[5]) / z * H, o); img[q] = o[0]; img[q + 1] = o[1]; img[q + 2] = o[2]; img[q + 3] = 255;
      }
    }
    const e = Core.clean({ data: img, w, h }, mode || 'clean'); ox.putImageData(new ImageData(e.data, w, h), side * w, 0);
  }
  const flat = await out.convertToBlob({ type: 'image/jpeg', quality: .85 });
  return { id, flat, th: await small(flat), w: w * 2, h, ml: !!net, bh, votes, turn, G: Gs, f: f0, hinted, sane };
}
let chain = Promise.resolve(); onmessage = e => { chain = chain.then(async () => { const t = performance.now(); try { const r = await job(e.data); postMessage({ ...r, probe: !!e.data.probe, ms: performance.now() - t }); } catch (x) { postMessage({ id: e.data.id, error: String(x.message || x) }); } }); };
