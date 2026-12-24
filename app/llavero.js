// De una imagen a zonas de color con bordes limpios. Acá no hay nada en 3D: eso lo arma malla.js.
// Una imagen es { w, h, d } con d en RGBA. Una zona es la parte de la imagen que va con un mismo filamento.

/* ---------- colores ---------- */
// En Lab, la distancia entre dos colores se parece a la diferencia que ve el ojo
function lab(r, g, b) {
  const l = [r, g, b].map(x => (x /= 255) > .04045 ? ((x + .055) / 1.055) ** 2.4 : x / 12.92), f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((.4124 * l[0] + .3576 * l[1] + .1805 * l[2]) / .95047), y = f(.2126 * l[0] + .7152 * l[1] + .0722 * l[2]), z = f((.0193 * l[0] + .1192 * l[1] + .9505 * l[2]) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const deHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), aHex = c => '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const distintos = (a, b) => dist(lab(...deHex(a)), lab(...deHex(b)));
export const luz = h => { const [r, g, b] = deHex(h); return r * .3 + g * .59 + b * .11; };
export function nombreColor(h) {
  const [r, g, b] = deHex(h).map(x => x / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (M < .24) return 'Negro'; if (d < .1 || d / M < .2) return M > .82 ? 'Blanco' : 'Gris';
  const t = (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  if (t < 48 && t > 12 && M < .66) return 'Marrón'; if (t >= 18 && t < 62 && d / M < .45) return 'Beige'; if (d / M < .45 && M > .75 && (t > 300 || t < 18)) return 'Rosa';
  return ['Rojo', 'Naranja', 'Amarillo', 'Verde', 'Celeste', 'Azul', 'Violeta', 'Rosa', 'Rojo'][[14, 40, 68, 165, 200, 255, 290, 342, 361].findIndex(x => t < x)];
}
let tabla; const LAB = () => tabla ||= Array.from({ length: 32768 }, (_, i) => lab((i >> 10) * 8 + 4, (i >> 5 & 31) * 8 + 4, (i & 31) * 8 + 4)); // 32 niveles por canal alcanzan para comparar

// Junta los colores parecidos hasta que quedan k. pesos: cuántos píxeles hay de cada color de la tabla
function paleta(pesos, k) {
  const T = LAB(), l = []; let total = 0; pesos.forEach((c, i) => { if (c) { l.push([i, c]); total += c; } }); if (!l.length) return [];
  const auto = !k; k ||= 4; const cs = [T[l.reduce((a, b) => b[1] > a[1] ? b : a)[0]]];
  while (cs.length < k) { let m = 0, q = null; for (const [i, c] of l) { const d = Math.min(...cs.map(x => dist(T[i], x))), v = d * d * c ** .6; if (d > 6 && v > m) { m = v; q = i; } } if (q === null) break; cs.push(T[q]); }
  let g; const reparte = () => { g = cs.map(() => []); for (const x of l) { let m = Infinity, q = 0; cs.forEach((c, j) => { const d = dist(T[x[0]], c); if (d < m) { m = d; q = j; } }); g[q].push(x); } };
  const suma = a => a.reduce((s, x) => s + x[1], 0);
  for (let v = 0; v < 12; v++) { reparte(); g.forEach((a, j) => { const s = suma(a); if (s) cs[j] = [0, 1, 2].map(c => a.reduce((t, [i, p]) => t + T[i][c] * p, 0) / s); }); }
  if (auto) for (; cs.length > 1; reparte()) { // sin cantidad pedida: afuera los casi iguales y los que casi no se ven
    let m = Infinity, par; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const d = dist(cs[i], cs[j]); if (d < m) { m = d; par = [i, j]; } }
    const chico = g.findIndex(a => suma(a) < total * .008); if (chico >= 0) cs.splice(chico, 1); else if (m < 22) cs.splice(suma(g[par[0]]) < suma(g[par[1]]) ? par[0] : par[1], 1); else break;
  }
  return g.filter(a => a.length).map(a => { // el color que más se repite, no el promedio, que sale apagado
    return { n: suma(a), l: T[a.reduce((x, y) => y[1] > x[1] ? y : x)[0]] };
  }).sort((a, b) => b.n - a.n);
}

/* ---------- leer la imagen ---------- */
// Un píxel del borde es una mezcla: 70 % verde y 30 % blanco quiere decir que el borde pasa a 0,7 del píxel. Por eso cada color
// guarda cuánto tiene cada píxel (de 0 a 1) en lugar de un sí o no: así el borde se ubica con precisión y los trazos finos no se pierden.
const FINO = 900; // píxeles del lado más largo con los que se trabaja
const cerrar = (x, a, b) => Math.max(a, Math.min(b, x));
function filtro(a, w, h, k) { // promedio con los vecinos: k son los pesos desde el centro hacia afuera
  const b = new Float32Array(a.length), r = k.length - 1;
  const pasa = (de, a2, n, m, s, t) => { for (let j = 0; j < m; j++) for (let i = 0, o = j * t; i < n; i++) { let x = k[0] * de[o + i * s]; for (let q = 1; q <= r; q++) x += k[q] * (de[o + Math.max(0, i - q) * s] + de[o + Math.min(n - 1, i + q) * s]); a2[o + i * s] = x; } };
  pasa(a, b, w, h, 1, w); const c = new Float32Array(a.length); pasa(b, c, h, w, w, 1); return c;
}
const campana = s => { const r = Math.ceil(2.6 * s), k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-i * i / (2 * s * s))), t = k[0] + 2 * k.slice(1).reduce((a, x) => a + x, 0); return k.map(x => x / t); };
function agrandar(a, w, h, W, H) { // interpolación cúbica
  const pesos = (n, N) => { const r = [new Int32Array(4 * N), new Float32Array(4 * N)], e = n / N; for (let i = 0; i < N; i++) { const x = (i + .5) * e - .5, f = Math.floor(x), t = x - f; [-.5 * t + t * t - .5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, .5 * t + 2 * t * t - 1.5 * t ** 3, -.5 * t * t + .5 * t ** 3].forEach((p, k) => { r[0][4 * i + k] = cerrar(f - 1 + k, 0, n - 1); r[1][4 * i + k] = p; }); } return r; };
  const [ix, px] = pesos(w, W), [iy, py] = pesos(h, H), b = new Float32Array(W * h), c = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const q = 4 * x, o = y * w; b[y * W + x] = a[o + ix[q]] * px[q] + a[o + ix[q + 1]] * px[q + 1] + a[o + ix[q + 2]] * px[q + 2] + a[o + ix[q + 3]] * px[q + 3]; }
  for (let y = 0; y < H; y++) { const q = 4 * y, [a0, a1, a2, a3] = [0, 1, 2, 3].map(k => iy[q + k] * W), [p0, p1, p2, p3] = [0, 1, 2, 3].map(k => py[q + k]); for (let x = 0, o = y * W; x < W; x++) c[o + x] = b[a0 + x] * p0 + b[a1 + x] * p1 + b[a2 + x] * p2 + b[a3 + x] * p3; }
  return c;
}
// q: { fondo: 'afuera' | 'todo' | 'dejar', tol: cuánto puede variar el fondo, n: cantidad de colores (0: sola) }
// Devuelve los colores y, para cada uno, cuánto tiene cada píxel de la imagen agrandada. El 0 es el fondo
export function separarColores({ w, h, d }, { fondo = 'afuera', tol = 18, n = 0 } = {}) {
  const N = w * h, T = LAB(), c = new Uint16Array(N), va = new Uint8Array(N).fill(1); let claros = 0, parejo = 1, F = null; // parejo: qué parte de la orilla es del color del fondo
  for (let i = 0; i < N; i++) { c[i] = d[4 * i] >> 3 << 10 | d[4 * i + 1] >> 3 << 5 | d[4 * i + 2] >> 3; if (d[4 * i + 3] < 128) { va[i] = 0; claros++; } }
  const transparente = claros > N * .01;
  if (!transparente) { // el fondo es el color que más se repite en el borde de la imagen
    const orilla = []; for (let x = 0; x < w; x++) orilla.push(x, x + (h - 1) * w); for (let y = 0; y < h; y++) orilla.push(y * w, y * w + w - 1);
    const p = new Map(); for (const i of orilla) p.set(c[i], (p.get(c[i]) || 0) + 1); const top = T[[...p].reduce((a, b) => b[1] > a[1] ? b : a)[0]], s = [0, 0, 0, 0];
    for (const i of orilla) if (dist(T[c[i]], top) < 10) { for (let k = 0; k < 3; k++) s[k] += d[4 * i + k]; s[3]++; } parejo = s[3] / orilla.length;
    if (fondo !== 'dejar') {
      F = s.slice(0, 3).map(x => x / s[3]); const l = lab(...F), es = Uint8Array.from(T, x => dist(x, l) < tol ? 1 : 0), cola = [], saca = i => { if (va[i] && es[c[i]]) { va[i] = 0; cola.push(i); } };
      if (fondo === 'todo') { for (let i = 0; i < N; i++) if (es[c[i]]) va[i] = 0; } else { orilla.forEach(saca); while (cola.length) { const i = cola.pop(), x = i % w; if (x) saca(i - 1); if (x < w - 1) saca(i + 1); if (i >= w) saca(i - w); if (i < N - w) saca(i + w); } }
    }
  }
  const pesos = new Float64Array(32768), liso = new Uint8Array(N); let hay = 0, planos = 0; // el color se decide en lo liso: en los bordes hay mezclas que no son de nadie
  for (let i = 0; i < N; i++) { const j = 4 * i; liso[i] = [4, -4, 4 * w, -4 * w].every(k => j + k < 0 || j + k >= 4 * N || Math.abs(d[j] - d[j + k]) + Math.abs(d[j + 1] - d[j + k + 1]) + Math.abs(d[j + 2] - d[j + k + 2]) + Math.abs(d[j + 3] - d[j + k + 3]) < 36) ? 1 : 0; if (va[i]) { hay++; if (liso[i]) { pesos[c[i]]++; planos++; } } }
  if (hay < N * .002) return { colores: [], transparente, parejo, vacia: true }; if (planos < hay * .05) for (let i = 0; i < N; i++) if (va[i] && !liso[i]) pesos[c[i]]++;
  const pal = paleta(pesos, n), K = pal.length, sumas = pal.map(() => [0, 0, 0, 0]), cual = Uint8Array.from(T, x => { let m = Infinity, q = 0; pal.forEach((p, k) => { const e = dist(x, p.l); if (e < m) { m = e; q = k + 1; } }); return q; });
  for (let i = 0; i < N; i++) if (va[i] && dist(T[c[i]], pal[cual[c[i]] - 1].l) < 9) { const q = sumas[cual[c[i]] - 1]; for (let j = 0; j < 3; j++) q[j] += d[4 * i + j]; q[3]++; }
  const rgb = [F, ...sumas.map((q, k) => q[3] ? q.slice(0, 3).map(x => x / q[3]) : null)], colores = rgb.slice(1).map((x, k) => x ? aHex(x) : '#808080'), igual = F ? rgb.findIndex((x, k) => k && x && dist(lab(...x), lab(...F)) < 14) : -1; // igual: el color del dibujo que coincide con el del fondo
  const cerca = new Uint8Array(N), clase = i => va[i] ? cual[c[i]] : igual > 0 ? igual : 0; for (let i = 0; i < N; i++) if (liso[i] || !va[i]) cerca[i] = 1 << clase(i); // qué colores lisos hay alrededor de cada píxel
  for (let v = 0; v < 2; v++) for (const [s, m] of [[1, w], [w, h]]) { const b = cerca.slice(); for (let i = 0; i < N; i++) { const x = s === 1 ? i % w : i / w | 0; if (x) cerca[i] |= b[i - s]; if (x < m - 1) cerca[i] |= b[i + s]; } }
  const M = Array.from({ length: K + 1 }, () => new Float32Array(N)), clases = rgb.flatMap((x, k) => x && !(k === 0 && igual > 0) ? [k] : []), pares = clases.flatMap((a, i) => clases.slice(i + 1).map(b => { const u = rgb[b].map((x, k) => x - rgb[a][k]); return { a, b, A: rgb[a], u, l: u[0] ** 2 + u[1] ** 2 + u[2] ** 2 }; }));
  for (let i = 0; i < N; i++) {
    const al = transparente ? d[4 * i + 3] / 255 : 1; if (transparente) M[0][i] = 1 - al; if (al < .02) continue;
    if (!transparente && !va[i] || liso[i] || !pares.length) { M[clase(i)][i] = transparente && !va[i] ? 0 : al; if (transparente && !va[i]) M[cual[c[i]]][i] = al; continue; }
    let m = Infinity, q, t0 = 0; for (const p of pares) { // entre qué dos colores está la mezcla, prefiriendo los que tiene al lado
      const v = [d[4 * i] - p.A[0], d[4 * i + 1] - p.A[1], d[4 * i + 2] - p.A[2]], t = cerrar((v[0] * p.u[0] + v[1] * p.u[1] + v[2] * p.u[2]) / p.l, 0, 1), e = Math.hypot(v[0] - t * p.u[0], v[1] - t * p.u[1], v[2] - t * p.u[2]) + (cerca[i] >> p.a & 1 ? 0 : 14 * (1 - t) + 4) + (cerca[i] >> p.b & 1 ? 0 : 14 * t + 4); if (e < m) { m = e; q = p; t0 = t; } }
    M[q.a][i] += al * (1 - t0); M[q.b][i] += al * t0;
  }
  const S = FINO / Math.max(w, h), W = Math.round(w * S), H = Math.round(h * S), k = [.4, .24, .06]; // enfocar: un trazo de un píxel llega a su color pleno, y un borde queda donde estaba
  const G = M.map((a, j) => { if (!clases.includes(j) && !(transparente && !j)) return null; const b = filtro(a, w, h, k); for (let i = 0; i < N; i++) b[i] = a[i] + 1.3 * (a[i] - b[i]); return agrandar(b, w, h, W, H); });
  return { w: W, h: H, S, G, igual, fondo: transparente ? 'afuera' : fondo, colores, transparente, parejo, vacia: false };
}

/* ---------- zonas ---------- */
// Distancia de cada píxel al más cercano que cumple. Primero por columnas y después por filas (Felzenszwalb y Huttenlocher)
function distancia(es, w, h) {
  const g = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1), INF = 1e9;
  for (let x = 0; x < w; x++) { let a = INF; for (let y = 0, i = x; y < h; y++, i += w) { a = es[i] ? 0 : a + 1; g[i] = a; } a = INF; for (let y = h - 1, i = x + (h - 1) * w; y >= 0; y--, i -= w) { a = es[i] ? 0 : a + 1; if (a < g[i]) g[i] = a; } }
  for (let y = 0, o = 0; y < h; y++, o += w) {
    let k = -1; for (let q = 0; q < w; q++) { const a = g[o + q]; if (a >= 1e8) continue; f[q] = a * a; let s = -INF; while (k >= 0) { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p)); if (s > z[k]) break; k--; } if (k < 0) s = -INF; v[++k] = q; z[k] = s; z[k + 1] = INF; }
    if (k < 0) { g.fill(INF, o, o + w); continue; } for (let q = 0, j = 0; q < w; q++) { while (z[j + 1] < q) j++; g[o + q] = Math.sqrt((q - v[j]) ** 2 + f[v[j]]); }
  }
  return g;
}
// q: { suave: 0 a 10, mide: lado más largo en mm, fino: engrosar lo que no llega al ancho de la boquilla }
// Devuelve por color sus polígonos, con y hacia arriba y centrados en 0,0. finos: cuántos milímetros de trazo hubo que engrosar
export function zonas({ w, h, S, G, igual, fondo, colores }, { suave = 2, mide = 50, fino = true } = {}) {
  const N = w * h, K = colores.length, k = campana(Math.max(.6, .16 * suave * S)), F = G.map(a => a && filtro(a, w, h, k)), F0 = F[0]; let z = new Uint8Array(N);
  const cuales = F.flatMap((a, i) => a ? [i] : []); for (let i = 0; i < N; i++) { let m = -Infinity; for (const j of cuales) if (F[j][i] > m) { m = F[j][i]; z[i] = j; } }
  if (igual > 0 || !F0) F[0] = igual > 0 ? F[igual].slice() : new Float32Array(N);
  if (igual > 0) { // el fondo y una parte del dibujo son del mismo color: es fondo lo que llega hasta la orilla
    if (fondo === 'todo') { for (let i = 0; i < N; i++) if (z[i] === igual) z[i] = 0; }
    else { const cola = [], va = i => { if (z[i] === igual) { z[i] = 0; cola.push(i); } }; for (let x = 0; x < w; x++) { va(x); va(N - 1 - x); } for (let y = 0; y < h; y++) { va(y * w); va(y * w + w - 1); } while (cola.length) { const i = cola.pop(), x = i % w; if (x) va(i - 1); if (x < w - 1) va(i + 1); if (i >= w) va(i - w); if (i < N - w) va(i + w); } }
  }
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < N; i++) if (z[i]) { const x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 <= x0) return { vacia: true };
  const mm = mide / Math.max(x1 - x0 + 1, y1 - y0 + 1), minimo = ((.16 + .09 * suave) / mm) ** 2; // las manchas más chicas que esto pasan al color que las rodea
  for (let v = 0; v < 2; v++) {
    const visto = new Uint8Array(N); for (let i = 0; i < N; i++) if (!visto[i]) {
      const c = z[i], l = [i], al = new Uint32Array(K + 1); visto[i] = 1; for (let a = 0; a < l.length; a++) { const j = l[a], x = j % w, va = m => { if (z[m] !== c) al[z[m]]++; else if (!visto[m]) { visto[m] = 1; l.push(m); } }; if (x) va(j - 1); if (x < w - 1) va(j + 1); if (j >= w) va(j - w); if (j < N - w) va(j + w); }
      if (l.length < minimo && al.some(Boolean)) { const m = al.indexOf(Math.max(...al)); for (const j of l) z[j] = m; }
    }
  }
  const finos = fino ? engrosar(z, F, w, h, K, .225 / mm) * mm : 0;
  return { ...trazar(z, F, w, h, colores), finos };
}
// Un trazo más fino que la boquilla (0,4 mm) no se imprime. Se busca su línea del medio y se lo lleva a 0,45 mm, sin tocar lo grueso
function engrosar(z, F, w, h, K, r) {
  const N = w * h, de = z.slice(), flacos = [], finos = new Uint8Array(N); let largo = 0; const rumbo = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8) * r, Math.sin(k * Math.PI / 8) * r]), cerca = []; for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) if (x * x + y * y <= .8 * r * r) cerca.push(y * w + x);
  for (let c = 1; c <= K; c++) {
    if (!de.includes(c)) continue; const D = distancia(Uint8Array.from(de, x => x !== c ? 1 : 0), w, h), A = distancia(Uint8Array.from(D, x => x > r ? 1 : 0), w, h), m = new Uint8Array(N); let hay = 0; // D: distancia al borde; A: distancia al corazón de lo grueso
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, d = D[i]; if (de[i] !== c || A[i] < 1.2 * r || ![1, w, w + 1, w - 1].some(s => d >= D[i - s] && d >= D[i + s] && (d > D[i - s] || d > D[i + s]))) continue;
      if (cerca.some(s => D[i + s] > d + .8 && de[i + s] === c)) continue; // no es el medio: hay un lugar más ancho al lado
      const v = rumbo.map(([a, b]) => { const p = Math.round(x + a), q = Math.round(y + b); return p >= 0 && q >= 0 && p < w && q < h && de[q * w + p] === c; }); // tiene que seguir para los dos lados: así una punta o una esquina no crece
      if (v.some((s, k) => s && [6, 7, 8, 9, 10].some(j => v[(k + j) % 16]))) { m[i] = 1; hay++; }
    }
    largo += hay; if (hay) { const E = filtro(distancia(m, w, h), w, h, campana(1.3)); flacos.push([c, E]); for (let i = 0; i < N; i++) if (de[i] === c && E[i] < D[i] + 2) finos[i] = 1; }
  }
  for (const [c, E] of flacos) for (let i = 0; i < N; i++) if (E[i] < r + 2 && (de[i] === c || !finos[i])) { // lo fino de otro color no se pisa
    const x = .5 + (r - E[i]) * .5; for (let j = 0; j <= K; j++) if (F[j]) F[j][i] = j === c ? Math.max(F[j][i], Math.min(1, x)) : Math.min(F[j][i], Math.max(0, 1 - x)); if (x > .5) z[i] = c;
  }
  return largo;
}

/* ---------- bordes ---------- */
// Los bordes se cortan en tramos entre los puntos donde se juntan tres zonas. Cada tramo se dibuja una sola vez y lo usan
// las dos zonas que separa: por eso encajan justo.
function trazar(z, F, w, h, colores) {
  const L = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : z[y * w + x], W = w + 1, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const izq = (x, y, d) => d === 0 ? L(x, y - 1) : d === 1 ? L(x, y) : d === 2 ? L(x - 1, y) : L(x - 1, y - 1), der = (x, y, d) => d === 0 ? L(x, y) : d === 1 ? L(x - 1, y) : d === 2 ? L(x - 1, y - 1) : L(x, y - 1);
  const sale = new Uint8Array(W * (h + 1)), hecho = new Uint8Array(W * (h + 1));
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { let m = 0; for (let d = 0; d < 4; d++) if (izq(x, y, d) !== der(x, y, d)) m |= 1 << d; sale[y * W + x] = m; }
  const paso = (x, y, d) => { // el punto exacto donde un color le gana al otro, entre los centros de los dos píxeles
    if (d > 1) { x += DX[d]; y += DY[d]; d -= 2; } const [ax, ay, bx, by] = d === 0 ? [x, y - 1, x, y] : [x - 1, y, x, y], A = L(ax, ay), B = L(bx, by); let t = .5;
    if (ax >= 0 && ay >= 0 && bx < w && by < h) { const i = ay * w + ax, j = by * w + bx, a = F[A][i] - F[B][i], b = F[A][j] - F[B][j]; if (a > 0 && b < 0) t = cerrar(a / (a - b), .02, .98); } return [ax + .5 + t * (bx - ax), ay + .5 + t * (by - ay)];
  };
  const cuantos = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3), tramos = [], nudos = new Map(), nudo = v => { if (!nudos.has(v)) { const x = v % W, y = v / W | 0, l = [0, 1, 2, 3].filter(d => sale[v] >> d & 1).map(d => paso(x, y, d)); nudos.set(v, [0, 1].map(k => l.reduce((s, p) => s + p[k], 0) / l.length)); } return nudos.get(v); };
  const seguir = (x, y, d) => {
    const ini = y * W + x, A = izq(x, y, d), B = der(x, y, d), p = []; let v;
    for (; ;) { hecho[y * W + x] |= 1 << d; p.push(paso(x, y, d)); x += DX[d]; y += DY[d]; v = y * W + x; const atras = (d + 2) % 4; hecho[v] |= 1 << atras; if (v === ini || cuantos(sale[v]) > 2) break; d = [0, 1, 2, 3].find(k => k !== atras && sale[v] >> k & 1); }
    const cerrado = v === ini && cuantos(sale[ini]) === 2; tramos.push({ A, B, p: afinar(cerrado ? p : [nudo(ini), ...p, nudo(v)], cerrado), de: ini, a: v });
  };
  for (const n of [true, false]) for (let v = 0; v < sale.length; v++) if (sale[v] && n === cuantos(sale[v]) > 2) for (let d = 0; d < 4; d++) if (sale[v] >> d & 1 && !(hecho[v] >> d & 1)) seguir(v % W, v / W | 0, d);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const t of tramos) for (const [x, y] of t.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = colores.map(() => []), todo = [];
  const unir = (cuales, destino) => { // encadena los tramos hasta volver al principio
    const desde = new Map(); for (const t of cuales) (desde.get(t.de) || desde.set(t.de, []).get(t.de)).push(t);
    for (const t of cuales) if (!t.usado) { const p = []; for (let u = t; u && !u.usado; u = desde.get(u.a)?.find(k => !k.usado)) { u.usado = true; for (let i = 0; i < u.p.length - 1; i++) p.push([u.p[i][0] - cx, cy - u.p[i][1]]); } if (p.length > 2) destino.push(p); }
  };
  const lado = es => tramos.flatMap(t => es(t.A) === es(t.B) ? [] : [es(t.A) ? { ...t, usado: false } : { p: t.p.slice().reverse(), de: t.a, a: t.de }]);
  colores.forEach((_, k) => unir(lado(x => x === k + 1), r[k])); unir(lado(x => x > 0), todo);
  const orilla = colores.map((_, k) => tramos.reduce((s, t) => s + (t.A * t.B === 0 && t.A + t.B === k + 1 ? t.p.reduce((a, q, i) => i ? a + Math.hypot(q[0] - t.p[i - 1][0], q[1] - t.p[i - 1][1]) : 0, 0) : 0), 0)); // cuánto del contorno es de cada color
  return { colores, zonas: r, todo, ancho: x1 - x0, alto: y1 - y0, orilla };
}
function afinar(p, cerrado) { // alisa sin achicar el dibujo y saca los puntos que no aportan
  const n = p.length; if (n > 3) for (const k of [.5, -.52, .5, -.52]) p = p.map((q, i) => !cerrado && (i === 0 || i === n - 1) ? q : [0, 1].map(c => q[c] + k * ((p[(i + n - 1) % n][c] + p[(i + 1) % n][c]) / 2 - q[c])));
  if (cerrado) p = [...p, p[0]]; const queda = new Uint8Array(p.length), pila = []; queda[0] = queda[p.length - 1] = 1;
  if (cerrado) { let m = 0, j = 0; p.forEach((q, i) => { const d = (q[0] - p[0][0]) ** 2 + (q[1] - p[0][1]) ** 2; if (d > m) { m = d; j = i; } }); queda[j] = 1; pila.push([0, j], [j, p.length - 1]); } else pila.push([0, p.length - 1]);
  while (pila.length) { const [a, b] = pila.pop(); let m = .12, j = -1; const [ux, uy] = [p[b][0] - p[a][0], p[b][1] - p[a][1]], l = Math.hypot(ux, uy); for (let i = a + 1; i < b; i++) { const d = l < 1e-3 ? Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]) : Math.abs((p[i][0] - p[a][0]) * uy - (p[i][1] - p[a][1]) * ux) / l; if (d > m) { m = d; j = i; } } if (j > 0) { queda[j] = 1; pila.push([a, j], [j, b]); } }
  return p.filter((_, i) => queda[i]);
}
