// Leer y escribir archivos. STL = solo triángulos. 3MF = un ZIP con archivos XML adentro.
import { unzipSync, zipSync, strToU8, strFromU8 } from '../lib/fflate.js';
import { codigo, transformar, caja, mover } from './malla.js';

export const COLORES = ['#e8e4da', '#2b2f36', '#d8432f', '#f0b429']; // los 4 lugares del AMS lite
const esColor = c => /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c || '') ? '#' + c.replace('#', '').slice(0, 6).toLowerCase() : null;

/* ---------- STL ---------- */
export function leerSTL(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length >= 84 ? dv.getUint32(80, true) : 0;
  if (n && 84 + n * 50 <= b.length && (84 + n * 50 === b.length || !/^\s*solid/.test(strFromU8(b.subarray(0, 80), true)))) {
    const v = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) v[9 * i + k] = dv.getFloat32(84 + 50 * i + 12 + 4 * k, true);
    return uno(v);
  }
  const r = [], ex = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, s = new TextDecoder().decode(b); let m;
  while ((m = ex.exec(s))) r.push(+m[1], +m[2], +m[3]);
  return uno(new Float32Array(r.slice(0, r.length - r.length % 9)));
}
const uno = v => {
  if (!v.length || !v.every(Number.isFinite)) throw Error('El archivo no tiene triángulos que se puedan leer.');
  return { filamentos: null, placas: [{ piezas: [{ nombre: '', v, t: Uint32Array.from({ length: v.length / 3 }, (_, i) => i), pintura: null, color: 0 }] }] };
};

export function escribirSTL(ps) {
  const n = ps.reduce((s, p) => s + p.t.length / 3, 0), b = new Uint8Array(84 + 50 * n), dv = new DataView(b.buffer);
  b.set(strToU8('Retoque 3D - medidas en mm')); dv.setUint32(80, n, true); let o = 84;
  for (const { v, t } of ps) for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i], c = 3 * t[i + 1], d = 3 * t[i + 2];
    const ux = v[c] - v[a], uy = v[c + 1] - v[a + 1], uz = v[c + 2] - v[a + 2], wx = v[d] - v[a], wy = v[d + 1] - v[a + 1], wz = v[d + 2] - v[a + 2];
    const N = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx], l = Math.hypot(...N) || 1;
    for (let k = 0; k < 3; k++) { dv.setFloat32(o + 4 * k, N[k] / l, true); dv.setFloat32(o + 12 + 4 * k, v[a + k], true); dv.setFloat32(o + 24 + 4 * k, v[c + k], true); dv.setFloat32(o + 36 + 4 * k, v[d + k], true); }
    o += 50;
  }
  return b;
}

/* ---------- 3MF: leer ---------- */
const UNIDAD = { micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
const nom = e => e.localName, at = (e, n) => { for (const a of e.attributes) if (a.localName === n) return a.value; return null; };
const hijos = (e, n) => [...e.children].filter(x => nom(x) === n), todos = (e, n) => [...e.getElementsByTagNameNS('*', n)];
const xml = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw Error('El 3MF tiene un XML dañado.'); return d.documentElement; };
const matriz = s => { const m = (s || '').trim().split(/\s+/).map(Number); return m.length === 12 && m.every(Number.isFinite) ? [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, m[9], m[10], m[11], 1] : null; };
const por = (a, b) => { if (!a) return b; if (!b) return a; const r = Array(16).fill(0); for (let c = 0; c < 4; c++) for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) r[4 * c + f] += a[4 * k + f] * b[4 * c + k]; return r; };

// La malla puede tener millones de números: se lee a mano, sin pasar por el lector de XML
function leerMalla(s) {
  const v = [], t = [], extra = []; let m, hay = false;
  const lee = (txt, n) => { const r = new RegExp('(?:^|\\s)' + n + '\\s*=\\s*["\']([^"\']*)').exec(txt); return r && r[1]; };
  const corte = s.search(/<(?:\w+:)?triangles[\s>]/), a = corte < 0 ? s : s.slice(0, corte), b = corte < 0 ? '' : s.slice(corte);
  const ev = /<(?:\w+:)?vertex\s([^>]*)>/g, rapido = /^x="([^"]+)" y="([^"]+)" z="([^"]+)"/;
  while ((m = ev.exec(a))) { const q = rapido.exec(m[1]); if (q) v.push(+q[1], +q[2], +q[3]); else v.push(+lee(m[1], 'x'), +lee(m[1], 'y'), +lee(m[1], 'z')); }
  const et = /<(?:\w+:)?triangle\s([^>]*)>/g, rap = /^v1="(\d+)" v2="(\d+)" v3="(\d+)"/;
  while ((m = et.exec(b))) {
    const q = rap.exec(m[1]), r = q ? m[1].slice(q[0].length) : m[1];
    if (q) t.push(+q[1], +q[2], +q[3]); else t.push(+lee(r, 'v1'), +lee(r, 'v2'), +lee(r, 'v3'));
    if (r.length > 3) { const e = { pint: lee(r, 'paint_color') || lee(r, 'mmu_segmentation'), pid: lee(r, 'pid'), p1: lee(r, 'p1') }; if (e.pint || e.p1) { extra[t.length / 3 - 1] = e; hay = true; } }
  }
  const n = v.length / 3; if (t.some(i => !(i < n))) throw Error('El 3MF tiene triángulos que apuntan a vértices que no existen.');
  return { v: new Float32Array(v), t: new Uint32Array(t), extra: hay ? extra : null };
}

export function leer3MF(b) {
  let z; try { z = unzipSync(b, { filter: f => /\.(model|config|rels)$/i.test(f.name) }); } catch { throw Error('El archivo no es un 3MF válido o está incompleto.'); }
  const arch = {}; for (const k in z) arch['/' + k.replace(/^\/+/, '').toLowerCase()] = z[k];
  const txt = r => { const f = arch[r.toLowerCase()]; return f && new TextDecoder().decode(f); };
  const rel = txt('/_rels/.rels'), raiz = (rel && todos(xml(rel), 'Relationship').find(e => /3dmodel$/.test(at(e, 'Type')))) ;
  let principal = raiz ? '/' + at(raiz, 'Target').replace(/^\/+/, '') : '/3D/3dmodel.model';
  if (!arch[principal.toLowerCase()]) principal = Object.keys(arch).find(k => k.endsWith('.model'));
  if (!principal) throw Error('El 3MF no trae ningún modelo adentro.');

  // Ajustes propios de Bambu Studio: colores de filamento, nombre y filamento de cada parte, placas
  let filamentos = null; const obj = {}, placas = [];
  try { const c = JSON.parse(txt('/metadata/project_settings.config') || 'null'); if (Array.isArray(c?.filament_colour)) filamentos = c.filament_colour.map(x => esColor(x) || COLORES[0]); } catch { /* sin ajustes */ }
  const conf = txt('/metadata/model_settings.config');
  if (conf) try {
    const d = xml(conf), meta = (e, k) => at(hijos(e, 'metadata').find(x => at(x, 'key') === k) || e, 'value');
    for (const o of hijos(d, 'object')) obj[at(o, 'id')] = { nombre: meta(o, 'name'), ext: +meta(o, 'extruder') || 0, partes: Object.fromEntries(hijos(o, 'part').map(p => [at(p, 'id'), { nombre: meta(p, 'name'), ext: +meta(p, 'extruder') || 0, tipo: at(p, 'subtype') || 'normal_part' }])) };
    for (const p of hijos(d, 'plate')) placas.push({ nombre: meta(p, 'plater_name') || '', ids: hijos(p, 'model_instance').map(i => meta(i, 'object_id') + '/' + (meta(i, 'instance_id') || 0)) });
  } catch { /* ajustes ilegibles: se sigue solo con la forma */ }

  const modelos = {};
  const abrir = ruta => {
    const k = ruta.toLowerCase(); if (modelos[k]) return modelos[k];
    const s = txt(ruta); if (!s) throw Error('Al 3MF le falta una parte: ' + ruta);
    const mallas = [], e = xml(s.replace(/<((?:\w+:)?)mesh(?:\s[^>]*)?>([\s\S]*?)<\/\1mesh>/g, (_, p, c) => { mallas.push(c); return `<${p}mesh n="${mallas.length - 1}"/>`; }));
    const r = { e, mallas, esc: UNIDAD[at(e, 'unit') || 'millimeter'] || 1, obj: {}, mat: {} };
    for (const o of todos(e, 'object')) r.obj[at(o, 'id')] = o;
    for (const g of todos(e, 'basematerials')) r.mat[at(g, 'id')] = hijos(g, 'base').map(x => esColor(at(x, 'displaycolor')));
    for (const g of todos(e, 'colorgroup')) r.mat[at(g, 'id')] = hijos(g, 'color').map(x => esColor(at(x, 'color')));
    return modelos[k] = r;
  };
  const deBambu = !!filamentos, lista = filamentos || [], tabla = !filamentos && conf && todos(xml(txt(principal).replace(/<((?:\w+:)?)mesh(?:\s[^>]*)?>[\s\S]*?<\/\1mesh>/g, '')), 'basematerials')[0];
  if (tabla) lista.push(...hijos(tabla, 'base').slice(0, 16).map(x => esColor(at(x, 'displaycolor')) || COLORES[0])); // si dice qué filamento lleva cada pieza, el orden de la lista importa
  const ranura = c => { if (!c) return -1; let i = lista.indexOf(c); if (i < 0) i = lista.push(c) - 1; return i; };
  const mats = (m, pid, i) => m.mat[pid]?.[+i || 0];
  let omitidas = 0;

  function juntar(ruta, id, tr, info, hereda, sale, prof = 0) {
    const m = abrir(ruta), o = m.obj[id]; if (!o || prof > 12) return;
    if (/support/.test(at(o, 'type') || '') || (at(o, 'type') === 'other' && prof === 0)) { omitidas++; return; }
    const parte = info?.partes?.[id]; if (prof && parte && parte.tipo !== 'normal_part') { omitidas++; return; }
    const pid = at(o, 'pid') ?? hereda?.pid, pind = at(o, 'pindex') ?? hereda?.pind;
    const mm = hijos(o, 'mesh')[0];
    if (mm) {
      const g = leerMalla(m.mallas[+at(mm, 'n')]); if (!g.t.length) return;
      const ext = parte?.ext || info?.ext, base = ext ? ext - 1 : deBambu ? 0 : Math.max(0, ranura(mats(m, pid, pind)));
      const pintura = g.extra && Array.from({ length: g.t.length / 3 }, (_, i) => {
        const x = g.extra[i]; if (!x) return ''; if (x.pint) return x.pint.toUpperCase();
        const r = ranura(mats(m, x.pid ?? pid, x.p1)); return r < 0 || r === base ? '' : codigo(r + 1);
      });
      let p = { nombre: parte?.nombre || at(o, 'name') || info?.nombre || '', v: g.v, t: g.t, pintura: pintura?.some(Boolean) ? pintura : null, color: base };
      const e = m.esc; if (e !== 1) p = transformar(p, [e, 0, 0, 0, 0, e, 0, 0, 0, 0, e, 0, 0, 0, 0, 1]);
      if (tr) p = transformar(p, tr.map((x, i) => i > 11 && i < 15 ? x * e : x));
      sale.push(p);
    }
    for (const c of todos(o, 'component')) juntar(at(c, 'path') || ruta, at(c, 'objectid'), por(tr, matriz(at(c, 'transform'))), info, { pid, pind }, sale, prof + 1);
  }

  const m0 = abrir(principal), usadas = {}, grupos = new Map();
  for (const it of todos(m0.e, 'item')) {
    if (at(it, 'printable') === '0' && !placas.length) continue;
    const id = at(it, 'objectid'), k = id + '/' + (usadas[id] = (usadas[id] ?? -1) + 1), sale = [];
    juntar(at(it, 'path') || principal, id, matriz(at(it, 'transform')), obj[id], null, sale);
    let g = placas.findIndex(p => p.ids.includes(k)); if (g < 0) g = placas.length ? placas.length : 0;
    if (sale.length) grupos.set(g, [...(grupos.get(g) || []), ...sale]);
  }
  if (!grupos.size) throw Error('El 3MF no tiene piezas para mostrar.');
  return { filamentos: lista.length ? lista : null, omitidas, deBambu, placas: [...grupos].sort((a, b) => a[0] - b[0]).map(([i, piezas]) => ({ nombre: placas[i]?.nombre || (placas.length ? 'Placa ' + (i + 1) : ''), piezas })) };
}

/* ---------- proyecto para Bambu Studio ---------- */
// Al abrir un 3MF ajeno, Bambu Studio (hasta la 2.8) no agrega los filamentos que faltan y descarta su pintura. Por eso el archivo
// lleva la lista de filamentos y NOMBRA los perfiles del sistema: los valores los pone Bambu Studio, acá no se inventa ninguno.
// Esa lista solo se lee si «Application» empieza con BambuStudio-: es la marca del formato de proyecto (OrcaSlicer hace lo mismo). Quién hizo el archivo va en «Description».
const FORMATO = 'BambuStudio-02.00.00.95';
const A1 = { maquina: 'Bambu Lab A1 0.4 nozzle', modelo: 'Bambu Lab A1', proceso: '0.20mm Standard @BBL A1', filamento: 'Bambu PLA Basic @BBL A1', placa: 'Textured PEI Plate' };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), luz = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
// mm³ para limpiar la boquilla al pasar de un color a otro: aclarar pide mucho más que oscurecer
export const purga = (de, a) => { const x = rgb(de), y = rgb(a); return Math.round(110 + 200 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / Math.sqrt(3) + 480 * Math.max(0, luz(y) - luz(x)) ** .85); };
function proyecto(colores) {
  const n = colores.length, cada = x => Array(n).fill(x), l = colores.map(c => c.toUpperCase());
  return JSON.stringify({
    name: 'project_settings', from: 'project', printer_settings_id: A1.maquina, printer_model: A1.modelo, printer_variant: '0.4', nozzle_diameter: ['0.4'], print_settings_id: A1.proceso,
    filament_settings_id: cada(A1.filamento), filament_ids: cada('GFA00'), filament_type: cada('PLA'), filament_diameter: cada('1.75'), filament_extruder_variant: cada('Direct Drive Standard'), filament_self_index: l.map((_, i) => String(i + 1)),
    filament_colour: l, filament_multi_colour: l, filament_colour_type: cada('1'), inherits_group: Array(n + 2).fill(''), different_settings_to_system: Array(n + 2).fill(''),
    curr_bed_type: A1.placa, flush_volumes_matrix: colores.flatMap((x, i) => colores.map((y, j) => String(i === j ? 0 : purga(x, y)))), flush_volumes_vector: Array(2 * n).fill('140'), flush_multiplier: ['1'],
  }, null, 1);
}

/* ---------- 3MF: escribir ---------- */
const esc = s => String(s).replace(/[&<>"\x00-\x1f]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || ' ');
const f = x => Math.round(x * 1e5) / 1e5; // centésima de micrón: de sobra para imprimir

// juntas: todas las piezas forman un solo objeto con partes, así Bambu Studio no las separa
export function escribir3MF(ps, filamentos, { titulo = 'Pieza', juntas = true, cama = [128, 128] } = {}) {
  const o = [], usados = Math.max(filamentos.length, ...ps.map(p => p.color + 1));
  const c = caja(ps), centradas = ps.map(p => mover(p, [-c.centro[0], -c.centro[1], -c.min[2]]));
  o.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="es-AR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  const conColor = ps.some(p => p.color || p.pintura);
  o.push(` <metadata name="Title">${esc(titulo)}</metadata>\n <metadata name="Application">${conColor ? FORMATO : 'Retoque 3D'}</metadata>\n <metadata name="Description">Hecho con Retoque 3D</metadata>\n <resources>\n  <basematerials id="1">\n`);
  const vistos = new Set(); // Bambu Studio junta los colores iguales: a los repetidos se les cambia un punto, que no se nota
  for (let i = 0; i < usados; i++) { let h = filamentos[i] || COLORES[0]; while (vistos.has(h)) { const x = parseInt(h.slice(5), 16); h = h.slice(0, 5) + (x > 127 ? x - 1 : x + 1).toString(16).padStart(2, '0'); } vistos.add(h); o.push(`   <base name="Filamento ${i + 1}" displaycolor="${h.toUpperCase()}FF"/>\n`); }
  o.push('  </basematerials>\n');
  centradas.forEach((p, i) => {
    o.push(`  <object id="${i + 2}" type="model" name="${esc(p.nombre || 'Pieza ' + (i + 1))}" pid="1" pindex="${p.color}">\n   <mesh>\n    <vertices>\n`);
    for (let k = 0; k < p.v.length; k += 3) o.push(`<vertex x="${f(p.v[k])}" y="${f(p.v[k + 1])}" z="${f(p.v[k + 2])}"/>\n`);
    o.push('    </vertices>\n    <triangles>\n');
    for (let k = 0; k < p.t.length; k += 3) {
      const cod = p.pintura?.[k / 3]; let ex = '';
      if (cod) { const e = cod.length === 1 ? parseInt(cod, 16) >> 2 : cod.length === 2 && cod[1] === 'C' ? parseInt(cod[0], 16) + 3 : 0; ex = (e && e <= usados ? ` pid="1" p1="${e - 1}"` : '') + ` paint_color="${cod}"`; }
      o.push(`<triangle v1="${p.t[k]}" v2="${p.t[k + 1]}" v3="${p.t[k + 2]}"${ex}/>\n`);
    }
    o.push('    </triangles>\n   </mesh>\n  </object>\n');
  });
  const pos = `1 0 0 0 1 0 0 0 1 ${cama[0]} ${cama[1]} 0`; let items;
  if (juntas && ps.length > 1) {
    const id = ps.length + 2;
    o.push(`  <object id="${id}" type="model" name="${esc(titulo)}">\n   <components>\n${ps.map((_, i) => `    <component objectid="${i + 2}"/>`).join('\n')}\n   </components>\n  </object>\n`);
    items = [id];
  } else items = ps.map((_, i) => i + 2);
  o.push(' </resources>\n <build>\n' + items.map(i => `  <item objectid="${i}" transform="${pos}"/>`).join('\n') + '\n </build>\n</model>\n');
  const nombre = (p, i) => esc(p.nombre || 'Pieza ' + (i + 1)), meta = (k, v) => `<metadata key="${k}" value="${v}"/>`, paredes = l => l.some(p => p.delLlavero) ? meta('wall_generator', 'arachne') : '', parte = (p, i) => `  <part id="${i + 2}" subtype="normal_part">${meta('name', nombre(p, i))}${meta('extruder', p.color + 1)}</part>\n`;
  // Los llaveros piden paredes Arachne: el método clásico, que trae el perfil de la A1, se saltea los trazos finos de las letras
  // Con más de un color, este archivo le dice a Bambu Studio qué filamento lleva cada pieza (las versiones viejas no miran basematerials)
  const ajustes = conColor && '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + (items.length < ps.length
    ? ` <object id="${items[0]}">\n  ${meta('name', esc(titulo))}${meta('extruder', ps[0].color + 1)}${paredes(ps)}\n${ps.map(parte).join('')} </object>\n`
    : ps.map((p, i) => ` <object id="${i + 2}">\n  ${meta('name', nombre(p, i))}${meta('extruder', p.color + 1)}${paredes([p])}\n${parte(p, i)} </object>\n`).join('')) + '</config>\n';
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': partes(o), ...(ajustes && { 'Metadata/model_settings.config': strToU8(ajustes), 'Metadata/project_settings.config': strToU8(proyecto(Array.from({ length: usados }, (_, i) => filamentos[i] || COLORES[0]))) }),
  }, { level: 4 });
}
function partes(o) { // une el texto de a tramos para no duplicar todo en memoria
  const b = []; let n = 0; for (let i = 0; i < o.length; i += 20000) { const x = strToU8(o.slice(i, i + 20000).join('')); b.push(x); n += x.length; }
  const r = new Uint8Array(n); n = 0; for (const x of b) { r.set(x, n); n += x.length; } return r;
}

export function leer(nombre, b) {
  const zip = b[0] === 0x50 && b[1] === 0x4b;
  if (zip) return leer3MF(b);
  if (/\.3mf$/i.test(nombre)) throw Error('El archivo no es un 3MF válido o está incompleto.');
  return leerSTL(b);
}
