// Geometría: todo lo que cambia la forma de una pieza pasa por acá.
// Una pieza es { nombre, v: Float32Array (x,y,z en mm), t: Uint32Array (3 vértices por triángulo),
//                pintura: array de códigos de color por triángulo o null, color: número de filamento (0,1,2…) }
import { codigo, repintar, dominante, arbol, texto, pasar } from './pintura.js';
export { codigo };
let M; // motor Manifold

export async function iniciar(fabrica, wasmBinary) {
  M = await fabrica({ wasmBinary });
  M.setup();
  M.setMinCircularAngle(4); M.setMinCircularEdgeLength(0.35);
}

/* ---------- vectores ---------- */
export const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const suma = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unidad = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vert = (v, i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]], tri = (t, v, i) => [vert(v, t[3 * i]), vert(v, t[3 * i + 1]), vert(v, t[3 * i + 2])];

/* ---------- limpieza de lo que entra ---------- */

// Junta los vértices repetidos (un STL repite cada punto en todos los triángulos que lo tocan)
export function soldar(v, t, tol = 1e-5) {
  const n = v.length / 3, tam = 1 << Math.ceil(Math.log2(Math.max(16, n * 2)));
  const tabla = new Int32Array(tam).fill(-1), idx = new Uint32Array(n), nv = new Float32Array(v.length);
  const q = new Int32Array(v.length), k = 1 / tol;
  for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i] * k);
  let c = 0;
  const qn = new Int32Array(v.length);
  for (let i = 0; i < n; i++) {
    const a = q[3 * i], b = q[3 * i + 1], d = q[3 * i + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(d, 83492791)); h = (h ^ (h >>> 15)) & (tam - 1);
    for (; ;) {
      const j = tabla[h];
      if (j < 0) {
        tabla[h] = c; idx[i] = c;
        qn[3 * c] = a; qn[3 * c + 1] = b; qn[3 * c + 2] = d;
        nv[3 * c] = v[3 * i]; nv[3 * c + 1] = v[3 * i + 1]; nv[3 * c + 2] = v[3 * i + 2]; c++; break;
      }
      if (qn[3 * j] === a && qn[3 * j + 1] === b && qn[3 * j + 2] === d) { idx[i] = j; break; }
      h = (h + 1) & (tam - 1);
    }
  }
  const nt = new Uint32Array(t.length), orig = new Uint32Array(t.length / 3); let m = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = idx[t[i]], b = idx[t[i + 1]], d = idx[t[i + 2]];
    if (a === b || b === d || a === d) continue; // triángulo aplastado
    nt[3 * m] = a; nt[3 * m + 1] = b; nt[3 * m + 2] = d; orig[m++] = i / 3;
  }
  return { v: nv.slice(0, 3 * c), t: nt.slice(0, 3 * m), orig: orig.slice(0, m) };
}

// vecino[3*i+k] = triángulo que comparte el lado k del triángulo i (-1 si el lado quedó abierto, -2 si lo comparten más de dos)
const guardadas = new WeakMap();
export function vecinos(p) {
  let r = guardadas.get(p.t); if (r) return r;
  const { t } = p, n = t.length, tam = 1 << Math.ceil(Math.log2(Math.max(16, n * 2)));
  const tabla = new Int32Array(tam).fill(-1), sig = new Int32Array(n).fill(-1); r = new Int32Array(n).fill(-1);
  const hash = (a, b) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663); return (h ^ (h >>> 15)) & (tam - 1); };
  const fin = i => t[i % 3 === 2 ? i - 2 : i + 1];
  for (let i = 0; i < n; i++) { const h = hash(t[i], fin(i)); sig[i] = tabla[h]; tabla[h] = i; }
  let abiertos = 0, multiples = 0;
  for (let i = 0; i < n; i++) {
    const a = t[i], b = fin(i); let hallado = -1, iguales = 0;
    for (let j = tabla[hash(b, a)]; j >= 0; j = sig[j]) if (t[j] === b && fin(j) === a) { hallado = j; iguales++; }
    r[i] = hallado < 0 ? -1 : iguales > 1 ? -2 : (hallado / 3) | 0;
    if (hallado < 0) abiertos++; else if (iguales > 1) multiples++;
  }
  r.abiertos = abiertos; r.multiples = multiples;
  guardadas.set(p.t, r);
  return r;
}

// Da vuelta los triángulos mal orientados y tapa los agujeros
function reparar(p) {
  let { v, t } = p; const n = t.length / 3; t = t.slice();
  // 1) misma orientación en cada parte: se recorre por los lados, sin importar el sentido
  const lados = new Map(), clave = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let i = 0; i < 3 * n; i++) {
    const k = clave(t[i], t[i % 3 === 2 ? i - 2 : i + 1]), l = lados.get(k); l ? l.push(i) : lados.set(k, [i]);
  }
  const visto = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (visto[s]) continue; const parte = [s]; visto[s] = 1; const giro = new Map([[s, false]]);
    for (let q = 0; q < parte.length; q++) {
      const i = parte[q];
      for (let k = 0; k < 3; k++) {
        const e = 3 * i + k, a = t[e], b = t[3 * i + (k + 1) % 3], l = lados.get(clave(a, b));
        if (l.length !== 2) continue;
        const o = l[0] === e ? l[1] : l[0], j = (o / 3) | 0; if (visto[j]) continue;
        visto[j] = 1; parte.push(j); giro.set(j, (t[o] === a) !== giro.get(i));
      }
    }
    let vol = 0; // 2) y que mire hacia afuera
    for (const i of parte) { const [a, b, c] = [0, 1, 2].map(k => vert(v, t[3 * i + k])); vol += punto(a, cruz(b, c)) * (giro.get(i) ? -1 : 1); }
    for (const i of parte) if (giro.get(i) !== vol < 0) { const x = t[3 * i + 1]; t[3 * i + 1] = t[3 * i + 2]; t[3 * i + 2] = x; }
  }
  // 3) tapar los contornos abiertos con un abanico desde el centro
  const ve = vecinos({ t }), sale = new Map();
  for (let i = 0; i < t.length; i++) if (ve[i] === -1) { const b = t[i % 3 === 2 ? i - 2 : i + 1]; const l = sale.get(b); l ? l.push(t[i]) : sale.set(b, [t[i]]); }
  const nv = [], nt = []; let huecos = 0, base = v.length / 3;
  for (const [ini] of sale) while (sale.get(ini)?.length) {
    const lazo = [ini]; let x = sale.get(ini).pop();
    while (x !== ini && x !== undefined && lazo.length < 1e6) { lazo.push(x); x = sale.get(x)?.pop(); }
    if (x === undefined || lazo.length < 3) continue; huecos++;
    if (lazo.length === 3) { nt.push(...lazo); continue; }
    const c = [0, 0, 0]; for (const i of lazo) for (let k = 0; k < 3; k++) c[k] += v[3 * i + k] / lazo.length;
    nv.push(...c); lazo.forEach((a, i) => nt.push(a, lazo[(i + 1) % lazo.length], base)); base++;
  }
  const V = new Float32Array(v.length + nv.length), T = new Uint32Array(t.length + nt.length);
  V.set(v); V.set(nv, v.length); T.set(t); T.set(nt, t.length);
  return { v: V, t: T, huecos };
}

function malla(p, id, desde = 0) {
  const o = { numProp: 3, vertProperties: p.v, triVerts: p.t };
  if (id !== undefined) {
    o.runIndex = new Uint32Array([0, p.t.length]); o.runOriginalID = new Uint32Array([id]);
    o.faceID = Uint32Array.from({ length: p.t.length / 3 }, (_, i) => i + desde);
  }
  return new M.Mesh(o);
}

// Deja la pieza lista para editar. Devuelve { …pieza, cerrada, arreglo }
export function preparar(p) {
  const armar = (s, pint) => ({ ...p, v: s.v, t: s.t, pintura: pint });
  let s = soldar(p.v, p.t), pint = p.pintura && Array.from(s.orig, i => p.pintura[i]);
  let r = armar(s, pint), arreglo = '';
  const sirve = q => { let m; try { m = M.Manifold.ofMesh(malla(q)); return m.status() === 'NoError' && !m.isEmpty(); } catch { return false; } finally { m?.delete(); } };
  if (sirve(r)) return volteada(r) ? { ...invertir(r), cerrada: true, arreglo: 'Las caras miraban hacia adentro: las di vuelta.' } : { ...r, cerrada: true, arreglo };
  for (const tol of [1e-3, 1e-2]) { // puntos que casi coinciden
    const s2 = soldar(p.v, p.t, tol), r2 = armar(s2, p.pintura && Array.from(s2.orig, i => p.pintura[i]));
    if (sirve(r2)) return { ...(volteada(r2) ? invertir(r2) : r2), cerrada: true, arreglo: 'Cerré uniones que no coincidían exactamente.' };
  }
  const s3 = soldar(p.v, p.t, 1e-3), f = reparar(s3);
  const r3 = armar(f, p.pintura && [...Array.from(s3.orig, (i, k) => f.t[3 * k + 1] === s3.t[3 * k + 1] || !p.pintura[i] ? p.pintura[i] : dominante(p.pintura[i])), ...Array(f.t.length / 3 - s3.t.length / 3).fill('')]);
  if (sirve(r3)) return { ...r3, cerrada: true, arreglo: f.huecos ? `Tapé ${f.huecos} ${f.huecos > 1 ? 'huecos' : 'hueco'} de la malla.` : 'Ordené las caras de la malla.' };
  return { ...r, cerrada: false, arreglo };
}
const volteada = p => volumen(p) < 0;
const invertir = p => { const t = p.t.slice(); for (let i = 0; i < t.length; i += 3) { t[i + 1] = p.t[i + 2]; t[i + 2] = p.t[i + 1]; } return { ...p, t, pintura: null }; };

/* ---------- medidas ---------- */
export function volumen({ v, t }) {
  let s = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2];
    s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return s / 6;
}
export function caja(ps) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { v } of ps) for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < min[k]) min[k] = v[i]; if (v[i] > max[k]) max[k] = v[i]; }
  return { min, max, tam: resta(max, min), centro: [0, 1, 2].map(k => (min[k] + max[k]) / 2) };
}
export function normalTri({ v, t }, i) {
  const a = vert(v, t[3 * i]); return cruz(resta(vert(v, t[3 * i + 1]), a), resta(vert(v, t[3 * i + 2]), a));
}

/* ---------- mover, girar, escalar: matriz de 16 números, por columnas ---------- */
export function transformar(p, m) {
  const v = new Float32Array(p.v.length);
  for (let i = 0; i < v.length; i += 3) {
    const x = p.v[i], y = p.v[i + 1], z = p.v[i + 2];
    for (let k = 0; k < 3; k++) v[i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
  }
  const det = punto([m[0], m[1], m[2]], cruz([m[4], m[5], m[6]], [m[8], m[9], m[10]]));
  if (det > 0) return { ...p, v };
  const r = invertir({ ...p, v });
  if (p.pintura) r.pintura = p.pintura.map((c, i) => { if (c.length <= 2) return c; const [a, b, d] = tri(p.t, v, i); return repintar([a, d, b], [a, b, d], c); });
  return r;
}
export const mover = (p, d) => transformar(p, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...d, 1]);

/* ---------- elegir una cara ---------- */

// Desde un triángulo avanza a los vecinos que siguen la misma superficie.
// plana: compara contra la cara tocada. curva: compara cada triángulo con el de al lado.
export function region(p, inicio, curva = false, grados = curva ? 28 : 1.2) {
  const ve = vecinos(p), lim = Math.cos(grados * Math.PI / 180), n0 = unidad(normalTri(p, inicio));
  const p0 = vert(p.v, p.t[3 * inicio]), visto = new Set([inicio]), cola = [[inicio, n0]];
  for (let q = 0; q < cola.length; q++) {
    const [i, n] = cola[q];
    for (let k = 0; k < 3; k++) {
      const j = ve[3 * i + k]; if (j < 0 || visto.has(j)) continue;
      const m = normalTri(p, j), l = Math.hypot(...m), u = l > 1e-7 ? unidad(m) : n;
      if (punto(u, n) < lim) continue;
      if (!curva && [0, 1, 2].some(c => Math.abs(punto(resta(vert(p.v, p.t[3 * j + c]), p0), n0)) > .05)) continue;
      visto.add(j); cola.push([j, curva ? u : n0]);
    }
  }
  return visto;
}

// Elige sola: si lo tocado es una tirita de una superficie redondeada, toma la superficie entera; si no, la cara plana
export function caraDe(p, i, soloPlana) {
  const r = region(p, i); if (soloPlana || r.size > 60) return r;
  const ve = vecinos(p), area = s => { let a = 0; for (const j of s) a += Math.hypot(...normalTri(p, j)) / 2; return a; }, n = unidad(normalTri(p, i)), al = new Set();
  let suma = 0, c = 0;
  for (const j of r) for (let k = 0; k < 3; k++) {
    const v = ve[3 * j + k]; if (v < 0 || r.has(v) || al.has(v) || punto(unidad(normalTri(p, v)), n) < .88) continue;
    const s = region(p, v); s.forEach(x => al.add(x)); suma += area(s); c++;
  }
  return c && area(r) < 4 * suma / c ? region(p, i, true) : r;
}

// Separa la selección en zonas continuas (un canto a 90° las divide); de cada una calcula centro, dirección, área y si es plana
export function zonas(p, sel) {
  const ve = vecinos(p), falta = new Set(sel), r = [];
  for (const s of sel) {
    if (!falta.has(s)) continue; falta.delete(s); const tris = [s];
    for (let q = 0; q < tris.length; q++) for (let k = 0; k < 3; k++) { const j = ve[3 * tris[q] + k]; if (falta.has(j) && punto(unidad(normalTri(p, j)), unidad(normalTri(p, tris[q]))) > .85) { falta.delete(j); tris.push(j); } }
    let n = [0, 0, 0], c = [0, 0, 0], area = 0;
    for (const i of tris) {
      const m = normalTri(p, i), a = Math.hypot(...m) / 2; n = suma(n, m); area += a;
      for (let k = 0; k < 3; k++) c = suma(c, vert(p.v, p.t[3 * i + k]), a / 3);
    }
    if (Math.hypot(...n) < 1e-6 * area) n = normalTri(p, s);
    n = unidad(n); c = area ? c.map(x => x / area) : vert(p.v, p.t[3 * s]);
    let desvio = 0; for (const i of tris) for (let k = 0; k < 3; k++) desvio = Math.max(desvio, Math.abs(punto(resta(vert(p.v, p.t[3 * i + k]), c), n)));
    r.push({ tris, n, c, area, plana: desvio < .06 });
  }
  return r;
}

export function ejes(n) { // u: horizontal; w: hacia arriba, mirando la cara de frente
  const w0 = Math.abs(n[2]) > .9 ? [0, 1, 0] : [0, 0, 1], u = unidad(cruz(w0, n));
  return { u, w: unidad(cruz(n, u)) };
}
const contornos = (p, tris) => { // lados del borde de una zona, encadenados
  const ve = vecinos(p), dentro = new Set(tris), sig = new Map();
  for (const i of tris) for (let k = 0; k < 3; k++) if (!dentro.has(ve[3 * i + k])) { const a = p.t[3 * i + k], l = sig.get(a), b = p.t[3 * i + (k + 1) % 3]; l ? l.push(b) : sig.set(a, [b]); }
  const r = [];
  for (const [ini, l] of sig) while (l.length) { const lazo = [ini]; let x = l.pop(); while (x !== ini && x !== undefined) { lazo.push(x); x = sig.get(x)?.pop(); } r.push(lazo); }
  return r;
};

// Cuerpos que aparecen al empujar las zonas elegidas una distancia d (negativa = hacia adentro).
// Lo plano avanza derecho; lo curvo se engrosa parejo. Las caras vecinas se empujan juntas, así no quedan esquinas huecas
export function cuerpos(p, zs, d, margen = 0) {
  if (margen) return zs.map(z => z.plana ? conMargen(p, z, d, margen) : cascara(p, [z], d)).filter(Boolean);
  const ve = vecinos(p), de = new Map(), grupos = zs.map(z => [z]); zs.forEach((z, i) => z.tris.forEach(t => de.set(t, i)));
  const donde = zs.map((_, i) => i), une = (a, b) => { a = donde[a]; b = donde[b]; if (a === b) return; grupos[a].push(...grupos[b]); grupos[b] = []; donde.forEach((x, i) => { if (x === b) donde[i] = a; }); };
  for (const [t, i] of de) for (let k = 0; k < 3; k++) { const j = de.get(ve[3 * t + k]); if (j !== undefined && j !== i) une(i, j); }
  return grupos.filter(g => g.length).flatMap(g => { try { return [cascara(p, g, d)]; } catch (e) { if (g.length < 2) throw e; return g.map(z => cascara(p, [z], d)); } });
}
function conMargen(p, z, d, margen) {
  const { u, w } = ejes(z.n), dos = contornos(p, z.tris).map(l => l.map(i => { const q = resta(vert(p.v, i), z.c); return [punto(q, u), punto(q, w)]; }));
  const a = new M.CrossSection(dos, 'Positive'), b = a.offset(margen, 'Miter', 4), alto = Math.abs(d), hundir = d > 0 ? .01 : 0, sobre = d < 0 ? .01 : 0;
  a.delete(); if (b.isEmpty()) { b.delete(); return null; }
  const e = b.extrude(alto + hundir + sobre), o = suma(z.c, z.n, d > 0 ? -hundir : -alto), f = e.transform([...u, 0, ...w, 0, ...z.n, 0, ...o, 1]);
  b.delete(); e.delete(); const r = sacar(f); f.delete(); const c = p.pintura?.[z.tris[0]]; r.pintura = c && c.length < 3 ? Array(r.t.length / 3).fill(c) : null; return r;
}
// Hacia dónde va un punto que comparten varias caras: el que deja a cada una a la distancia pedida
function esquinaDe(ns) {
  const l = []; for (const n of ns) if (!l.some(m => punto(m, n) > .9995)) l.push(n);
  if (l.length === 1) return l[0]; const [a, b, c] = l;
  if (l.length === 2) { const q = 1 + punto(a, b); if (q > .15) return suma(a, b).map(x => x / q); }
  else if (l.length === 3) { const det = punto(a, cruz(b, c)); if (Math.abs(det) > .1) return suma(suma(cruz(b, c), cruz(c, a)), cruz(a, b)).map(x => x / det); }
  const m = unidad(l.reduce((s, n) => suma(s, n), [0, 0, 0])); return m.map(x => x / Math.max(.4, Math.min(...l.map(n => punto(n, m)))));
}
function cascara(p, zs, d) {
  // cada esquina se copia por separado, así dos zonas que se tocan en un punto no quedan pegadas
  const tris = zs.flatMap(z => z.tris), zona = zs.flatMap(z => z.tris.map(() => z));
  const ve = vecinos(p), num = new Map(tris.map((i, k) => [i, k])), n = tris.length, jefe = Int32Array.from({ length: 3 * n }, (_, i) => i);
  const raiz = i => { while (jefe[i] !== i) i = jefe[i] = jefe[jefe[i]]; return i; }, borde = [];
  tris.forEach((i, k) => {
    for (let e = 0; e < 3; e++) {
      const j = num.get(ve[3 * i + e]); if (j === undefined) { borde.push([k, e]); continue; }
      const a = p.t[3 * i + e], b = p.t[3 * i + (e + 1) % 3];
      for (let f = 0; f < 3; f++) { const x = p.t[3 * tris[j] + f]; if (x === a) jefe[raiz(3 * j + f)] = raiz(3 * k + e); else if (x === b) jefe[raiz(3 * j + f)] = raiz(3 * k + (e + 1) % 3); }
    }
  });
  const id = new Map(), v = [], de = c => { const r = raiz(c); let i = id.get(r); if (i === undefined) { i = id.size; id.set(r, i); v.push(...vert(p.v, p.t[3 * tris[(c / 3) | 0] + c % 3])); } return i; };
  const base = [], T = [], pint = p.pintura && []; for (let k = 0; k < n; k++) base.push([de(3 * k), de(3 * k + 1), de(3 * k + 2)]);
  const N = id.size, V = new Float32Array(6 * N), van = Array.from({ length: N }, () => new Map()); V.set(v);
  base.forEach((e, k) => e.forEach((i, c) => { // en lo curvo, promedio de sus triángulos según el ángulo de la esquina, para que no influya cómo está triangulado
    const z = zona[k]; if (z.plana) return van[i].set(z, null); const q = [0, 1, 2].map(x => vert(v, e[(c + x) % 3])), a = Math.acos(Math.max(-1, Math.min(1, punto(unidad(resta(q[1], q[0])), unidad(resta(q[2], q[0])))))) || 0;
    const s = van[i].get(z) || [0, 0, 0, 0], m = unidad(normalTri(p, tris[k])); van[i].set(z, [s[0] + m[0] * a, s[1] + m[1] * a, s[2] + m[2] * a, s[3] + a]);
  }));
  for (let i = 0; i < N; i++) {
    const ns = [...van[i]].map(([z, s]) => { if (!s) return z.n; const l = Math.hypot(s[0], s[1], s[2]) || 1, cos = Math.max(.5, l / (s[3] || 1)) ** .5; return [s[0] / l / cos, s[1] / l / cos, s[2] / l / cos]; });
    const D = ns.length === 1 ? ns[0] : esquinaDe(ns.map(unidad)); for (let k = 0; k < 3; k++) V[3 * (N + i) + k] = v[3 * i + k] + D[k] * d;
  }
  if (zs.length > 1 || !zs[0].plana) base.forEach(([a, b, c], k) => { const q = [a, b, c].map(i => vert(V, i + N)); if (punto(cruz(resta(q[1], q[0]), resta(q[2], q[0])), normalTri(p, tris[k])) < 0) throw Error('curva'); });
  const pone = (a, b, c, cod) => { d > 0 ? T.push(a, b, c) : T.push(a, c, b); pint?.push(cod); }, cod = k => pint ? p.pintura[tris[k]] || '' : '', liso = c => c.length > 2 ? dominante(c) : c;
  base.forEach(([a, b, c], k) => { // la cara que avanza lleva su dibujo; si va hacia adentro, el triángulo se da vuelta y hay que volver a trazarlo
    let q = cod(k); if (d < 0 && q.length > 2) { const [x, y, z] = [a, b, c].map(i => vert(V, i + N)); q = repintar([x, z, y], [x, y, z], q); }
    pone(a + N, b + N, c + N, q); pone(a, c, b, '');
  });
  for (const [k, e] of borde) { const a = base[k][e], b = base[k][(e + 1) % 3], q = liso(cod(k)); pone(a, b, b + N, q); pone(a, b + N, a + N, q); }
  return { v: V, t: new Uint32Array(T), pintura: pint };
}

/* ---------- sumar, restar, cortar ---------- */
const sacar = m => { const g = m.getMesh(); return { v: g.vertProperties.slice(), t: g.triVerts.slice(), pintura: null }; };
const cuerpo = (p, id, desde) => { const m = M.Manifold.ofMesh(malla(p, id, desde)); if (m.status() !== 'NoError') { const s = m.status(); m.delete(); throw Error(s); } return m; };

// Combina a con otras piezas. op: 'suma' | 'resta' | 'comun'. La pintura de cada triángulo se conserva
export function combinar(a, otras, op) {
  const pinta = a.pintura || otras.some(o => o.pintura), id = pinta ? M.Manifold.reserveIDs(1) : undefined;
  const todas = [a, ...otras]; let desde = 0; const mapa = [];
  const ms = todas.map(p => { const m = cuerpo(p, id, pinta ? desde : 0); if (pinta) { mapa.push([desde, p]); desde += p.t.length / 3; } return m; });
  let r = op === 'suma' ? M.Manifold.union(ms) : op === 'resta' ? M.Manifold.difference(ms) : M.Manifold.intersection(ms);
  ms.forEach(m => m.delete());
  try {
    if (r.isEmpty()) throw Error('vacia');
    if (!pinta) { const o = r.asOriginal(), l = o.simplify(); r.delete(); o.delete(); r = l; } // une las caras que quedaron al ras
    const g = r.getMesh(), q = { ...a, v: g.vertProperties.slice(), t: g.triVerts.slice(), pintura: null, cerrada: true };
    if (pinta) q.pintura = heredar(q, g.faceID, mapa);
    return limpiar(q);
  } finally { r.delete(); }
}
function heredar(q, cara, mapa) {
  const r = Array(cara.length);
  for (let i = 0; i < cara.length; i++) {
    let k = mapa.length - 1; while (mapa[k][0] > cara[i]) k--;
    const o = mapa[k][1], j = cara[i] - mapa[k][0], c = o.pintura?.[j] || '';
    r[i] = sigue(q, i, o, j, c);
  }
  return r;
}
const sigue = (q, i, o, j, c) => c.length <= 2 || igual(q, i, o, j) ? c : repintar(tri(q.t, q.v, i), tri(o.t, o.v, j), c);
const igual = (a, i, b, j) => { // ¿el triángulo sigue siendo exactamente el mismo?
  for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) if (a.v[3 * a.t[3 * i + k] + c] !== b.v[3 * b.t[3 * j + k] + c]) return false;
  return true;
};
function limpiar(p) { // redondear a 32 bits puede juntar puntos: se vuelve a soldar
  const s = soldar(p.v, p.t, 1e-6); return s.t.length === p.t.length ? { ...p, v: s.v, t: s.t } : p;
}

export function extruir(p, sel, d, margen = 0) {
  const cs = cuerpos(p, zonas(p, sel), d, margen);
  if (!cs.length) throw Error('margen');
  return combinar(p, cs, d > 0 ? 'suma' : 'resta');
}

export function cortar(p, eje, pos) {
  const n = [0, 0, 0]; n[eje] = 1; const id = p.pintura ? M.Manifold.reserveIDs(1) : undefined;
  const m = cuerpo(p, id), par = m.splitByPlane(n, pos); m.delete();
  return par.map(x => {
    if (x.isEmpty()) { x.delete(); return null; }
    const g = x.getMesh(), q = { ...p, v: g.vertProperties.slice(), t: g.triVerts.slice(), pintura: null, cerrada: true }; x.delete();
    if (p.pintura) q.pintura = Array.from(g.faceID, (c, i) => sigue(q, i, p, c, p.pintura[c] || ''));
    return limpiar(q);
  });
}

export function separar(p) { // una pieza por cada cuerpo suelto
  const id = p.pintura ? M.Manifold.reserveIDs(1) : undefined, m = cuerpo(p, id), l = m.decompose(); m.delete();
  return l.map(x => { const g = x.getMesh(), q = { ...p, v: g.vertProperties.slice(), t: g.triVerts.slice(), pintura: p.pintura && [] }; if (q.pintura) q.pintura = Array.from(g.faceID, (c, i) => sigue(q, i, p, c, p.pintura[c] || '')); x.delete(); return q; });
}

/* ---------- formas para sumar o restar ---------- */
// Nacen apoyadas en z=0 y crecen hacia +z; «colocar» las lleva a la cara tocada
export function forma(tipo, o) {
  const { MF = M.Manifold, CS = M.CrossSection } = {}; let m, a, b;
  if (tipo === 'cilindro') m = MF.cylinder(o.alto, o.ancho / 2, o.ancho / 2);
  else if (tipo === 'cono') m = MF.cylinder(o.alto, o.ancho / 2, o.punta / 2);
  else if (tipo === 'hexagono') m = MF.cylinder(o.alto, o.ancho / Math.sqrt(3), o.ancho / Math.sqrt(3), 6); // ancho entre caras, como una tuerca
  else if (tipo === 'cubo') m = MF.cube([o.ancho, o.largo, o.alto], true).translate([0, 0, o.alto / 2]);
  else if (tipo === 'esfera') m = MF.sphere(o.ancho / 2);
  else if (tipo === 'ojal') { // anillo parado, con el agujero justo por fuera de la cara
    const re = o.ancho / 2, ri = o.agujero / 2; a = CS.circle(re); b = CS.circle(ri);
    m = a.subtract(b).extrude(o.grosor, 0, 0, [1, 1], true).rotate([90, 0, 0]).translate([0, 0, ri + .2]);
  } else if (tipo === 'texto') { a = new CS(o.contornos, 'NonZero'); m = a.extrude(o.alto); }
  const r = sacar(m); m.delete(); a?.delete(); b?.delete(); return r;
}
export function colocar(f, o, n, giro = 0) {
  let { u, w } = ejes(n); const c = Math.cos(giro * Math.PI / 180), s = Math.sin(giro * Math.PI / 180);
  [u, w] = [suma(u.map(x => x * c), w, s), suma(w.map(x => x * c), u, -s)];
  return transformar(f, [...u, 0, ...w, 0, ...n, 0, ...o, 1]);
}

/* ---------- llavero ---------- */
// El punto del borde más cercano a p y hacia dónde queda afuera. cont: polígonos en sentido antihorario
export function enBorde(cont, p) {
  let m = Infinity, r; for (const l of cont) for (let i = 0; i < l.length; i++) {
    const a = l[i], b = l[(i + 1) % l.length], u = [b[0] - a[0], b[1] - a[1]], L = u[0] ** 2 + u[1] ** 2 || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / L)), q = [a[0] + u[0] * t, a[1] + u[1] * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < m) { m = d; r = { l, i, q }; }
  }
  const { l, i, q } = r, n = l.length, camina = (paso, largo) => { let a = q, k = paso > 0 ? i + 1 : i; for (let v = 0; v < n; v++, k += paso) { const b = l[(k % n + n) % n], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d >= largo) return [a[0] + (b[0] - a[0]) * largo / d, a[1] + (b[1] - a[1]) * largo / d]; largo -= d; a = b; } return a; };
  const a = camina(-1, 1.5), b = camina(1, 1.5), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { p: q, n: [(b[1] - a[1]) / d, (a[0] - b[0]) / d] }; // la dirección se toma en 3 mm, así una esquina no lo tuerce
}
// zonas: [{ polis en mm, ve: si lleva relieve }]; silueta: el contorno de todas juntas; q: { forma, borde, espesor, relieve, modo, ojal: null | { ancho, agujero, afuera, p } }
export function llavero(zonas, silueta, q) {
  const CS = M.CrossSection, usados = [], T = x => (usados.push(x), x), junta = l => T(CS.union(l)), saca = m => { T(m); return { ...limpiar({ ...sacar(m) }), cerrada: true }; };
  try {
    let ya = null; const antes = T(new CS(silueta, 'Positive')), cs = zonas.map(z => { let c = T(new CS(z.polis, 'Positive')); if (ya) c = T(c.subtract(ya)); ya = ya ? junta([ya, c]) : c; return c; });
    let base, islas = 1; const afuera = c => T(new CS(c.toPolygons().filter(l => area2(l) > 0), 'Positive'));
    if (q.forma === 'contorno') { // agranda y vuelve a achicar: así se juntan las partes sueltas y no quedan rincones filosos
      islas = afuera(antes).decompose().map(T).filter(x => x.area() > .5).length;
      for (let r = 1; ; r *= 1.5) { base = afuera(T(T(antes.offset(q.borde + r, 'Round')).offset(-r, 'Round'))); if (r > 60 || base.decompose().map(T).length < 2) break; }
    } else {
      const { min, max } = antes.bounds(); let c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]; const ps = antes.toPolygons().flat(), lejos = () => ps.reduce((a, p) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); return d > a[1] ? [p, d] : a; }, [c, 0]);
      if (q.forma === 'redonda') { for (let i = 1; i < 300; i++) { const [p] = lejos(); c = [c[0] + (p[0] - c[0]) / (i + 1), c[1] + (p[1] - c[1]) / (i + 1)]; } base = T(T(CS.circle(lejos()[1] + q.borde, 180)).translate(c)); }
      else { const t = [max[0] - min[0] + 2 * q.borde, max[1] - min[1] + 2 * q.borde], r = Math.min(3, t[0] / 3, t[1] / 3); base = T(T(T(CS.square([t[0] - 2 * r, t[1] - 2 * r], true)).offset(r, 'Round', 2, 64)).translate(c)); }
    }
    base = T(base.simplify(.003)); const contorno = base.toPolygons().map(l => l.map(p => [p[0], p[1]])); let ojal = null, agujero = null, cuerpoB = base;
    if (q.ojal) {
      const { min, max } = base.bounds(), k = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2], t = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2], { ancho, agujero: hueco, afuera: x } = q.ojal; let pide;
      if (q.ojal.p) pide = [k[0] + q.ojal.p[0] * t[0], k[1] + q.ojal.p[1] * t[1]];
      else { let s = 0, m = 0; for (const l of contorno) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], w = a[0] * b[1] - b[0] * a[1]; s += w; m += (a[0] + b[0]) * w; } const cx = m / (3 * s); let y = min[1]; for (const l of contorno) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if ((a[0] - cx) * (b[0] - cx) <= 0 && a[0] !== b[0]) y = Math.max(y, a[1] + (b[1] - a[1]) * (cx - a[0]) / (b[0] - a[0])); } pide = [cx, y]; } // arriba, sobre el centro de peso: cuelga derecho
      const e = enBorde(contorno, pide), c = [e.p[0] + e.n[0] * x, e.p[1] + e.n[1] * x], disco = (r, n = 96) => T(T(CS.circle(r, n)).translate(c)), aro = junta([base, disco(ancho / 2)]);
      const curva = T(T(T(aro.offset(1.6, 'Round')).offset(-1.6, 'Round')).intersect(disco(ancho / 2 + 3.5))); // redondea el encuentro con la base, donde más se quiebra
      agujero = disco(hueco / 2); cuerpoB = T(T(junta([aro, curva]).subtract(agujero)).simplify(.003)); ojal = { c, p: [(e.p[0] - k[0]) / (t[0] || 1), (e.p[1] - k[1]) / (t[1] || 1)], k, t };
    }
    const libre = agujero && T(agujero.offset(.6, 'Round')), limpia = c => libre ? T(c.subtract(libre)) : c, sube = (c, alto, z) => saca(T(c.extrude(alto)).translate([0, 0, z])), relieves = [], con = zonas.map((_, i) => i).filter(i => zonas[i].ve).sort((a, b) => (b === q.primero) - (a === q.primero)); // en escalones, el color de la base va abajo: ahorra un cambio y el canto queda parejo
    con.forEach((i, k) => { const c = limpia(q.modo === 'escalones' ? junta(con.slice(k).map(j => cs[j])) : cs[i]); if (c.area() > .05) relieves.push({ i, ...sube(c, q.relieve, q.espesor + (q.modo === 'escalones' ? k * q.relieve : 0)) }); });
    return { base: saca(cuerpoB.extrude(q.espesor)), relieves, contorno, ojal, islas };
  } finally { usados.forEach(x => x.delete()); }
}
const area2 = l => l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

/* ---------- pincel ---------- */
// Pinta una bola de color k. «arboles» junta lo que cambió en el trazo: triángulo → nodo. Avanza por los vecinos, así no traspasa paredes finas.
// Devuelve los triángulos tocados: desde ahí sigue el paso siguiente
export function pincelada(p, arboles, zona, desde, n, k, lim, dentro) {
  const ve = vecinos(p), visto = new Set(desde), cola = [...visto], tocados = [], parte = cola.length;
  for (let q = 0; q < cola.length; q++) {
    const i = cola[q], v = tri(p.t, p.v, i); if (dentro && !dentro.has(i)) continue;
    const m = normalTri(p, i); if (q >= parte && punto(m, n) < -.25 * Math.hypot(...m)) continue; if (!zona.ve(v)) continue; tocados.push(i);
    const a = arboles.get(i) ?? arbol(p.pintura?.[i]), b = pasar(a, v, zona, k, lim); if (b !== a) arboles.set(i, b);
    for (let e = 0; e < 3; e++) { const j = ve[3 * i + e]; if (j >= 0 && !visto.has(j)) { visto.add(j); cola.push(j); } }
  }
  return tocados;
}
export function pintarZona(p, zona, k, lim) { // toda la pieza, no solo lo que se ve
  const r = new Map(); for (let i = 0; i < p.t.length / 3; i++) { const v = tri(p.t, p.v, i); if (!zona.ve(v)) continue; const a = arbol(p.pintura?.[i]), b = pasar(a, v, zona, k, lim); if (b !== a) r.set(i, b); } return r;
}
export function conPintura(p, arboles) {
  const t = Array.from(p.pintura || Array(p.t.length / 3).fill('')); for (const [i, n] of arboles) t[i] = texto(n);
  return { ...p, pintura: t.some(Boolean) ? t : null };
}
