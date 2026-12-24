// Une todo: qué piezas hay, qué herramienta está activa y qué pasa con cada botón.
import Fabrica from '../lib/manifold.js';
import binario from '../lib/manifold-wasm.js';
import * as G from './malla.js';
import * as V from './escena.js';
import * as C from './pintura.js';
import * as L from './llavero.js';
const { bola, franja, codigo, cambiarBase } = C;
import { leer, escribirSTL, escribir3MF, COLORES } from './formatos.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const n1 = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d || 0).toLocaleString('es-AR', { maximumFractionDigits: d });
const num = s => parseFloat(String(s).trim().replace(',', '.'));
const E = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const nativo = window.Nativo; // solo existe adentro del APK

/* ---------- estado ---------- */
let D = { piezas: [], filamentos: COLORES.slice(), nombre: 'Pieza', llavero: null }, atras = [], adelante = [], util = 'cara', activa = -1, sel = null, ejemplo = true;
const o = { // lo último que se usó en cada herramienta
  soloPlana: false, d: 5, margen: 0, eje: 2, giro: 0, modo: 'girar', mov: [0, 0, 0], igual: true, tam: null, corte: null, queda: 'dos',
  tipo: 'agujero', op: 'resta', pasante: true, lugar: null, vuelta: 0, dx: 0, dy: 0, letra: 'recta', texto: 'Hola',
  parte: 'imagen', // qué se está ajustando del llavero
  pinta: { modo: 'pincel', tinta: 2, pincel: 5, cuida: false, desde: 0, hasta: 2, num: -1 },
  f: { ancho: 10, largo: 10, alto: 5, punta: 4, agujero: 5, grosor: 3, hundir: .1 },
};
const visibles = () => D.piezas.filter(p => p.visible !== false), elegidas = () => activa < 0 ? D.piezas.map((_, i) => i) : [activa];
const nombre = i => D.piezas[i].nombre || 'Pieza ' + (i + 1);

let tanda = '', cuando = 0; // los toques seguidos de un mismo control se deshacen juntos
function cambiar(piezas, extra = {}, clave = '') {
  const sigue = clave && clave === tanda && performance.now() - cuando < 1500 && atras.length; tanda = clave; cuando = performance.now();
  if (!sigue) atras.push(D); if (atras.length > 150) atras.shift(); adelante = [];
  for (const pesa = () => { const u = new Set(atras.flatMap(d => d.piezas.flatMap(p => [p.v.buffer, p.t.buffer]))); let s = 0; for (const b of u) s += b.byteLength; return s; }; atras.length > 3 && pesa() > 4e8;) atras.shift(); // lo compartido se cuenta una vez
  D = { ...D, piezas, ...extra }; refrescar();
}
let agarrado = false; const enCampo = () => util === 'llavero' && (agarrado || document.activeElement?.matches('#panel input')); // mientras se escribe o se arrastra, el panel no se rearma
function refrescar() {
  if (activa >= D.piezas.length) activa = -1; if (util === 'llavero' && !D.llavero) util = 'cara'; soltar(); pintar(); enCampo() ? medidas() : panel(); guardarLuego();
}
const pintar = () => V.mostrar(D.piezas, D.filamentos, D.piezas.length > 1 && ['tamano', 'ubicar', 'piezas', 'cortar'].includes(util) ? activa : -1);
function soltar() { sel = null; o.pinta.num = -1; V.verTrazo(); o.lugar = null; o.tam = null; o.giro = 0; o.mov = [0, 0, 0]; o.corte = null; V.resaltar(); V.fantasma(); V.ponerFlecha(); V.planoCorte(); }
function volver(de, a) { if (!de.length) return; tanda = ''; clearTimeout(tLlav); pide = null; a.push(D); D = de.pop(); refrescar(); }

/* ---------- avisos y espera ---------- */
let tPanel, tAviso; const avisar = (t, ms = 3200) => { $('#aviso').hidden = false; $('#aviso span').textContent = t; clearTimeout(tAviso); tAviso = setTimeout(() => $('#aviso').hidden = true, ms); };
async function trabajar(texto, f) { // deja dibujar el cartel antes de ocupar el procesador
  $('#espera').hidden = false; $('#espera span').textContent = texto; await new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)));
  try { return await f(); } catch (e) { fallo(e); } finally { $('#espera').hidden = true; }
}
const fallo = e => { console.error(e); avisar(MENSAJE[e.message] || (e.message?.length > 25 ? e.message : 'No se pudo hacer ese cambio. La pieza quedó como estaba.'), 5200); };
const MENSAJE = { vacia: 'Con ese cambio no quedaría nada de la pieza.', margen: 'El margen es más grande que la cara.', curva: 'Es demasiado para esa superficie curva: probá con una medida más chica.' };
const cerrada = p => p.cerrada || (avisar('Esta malla tiene huecos que no pude cerrar. Podés escalarla, girarla y exportarla, pero no cambiarle la forma.', 6000), false);

/* ---------- herramientas ---------- */
const UTIL = {
  llavero: ['Llavero', 'M12 21a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13M12 8a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M9.500 14.500l1.800 1.800 3.400-3.400'],
  cara: ['Cara', 'M4 15.500 12 20l8-4.500M4 15.500 12 11l8 4.500M12 11V3M9 6l3-3 3 3'],
  pintar: ['Pintar', 'M14.500 4.500 19.500 9.500 11 18H6v-5zM12 7l5 5M3.500 21h17'],
  tamano: ['Tamaño', 'M4 20h9v-9H4zM13 4h7v7M20 4l-6 6'],
  ubicar: ['Ubicar', 'M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500'],
  forma: ['Formas', 'M12 3l7 4v8l-7 4-7-4V7zM5 7l7 4 7-4M12 11v8'],
  cortar: ['Cortar', 'M3 12h18M6 9V5h12v4M6 15v4h12v-4'],
  piezas: ['Piezas', 'M4 4h7v7H4zM13 13h7v7h-7zM16.500 4v7M13 7.500h7M4 16.500h7'],
};
$('nav').innerHTML = Object.entries(UTIL).map(([k, [t, p]]) => `<button data-u="${k}">${I(p)}${t}</button>`).join('');
function elegirUtil(k) { util = util === k ? '' : k; soltar(); if (util === 'cortar') o.corte = null; pintar(); panel(); }

const seg = (id, ops, v) => `<div class="seg" role="group">${ops.map(([k, t]) => `<button data-a="${id}" data-x="${k}" aria-pressed="${String(v) === String(k)}">${E(t)}</button>`).join('')}</div>`;
const paso = (id, t, v, u = 'mm', inc = 1, d = 2) => `<div class="dato">${t}<div class="paso"><button data-menos="${id}" data-i="${inc}" aria-label="Menos ${t}">−</button><label><input id="i-${id}" data-n="${id}" inputmode="decimal" autocomplete="off" aria-label="${t}" value="${n1(v, d)}"><span>${u}</span></label><button data-mas="${id}" data-i="${inc}" aria-label="Más ${t}">+</button></div></div>`;
const muestras = (a, v) => D.filamentos.map((c, i) => `<button data-a="${a}" data-x="${i}" aria-pressed="${v === i}" aria-label="Filamento ${i + 1}" style="background:${c};color:${claro(c) ? '#111' : '#fff'}">${i + 1}</button>`).join('');
const claro = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * .3 + g * .59 + b * .11 > 140; };
const ambito = () => D.piezas.length < 2 ? '' : seg('activa', [[-1, 'Todo'], ...(activa < 0 ? [[0, 'Una pieza']] : [[activa, nombre(activa)]])], activa);

const FORMAS = {
  agujero: ['Agujero', 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6', ['ancho:Diámetro']],
  texto: ['Texto', 'M5 6V4h14v2M12 4v16M9 20h6', ['ancho:Alto de letra']],
  ojal: ['Ojal', 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4M4 20v-4h16v4', ['ancho:Diámetro', 'agujero:Agujero', 'grosor:Grosor']],
  cilindro: ['Cilindro', 'M5 6c0-1.700 3.100-3 7-3s7 1.300 7 3-3.100 3-7 3-7-1.300-7-3zM5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6', ['ancho:Diámetro']],
  cubo: ['Cubo', 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9', ['ancho:Ancho', 'largo:Largo']],
  esfera: ['Esfera', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12c0 1.700 4 3 9 3s9-1.300 9-3', ['ancho:Diámetro']],
  cono: ['Cono', 'M12 3 5 18c0 1.700 3.100 3 7 3s7-1.300 7-3z', ['ancho:Base', 'punta:Punta']],
  hexagono: ['Tuerca', 'M7.500 4h9L21 12l-4.500 8h-9L3 12z', ['ancho:Entre caras']],
};

function panel() {
  clearTimeout(tPanel);
  $$('nav button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.u === util); if (b.dataset.u === 'llavero') b.hidden = !D.llavero; }); $('#deshacer').disabled = !atras.length; $('#rehacer').disabled = !adelante.length;
  const p = $('#panel'), sube = p.scrollTop; let h = '', guia = '';
  if (!D.piezas.length) guia = 'Abrí una pieza o una imagen para empezar';
  else if (util === 'cara') {
    if (!sel) { guia = 'Tocá una cara de la pieza'; h = seg('soloPlana', [[false, 'Elegir automático'], [true, 'Solo lo plano']], o.soloPlana); }
    else {
      const z = zs(), area = z.reduce((s, x) => s + x.area, 0), dentro = o.d < 0, curva = z.some(x => !x.plana);
      h = `<div class="fila">${paso('d', dentro ? 'Hundir' : 'Extruir', o.d, 'mm', .2)}${curva ? '' : paso('margen', 'Margen del borde', o.margen, 'mm', .2)}</div>
      <button class="lleno${dentro ? ' rojo' : ''}" data-a="extruir" ${o.d ? '' : 'disabled'}>${dentro ? 'Hundir' : 'Extruir'} ${n1(Math.abs(o.d), 2)} mm</button>
      <div class="fila"><button class="linea" data-a="apoyar" ${curva ? 'disabled' : ''}>Apoyar en la cama</button><button class="linea" data-a="nada">Soltar</button></div>
      <p class="nota">${z.length > 1 ? z.length + ' caras' : 'Cara'} de ${n1(area, 0)} mm²</p>`;
      guia = curva ? 'La superficie crece pareja' : 'Arrastrá la flecha o sumá otra cara';
    }
  } else if (util === 'llavero') [h, guia] = panelLlavero();
  else if (util === 'pintar') {
    const q = o.pinta, listo = q.modo === 'franja' && D.piezas[q.num];
    guia = { pincel: 'Un dedo pinta, con dos girás', cara: 'Tocá la cara que querés pintar', franja: 'Tocá la pieza a la altura que querés', toda: 'Tocá la pieza que querés pintar' }[q.modo];
    h = `${seg('modoP', [['pincel', 'Pincel'], ['cara', 'Cara'], ['franja', 'Franja'], ['toda', 'Toda']], q.modo)}
    <div class="fila"><div class="tintas">${muestras('tinta', q.tinta)}</div><button class="linea fijo" data-a="colores">Colores</button></div>
    ${q.modo === 'pincel' ? `<div class="fila"><input type="range" id="i-pincelR" data-r="pincel" min="1" max="30" step="0.5" value="${q.pincel}" aria-label="Tamaño del pincel"><div class="fijo" style="width:150px">${paso('pincel', 'Tamaño', q.pincel, 'mm', .5)}</div></div><label class="marca"><input type="checkbox" id="i-cuida" ${q.cuida ? 'checked' : ''}>No pasarme de la cara</label>` : ''}
    ${q.modo === 'franja' ? `<div class="fila">${paso('desde', 'Desde', q.desde, 'mm', .2)}${paso('hasta', 'Hasta', q.hasta, 'mm', .2)}</div><button class="lleno" data-a="franja" ${listo ? '' : 'disabled'}>Pintar la franja</button>` : ''}
    <button class="linea" data-a="despintar" ${D.piezas.some(p => p.pintura) ? '' : 'disabled'}>Quitar toda la pintura</button>`;
  } else if (util === 'tamano') {
    const c = G.caja(elegidas().map(i => D.piezas[i])), t = o.tam || c.tam; o.base = c;
    h = `${ambito()}<div class="fila">${['Ancho X', 'Largo Y', 'Alto Z'].map((n, k) => paso('t' + k, n, t[k], '', 1)).join('')}</div>
    <div class="fila"><input type="range" id="i-pct" data-r="pct" min="10" max="300" step="1" value="${Math.round(t[0] / c.tam[0] * 100)}" aria-label="Porcentaje"><b class="fijo" id="pct" style="width:58px;text-align:right">${n1(t[0] / c.tam[0] * 100)} %</b></div>
    <div class="fila"><button class="linea" data-a="igual" aria-pressed="${o.igual}">${I('M8 11V8a4 4 0 0 1 8 0v3M5 11h14v9H5z')}Proporcional</button><button class="linea" data-a="pulgadas">De pulgadas a mm</button></div>
    <button class="lleno" data-a="escalar" ${o.tam ? '' : 'disabled'}>Aplicar tamaño</button>`;
  } else if (util === 'ubicar') {
    const E3 = [[0, 'X'], [1, 'Y'], [2, 'Z']];
    h = `${ambito()}${seg('modo', [['girar', 'Girar'], ['mover', 'Mover'], ['espejo', 'Espejo']], o.modo)}`;
    if (o.modo === 'girar') h += `<div class="fila">${seg('eje', E3, o.eje)}<button class="linea fijo" data-a="g90" data-x="-90">−90°</button><button class="linea fijo" data-a="g90" data-x="90">+90°</button></div>
      <div class="fila"><input type="range" id="i-giroR" data-r="giro" min="-180" max="180" step="1" value="${o.giro}" aria-label="Ángulo"><div class="fijo" style="width:150px">${paso('giro', 'Ángulo', o.giro, '°', 1)}</div></div><button class="lleno" data-a="girar" ${o.giro ? '' : 'disabled'}>Aplicar giro</button>`;
    else if (o.modo === 'mover') h += `<div class="fila">${['X', 'Y', 'Z'].map((n, k) => paso('m' + k, n, o.mov[k], '', 1)).join('')}</div><div class="fila"><button class="linea" data-a="centrar">Centrar en la cama</button><button class="lleno" data-a="mover" ${o.mov.some(Boolean) ? '' : 'disabled'}>Mover</button></div>`;
    else h += `<div class="fila">${E3.map(([k, t]) => `<button class="linea" data-a="espejo" data-x="${k}">Espejo ${t}</button>`).join('')}</div>`;
  } else if (util === 'forma') {
    const F = FORMAS[o.tipo], quita = o.op === 'resta', hondo = quita && o.pasante;
    guia = o.lugar ? 'Arrastrala o tocá otro lugar' : 'Tocá la pieza donde la querés poner';
    h = `<div class="tira">${Object.entries(FORMAS).map(([k, [t, p]]) => `<button data-a="tipo" data-x="${k}" aria-pressed="${k === o.tipo}">${I(p)}${t}</button>`).join('')}</div>
    ${o.tipo === 'texto' ? `<input class="texto" id="i-texto" maxlength="40" value="${E(o.texto)}" aria-label="Texto" autocomplete="off">${seg('letra', [['recta', 'Recta'], ['redonda', 'Redonda'], ['cursiva', 'Cursiva']], o.letra)}` : ''}
    ${o.tipo === 'agujero' || o.tipo === 'ojal' ? '' : seg('op', [['suma', 'Sumar'], ['resta', 'Restar'], ['suelta', 'Aparte']], o.op)}
    <div class="fila">${F[2].map(x => { const [k, t] = x.split(':'); return paso(k, t, o.f[k], 'mm', .5); }).join('')}${o.tipo === 'ojal' || o.tipo === 'esfera' || hondo ? '' : paso('alto', quita ? 'Profundidad' : o.tipo === 'texto' ? 'Relieve' : 'Alto', o.f.alto, 'mm', .2)}</div>
    ${quita && o.tipo !== 'esfera' ? `<label class="marca"><input type="checkbox" id="i-pasante" ${o.pasante ? 'checked' : ''}>Atraviesa toda la pieza</label>` : ''}
    ${o.lugar ? `<div class="fila">${paso('dx', 'Al costado', o.dx, 'mm', .5)}${paso('dy', 'Hacia arriba', o.dy, 'mm', .5)}${paso('vuelta', 'Giro', o.vuelta, '°', 15)}</div><div class="fila fin"><button class="linea" data-a="alcentro">Centrar</button><button class="lleno${quita ? ' rojo' : ''}" data-a="poner">${quita ? 'Restar' : o.op === 'suma' ? 'Sumar' : 'Agregar'}</button></div>` : ''}`;
  } else if (util === 'cortar') {
    const c = G.caja(elegidas().map(i => D.piezas[i])); o.corte ??= c.centro[o.eje]; o.corte = Math.min(c.max[o.eje], Math.max(c.min[o.eje], o.corte));
    const L = [['Izquierda', 'Derecha'], ['Adelante', 'Atrás'], ['Abajo', 'Arriba']][o.eje];
    h = `${ambito()}${seg('ejeC', [[2, 'Horizontal'], [0, 'A lo ancho'], [1, 'A lo largo']], o.eje)}
    <div class="fila"><input type="range" id="i-corteR" data-r="corte" min="${c.min[o.eje]}" max="${c.max[o.eje]}" step="0.1" value="${o.corte}" aria-label="Posición del corte"><div class="fijo" style="width:150px">${paso('corte', 'Posición', o.corte - (o.eje === 2 ? 0 : c.min[o.eje]), 'mm', .2)}</div></div>
    ${seg('queda', [['dos', 'Las dos partes'], ['0', L[0]], ['1', L[1]]], o.queda)}<button class="lleno rojo" data-a="cortar">Cortar</button>`;
    V.planoCorte(o.eje, o.corte, c);
  } else if (util === 'piezas') {
    const a = D.piezas[activa]; guia = D.piezas.length > 1 && !a ? 'Tocá una pieza para elegirla' : '';
    h = `<div class="lista">${D.piezas.map((p, i) => `<div class="${i === activa ? 'si' : ''}"><button class="n" data-a="activa" data-x="${i === activa ? -1 : i}"><i style="background:${D.filamentos[p.color] || '#ccc'}"></i><b>${E(nombre(i))}</b></button><button class="o" data-a="ver" data-x="${i}" aria-label="${p.visible === false ? 'Mostrar' : 'Ocultar'} ${E(nombre(i))}">${I(p.visible === false ? 'M4 4l16 16M9.500 5.500C15.500 4 20 9 21.500 12c-.6 1.200-1.500 2.500-2.700 3.600M6 7.500C4.300 8.800 3.100 10.500 2.500 12c1.500 3 5 6.500 9.500 6.500 1.300 0 2.500-.3 3.600-.8' : 'M2.500 12C4 9 7.500 5.500 12 5.500S20 9 21.500 12C20 15 16.500 18.500 12 18.500S4 15 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6')}</button></div>`).join('')}</div>
    ${a || D.piezas.length === 1 ? `<div class="color"><span>Filamento</span>${muestras('color', (a || D.piezas[0]).color)}</div>
    <div class="fila"><button class="linea" data-a="duplicar">Duplicar</button><button class="linea" data-a="separar">Separar</button>${D.piezas.length > 1 ? '<button class="linea" data-a="borrar">Borrar</button>' : ''}</div>` : ''}
    <div class="fila">${D.piezas.length > 1 ? '<button class="linea" data-a="unir">Unir todas</button>' : ''}<button class="linea" data-a="colores">Cambiar los colores</button></div>`;
  }
  p.innerHTML = h; p.scrollTop = sube; $('#guia').hidden = !guia; $('#guia span').textContent = guia; if (util === 'llavero') V.fantasma(aroActual()); medidas();
}
function medidas() {
  const c = D.piezas.length ? G.caja(visibles().length ? visibles() : D.piezas) : null, t = o.tam && activa < 0 ? o.tam : c?.tam;
  $('#archivo b').textContent = D.piezas.length ? D.nombre : 'Retoque 3D'; $('#archivo span').textContent = t ? t.map(x => n1(x)).join('\u2009×\u2009') + ' mm' : 'STL y 3MF';
  $('#exportar').disabled = !D.piezas.length;
}

/* ---------- cara ---------- */
const zs = () => G.zonas(D.piezas[sel.num], sel.tris);
function verCara() { // muestra cómo va a quedar antes de tocar la pieza
  const p = D.piezas[sel.num], z = zs(), a = z.find(x => x.tris.includes(sel.toque.tri)) || z[z.length - 1]; let cs = []; try { if (o.d) cs = G.cuerpos(p, z, o.d, o.margen); } catch (e) { avisar(MENSAJE[e.message] || 'Esa medida no se puede.'); }
  V.resaltar(p, sel.tris); V.fantasma(cs, o.d < 0); const c = a.plana ? a.c : sel.toque.p, n = a.plana ? a.n : G.unidad(G.normalTri(p, sel.toque.tri));
  V.ponerFlecha(G.suma(c, n, o.d), n, (o.d > 0 ? '+' : '') + n1(o.d, 2) + ' mm', o.d < 0);
}
function tocarCara(h) {
  if (!h) return; const p = D.piezas[h.num]; if (!cerrada(p)) return;
  if (sel?.num === h.num && sel.tris.has(h.tri)) { const z = zs().find(z => z.tris.includes(h.tri)); z.tris.forEach(i => sel.tris.delete(i)); if (!sel.tris.size) { soltar(); return panel(); } }
  else { const r = G.caraDe(p, h.tri, o.soloPlana); if (sel?.num === h.num) r.forEach(i => sel.tris.add(i)); else { sel = { num: h.num, tris: r }; o.d ||= 5; } sel.toque = h; }
  verCara(); panel();
}

/* ---------- pintar ---------- */
let trazo = null; const tinta = p => o.pinta.tinta === p.color ? 0 : o.pinta.tinta + 1; // pintar con el color de la pieza es borrar
const conPieza = (num, q) => cambiar(D.piezas.map((x, i) => i === num ? q : x));
function pincelar(que, h) { // un trazo: empieza, sigue, se muestra y termina
  if (que === 'empieza') { const p = D.piezas[h.num]; trazo = { num: h.num, p, arboles: new Map(), k: tinta(p), dentro: o.pinta.cuida ? G.caraDe(p, h.tri) : null, r: o.pinta.pincel / 2 }; trazo.lim = Math.min(.45, Math.max(.2, trazo.r / 8)); }
  if (!trazo) return; const t = trazo;
  if (que === 'empieza' || que === 'sigue') {
    if (!h || h.num !== t.num) { t.ult = null; return; } const u = t.ult, largo = u ? Math.hypot(...G.resta(h.p, u.p)) : 0, salto = !u || largo > 6 * t.r + 6, n = salto ? 1 : Math.ceil(largo / (t.r * .4));
    for (let i = 1; i <= n; i++) { const c = salto ? h.p : G.suma(u.p, G.resta(h.p, u.p), i / n); t.toco = G.pincelada(t.p, t.arboles, bola(c, t.r), salto || i === n ? [h.tri, ...(salto ? [] : t.toco)] : t.toco, h.n, t.k, t.lim, t.dentro); }
    t.ult = h; if (que === 'sigue') return;
  }
  if (que === 'anula') { trazo = null; V.verTrazo(); return V.verPincel(); }
  if (que === 'termina') { trazo = null; V.verPincel(); if (t.arboles.size) conPieza(t.num, G.conPintura(t.p, t.arboles)); return; }
  V.verTrazo(t.num, t.arboles, D.filamentos); if (t.ult) V.verPincel(t.ult, t.r, D.filamentos[o.pinta.tinta]);
}
function tocarPintura(h) {
  if (!h) return; const p = D.piezas[h.num], q = o.pinta;
  if (q.modo === 'cara') { const c = codigo(tinta(p)), t = Array.from(p.pintura || Array(p.t.length / 3).fill('')); for (const i of G.caraDe(p, h.tri)) t[i] = c; conPieza(h.num, { ...p, pintura: t.some(Boolean) ? t : null }); }
  else if (q.modo === 'toda') conPieza(h.num, { ...p, color: q.tinta, pintura: null });
  else if (q.modo === 'franja') { const a = q.hasta - q.desde, z = Math.round((h.p[2] - a / 2) * 5) / 5; q.num = h.num; q.desde = Math.max(0, z); q.hasta = q.desde + a; verFranja(); panel(); }
}
function verFranja() { const q = o.pinta, p = D.piezas[q.num]; if (p && q.modo === 'franja') V.verTrazo(q.num, G.pintarZona(p, franja(q.desde, q.hasta), q.tinta + 1, .5), D.filamentos); }

/* ---------- llavero ---------- */
let pide = null, tLlav, encuadre = 54; // pide: lo que se tocó y todavía no se armó
const DE_CERO = { fondo: 'afuera', tol: 18, n: 0, suave: 3, fino: true, mide: 50, relieve: .8, modo: 'parejo', forma: 'contorno', borde: 2, espesor: 3, base: null, sinRelieve: [], conOjal: true, ancho: 8, agujero: 4, afuera: 2, p: null };
const ql = () => pide?.q || { ...DE_CERO, ...D.llavero.q }, LIM = { mide: [8, 250], relieve: [.2, 10], borde: [0, 30], espesor: [.6, 30], ancho: [4, 40], agujero: [1.5, 36], afuera: [-30, 18], tol: [4, 70], suave: [0, 10], n: [1, 4] };
const DE_IMAGEN = ['fondo', 'tol', 'n'], DE_ZONAS = ['suave', 'fino', 'mide']; // lo que obliga a leer de nuevo la imagen, y lo que obliga a rehacer los bordes
let zonasDe = {}; // lo último que se calculó de la imagen: cambiar el ojal o la base no la vuelve a leer
function zonasL(img, q) {
  const f = l => l.map(x => q[x]).join(), k = f(DE_IMAGEN), k2 = f(DE_ZONAS), t = performance.now(); if (zonasDe.img !== img || zonasDe.k !== k) zonasDe = { img, k, s: L.separarColores(img, q) };
  if (zonasDe.k2 !== k2) { zonasDe.k2 = k2; zonasDe.b = zonasDe.s.vacia ? { vacia: true } : L.zonas(zonasDe.s, q); tardo = performance.now() - t; } return zonasDe;
}
let tardo = 0;
function rehacer(dq, clave = '') {
  pide = { q: { ...ql(), ...dq }, clave }; clearTimeout(tLlav); const pesa = [...DE_IMAGEN, ...DE_ZONAS].includes(clave);
  const va = () => {
    if (pesa && agarrado && tardo > 150) return tLlav = setTimeout(va, 80); // en un celular lento, el deslizador espera a que lo suelten
    const x = pide; pide = null; if (!x || !D.llavero) return; const f = () => armarLlavero(x.q, x.clave);
    if (pesa && !enCampo()) return trabajar('Leyendo la imagen…', f); try { f(); } catch (e) { fallo(e); }
  }; tLlav = setTimeout(va, clave ? 110 : 0);
}
function armarLlavero(q, clave, img = D.llavero.img, nuevo) {
  const { s, b } = zonasL(img, q); if (s.vacia || b.vacia) throw Error(q.fondo === 'dejar' ? 'La imagen quedó vacía. Probá con otra.' : 'Con ese ajuste se borró toda la imagen. Probá sacando menos fondo o dejándolo.');
  const viejo = nuevo ? null : D.llavero, cols = s.colores, k = q.mide / Math.max(b.ancho, b.alto); let fil = D.filamentos, base = q.base, sin = q.sinRelieve;
  if (viejo?.colores.join() !== cols.join()) { // cambió la paleta: lo que se eligió a mano se mantiene si el color sigue estando
    const era = viejo ? cols.map(c => viejo.colores.findIndex(x => L.distintos(x, c) < 12)) : []; sin = sin.length ? cols.flatMap((_, i) => sin.includes(era[i]) ? [i] : []) : sin;
    const l = cols.map((c, i) => era[i] >= 0 && viejo.colores[era[i]] !== D.filamentos[era[i]] ? D.filamentos[era[i]] : c); for (const c of ['#2b2f36', '#e8e4da', '#d8432f', '#f0b429', '#2f6fd1', '#3f9b57']) if (l.length < 4 && l.every(x => L.distintos(x, c) > 18)) l.push(c);
    const eraBase = viejo && D.filamentos[base]; fil = l; base = q.baseElegida && eraBase ? l.reduce((a, c, i) => L.distintos(c, eraBase) < L.distintos(l[a], eraBase) ? i : a, 0) : null;
  }
  if (base === null) { // la base va en el color oscuro del dibujo. Si no tiene, en el que menos toca el contorno: contrasta y no suma otro filamento
    const orden = l => l.sort((a, c) => a[0] - c[0]), o1 = orden(fil.map((c, i) => [L.luz(c), i])), del = orden(cols.map((_, i) => [L.luz(fil[i]), i]));
    base = cols.length === 1 ? o1[L.luz(fil[0]) < 90 ? o1.length - 1 : 0][1] : del[0][0] < 70 ? del[0][1] : b.orilla.indexOf(Math.min(...b.orilla));
  }
  q = { ...q, base, sinRelieve: sin }; q.agujero = Math.min(q.agujero, q.ancho - 2); q.afuera = Math.max(-30, Math.min(q.afuera, q.ancho / 2 - .6));
  const zonas = b.zonas.map((p, i) => ({ ve: !sin.includes(i), polis: p.map(l => l.map(([x, y]) => [x * k, y * k])) })), r = G.llavero(zonas, b.todo.map(l => l.map(([x, y]) => [x * k, y * k])), { ...q, ojal: q.conOjal ? q : null, primero: q.base }), pr = (x, nombre, color) => ({ nombre, color, pintura: null, v: x.v, t: x.t, cerrada: true, delLlavero: true });
  const hechas = [pr(r.base, 'Base', base), ...r.relieves.map(x => pr(x, L.nombreColor(fil[x.i]), x.i))], otras = nuevo ? [] : D.piezas.filter(p => !p.delLlavero), pierde = !nuevo && retocado();
  cambiar([...hechas, ...otras], { filamentos: fil, llavero: { img, q, colores: cols, transparente: s.transparente, hechas: hechas.map(p => [p.v, p.color]), contorno: r.contorno, ojal: r.ojal, finos: b.finos }, ...nuevo }, clave);
  const mayor = Math.max(...G.caja(D.piezas).tam); if (!nuevo && Math.abs(Math.log(mayor / encuadre)) > .3) { V.encuadrar(G.caja(D.piezas)); encuadre = mayor; } else if (nuevo) encuadre = mayor;
  if (pierde) avisar('Rehice el llavero desde la imagen y se fueron los retoques de las otras herramientas. Con deshacer vuelven.', 6500); else if (r.islas > 1 && nuevo) avisar('La imagen tiene ' + r.islas + ' partes sueltas: la base las une.', 5000);
}
const retocado = () => { const l = D.piezas.filter(p => p.delLlavero), h = D.llavero.hechas; return l.length !== h.length || l.some((p, i) => p.v !== h[i][0] || p.color !== h[i][1] || p.pintura); };
function cambiosL() { // cuántas veces cambia de filamento la impresora, con capas de 0,2 mm
  const { q } = D.llavero, l = D.piezas.filter(p => p.delLlavero).slice(1).map(p => p.color), d = new Set(l).size; if (!d) return 0;
  return q.modo === 'escalones' ? l.reduce((s, c, i) => s + (c !== (i ? l[i - 1] : q.base)), 0) : Math.max(0, Math.round(q.relieve / .2) - 1) * (d - 1) + (l.includes(q.base) ? d - 1 : d);
}
function panelLlavero() {
  const q = ql(), l = D.llavero, P = o.parte, P2 = (k, t, inc, u = 'mm') => paso('L_' + k, t, q[k], u, inc), barra = (k, t) => `<label class="dato">${t}<input type="range" id="i-L_${k}" data-r="L_${k}" min="${LIM[k][0]}" max="${LIM[k][1]}" step="1" value="${q[k]}"></label>`;
  let h = seg('parteL', [['imagen', 'Imagen'], ['base', 'Base'], ['ojal', 'Ojal']], P);
  if (P === 'imagen') {
    h += `<div class="fila">${P2('mide', 'Lado más largo', 1)}${P2('relieve', 'Relieve', .2)}</div>
    <div class="fila" style="align-items:end"><div class="tintas" style="flex-wrap:wrap;gap:5px">${l.colores.map((_, i) => `<button data-a="colorL" data-x="${i}" class="${q.sinRelieve.includes(i) ? 'plano' : ''}" aria-label="Color ${i + 1}: ${L.nombreColor(D.filamentos[i])}" style="background:${D.filamentos[i]};color:${claro(D.filamentos[i]) ? '#111' : '#fff'}">${i + 1}</button>`).join('')}</div><div class="fijo" style="width:112px">${paso('L_n', 'Colores', l.colores.length, '')}</div></div>
    ${l.transparente ? '' : seg('fondoL', [['afuera', 'Sacar fondo'], ['todo', 'Y los huecos'], ['dejar', 'Dejarlo']], q.fondo)}
    <div class="fila">${barra('suave', 'Suavizar los bordes')}${l.transparente || q.fondo === 'dejar' ? '' : barra('tol', 'Cuánto fondo sacar')}</div>
    <label class="marca"><input type="checkbox" id="i-finoL" ${q.fino ? 'checked' : ''}>Engrosar los trazos muy finos</label>
    ${l.colores.length - q.sinRelieve.length > 1 ? seg('modoL', [['parejo', 'Al mismo nivel'], ['escalones', 'En escalones']], q.modo) : ''}<p class="nota">${cambiosL() ? `Unos ${cambiosL()} cambios de filamento con capas de 0,2 mm.${q.modo === 'parejo' && cambiosL() > 5 ? ' En escalones gasta menos.' : ''}` : 'Sin cambios de filamento.'}</p>${l.finos > 20 ? '<p class="nota">El dibujo tiene trazos más finos que la boquilla. Si lo agrandás, quedan más nítidos.</p>' : ''}`;
  } else if (P === 'base') h += `${seg('formaL', [['contorno', 'Contorno'], ['redonda', 'Redonda'], ['recta', 'Rectangular']], q.forma)}<div class="fila">${P2('borde', 'Borde', .5)}${P2('espesor', 'Espesor', .2)}</div><div class="fila"><div class="tintas">${muestras('baseL', q.base)}</div><button class="linea fijo" data-a="colores">Colores</button></div>`;
  else h += `${seg('conOjalL', [[true, 'Con ojal'], [false, 'Sin ojal']], q.conOjal)}${q.conOjal ? `<div class="fila">${P2('ancho', 'Diámetro', .5)}${P2('agujero', 'Agujero', .5)}</div><div class="fila">${P2('afuera', 'Hacia afuera', .5)}<button class="linea" data-a="ojalArriba" style="align-self:end;height:46px">Llevar arriba</button></div>` : ''}`;
  if (retocado()) h += '<p class="nota">Retocaste el llavero con otra herramienta. Si cambiás algo acá, se arma de nuevo sin esos retoques.</p>';
  return [h, P === 'ojal' && q.conOjal ? 'Arrastrá el ojal por el borde' : P === 'imagen' ? 'Tocá un color para cambiarlo' : ''];
}
let aro = {}; const aroEn = (c, q) => { const k = [q.ancho, q.agujero, q.espesor].join(); if (aro.k !== k) { const cil = d => ({ pintura: null, ...G.forma('cilindro', { ancho: d, alto: q.espesor + .3 }) }); aro = { k, p: G.combinar(cil(q.ancho + .1), [cil(q.agujero)], 'resta') }; } return G.mover(aro.p, [c[0], c[1], -.15]); };
const aroActual = () => { const { q, ojal } = D.llavero; return o.parte === 'ojal' && ojal && !retocado() ? [aroEn(ojal.c, q)] : []; };
function llevarOjal(p) { // p: dónde está el dedo sobre la base
  const { q, contorno, ojal } = D.llavero, e = G.enBorde(contorno, p); o.ojal = [(e.p[0] - ojal.k[0]) / (ojal.t[0] || 1), (e.p[1] - ojal.k[1]) / (ojal.t[1] || 1)]; V.fantasma([aroEn([e.p[0] + e.n[0] * q.afuera, e.p[1] + e.n[1] * q.afuera], q)]);
}
const FIRMAS = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x42, 0x4d]], esImagen = (b, n = '') => FIRMAS.some(f => f.every((x, i) => b[i] === x)) || String.fromCharCode(...b.subarray(8, 12)) === 'WEBP' || String.fromCharCode(...b.subarray(4, 8)) === 'ftyp' || /\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(n);
async function abrirImagen(nombreArchivo, bytes) {
  await trabajar('Leyendo la imagen…', async () => {
    let m; try { m = await createImageBitmap(new Blob([bytes])); } catch { throw Error('No pude leer esa imagen. Probá con una en JPG, PNG o WebP.'); }
    const k = Math.min(1, 900 / Math.max(m.width, m.height)), w = Math.max(2, Math.round(m.width * k)), h = Math.max(2, Math.round(m.height * k)), c = document.createElement('canvas'); let de = m, dw = m.width, dh = m.height; // achicar de a mitades conserva los trazos finos
    const pasa = (a, b) => { const t = document.createElement('canvas'); t.width = a; t.height = b; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(de, 0, 0, a, b); de = t; dw = a; dh = b; }; while (dw > 2 * w) pasa(Math.ceil(dw / 2), Math.ceil(dh / 2));
    c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(de, 0, 0, w, h); m.close(); const img = { w, h, d: x.getImageData(0, 0, w, h).data }; let q = { ...DE_CERO }; const { s } = zonasL(img, q);
    if (!s.transparente && s.parejo < .6) q = { ...q, fondo: 'dejar', n: 4, forma: 'recta', suave: 5 }; else if (s.vacia || zonasL(img, q).b.vacia) q.fondo = 'dejar'; pide = null; $('#aviso').hidden = true; // sin un fondo liso es una foto: va entera y en 4 tonos
    ejemplo = false; activa = -1; util = 'llavero'; o.parte = 'imagen';
    armarLlavero(q, '', img, { nombre: nombreArchivo.replace(/\.\w+$/, '') || 'Llavero' }); V.encuadrar(G.caja(D.piezas), [-.22, -.75, 1.25]);
  });
}

/* ---------- tamaño, giro, movimiento ---------- */
const escala = () => { const { base: c, tam: t } = o, k = t.map((x, i) => x / c.tam[i]); return [k[0], 0, 0, 0, 0, k[1], 0, 0, 0, 0, k[2], 0, c.centro[0] * (1 - k[0]), c.centro[1] * (1 - k[1]), c.min[2] * (1 - k[2]), 1]; };
const rotar = (eje, g, c) => { const a = g * Math.PI / 180, s = Math.sin(a), q = Math.cos(a), [i, j] = [[1, 2], [2, 0], [0, 1]][eje], m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; m[5 * i] = q; m[5 * j] = q; m[4 * i + j] = s; m[4 * j + i] = -s; for (let f = 0; f < 3; f++) m[12 + f] = c[f] - (m[f] * c[0] + m[4 + f] * c[1] + m[8 + f] * c[2]); return m; };
const aplicar = (m, apoya) => { const l = elegidas(); let r = l.map(i => G.transformar(D.piezas[i], m)); if (apoya) { const z = G.caja(r).min[2]; r = r.map(p => G.mover(p, [0, 0, -z])); } cambiar(D.piezas.map((p, i) => l.includes(i) ? r[l.indexOf(i)] : p)); };
const centroDe = () => G.caja(elegidas().map(i => D.piezas[i])).centro;

/* ---------- formas ---------- */
const letras = {}; let Fuente;
async function cargarLetra(k) {
  if (letras[k]) return; Fuente ??= await import('../lib/opentype.js'); const r = await fetch(new URL('../fuentes/' + k + '.woff', import.meta.url)); letras[k] = (Fuente.default?.parse || Fuente.parse)(await r.arrayBuffer());
}
function contornos(txt, k, alto) { // pasa las curvas de cada letra a puntos, centrado en 0,0
  const f = letras[k], mide = f.charToGlyph('H').getBoundingBox(), cuerpo = alto * f.unitsPerEm / (mide.y2 - mide.y1), r = []; let l = [], x = 0, y = 0;
  const cierra = () => { if (l.length > 2) r.push(l); l = []; };
  for (const c of f.getPath(txt, 0, 0, cuerpo).commands) {
    if (c.type === 'M') { cierra(); l = [[c.x, -c.y]]; } else if (c.type === 'L') l.push([c.x, -c.y]); else if (c.type === 'Z') { cierra(); continue; }
    else for (let i = 1; i <= 7; i++) { const t = i / 7, u = 1 - t; l.push(c.type === 'Q' ? [u * u * x + 2 * u * t * c.x1 + t * t * c.x, -(u * u * y + 2 * u * t * c.y1 + t * t * c.y)] : [u ** 3 * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, -(u ** 3 * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y)]); }
    x = c.x; y = c.y;
  }
  cierra(); if (!r.length) throw Error('texto'); const a = r.flat(), xs = a.map(p => p[0]), ys = a.map(p => p[1]), mm = l => l.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [1e9, -1e9]), [x0, x1] = mm(xs), [y0, y1] = mm(ys);
  return r.map(l => l.map(p => [p[0] - (x0 + x1) / 2, p[1] - (y0 + y1) / 2]));
}
function cuerpoForma() {
  const { f, op, tipo } = o, p = D.piezas[o.lugar.num], quita = op === 'resta', SOBRE = .05; let q = { ...f }, z = 0, t = tipo === 'agujero' ? 'cilindro' : tipo;
  if (quita && t !== 'esfera') { q.alto = (o.pasante ? Math.hypot(...G.caja([p]).tam) + 1 : f.alto) + SOBRE; z = SOBRE - q.alto; if (t === 'cono') [q.ancho, q.punta] = [q.punta, q.ancho]; } // el cono restado queda ancho en la superficie: un avellanado
  else if (t !== 'esfera' && t !== 'ojal') { const h = op === 'suelta' ? 0 : o.lugar.plana ? SOBRE : Math.max(SOBRE, Math.min(q.ancho / 4, 1.5)); q.alto += h; z = -h; }
  if (t === 'texto') q.contornos = contornos(o.texto.trim() || 'A', o.letra, f.ancho);
  const { u, w } = G.ejes(o.lugar.n); let c = G.suma(G.suma(G.suma(o.lugar.p, u, o.dx), w, o.dy), o.lugar.n, z);
  if (t === 'ojal' && Math.abs(w[2]) > .9 && !o.dy) c = [c[0], c[1], o.lugar.alto <= f.grosor * 2.5 ? o.lugar.zmin + f.grosor / 2 : c[2]]; // en una chapa fina, el ojal queda al ras de la base
  return { nombre: t === 'texto' ? o.texto.trim() : FORMAS[tipo][0], color: 0, pintura: null, cerrada: true, ...G.colocar(G.forma(t, q), c, o.lugar.n, o.vuelta) };
}
function verForma() { if (!o.lugar) return V.fantasma(); try { V.fantasma([cuerpoForma()], o.op === 'resta'); } catch (e) { V.fantasma(); console.warn(e.message); } }
function ubicar(h) {
  if (!h) return; const p = D.piezas[h.num]; if (o.op !== 'suelta' && !cerrada(p)) return;
  const r = G.region(p, h.tri), z = G.zonas(p, r)[0], c = G.caja([{ v: Float32Array.from([...r].flatMap(i => [0, 1, 2].flatMap(k => [...p.v.subarray(3 * p.t[3 * i + k], 3 * p.t[3 * i + k] + 3)]))) }]);
  const curva = G.region(p, h.tri, true).size > r.size && r.size < 5, nuevo = !o.lugar;
  o.lugar = { num: h.num, p: h.p, n: G.unidad(G.normalTri(p, h.tri)), medio: c.centro, plana: !curva, alto: c.tam[2], zmin: c.min[2] }; o.dx = o.dy = 0; verForma(); if (nuevo) panel(); else for (const k of ['dx', 'dy']) $('#i-' + k) && ($('#i-' + k).value = '0');
}

/* ---------- acciones ---------- */
const A = {
  parteL(x) { o.parte = x; panel(); }, fondoL(x) { rehacer({ fondo: x }, 'fondo'); }, modoL(x) { rehacer({ modo: x }); }, formaL(x) { rehacer({ forma: x }); }, baseL(x) { rehacer({ base: +x, baseElegida: true }); }, conOjalL(x) { rehacer({ conOjal: x === 'true' }); }, ojalArriba() { rehacer({ p: null }); },
  colorL(x) { const i = +x, q = ql(); hoja(`<h2>Color ${i + 1}</h2><label class="marca"><input type="color" id="i-colL" value="${D.filamentos[i]}" style="width:56px;height:40px;border:0;padding:0;background:none">Filamento de esta parte</label><label class="marca"><input type="checkbox" id="i-planoL" ${q.sinRelieve.includes(i) ? 'checked' : ''}>Sin relieve: que se vea la base</label><button class="lleno">Listo</button>`, () => {
    const c = $('#i-colL').value, sin = q.sinRelieve.filter(k => k !== i); if ($('#i-planoL').checked) sin.push(i); if (sin.length >= D.llavero.colores.length) { avisar('Tiene que quedar al menos un color con relieve.'); return; }
    if (c !== D.filamentos[i]) cambiar(D.piezas, { filamentos: D.filamentos.map((f, k) => k === i ? c : f) }); if (sin.join() !== q.sinRelieve.join()) rehacer({ sinRelieve: sin });
  }); },
  soloPlana(x) { o.soloPlana = x === 'true'; panel(); }, nada() { soltar(); panel(); },
  extruir() { const { num, tris } = sel, p = D.piezas[num]; trabajar(o.d > 0 ? 'Extruyendo…' : 'Hundiendo…', () => { const q = G.extruir(p, tris, o.d, o.margen); o.d = 5; o.margen = 0; conPieza(num, q); avisar('Listo. Si no era eso, tocá deshacer.'); }); },
  apoyar() { // gira para que la cara mire hacia abajo
    const n = zs()[0].n, v = G.cruz(n, [0, 0, -1]), s = Math.hypot(...v), c = -n[2]; let m;
    if (s < 1e-6) m = c > 0 ? null : rotar(0, 180, [0, 0, 0]);
    else { const [x, y, z] = v.map(k => k / s), k = 1 - c; m = [c + x * x * k, y * x * k + z * s, z * x * k - y * s, 0, x * y * k - z * s, c + y * y * k, z * y * k + x * s, 0, x * z * k + y * s, y * z * k - x * s, c + z * z * k, 0, 0, 0, 0, 1]; }
    activa = D.piezas.length > 1 ? sel.num : -1; aplicar(m || rotar(0, 0, [0, 0, 0]), true); activa = -1; V.encuadrar(G.caja(visibles()));
  },
  modoP(x) { o.pinta.modo = x; soltar(); panel(); }, tinta(x) { o.pinta.tinta = +x; verFranja(); panel(); },
  franja() { const q = o.pinta, p = D.piezas[q.num]; conPieza(q.num, G.conPintura(p, G.pintarZona(p, franja(q.desde, q.hasta), tinta(p), .35))); },
  despintar() { cambiar(D.piezas.map(p => p.pintura ? { ...p, pintura: null } : p)); avisar('Quité la pintura. Si no era eso, tocá deshacer.'); },
  activa(x) { activa = +x; soltar(); pintar(); panel(); },
  igual() { o.igual = !o.igual; panel(); }, pulgadas() { o.tam = o.base.tam.map(x => x * 25.4); A.escalar(); },
  escalar() { if (o.tam.some(x => !(x > .01))) return avisar('Cada medida tiene que ser mayor que cero.'); aplicar(escala()); V.encuadrar(G.caja(visibles())); },
  modo(x) { o.modo = x; o.giro = 0; o.mov = [0, 0, 0]; pintar(); panel(); }, eje(x) { o.eje = +x; o.giro = 0; pintar(); panel(); },
  g90(x) { aplicar(rotar(o.eje, +x, centroDe()), true); }, girar() { aplicar(rotar(o.eje, o.giro, centroDe()), true); }, mover() { aplicar([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...o.mov, 1]); },
  centrar() { const c = G.caja(elegidas().map(i => D.piezas[i])); aplicar([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -c.centro[0], -c.centro[1], -c.min[2], 1]); V.encuadrar(G.caja(visibles())); },
  espejo(x) { const c = centroDe(), m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; m[5 * x] = -1; m[12 + +x] = 2 * c[x]; aplicar(m, true); },
  async tipo(x) { o.tipo = x; if (x === 'agujero') { o.op = 'resta'; o.pasante = true; } else if (x === 'ojal') o.op = 'suma'; else if (x === 'texto') { o.op = 'suma'; o.pasante = false; o.f.alto = Math.min(o.f.alto, 1); await cargarLetra(o.letra); } else if (o.op === 'resta') o.op = 'suma'; if (x === 'ojal') { o.f.agujero = Math.min(o.f.agujero, o.f.ancho - 3); } verForma(); panel(); },
  async letra(x) { o.letra = x; await cargarLetra(x); verForma(); panel(); }, op(x) { o.op = x; if (x === 'resta') o.pasante = false; verForma(); panel(); },
  alcentro() { o.lugar.p = o.lugar.medio; o.dx = o.dy = 0; verForma(); panel(); },
  poner() {
    const { num } = o.lugar, p = D.piezas[num]; trabajar('Uniendo la forma…', () => {
      if (o.tipo === 'ojal' && o.f.agujero >= o.f.ancho - .8) throw Error('El agujero del ojal tiene que ser más chico que el diámetro.');
      const f = cuerpoForma(); if (o.op === 'suelta') { f.color = Math.min(D.filamentos.length - 1, p.color + 1); cambiar([...D.piezas, G.preparar(f)]); return avisar('Quedó como pieza aparte, con el filamento ' + (f.color + 1) + '.'); }
      const q = G.combinar(p, [f], o.op); cambiar(D.piezas.map((x, i) => i === num ? q : x)); avisar('Listo. Si no era eso, tocá deshacer.');
    });
  },
  ejeC(x) { o.eje = +x; o.corte = null; panel(); }, queda(x) { o.queda = x; panel(); },
  cortar() {
    const l = elegidas(); if (!l.every(i => cerrada(D.piezas[i]))) return; trabajar('Cortando…', () => {
      const eje = o.eje, c = G.caja(l.map(i => D.piezas[i])), r = [], otras = D.piezas.filter((_, i) => !l.includes(i)), partes = [[], []];
      for (const i of l) G.cortar(D.piezas[i], eje, o.corte).forEach((q, lado) => q && partes[1 - lado].push({ ...q, nombre: nombre(i) + (lado ? ' A' : ' B') })); // Manifold devuelve primero el lado de arriba
      if (o.queda !== '1') r.push(...partes[0]);
      if (o.queda !== '0' && partes[1].length) { const b = G.caja(partes[1]), d = [0, 0, -b.min[2]]; if (o.queda === 'dos') d[eje === 2 ? 0 : eje] = eje === 2 ? c.tam[0] + 10 : 10; r.push(...partes[1].map(p => G.mover(p, d))); }
      if (!r.length) throw Error('vacia'); activa = -1; util = 'piezas'; cambiar([...otras, ...r]); V.encuadrar(G.caja(visibles())); avisar(o.queda === 'dos' ? 'Quedaron dos partes, apoyadas una al lado de la otra.' : 'Listo.');
    });
  },
  ver(x) { cambiar(D.piezas.map((p, i) => i === +x ? { ...p, visible: p.visible === false } : p)); },
  color(x) { const i = Math.max(0, activa); cambiar(D.piezas.map((p, k) => k === i ? { ...p, color: +x } : p)); },
  duplicar() { const p = D.piezas[Math.max(0, activa)], c = G.caja([p]); cambiar([...D.piezas, { ...G.mover(p, [c.tam[0] + 8, 0, 0]), nombre: nombre(Math.max(0, activa)) + ' (copia)' }]); V.encuadrar(G.caja(visibles())); },
  borrar() { cambiar(D.piezas.filter((_, i) => i !== activa)); },
  separar() { const i = Math.max(0, activa), p = D.piezas[i]; if (cerrada(p)) trabajar('Separando…', () => { const l = G.separar(p); if (l.length < 2) return avisar('Esta pieza es un solo cuerpo: no hay partes sueltas.'); if (l.length > 60) return avisar('Son ' + l.length + ' cuerpos sueltos: demasiados para separarlos.'); cambiar([...D.piezas.slice(0, i), ...l.map((q, k) => ({ ...q, nombre: nombre(i) + ' ' + (k + 1) })), ...D.piezas.slice(i + 1)]); avisar('Quedaron ' + l.length + ' piezas.'); }); },
  unir() { if (D.piezas.every(cerrada)) trabajar('Uniendo…', () => { const [a, ...b] = D.piezas.map(p => D.piezas.every(q => q.color === D.piezas[0].color) ? p : { ...p, pintura: Array.from(p.pintura || Array(p.t.length / 3).fill(''), c => cambiarBase(c, p.color + 1)) }); activa = -1; cambiar([G.combinar(a, b, 'suma')]); avisar('Ahora es una sola pieza.'); }); },
  colores() { hoja(`<h2>Colores de los filamentos</h2><p class="nota">Poné los que tenés cargados en el AMS lite. En Bambu Studio después elegís qué rollo va con cada uno.</p>${D.filamentos.map((c, i) => `<label class="marca"><input type="color" id="i-c${i}" value="${c}" style="width:56px;height:40px;border:0;padding:0;background:none">Filamento ${i + 1}</label>`).join('')}<button class="lleno">Guardar colores</button>`, () => cambiar(D.piezas, { filamentos: D.filamentos.map((_, i) => $('#i-c' + i).value) })); },
};
function poner(k, x) { // un número cambió, desde el teclado, los botones o la flecha
  if (!Number.isFinite(x)) return; const c = o.base;
  if (k.startsWith('L_')) { k = k.slice(2); return rehacer({ [k]: Math.min(LIM[k][1], Math.max(LIM[k][0], x)) }, k); }
  const q = o.pinta; if (k === 'pincel') { q.pincel = Math.min(60, Math.max(.8, x)); const h = V.alCentro(); if (h) V.verPincel(h, q.pincel / 2, D.filamentos[q.tinta], 900); return; }
  if (k === 'desde') { q.desde = Math.max(0, x); q.hasta = Math.max(q.hasta, q.desde + .2); return verFranja(); } if (k === 'hasta') { q.hasta = Math.max(.2, x); q.desde = Math.min(q.desde, q.hasta - .2); return verFranja(); }
  if (k === 'd') { o.d = Math.max(-500, Math.min(500, x)); verCara(); } else if (k === 'margen') { o.margen = x; verCara(); }
  else if (/^t\d$/.test(k)) { const i = +k[1]; x = Math.max(.1, x); o.tam ||= c.tam.slice(); if (o.igual) { const r = x / c.tam[i]; o.tam = c.tam.map(v => v * r); } else o.tam[i] = x; V.previa(escala(), elegidas()); }
  else if (k === 'pct') { o.tam = c.tam.map(v => v * x / 100); V.previa(escala(), elegidas()); }
  else if (k === 'giro') { o.giro = x; V.previa(rotar(o.eje, x, centroDe()), elegidas()); }
  else if (/^m\d$/.test(k)) { o.mov[+k[1]] = x; V.previa([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...o.mov, 1], elegidas()); }
  else if (k === 'corte') o.corte = x; else if (['dx', 'dy', 'vuelta'].includes(k)) { o[k] = x; verForma(); } else { o.f[k] = Math.max(.2, x); verForma(); }
}
const valor = k => k === 'L_n' ? ql().n || D.llavero.colores.length : k.startsWith('L_') ? ql()[k.slice(2)] : k in o.pinta ? o.pinta[k] : k === 'd' || k === 'margen' || k === 'giro' || k === 'dx' || k === 'dy' || k === 'vuelta' ? o[k] : /^t/.test(k) ? (o.tam || o.base.tam)[+k[1]] : /^m\d/.test(k) ? o.mov[+k[1]] : k === 'corte' ? o.corte : o.f[k];

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.u) elegirUtil(b.dataset.u); else if (b.dataset.a) { e.preventDefault(); A[b.dataset.a](b.dataset.x); }
  else if (b.dataset.v) V.encuadrar(D.piezas.length ? G.caja(visibles().length ? visibles() : D.piezas) : { centro: [0, 0, 0], tam: [200, 200, 20] }, [[-.62, -1, .72], [0, -.001, 1], [0, -1, .02], [1, 0, .02]][b.dataset.v]);
});
let repite; const frena = () => clearTimeout(repite); // mantener apretado − o + sigue sumando
$('#panel').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-mas],[data-menos]'); if (!b) return; const k = b.dataset.mas || b.dataset.menos, i = b.dataset.i * (b.dataset.mas ? 1 : -1); let n = 0;
  const da = () => { const base = k === 'corte' ? o.corte : valor(k); poner(k, Math.round((base + i * (n > 20 ? 5 : 1)) * 1000) / 1000); panel(); repite = setTimeout(da, n++ ? 70 : 420); }; da();
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, frena);
$('#panel').addEventListener('input', e => {
  const t = e.target; if (t.id === 'i-texto') { o.texto = t.value; return verForma(); } if (t.dataset.r) { poner(t.dataset.r, +t.value); cifras(t); return; }
  if (t.dataset.n) { let x = num(t.value); if (t.dataset.n === 'corte' && o.eje !== 2) x += G.caja(elegidas().map(i => D.piezas[i])).min[o.eje]; poner(t.dataset.n, x); cifras(t); }
});
function cifras(menos) { // actualiza los demás campos sin perder el que se está escribiendo
  for (const i of $$('#panel [data-n],#panel [data-r]')) if (i !== menos) { const k = i.dataset.n || i.dataset.r; i.value = i.dataset.r ? (k === 'pct' ? Math.round(o.tam[0] / o.base.tam[0] * 100) : valor(k)) : n1(k === 'corte' && o.eje !== 2 ? o.corte - G.caja(elegidas().map(i => D.piezas[i])).min[o.eje] : valor(k), 2); }
  if (o.tam && $('#pct')) { $('#pct').textContent = n1(o.tam[0] / o.base.tam[0] * 100) + ' %'; if (activa < 0) $('#archivo span').textContent = o.tam.map(x => n1(x)).join('\u2009×\u2009') + ' mm'; }
  if (util === 'cortar') V.planoCorte(o.eje, o.corte, G.caja(elegidas().map(i => D.piezas[i])));
  $$('#panel .lleno').forEach(b => b.disabled = false);
  if (util === 'cara') { const b = $('[data-a=extruir]'); b.textContent = (o.d < 0 ? 'Hundir ' : 'Extruir ') + n1(Math.abs(o.d), 2) + ' mm'; b.classList.toggle('rojo', o.d < 0); b.disabled = !o.d; }
}
// Salir de un campo tocando «Aplicar» dispara primero este evento: si el panel se rearmara ahí, el toque se perdería
let abajo = false; const panelLuego = () => { clearTimeout(tPanel); tPanel = setTimeout(() => abajo ? panelLuego() : panel(), 350); };
addEventListener('pointerdown', e => { abajo = true; agarrado = e.target.type === 'range'; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => abajo = agarrado = false, true);
$('#panel').addEventListener('change', e => { if (e.target.id === 'i-pasante') { o.pasante = e.target.checked; verForma(); } if (e.target.id === 'i-cuida') o.pinta.cuida = e.target.checked; if (e.target.id === 'i-finoL') { e.target.blur(); rehacer({ fino: e.target.checked }, 'fino'); } if (e.target.dataset.n || e.target.id === 'i-pasante' || e.target.dataset.r) panelLuego(); });
$('#panel').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#panel').addEventListener('focusin', e => { if (e.target.dataset.n) e.target.select(); });
$('#deshacer').onclick = () => volver(atras, adelante); $('#rehacer').onclick = () => volver(adelante, atras);
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target.tagName !== 'INPUT') { e.preventDefault(); e.shiftKey ? volver(adelante, atras) : volver(atras, adelante); } else if (e.key === 'Escape' && !$('#hoja').open) { soltar(); panel(); } });
let d0 = 0, tirando = false;
V.gestos({
  toque(h) {
    if (util === 'cara') tocarCara(h); else if (util === 'pintar') tocarPintura(h); else if (util === 'forma') ubicar(h); else if (util === 'llavero') { if (h && o.parte === 'ojal' && D.llavero.ojal) { llevarOjal(h.p); rehacer({ p: o.ojal }); } else if (h && o.parte === 'imagen' && D.piezas[h.num].delLlavero && D.llavero.hechas[0][0] !== D.piezas[h.num].v) A.colorL(D.piezas[h.num].color); }
    else if (h && D.piezas.length > 1 && ['piezas', 'tamano', 'ubicar', 'cortar'].includes(util)) A.activa(h.num === activa ? -1 : h.num);
  },
  flecha(x) { if (!tirando) { tirando = true; d0 = o.d; } const d = Math.round((d0 + x) * 5) / 5; if (d !== o.d) { poner('d', d); panel(); } }, // de a 0,2 mm: una capa
  pincel: () => util === 'pintar' && o.pinta.modo === 'pincel' && D.piezas.length > 0, trazo: pincelar,
  enPlano: () => util === 'llavero' ? D.llavero.q.espesor : null, soltada() { if (util === 'llavero' && o.ojal) { rehacer({ p: o.ojal }); o.ojal = null; } },
  puedeForma: () => util === 'llavero' ? o.parte === 'ojal' && D.llavero.ojal && !retocado() && [...D.llavero.ojal.c, D.llavero.q.espesor] : util === 'forma' && o.lugar && G.suma(G.suma(o.lugar.p, G.ejes(o.lugar.n).u, o.dx), G.ejes(o.lugar.n).w, o.dy), forma: h => util === 'llavero' ? llevarOjal(h.p) : ubicar(h),
});
addEventListener('pointerup', () => tirando = false, true); addEventListener('pointercancel', () => tirando = false, true);

/* ---------- hojas ---------- */
function hoja(html, listo) { const d = $('#hoja'); d.innerHTML = `<form method="dialog">${html}</form>`; d.firstChild.onsubmit = e => { e.preventDefault(); const r = listo?.(e.submitter); if (r !== false) d.close(); }; d.showModal(); document.activeElement?.blur(); }
$('#hoja').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#archivo').onclick = () => {
  if (!D.piezas.length) return; const l = visibles().length ? visibles() : D.piezas, c = G.caja(l), v = l.reduce((s, p) => s + Math.abs(G.volumen(p)), 0) / 1000, entra = c.tam.every(x => x <= V.CAMA);
  hoja(`<h2>${E(D.nombre)}</h2><dl><dt>Medidas</dt><dd>${c.tam.map(x => n1(x, 2)).join(' × ')} mm</dd><dt>Entra en la A1</dt><dd>${entra ? 'Sí' : 'No, pasa los 256 mm'}</dd><dt>Piezas</dt><dd>${l.length}</dd><dt>Volumen</dt><dd>${n1(v, 2)} cm³</dd><dt>PLA si fuera maciza</dt><dd>${n1(v * 1.24)} g</dd><dt>Triángulos</dt><dd>${l.reduce((s, p) => s + p.t.length / 3, 0).toLocaleString('es-AR')}</dd><dt>Malla</dt><dd>${l.every(p => p.cerrada) ? 'Cerrada' : 'Con huecos'}</dd></dl><p class="nota">Con relleno al 15 % suele gastar bastante menos que maciza. El dato exacto te lo da Bambu Studio al laminar.</p><button class="lleno">Cerrar</button>`);
};

/* ---------- abrir ---------- */
async function recibir(nombreArchivo, bytes) {
  if (esImagen(bytes, nombreArchivo)) return abrirImagen(nombreArchivo, bytes);
  const r = await trabajar('Abriendo ' + nombreArchivo + '…', () => leer(nombreArchivo, bytes)); if (!r) return;
  const sigue = pl => trabajar('Revisando la malla…', () => {
    let l = pl.piezas.map(p => G.preparar(p)).filter(p => p.t.length); if (!l.length) throw Error('El archivo no tiene ninguna pieza con volumen.');
    const c = G.caja(l); l = l.map(p => G.mover(p, [-c.centro[0], -c.centro[1], -c.min[2]])); const f = (r.filamentos || []).slice(); while (f.length < 4) f.push(COLORES[f.length]);
    ejemplo = false; activa = -1; util = 'cara'; cambiar(l, { filamentos: f, llavero: null, nombre: nombreArchivo.replace(/\.(stl|3mf)$/i, '') }); V.encuadrar(G.caja(l), [-.62, -1, .72]);
    const arr = l.map(p => p.arreglo).filter(Boolean), m = Math.max(...c.tam), rota = l.some(p => !p.cerrada);
    avisar(rota ? 'La malla tiene huecos que no pude cerrar: podés verla, escalarla y exportarla, pero no cambiarle la forma.' : arr.length ? arr[0] : m < 5 ? 'Mide menos de 5 mm. Si vino en pulgadas, pasala a mm en Tamaño.' : r.omitidas ? 'Listo. No cargué los modificadores ni los soportes del proyecto.' : 'Listo para editar.', rota || arr.length || m < 5 ? 6000 : 2600);
  });
  if (r.placas.length > 1) hoja(`<h2>¿Qué placa abrís?</h2><p class="nota">El proyecto trae ${r.placas.length}.</p>${r.placas.map((p, i) => `<button class="linea" value="${i}">${E(p.nombre || 'Placa ' + (i + 1))} · ${p.piezas.length} ${p.piezas.length > 1 ? 'piezas' : 'pieza'}</button>`).join('')}`, b => { sigue(r.placas[+b.value]); });
  else await sigue(r.placas[0]);
}
$('#abrir').onclick = () => hoja(`<h2>Abrir</h2><button class="linea alta" value="3d">${I('M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9')}<span><b>Pieza STL o 3MF</b>Para verla, editarla y pintarla</span></button><button class="linea alta" value="img">${I(UTIL.llavero[1])}<span><b>Llavero desde una imagen</b>Dibujo, logo o foto en JPG, PNG o WebP</span></button>`, b => { const e = $('#elegir'); if (b.value === 'img') e.accept = 'image/*'; else e.removeAttribute('accept'); e.click(); });
const SIRVE = /\.(stl|3mf|png|jpe?g|webp|gif|bmp|avif|heic)$/i;
$('#elegir').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const b = new Uint8Array(await f.arrayBuffer()); if (!SIRVE.test(f.name) && !esImagen(b)) return avisar('Ese archivo no es una imagen, un .stl ni un .3mf.'); recibir(f.name, b); };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && SIRVE.test(f.name)) recibir(f.name, new Uint8Array(await f.arrayBuffer())); });

/* ---------- exportar ---------- */
const bajar = Promise.resolve(window.bajar); // quien muestre la app puede poner su propia forma de guardar
$('#exportar').onclick = () => {
  const l = visibles(); if (!l.length) return avisar('Todas las piezas están ocultas.'); const cajas = l.map(p => G.caja([p]));
  const tocan = l.length > 1 && cajas.every((a, i) => cajas.some((b, j) => i !== j && [0, 1, 2].every(k => a.min[k] <= b.max[k] + .1 && b.min[k] <= a.max[k] + .1))), pint = l.some(p => p.pintura) || new Set(l.map(p => p.color)).size > 1;
  let tipo = '3mf';
  hoja(`<h2>Exportar</h2><input class="texto" id="i-nombre" value="${E(D.nombre)}" aria-label="Nombre del archivo" autocomplete="off" maxlength="60">
  <div class="seg" id="tipos"><button type="button" value="3mf" aria-pressed="true">3MF con colores</button><button type="button" value="stl" aria-pressed="false">STL</button></div>
  <p class="nota" id="detalle"></p>${l.length > 1 ? `<label class="marca" id="lj"><input type="checkbox" id="i-juntas" ${tocan ? 'checked' : ''}>Mantener las ${l.length} piezas juntas, como un solo objeto</label>` : ''}
  <div class="fila">${nativo ? '<button class="linea" value="compartir">Compartir</button>' : ''}<button class="lleno" value="guardar">Guardar</button></div>`, b => {
    const n = ($('#i-nombre').value.trim() || 'pieza').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-'), juntas = $('#i-juntas')?.checked ?? true;
    trabajar('Armando el archivo…', async () => { const datos = tipo === '3mf' ? escribir3MF(l, D.filamentos, { titulo: n, juntas }) : escribirSTL(alCentro(l)); await entregar(n + '.' + tipo, datos, b.value === 'compartir'); });
  });
  const det = () => { $('#detalle').textContent = tipo === '3mf' ? (l.some(p => p.color || p.pintura) ? 'Se abre en Bambu Studio como proyecto para la A1, con estos filamentos en PLA y capa de 0,2 mm.' : 'Guarda las medidas en mm, las piezas y los colores. El perfil de impresión lo elegís al laminar.') : pint ? 'El STL guarda solo la forma: los colores se pierden.' : 'Guarda solo la forma, con las medidas en mm.'; if ($('#lj')) $('#lj').hidden = tipo === 'stl'; }; det();
  $('#tipos').onclick = e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); tipo = b.value; $$('#tipos button').forEach(x => x.setAttribute('aria-pressed', x === b)); det(); };
};
const alCentro = l => { const c = G.caja(l); return l.map(p => G.mover(p, [-c.centro[0], -c.centro[1], -c.min[2]])); };
async function entregar(nombreArchivo, datos, compartir) {
  if (nativo) {
    if (!nativo.guardarInicio(nombreArchivo)) throw Error('No pude crear el archivo en Descargas.');
    for (let i = 0; i < datos.length; i += 196608) { let s = ''; const t = datos.subarray(i, i + 196608); for (let k = 0; k < t.length; k += 8192) s += String.fromCharCode(...t.subarray(k, k + 8192)); if (!nativo.guardarParte(btoa(s))) throw Error('No pude guardar el archivo. Fijate si queda espacio en el celular.'); }
    if (!nativo.guardarFin(compartir)) throw Error('No pude terminar de guardar el archivo.'); return avisar(compartir ? 'También quedó guardado en Descargas.' : 'Guardado en Descargas: ' + nombreArchivo, 5000);
  }
  const d = await bajar; if (d) { try { await d.save({ filename: nombreArchivo, data: new Blob([datos], { type: 'application/octet-stream' }) }); avisar('Archivo listo: ' + nombreArchivo); } catch (e) { avisar('No se guardó el archivo.'); console.warn(e); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([datos], { type: 'application/octet-stream' })); a.download = nombreArchivo; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); avisar('Archivo listo: ' + nombreArchivo);
}

/* ---------- guardar el trabajo solo ---------- */
const base = new Promise((si, no) => { const r = indexedDB.open('retoque3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('trabajo'); r.onsuccess = () => si(r.result); r.onerror = no; }).catch(() => null);
let tGuarda; const guardarLuego = () => { if (ejemplo) return; clearTimeout(tGuarda); tGuarda = setTimeout(async () => { try { (await base)?.transaction('trabajo', 'readwrite').objectStore('trabajo').put(D, 'actual'); } catch (e) { console.warn(e); } }, 900); };
const recuperar = async () => { try { const b = await base; return b && await new Promise(si => { const r = b.transaction('trabajo').objectStore('trabajo').get('actual'); r.onsuccess = () => si(r.result); r.onerror = () => si(null); }); } catch { return null; } };

/* ---------- Android ---------- */
window.atras = () => { if ($('#hoja').open) { $('#hoja').close(); return true; } if (sel || o.lugar) { soltar(); panel(); return true; } if (util && util !== 'cara') { util = 'cara'; soltar(); pintar(); panel(); return true; } return false; };
window.abrirExterno = async () => { const n = nativo?.pendiente(); if (!n) return false; try { const r = await fetch('/_abierto?' + Date.now()); if (!r.ok) throw 0; await recibir(n, new Uint8Array(await r.arrayBuffer())); } catch { avisar('No pude leer ese archivo.'); } return true; };

/* ---------- arranque ---------- */
function deEjemplo() { // soporte en L con refuerzo y agujeros
  const pr = f => ({ nombre: 'Soporte', color: 0, pintura: null, cerrada: true, ...f }), caja3 = (x, y, z, d) => pr(G.mover(G.forma('cubo', { ancho: x, largo: y, alto: z }), d)), cil = (d, h, p, n) => pr(G.colocar(G.forma('cilindro', { ancho: d, alto: h }), p, n));
  const b = G.combinar(caja3(64, 44, 6, [0, 0, 0]), [caja3(64, 6, 40, [0, 19, 0]), cil(26, 12, [0, -4, 0], [0, 0, 1])], 'suma');
  return G.combinar(b, [cil(14, 40, [0, -4, -5], [0, 0, 1]), cil(5, 20, [-24, -12, -5], [0, 0, 1]), cil(5, 20, [24, -12, -5], [0, 0, 1]), cil(7, 30, [-20, 0, 27], [0, 1, 0]), cil(7, 30, [20, 0, 27], [0, 1, 0])], 'resta');
}
(async () => {
  await document.fonts?.load('600 20px "Instrument Sans"').catch(() => { }); V.tema(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { V.tema(); pintar(); }); new MutationObserver(() => { V.tema(); pintar(); }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  try { await G.iniciar(Fabrica, Uint8Array.from(atob(binario), c => c.charCodeAt(0))); } catch (e) { console.error(e); $('#espera').textContent = 'Este navegador no pudo iniciar el editor. Probá actualizar Chrome.'; return; }
  $('#espera').hidden = true; if (nativo && await window.abrirExterno()) return;
  const g = await recuperar();
  if (g?.piezas?.length) { D = { llavero: null, ...g }; if (D.llavero) util = 'llavero'; ejemplo = false; refrescar(); avisar('Seguís donde habías dejado.'); }
  else { D = { ...D, nombre: 'Soporte', piezas: [deEjemplo()] }; refrescar(); avisar('Es una pieza de ejemplo. Con la carpeta de arriba abrís la tuya o una imagen.', 6000); }
  V.encuadrar(G.caja(D.piezas), [-.62, -1, .72]); window.listo = true;
})();
window.prueba = { L, abrirImagen, C, pincelar, G, V, o, get D() { return D; }, get sel() { return sel; }, recibir, escribir3MF, escribirSTL, tocarCara };
