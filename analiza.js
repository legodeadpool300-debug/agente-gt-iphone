/* Calcula BPM y tonalidad en segundo plano, dentro del teléfono */
importScripts('dsp.js');
onmessage = (e) => { try { const r = DSP.analizar(e.data.L, e.data.R); postMessage({ b: r.bpm, k: r.tono }); } catch (x) { postMessage({ error: String(x) }); } };
