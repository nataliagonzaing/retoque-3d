// La vista 3D: cama, piezas, cámara y lo que se toca con el dedo. Se redibuja solo cuando algo cambia, para cuidar la batería.
import * as T from '../lib/three.module.min.js';
import { OrbitControls } from '../lib/OrbitControls.js';
import { MeshBVH } from '../lib/three-mesh-bvh.js';
import { normalTri, unidad, vecinos } from './malla.js';
import { arbol, hojas } from './pintura.js';

export const CAMA = 256; // Bambu Lab A1, en mm
const $ = s => document.querySelector(s), sonda = document.createElement('i'); sonda.hidden = true; document.body.append(sonda);
const css = n => { sonda.style.color = `var(${n})`; return getComputedStyle(sonda).color; }; // resuelve el color según el tema claro u oscuro
const caja = $('#vista'), lienzo = $('#lienzo');
const r = new T.WebGLRenderer({ canvas: lienzo, antialias: true });
r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
const esc = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 1, 6000); cam.up.set(0, 0, 1); esc.add(cam);
const ctl = new OrbitControls(cam, lienzo); ctl.enableDamping = false; ctl.zoomToCursor = true; ctl.rotateSpeed = .8; ctl.maxDistance = 2500; ctl.minDistance = 5;
esc.add(new T.HemisphereLight(0xffffff, 0x8d949c, 1.5));
const sol = new T.DirectionalLight(0xffffff, 2.1); sol.position.set(-140, -200, 330); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 5; sol.shadow.bias = -.0004; sol.shadow.normalBias = .25; esc.add(sol, sol.target);
const frente = new T.DirectionalLight(0xffffff, .7); frente.position.set(.3, .5, 1); cam.add(frente, frente.target); frente.target.position.set(0, 0, -1);

let pedido = 0, listo = false; const antes = new Set();
export const dibujar = () => { pedido ||= requestAnimationFrame(() => { pedido = 0; antes.forEach(f => f()); r.render(esc, cam); }); };
export const alDibujar = f => antes.add(f);
export const sombra = () => { r.shadowMap.needsUpdate = true; dibujar(); };
ctl.addEventListener('change', dibujar);
new ResizeObserver(() => { const w = caja.clientWidth, h = caja.clientHeight; if (!w || !h) return; r.setSize(w, h, false); const antesA = cam.aspect; cam.aspect = w / h;
  if (listo) cam.position.sub(ctl.target).multiplyScalar(Math.min(1, antesA) / Math.min(1, cam.aspect)).add(ctl.target); // al abrir un panel la pieza no se achica
  cam.updateProjectionMatrix(); dibujar(); }).observe(caja);

/* ---------- cama ---------- */
const cama = new T.Group(); esc.add(cama);
const matCama = new T.MeshStandardMaterial({ roughness: .95 }), fino = new T.LineBasicMaterial(), grueso = new T.LineBasicMaterial();
{
  const m = CAMA / 2, f = new T.Shape(), q = 6; f.moveTo(-m + q, -m); f.lineTo(m - q, -m); f.quadraticCurveTo(m, -m, m, -m + q); f.lineTo(m, m - q); f.quadraticCurveTo(m, m, m - q, m); f.lineTo(-m + q, m); f.quadraticCurveTo(-m, m, -m, m - q); f.lineTo(-m, -m + q); f.quadraticCurveTo(-m, -m, -m + q, -m);
  const p = new T.Mesh(new T.ExtrudeGeometry(f, { depth: 2, bevelEnabled: false }), matCama); p.position.z = -2.06; p.receiveShadow = true; cama.add(p);
  const a = [], b = []; for (let i = -120; i <= 120; i += 10) { const l = i % 50 ? a : b; l.push(i, -m, -.04, i, m, -.04, -m, i, -.04, m, i, -.04); }
  for (const [l, mat] of [[a, fino], [b, grueso]]) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(l, 3)); cama.add(new T.LineSegments(g, mat)); }
}
const cartel = document.createElement('canvas'); cartel.width = 1024; cartel.height = 96; const tex = new T.CanvasTexture(cartel); tex.anisotropy = 8;
const letrero = new T.Mesh(new T.PlaneGeometry(128, 12), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); letrero.position.set(-58, -117, .02); cama.add(letrero);
export function tema() {
  esc.background = new T.Color(css('--vista')); matCama.color.set(css('--cama')); fino.color.set(css('--rejilla')); grueso.color.set(css('--rejilla2'));
  const x = cartel.getContext('2d'); x.clearRect(0, 0, 1024, 96); x.fillStyle = css('--letrero'); x.font = '600 58px "Instrument Sans",sans-serif'; x.textBaseline = 'middle'; x.fillText('Bambu Lab A1   256 × 256 mm', 8, 50); tex.needsUpdate = true;
  for (const m of mallas) lineas(m); dibujar();
}

/* ---------- piezas ---------- */
export const grupo = new T.Group(); esc.add(grupo);
let mallas = [];
const LIM = Math.cos(30 * Math.PI / 180);

function geometria(p) {
  const { v, t } = p, n = t.length / 3, N = new Float32Array(3 * n), nv = v.length / 3;
  for (let i = 0; i < n; i++) N.set(unidad(normalTri(p, i)), 3 * i);
  const ini = new Uint32Array(nv + 1); for (const a of t) ini[a + 1]++; for (let i = 0; i < nv; i++) ini[i + 1] += ini[i];
  const lista = new Uint32Array(3 * n), pos = ini.slice(); for (let i = 0; i < 3 * n; i++) lista[pos[t[i]]++] = (i / 3) | 0;
  const P = new Float32Array(9 * n), Q = new Float32Array(9 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { // suaviza lo redondeado y deja firmes los cantos
    const a = t[3 * i + k], x = N[3 * i], y = N[3 * i + 1], z = N[3 * i + 2], o = 9 * i + 3 * k; let sx = 0, sy = 0, sz = 0;
    for (let q = ini[a]; q < ini[a + 1]; q++) { const j = 3 * lista[q]; if (N[j] * x + N[j + 1] * y + N[j + 2] * z > LIM) { sx += N[j]; sy += N[j + 1]; sz += N[j + 2]; } }
    const l = Math.hypot(sx, sy, sz) || 1; Q[o] = sx / l; Q[o + 1] = sy / l; Q[o + 2] = sz / l; P[o] = v[3 * a]; P[o + 1] = v[3 * a + 1]; P[o + 2] = v[3 * a + 2];
  }
  return new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(P, 3)).setAttribute('normal', new T.BufferAttribute(Q, 3));
}
/* ---------- color de cada triángulo ---------- */
// Los triángulos de un solo color se pintan en la malla. Los que partió el pincel van en otra, apoyada encima
const paleta = (p, colores) => [p.color, ...colores.keys()].map(k => { const c = new T.Color(colores[k] || '#cccccc'); return [c.r, c.g, c.b].map(x => Math.round(x * 65535)); });
function pedazos(m, arboles, colores) { // arboles: pares [triángulo, nodo]
  const pal = paleta(m.pieza, colores), P = [], Q = [], C = [], gp = m.geometry.attributes.position.array, gn = m.geometry.attributes.normal.array;
  for (const [i, n] of arboles) hojas(n, [0, 1, 2].map(k => { const o = 9 * i + 3 * k; return [gp[o], gp[o + 1], gp[o + 2], gn[o], gn[o + 1], gn[o + 2]]; }), (a, b, c, k) => { const o = pal[k] || pal[0]; for (const x of [a, b, c]) { P.push(x[0], x[1], x[2]); Q.push(x[3], x[4], x[5]); C.push(o[0], o[1], o[2]); } });
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P, 3)).setAttribute('normal', new T.Float32BufferAttribute(Q, 3)).setAttribute('color', new T.BufferAttribute(new Uint16Array(C), 3, true));
}
const encima = capa => new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ roughness: .62, metalness: 0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: capa, polygonOffsetUnits: capa }));
function pintarMalla(m, colores) {
  const p = m.pieza, n = p.t.length / 3; m.material.color.set(p.pintura ? '#fff' : colores[p.color] || '#ccc');
  if (m.material.vertexColors !== !!p.pintura) { m.material.vertexColors = !!p.pintura; m.material.needsUpdate = true; }
  if (m.fina) { m.remove(m.fina); m.fina.geometry.dispose(); m.fina.material.dispose(); m.fina = null; } if (!p.pintura) return m.geometry.deleteAttribute('color');
  const pal = paleta(p, colores), viejo = m.geometry.attributes.color, C = viejo ? viejo.array : new Uint16Array(9 * n), finos = [];
  for (let i = 0; i < n; i++) { const c = p.pintura[i]; let k = 0; if (c.length > 2) finos.push([i, arbol(c)]); else if (c) k = c.length === 1 ? parseInt(c, 16) >> 2 : parseInt(c[0], 16) + 3; const o = pal[k] || pal[0]; for (let q = 0; q < 9; q++) C[9 * i + q] = o[q % 3]; }
  if (viejo) viejo.needsUpdate = true; else m.geometry.setAttribute('color', new T.BufferAttribute(C, 3, true));
  if (finos.length) { m.fina = encima(2); m.fina.geometry = pedazos(m, finos, colores); m.add(m.fina); }
}
const trazo = encima(1); trazo.visible = false; esc.add(trazo);
export function verTrazo(num, arboles, colores) { trazo.geometry.dispose(); trazo.visible = !!arboles?.size; if (trazo.visible) trazo.geometry = pedazos(mallas[num], arboles, colores); dibujar(); }
function cantos(p) {
  const { v, t } = p, ve = vecinos(p), l = []; if (t.length > 1.5e6) return null;
  const N = i => unidad(normalTri(p, i));
  for (let i = 0; i < t.length; i++) {
    const f = (i / 3) | 0, j = ve[i]; if (j >= 0 && j < f) continue;
    if (j >= 0) { const a = N(f), b = N(j); if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > LIM) continue; }
    const a = 3 * t[i], b = 3 * t[i % 3 === 2 ? i - 2 : i + 1]; l.push(v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2]);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(l, 3)); return g;
}
const lineas = m => { if (!m.canto) return; const c = m.material.vertexColors ? new T.Color('#999') : m.material.color, oscuro = c.r * .3 + c.g * .59 + c.b * .11 < .12; m.canto.material.color.set(oscuro ? '#8b929b' : '#1d2126'); m.canto.material.opacity = oscuro ? .55 : .5; };

const suelta = m => { m.geometry.dispose(); m.canto?.geometry.dispose(); m.fina?.geometry.dispose(); m.material.dispose(); };
export function mostrar(piezas, colores, activa = -1) {
  const viejas = new Map(mallas.map(m => [m.pieza.v, m])); // si la forma es la misma, solo se vuelve a pintar
  mallas = piezas.map((p, i) => {
    let m = viejas.get(p.v); if (m && m.pieza.t !== p.t) m = null; const firma = p.color + colores.join();
    if (m) viejas.delete(p.v);
    else {
      m = new T.Mesh(geometria(p), new T.MeshStandardMaterial({ roughness: .62, metalness: 0, side: p.cerrada ? T.FrontSide : T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 }));
      m.castShadow = true; m.matrixAutoUpdate = false; const c = cantos(p); if (c) { m.canto = new T.LineSegments(c, new T.LineBasicMaterial({ transparent: true })); m.add(m.canto); } grupo.add(m);
    }
    const cambia = m.pieza?.pintura !== p.pintura || m.firma !== firma || !m.pieza; m.pieza = p; m.firma = firma; if (cambia) pintarMalla(m, colores);
    m.num = i; m.visible = p.visible !== false; m.material.emissive.set(i === activa ? css('--acento') : '#000'); m.material.emissiveIntensity = .07; lineas(m); if (i === activa && m.canto) { m.canto.material.color.set(css('--acento')); m.canto.material.opacity = 1; }
    m.matrix.identity(); m.matrixWorldNeedsUpdate = true; return m;
  });
  for (const m of viejas.values()) { grupo.remove(m); suelta(m); }
  trazo.visible = false; sombra();
}
// Vista previa de girar, mover o escalar, sin tocar la pieza
export function previa(m, cuales) { for (const x of mallas) { if (!cuales || cuales.includes(x.num)) x.matrix.fromArray(m); else x.matrix.identity(); x.matrixWorldNeedsUpdate = true; } sombra(); }

/* ---------- resaltado, fantasma, plano de corte y flecha ---------- */
const capa = (op, extra) => { const m = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ transparent: true, opacity: op, side: T.DoubleSide, depthWrite: false, ...extra })); m.visible = false; m.renderOrder = 5; esc.add(m); return m; };
const marca = capa(.72, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), fant = capa(.74), fantDentro = capa(.28, { depthTest: false });
fant.material = new T.MeshLambertMaterial({ transparent: true, opacity: .74, side: T.DoubleSide, flatShading: true });
export function resaltar(p, sel) {
  marca.visible = !!sel?.size;
  if (sel?.size) { const P = []; for (const i of sel) for (let k = 0; k < 3; k++) { const a = 3 * p.t[3 * i + k]; P.push(p.v[a], p.v[a + 1], p.v[a + 2]); } marca.geometry.dispose(); marca.geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P, 3)); marca.material.color.set(css('--acento')); }
  dibujar();
}
export function fantasma(ps, quita) {
  fant.visible = fantDentro.visible = !!ps?.length;
  if (ps?.length) {
    const P = []; for (const { v, t } of ps) for (const i of t) P.push(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
    const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P, 3)); fant.geometry.dispose(); fant.geometry = fantDentro.geometry = g;
    for (const m of [fant, fantDentro]) m.material.color.set(css(quita ? '--quita' : '--acento'));
  }
  dibujar();
}
const plano = capa(.3); const bordeP = new T.LineLoop(new T.BufferGeometry(), new T.LineBasicMaterial()); plano.add(bordeP);
export function planoCorte(eje, pos, c) {
  plano.visible = !!c; if (c) {
    const [a, b] = [0, 1, 2].filter(k => k !== eje), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const p = [0, 0, 0]; p[eje] = pos; p[a] = c.centro[a] + x * (c.tam[a] / 2 + 6); p[b] = c.centro[b] + y * (c.tam[b] / 2 + 6); return p; });
    plano.geometry.dispose(); plano.geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => q[i]), 3));
    bordeP.geometry.dispose(); bordeP.geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(q.flat(), 3)); plano.material.color.set(css('--quita')); bordeP.material.color.set(css('--quita'));
  } dibujar();
}
const flecha = new T.Group(), matF = new T.MeshBasicMaterial({ depthTest: false, transparent: true }), blanco = new T.MeshBasicMaterial({ depthTest: false, transparent: true, color: '#fff' }); flecha.visible = false; esc.add(flecha);
{
  const p = (g, m, y, o) => { const x = new T.Mesh(g, m); x.position.y = y; x.renderOrder = o; flecha.add(x); };
  p(new T.CylinderGeometry(.16, .16, 2.3, 16), blanco, 1.15, 8); p(new T.ConeGeometry(.82, 1.5, 28), blanco, 2.9, 8);
  p(new T.CylinderGeometry(.09, .09, 2.3, 16), matF, 1.15, 9); p(new T.ConeGeometry(.66, 1.24, 28), matF, 2.88, 9); p(new T.SphereGeometry(.3, 20, 12), matF, 0, 9);
}
const etiqueta = $('#etiqueta'); let datosF = null;
export function ponerFlecha(o, n, texto, quita) {
  datosF = o && { o: new T.Vector3(...o), n: new T.Vector3(...n) }; flecha.visible = !!o; etiqueta.hidden = !o;
  if (o) { flecha.position.set(...o); flecha.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), datosF.n); etiqueta.textContent = texto; matF.color.set(css(quita ? '--quita' : '--acento')); etiqueta.classList.toggle('quita', !!quita); }
  dibujar();
}
const pantalla = p => { const q = p.clone().project(cam); return [(q.x + 1) / 2 * caja.clientWidth, (1 - q.y) / 2 * caja.clientHeight]; };
const porPixel = p => 2 * Math.tan(cam.fov * Math.PI / 360) * cam.position.distanceTo(p) / caja.clientHeight;
alDibujar(() => {
  if (!datosF) return; const k = porPixel(datosF.o) * 21; flecha.scale.setScalar(k);
  const [a, b] = pantalla(datosF.o), [x, y] = pantalla(datosF.o.clone().addScaledVector(datosF.n, k * 3.6)), l = Math.hypot(x - a, y - b), w = etiqueta.offsetWidth, f = l > 12 ? 1 : 0; // el cartel va delante de la punta
  const cx = f ? x + (x - a) / l * (w / 2 + 6) : a, cy = f ? y + (y - b) / l * 22 : b - 46, lim = (v, m) => Math.min(m, Math.max(8, v)); etiqueta.style.transform = `translate(${lim(cx - w / 2, caja.clientWidth - w - 8)}px,${lim(cy - 16, caja.clientHeight - 40)}px)`;
});

// Círculo que muestra el tamaño del pincel sobre la pieza
const anillo = new T.LineLoop(new T.BufferGeometry().setFromPoints(Array.from({ length: 64 }, (_, i) => new T.Vector3(Math.cos(i * Math.PI / 32), Math.sin(i * Math.PI / 32), 0))), new T.LineBasicMaterial({ depthTest: false, transparent: true })); anillo.visible = false; anillo.renderOrder = 7; esc.add(anillo);
let tAnillo; export function verPincel(h, radio, color, ms) {
  clearTimeout(tAnillo); anillo.visible = !!h; if (h) { anillo.position.set(...h.p); anillo.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...h.n)); anillo.scale.setScalar(radio); anillo.material.color.set(color); if (ms) tAnillo = setTimeout(() => verPincel(), ms); } dibujar();
}

/* ---------- tocar ---------- */
const rayo = new T.Raycaster();
const apuntar = e => { const b = lienzo.getBoundingClientRect(); rayo.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); };
export function tocada(e) {
  apuntar(e); const h = rayo.intersectObjects(mallas.filter(m => m.visible), false)[0]; if (!h) return null;
  return { num: h.object.num, tri: h.faceIndex, p: h.point.toArray() };
}
// Para el pincel, que pregunta muchas veces por segundo: un índice (BVH) evita revisar todos los triángulos
function bajoDedo(e) {
  apuntar(e); let r = null;
  for (const m of mallas) if (m.visible) { m.arbol ||= new MeshBVH(m.geometry, { indirect: true }); const h = m.arbol.raycastFirst(rayo.ray, m.material.side); if (h && (!r || h.distance < r.d)) r = { num: m.num, tri: h.faceIndex, p: h.point.toArray(), d: h.distance }; }
  if (r) r.n = unidad(normalTri(mallas[r.num].pieza, r.tri)); return r;
}
export const alCentro = () => { const b = lienzo.getBoundingClientRect(); return bajoDedo({ clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }); };
const enPlano = (e, z) => { apuntar(e); const p = rayo.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), -z), new T.Vector3()); return p && { p: p.toArray() }; }; // dónde apunta el dedo a la altura z, aunque no toque la pieza
// eventos: { toque(donde), flecha(delta), puedeForma(), forma(donde), enPlano(), soltada() }
export function gestos(ev) {
  let ini = null, modo = '', s0 = 0, dedos = 0;
  const largo = e => { // cuánto avanzó el dedo a lo largo de la flecha
    apuntar(e); const { o, n } = datosF, d = rayo.ray.direction, w = o.clone().sub(rayo.ray.origin), b = n.dot(d), den = 1 - b * b;
    return den < .06 ? -e.clientY * porPixel(o) : (b * w.dot(d) - w.dot(n)) / den;
  };
  const cerca = (e, p, max) => { const b = lienzo.getBoundingClientRect(), [x, y] = pantalla(p); return Math.hypot(e.clientX - b.left - x, e.clientY - b.top - y) < max; };
  let guardada = null, pasos = [];
  caja.addEventListener('pointerdown', e => {
    if (e.target !== lienzo) return; dedos++; const pinta = ev.pincel(); ctl.touches.TWO = pinta ? T.TOUCH.DOLLY_ROTATE : T.TOUCH.DOLLY_PAN;
    if (dedos > 1) { ini = null; if (modo === 'pincel') { modo = ''; pasos = []; ev.trazo('anula'); } return; } // el segundo dedo mueve la vista
    const h = pinta && e.button === 0 && bajoDedo(e); ctl.touches.ONE = h ? -1 : T.TOUCH.ROTATE; ctl.mouseButtons.LEFT = h ? -1 : T.MOUSE.ROTATE;
    if (h) { modo = 'pincel'; ini = null; ev.trazo('empieza', h); return; }
    ini = [e.clientX, e.clientY, performance.now()]; modo = '';
    if (datosF) { const k = porPixel(datosF.o) * 21; if (cerca(e, datosF.o.clone().addScaledVector(datosF.n, k * 2.7), 38)) { modo = 'flecha'; guardada = { ...datosF }; s0 = largo(e); } }
    const f = !modo && ev.puedeForma(); if (f && cerca(e, new T.Vector3(...f), 34)) modo = 'forma';
    if (modo) { e.stopPropagation(); e.preventDefault(); lienzo.setPointerCapture(e.pointerId); }
  }, true);
  let cola = null; const lleva = x => { const z = ev.enPlano(), h = z === null ? tocada(x) : enPlano(x, z); if (h) ev.forma(h); };
  caja.addEventListener('pointermove', e => {
    if (modo === 'pincel') { if (!pasos.length) requestAnimationFrame(() => { const l = pasos; pasos = []; for (const x of l) { const h = bajoDedo(x); if (modo === 'pincel') ev.trazo('sigue', h); } if (modo === 'pincel') ev.trazo('muestra'); }); const l = e.getCoalescedEvents?.() || []; pasos.push(...(l.length ? l.filter((_, i) => i % 2 === 0 || i === l.length - 1) : [e])); return; }
    if (!modo) return; e.stopPropagation();
    if (modo === 'flecha') { const d = datosF; datosF = guardada; const s = largo(e); datosF = d; ev.flecha(s - s0); }
    else { if (!cola) requestAnimationFrame(() => { const x = cola; cola = null; if (x) lleva(x); }); cola = e; }
  }, true);
  const fin = e => {
    if (e.target !== lienzo && !modo) return; dedos = Math.max(0, dedos - 1);
    if (modo === 'pincel') { for (const x of pasos) ev.trazo('sigue', bajoDedo(x)); pasos = []; modo = ''; ev.trazo('termina'); return; }
    if (modo) { e.stopPropagation(); const f = modo === 'forma', x = cola; modo = ''; ini = cola = null; if (f) { if (x) lleva(x); ev.soltada(); } return; } // si se soltó antes de dibujar, falta el último movimiento
    if (e.type === 'pointerup' && ini && Math.hypot(e.clientX - ini[0], e.clientY - ini[1]) < 9 && performance.now() - ini[2] < 450) ev.toque(tocada(e));
    ini = null;
  };
  caja.addEventListener('pointerup', fin, true); caja.addEventListener('pointercancel', fin, true);
}

/* ---------- cámara ---------- */
export function encuadrar(c, dir) {
  const o = new T.Vector3(...c.centro), rad = Math.max(8, Math.hypot(...c.tam) / 2), a = Math.min(1, cam.aspect);
  const d = dir ? new T.Vector3(...dir).normalize() : cam.position.clone().sub(ctl.target).normalize();
  ctl.target.copy(o); cam.position.copy(o).addScaledVector(d, rad / Math.sin(cam.fov * Math.PI / 360) / a * 1.12); ctl.update(); listo = true;
  const s = Math.max(60, rad * 1.6); Object.assign(sol.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 1500 }); sol.shadow.camera.updateProjectionMatrix();
  sol.target.position.copy(o); sol.position.copy(o).add(new T.Vector3(-140, -200, 330)); sombra();
}
export const tirador = () => { const b = lienzo.getBoundingClientRect(), [x, y] = pantalla(datosF.o.clone().addScaledVector(datosF.n, porPixel(datosF.o) * 21 * 2.7)); return [b.left + x, b.top + y]; };
export const enPantalla = p => { const b = lienzo.getBoundingClientRect(), [x, y] = pantalla(new T.Vector3(...p)); return [b.left + x, b.top + y]; };
export const dondeCamara = () => cam.position.toArray().map(x => Math.round(x * 100)).join();
export const foto = () => { r.render(esc, cam); return lienzo.toDataURL('image/png'); };
