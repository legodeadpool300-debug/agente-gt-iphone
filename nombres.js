/* Limpieza y comparación de nombres de temas */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Nombres = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EXT = /\.(mp3|wav|wave|aif|aiff|flac|m4a|aac|ogg|opus|wma|mp4)$/i, COD = /^\s*GT-(?:[A-Z]{2}-)?\d{4}\s*/i;
  const base = (n) => n.split(/[\\/]/).pop();
  function clave(n) {
    let s = base(n).replace(EXT, '').replace(COD, '').replace(/\((?:master gt|\d{1,2})\)/gi, ' ').replace(/[-–\s]+copia\b/gi, ' ').replace(/[._ ](mp3|wav)\b/gi, ' ');
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }
  const bonito = (n) => base(n).replace(EXT, '').replace(COD, '').replace(/[._ ](mp3|wav)\b/gi, ' ').replace(/^\W*\d{1,3}\s*[-–_.]+\s*/, '').replace(/[_–-]+/g, ' ').replace(/\s{2,}/g, ' ').trim() || base(n);
  const esMaster = (rel) => COD.test(base(rel)) || /\(master gt\)/i.test(rel) || rel.split(/[\\/]/).slice(0, -1).some((p) => /^(gt )?masters?( gt)?$/i.test(p.trim()));
  /* mismo tema: nombre igual, o uno recortado del otro (iCloud y Drive recortan los nombres largos) */
  const mismo = (a, b) => a === b || (Math.min(a.length, b.length) >= 24 && (a.startsWith(b) || b.startsWith(a)));
  return { EXT, clave, bonito, esMaster, mismo, base };
});
