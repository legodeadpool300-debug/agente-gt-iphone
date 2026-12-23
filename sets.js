'use strict';
/* Sets: crear, agregar temas, ordenarlos a mano y bajarlos en un zip. Usa lo que define app.js. */
const Sets = { d: leeLS('gt-sets', {}), pend: new Set(leeLS('gt-sets-pend', [])), abierto: null, agrega: null, deshacer: null, bajar: null };
const TOPE = 500e6;

/* ---------- guardar: en el teléfono y en la cuenta de Claude ---------- */
function guardaSet(id, igual) { if (Sets.d[id] && !igual) Sets.d[id].m = Date.now(); ponLS('gt-sets', Sets.d); Sets.pend.add(id); ponLS('gt-sets-pend', [...Sets.pend]); subeSets(); }
let subiendoS = false;
async function subeSets() {
  if (!nube || subiendoS) return; subiendoS = true;
  try { for (const id of [...Sets.pend]) { const s = Sets.d[id], antes = JSON.stringify(s), doc = nube.doc('sets/' + id); s ? await doc.set(JSON.parse(antes)) : await doc.delete(); if (JSON.stringify(Sets.d[id]) === antes) Sets.pend.delete(id); ponLS('gt-sets-pend', [...Sets.pend]); } } catch (e) { console.log('sets', e); }
  subiendoS = false; if (nube && Sets.pend.size && !Sets.reint) Sets.reint = setTimeout(() => { Sets.reint = 0; subeSets(); }, 5000); }
function conectaSets() {
  nube.collection('sets').onSnapshot((q) => { const vivos = new Set(); let hay = false;
    for (const x of q.docs) { const v = x.data(); vivos.add(x.id); if (!v || !Array.isArray(v.t) || Sets.pend.has(x.id)) continue; const n = JSON.stringify(v); if (n !== JSON.stringify(Sets.d[x.id])) { Sets.d[x.id] = JSON.parse(n); hay = true; } }
    if (!q.metadata?.fromCache) for (const id of Object.keys(Sets.d)) if (!vivos.has(id) && !Sets.pend.has(id)) { delete Sets.d[id]; hay = true; }
    if (hay) { ponLS('gt-sets', Sets.d); vista(); franja(); if (!arrastre) pintaSets(); } }, () => {});
  subeSets(); }

/* ---------- temas de un set ---------- */
/* el mismo archivo, o el mismo tema en otro formato si aquel ya no está */
function buscaTema(x) { const t = S.temas.get(x.id); if (t?.audio) return t; if (!Sets.idx) { Sets.idx = new Map(); for (const y of S.temas.values()) { const c = claveDe(y), v = Sets.idx.get(c); if (!v || (y.audio && !v.audio)) Sets.idx.set(c, y); } } const o = Sets.idx.get(x.c); return o?.audio ? o : t || o || null; }
const info = (x) => { const t = buscaTema(x), d = t ? dato(t) : busca(x.c) || {}; return { t, n: t ? nombre(t) : x.n, b: d.b || x.b || 0, k: d.k || x.k || '', s: d.s || x.s || 0, g: t ? genero(t) : PC, o: d.o || [], d: d.d || [] }; };
const tam = (t) => t.inflar ? t.audio.size : t.size;
const largo = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : `${Math.round(s / 60)} min`;
const enSet = (s, t) => s.t.findIndex((x) => x.id === t.id || x.c === claveDe(t));
function alterna(t) { const s = Sets.d[Sets.agrega]; if (!s) return; const i = enSet(s, t); if (i >= 0) s.t.splice(i, 1); else { const d = dato(t); s.t.push({ id: t.id, c: claveDe(t), n: nombre(t), b: d.b, k: d.k, s: d.s }); } guardaSet(s.id); barraAgrega(); }

/* cómo pasa un tema al siguiente: salto de BPM y rueda Camelot */
function pase(a, b) {
  const p = [], K = (k) => { const m = /^(\d{1,2})([AB])$/.exec(k); return m && [+m[1], m[2]]; }, x = K(a.k), y = K(b.k); let mal = 0, sabe = false;
  if (a.b && b.b) { const j = Math.round((b.b - a.b) * 10) / 10, m = Math.abs(j); sabe = true; p.push(m < 0.1 ? 'mismo BPM' : `${j > 0 ? 'sube' : 'baja'} ${String(m).replace('.', ',')} BPM`); mal = m <= 1 ? 0 : m <= 2 ? 1 : 2; }
  if (x && y) { const q = Math.min((x[0] - y[0] + 12) % 12, (y[0] - x[0] + 12) % 12), ok = x[1] === y[1] ? q <= 1 : q === 0; sabe = true; p.push(ok ? 'tonalidad compatible' : 'tonalidad distinta'); if (!ok) mal = Math.max(mal, 1); }
  return sabe ? { txt: p.join(', '), c: ['#46d88a', '#ffc53d', '#ff6b6b'][mal] } : null; }

/* ---------- pantallas ---------- */
function irA(p) { S.pest = p; document.body.dataset.pest = p; for (const b of $('#pest').children) b.setAttribute('aria-pressed', b.dataset.p === p); if (p === 'sets') pintaSets(); else pinta(); franja(); deck(); alto(); scrollTo(0, 0); }
function barraAgrega() { const s = Sets.d[Sets.agrega], b = $('#agrega'); b.hidden = !s; if (s) b.replaceChildren(el('span', {}, el('b', {}, s.n), el('small', {}, `${plural(s.t.length)}. Toca + para agregar`)), el('button', { onclick: () => { Sets.abierto = Sets.agrega; Sets.agrega = null; barraAgrega(); irA('sets'); } }, 'Listo')); alto(); }
function pintaSets() {
  if (S.pest !== 'sets') return; Sets.idx = null; const P = $('#sets'), s = Sets.d[Sets.abierto];
  if (!s) { Sets.abierto = null; const L = Object.values(Sets.d).sort((a, b) => b.en - a.en);
    return P.replaceChildren(el('button', { class: 'nuevo', onclick: () => hojaNombre() }, 'Crear un nuevo set'), ...L.map((x) => { const I_ = x.t.map(info), B = I_.map((i) => i.b).filter(Boolean).map(Math.round), a = Math.min(...B), z = Math.max(...B);
      return el('button', { class: 'uset', onclick: () => { Sets.abierto = x.id; Sets.deshacer = null; pintaSets(); scrollTo(0, 0); } }, el('b', {}, x.n), el('small', {}, x.t.length ? [plural(x.t.length), largo(I_.reduce((q, i) => q + i.s, 0)), B.length && (a === z ? a : `${a} a ${z}`) + ' BPM'].filter(Boolean).join(' · ') : 'Sin temas todavía')); }), ...(L.length ? [] : [el('p', { class: 'nada' }, 'Crea un set, agrégale temas y ordénalos como los vas a tocar.')])); }
  const L = s.t.map(info), sin = L.filter((i) => i.t?.audio && !i.b), falta = L.filter((i) => !i.t?.audio).length;
  P.replaceChildren(...[el('div', { class: 'cabset' }, el('button', { class: 'volver', onclick: () => { Sets.abierto = null; pintaSets(); } }, 'Todos los sets'), el('button', { class: 'mini', onclick: () => hojaSet(s) }, 'Opciones')),
    el('h2', {}, s.n), el('p', { class: 'sub' }, L.length ? `${plural(L.length)} · ${largo(L.reduce((q, i) => q + i.s, 0))}` : 'Agrega los temas y después ordénalos.'),
    el('div', { class: 'accset' }, el('button', { class: L.length ? '' : 'pri', onclick: () => { Sets.agrega = s.id; barraAgrega(); irA('temas'); } }, 'Agregar temas'), L.length ? el('button', { class: 'pri', onclick: () => prepara(s) }, 'Descargar zip') : null),
    falta ? el('p', { class: 'ojo' }, `${plural(falta)} de este set sin sonido en la app. Vuelve a elegir la carpeta o el zip donde están.`) : null,
    sin.length ? el('button', { class: 'calc', onclick: () => analizar(sin.map((i) => i.t)) }, `Calcular BPM y tonalidad de ${plural(sin.length)}`) : null,
    Sets.deshacer?.id === s.id ? el('button', { class: 'calc', onclick: () => { s.t = Sets.deshacer.t; Sets.deshacer = null; guardaSet(s.id); pintaSets(); } }, 'Deshacer quitar') : null,
    el('div', { id: 'orden-set' }, ...L.map((i, n) => filaSet(s, i, n, L)))].filter(Boolean)); avanzaSet(); }
/* onda de un tema: un solo dibujo vectorial por fila, liviano aunque el set sea largo. Tocarla suena desde ese punto. */
const SVGNS = 'http://www.w3.org/2000/svg';
function dibujo(o, d, D, clase) {
  const s = document.createElementNS(SVGNS, 'svg'), p = document.createElementNS(SVGNS, 'path'), n = o.length || 1; s.setAttribute('viewBox', '0 0 1000 100'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', clase); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', o.length ? o.map((v, i) => { const h = Math.max(3, v * .9).toFixed(0), x = (i * 1000 / n).toFixed(1), w = (650 / n).toFixed(1); return `M${x} 100v-${h}h${w}v${h}z`; }).join('') : 'M0 97h1000v3H0z'); s.append(p);
  if (D) for (const x of d) { const m = document.createElementNS(SVGNS, 'rect'); m.setAttribute('x', x / D * 1000 - 2); m.setAttribute('y', 0); m.setAttribute('width', 5); m.setAttribute('height', 100); m.setAttribute('class', 'dropm'); s.append(m); } return s; }
function ondaFila(i, L) {
  const toca = (e) => { if (!i.t?.audio) return avisa('Vuelve a elegir la carpeta o el zip para oír este tema.'); const r = b.getBoundingClientRect(), f = e.detail ? Math.min(.99, Math.max(0, (e.clientX - r.left) / r.width)) : 0;
    if (S.actual === i.t && au.src === url && isFinite(au.duration)) { au.currentTime = f * au.duration; if (au.paused) pp(); } else { S.desde = { t: i.t, f }; tocar(i.t, L.map((x) => x.t).filter((x) => x?.audio)); } };
  const b = el('button', { class: 'ondaset', style: `--c:${color(i.g)}`, 'aria-label': 'Onda de ' + i.n + '. Toca para oír desde ese punto', onclick: toca }, dibujo(i.o, i.d, i.s, 'gris')); if (S.actual && S.actual === i.t) b.append(dibujo(i.o, [], 0, 'va')); return b; }
function avanzaSet() { const v = document.querySelector('#sets .va'); if (!v) return; const D = durar(), f = D && au.src === url ? au.currentTime / D : 0; v.style.clipPath = `inset(0 ${(100 - Math.min(1, f) * 100).toFixed(2)}% 0 0)`; }
au.addEventListener('loadedmetadata', () => { const x = S.desde; if (!x || au.src !== url) return; S.desde = null; if (x.t === S.actual && isFinite(au.duration)) au.currentTime = x.f * au.duration; });
function filaSet(s, i, n, L) {
  const p = L[n + 1] && pase(i, L[n + 1]), asa = el('button', { class: 'asa', 'aria-label': `Puesto ${n + 1}. Arrastra para mover, o usa las flechas` }, svg('M4 8h16v2H4zM4 14h16v2H4z'));
  const f = el('div', { class: 'ts' + (S.actual && S.actual === i.t ? ' suena' : '') + (i.t?.audio ? '' : ' falta') },
    el('button', { class: 't', onclick: () => i.t?.audio ? (S.actual === i.t ? pp() : tocar(i.t, L.map((x) => x.t).filter((x) => x?.audio))) : avisa('Vuelve a elegir la carpeta o el zip para oír este tema.') },
      el('span', { class: 'num' }, String(n + 1)), el('span', { class: 'bpm' }, i.b ? String(Math.round(i.b)) : '–', el('small', {}, i.k || '–')), el('span', {}, el('b', {}, i.n), el('span', { class: 'd' }, el('i', { class: 'p', style: `--c:${color(i.g)}` }), i.g + (i.s ? ' · ' + mmss(i.s) : '')))),
    el('button', { class: 'quita', 'aria-label': 'Quitar del set', onclick: () => { Sets.deshacer = { id: s.id, t: s.t.slice() }; s.t.splice(n, 1); guardaSet(s.id); pintaSets(); } }, svg('M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.400z')), asa,
    ondaFila(i, L),
    p && el('p', { class: 'pase' }, el('i', { class: 'p', style: `--c:${p.c}` }), p.txt));
  f.x = s.t[n]; asa.onpointerdown = (e) => empieza(e, f, s); asa.onkeydown = (e) => { const j = n + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0); if (j === n || j < 0 || j >= s.t.length) return; e.preventDefault(); s.t.splice(j, 0, s.t.splice(n, 1)[0]); Sets.deshacer = null; guardaSet(s.id); pintaSets(); document.querySelectorAll('.asa')[j]?.focus(); };
  return f; }

/* ---------- ordenar arrastrando: se mueven los vecinos, nunca la fila tomada (iOS suelta el toque si se mueve) ---------- */
let arrastre = null;
function empieza(e, f, s) { if (arrastre || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); arrastre = { f, s, id: e.pointerId, y: e.clientY }; const y0 = f.getBoundingClientRect().top; f.classList.add('toma'); $('#orden-set').classList.add('moviendo');
  /* las ondas se esconden al arrastrar para que haya que mover poco el dedo; la fila se queda bajo el dedo */
  scrollBy(0, f.getBoundingClientRect().top - y0); arrastre.off = f.getBoundingClientRect().top - y0; requestAnimationFrame(paso); }
function acomoda() { const { f } = arrastre, y = arrastre.y + arrastre.off; for (let k = 0; k < 200; k++) { const a = f.previousElementSibling, b = f.nextElementSibling, ra = a?.getBoundingClientRect(), rb = b?.getBoundingClientRect(); if (ra && y < ra.top + ra.height / 2) f.after(a); else if (rb && y > rb.top + rb.height / 2) f.before(b); else break; } [...f.parentNode.children].forEach((x, i) => { x.querySelector('.num').textContent = i + 1; }); }
function paso() { if (!arrastre) return; const y = arrastre.y, arriba = 90, abajo = innerHeight - alto() - 70; if (y < arriba) scrollBy(0, -Math.min(14, (arriba - y) / 5)); else if (y > abajo) scrollBy(0, Math.min(14, (y - abajo) / 5)); acomoda(); requestAnimationFrame(paso); }
document.addEventListener('pointermove', (e) => { if (arrastre && e.pointerId === arrastre.id) arrastre.y = e.clientY; });
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, (e) => { if (!arrastre || e.pointerId !== arrastre.id) return; const { s, f } = arrastre; if (k === 'pointerup') { arrastre.y = e.clientY; acomoda(); s.t = [...f.parentNode.children].map((x) => x.x); Sets.deshacer = null; guardaSet(s.id); } const n = [...f.parentNode.children].indexOf(f), y0 = f.getBoundingClientRect().top; arrastre = null; pintaSets(); const g = $('#orden-set')?.children[n]; if (g && k === 'pointerup') scrollBy(0, g.getBoundingClientRect().top - y0); });

/* ---------- hojas ---------- */
function hojaNombre(s) {
  const f = new Date(), inp = el('input', { id: 'nSet', type: 'text', maxlength: 60, 'aria-label': 'Nombre del set', placeholder: 'Nombre del set' }); inp.value = s ? s.n : `Set ${f.getDate()}-${f.getMonth() + 1}`;
  const ok = () => { const n = inp.value.trim(); if (!n) return inp.focus(); if (s) { s.n = n; guardaSet(s.id); } else { const id = 's' + Date.now().toString(36); Sets.d[id] = { id, n, en: Date.now(), t: [] }; Sets.abierto = id; guardaSet(id); } $('#hoja').close(); vista(); pintaSets(); scrollTo(0, 0); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); }; hoja(el('h2', {}, s ? 'Cambiar nombre' : 'Nuevo set'), inp, el('button', { class: 'pri', onclick: ok }, s ? 'Guardar' : 'Crear set')); inp.select(); }
function hojaSet(s) { hoja(el('h2', {}, s.n), el('button', { onclick: () => hojaNombre(s) }, 'Cambiar nombre'), el('button', { onclick: () => { const id = 's' + Date.now().toString(36); Sets.d[id] = { id, n: s.n.slice(0, 54) + ' copia', en: Date.now(), t: s.t.map((x) => ({ ...x })) }; Sets.abierto = id; guardaSet(id); $('#hoja').close(); pintaSets(); } }, 'Duplicar set'),
  el('button', { class: 'mal', onclick: () => hoja(el('h2', {}, '¿Borrar este set?'), el('p', {}, `Se borra "${s.n}". Los temas siguen en la app.`), el('button', { class: 'pri', onclick: () => { delete Sets.d[s.id]; if (Sets.agrega === s.id) { Sets.agrega = null; barraAgrega(); } Sets.abierto = null; guardaSet(s.id); $('#hoja').close(); pintaSets(); } }, 'Sí, borrar')) }, 'Borrar set')); }

/* ---------- zip ---------- */
/* en la página propia baja directo; en Claude, con su permiso */
const directa = { async save({ filename, data }) { const u = URL.createObjectURL(data), a = el('a', { href: u, download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e5); } };
const comparte = (z) => { try { const f = new File([z.blob], z.nombre, { type: 'application/zip' }); return PROPIA && navigator.canShare?.({ files: [f] }) ? f : null; } catch { return null; } };
const bajas = PROPIA ? Promise.resolve(directa) : (async () => { try { return await window.claude?.use?.('downloads') || null; } catch { return null; } })();
const limpio = (n) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[. ]+|[. ]+$/g, '').trim() || 'Set';
function prepara(s) {
  const L = s.t.map((x) => ({ x, t: buscaTema(x) })), hay = L.filter((i) => i.t?.audio), total = hay.reduce((q, i) => q + tam(i.t), 0), falta = L.length - hay.length;
  if (!hay.length) return avisa('Vuelve a elegir la carpeta o el zip donde están estos temas.'); if (S.trabajo && !S.trabajo.auto) return avisa('Espera a que termine lo que está en curso.');
  hoja(el('h2', {}, 'Descargar el set'), el('p', {}, `${plural(hay.length)}, ${peso(total)}. Van numerados en tu orden, con una lista para Rekordbox. Necesitas ese espacio libre en el iPhone.`), falta ? el('p', { class: 'mal' }, `${plural(falta)} sin sonido en la app: no ${falta === 1 ? 'va' : 'van'} en el zip.`) : null,
    total < 3.9e9 ? el('button', { class: 'pri', onclick: () => arma(s, L, Infinity) }, 'Un solo zip') : null, total > TOPE ? el('button', { class: total < 3.9e9 ? '' : 'pri', onclick: () => arma(s, L, TOPE) }, 'En partes de 500 MB') : null, total > TOPE ? el('p', {}, 'Si el zip completo falla, usa las partes.') : null); }
/* lo automático espera mientras se arma el zip y sigue después, salga como salga */
async function arma(s, L, tope) { await cede(); if (S.trabajo) return avisa('Espera a que termine lo que está en curso.'); try { await armaZip(s, L, tope); } finally { if (!S.trabajo) autoGuarda(); } }
async function armaZip(s, L, tope) {
  const T = S.trabajo = { txt: 'Preparando el zip', i: 0, n: L.filter((i) => i.t?.audio).length, para: false }, dir = `Set - ${limpio(s.n)}/`, cif = Math.max(2, String(L.length).length), lista = ['#EXTM3U'], partes = [[]]; let q = 0, malos = [];
  const pinta_ = () => { hoja(el('h2', {}, 'Preparando el zip'), el('p', { id: 'zTxt' }, `Tema ${Math.min(T.i + 1, T.n)} de ${T.n}. Deja la app abierta.`), el('progress', { max: T.n, value: T.i }), el('button', { onclick: () => { T.para = true; $('#hoja').close(); } }, 'Cancelar')); }; pinta_(); franja();
  for (let n = 0; n < L.length && !T.para; n++) { const { x, t } = L[n]; if (!t?.audio) continue;
    try { t.crc ??= await Zip.crc(t.audio); const nom = `${String(n + 1).padStart(cif, '0')} - ${limpio(sinNum(t))}`, z = t.audio.size;
      if (partes.at(-1).length && q + z > tope) { partes.push([]); q = 0; } q += z; partes.at(-1).push({ nombre: dir + nom, blob: t.audio, crc: t.crc, met: t.inflar ? 8 : 0, uz: t.inflar ? t.size : z });
      const d = info(x); lista.push(`#EXTINF:${Math.round(d.s || 0)},${d.n}`, nom); } catch (e) { console.log('zip', e); malos.push(info(x).n); }
    T.i++; if ($('#hoja').open && !T.para) pinta_(); franja(); }
  S.trabajo = null; franja(); if (T.para) return avisa('Descarga cancelada.');
  if (malos.length) return hoja(el('h2', {}, 'No pude armar el zip'), el('p', {}, `No pude leer: ${malos.slice(0, 5).join(', ')}. Vuelve a elegir la carpeta y prueba otra vez.`));
  const m = new Blob([lista.join('\r\n') + '\r\n'], { type: 'audio/x-mpegurl' }); partes[0].push({ nombre: `${dir}${limpio(s.n)}.m3u8`, blob: m, crc: await Zip.crc(m) });
  try { entrega(s, partes.map((p, i) => ({ blob: Zip.crear(p), nombre: `Set - ${limpio(s.n)}${partes.length > 1 ? ` (${i + 1} de ${partes.length})` : ''}.zip`, listo: false }))); } catch (e) { hoja(el('h2', {}, 'No pude armar el zip'), el('p', {}, 'El set pasa de 4 GB. Descárgalo en partes.')); } }
function entrega(s, Z, error) {
  hoja(el('h2', {}, Z.length > 1 ? `Listo, en ${Z.length} partes` : 'El zip está listo'), error ? el('p', { class: 'mal' }, error) : el('p', {}, Z.length > 1 ? 'Descárgalas una por una y espera a que cada una termine.' : 'Queda en Descargas, en la app Archivos.'),
    ...Z.map((z) => el('button', { class: z.listo ? '' : 'pri', onclick: (e) => baja(s, Z, z, e.currentTarget) }, `${z.listo ? 'Descargar otra vez' : 'Descargar'}${Z.length > 1 ? ' parte ' + (Z.indexOf(z) + 1) : ''} (${peso(z.blob.size)})`)), ...Z.map((z) => { const f = comparte(z); return f && el('button', { onclick: () => navigator.share({ files: [f] }).catch((e) => { if (e.name !== 'AbortError') entrega(s, Z, 'El iPhone no pudo compartirlo. Usa Descargar o las partes.'); }) }, `Compartir o guardar en Archivos${Z.length > 1 ? ', parte ' + (Z.indexOf(z) + 1) : ''}`); })); }
async function baja(s, Z, z, b) {
  b.disabled = true; const D = await bajas; if (!D) return entrega(s, Z, 'Aquí no se puede descargar. Abre la app en Safari, en claude.ai, con tu cuenta.');
  try { await D.save({ filename: z.nombre, data: z.blob }); z.listo = true; entrega(s, Z); }
  catch (e) { console.log('baja', e?.code, e?.message); entrega(s, Z, { declined: 'No se descargó. Toca Descargar y acepta el aviso.', rate_limited: 'Hay otra descarga pendiente. Espera un momento y vuelve a tocar.', too_large: 'Es muy pesado para esta app. Cierra y elige las partes de 500 MB.', host_unavailable: 'Esta app no puede guardar archivos. Ábrela en Safari.' }[e?.code] || 'No se pudo descargar. Prueba en Safari o en partes más pequeñas.'); } }

for (const b of $('#pest').children) b.onclick = () => irA(b.dataset.p);
irA('temas');
