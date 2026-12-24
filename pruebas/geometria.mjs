// Comprueba con números que cada herramienta hace lo que dice. Uso: npm i --no-save linkedom && node pruebas/geometria.mjs
import { DOMParser } from 'linkedom';
import fs from 'fs';
import os from 'os';
import { unzipSync } from '../lib/fflate.js';
import F from '../lib/manifold.js';
import binario from '../lib/manifold-wasm.js';
import * as G from '../app/malla.js';
import * as C from '../app/pintura.js';
import * as L from '../app/llavero.js';
const SAL = fs.mkdtempSync(os.tmpdir() + '/retoque-');
await G.iniciar(F, Buffer.from(binario, 'base64'));
let mal = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok ' : 'MAL', n, x); if (!c) mal++; };
const cerca = (a, b, e = .02) => Math.abs(a - b) <= e, sano = p => { const v = G.vecinos(p); return v.abiertos === 0; };
const P = (tipo, o) => G.preparar({ nombre: '', color: 0, pintura: null, ...G.forma(tipo, o) });
const tri = (p, n, z) => { let r = -1, m = -1; for (let i = 0; i < p.t.length / 3; i++) { const q = G.normalTri(p, i), l = Math.hypot(...q), u = G.unidad(q); if (l > 1e-6 && G.punto(u, n) > .999 && (z === undefined || Math.abs(p.v[3 * p.t[3 * i] + 2] - z) < 1e-3) && l > m) { r = i; m = l; } } return r; };
const cubo = P('cubo', { ancho: 20, largo: 20, alto: 10 });
ok('cubo 20x20x10', cerca(G.volumen(cubo), 4000), G.volumen(cubo));
const arriba = G.region(cubo, tri(cubo, [0, 0, 1])); ok('cara de arriba = 2 triángulos', arriba.size === 2);
let e = G.extruir(cubo, arriba, 5); ok('extruir +5', cerca(G.volumen(e), 6000) && sano(e) && e.t.length / 3 === 12, G.volumen(e) + ' tri ' + e.t.length / 3);
e = G.extruir(cubo, arriba, -4); ok('hundir cara entera -4', cerca(G.volumen(e), 2400) && sano(e), G.volumen(e) + ' tri ' + e.t.length / 3);
e = G.extruir(cubo, arriba, 5, -3); ok('extruir +5 margen -3', cerca(G.volumen(e), 4000 + 14 * 14 * 5, .1) && sano(e), G.volumen(e));
e = G.extruir(cubo, arriba, -4, -3); ok('hundir -4 margen -3', cerca(G.volumen(e), 4000 - 14 * 14 * 4, .1) && sano(e), G.volumen(e));
e = G.extruir(cubo, arriba, 5, 3); ok('extruir +5 margen +3', cerca(G.volumen(e), 4000 + 26 * 26 * 5, 3) && sano(e), G.volumen(e));
const lado = G.region(cubo, tri(cubo, [1, 0, 0])), dos = new Set([...arriba, ...lado]);
e = G.extruir(cubo, dos, 2); ok('dos caras vecinas, con la esquina llena', cerca(G.volumen(e), 22 * 20 * 12) && sano(e), G.volumen(e));
{ // las tres caras de una esquina, y un rincón hacia adentro
  const tres = new Set([...dos, ...G.region(cubo, tri(cubo, [0, 1, 0]))]); e = G.extruir(cubo, tres, 2); ok('tres caras vecinas', cerca(G.volumen(e), 22 * 22 * 12) && sano(e), G.volumen(e)); e = G.extruir(cubo, tres, -2); ok('tres caras hacia adentro', cerca(G.volumen(e), 18 * 18 * 8) && sano(e), G.volumen(e));
  const L = G.combinar(cubo, [G.mover(P('cubo', { ancho: 5, largo: 20, alto: 20 }), [-7.5, 0, 0])], 'suma'), rincon = new Set([...G.region(L, tri(L, [0, 0, 1], 10)), ...G.region(L, tri(L, [1, 0, 0]))].filter(() => true)), pared = (() => { for (let i = 0; i < L.t.length / 3; i++) { const q = G.unidad(G.normalTri(L, i)); if (q[0] > .99 && Math.abs(L.v[3 * L.t[3 * i]] + 5) < .01) return G.region(L, i); } })();
  const piso = G.region(L, tri(L, [0, 0, 1], 10)); e = G.extruir(L, new Set([...piso, ...pared]), 2); ok('rincón', cerca(G.volumen(e), G.volumen(L) + 15 * 20 * 2 + 10 * 20 * 2 - 4 * 20, .1) && sano(e), G.volumen(e) - G.volumen(L));
}
const tubo = G.combinar(P('cilindro', { ancho: 30, alto: 10 }), [G.mover(G.forma('cilindro', { ancho: 10, alto: 20 }), [0, 0, -5])], 'resta');
const anillo = G.region(tubo, tri(tubo, [0, 0, 1])); const V0 = G.volumen(tubo);
e = G.extruir(tubo, anillo, 3); ok('cara con agujero', cerca(G.volumen(e), V0 * 1.3, .5) && sano(e), V0 + ' -> ' + G.volumen(e));
e = G.extruir(tubo, anillo, 3, -2); ok('cara con agujero y margen', sano(e) && G.volumen(e) > V0, G.volumen(e) - V0 + ' esperado ' + Math.PI * (169 - 49) * 3);
const pared = G.region(tubo, tri(tubo, [1, 0, 0]), true); ok('superficie curva', pared.size > 40, pared.size);
{ // engrosar y agrandar agujeros
  const fuera = G.caraDe(tubo, tri(tubo, [1, 0, 0])), dentro = (() => { for (let i = 0; i < tubo.t.length / 3; i++) { const q = G.unidad(G.normalTri(tubo, i)), a = 3 * tubo.t[3 * i]; if (Math.abs(q[2]) < .01 && Math.hypot(tubo.v[a], tubo.v[a + 1]) < 6) return G.caraDe(tubo, i); } })();
  const radio = (q, max) => { let r = max ? 0 : 1e9; for (let i = 0; i < q.v.length; i += 3) { const h = Math.hypot(q.v[i], q.v[i + 1]); r = max ? Math.max(r, h) : Math.min(r, h); } return r; };
  let q = G.extruir(tubo, fuera, 2); ok('engrosar 2 mm', cerca(radio(q, 1), 17, .01) && sano(q), radio(q, 1)); q = G.extruir(tubo, dentro, -1); ok('agrandar agujero 1 mm', cerca(radio(q), 6, .01) && sano(q), radio(q));
  q = G.extruir(tubo, dentro, .2); ok('achicar agujero 0,2', cerca(radio(q), 4.8, .01) && sano(q), radio(q)); let err = ''; try { G.extruir(tubo, dentro, 6); } catch (e) { err = e.message; } ok('no deja pasarse', err === 'curva', err);
  ok('cubo sigue plano', G.caraDe(cubo, tri(cubo, [0, 0, 1])).size === 2); const hex = P('hexagono', { ancho: 20, alto: 8 }); ok('tuerca: un solo lado', G.caraDe(hex, tri(hex, [0, 1, 0])).size === 2, G.caraDe(hex, tri(hex, [0, 1, 0])).size);
}
// girado: los números dejan de ser redondos
const R = (a, b) => { const c = Math.cos(a), s = Math.sin(a), d = Math.cos(b), f = Math.sin(b); return [c, s, 0, 0, -s * d, c * d, f, 0, s * f, -c * f, d, 0, 3.3, 7.7, 1.1, 1]; };
const gir = G.transformar(cubo, R(.7, .4)), nz = R(.7, .4).slice(8, 11);
for (const d of [5, .2, -3, -.2]) { e = G.extruir(gir, G.region(gir, tri(gir, nz)), d); ok('girado ' + d, cerca(G.volumen(e), 4000 + 400 * d, .1) && sano(e), G.volumen(e) + ' tri ' + e.t.length / 3); }
// apilar extrusiones
e = cubo; for (let i = 0; i < 6; i++) { e = G.extruir(e, G.region(e, tri(e, [0, 0, 1])), i % 2 ? -1.4 : 3, i % 2 ? -1 : 0); } ok('seis seguidas', sano(e), G.volumen(e));
const [a, b] = G.cortar(cubo, 2, 4); ok('cortar', cerca(G.volumen(a) + G.volumen(b), 4000) && sano(a) && sano(b), G.volumen(a) + ' ' + G.volumen(b));
const sep = G.separar(G.combinar(cubo, [G.mover(cubo, [50, 0, 0])], 'suma')); ok('separar', sep.length === 2);
const oj = G.colocar(G.forma('ojal', { ancho: 12, agujero: 6, grosor: 4 }), [10, 0, 5], [1, 0, 0]); e = G.combinar(cubo, [oj], 'suma'); ok('ojal', sano(e) && G.volumen(e) > 4000, JSON.stringify(G.caja([e])));
const esp = G.transformar(cubo, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); ok('espejo', cerca(G.volumen(esp), 4000));
// malla rota
const rota = { nombre: '', color: 0, pintura: null, v: cubo.v, t: cubo.t.filter((_, i) => !arriba.has((i / 3) | 0)) }; let r = G.preparar(rota); ok('tapar hueco', r.cerrada && cerca(G.volumen(r), 4000), r.arreglo);
const mix = cubo.t.slice(); [mix[1], mix[2]] = [mix[2], mix[1]]; [mix[13], mix[14]] = [mix[14], mix[13]]; r = G.preparar({ ...rota, t: mix }); ok('caras dadas vuelta', r.cerrada && cerca(G.volumen(r), 4000), r.arreglo);
r = G.preparar({ ...rota, t: Uint32Array.from(cubo.t, (_, i) => cubo.t[i - i % 3 + [0, 2, 1][i % 3]]) }); ok('al revés', r.cerrada && cerca(G.volumen(r), 4000), r.arreglo);
// pintura
const pin = { ...cubo, pintura: Array.from({ length: 12 }, (_, i) => arriba.has(i) ? '8' : '') };
e = G.extruir(pin, arriba, 4); ok('la pintura sigue a la cara', (() => { const i = tri(e, [0, 0, 1]); return e.pintura[i] === '8' && e.pintura[tri(e, [0, 0, -1])] === ''; })(), e.pintura.join(','));
{ // pincel
  const sup = (n, v) => { const r = {}; C.hojas(n, v, (a, b, c, k) => r[k] = (r[k] || 0) + Math.hypot(...G.cruz(G.resta(b, a), G.resta(c, a))) / 2); return r; }, T3 = (p, i) => [0, 1, 2].map(k => [...p.v.slice(3 * p.t[3 * i + k], 3 * p.t[3 * i + k] + 3)]);
  const total = p => { const r = {}; for (let i = 0; i < p.t.length / 3; i++) for (const [k, a] of Object.entries(sup(C.arbol(p.pintura?.[i]), T3(p, i)))) r[k] = (r[k] || 0) + a; return r; };
  ok('texto ida y vuelta', ['4', '8', '0C', '1C', '04803', '80443', '1C0C2C0C1C13', '805', '440A'].every(c => C.texto(C.arbol(c)) === c));
  const a = new Map(); G.pincelada(cubo, a, C.bola([2, 1, 10], 4), [...arriba], [0, 0, 1], 2, .3); let q = G.conPintura(cubo, a), r = total(q);
  ok('círculo de 4 mm', cerca(r[2], Math.PI * 16, 1.2) && cerca(r[2] + r[0], 1600, .01), r[2].toFixed(2) + ' de ' + (Math.PI * 16).toFixed(2) + ' · ' + q.pintura.join('').length + ' letras');
  ok('no pinta de más', q.pintura.every((c, i) => !c || arriba.has(i)));
  const chico = P('cubo', { ancho: 20, largo: 20, alto: 10 }), b = new Map(); G.pincelada(chico, b, C.bola([10, 0, 10], 3), [...G.region(chico, tri(chico, [0, 0, 1]))], [0, 0, 1], 1, .3); r = total(G.conPintura(chico, b)); ok('dobla en el borde', cerca(r[1], Math.PI * 9, 1), r[1]);
  const m = new Map(); G.pincelada(chico, m, C.bola([10, 0, 10], 3), [...G.region(chico, tri(chico, [0, 0, 1]))], [0, 0, 1], 1, .3, G.region(chico, tri(chico, [0, 0, 1]))); r = total(G.conPintura(chico, m)); ok('sin pasarse de la cara', cerca(r[1], Math.PI * 4.5, .8), r[1]);
  const fr = G.conPintura(cubo, G.pintarZona(cubo, C.franja(3, 5), 3, .4)); r = total(fr); ok('franja de 2 mm', cerca(r[3], 160, 6), r[3]);
  // el dibujo sobrevive a los cambios de forma
  const rojo = p => total(p)[2] || 0, A0 = rojo(q), hoyo = G.mover(G.forma('cilindro', { ancho: 3, alto: 30 }), [-6, -6, -5]);
  e = G.combinar(q, [hoyo], 'resta'); ok('perforar conserva el dibujo', cerca(rojo(e), A0, 1.5) && sano(e), A0.toFixed(2) + ' -> ' + rojo(e).toFixed(2));
  e = G.transformar(q, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); ok('espejo conserva el dibujo', cerca(rojo(e), A0, 1.2), rojo(e).toFixed(2)); let cx = 0, n = 0; for (let i = 0; i < e.t.length / 3; i++) C.hojas(C.arbol(e.pintura[i]), T3(e, i), (x, y, z, k) => { if (k === 2) { cx += x[0] + y[0] + z[0]; n += 3; } }); ok('y lo espeja de lado', cx / n < -1.5, cx / n);
  const [ar, ab] = G.cortar(q, 0, 2); ok('cortar conserva el dibujo', cerca(rojo(ar) + rojo(ab), A0, 1.5) && rojo(ar) > 15 && rojo(ab) > 15, rojo(ar).toFixed(2) + ' + ' + rojo(ab).toFixed(2));
  for (const d of [3, -3]) { e = G.extruir(q, arriba, d); ok('extruir ' + d + ' lleva el dibujo', cerca(rojo(e), A0, 1.5) && sano(e), rojo(e).toFixed(2)); }
  globalThis.pintadoFino = q;
}
ok('códigos', [1, 2, 3, 4].map(G.codigo).join() === '4,8,0C,1C');

globalThis.DOMParser = DOMParser; const D = await import('../app/formatos.js');
const base = P('cubo', { ancho: 50, largo: 30, alto: 3 }), rel = G.mover({ ...P('hexagono', { ancho: 12, alto: .8 }), color: 1 }, [0, 0, 3]);
fs.writeFileSync(SAL + '/pintado.3mf', D.escribir3MF([{ ...pin, nombre: 'Peón & <cubo> "ñ"' }], D.COLORES)); fs.writeFileSync(SAL + '/juntas.3mf', D.escribir3MF([base, rel], D.COLORES, { titulo: 'Llavero' }));
fs.writeFileSync(SAL + '/sueltas.3mf', D.escribir3MF([a, G.mover(b, [30, 0, -4])], D.COLORES, { juntas: false })); fs.writeFileSync(SAL + '/tubo.stl', D.escribirSTL([tubo])); fs.writeFileSync(SAL + '/tubo.3mf', D.escribir3MF([tubo], D.COLORES));
const vu = D.leer('x.3mf', new Uint8Array(fs.readFileSync(SAL + '/juntas.3mf'))); ok('releer 3MF', vu.placas[0].piezas.length === 2 && vu.placas[0].piezas[1].color === 1 && cerca(G.volumen(vu.placas[0].piezas[0]), 4500), JSON.stringify(vu.filamentos));
const vp = D.leer('x.3mf', new Uint8Array(fs.readFileSync(SAL + '/pintado.3mf'))); ok('releer pintura', vp.placas[0].piezas[0].pintura.join() === pin.pintura.join(), vp.placas[0].piezas[0].nombre);
{ // piezas de distinto color y pintadas: cada una con su filamento
  const b2 = { ...base, color: 2, pintura: G.conPintura(base, G.pintarZona(base, C.franja(1, 2), 4, .4)).pintura }, z = D.escribir3MF([b2, rel], ['#ffffff', '#ffffff', '#d8432f', '#2f7fd1'], { titulo: 'Llavero' }), l = D.leer('x.3mf', z), [x, y] = l.placas[0].piezas;
  fs.writeFileSync(SAL + '/fino.3mf', z); ok('filamento de cada pieza', x.color === 2 && y.color === 1 && x.pintura.join() === b2.pintura.join() && l.filamentos.length === 4 && l.filamentos[2] === '#d8432f', JSON.stringify(l.filamentos));
  { const t = n => { const u = unzipSync(D.escribir3MF(n, ['#ffffff', '#ffffff', '#d8432f', '#2f7fd1'])); return [new TextDecoder().decode(u['3D/3dmodel.model']), u['Metadata/project_settings.config'] && JSON.parse(new TextDecoder().decode(u['Metadata/project_settings.config']))]; }, [m, c] = t([b2, rel]), [m1, c1] = t([base]);
    ok('el proyecto lleva los filamentos', /name="Application">BambuStudio-\d/.test(m) && c.filament_colour.length === 4 && c.filament_settings_id.length === 4 && c.filament_self_index.length === 4 && c.flush_volumes_matrix.length === 16, c.filament_colour.join()); ok('una pieza de un color va sin proyecto', !c1 && !/BambuStudio/.test(m1)); }
  fs.writeFileSync(SAL + '/pincel.3mf', D.escribir3MF([G.conPintura(pintadoFino, G.pintarZona(pintadoFino, C.franja(3, 5), 3, .4))], D.COLORES)); if (process.env.SALIDA) fs.cpSync(SAL, process.env.SALIDA, { recursive: true });
}
const vs = G.preparar(D.leer('x.stl', new Uint8Array(fs.readFileSync(SAL + '/tubo.stl'))).placas[0].piezas[0]); ok('releer STL', vs.cerrada && cerca(G.volumen(vs), V0, .05));
// llavero: un disco de cuatro colores sobre fondo blanco, con los bordes difuminados como en una foto real
{
  const w = 480, h = 400, d = new Uint8ClampedArray(w * h * 4), col = (x, y) => { const r = Math.hypot(x - 240, y - 200); return r > 170 ? [255, 255, 255] : r > 150 ? [20, 20, 30] : x < 240 ? [220, 40, 40] : y < 200 ? [250, 190, 20] : [30, 90, 220]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0]; for (let a = 0; a < 16; a++) col(x + (a % 4 + .5) / 4, y + ((a >> 2) + .5) / 4).forEach((v, k) => s[k] += v / 16); d.set([...s, 255], 4 * (y * w + x)); }
  const s = L.separarColores({ w, h, d }), b = L.zonas(s), k = 50 / Math.max(b.ancho, b.alto), mm = p => p.map(l => l.map(([x, y]) => [x * k, y * k])), z = b.zonas.map(p => ({ ve: true, polis: mm(p) }));
  ok('colores de la imagen', s.colores.slice().sort().join() === '#14141e,#1e5adc,#dc2828,#fabe14' && s.colores.map(L.nombreColor).sort().join() === 'Amarillo,Azul,Negro,Rojo' && s.parejo > .95, s.colores.join());
  const negro = s.colores.indexOf('#14141e'), rojo = s.colores.indexOf('#dc2828'), q = { forma: 'contorno', modo: 'parejo', borde: 2, espesor: 3, relieve: .8, primero: negro, ojal: { ancho: 8, agujero: 4, afuera: 2, p: null } }, arma = x => G.llavero(z, mm(b.todo), { ...q, ...x }), A = r => r.relieves.map(x => G.volumen(x) / .8), r = arma({}), disco = Math.PI * 25 ** 2;
  ok('las zonas llenan el dibujo sin pisarse', cerca(A(r).reduce((s, x) => s + x), disco, 8) && cerca(A(r)[r.relieves.findIndex(x => x.i === rojo)], Math.PI * (150 * 50 / 340) ** 2 / 2, 5), A(r).map(x => x.toFixed(1)).join()); ok('todo cerrado', [r.base, ...r.relieves].every(x => G.preparar({ nombre: '', ...x }).cerrada));
  const t = G.caja([r.base]).tam; ok('base con borde y ojal', cerca(t[0], 54, .1) && cerca(t[1], 60, .1) && cerca(t[2], 3), t.map(x => x.toFixed(2)).join()); const cil = G.mover(G.forma('cilindro', { ancho: 3.8, alto: 9 }), [...r.ojal.c, -3]); ok('el agujero está libre', cerca(G.volumen(G.combinar({ nombre: '', color: 0, ...r.base }, [cil], 'suma')) - G.volumen(r.base), G.volumen(cil), .05));
  const e = arma({ modo: 'escalones' }), c = e.relieves.map(x => G.caja([x])); ok('en escalones, cada color a su altura', e.relieves[0].i === negro && cerca(A(e)[0], disco, 8) && c.every((x, i) => cerca(x.min[2], 3 + .8 * i)), c.map(x => x.min[2].toFixed(1)).join());
  const j = G.combinar({ nombre: '', color: 0, ...r.base }, [{ ...arma({ ojal: { ...q.ojal, p: [.9, .4] } }).base }], 'suma'); ok('el ojal se mueve por el borde', G.caja([j]).max[0] > 30, G.caja([j]).max[0].toFixed(1)); const o1 = arma({ ojal: { ...q.ojal, afuera: -6 } }); ok('perforado adentro', A(o1).reduce((s, x) => s + x) < A(r).reduce((s, x) => s + x) - 10);
  // dibuja con bordes difuminados: tinta(x, y) dice si ese punto es negro
  const dibujo = (w, h, tinta) => { const d = new Uint8ClampedArray(w * h * 4).fill(255); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let a = 0; a < 64; a++) s += tinta(x + (a % 8 + .5) / 8, y + ((a >> 3) + .5) / 8) ? 0 : 255; for (let k = 0; k < 3; k++) d[4 * (y * w + x) + k] = s / 64; } return { w, h, d }; };
  const lee = (img, q) => { const b = L.zonas(L.separarColores(img, q), q), k = (q?.mide || 50) / Math.max(b.ancho, b.alto), m = p => p.map(l => l.map(([x, y]) => [x * k, y * k])); return { b, r: G.llavero(b.zonas.map(p => ({ ve: true, polis: m(p) })), m(b.todo), { ...q0, borde: 1 }) }; }, q0 = q, separa = x => G.separar({ nombre: '', color: 0, pintura: null, ...x }).length;
  const lejos = b.todo.flat().map(([x, y]) => Math.abs(Math.hypot(x, y) * k - 25)); ok('un círculo sale redondo', Math.max(...lejos) < .05, Math.max(...lejos).toFixed(3) + ' mm'); // sin el temblor de los píxeles
  const cruz = lee(dibujo(200, 200, (x, y) => Math.abs(x - 100) < 20 && Math.abs(y - 100) < 80 || Math.abs(y - 100) < 20 && Math.abs(x - 100) < 80)), pc = cruz.b.todo[0]; ok('una cruz tiene 12 esquinas y lados rectos', cruz.b.todo.length === 1 && pc.length < 60 && cerca(A(cruz.r)[0], (40 * 160 * 2 - 1600) * (50 / 160) ** 2, 4), pc.length + ' puntos');
  const u = lee(dibujo(120, 40, (x, y) => y > 6 && y < 34 && (x > 6 && x < 34 || x > 86 && x < 114))); ok('une las partes sueltas', u.r.islas === 2 && separa(u.r.base) === 1 && separa(u.r.relieves[0]) === 2);
  const c2 = lee(dibujo(200, 200, (x, y) => x > 20 && x < 100 && y > 20 && y < 100 || x > 100 && x < 180 && y > 100 && y < 180)); ok('dos partes que se tocan en una punta', cerca(A(c2.r)[0], 2 * 25 ** 2, 12), A(c2.r)[0].toFixed(1)); // antes desaparecían las letras que se tocaban
  const raya = f => lee(dibujo(400, 400, (x, y) => Math.abs(Math.hypot(x - 200, y - 200) - 180) < 5 || Math.abs((x - 200) * .8 + (y - 200) * .6) < .6 && Math.hypot(x - 200, y - 200) < 150), { fino: f, fondo: 'todo' }), an = r => (r.relieves.reduce((s, x) => s + G.volumen(x), 0) / .8 - Math.PI * (185 ** 2 - 175 ** 2) * (50 / 370) ** 2) / (300 * 50 / 370), n0 = an(raya(false).r), n1 = an(raya(true).r); ok('un trazo de un píxel se conserva y se engrosa a 0,42 mm', n0 > .12 && n0 < .19 && n1 > .37 && n1 < .45, n0.toFixed(2) + ' -> ' + n1.toFixed(2));
  const pr = (x, nombre, color) => ({ nombre, color, pintura: null, delLlavero: true, ...x }); for (const [n, x] of [['parejo', r], ['escalones', e]]) fs.writeFileSync(`${SAL}/llavero-${n}.3mf`, D.escribir3MF([pr(x.base, 'Base', negro), ...x.relieves.map(y => pr(y, L.nombreColor(s.colores[y.i]), y.i))], s.colores)); if (process.env.SALIDA) fs.cpSync(SAL, process.env.SALIDA, { recursive: true });
}
// tamaño grande
const M0 = Date.now(), esf = P('esfera', { ancho: 60 }); let v = [], t = []; const N = 420; for (let i = 0; i <= N; i++) for (let j = 0; j < 2 * N; j++) { const f = Math.PI * i / N, h = Math.PI * j / N, R = 30 + Math.sin(8 * h) * Math.sin(6 * f); v.push(R * Math.sin(f) * Math.cos(h), R * Math.sin(f) * Math.sin(h), R * Math.cos(f)); }
for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) { const a = i * 2 * N + j, b = i * 2 * N + (j + 1) % (2 * N), c = a + 2 * N, d = b + 2 * N; t.push(a, c, d, a, d, b); }
const cr = (n, f) => { const t = Date.now(); const r = f(); console.log('   ' + n, Date.now() - t, 'ms'); return r; };
const g = cr('preparar', () => G.preparar({ nombre: '', color: 0, pintura: null, v: new Float32Array(v), t: new Uint32Array(t) })); console.log('  ', g.t.length / 3, 'triángulos', g.cerrada, g.arreglo);
cr('vecinos', () => G.vecinos(g)); const agu = cr('perforar', () => G.combinar(g, [G.mover(G.forma('cilindro', { ancho: 8, alto: 100 }), [0, 0, -50])], 'resta')); ok('grande perforada', sano(agu));
const z3 = cr('escribir 3MF', () => D.escribir3MF([g], D.COLORES)); console.log('  ', (z3.length / 1e6).toFixed(1), 'MB'); cr('leer 3MF', () => D.leer('a.3mf', z3)); fs.writeFileSync(SAL + '/grande.3mf', z3); fs.writeFileSync(SAL + '/grande.stl', D.escribirSTL([g]));
console.log(mal ? mal + ' FALLAS' : 'TODO BIEN');
process.exit(mal ? 1 : 0);
