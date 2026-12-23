/* Agente GT — motor de análisis de audio. Todo local, sin internet y sin dependencias.
   analizar(L, R) recibe estéreo a 44100 Hz y devuelve volumen, pico, BPM, tonalidad, drops y onda. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DSP = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SR = 44100, SR2 = 22050, N = 2048, HOP = 256;
  const db = (x) => 10 * Math.log10(x + 1e-12);

  function makeFFT(n) {
    const bits = Math.log2(n) | 0, rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    return function (re, im) {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= n; size <<= 1) {
        const h = size >> 1, st = n / size;
        for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < h; j++, k += st) {
          const a = i + j, b = a + h, c = cos[k], s = sin[k];
          const tr = re[b] * c + im[b] * s, ti = im[b] * c - re[b] * s;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    };
  }

  function biquad(x, b0, b1, b2, a1, a2, out) {
    let z1 = 0, z2 = 0; const n = x.length;
    for (let i = 0; i < n; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; out[i] = y; }
    return out;
  }
  function pasa(tipo, x, fc, sr, q) {
    const w = 2 * Math.PI * fc / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    const k = tipo === 'low' ? (1 - c) / 2 : (1 + c) / 2, s = tipo === 'low' ? 2 : -2;
    return biquad(x, k / a0, s * k / a0, k / a0, -2 * c / a0, (1 - al) / a0, new Float32Array(x.length));
  }

  /* Volumen integrado, ITU-R BS.1770 (coeficientes para 48 kHz recalculados a 44.1 kHz) */
  function lufs(L, R) {
    const step = Math.round(SR * 0.1), nb = Math.floor(L.length / step), e = new Float64Array(nb);
    for (const ch of [L, R]) {
      const a = biquad(ch, 1.5308412300503478, -2.6509799951547297, 1.1690790799215869, -1.6636551132560204, 0.7125954280732254, new Float32Array(ch.length));
      biquad(a, 1, -2, 1, -1.9891696736297957, 0.9891990357870394, a);
      for (let b = 0; b < nb; b++) { let s = 0; for (let i = b * step, f = i + step; i < f; i++) s += a[i] * a[i]; e[b] += s / step; }
    }
    const g = [];
    for (let b = 0; b + 4 <= nb; b++) g.push((e[b] + e[b + 1] + e[b + 2] + e[b + 3]) / 4);
    const L_ = (z) => -0.691 + 10 * Math.log10(z + 1e-15), mean = (v) => v.reduce((p, c) => p + c, 0) / v.length;
    let k = g.filter((z) => L_(z) > -70); if (!k.length) return -70;
    const th = L_(mean(k)) - 10; k = k.filter((z) => L_(z) > th);
    return L_(mean(k));
  }

  /* Pico real aproximado (sobremuestreo x4 solo cerca de los picos) y recortes */
  const TP = (() => {
    const T = 24, f = [];
    for (let p = 1; p < 4; p++) { const h = new Float64Array(T); let s = 0;
      for (let i = 0; i < T; i++) { const x = i - T / 2 + 1 - p / 4, w = 0.5 + 0.5 * Math.cos(Math.PI * x / (T / 2)); h[i] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; s += h[i]; }
      for (let i = 0; i < T; i++) h[i] /= s; f.push(h); }
    return { T, f };
  })();
  function picos(L, R) {
    let pk = 0, clips = 0;
    for (const ch of [L, R]) for (let i = 0; i < ch.length; i++) { const v = Math.abs(ch[i]); if (v > pk) pk = v; if (v >= 0.9999) clips++; }
    let tp = pk; const th = pk * 0.8, { T, f } = TP;
    for (const ch of [L, R]) for (let i = T / 2; i < ch.length - T / 2; i++) if (Math.abs(ch[i]) > th)
      for (const h of f) { let s = 0; for (let k = 0; k < T; k++) s += ch[i - T / 2 + 1 + k] * h[k]; s = Math.abs(s); if (s > tp) tp = s; }
    return { pico: 20 * Math.log10(tp + 1e-9), clips };
  }

  function mel40() {
    const m = (f) => 2595 * Math.log10(1 + f / 700), im = (v) => 700 * (Math.pow(10, v / 2595) - 1), B = 40, pts = [];
    for (let i = 0; i < B + 2; i++) pts.push(im(m(25) + (m(10500) - m(25)) * i / (B + 1)) * N / SR2);
    const f = [];
    for (let b = 0; b < B; b++) { const lo = pts[b], c = pts[b + 1], hi = pts[b + 2], w = [];
      for (let k = Math.max(1, Math.floor(lo)); k <= Math.min(N / 2 - 1, Math.ceil(hi)); k++) { const v = k <= c ? (k - lo) / (c - lo + 1e-9) : (hi - k) / (hi - c + 1e-9); if (v > 0) w.push([k, v]); }
      if (!w.length) w.push([Math.max(1, Math.round(c)), 1]); f.push(w); }
    return f;
  }
  const MEL = mel40(), FFT = makeFFT(N), HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const mean = (v) => { let s = 0; for (const x of v) s += x; return s / (v.length || 1); };
  const pct = (v, p) => { const s = Array.from(v).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

  /* Rueda Camelot */
  const CAM_MAY = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
  const CAM_MEN = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];
  function tonalidad(ch) {
    const PM = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], Pm = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const corr = (a, b) => { const ma = mean(a), mb = mean(b); let n = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; } return n / Math.sqrt(x * y + 1e-12); };
    let best = [-2, '']; for (let k = 0; k < 12; k++) { const r = ch.map((_, i) => ch[(i + k) % 12]);
      const a = corr(r, PM), b = corr(r, Pm); if (a > best[0]) best = [a, CAM_MAY[k]]; if (b > best[0]) best = [b, CAM_MEN[k]]; }
    return best[1];
  }

  function analizar(L, R, aviso) {
    const n = L.length, dur = n / SR, av = aviso || (() => {});
    const I = lufs(L, R), { pico, clips } = picos(L, R); av(0.2);
    /* sub en mono */
    const mono = new Float32Array(n), side = new Float32Array(n);
    for (let i = 0; i < n; i++) { mono[i] = (L[i] + R[i]) / 2; side[i] = (L[i] - R[i]) / 2; }
    const pw = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return s / x.length; };
    const subLado = db(pw(pasa('low', side, 100, SR, 0.707))) - db(pw(pasa('low', mono, 100, SR, 0.707)));
    /* a 22050 Hz */
    const f1 = pasa('low', pasa('low', mono, 9800, SR, 0.54), 9800, SR, 1.31), M = new Float32Array(n >> 1);
    for (let i = 0; i < M.length; i++) M[i] = f1[2 * i];
    const F = Math.max(1, Math.floor((M.length - N) / HOP)), B = MEL.length, mel = new Float32Array(F * B), chroma = new Float64Array(12);
    const re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2);
    /* dos ventanas reales por FFT */
    const bandas = (P, fr) => { for (let b = 0; b < B; b++) { let s = 0; for (const [k, w] of MEL[b]) s += P[k] * w; mel[fr * B + b] = Math.log10(s + 1e-7); } };
    for (let fr = 0; fr < F; fr += 2) {
      const o = fr * HOP, o2 = Math.min((fr + 1) * HOP, M.length - N);
      for (let i = 0; i < N; i++) { re[i] = M[o + i] * HANN[i]; im[i] = M[o2 + i] * HANN[i]; }
      FFT(re, im);
      for (let k = 1; k < N / 2; k++) { const a = (re[k] + re[N - k]) / 2, c = (im[k] - im[N - k]) / 2; P[k] = a * a + c * c; }
      bandas(P, fr);
      if (fr + 1 < F) { for (let k = 1; k < N / 2; k++) { const a = (im[k] + im[N - k]) / 2, c = (re[N - k] - re[k]) / 2; P[k] = a * a + c * c; } bandas(P, fr + 1); }
      if (!(fr & 4095)) av(0.2 + 0.4 * fr / F);
    }
    /* tonalidad con resolución fina */
    { const n2 = 8192, fft = makeFFT(n2), r = new Float64Array(n2), q = new Float64Array(n2);
      for (let o = 0; o + n2 < M.length; o += n2 * 1.5 | 0) {
        for (let i = 0; i < n2; i++) { r[i] = M[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n2)); q[i] = 0; } fft(r, q);
        const c = new Float64Array(12); let t = 0;
        for (let k = 2; k < n2 / 2; k++) { const f = k * SR2 / n2; if (f < 100) continue; if (f > 2000) break;
          const p = Math.sqrt(r[k] * r[k] + q[k] * q[k]), pa = r[k - 1] ** 2 + q[k - 1] ** 2, pb = r[k + 1] ** 2 + q[k + 1] ** 2; if (p * p < pa || p * p < pb) continue;
          const m = 12 * Math.log2(f / 261.6256), d = Math.abs(m - Math.round(m)); if (d > 0.35) continue; c[((Math.round(m) % 12) + 12) % 12] += p; t += p; }
        if (t > 0) for (let i = 0; i < 12; i++) chroma[i] += c[i] / t;
      } }
    av(0.7);
    /* golpes por grupo de bandas */
    const G = [[0, 3], [3, 9], [9, 18], [18, 28], [28, 40]], on = G.map(() => new Float32Array(F)), tot = new Float32Array(F);
    for (let t = 2; t < F; t++) G.forEach(([a, b], g) => { let s = 0; for (let k = a; k < b; k++) { const d = mel[t * B + k] - mel[(t - 2) * B + k]; if (d > 0) s += d; } s /= b - a; on[g][t] = s; tot[t] += s; });
    const env = new Float32Array(F) ; for (let i = 0; i < F; i++) env[i] = tot[i] + on[0][i] ;
    const me = mean(env); for (let i = 0; i < F; i++) env[i] -= me;
    /* BPM: autocorrelación y después periodograma fino */
    const fps = SR2 / HOP, maxLag = Math.min(F - 1, Math.ceil(fps * 60 / 80 * 4) + 2), ac = new Float64Array(maxLag + 1);
    for (let l = 0; l <= maxLag; l++) { let s = 0; for (let i = l; i < F; i++) s += env[i] * env[i - l]; ac[l] = s; }
    const it = (l) => { const i = Math.floor(l); return i + 1 > maxLag ? 0 : ac[i] + (l - i) * (ac[i + 1] - ac[i]); };
    let bB = [-1e18, 128]; for (let b = 85; b < 175; b += 0.1) { const l = fps * 60 / b, pr = Math.exp(-0.5 * (Math.log2(b / 127) / 0.22) ** 2), v = (it(l) + it(2 * l) + it(4 * l)) * pr; if (v > bB[0]) bB = [v, b]; }
    const per = (b) => { let r = 0, c = 0; const w = 2 * Math.PI * b / 60 / fps; const cs = Math.cos(w), sn = Math.sin(w); let x = 1, y = 0; for (let i = 0; i < F; i++) { r += env[i] * x; c += env[i] * y; const nx = x * cs - y * sn; y = x * sn + y * cs; x = nx; } return [r * r + c * c, Math.atan2(c, r)]; };
    let bP = [-1, bB[1]]; for (let b = bB[1] - 1.2; b <= bB[1] + 1.2; b += 0.02) { const v = per(b)[0] + 0.5 * per(2 * b)[0]; if (v > bP[0]) bP = [v, b]; }
    let bpm = bP[1]; if (Math.abs(bpm - Math.round(bpm)) < 0.12) bpm = Math.round(bpm);
    const beat = 60 / bpm * fps, w0 = 2 * Math.PI / beat;
    { let r = 0, c = 0; for (let i = 0; i < F; i++) { const e = on[0][i]; r += e * Math.cos(w0 * i); c += e * Math.sin(w0 * i); } var fase = ((Math.atan2(c, r) / w0) % beat + beat) % beat; }
    av(0.8);
    /* energía por compás y drops */
    const lo = pasa('low', pasa('low', M, 150, SR2, 0.54), 150, SR2, 1.31), bar = 4 * beat, NB = Math.max(1, Math.floor((F - fase) / bar)), eL = [];
    for (let i = 0; i < NB; i++) { const a = Math.floor((fase + i * bar) * HOP), b = Math.min(M.length, Math.floor((fase + (i + 1) * bar) * HOP)); let s = 0; for (let k = a; k < b; k++) s += lo[k] * lo[k]; eL.push(db(s / (b - a))); }
    const top = pct(eL, 0.9), drops = [];
    for (let i = 4; i < NB - 4; i++) if (eL[i] >= top - 4 && Math.min(eL[i], eL[i + 1], eL[i + 2], eL[i + 3]) >= top - 5 && mean(eL.slice(i - 4, i)) <= eL[i] - 4.5 && (!drops.length || i - drops[drops.length - 1] >= 16)) drops.push(i);
    if (!drops.length) drops.push(Math.min(16, NB >> 2));
    if (drops.length < 2) drops.push(Math.max(drops[0], Math.min(drops[0] + 32, NB - 9)));
    const barSeg = (i) => (fase + i * bar) * HOP / SR2;
    const refina = (bi) => { const w = Math.round(0.05 * SR2); let best = [-1e9, barSeg(bi)];
      for (let t = Math.max(0.06, barSeg(bi - 1)); t < Math.min(dur - 0.1, barSeg(bi + 1)); t += 0.03) { const p = Math.round(t * SR2); let a = 1e-9, b = 1e-9; for (let k = 0; k < w; k++) { a += lo[p - k - 1] ** 2 || 0; b += lo[p + k] ** 2 || 0; } const j = db(b / w) - db(a / w); if (j > best[0]) best = [j, t]; } return Math.round(best[1] * 100) / 100; };
    /* onda para dibujar */
    const W = 400, onda = [], ob = M.length / W; let mx = 1e-9; for (let i = 0; i < W; i++) { let s = 0, a = Math.floor(i * ob), b = Math.floor((i + 1) * ob); for (let k = a; k < b; k++) s += M[k] * M[k]; const v = Math.sqrt(s / (b - a || 1)); onda.push(v); if (v > mx) mx = v; }
    av(1);
    return { dur: Math.round(dur * 10) / 10, lufs: Math.round(I * 10) / 10, pico: Math.round(pico * 10) / 10 || 0, clips, bpm: Math.round(bpm * 10) / 10, tono: tonalidad(Array.from(chroma)), drops: [refina(drops[0]), refina(drops[1])], subLado: Math.round(subLado * 10) / 10,
      onda: onda.map((v) => Math.round(Math.pow(v / mx, 0.9) * 99)) };
  }
  return { SR, analizar };
});
