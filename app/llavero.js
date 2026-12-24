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
  const orla = i => !liso[i] && [1, -1, w, -w, w + 1, w - 1, -w - 1, 1 - w].some(k => va[i + k]); // un píxel apenas teñido, al lado del dibujo, todavía es parte del borde
  for (let i = 0; i < N; i++) {
    const al = transparente ? d[4 * i + 3] / 255 : 1; if (transparente) M[0][i] = 1 - al; if (al < .02) continue;
    if (!transparente && !va[i] && !orla(i) || liso[i] || !pares.length) { M[clase(i)][i] = transparente && !va[i] ? 0 : al; if (transparente && !va[i]) M[cual[c[i]]][i] = al; continue; }
    let m = Infinity, q, t0 = 0; for (const p of pares) { // entre qué dos colores está la mezcla, prefiriendo los que tiene al lado
      const v = [d[4 * i] - p.A[0], d[4 * i + 1] - p.A[1], d[4 * i + 2] - p.A[2]], t = cerrar((v[0] * p.u[0] + v[1] * p.u[1] + v[2] * p.u[2]) / p.l, 0, 1), e = Math.hypot(v[0] - t * p.u[0], v[1] - t * p.u[1], v[2] - t * p.u[2]) + (cerca[i] >> p.a & 1 ? 0 : 14 * (1 - t) + 4) + (cerca[i] >> p.b & 1 ? 0 : 14 * t + 4); if (e < m) { m = e; q = p; t0 = t; } }
    M[q.a][i] += al * (1 - t0); M[q.b][i] += al * t0;
  }
  const S = FINO / Math.max(w, h), W = Math.round(w * S), H = Math.round(h * S), k = [.4, .24, .06]; // enfocar: un trazo de un píxel llega a su color pleno, y un borde queda donde estaba
  const G = M.map((a, j) => { if (!clases.includes(j) && !(transparente && !j)) return null; const b = filtro(a, w, h, k); for (let i = 0; i < N; i++) b[i] = a[i] + .4 * (a[i] - b[i]); return agrandar(b, w, h, W, H); });
  return { w: W, h: H, S, G, igual, fondo: transparente ? 'afuera' : fondo, colores, transparente, parejo, vacia: false };
}

/* ---------- zonas ---------- */
// q: { suave: 0 a 10, mide: lado más largo en mm, fino: engrosar lo que no llega al ancho de la boquilla }
// Devuelve por color sus polígonos, con y hacia arriba y centrados en 0,0. finos: cuántos milímetros de trazo hubo que engrosar
export function zonas({ w, h, S, G, igual, fondo, colores }, { suave = 2, mide = 50, fino = true } = {}) {
  const N = w * h, K = colores.length, k = campana((.4 + .04 * suave) * S), F = G.map(a => a && filtro(a, w, h, k)), F0 = F[0]; let z = new Uint8Array(N);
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
  return trazar(z, F, w, h, colores, { S, tol: (.36 + .05 * suave) * S, ancho: fino ? .42 / mm : 0, mm });
}
/* ---------- bordes ---------- */
// Los bordes se cortan en tramos entre los puntos donde se juntan tres zonas. Cada tramo se dibuja una sola vez y lo usan
// las dos zonas que separa: por eso encajan justo.
function trazar(z, F, w, h, colores, q) {
  const L = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : z[y * w + x], W = w + 1, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const izq = (x, y, d) => d === 0 ? L(x, y - 1) : d === 1 ? L(x, y) : d === 2 ? L(x - 1, y) : L(x - 1, y - 1), der = (x, y, d) => d === 0 ? L(x, y) : d === 1 ? L(x - 1, y) : d === 2 ? L(x - 1, y - 1) : L(x, y - 1);
  const sale = new Uint8Array(W * (h + 1)), hecho = new Uint8Array(W * (h + 1));
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { let m = 0; for (let d = 0; d < 4; d++) if (izq(x, y, d) !== der(x, y, d)) m |= 1 << d; sale[y * W + x] = m; }
  const paso = (x, y, d) => { // el punto exacto donde un color le gana al otro, entre los centros de los dos píxeles
    if (d > 1) { x += DX[d]; y += DY[d]; d -= 2; } const [ax, ay, bx, by] = d === 0 ? [x, y - 1, x, y] : [x - 1, y, x, y], A = L(ax, ay), B = L(bx, by); let t = .5;
    if (ax >= 0 && ay >= 0 && bx < w && by < h) { const i = ay * w + ax, j = by * w + bx, a = F[A][i] - F[B][i], b = F[A][j] - F[B][j]; if (a > 0 && b < 0) t = cerrar(a / (a - b), .02, .98); } return [ax + .5 + t * (bx - ax), ay + .5 + t * (by - ay)];
  };
  // Cuánto le falta al trazo del color c para llegar al ancho pedido, medido de este borde al de enfrente. La mitad la pone cada lado
  let finos = 0; const val = (c, x, y) => { x = cerrar(x - .5, 0, w - 1.001); y = cerrar(y - .5, 0, h - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * w + i, g = o => { let m = -9; for (let k = 0; k < F.length; k++) if (F[k] && k !== c && F[k][o] > m && !(k * c === 0 && F[k][o] === F[c][o])) m = F[k][o]; return F[c][o] - m; }; return (g(o) * (1 - u) + g(o + 1) * u) * (1 - v) + (g(o + w) * (1 - u) + g(o + w + 1) * u) * v; };
  const angosto = (c, x, y, nx, ny) => { if (!c) return 0; let d = .6, a = 1; for (; d < q.ancho; d += .4) { const g = val(c, x + nx * d, y + ny * d); if (g <= 0) { d -= .4 * g / (g - a || 1e-9); finos++; return Math.max(0, q.ancho - d) / 2; } a = g; } return 0; };
  const cuantos = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3), tramos = [], nudos = new Map(), nudo = v => { if (!nudos.has(v)) { const x = v % W, y = v / W | 0, l = [0, 1, 2, 3].filter(d => sale[v] >> d & 1).map(d => paso(x, y, d)); nudos.set(v, [0, 1].map(k => l.reduce((s, p) => s + p[k], 0) / l.length)); } return nudos.get(v); };
  const seguir = (x, y, d) => {
    const ini = y * W + x, A = izq(x, y, d), B = der(x, y, d), p = []; let v;
    for (; ;) { hecho[y * W + x] |= 1 << d; p.push(paso(x, y, d)); x += DX[d]; y += DY[d]; v = y * W + x; const atras = (d + 2) % 4; hecho[v] |= 1 << atras; if (v === ini || cuantos(sale[v]) > 2) break; d = [0, 1, 2, 3].find(k => k !== atras && sale[v] >> k & 1); }
    const cerrado = v === ini && cuantos(sale[ini]) === 2; tramos.push({ A, B, p: curva(cerrado ? p : [nudo(ini), ...p, nudo(v)], cerrado, { ...q, angosto: q.ancho ? (x, y, nx, ny) => angosto(A, x, y, nx, ny) - angosto(B, x, y, -nx, -ny) : null }), de: ini, a: v });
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
  return { colores, zonas: r, todo, ancho: x1 - x0, alto: y1 - y0, orilla, finos: finos * q.mm / 2 };
}

/* ---------- curvas ---------- */
// Un borde tiene esquinas y, entre ellas, curvas suaves. Se buscan las esquinas y se ajusta a cada parte la menor cantidad de curvas de Bézier
// que no se alejen más que tol de lo medido: el temblor de los píxeles queda afuera y la forma de la letra se conserva.
const res = (a, b) => [a[0] - b[0], a[1] - b[1]], uni = a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }, pto = (a, b) => a[0] * b[0] + a[1] * b[1], mas = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k];
function curva(crudo, cerrado, { S, tol, angosto }) {
  let p = parejos(crudo, cerrado); const n = p.length, m = Math.max(2, Math.round(2 * S)); if (n < 5) return cerrado ? [...p, p[0]] : p;
  const en = i => cerrado ? p[(i % n + n) % n] : p[cerrar(i, 0, n - 1)], rumbo = (i, s) => { let x = 0, y = 0; for (let k = 1; k <= m; k++) { const a = en(i + s * k); x += a[0]; y += a[1]; } return uni([x / m - en(i)[0], y / m - en(i)[1]]); };
  const giro = p.map((_, i) => !cerrado && (i < 2 || i > n - 3) ? 0 : Math.acos(cerrar(-pto(rumbo(i, 1), rumbo(i, -1)), -1, 1))), esq = [];
  giro.forEach((g, i) => { if (g < 1) return; for (let k = -m; k <= m; k++) { const j = cerrado ? (i + k + n) % n : i + k; if (k && giro[j] !== undefined && (giro[j] > g || giro[j] === g && k < 0)) return; } esq.push(i); });
  const nuevo = p.slice(); for (const i of esq) { // la esquina viene redondeada por el desenfoque: va donde se cruzan los dos lados
    const L = [1, -1].map(s => { const l = []; for (let k = 2; k <= m + 2; k++) l.push(en(i + s * k)); const c = [0, 1].map(k => l.reduce((a, q) => a + q[k], 0) / l.length), u = uni(res(l[l.length - 1], l[0])); return { c, u, e: Math.max(...l.map(q => Math.abs((q[0] - c[0]) * u[1] - (q[1] - c[1]) * u[0]))) }; });
    const [a, b] = L, det = a.u[0] * b.u[1] - a.u[1] * b.u[0]; if (Math.abs(det) < .3 || Math.max(a.e, b.e) > .16 * S) continue; const d = res(b.c, a.c), t = (d[0] * b.u[1] - d[1] * b.u[0]) / det, x = mas(a.c, a.u, t); if (Math.hypot(...res(x, p[i])) < 1.1 * S) nuevo[i] = x;
  }
  for (const i of esq) if (nuevo[i] !== p[i]) for (const s of [1, -1]) { // y lo redondeado de al lado se estira hasta ella
    let k = 1; while (k < 4 && !esq.includes(cerrado ? (i + s * k + n) % n : i + s * k)) k++; const j = cerrado ? (i + s * k + n) % n : cerrar(i + s * k, 0, n - 1); for (let v = 1; v < k; v++) { const o = cerrado ? (i + s * v + n) % n : i + s * v; if (nuevo[o]) nuevo[o] = [0, 1].map(c => nuevo[i][c] + (nuevo[j][c] - nuevo[i][c]) * v / k); }
  }
  p = nuevo; const cortes = cerrado ? esq.length ? [...esq, esq[0] + n] : [0, n] : [0, ...esq.filter(i => i > 1 && i < n - 2), n - 1], sale = [], liso = cerrado && !esq.length;
  for (let k = 0; k + 1 < cortes.length; k++) {
    const l = []; for (let i = cortes[k]; i <= cortes[k + 1]; i++) l.push(en(i)); const ta = liso ? uni(res(en(m), en(-m))) : punta(l, m), tb = liso ? [-ta[0], -ta[1]] : punta(l.slice().reverse(), m);
    ajustar(l, 0, l.length - 1, ta, tb, tol, m, (B, a, b) => { const [q0, q1, q2, q3] = B, dd = Math.max(Math.hypot(q0[0] - 2 * q1[0] + q2[0], q0[1] - 2 * q1[1] + q2[1]), Math.hypot(q1[0] - 2 * q2[0] + q3[0], q1[1] - 2 * q2[1] + q3[1])), N = Math.max(1, Math.ceil(Math.sqrt(.75 * dd / .06)), angosto ? Math.ceil(Math.hypot(...res(q3, q0)) / (1.5 * S)) : 0); for (let i = 0; i < N; i++) { const t = i / N; sale.push({ p: bez(B, t), n: normal(B, t), i: cortes[k] + a + (b - a) * t, ini: i === 0 && a === 0 }); } if (b === l.length - 1) sale.push({ p: q3, n: normal(B, 1), i: cortes[k] + b, fin: true }); });
  }
  if (!angosto) return sale.filter((q, i) => !i || Math.hypot(...res(q.p, sale[i - 1].p)) > 1e-6).map(q => q.p);
  // Engrosar: cada punto se corre hacia afuera lo que falta, suavizado a lo largo del borde. En las esquinas se corre por la diagonal
  let g = p.map((q, i) => { const t = uni(res(en(i + 1), en(i - 1))); return !cerrado && (i === 0 || i === n - 1) ? 0 : angosto(q[0], q[1], t[1], -t[0]); }); const ks = campana(1.6 * S), gi = i => cerrado ? g[(i % n + n) % n] : g[cerrar(i, 0, n - 1)], gs = p.map((_, i) => ks.reduce((s, w, k) => s + w * (k ? gi(i - k) + gi(i + k) : gi(i)), 0) * (cerrado ? 1 : Math.min(1, i / m, (n - 1 - i) / m)));
  const r = []; for (let i = 0; i < sale.length; i++) {
    const q = sale[i], f = Math.floor(q.i), u = q.i - f, d = gs[(f % n + n) % n] * (1 - u) + gs[((f + 1) % n + n) % n] * u; let v = q.n; const sig = sale[i + 1];
    if (q.fin && (sig || cerrado)) { const o = (sig || sale[0]).n, c = 1 + pto(q.n, o); v = uni([q.n[0] + o[0], q.n[1] + o[1]]).map(x => x * Math.min(1.5, Math.sqrt(2 / Math.max(c, .1)))); if (sig) i++; }
    r.push([q.p[0] + v[0] * d, q.p[1] + v[1] * d]);
  }
  if (cerrado) r[0] = r[r.length - 1]; return podar(r, .04);
}
function podar(p, tol) { // saca los puntos que caen sobre una recta
  const n = p.length, queda = new Uint8Array(n); queda[0] = queda[n - 1] = 1; const pila = [[0, n >> 1], [n >> 1, n - 1]]; queda[n >> 1] = 1;
  while (pila.length) { const [a, b] = pila.pop(), d = res(p[b], p[a]), L = Math.hypot(...d); let m = tol, j = -1; for (let i = a + 1; i < b; i++) { const q = res(p[i], p[a]), t = L ? cerrar(pto(q, d) / (L * L), 0, 1) : 0, e = Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t); if (e > m) { m = e; j = i; } } if (j > 0) { queda[j] = 1; pila.push([a, j], [j, b]); } }
  return p.filter((_, i) => queda[i]);
}
function parejos(p, cerrado) { // un punto por píxel, a distancias iguales
  const q = cerrado ? [...p, p[0]] : p, s = [0]; for (let i = 1; i < q.length; i++) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); const T = s[s.length - 1], n = Math.max(3, Math.round(T)), r = []; let j = 0;
  for (let i = 0; i < n + (cerrado ? 0 : 1); i++) { const x = T * i / n; while (j < s.length - 2 && s[j + 1] < x) j++; const u = (x - s[j]) / (s[j + 1] - s[j] || 1); r.push([q[j][0] + (q[j + 1][0] - q[j][0]) * u, q[j][1] + (q[j + 1][1] - q[j][1]) * u]); } return r;
}
const punta = (l, m) => { let x = 0, y = 0, k = 1; for (; k <= m && k < l.length; k++) { x += l[k][0]; y += l[k][1]; } return uni([x / (k - 1) - l[0][0], y / (k - 1) - l[0][1]]); };
const bez = (B, t) => { const u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map(k => B[0][k] * c[0] + B[1][k] * c[1] + B[2][k] * c[2] + B[3][k] * c[3]); };
const normal = (B, t) => { const u = 1 - t; let d = [0, 1].map(k => 3 * u * u * (B[1][k] - B[0][k]) + 6 * u * t * (B[2][k] - B[1][k]) + 3 * t * t * (B[3][k] - B[2][k])); if (Math.hypot(...d) < 1e-6) d = res(B[3], B[0]); d = uni(d); return [-d[1], d[0]]; }; // hacia afuera del color de la izquierda
// Ajuste por cuadrados mínimos de Schneider: si una curva no alcanza, se parte en el punto donde más se aleja
function ajustar(l, a, b, ta, tb, tol, m, sale) {
  const n = b - a, A = l[a], Z = l[b], D = Math.hypot(...res(Z, A)); let e = 0; const c = uni(res(Z, A)); for (let i = a + 1; i < b; i++) e = Math.max(e, Math.abs((l[i][0] - A[0]) * c[1] - (l[i][1] - A[1]) * c[0]));
  if (n < 2 || a === 0 && b === l.length - 1 && n <= m + 1 || D > n * .8 && e < tol * (a === 0 && b === l.length - 1 ? .8 : .2)) return sale([A, mas(A, res(Z, A), 1 / 3), mas(A, res(Z, A), 2 / 3), Z], a, b); // derecho
  let u = [0]; for (let i = a + 1; i <= b; i++) u.push(u[i - a - 1] + Math.hypot(...res(l[i], l[i - 1]))); u = u.map(x => x / u[n]); let peor = 0, donde = a + (n >> 1);
  for (let v = 0; v < 5; v++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0; for (let i = 0; i <= n; i++) { const t = u[i], w = 1 - t, b0 = w * w * w, b1 = 3 * w * w * t, b2 = 3 * w * t * t, b3 = t * t * t, q = [0, 1].map(k => l[a + i][k] - A[k] * (b0 + b1) - Z[k] * (b2 + b3)); c00 += b1 * b1; c01 += b1 * b2 * pto(ta, tb); c11 += b2 * b2; x0 += b1 * pto(ta, q); x1 += b2 * pto(tb, q); }
    const det = c00 * c11 - c01 * c01; let la = det ? (x0 * c11 - x1 * c01) / det : 0, lb = det ? (c00 * x1 - c01 * x0) / det : 0; if (!(la > D * .05 && lb > D * .05 && la < 1.2 * D && lb < 1.2 * D)) la = lb = D / 3;
    const B = [A, mas(A, ta, la), mas(Z, tb, lb), Z]; peor = 0; let suma = 0; for (let i = 1; i < n; i++) { const q = bez(B, u[i]), d = Math.hypot(q[0] - l[a + i][0], q[1] - l[a + i][1]); suma += d * d; if (d > peor) { peor = d; donde = a + i; } }
    if (v > 1 && peor < tol && Math.sqrt(suma / n) < tol * .25) return sale(B, a, b); if (peor > tol * 5) break;
    u = u.map((t, i) => { const w = 1 - t, q = res(bez(B, t), l[a + i]), d1 = [0, 1].map(k => 3 * w * w * (B[1][k] - A[k]) + 6 * w * t * (B[2][k] - B[1][k]) + 3 * t * t * (Z[k] - B[2][k])), d2 = [0, 1].map(k => 6 * w * (B[2][k] - 2 * B[1][k] + A[k]) + 6 * t * (Z[k] - 2 * B[2][k] + B[1][k])), f = pto(d1, d1) + pto(q, d2); return f ? cerrar(t - pto(q, d1) / f, 0, 1) : t; }); // reparte de nuevo los puntos sobre la curva
  }
  donde = cerrar(donde, a + 1, b - 1); let x = 0, y = 0; const k = Math.min(Math.max(m, Math.round(n / 5)), donde - a, b - donde); for (let i = 1; i <= k; i++) { x += l[donde + i][0] - l[donde - i][0]; y += l[donde + i][1] - l[donde - i][1]; } const t = uni([x, y]);
  ajustar(l, a, donde, ta, [-t[0], -t[1]], tol, m, sale); ajustar(l, donde, b, t, tb, tol, m, sale);
}
