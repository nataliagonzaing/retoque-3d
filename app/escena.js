// La vista 3D: cama, piezas, cámara y lo que se toca con el dedo. Se redibuja solo cuando algo cambia, para cuidar la batería.
import * as T from '../lib/three.module.min.js';
import { OrbitControls } from '../lib/OrbitControls.js';
import { normalTri, unidad, vecinos, despintar } from './malla.js';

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

function geometria(p, colores) {
  const { v, t } = p, n = t.length / 3, N = new Float32Array(3 * n), nv = v.length / 3;
  for (let i = 0; i < n; i++) N.set(unidad(normalTri(p, i)), 3 * i);
  const ini = new Uint32Array(nv + 1); for (const a of t) ini[a + 1]++; for (let i = 0; i < nv; i++) ini[i + 1] += ini[i];
  const lista = new Uint32Array(3 * n), pos = ini.slice(); for (let i = 0; i < 3 * n; i++) lista[pos[t[i]]++] = (i / 3) | 0;
  const esquina = (i, k) => { // suaviza lo redondeado y deja firmes los cantos
    const a = t[3 * i + k], x = N[3 * i], y = N[3 * i + 1], z = N[3 * i + 2]; let sx = 0, sy = 0, sz = 0;
    for (let q = ini[a]; q < ini[a + 1]; q++) { const j = 3 * lista[q]; if (N[j] * x + N[j + 1] * y + N[j + 2] * z > LIM) { sx += N[j]; sy += N[j + 1]; sz += N[j + 2]; } }
    const l = Math.hypot(sx, sy, sz) || 1; return [sx / l, sy / l, sz / l];
  };
  const g = new T.BufferGeometry();
  if (!p.pintura) {
    const P = new Float32Array(9 * n), Q = new Float32Array(9 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = 3 * t[3 * i + k], o = 9 * i + 3 * k; P[o] = v[a]; P[o + 1] = v[a + 1]; P[o + 2] = v[a + 2]; Q.set(esquina(i, k), o); }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(Q, 3)); return g;
  }
  const P = [], Q = [], C = [], tri = [], cols = [p.color, ...colores.keys()].map(k => new T.Color(colores[k] || '#cccccc'));
  for (let i = 0; i < n; i++) {
    const V = [0, 1, 2].map(k => { const a = 3 * t[3 * i + k]; return [v[a], v[a + 1], v[a + 2]]; }), c = p.pintura[i];
    if (!c || c.length <= 2) { const s = !c ? 0 : c.length === 1 ? parseInt(c, 16) >> 2 : parseInt(c[0], 16) + 3, o = cols[s] || cols[0]; for (let k = 0; k < 3; k++) { P.push(...V[k]); Q.push(...esquina(i, k)); C.push(o.r, o.g, o.b); } tri.push(i); }
    else despintar(c, ...V, (a, b, d, s) => { const o = cols[s] || cols[0]; P.push(...a, ...b, ...d); for (let k = 0; k < 3; k++) { Q.push(N[3 * i], N[3 * i + 1], N[3 * i + 2]); C.push(o.r, o.g, o.b); } tri.push(i); });
  }
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Q, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.tri = tri; return g;
}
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

const hechas = new WeakMap(); // no rehace lo que no cambió
export function mostrar(piezas, colores, activa = -1) {
  const firma = p => p.color + colores.join() + (p.pintura ? 'p' : '');
  for (const m of mallas) { grupo.remove(m); if (!piezas.includes(m.pieza)) { m.geometry.dispose(); m.canto?.geometry.dispose(); m.material.dispose(); hechas.delete(m.pieza); } }
  mallas = piezas.map((p, i) => {
    let m = hechas.get(p);
    if (!m || m.firma !== firma(p)) {
      m = new T.Mesh(geometria(p, colores), new T.MeshStandardMaterial({ roughness: .62, metalness: 0, color: p.pintura ? '#fff' : colores[p.color] || '#ccc', vertexColors: !!p.pintura, side: p.cerrada ? T.FrontSide : T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      m.castShadow = m.receiveShadow = true; m.pieza = p; m.firma = firma(p);
      const c = cantos(p); if (c) { m.canto = new T.LineSegments(c, new T.LineBasicMaterial({ transparent: true })); m.add(m.canto); lineas(m); }
      hechas.set(p, m);
    }
    m.num = i; m.visible = p.visible !== false; m.material.emissive.set(i === activa ? css('--acento') : '#000'); m.material.emissiveIntensity = .07; lineas(m); if (i === activa && m.canto) { m.canto.material.color.set(css('--acento')); m.canto.material.opacity = 1; }
    m.matrixAutoUpdate = false; m.matrix.identity(); grupo.add(m); return m;
  });
  sombra();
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

/* ---------- tocar ---------- */
const rayo = new T.Raycaster();
const apuntar = e => { const b = lienzo.getBoundingClientRect(); rayo.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); };
export function tocada(e) {
  apuntar(e); const h = rayo.intersectObjects(mallas.filter(m => m.visible), false)[0]; if (!h) return null;
  return { num: h.object.num, tri: h.object.geometry.tri?.[h.faceIndex] ?? h.faceIndex, p: h.point.toArray() };
}
// eventos: { toque(donde), flecha(delta, fin), puedeForma(), forma(donde, fin) }
export function gestos(ev) {
  let ini = null, modo = '', s0 = 0, dedos = 0;
  const largo = e => { // cuánto avanzó el dedo a lo largo de la flecha
    apuntar(e); const { o, n } = datosF, d = rayo.ray.direction, w = o.clone().sub(rayo.ray.origin), b = n.dot(d), den = 1 - b * b;
    return den < .06 ? -e.clientY * porPixel(o) : (b * w.dot(d) - w.dot(n)) / den;
  };
  const cerca = (e, p, max) => { const b = lienzo.getBoundingClientRect(), [x, y] = pantalla(p); return Math.hypot(e.clientX - b.left - x, e.clientY - b.top - y) < max; };
  let guardada = null;
  caja.addEventListener('pointerdown', e => {
    if (e.target !== lienzo) return; dedos++; if (dedos > 1) { ini = null; return; }
    ini = [e.clientX, e.clientY, performance.now()]; modo = '';
    if (datosF) { const k = porPixel(datosF.o) * 21; if (cerca(e, datosF.o.clone().addScaledVector(datosF.n, k * 2.7), 38)) { modo = 'flecha'; guardada = { ...datosF }; s0 = largo(e); } }
    const f = !modo && ev.puedeForma(); if (f && cerca(e, new T.Vector3(...f), 34)) modo = 'forma';
    if (modo) { e.stopPropagation(); e.preventDefault(); lienzo.setPointerCapture(e.pointerId); }
  }, true);
  let cola = null;
  caja.addEventListener('pointermove', e => {
    if (!modo) return; e.stopPropagation();
    if (modo === 'flecha') { const d = datosF; datosF = guardada; const s = largo(e); datosF = d; ev.flecha(s - s0); }
    else { if (!cola) requestAnimationFrame(() => { const x = cola; cola = null; const h = x && tocada(x); if (h) ev.forma(h); }); cola = e; }
  }, true);
  const fin = e => {
    if (e.target !== lienzo && !modo) return; dedos = Math.max(0, dedos - 1);
    if (modo) { e.stopPropagation(); modo = ''; ini = null; return; }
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
export const foto = () => { r.render(esc, cam); return lienzo.toDataURL('image/png'); };
