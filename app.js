'use strict';
/* Agente GT para iPhone. Todo ocurre en el teléfono: nunca cambia, mueve ni borra los archivos originales. */
const $ = (s) => document.querySelector(s), PC = 'Por clasificar';
const COLOR = { 'Freseo': '#ff4f8b', 'Freseo movidito': '#ff7a5c', 'Guaracha Roxane': '#d65cff', 'Guaracha perreo': '#ffb02e', 'Chatarra Fina': '#5cc8ff', 'Chakaleo': '#8f8bff', 'Chancleteo': '#3fd6a4', 'Chatarra': '#9fb4c7', 'Afroso': '#7fd650', 'Clasico - Fresa': '#ffd35c', [PC]: '#b79cb0' };
const BASE = Object.keys(COLOR).filter((g) => g !== PC);
const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', wave: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', aif: 'audio/aiff', aiff: 'audio/aiff', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg' };
/* carpetas de otros programas: tienen sonidos sueltos, no temas */
const FUERA = /(^|\/)(rekordbox|pioneerdj|pioneer|pioneer rec|serato|_serato_|ableton|native instruments|previos|__macosx)(\/|$)/i;
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const peso = (b) => b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
const plural = (n, a = 'tema', b = 'temas') => `${n} ${n === 1 ? a : b}`;
const color = (g) => COLOR[g] || `hsl(${[...g].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 75% 68%)`;
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v); }
  e.append(...hijos.filter((h) => h != null && h !== false)); return e;
}
const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d); s.append(p); return s; };
const I = { play: 'M7 4.500v15L20 12z', pausa: 'M6 5h4.200v14H6zM13.8 5H18v14h-4.200z', fav: 'M12 3.500l2.7 5.5 6 .9-4.350 4.2 1 6L12 17.3 6.650 20.100l1-6L3.3 9.900l6-.9z' };
let tAviso; function avisa(t, ms = 4000) { const a = $('#aviso'); ($('#hoja').open ? $('#hoja') : document.body).append(a); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), ms); }

/* PROPIA: página instalada en el iPhone. Dentro de Claude, Safari puede borrar lo guardado al cerrarse. */
const PROPIA = self === top && !window.claude?.use;
/* temas: Map id -> {id, nombre, ruta, size, master, gCarpeta, audio?, inflar?, guardado?} */
const S = { temas: new Map(), cat: [], catM: new Map(), catP: new Map(), marcas: {}, an: {}, g: '', ver: [], n: 0, actual: null, trabajo: null };

/* ---------- lo que se guarda en el teléfono ---------- */
const BD = {
  db: null,
  abrir() { return new Promise((ok) => { try { const r = indexedDB.open('agente-gt', 1); r.onupgradeneeded = () => { for (const s of ['lista', 'audio', 'an']) r.result.createObjectStore(s); }; r.onsuccess = () => { BD.db = r.result; ok(true); }; r.onerror = () => ok(false); r.onblocked = () => ok(false); } catch { ok(false); } }); },
  tx(store, modo, f) { return new Promise((ok, mal) => { if (!BD.db) return mal(new Error('sin espacio propio')); const t = BD.db.transaction(store, modo), r = f(t.objectStore(store)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => mal(t.error || new Error('no se pudo guardar')); }); },
  poner: (s, k, v) => BD.tx(s, 'readwrite', (o) => o.put(v, k)),
  vaciar: (s) => BD.tx(s, 'readwrite', (o) => o.clear()),
  quitar: (s, k) => BD.tx(s, 'readwrite', (o) => o.delete(k)),
  todo(s) { const out = []; return BD.tx(s, 'readonly', (o) => { o.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out.push([c.key, c.value]); c.continue(); } }; }).then(() => out); },
};
const ficha = (t) => ({ nombre: t.nombre, ruta: t.ruta, size: t.size, master: t.master, gCarpeta: t.gCarpeta, en: t.en, mod: t.mod });
const guardaLista = async (L) => { try { await BD.tx('lista', 'readwrite', (o) => { for (const t of L) o.put(ficha(t), t.id); }); } catch { /* sigue sirviendo sin guardar */ } };

/* ---------- géneros y favoritos: en el teléfono y en la cuenta de Claude del dueño ---------- */
let nube = null; const pend = new Set();
const leeLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, ponLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* lleno o bloqueado */ } };
const idDe = (c) => { let h = 5381; for (const x of c) h = (h * 33 ^ x.charCodeAt(0)) >>> 0; return c.replace(/[^a-z0-9]/g, '').slice(0, 60) + '-' + h.toString(36); };
function marca(t, cambio) {
  const c = claveDe(t); S.marcas[c] = { ...S.marcas[c], ...cambio, m: Date.now() }; ponLS('gt-marcas', S.marcas); pend.add(c); ponLS('gt-pend', [...pend]); sube(); }
let subiendo = false;
async function sube() {
  if (!nube || subiendo) return; subiendo = true;
  try { for (const c of [...pend]) { const antes = JSON.stringify(S.marcas[c]); await nube.doc('marcas/' + idDe(c)).set({ c, g: S.marcas[c].g || '', f: !!S.marcas[c].f }); if (JSON.stringify(S.marcas[c]) === antes) pend.delete(c); ponLS('gt-pend', [...pend]); } } catch (e) { console.log('marcas', e); }
  subiendo = false; }
async function conectaNube() {
  try { nube = await window.claude?.use?.('db'); if (!nube) return;
    nube.collection('marcas').onSnapshot((s) => { let hay = false; for (const d of s.docs) { const v = d.data(); if (!v || typeof v.c !== 'string' || pend.has(v.c)) continue; const n = { g: String(v.g || ''), f: !!v.f }, a = S.marcas[v.c]; if (!a || (a.g || '') !== n.g || !!a.f !== n.f) { S.marcas[v.c] = n; hay = true; } } if (hay) { ponLS('gt-marcas', S.marcas); pinta(); } }, () => {});
    sube(); conectaSets(); const v = (await nube.doc('equipo/copia').get()).data(); await S.leido; if (v?.n > 0 && /iPhone/.test(v.ua) === /iPhone/.test(navigator.userAgent) && BD.db && ![...S.temas.values()].some((t) => t.guardado)) { S.perdio = true; vista(); franja(); } } catch (e) { console.log('nube', e); } }

/* ---------- datos de cada tema ---------- */
/* los zips de un set traen el puesto adelante: "01 - tema.wav" */
const sinNum = (t) => /(^|\/)Set - [^/]*\/[^/]*$/.test(t.ruta || '') ? t.nombre.replace(/^\d{2,3} - /, '') : t.nombre;
const claveDe = (t) => t.clave ??= (Nombres.clave(sinNum(t)) || norm(t.nombre) || 'x' + t.size);
/* la página propia es pública: trae los nombres en forma de número, no de texto */
const num = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = (a * 33 ^ x) >>> 0; b = (b * 31 + x) >>> 0; } return a.toString(36) + b.toString(36); };
function busca(c) {
  if (!S.cat[0]?.h) return S.catM.get(c) || S.cat.find((x) => x.c.some((y) => Nombres.mismo(y, c))) || null;
  let x = S.catM.get(num(c)) || (c.length >= 24 && S.catP.get(num(c))); for (let n = c.length - 1; !x && n >= 24; n--) x = S.catM.get(num(c.slice(0, n))); return x || null; }
function conocido(t) {
  if (t.cat === undefined || t.catN !== S.cat.length) { const c = claveDe(t); t.catN = S.cat.length; t.cat = busca(c); } return t.cat; }
const genero = (t) => S.marcas[claveDe(t)]?.g || t.gCarpeta || conocido(t)?.g || PC;
const fav = (t) => !!S.marcas[claveDe(t)]?.f;
const nombre = (t) => conocido(t)?.n || Nombres.bonito(sinNum(t));
const dato = (t) => { const c = conocido(t), a = S.an[claveDe(t)]; return { b: c?.b || a?.b || 0, k: c?.k || a?.k || '', s: c?.s || a?.s || 0, d: c?.d || [], o: c?.o?.length ? c.o : a?.o || [] }; };
const suena = (t) => !!t.audio;

function deCarpeta(ruta) {
  const p = ruta.split('/').slice(0, -1), base = p.map((x) => BASE.find((g) => norm(g) === norm(x))).filter(Boolean).pop(); if (base) return base;
  const i = p.findIndex((x) => /^(no )?masters?$/i.test(x.trim())), g = i >= 0 && p[i + 1]; return g && norm(g) !== norm(PC) ? g : ''; }

/* ---------- traer música ---------- */
async function traer(files) {
  if (!files.length) return; await cede(); if (S.trabajo) return avisa('Espera a que termine lo que está en curso.');
  const F = [...files], nuevos = [], fallas = [], llegan = []; let otros = 0, resp = false;
  const en = Date.now(), mete = (nom, ruta, size, audio, inflar, crc, mod) => {
    if (FUERA.test(ruta) || /(^|\/)\._/.test(ruta)) return;
    const master = Nombres.esMaster(ruta), id = `${master ? 'M' : 'N'}|${norm(nom)}|${size}`, viejo = S.temas.get(id);
    const t = viejo || { id, nombre: nom, ruta, size, master, gCarpeta: deCarpeta(ruta), en, mod }; if (!viejo) llegan.push(t);
    if (viejo?.guardado) return; const ext = nom.split('.').pop().toLowerCase();
    t.audio = audio.slice(0, audio.size, MIME[ext] || audio.type || 'audio/mpeg'); t.inflar = !!inflar; t.crc = crc; S.temas.set(id, t); nuevos.push(t); };
  S.trabajo = { txt: 'Leyendo tu música', i: 0, n: F.length }; vista(); franja();
  for (const f of F) {
    const ruta = f.webkitRelativePath || f.name;
    if (/\.json$/i.test(f.name)) { if (await restaura(f)) resp = true; else otros++; } else if (/\.zip$/i.test(f.name)) {
      try { for (const e of await Zip.listar(f)) if (Nombres.EXT.test(e.nombre) && e.uz) mete(Nombres.base(e.nombre), e.nombre, e.uz, await Zip.pedazo(f, e), e.met === 8, e.crc, e.mod); } catch (e) { fallas.push(`${f.name}: ${e.message}`); }
    } else if (Nombres.EXT.test(f.name)) mete(f.name, ruta, f.size, f, false, undefined, f.lastModified); else if (!f.name.startsWith('.')) otros++;
    S.trabajo.i++; if (S.trabajo.i % 40 === 0) { franja(); await new Promise((r) => setTimeout(r)); }
  }
  S.trabajo = null; await guardaLista(nuevos); vista(); pinta(); franja();
  if (fallas.length) avisa('No pude abrir ' + fallas[0], 8000);
  else if (resp) avisa('Respaldo cargado: géneros, favoritos y sets.');
  else if (!nuevos.length) avisa(otros ? 'Ahí no encontré temas. Sirven MP3, WAV, AIFF, M4A, FLAC y zips.' : 'Esos temas ya estaban en la app.', 6000);
  else if (llegan.length && !Sets.agrega) resumen(llegan); else avisa(`Listo: ${plural(nuevos.length)} para oír.`);
  S.perdio = false; autoGuarda();
}
async function bytes(t) { return t.inflar ? Zip.inflar(t.audio) : t.audio.arrayBuffer(); }

/* lo automático se aparta cuando Juan pide otra cosa, y sigue después */
async function cede() { const T = S.trabajo; if (T?.auto) { T.cede = T.para = true; await T.fin; } }
const primero = (t) => (Object.values(Sets.d).some((s) => enSet(s, t) >= 0) ? 0 : 2) + (fav(t) ? 0 : 1);
const faltaGuardar = () => [...S.temas.values()].filter((t) => t.audio && !t.guardado);
async function autoGuarda() {
  if (!PROPIA || S.trabajo) return; if (!BD.db || S.noAuto || !leeLS('gt-auto', true)) return autoAnaliza(); let L = faltaGuardar().sort((a, b) => primero(a) - primero(b)); if (!L.length) return autoAnaliza();
  /* con WAV se llena rápido: más de 3 GB se pregunta antes */
  if (L.reduce((s, t) => s + t.size, 0) > 3e9 && !S.siTodo) return franja();
  let libre = Infinity; try { const e = await navigator.storage.estimate(); if (e.quota) libre = (e.quota - e.usage) * .9; } catch { /* no lo dice */ }
  const todos = L.length; L = L.filter((t) => (libre -= t.size) > 0 || (libre += t.size, false)); if (!L.length) { S.noAuto = true; franja(); return avisa('Ya no cabe más música en la app. Lo demás se oye eligiendo la carpeta.', 7000); }
  if (!S.trabajo) await guardarTodo(L, true, todos - L.length); }
const vigila = (n) => { if (nube) nube.doc('equipo/copia').set({ n, en: Date.now(), ua: navigator.userAgent.slice(0, 200) }).catch(() => {}); };
async function guardarTodo(cuales, auto, fuera = 0) {
  const L = Array.isArray(cuales) ? cuales : faltaGuardar(); if (!L.length || S.trabajo) return; let acaba;
  const T = S.trabajo = { txt: 'Guardando en la app', i: 0, n: L.length, para: false, auto }; T.fin = new Promise((r) => { acaba = r; }); let err = null, malos = 0; franja();
  try { await navigator.storage?.persist?.(); } catch { /* el navegador decide */ }
  for (const t of L) {
    if (T.para) break;
    try { const b = new Blob([await bytes(t)], { type: t.audio.type }); if (!b.size) throw new Error('vacío'); await BD.poner('audio', t.id, b); await guardaLista([t]); if (t.inflar) t.crc = undefined; t.audio = b; t.inflar = false; t.guardado = true; }
    catch (e) { console.log('guardar', e); if (/quota/i.test(e.name + e.message) || !BD.db) { err = e; break; } malos++; if (malos > 5) { err = e; break; } }
    T.i++; franja(); }
  const listos = L.filter((t) => t.guardado).length; S.trabajo = null; acaba(); if (T.para && !T.cede) S.noAuto = true; if (err) S.noAuto = true; franja(); pinta(); if (listos) vigila([...S.temas.values()].filter((t) => t.guardado).length); if (T.cede) return; if (auto) setTimeout(autoAnaliza);
  if (err) avisa(`Quedaron ${listos} de ${L.length}. El iPhone no dio más espacio a la app; los demás se oyen volviendo a elegir la carpeta.`, 9000);
  else if (malos) avisa(`Quedaron ${listos} de ${L.length}. No pude leer ${plural(malos)}; revisa que estén descargados de iCloud.`, 9000);
  else avisa(T.para ? `Pausado. Quedaron ${plural(listos)} en la app.` : fuera ? `${plural(listos)} en la app. Otros ${fuera} no caben.` : PROPIA ? `${plural(listos)} en la app. Ya no tienes que elegir la carpeta.` : `${plural(listos)} en la app.`, 6000);
}

/* BPM y tonalidad de los temas que no están en la biblioteca de Juan */
const sinDatos = () => [...S.temas.values()].filter((t) => t.audio && !dato(t).b);
/* en la app instalada se calcula solo; un tema que falló o que cerró la app no se vuelve a intentar solo */
const autoAnaliza = () => { if (PROPIA && !S.trabajo && !S.noAna) analizar(sinDatos().filter((t) => t.size < 150e6 && !S.an[claveDe(t)]?.mal), true); };
async function analizar(cuales, auto) {
  if (!auto) await cede();
  const L = Array.isArray(cuales) ? cuales : sinDatos(); if (S.trabajo) return; if (!L.length) { if (!auto) autoGuarda(); return; } const T = S.trabajo = { txt: 'Calculando BPM y tonalidad', i: 0, n: L.length, para: false, auto }; let acaba; T.fin = new Promise((r) => { acaba = r; }); franja(); let malos = 0;
  const w = new Worker('analiza.js'), O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  for (const t of L) {
    if (T.para) break; ponLS('gt-ana', claveDe(t));
    try {
      const a = await new O(2, 1, 44100).decodeAudioData(await bytes(t)), n = a.length, c0 = a.getChannelData(0), c1 = a.getChannelData(a.numberOfChannels > 1 ? 1 : 0);
      const o = []; let mx = 1e-9; for (let i = 0; i < 160; i++) { let s = 0, q = 0; for (let k = Math.floor(i * n / 160), f = Math.floor((i + 1) * n / 160); k < f; k += 8) { s += c0[k] * c0[k]; q++; } const v = Math.sqrt(s / (q || 1)); o.push(v); if (v > mx) mx = v; }
      const m = Math.min(n, 150 * 44100), ini = Math.max(0, (n - m) >> 1), LL = c0.slice(ini, ini + m), RR = c1.slice(ini, ini + m);
      const r = await new Promise((ok, mal) => { w.onmessage = (e) => e.data.error ? mal(new Error(e.data.error)) : ok(e.data); w.onerror = mal; w.postMessage({ L: LL, R: RR }, [LL.buffer, RR.buffer]); });
      const v = { ...r, s: Math.round(a.duration), o: o.map((x) => Math.round(x / mx * 99)) }; S.an[claveDe(t)] = v; BD.poner('an', claveDe(t), v).catch(() => {});
      if (S.actual === t) deck();
    } catch (e) { console.log('analizar', t.nombre, e); malos++; S.an[claveDe(t)] = { mal: 1 }; BD.poner('an', claveDe(t), { mal: 1 }).catch(() => {}); }
    T.i++; franja(); if (T.i % 5 === 0) pinta(); }
  w.terminate(); ponLS('gt-ana', ''); S.trabajo = null; acaba(); if (auto && T.para && !T.cede) S.noAna = true; franja(); pinta(); if (T.cede) return; avisa(malos ? `Listo. No pude leer ${plural(malos)}.` : 'Listo, ya tienen BPM y tonalidad.'); if (!auto) autoGuarda();
}

/* ---------- pantalla ---------- */
const vista = () => { document.body.dataset.vista = S.temas.size || S.trabajo || Object.keys(Sets.d).length ? 'app' : 'inicio'; };
function franja() {
  const f = $('#franja'), T = S.trabajo, L = [...S.temas.values()], faltan = L.filter((t) => !t.audio).length, sin = L.filter((t) => t.audio && !t.guardado); f.hidden = false;
  if (T) { f.replaceChildren(el('p', {}, `${T.txt}: ${T.i} de ${T.n}. Deja la app abierta.`), el('progress', { max: T.n, value: T.i }), ...('para' in T ? [el('div', {}, el('button', { onclick: () => { T.para = true; } }, 'Pausar'))] : [])); return; }
  if (!L.length) return f.replaceChildren(el('p', {}, S.perdio ? 'El iPhone borró la música que estaba guardada en la app. Tus sets y favoritos siguen aquí.' : 'Elige la carpeta donde está tu música.'), el('div', {}, el('button', { class: 'si', 'data-a': 'carpeta' }, 'Elegir carpeta'), el('button', { 'data-a': 'sueltos' }, 'Elegir zips')));
  if (faltan) return f.replaceChildren(el('p', {}, `${plural(faltan)} sin sonido. El iPhone pide elegir la carpeta otra vez cuando cierras la app.`), el('div', {}, el('button', { class: 'si', 'data-a': 'carpeta' }, 'Elegir carpeta'), el('button', { 'data-a': 'sueltos' }, 'Elegir zips')));
  if (sin.length && BD.db && !S.ocultaGuardar && S.pest !== 'sets') return f.replaceChildren(el('p', {}, `Estos temas suenan mientras la app siga abierta. ${PROPIA ? 'Si los guardas, no tendrás que elegir la carpeta cada vez.' : 'Puedes guardar una copia, pero Safari puede borrarla al cerrarse.'} Ocupan ${peso(sin.reduce((s, t) => s + t.size, 0))} más en el iPhone.`), el('div', {}, el('button', { class: 'si', onclick: () => { S.noAuto = false; S.siTodo = true; PROPIA ? autoGuarda() : guardarTodo(); } }, 'Guardar en la app'), el('button', { onclick: () => { S.ocultaGuardar = true; franja(); } }, 'Ahora no')));
  f.hidden = true; }

const FIL = { '': () => true, '#fav': fav, '#master': (t) => t.master, '#no': (t) => !t.master };
function pinta() {
  if (S.pest === 'sets') pintaSets();
  const T = [...S.temas.values()], q = norm($('#buscar').value), cuenta = new Map(); for (const t of T) { const g = genero(t); cuenta.set(g, (cuenta.get(g) || 0) + 1); }
  if (S.g && !(S.g in FIL) && !cuenta.has(S.g)) S.g = '';
  const nM = T.filter((t) => t.master).length, chip = (id, txt, n, c) => el('button', { 'aria-pressed': S.g === id, onclick: () => { S.g = id; pinta(); scrollTo(0, 0); } }, c && el('i', { class: 'p', style: `--c:${c}` }), txt, el('small', {}, String(n)));
  const ord = [...cuenta.keys()].sort((a, b) => (a === PC) - (b === PC) || (BASE.indexOf(a) + 99) % 99 - (BASE.indexOf(b) + 99) % 99 || a.localeCompare(b)), sx = $('#gen').scrollLeft;
  $('#gen').replaceChildren(chip('', 'Todos', T.length), chip('#fav', 'Favoritos', T.filter(fav).length), ...(nM && nM < T.length ? [chip('#master', 'Master', nM), chip('#no', 'No master', T.length - nM)] : []), ...ord.map((g) => chip(g, g, cuenta.get(g), color(g)))); $('#gen').scrollLeft = sx;
  barraOrden();
  const f = FIL[S.g] || ((t) => genero(t) === S.g);
  const pf = pasaFiltros(); S.ver = T.filter((t) => f(t) && pf(t) && (!q || norm(nombre(t) + t.nombre + genero(t)).includes(q))).sort(compara());
  const antes = S.n, y = scrollY; S.n = 0; S.dia = ''; $('#lista').replaceChildren(); mas(Math.max(80, y > 200 ? antes : 80));
  if (!S.ver.length && !S.trabajo) $('#lista').append(el('p', { class: 'nada' }, activos() ? 'Ningún tema cumple esos filtros.' : q ? 'No hay temas con ese nombre aquí.' : S.g === '#fav' ? 'Toca la estrella de un tema para verlo aquí.' : 'Aquí no hay temas todavía.'));
  if (scrollY !== y) scrollTo(0, y); }
/* la estrella cambia en su sitio: ni la lista ni la pantalla se mueven */
function favorito(t, b) { marca(t, { f: !fav(t) }); b.setAttribute('aria-pressed', fav(t)); $('#gen').children[1].lastChild.textContent = [...S.temas.values()].filter(fav).length; }
function mas(k = 80) { const p = S.ver.slice(S.n, S.n + k); S.n += p.length; $('#lista').append(...p.flatMap((t) => { const d = titulo(t), h = d && d !== S.dia; S.dia = d; return h ? [el('h3', { class: 'dia' }, d), fila(t)] : [fila(t)]; })); }
const MAS = 'M12 5v14M5 12h14', YA = 'M5 12.5l4.5 4.5L19 7.5';
function masBoton(t) {
  const en = () => enSet(Sets.d[Sets.agrega], t) >= 0, b = el('button', { class: 'fav mas', onclick: () => { alterna(t); ver(); } }), ver = () => { b.setAttribute('aria-pressed', en()); b.setAttribute('aria-label', en() ? 'Quitar del set' : 'Agregar al set'); b.replaceChildren(svg(en() ? YA : MAS)); }; ver(); return b; }
function fila(t) {
  const d = dato(t), g = genero(t);
  return el('div', { class: 'fila' + (S.actual === t ? ' suena' : '') + (suena(t) ? '' : ' falta'), 'data-id': t.id },
    el('button', { class: 't', onclick: () => S.actual === t ? pp() : tocar(t) }, el('span', { class: 'bpm' }, d.b ? String(Math.round(d.b)) : '–', el('small', {}, d.k || ' ')), el('span', {}, el('b', {}, nombre(t)), el('span', { class: 'd' }, el('i', { class: 'p', style: `--c:${color(g)}` }), g + (d.s ? ' · ' + mmss(d.s) : '')))),
    Sets.agrega ? masBoton(t) : el('button', { class: 'fav', 'aria-label': 'Favorito', 'aria-pressed': fav(t), onclick: (e) => favorito(t, e.currentTarget) }, svg(I.fav))); }
new IntersectionObserver((e) => { if (e[0].isIntersecting && S.n < S.ver.length) mas(); }, { rootMargin: '800px' }).observe($('#fin'));

/* ---------- reproductor ---------- */
const au = $('#au'); let url = null, cola = [], turno = 0;
const MUDO = (() => { const b = new Uint8Array(844), v = new DataView(b.buffer), s = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); s(0, 'RIFF'); v.setUint32(4, 836, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, 800, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();
async function tocar(t, nuevaCola) {
  if (!t.audio) return avisa('Vuelve a elegir la carpeta o el zip para oír este tema.');
  const yo = ++turno; cola = nuevaCola || S.ver.slice(); S.actual = t; document.querySelectorAll('.fila.suena').forEach((x) => x.classList.remove('suena')); [...$('#lista').children].find((x) => x.dataset?.id === t.id)?.classList.add('suena'); if (S.pest === 'sets') pintaSets();
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* versión vieja */ }
  deck(); let b = t.audio;
  /* un tema comprimido hay que abrirlo antes; el sonido mudo conserva el permiso que da el toque */
  if (t.inflar) { au.src = MUDO; au.play().catch(() => {}); $('#dInfo').textContent = 'Abriendo el tema'; try { b = new Blob([await Zip.inflar(t.audio)], { type: t.audio.type }); } catch { return avisa('Este tema viene dañado en el zip.'); } if (yo !== turno) return; }
  const vieja = url; url = URL.createObjectURL(b); au.src = url; if (vieja) URL.revokeObjectURL(vieja);
  au.play().then(() => { if (yo === turno) deck(); }).catch((e) => { if (yo !== turno || e.name === 'AbortError') return; avisa(e.name === 'NotAllowedError' ? 'Toca el botón de reproducir otra vez.' : 'El iPhone no pudo abrir este archivo: ' + t.nombre, 6000); });
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: nombre(t), artist: genero(t), album: 'Agente GT' }); } }
const pp = () => { if (!S.actual) return; if (!url) return tocar(S.actual); au.paused ? au.play().catch(() => avisa('Toca otra vez.')) : au.pause(); };
function salta(n) { const i = cola.indexOf(S.actual); for (let k = i + n; k >= 0 && k < cola.length; k += n) if (cola[k].audio) return tocar(cola[k], cola); }
function irDrop() { const d = S.actual && dato(S.actual).d; if (!d?.length) return; const x = d.find((s) => s - 8 > au.currentTime + 1) ?? d[0]; au.currentTime = Math.max(0, x - 8); if (au.paused) pp(); }
if ('mediaSession' in navigator) for (const [k, f] of [['play', () => au.play()], ['pause', () => au.pause()], ['nexttrack', () => salta(1)], ['previoustrack', () => salta(-1)], ['seekto', (e) => { au.currentTime = e.seekTime; }]]) try { navigator.mediaSession.setActionHandler(k, f); } catch { /* no existe aquí */ }
au.onended = () => { if (au.src === url) salta(1); };
au.onplay = au.onpause = () => { $('#pp').replaceChildren(svg(au.paused ? I.play : I.pausa)); $('#pp').setAttribute('aria-label', au.paused ? 'Reproducir' : 'Pausar'); };
const durar = () => isFinite(au.duration) && au.duration > 0.2 ? au.duration : dato(S.actual).s;
const alto = () => { const h = $('#pie').offsetHeight; document.documentElement.style.setProperty('--deck', h + 'px'); return h; };
function deck() {
  const t = S.actual; if (!t) return; const d = dato(t), g = genero(t); $('#deck').hidden = false; $('#dNom').textContent = nombre(t); $('#dInfo').textContent = [d.b && Math.round(d.b) + ' BPM', d.k, g, t.master && 'Master'].filter(Boolean).join(' · '); $('#bDrop').disabled = !d.d.length; $('#bDrop').style.opacity = d.d.length ? 1 : .35;
  if (!$('#pp').firstChild) au.onpause(); alto(); onda(); }
function onda() {
  const t = S.actual, c = $('#onda'); if (!t) return; avanzaSet(); { const D = durar() || 0; $('#dT').textContent = `${mmss(au.src === url ? au.currentTime : 0)} / ${mmss(D)}`; } if (!c.clientWidth) return; const r = Math.min(3, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, x = c.getContext('2d'), d = dato(t), D = durar() || 1, p = au.src === url ? au.currentTime / D : 0;
  if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
  const o = d.o.length ? d.o : Array(160).fill(12), n = Math.min(o.length, Math.floor(w / 3)), col = color(genero(t));
  for (let i = 0; i < n; i++) { let v = 0; for (let k = Math.floor(i * o.length / n); k < (i + 1) * o.length / n; k++) v = Math.max(v, o[k] || 0); const a = Math.max(2, (h - 10) * v / 99); x.fillStyle = i / n <= p ? col : '#6b4f74'; x.fillRect(i * w / n, h - a, w / n - 1, a); }
  x.fillStyle = '#fff'; for (const s of d.d) { const X = s / D * w; x.beginPath(); x.moveTo(X - 5, 0); x.lineTo(X + 5, 0); x.lineTo(X, 7); x.fill(); }
  if (!arrastra) $('#pos').value = p * 1000; }
let arrastra = false; $('#pos').oninput = (e) => { arrastra = true; const D = durar(); if (D && au.src === url) au.currentTime = e.target.value / 1000 * D; onda(); }; $('#pos').onchange = () => { arrastra = false; };
au.ontimeupdate = au.onloadedmetadata = au.onseeked = onda; addEventListener('resize', deck);

/* ---------- hojas ---------- */
function hoja(...h) { $('#hojaIn').replaceChildren(...h.filter(Boolean), el('button', { class: 'cerrar', onclick: () => $('#hoja').close() }, 'Cerrar')); if (!$('#hoja').open) $('#hoja').showModal(); $('#hoja').scrollTop = 0; }
$('#hoja').onclick = (e) => { if (e.target === $('#hoja')) $('#hoja').close(); };
function hojaGenero() {
  const t = S.actual; if (!t) return; const pon = (g) => { const v = g.trim().slice(0, 40); if (!v) return; marca(t, { g: v }); $('#hoja').close(); pinta(); deck(); avisa('Quedó en ' + v + '.'); };
  const otros = [...new Set([...S.temas.values()].map(genero))].filter((g) => g !== PC && !BASE.includes(g)), inp = el('input', { id: 'gNuevo', type: 'text', placeholder: 'Otro género', 'aria-label': 'Otro género', maxlength: 40 }); inp.onkeydown = (e) => { if (e.key === 'Enter') pon(inp.value); };
  hoja(el('h2', {}, 'Género'), el('p', {}, nombre(t)), el('div', { class: 'dos' }, ...[...BASE, ...otros].map((g) => el('button', { 'aria-pressed': genero(t) === g, onclick: () => pon(g) }, el('i', { class: 'p', style: `--c:${color(g)}` }), g))), inp, el('button', { onclick: () => pon(inp.value) }, 'Usar ese género')); }
async function hojaMas() {
  const L = [...S.temas.values()], G = L.filter((t) => t.guardado), sin = L.filter((t) => t.audio && !t.guardado), n = sinDatos().length; let e = null; try { e = await navigator.storage.estimate(); } catch { /* no lo dice */ }
  hoja(el('h2', {}, 'Tu música'), el('p', {}, `${plural(L.length)} en la lista. ${G.length ? `${G.length} guardados en la app (${peso(G.reduce((s, t) => s + t.size, 0))}).` : 'Ninguno guardado en la app.'}${e?.quota ? ` El iPhone le deja usar hasta unos ${peso(e.quota)}.` : ''}`),
    el('button', { class: 'pri', 'data-a': 'carpeta' }, 'Elegir carpeta'), el('button', { 'data-a': 'sueltos' }, 'Elegir zips o temas sueltos'),
    sin.length && BD.db ? el('button', { onclick: () => { $('#hoja').close(); S.noAuto = false; S.siTodo = true; PROPIA ? autoGuarda() : guardarTodo(); } }, `Guardar ${plural(sin.length)} en la app`) : null,
    n ? el('button', { onclick: () => { $('#hoja').close(); analizar(); } }, `Calcular BPM y tonalidad de ${plural(n)}`) : null,
    PROPIA ? el('button', { 'aria-pressed': leeLS('gt-auto', true), onclick: () => { ponLS('gt-auto', !leeLS('gt-auto', true)); hojaMas(); autoGuarda(); } }, leeLS('gt-auto', true) ? 'Guardar la música sola: sí' : 'Guardar la música sola: no') : null,
    el('div', { class: 'dos' }, el('button', { onclick: copiaDatos }, 'Copiar mis datos'), el('button', { onclick: pegaDatos }, 'Pegar mis datos')),
    el('button', { onclick: respaldo }, 'Respaldar géneros, favoritos y sets'),
    L.length ? el('button', { class: 'mal', onclick: hojaVaciar }, 'Vaciar la app') : null,
    el('p', {}, `La app no mueve ni borra nada en Archivos. ${PROPIA ? 'Todo se guarda solo en este iPhone; haz un respaldo de vez en cuando.' : 'Los géneros, favoritos y sets se guardan en tu cuenta de Claude; el audio, solo en este iPhone.'} No borres los originales: el iPhone puede limpiar esta copia si se queda sin espacio.`)); }
async function respaldo() {
  const b = new Blob([datos()], { type: 'application/json' }), D = await bajas; if (!D) return avisa('Aquí no se puede descargar.');
  try { await D.save({ filename: 'Agente GT respaldo.json', data: b }); avisa('Para recuperarlo, elígelo con "Elegir zips o temas sueltos".', 6000); } catch { avisa('No se guardó el respaldo.'); } }
const restaura = async (f) => aplica(await f.text());
/* une los datos de otra copia de la app: en cada tema y cada set gana lo que se cambió de último */
function aplica(texto) {
  try { const j = JSON.parse(texto); if (j.formato !== 'agente-gt') return null; let n = 0;
    for (const [c, m] of Object.entries(j.marcas || {})) { const a = S.marcas[c], x = +m.m || 0; if (a && (a.m || 0) > x) continue; if (a && (a.g || '') === (m.g || '') && !!a.f === !!m.f) continue; S.marcas[c] = { g: String(m.g || ''), f: !!m.f, m: x }; pend.add(c); n++; } ponLS('gt-marcas', S.marcas); ponLS('gt-pend', [...pend]);
    for (const [id, s] of Object.entries(j.sets || {})) if (/^[a-z0-9]+$/.test(id) && Array.isArray(s.t)) { const a = Sets.d[id], x = +s.m || 0; if (a && ((a.m || 0) > x || (a.n === s.n && JSON.stringify(a.t) === JSON.stringify(s.t)))) continue; Sets.d[id] = { id, n: String(s.n), en: +s.en || 0, t: s.t, m: x }; guardaSet(id, true); n++; }
    sube(); vista(); pinta(); franja(); return { n }; } catch { return null; } }
const datos = () => JSON.stringify({ formato: 'agente-gt', v: 1, marcas: S.marcas, sets: Sets.d });
async function copiaDatos() { try { await navigator.clipboard.writeText(datos()); $('#hoja').open && $('#hoja').close(); avisa('Copiado. Abre la otra app, toca Música y luego "Pegar mis datos".', 8000); } catch { avisa('No se pudo copiar. Usa Respaldar géneros, favoritos y sets.', 6000); } }
function pegaDatos() {
  const usa = (t) => { const r = aplica(t); if (!r) return avisa('Eso no son datos de Agente GT. En la otra app toca Música y luego "Copiar mis datos".', 7000); $('#hoja').close(); avisa(r.n ? 'Listo, ya están tus géneros, favoritos y sets.' : 'Ya tenías todo igual.', 5000); };
  const i = el('textarea', { id: 'pegado', rows: 3, placeholder: 'Mantén presionado aquí y toca Pegar', 'aria-label': 'Datos copiados' }); i.oninput = () => { if (i.value.trim()) { const v = i.value; i.value = ''; usa(v); } };
  hoja(el('h2', {}, 'Pegar mis datos'), el('p', {}, 'En la otra app toca Música y luego Copiar mis datos. Después vuelve aquí. Pasan los géneros, los favoritos y los sets, no la música.'), PROPIA && navigator.clipboard?.readText ? el('button', { class: 'pri', onclick: () => navigator.clipboard.readText().then(usa, () => avisa('Pégalo en el cuadro de abajo.')) }, 'Pegar') : null, i); }
/* cada lugar donde se abre guarda aparte: avisar cuando no es la del ícono */
function avisaFuera() {
  const icono = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, b = $('#fuera'); b.hidden = !/iPhone|iPad/.test(navigator.userAgent) || (PROPIA && icono) || leeLS('gt-fuera', false); if (b.hidden) return;
  b.replaceChildren(el('p', {}, `${PROPIA ? 'Estás en Safari' : 'Estás en la versión de Claude'}. Si ya tienes el ícono en la pantalla de inicio, abre la app desde ahí: lo que guardas aquí no aparece allá.`), el('div', {}, el('button', { class: 'si', onclick: copiaDatos }, 'Copiar mis datos'), el('button', { onclick: () => { ponLS('gt-fuera', true); b.hidden = true; } }, 'Entendido'))); }
function hojaVaciar() { hoja(el('h2', {}, '¿Vaciar la app?'), el('p', {}, 'Se borran la lista y las copias guardadas aquí. Tus archivos originales, los géneros, los favoritos y los sets no se tocan.'), el('button', { class: 'pri', onclick: async () => { if (S.trabajo) return avisa('Primero pausa lo que está en curso.'); turno++; au.pause(); au.removeAttribute('src'); if (url) URL.revokeObjectURL(url); url = null; S.actual = null; cola = []; try { await BD.vaciar('audio'); await BD.vaciar('lista'); vigila(0); } catch { /* nada guardado */ } S.temas.clear(); S.g = ''; $('#deck').hidden = true; alto(); $('#hoja').close(); vista(); pinta(); franja(); } }, 'Sí, vaciar')); }

const ACC = { carpeta: () => { $('#hoja').open && $('#hoja').close(); $('#fCarpeta').value = ''; $('#fCarpeta').click(); }, sueltos: () => { $('#hoja').open && $('#hoja').close(); $('#fSueltos').value = ''; $('#fSueltos').click(); }, mas: hojaMas, pegar: pegaDatos, pp, prev: () => au.currentTime > 5 ? (au.currentTime = 0) : salta(-1), next: () => salta(1), drop: irDrop, genero: hojaGenero };
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) ACC[b.dataset.a](); });
for (const f of [$('#fCarpeta'), $('#fSueltos')]) f.onchange = () => { const L = [...f.files]; traer(L); };
let tB; $('#buscar').oninput = () => { clearTimeout(tB); tB = setTimeout(pinta, 150); };

addEventListener('DOMContentLoaded', async () => {
  avisaFuera(); S.marcas = leeLS('gt-marcas', {}); for (const c of leeLS('gt-pend', [])) pend.add(c); conectaNube();
  const cat = fetch('datos.json').then((r) => r.json()).then((j) => { S.cat = j; for (const x of j) { for (const c of x.c || x.h) S.catM.set(c, x); for (const c of x.p || []) S.catP.set(c, x); } }).catch(() => {});
  let leido; S.leido = new Promise((r) => { leido = r; });
  if (await BD.abrir()) try {
    for (const [k, v] of await BD.todo('an')) S.an[k] = v;
    const roto = leeLS('gt-ana', ''); if (roto) { S.an[roto] = { mal: 1 }; ponLS('gt-ana', ''); await BD.poner('an', roto, { mal: 1 }); }
    const au_ = new Map(await BD.todo('audio')); for (const [id, v] of await BD.todo('lista')) if (!S.temas.has(id)) S.temas.set(id, { id, ...v, audio: au_.get(id) || null, guardado: au_.has(id) });
  } catch (e) { console.log('lista', e); }
  leido();
  await cat; vista(); pinta(); franja(); autoGuarda();
  if (PROPIA && 'serviceWorker' in navigator) { if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!S.trabajo && au.paused && !$('#hoja').open) location.reload(); else avisa('Hay una versión nueva. Cierra la app y vuelve a abrirla.', 7000); }); navigator.serviceWorker.register('sw.js').catch((e) => console.log('sw', e)); } });
