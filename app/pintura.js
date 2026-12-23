// Pintura fina: cada triángulo guarda un árbol. Donde pasa el pincel se parte en triangulitos, igual que en Bambu Studio.
// Un nodo es un número (0 = color de la pieza, 1, 2… = filamento) o [lados partidos, lado especial, hijos].
const HEX = '0123456789ABCDEF';

/* ---------- el texto que va en el 3MF (atributo paint_color) ---------- */
// Cada letra son 4 bits y se lee de atrás para adelante
export function texto(n) {
  if (n === 0) return ''; const s = [];
  (function paso(n) {
    if (typeof n === 'number') { if (n < 3) s.push(HEX[n << 2]); else s.push('C', HEX[n - 3]); return; }
    s.push(HEX[n[1] << 2 | n[0]]); for (let q = n[0]; q >= 0; q--) paso(n[2][q]);
  })(n);
  return s.reverse().join('');
}
export const codigo = k => texto(Math.max(0, k));
export function arbol(cod) {
  if (!cod) return 0; let i = cod.length - 1; const lee = () => i >= 0 ? parseInt(cod[i--], 16) || 0 : 0;
  return (function paso(prof) {
    const x = lee(), k = x & 3, e = x >> 2; if (!k || prof > 60) return e === 3 ? lee() + 3 : e;
    const h = []; for (let q = k; q >= 0; q--) h[q] = paso(prof + 1); return [k, e % 3, h];
  })(0);
}

/* ---------- partir triángulos ---------- */
const medio = (a, b) => a.map((x, i) => (x + b[i]) / 2);
function partir(v, k, e) {
  const [a, b, c] = [v[e], v[(e + 1) % 3], v[(e + 2) % 3]];
  if (k === 1) { const m = medio(b, c); return [[a, b, m], [m, c, a]]; }
  const m = medio(a, b), l = medio(c, a); if (k === 2) return [[a, m, l], [m, b, l], [b, c, l]];
  const n = medio(b, c); return [[a, m, l], [m, b, n], [n, c, l], [m, n, l]];
}
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function division(v, lim) { // solo parte los lados largos, para que no queden astillas
  const l = [d2(v[1], v[2]), d2(v[2], v[0]), d2(v[0], v[1])], m = Math.max(...l); if (m <= lim * lim) return null;
  const s = [0, 1, 2].filter(i => l[i] > lim * lim && l[i] > .36 * m); return [s.length, s.length === 1 ? s[0] : s.length === 2 ? 3 - s[0] - s[1] : 0];
}
const juntar = (k, e, h) => typeof h[0] === 'number' && h.every(x => x === h[0]) ? h[0] : [k, e, h];

export function hojas(n, v, f) { if (typeof n === 'number') f(v[0], v[1], v[2], n); else partir(v, n[0], n[1]).forEach((t, i) => hojas(n[2][i], t, f)); }

// Pinta de color k lo que quede adentro de una zona. zona.ve(triángulo): 0 afuera, 1 adentro, 2 a medias
export function pasar(n, v, zona, k, lim) {
  if (n === k) return n; const s = zona.ve(v); if (!s) return n; if (s === 1) return k;
  let c = n; if (typeof n === 'number') { const x = division(v, lim); if (!x) return zona.tiene([0, 1, 2].map(i => (v[0][i] + v[1][i] + v[2][i]) / 3)) ? k : n; c = [x[0], x[1], Array(x[0] + 1).fill(n)]; }
  return juntar(c[0], c[1], partir(v, c[0], c[1]).map((t, i) => pasar(c[2][i], t, zona, k, lim)));
}
export const cambiarBase = (cod, k) => { const f = n => typeof n === 'number' ? n || k : [n[0], n[1], n[2].map(f)]; return texto(f(arbol(cod))); };

/* ---------- zonas ---------- */
function distancia2(p, [a, b, c]) { // del punto al triángulo
  const r = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], P = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], q = (s, t) => d2(p, [0, 1, 2].map(i => a[i] + s * ab[i] + t * ac[i]));
  const ab = r(b, a), ac = r(c, a), ap = r(p, a), d1 = P(ab, ap), e1 = P(ac, ap); if (d1 <= 0 && e1 <= 0) return d2(p, a);
  const bp = r(p, b), d3 = P(ab, bp), d4 = P(ac, bp); if (d3 >= 0 && d4 <= d3) return d2(p, b); const vc = d1 * d4 - d3 * e1; if (vc <= 0 && d1 >= 0 && d3 <= 0) return q(d1 / (d1 - d3), 0);
  const cp = r(p, c), d5 = P(ab, cp), d6 = P(ac, cp); if (d6 >= 0 && d5 <= d6) return d2(p, c); const vb = d5 * e1 - d1 * d6; if (vb <= 0 && e1 >= 0 && d6 <= 0) return q(0, e1 / (e1 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return q(1 - w, w); } const s = va + vb + vc; return s ? q(vb / s, vc / s) : d2(p, a);
}
export const bola = (c, r) => ({ ve: v => v.every(p => d2(p, c) <= r * r) ? 1 : distancia2(c, v) > r * r ? 0 : 2, tiene: p => d2(p, c) <= r * r });
export const franja = (a, b) => ({ ve: v => { const z = [v[0][2], v[1][2], v[2][2]], m = Math.min(...z), M = Math.max(...z); return m >= a - 1e-4 && M <= b + 1e-4 ? 1 : M <= a || m >= b ? 0 : 2; }, tiene: p => p[2] >= a && p[2] <= b });

/* ---------- pasar la pintura a otro triángulo ---------- */
// Cuando un corte o un agujero cambia los triángulos, el dibujo se vuelve a trazar sobre los nuevos
const toca = (A, B) => { // ¿se pisan dos triángulos en el plano? (rozarse en un borde no cuenta)
  for (const [p, q] of [[A, B], [B, A]]) for (let i = 0; i < 3; i++) {
    const a = p[i], b = p[(i + 1) % 3], c = p[(i + 2) % 3], f = x => (b[3] - a[3]) * (x[4] - a[4]) - (b[4] - a[4]) * (x[3] - a[3]), s = f(c); if (q.every(x => f(x) * s <= 1e-9 * Math.abs(s))) return false;
  } return true;
};
export function repintar(nuevo, viejo, cod, lim = .4) {
  const [a, b, c] = viejo, r = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], P = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const u = r(b, a), w = r(c, a), uu = P(u, u), uw = P(u, w), ww = P(w, w), det = uu * ww - uw * uw; if (!det) return '';
  const v = nuevo.map(p => { const q = r(p, a), x = P(q, u), y = P(q, w); return [...p, (ww * x - uw * y) / det, (uu * y - uw * x) / det]; }); // x, y, z y su lugar dentro del triángulo viejo
  const paso = (v, l) => {
    const queda = []; let color = -1, varios = false; const tam = d2(v[0], v[1]) + d2(v[1], v[2]) + d2(v[2], v[0]);
    for (const pila = l.slice(); pila.length;) {
      const x = pila.pop(); if (!toca(v, x.v)) continue;
      if (typeof x.n === 'number') { if (color < 0) color = x.n; else if (color !== x.n) varios = true; queda.push(x); }
      else if (x.t > tam || !varios) partir(x.v, x.n[0], x.n[1]).forEach((y, i) => pila.push({ v: y, n: x.n[2][i], t: x.t / 4 })); else queda.push(x), varios = true;
    }
    if (!varios) return Math.max(0, color); const d = division(v, lim);
    if (!d) { const m = [0, 1, 2, 3, 4].map(i => (v[0][i] + v[1][i] + v[2][i]) / 3), e = .02, chico = v.map(p => p.map((x, i) => m[i] + (x - m[i]) * e)); let k = 0; const ver = x => { if (!toca(chico, x.v)) return false; if (typeof x.n === 'number') { k = x.n; return true; } return partir(x.v, x.n[0], x.n[1]).some((y, i) => ver({ v: y, n: x.n[2][i] })); }; queda.some(ver); return k; }
    return juntar(d[0], d[1], partir(v, d[0], d[1]).map(t => paso(t, queda)));
  };
  return texto(paso(v, [{ v: [[...a, 0, 0], [...b, 1, 0], [...c, 0, 1]], n: arbol(cod), t: d2(a, b) + d2(b, c) + d2(c, a) }]));
}
export function dominante(cod) { // el color que más ocupa
  const s = {}; hojas(arbol(cod), [[0, 0, 0], [1, 0, 0], [0, 1, 0]], (a, b, c, k) => s[k] = (s[k] || 0) + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])));
  return codigo(+Object.entries(s).sort((x, y) => y[1] - x[1])[0][0]);
}
