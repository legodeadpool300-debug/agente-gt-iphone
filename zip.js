/* Lee un .zip sin cargarlo entero: cada tema queda como un pedazo del mismo archivo */
const Zip = {
  async listar(f) {
    const n = Math.min(f.size, 66000), v = new DataView(await f.slice(f.size - n).arrayBuffer());
    let i = n - 22; while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('no es un zip válido o quedó a medio descargar');
    let cs = v.getUint32(i + 12, true), co = v.getUint32(i + 16, true);
    if ((co === 0xffffffff || cs === 0xffffffff || v.getUint16(i + 10, true) === 0xffff) && i >= 20 && v.getUint32(i - 20, true) === 0x07064b50) {
      const p = Number(v.getBigUint64(i - 12, true)), z = new DataView(await f.slice(p, p + 56).arrayBuffer());
      cs = Number(z.getBigUint64(40, true)); co = Number(z.getBigUint64(48, true));
    }
    if (co + cs > f.size) throw new Error('el zip está incompleto');
    const b = await f.slice(co, co + cs).arrayBuffer(), c = new DataView(b), out = []; let p = 0;
    while (p + 46 <= cs && c.getUint32(p, true) === 0x02014b50) {
      const fl = c.getUint16(p + 8, true), met = c.getUint16(p + 10, true), nl = c.getUint16(p + 28, true), xl = c.getUint16(p + 30, true), kl = c.getUint16(p + 32, true);
      const crc = c.getUint32(p + 16, true); let cz = c.getUint32(p + 20, true), uz = c.getUint32(p + 24, true), of = c.getUint32(p + 42, true), x = p + 46 + nl; const xe = x + xl;
      while (x + 4 <= xe) { const id = c.getUint16(x, true), ln = c.getUint16(x + 2, true); let y = x + 4;
        if (id === 1) { if (uz === 0xffffffff) { uz = Number(c.getBigUint64(y, true)); y += 8; } if (cz === 0xffffffff) { cz = Number(c.getBigUint64(y, true)); y += 8; } if (of === 0xffffffff) of = Number(c.getBigUint64(y, true)); }
        x += 4 + ln; }
      const raw = new Uint8Array(b, p + 46, nl); let nombre;
      try { nombre = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { nombre = new TextDecoder('latin1').decode(raw); }
      if (!(fl & 1) && (met === 0 || met === 8)) out.push({ nombre, met, cz, uz, of, crc, mod: +new Date((c.getUint16(p + 14, true) >> 9) + 1980, (c.getUint16(p + 14, true) >> 5 & 15) - 1, c.getUint16(p + 14, true) & 31, c.getUint16(p + 12, true) >> 11, c.getUint16(p + 12, true) >> 5 & 63) });
      p += 46 + nl + xl + kl;
    }
    return out;
  },
  async pedazo(f, e) {
    const h = new DataView(await f.slice(e.of, e.of + 30).arrayBuffer());
    if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('el zip está dañado');
    const a = e.of + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    return f.slice(a, a + e.cz);
  },
  inflar: (b) => new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
};

/* CRC-32, que todo zip lleva por archivo */
Zip.T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
Zip.crc = async (b) => { let c = 0xffffffff; const T = Zip.T, P = 4 << 20; for (let o = 0; o < b.size; o += P) { const u = new Uint8Array(await b.slice(o, o + P).arrayBuffer()); if (!u.length) throw new Error('no se pudo leer'); for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); } return (c ^ 0xffffffff) >>> 0; };
/* Arma un zip pegando referencias a los archivos: no carga la música en memoria.
   L = [{nombre, blob, crc, met, uz}]. Tope de 4 GB, el del formato sencillo. */
Zip.crear = (L) => {
  const partes = [], cen = []; let pos = 0, tam = 0; const f = new Date(), hora = f.getHours() << 11 | f.getMinutes() << 5 | f.getSeconds() >> 1, dia = f.getFullYear() - 1980 << 9 | f.getMonth() + 1 << 5 | f.getDate();
  for (const e of L) {
    const n = new TextEncoder().encode(e.nombre), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), met = e.met || 0, uz = e.uz ?? e.blob.size;
    h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
    for (const [v, o] of [[h, 4], [c, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, met, true); v.setUint16(o + 6, hora, true); v.setUint16(o + 8, dia, true); v.setUint32(o + 10, e.crc, true); v.setUint32(o + 14, e.blob.size, true); v.setUint32(o + 18, uz, true); v.setUint16(o + 22, n.length, true); }
    c.setUint32(42, pos, true); partes.push(h.buffer, n, e.blob); cen.push(c.buffer, n); pos += 30 + n.length + e.blob.size; tam += 46 + n.length; }
  const z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, L.length, true); z.setUint16(10, L.length, true); z.setUint32(12, tam, true); z.setUint32(16, pos, true);
  if (pos + tam > 4.2e9) throw new Error('pasa de 4 GB'); return new Blob([...partes, ...cen, z.buffer], { type: 'application/zip' }); };
