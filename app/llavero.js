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

/* ---------- zonas ---------- */
function borroneo(a, w, h, r) { // promedio en una ventana de 2r+1, primero de costado y después de arriba abajo
  const b = new Float32Array(a.length), k = 1 / (2 * r + 1);
  const pasa = (de, a2, n, m, s, t) => { for (let j = 0; j < m; j++) { const o = j * t; let x = de[o] * (r + 1); for (let i = 1; i <= r; i++) x += de[o + Math.min(n - 1, i) * s]; for (let i = 0; i < n; i++) { a2[o + i * s] = x * k; x += de[o + Math.min(n - 1, i + r + 1) * s] - de[o + Math.max(0, i - r) * s]; } } };
  pasa(a, b, w, h, 1, w); pasa(b, a, h, w, w, 1); return a;
}
// q: { fondo: 'afuera' | 'todo' | 'dejar', tol: cuánto puede variar el fondo, n: cantidad de colores (0: sola), suave: 0 a 10 }
// Devuelve { w, h, z: número de zona por píxel (0 es fondo), colores, transparente, vacia }
export function separarColores({ w, h, d }, { fondo = 'afuera', tol = 18, n = 0, suave = 4 } = {}) {
  const N = w * h, T = LAB(), c = new Uint16Array(N); let z = new Uint8Array(N).fill(1), claros = 0, parejo = 1; // parejo: qué parte de la orilla es del color del fondo
  for (let i = 0; i < N; i++) { c[i] = d[4 * i] >> 3 << 10 | d[4 * i + 1] >> 3 << 5 | d[4 * i + 2] >> 3; if (d[4 * i + 3] < 128) { z[i] = 0; claros++; } }
  const transparente = claros > N * .01;
  if (!transparente) { // el fondo es el color que más se repite en el borde de la imagen
    const orilla = []; for (let x = 0; x < w; x++) orilla.push(x, x + (h - 1) * w); for (let y = 0; y < h; y++) orilla.push(y * w, y * w + w - 1);
    const p = new Map(); for (const i of orilla) p.set(c[i], (p.get(c[i]) || 0) + 1); const top = T[[...p].reduce((a, b) => b[1] > a[1] ? b : a)[0]], F = [0, 0, 0]; let s = 0;
    for (const i of orilla) if (dist(T[c[i]], top) < 10) { s++; for (let k = 0; k < 3; k++) F[k] += T[c[i]][k]; } parejo = s / orilla.length; const es = new Uint8Array(32768); for (let i = 0; i < 32768; i++) es[i] = dist(T[i], [F[0] / s, F[1] / s, F[2] / s]) < tol ? 1 : 0;
    if (fondo === 'dejar'); else if (fondo === 'todo') { for (let i = 0; i < N; i++) if (es[c[i]]) z[i] = 0; }
    else { const cola = []; const va = i => { if (z[i] && es[c[i]]) { z[i] = 0; cola.push(i); } }; orilla.forEach(va); while (cola.length) { const i = cola.pop(), x = i % w; if (x) va(i - 1); if (x < w - 1) va(i + 1); if (i >= w) va(i - w); if (i < N - w) va(i + w); } }
  }
  const pesos = new Float64Array(32768); let hay = 0, planos = 0;
  for (let v = 0; v < 2 && !planos; v++) for (let i = 0; i < N; i++) if (z[i]) { // el color se decide en lo liso: en los bordes hay mezclas que no son de nadie
    if (!v) hay++; const j = 4 * i, liso = v || [4, -4, 4 * w, -4 * w].every(k => j + k < 0 || j + k >= 4 * N || !z[(j + k) >> 2] && transparente || Math.abs(d[j] - d[j + k]) + Math.abs(d[j + 1] - d[j + k + 1]) + Math.abs(d[j + 2] - d[j + k + 2]) < 36); if (liso) { pesos[c[i]]++; planos++; }
  }
  if (hay < N * .002) return { w, h, z, colores: [], transparente, parejo, vacia: true };
  const pal = paleta(pesos, n), cual = new Uint8Array(32768); for (let i = 0; i < 32768; i++) { let m = Infinity; pal.forEach((p, k) => { const x = dist(T[i], p.l); if (x < m) { m = x; cual[i] = k + 1; } }); }
  const sumas = pal.map(() => [0, 0, 0, 0]); for (let i = 0; i < N; i++) if (z[i]) { const k = z[i] = cual[c[i]]; if (dist(T[c[i]], pal[k - 1].l) < 9) { const q = sumas[k - 1]; for (let j = 0; j < 3; j++) q[j] += d[4 * i + j]; q[3]++; } }
  // Suavizar: cada píxel queda con la zona que más pesa a su alrededor. Como se deciden todas juntas, no aparecen huecos entre colores
  const sigma = .3 + .34 * suave, r = Math.round(sigma * .9);
  if (r) { const mejor = new Float32Array(N).fill(-1), q = new Uint8Array(N); for (let k = 0; k <= pal.length; k++) { let a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = z[i] === k ? 1 : 0; a = borroneo(borroneo(a, w, h, r), w, h, r); for (let i = 0; i < N; i++) if (a[i] > mejor[i] + 1e-6) { mejor[i] = a[i]; q[i] = k; } } z = q; }
  const minimo = (2 + 1.2 * suave) ** 2; // las manchas más chicas que esto pasan a la zona que las rodea
  for (let v = 0; v < 2; v++) {
    const visto = new Uint8Array(N); for (let i = 0; i < N; i++) if (!visto[i]) {
      const k = z[i], l = [i], al = new Uint32Array(pal.length + 1); visto[i] = 1; for (let a = 0; a < l.length; a++) { const j = l[a], x = j % w, va = m => { if (z[m] !== k) al[z[m]]++; else if (!visto[m]) { visto[m] = 1; l.push(m); } }; if (x) va(j - 1); if (x < w - 1) va(j + 1); if (j >= w) va(j - w); if (j < N - w) va(j + w); }
      if (l.length < minimo && al.some(Boolean)) { const m = al.indexOf(Math.max(...al)); for (const j of l) z[j] = m; }
    }
  }
  const area = new Uint32Array(pal.length + 1); for (const k of z) area[k]++; const nuevo = [0], colores = []; pal.forEach((p, k) => { nuevo.push(area[k + 1] ? colores.push(aHex(sumas[k].slice(0, 3).map(x => x / (sumas[k][3] || 1)))) : 0); });
  for (let i = 0; i < N; i++) z[i] = nuevo[z[i]]; return { w, h, z, colores, transparente, parejo, vacia: !colores.length };
}

/* ---------- bordes ---------- */
// Los bordes se cortan en tramos entre los puntos donde se juntan tres zonas. Cada tramo se suaviza una sola vez y lo usan
// las dos zonas que separa: por eso encajan justo. Devuelve por zona sus polígonos en píxeles, con y hacia arriba y centrados.
export function bordes({ w, h, z, colores }) {
  const L = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : z[y * w + x], W = w + 1, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const izq = (x, y, d) => d === 0 ? L(x, y - 1) : d === 1 ? L(x, y) : d === 2 ? L(x - 1, y) : L(x - 1, y - 1), der = (x, y, d) => d === 0 ? L(x, y) : d === 1 ? L(x - 1, y) : d === 2 ? L(x - 1, y - 1) : L(x, y - 1);
  const sale = new Uint8Array(W * (h + 1)), hecho = new Uint8Array(W * (h + 1)); let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { let m = 0; for (let d = 0; d < 4; d++) if (izq(x, y, d) !== der(x, y, d)) m |= 1 << d; sale[y * W + x] = m; if (m) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  const cuantos = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3), tramos = [];
  const seguir = (x, y, d) => {
    const ini = y * W + x, A = izq(x, y, d), B = der(x, y, d), p = [[x, y]];
    for (; ;) { hecho[y * W + x] |= 1 << d; x += DX[d]; y += DY[d]; const v = y * W + x, atras = (d + 2) % 4; hecho[v] |= 1 << atras; p.push([x, y]); if (v === ini || cuantos(sale[v]) > 2) break; d = [0, 1, 2, 3].find(k => k !== atras && sale[v] >> k & 1); }
    const cerrado = y * W + x === ini && cuantos(sale[ini]) === 2; tramos.push({ A, B, p: afinar(p, cerrado), de: ini, a: y * W + x });
  };
  for (const nudo of [true, false]) for (let v = 0; v < sale.length; v++) if (sale[v] && nudo === cuantos(sale[v]) > 2) for (let d = 0; d < 4; d++) if (sale[v] >> d & 1 && !(hecho[v] >> d & 1)) seguir(v % W, v / W | 0, d);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = colores.map(() => []), todo = [];
  const unir = (cuales, destino) => { // encadena los tramos hasta volver al principio
    const desde = new Map(); for (const t of cuales) (desde.get(t.de) || desde.set(t.de, []).get(t.de)).push(t);
    for (const t of cuales) if (!t.usado) { const p = []; for (let u = t; u && !u.usado; u = desde.get(u.a)?.find(k => !k.usado)) { u.usado = true; for (let i = 0; i < u.p.length - 1; i++) p.push([u.p[i][0] - cx, cy - u.p[i][1]]); } if (p.length > 2) destino.push(p); }
  };
  const lado = (es) => tramos.flatMap(t => es(t.A) === es(t.B) ? [] : [es(t.A) ? { ...t, usado: false } : { p: t.p.slice().reverse(), de: t.a, a: t.de }]);
  colores.forEach((_, k) => unir(lado(x => x === k + 1), r[k])); unir(lado(x => x > 0), todo);
  return { zonas: r, todo, ancho: x1 - x0, alto: y1 - y0 };
}
function afinar(p, cerrado) { // saca los escalones de los píxeles sin achicar el dibujo, y después los puntos que sobran
  if (cerrado) p = p.slice(0, -1); const n = p.length; if (n > 3) for (const k of [.5, -.52, .5, -.52, .5, -.52]) p = p.map((q, i) => !cerrado && (i === 0 || i === n - 1) ? q : [0, 1].map(c => q[c] + k * ((p[(i + n - 1) % n][c] + p[(i + 1) % n][c]) / 2 - q[c])));
  if (cerrado) p = [...p, p[0]]; const queda = new Uint8Array(p.length), pila = []; queda[0] = queda[p.length - 1] = 1;
  if (cerrado) { let m = 0, j = 0; p.forEach((q, i) => { const d = (q[0] - p[0][0]) ** 2 + (q[1] - p[0][1]) ** 2; if (d > m) { m = d; j = i; } }); queda[j] = 1; pila.push([0, j], [j, p.length - 1]); } else pila.push([0, p.length - 1]);
  while (pila.length) { const [a, b] = pila.pop(); let m = .2, j = -1; const [ux, uy] = [p[b][0] - p[a][0], p[b][1] - p[a][1]], l = Math.hypot(ux, uy) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - p[a][0]) * uy - (p[i][1] - p[a][1]) * ux) / l; if (d > m) { m = d; j = i; } } if (j > 0) { queda[j] = 1; pila.push([a, j], [j, b]); } }
  return p.filter((_, i) => queda[i]);
}
