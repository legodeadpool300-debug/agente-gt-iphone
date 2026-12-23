'use strict';
/* Orden y filtros de la lista de temas */
const ORD = { nuevo: ['Más recientes', 'Más antiguos'], nombre: ['Nombre A a Z', 'Nombre Z a A'], bpm: ['BPM menor a mayor', 'BPM mayor a menor'], tono: ['Tonalidad 1A a 12B', 'Tonalidad 12B a 1A'], dura: ['Más cortos', 'Más largos'] };
const orden = (() => { const o = leeLS('gt-orden2', null); return o && ORD[o.k] ? { k: o.k, r: !!o.r } : { k: 'nuevo', r: false }; })();
const VACIO = () => ({ min: 0, max: 0, k: [], dias: 0, fav: false, tipo: '', sinSet: false, sinBpm: false });
let FI = VACIO();
const DIA = 864e5, hoy0 = () => new Date().setHours(0, 0, 0, 0);
const rueda = (k) => { const m = /^(\d{1,2})([AB])$/.exec(k || ''); return m ? +m[1] * 2 + (m[2] === 'B' ? 1 : 0) : 0; };
/* las tonalidades que mezclan con una: la misma, las vecinas y su pareja */
const mezclan = (k) => { const m = /^(\d{1,2})([AB])$/.exec(k); if (!m) return []; const n = +m[1], v = (x) => (x + 11) % 12 + 1; return [k, v(n - 1) + m[2], v(n + 1) + m[2], n + (m[2] === 'A' ? 'B' : 'A')]; };
const activos = () => [(FI.min || FI.max) && 1, FI.k.length && 1, FI.dias && 1, FI.fav && 1, FI.tipo && 1, FI.sinSet && 1, FI.sinBpm && 1].filter(Boolean).length;

function pasaFiltros() {
  const usados = FI.sinSet && new Set(Object.values(Sets.d).flatMap((s) => s.t.map((x) => x.c))), desde = FI.dias && hoy0() - (FI.dias - 1) * DIA;
  return (t) => { const d = dato(t), b = Math.round(d.b); return (!FI.min || b >= FI.min) && (!FI.max || (b && b <= FI.max)) && (!FI.k.length || FI.k.includes(d.k)) && (!FI.dias || t.en >= desde) && (!FI.fav || fav(t)) && (!FI.tipo || (FI.tipo === 'm') === !!t.master) && (!usados || !usados.has(claveDe(t))) && (!FI.sinBpm || !d.b); }; }

/* lo que no tiene el dato va siempre al final */
function compara() {
  const az = (a, b) => nombre(a).localeCompare(nombre(b), 'es', { numeric: true }), s = orden.r ? -1 : 1, por = (f) => (a, b) => { const x = f(a), y = f(b); return x && y ? (x - y) * s || az(a, b) : !x - !y || az(a, b); };
  return { nuevo: (a, b) => ((b.en || 0) - (a.en || 0)) * s || ((b.mod || 0) - (a.mod || 0)) * s || az(a, b), nombre: (a, b) => az(a, b) * s, bpm: por((t) => dato(t).b), tono: por((t) => rueda(dato(t).k)), dura: por((t) => dato(t).s) }[orden.k]; }

/* títulos por día cuando la lista va por fecha */
function titulo(t) {
  if (orden.k !== 'nuevo') return ''; if (!t.en) return 'Agregados antes'; const n = Math.round((hoy0() - new Date(t.en).setHours(0, 0, 0, 0)) / DIA); if (n <= 0) return 'Agregados hoy'; if (n === 1) return 'Agregados ayer';
  const f = new Date(t.en); return 'Agregados el ' + f.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', ...(f.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); }

function barraOrden() {
  const n = activos(); $('#orden').replaceChildren(el('button', { class: 'op', id: 'bOrden', onclick: hojaOrden }, 'Orden: ' + ORD[orden.k][+orden.r]), el('button', { class: 'op', id: 'bFiltros', 'aria-pressed': n > 0, onclick: hojaFiltros }, n ? `Filtros: ${n}` : 'Filtros'), ...(n ? [el('button', { class: 'op quitaF', onclick: () => { FI = VACIO(); pinta(); } }, 'Quitar')] : [])); }
function hojaOrden() { hoja(el('h2', {}, 'Ordenar por'), el('div', { class: 'dos' }, ...Object.entries(ORD).flatMap(([k, v]) => v.map((x, r) => el('button', { 'aria-pressed': orden.k === k && +orden.r === r, onclick: () => { orden.k = k; orden.r = !!r; ponLS('gt-orden2', orden); $('#hoja').close(); pinta(); scrollTo(0, 0); } }, x))))); }

function hojaFiltros() {
  const cambia = (f) => { const y = $('#hoja').scrollTop; f(); pinta(); hojaFiltros(); $('#hoja').scrollTop = y; }, op = (txt, si, f) => el('button', { 'aria-pressed': !!si, onclick: () => cambia(f) }, txt), A = S.actual && dato(S.actual);
  const lim = (k, txt) => { const i = el('input', { id: 'f' + k, type: 'number', inputmode: 'numeric', min: 60, max: 200, placeholder: txt, 'aria-label': 'BPM ' + txt.toLowerCase() }); i.value = FI[k] || ''; i.onchange = () => { FI[k] = Math.max(0, Math.round(+i.value) || 0); pinta(); cuenta(); }; return i; };
  const cuenta = () => { $('#nF').textContent = `Ver ${plural(S.ver.length)}`; };
  hoja(el('h2', {}, 'Filtros'),
    A?.b && A.k ? el('button', { onclick: () => cambia(() => { FI = { ...VACIO(), min: Math.round(A.b) - 2, max: Math.round(A.b) + 2, k: mezclan(A.k) }; }) }, 'Los que mezclan con el que suena') : null,
    el('h3', {}, 'Agregados'), el('div', { class: 'ops' }, ...[[0, 'Siempre'], [1, 'Hoy'], [7, 'Últimos 7 días'], [30, 'Últimos 30 días']].map(([n, x]) => op(x, FI.dias === n, () => { FI.dias = n; }))),
    el('h3', {}, 'BPM'), el('div', { class: 'dos' }, lim('min', 'Desde'), lim('max', 'Hasta')),
    el('h3', {}, 'Tonalidad'), ...['A', 'B'].map((l) => el('div', { class: 'tonos' }, ...Array.from({ length: 12 }, (_, i) => i + 1 + l).map((k) => op(k, FI.k.includes(k), () => { FI.k = FI.k.includes(k) ? FI.k.filter((x) => x !== k) : [...FI.k, k]; })))),
    el('h3', {}, 'Otros'), el('div', { class: 'ops' }, op('Favoritos', FI.fav, () => { FI.fav = !FI.fav; }), op('Master', FI.tipo === 'm', () => { FI.tipo = FI.tipo === 'm' ? '' : 'm'; }), op('No master', FI.tipo === 'n', () => { FI.tipo = FI.tipo === 'n' ? '' : 'n'; }), op('Sin usar en sets', FI.sinSet, () => { FI.sinSet = !FI.sinSet; }), op('Sin BPM', FI.sinBpm, () => { FI.sinBpm = !FI.sinBpm; })),
    activos() ? el('button', { onclick: () => cambia(() => { FI = VACIO(); }) }, 'Quitar filtros') : null,
    el('button', { class: 'pri', id: 'nF', onclick: () => { $('#hoja').close(); scrollTo(0, 0); } }, '')); cuenta(); }

/* al llegar música: en qué género quedó cada tema */
function resumen(L) {
  const m = new Map(); for (const t of L) m.set(genero(t), (m.get(genero(t)) || 0) + 1); const G = [...m].sort((a, b) => (a[0] === PC) - (b[0] === PC) || b[1] - a[1]);
  hoja(el('h2', {}, `${L.length === 1 ? 'Llegó' : 'Llegaron'} ${plural(L.length)}`), ...G.map(([g, n]) => el('button', { onclick: () => { orden.k = 'nuevo'; orden.r = false; ponLS('gt-orden2', orden); FI = VACIO(); $('#buscar').value = ''; S.g = g; $('#hoja').close(); irA('temas'); } }, el('i', { class: 'p', style: `--c:${color(g)}` }), el('span', { class: 'crece' }, g), String(n))),
    m.has(PC) ? el('p', {}, 'Los de "Por clasificar" no los reconocí por el nombre ni por la carpeta. Reprodúcelos y toca Género para ponerlos en su sitio.') : null); }
