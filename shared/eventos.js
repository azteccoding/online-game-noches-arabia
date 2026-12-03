// Eventos (E1-E12) y Eventos históricos (H1-H20) (R 17). Los efectos de la ronda viven en e.mods (se borra cada ronda).
// Los NPC (Yafar) no responden decisiones: sufren los efectos automáticos y eligen siempre por regla (R 20.5).
import {
  ok, err, dado, dados, suma, par, log, nombre, ciudadDe, activos, humanosVivos, enCiudad, tieneItem, tieneObj, tieneEsp, quitarPrimero, quitarCarta, uid, darItem, pagar, patrimonio, tarifa, esLibro, mostrarDados, consumirObj,
  pedir, registrar, ofrecerObjetos, HOOK, eliminar, publicarCarta, cartaDatos, ITEMS,
marcarBuscado,
enPartida, devolverBurro, viajePorMar, avisoEscorbuto, esRutaMar, rnd, huidaCuentaViaje, } from './base.js';
import { luchaLibre, peleaNPC, perfil, armasUsables, tiroDeArco, peleaRayhan, esclavosLog, heridoTrasNPC } from './pelea.js';
import * as NPC from './npc.js';
import { burroFueraDeZona, etiquetaBurro, destinosBurro } from './objetos.js';

const jug = (e, id) => e.jugadores[id];
const humanosEn = (e, ciudades) => enPartida(e).filter((id) => ciudades.includes(jug(e, id).ciudad) && !jug(e, id).transito && !jug(e, id).perdido);
const ordenadoPorTurno = (e, ids) => ids.slice().sort((a, b) => e.orden.indexOf(a) - e.orden.indexOf(b));
const mover = (data, e, pid, destino, costo = 0, motivo = '') => {
  const j = jug(e, pid); const p = pagar(data, e, pid, costo);
  const o = j.ciudad; j.ciudad = destino; j.extra.ciudadPrevia = o;
  log(e, `${j.nombre} ${motivo || 'viaja'} de ${o} a ${destino}${costo ? ` (paga ${costo})` : ''}.`, { pid });
  if (!j.visitadas.includes(destino)) j.visitadas.push(destino);
  if (esRutaMar(o, destino) || (o === 'India' && destino === 'Basra')) viajePorMar(e, pid, o === 'India' ? 'en el barco de Sindbad' : 'en el viaje por mar');   // escorbuto (Jorge, 19 de noviembre)
  burroFueraDeZona(data, e, pid);   // Jorge (10 de noviembre): el burro muere fuera de su zona
  huidaCuentaViaje(e, pid);   // Jorge (21 de noviembre): la huida cuenta como uno de los 2 viajes del turno
};
const conEscorbuto = (j) => (avisoEscorbuto(j) ? ' · sin cítricos quedarás herido por escorbuto' : '');
// «Los cristianos toman Toledo» (H2), Jorge (23 de noviembre): de Andalucía solo hay ruta al Magreb y a El Cairo. A Bagdad se va por El Cairo:
// se cobran los dos tramos (Andalucía–El Cairo por mar, con escorbuto, y El Cairo–Bagdad) y cada uno cuenta como viaje (gasta los 2 del turno).
// Una opción cuya tarifa no existe (ruta cerrada) no se ofrece.
const TOLEDO_RUTAS = { Magreb: ['Magreb'], 'El Cairo': ['El Cairo'], Bagdad: ['El Cairo', 'Bagdad'] };
function tramosToledo(data, e, j, destino) {
  const ruta = TOLEDO_RUTAS[destino]; if (!ruta) return null;
  let o = 'Andalucía'; const out = [];
  for (const d of ruta) { const t = tarifa(data, e, j, o, d); if (t === null || t === undefined) return null; out.push({ d, t }); o = d; }
  return out;
}
function opcionesToledo(data, e, j) {
  const op = [{ id: 'quedar', texto: 'Quedarme (20 dinares)' }];
  for (const d of Object.keys(TOLEDO_RUTAS)) {
    const tr = tramosToledo(data, e, j, d); if (!tr) continue;
    const total = tr.reduce((s, x) => s + x.t, 0);
    const pre = d === 'Magreb' ? 'al Magreb' : 'a ' + d;
    op.push({ id: d, texto: tr.length > 1 ? `Irme ${pre} pasando por El Cairo (${tr.map((x) => x.t).join(' + ')} = ${total}; gasta tus 2 viajes)${conEscorbuto(j)}` : `Irme ${pre} (${total})${conEscorbuto(j)}` });
  }
  return op;
}
const HUIDA_ZANJ = 20;   // Jorge (27 de noviembre, decisión D16): 20 dinares fijos (antes 30); si no los tienes, quedas en deuda con el banco
const LEVA_NOCHES = 30;   // Leva del sultán: 30 noches o 10 dinares (Jorge, 23 de noviembre; antes 15)
const huidaZanj = (data) => (data.rutas.rutas || []).filter((r) => r.modo === 'tierra' && (r.a === 'Bagdad' || r.b === 'Bagdad')).map((r) => (r.a === 'Bagdad' ? r.b : r.a)).filter((id) => id !== 'Basra');
const vecinas = (data, ciudad) => Object.entries(data.rutas.tarifas).filter(([k]) => k.startsWith(ciudad + '>')).map(([k, v]) => ({ id: k.split('>')[1], tarifa: v }));
const vecinaBarata = (data, ciudad, excl = []) => vecinas(data, ciudad).filter((x) => !excl.includes(x.id)).sort((a, b) => a.tarifa - b.tarifa)[0]?.id || 'Bagdad';

// ---------------------------------------------------------------- Eventos
// Las tiradas que provoca una carta llevan su título como contexto (se muestra antes de lanzar los dados).
function conContexto(e, titulo, fn) { const antes = e.ctxCarta; e.ctxCarta = titulo; try { return fn(); } finally { e.ctxCarta = antes; } }
export function aplicarEvento(data, e, id) { return conContexto(e, data.eventos.eventos.find((x) => x.id === id)?.nombre, () => aplicarEvento0(data, e, id)); }
export function aplicarHistorico(data, e, id) { return conContexto(e, data.eventos.historicos.find((x) => x.id === id)?.nombre, () => aplicarHistorico0(data, e, id)); }
function aplicarEvento0(data, e, id) {
  const act = enPartida(e);
  switch (id) {
    case 'E1': NPC.eventoAsesinos(data, e); break;
    case 'E2': e.mods.ladrones = true; break;
    case 'E3': e.sinCaravanasBagdad = true; break;
    case 'E4': break;
    case 'E5': {
      e.mods.armasBagdad = true;
      const en = act.filter((x) => jug(e, x).ciudad === 'Bagdad' && !jug(e, x).transito && !jug(e, x).perdido);
      for (let i = 0; i + 1 < en.length; i += 2) {
        const g = luchaLibre(data, e, en[i], en[i + 1], 'Torneo del Califa');
        jug(e, g).noches += 30; log(e, `${jug(e, g).nombre} gana el torneo y 30 noches.`, { pid: g });
      }
      break;
    }
    case 'E6': e.mods.piratas = true; break;
    case 'E7': {
      const cand = act.slice().sort((a, b) => jug(e, b).noches - jug(e, a).noches);
      for (const c of cand) {
        if (tieneObj(jug(e, c), 'OB42')) { consumirObj(data, e, c, 'OB42'); log(e, `${jug(e, c).nombre} se libra de la cacería con su Disfraz de mendigo.`); continue; }
        e.evento.buscadoE7 = c; log(e, `El Califa declara «buscado» a ${jug(e, c).nombre}: quien lo mate esta ronda gana 200 noches y 40 dinares.`, { pid: c }); break;
      }
      break;
    }
    case 'E8': {
      const c = act.slice().sort((a, b) => jug(e, b).dinares - jug(e, a).dinares)[0];
      if (!c) break;
      if (!peleaNPC(data, e, c, { etq: 'Esposo de Zein', dados: 2, bono: 1, jambiya: true, figura: 'CO' })) { const j = jug(e, c); j.noches -= 30; log(e, `${j.nombre} pierde ante el esposo de Zein: -30 noches.`, { pid: c }); }
      break;
    }
    case 'E9': e.mods.sindbad = true; break;
    case 'E10': e.mods.mercaderArmas = true; break;
    case 'E11': e.mods.emboscada = true; break;
    case 'E12': e.mods.feria = true; break;
    default: break;
  }
}

// E2: se aplica cuando un jugador termina su turno sin haberse movido.
export function finTurno(data, e, pid) {
  const j = jug(e, pid), t = e.turno;
  if (e.mods.ladrones && t && !t.movio && !j.eliminado) {
    if (tieneObj(j, 'OB23')) { consumirObj(data, e, pid, 'OB23'); log(e, `${j.nombre} espanta a los ladrones con su Amuleto de turquesa.`, { pid }); return; }
    const arco = tiroDeArco(data, e, pid, undefined, { ladrones: true });   // regla de la casa: el arco (el escudo ya no tira dado: Jorge, 28 de noviembre)
    if (arco) mostrarDados(e, { por: pid, motivo: 'defensa', grupos: [{ etq: `${j.nombre} dispara su arco a los ladrones (5 o 6)`, valores: [arco.x] }], resumen: [] });
    if (arco?.acierta) { log(e, `${j.nombre} ahuyenta a los ladrones de Alí Babá con su arco.`, { pid }); return; }
    const p = Math.max(0, Math.min(10, j.dinares)); j.dinares -= p; log(e, `Los ladrones de Alí Babá asaltan a ${j.nombre}: pierde ${p} dinares.`, { pid });
    if (j.pj === 'B' && j.npc) { const q = Math.min(80, Math.max(0, j.noches)); j.noches -= q; log(e, `Con ${j.nombre} se ensañan por ser un político indeseado: además le quitan su dignidad (${q} noches).`, { pid, aviso: true }); }   // Jorge (punto 10)
  }
}

// ---------------------------------------------------------------- Eventos históricos
// Cruzada (H21) y Reconquista (Jorge, 19 de noviembre): quien está en las ciudades tomadas paga la caravana normal a su destino (deuda si
// no le alcanza) y se va. Yafar (NPC o jugador) no se va: es un traidor, se alía con los cristianos y recibe 30 dinares y cítricos.
export const LEVANTE = ['Damasco', 'Aleppo', 'Estambul'];
// «Los cristianos toman Toledo» (H2) cierra Andalucía toda esa ronda; al inicio de la siguiente sale sola «Yusuf ibn Tashfín derrota a los
// infieles» (H23) y se puede volver (Jorge, 19 de noviembre). La Reconquista (ronda 18) la cierra para siempre.
export function yusufAndalucia(data, e) {
  if (!e.toledo || e.toledo.fin) return;
  e.toledo.fin = true; if (e.cerradas?.['Andalucía'] === 'toledo') delete e.cerradas['Andalucía'];
  log(e, 'Yusuf ibn Tashfín derrota a los infieles en la batalla de Sagrajas (al-Zallaqa, 1086): ya se puede volver a Andalucía.', { aviso: true });
}
export const CRUZADA_MAX = 3;   // si «La reconquista de Saladino» no ha salido a las 3 rondas, sale a fuerzas
export function saladinoLevante(data, e) {
  if (!e.cruzada || e.cruzada.fin) return;
  e.cruzada.fin = true; for (const c of LEVANTE) if (e.cerradas?.[c] === 'cruzada') delete e.cerradas[c];
  const i = e.mazos.historicos.indexOf('H22'); if (i >= 0) e.mazos.historicos.splice(i, 1);
  log(e, 'La reconquista de Saladino: el Levante vuelve a los musulmanes y ya se puede volver a Damasco, Aleppo y Estambul.', { aviso: true });
}
export function yafarTraidor(data, e, ciudades) {
  for (const j of Object.values(e.jugadores)) {
    if (j.pj !== 'B' || j.eliminado || !ciudades.includes(j.ciudad)) continue;
    j.dinares += 30; if (!tieneItem(j, 'citricos')) darItem(e, j, 'citricos');
    log(e, `¡Yafar es un traidor! ${j.nombre} se alió con los cristianos en ${j.ciudad} y recibió 30 dinares (y cítricos para el viaje).`, { aviso: true });
    HOOK.anunciar?.(e, j.id, `¡Yafar es un traidor! Se alió con los cristianos y recibió 30 dinares por su traición.`, 'gris');
  }
}
function cruzada(data, e) {
  e.cruzada = { ronda: e.ronda };
  e.cerradas ||= {}; for (const c of LEVANTE) e.cerradas[c] = 'cruzada';   // cerradas hasta «La reconquista de Saladino» (H22)
  const m = e.mazos.historicos, k = Math.floor(rnd(e) * (m.length + 1)); m.splice(k, 0, 'H22');   // la carta de Saladino entra al mazo
  yafarTraidor(data, e, LEVANTE);
  for (const j of Object.values(e.jugadores)) {
    if (j.eliminado || j.pj === 'B' || !LEVANTE.includes(j.ciudad)) continue;
    const de = j.ciudad, p = data.rutas.tarifas[de + '>Bagdad'] ?? 0;
    pagar(data, e, j.id, p);   // si no le alcanza, queda en deuda con el banco
    j.ciudad = 'Bagdad'; j.transito = null; huidaCuentaViaje(e, j.id);   // la expulsión cuenta como viaje (Jorge, 21 de noviembre)
    log(e, `Los cruzados expulsan a ${j.nombre} de ${de}: paga ${p} dinares de caravana y llega a Bagdad.`, { pid: j.id, aviso: true });
  }
  log(e, 'Los cruzados conquistan el Levante: nadie puede ir a Damasco, Aleppo ni Estambul hasta que salga «La reconquista de Saladino» (a más tardar 3 rondas después). Esperemos que Saladino devuelva esas tierras a los musulmanes.', { aviso: true });
}
function aplicarHistorico0(data, e, id) {
  const cola = (ids, fn) => { const ord = ordenadoPorTurno(e, ids.filter((x) => !jug(e, x).npc)); ord.forEach((x, i) => fn(x, i === ord.length - 1)); };
  switch (id) {
    case 'H1': cola(humanosEn(e, ['Bagdad', 'Basra']), (pid) => {
      const j = jug(e, pid);
      // Jorge (23 de noviembre): solo se huye a ciudades unidas a Bagdad por tierra, a un turno (ni barco ni río); cuesta HUIDA_ZANJ en todo caso
      const op = huidaZanj(data).map((id) => ({ id, texto: `Huir a ${id} (${HUIDA_ZANJ} dinares${j.dinares < HUIDA_ZANJ ? '; no te alcanzan: quedas en deuda' : ''})${etiquetaBurro(j, id)}` }));
      for (const d of destinosBurro(data, j).filter((x) => huidaZanj(data).includes(x))) op.unshift({ id: 'burro:' + d, texto: `Huir en tu burro a ${d} (sin tarifa)` });   // Jorge (10 de noviembre)
      op.push({ id: 'quedar', texto: 'Aguantar: -30 noches y sin ingreso este turno' });
      pedir(e, { tipo: 'historico', para: [pid], titulo: 'Rebelión de los Zanj', texto: 'Huye de Iraq o aguanta.', opciones: op, porDefecto: 'quedar', cont: { fn: 'ev.h1', args: {} } });
    });
      zanjFugitivos(data, e); break;
    case 'H2': e.toledo = { ronda: e.ronda }; if (e.cerradas?.['Andalucía'] !== 'siempre') (e.cerradas ||= {})['Andalucía'] = 'toledo';   // Andalucía cerrada hasta Yusuf ibn Tashfín (H23)
      cola(humanosEn(e, ['Andalucía']), (pid) => pedir(e, { tipo: 'historico', para: [pid], titulo: 'Los cristianos toman Toledo', texto: 'Paga 20 dinares a un rey cristiano para quedarte o abandona al-Ándalus.',
      opciones: opcionesToledo(data, e, jug(e, pid)), porDefecto: 'quedar', cont: { fn: 'ev.h2', args: {} } })); break;
    case 'H3': e.mods.premioDuelo = 30; break;
    case 'H4': {
      const ids = ordenadoPorTurno(e, humanosEn(e, ['Damasco', 'Bagdad']).filter((x) => !jug(e, x).npc));
      if (ids.length) pedir(e, { tipo: 'historico', modo: 'una', todos: true, para: ids, titulo: 'Revolución abasí',   // todos: con un solo jugador la respuesta también llega por jugador (antes se perdía y no cobraba el saqueo)
      texto: 'Puedes saquear: +40 dinares del banco. Precio: -20 noches y el marcador Buscado (2 rondas). Si no saqueas, no pasa nada.', opciones: [{ id: 'si', texto: 'Saquear' }, { id: 'no', texto: 'No' }], porDefecto: 'no', cont: { fn: 'ev.h4', args: {} } });
      break;
    }
    case 'H5': e.mods.almoravides = true; break;
    case 'H6': e.mods.francos = true; break;
    case 'H7': {
      // Jorge (19 de noviembre): con el Disfraz de mendigo no te reclutan y el disfraz no se gasta.
      const ids = ordenadoPorTurno(e, humanosEn(e, ['Damasco', 'Aleppo', 'El Cairo'])).filter((x) => { if (!tieneObj(jug(e, x), 'OB42')) return true; log(e, `${jug(e, x).nombre} pasa inadvertido en la leva con su Disfraz de mendigo.`, { pid: x }); return false; });
      ids.forEach((pid, i) => {
        const j = jug(e, pid), pf = perfil(data, e, pid), puede = pf.destreza && pf.armas.length > 0;   // el arco no cuenta como arma (Jorge, 19 de noviembre); Jorge (27 nov): vale toda destreza (general, de jambiya o de un arma entrenada), aunque estés herido
        const op = []; if (puede) op.push({ id: 'alistar', texto: 'Alistarme (+30 dinares; pierdo mi acción principal del siguiente turno)' });
        op.push({ id: 'pagar', texto: 'Pagar 10 dinares' }); op.push({ id: 'noches', texto: `Perder ${LEVA_NOCHES} noches` });
        pedir(e, { tipo: 'historico', para: [pid], titulo: 'Leva del sultán', texto: 'El sultán recluta soldados.', opciones: op, porDefecto: 'noches', cont: { fn: 'ev.h7', args: { ultimo: i === ids.length - 1 } } });
      });
      break;
    }
    case 'H21': cruzada(data, e); break;
    case 'H23': yusufAndalucia(data, e); break;
    case 'H22': saladinoLevante(data, e); break;
    case 'H8': e.mods.sabiduria = true; e.sabiduria = { ronda: e.ronda, hasta: e.ronda + 2 }; break;   // 3 rondas (Jorge, 19 de noviembre)
    case 'H9': e.mods.oroMali = true; break;
    case 'H10': e.mods.seda = true; break;
    case 'H11': cola(humanosEn(e, ['India']), (pid) => pedir(e, { tipo: 'historico', para: [pid], titulo: 'Vientos del monzón', texto: 'Debes irte de India o quedarás varado.', opciones: [{ id: 'Isfahán', texto: `Irme a Isfahán (${Math.ceil((data.rutas.tarifas['India>Isfahán'] || 0) / 2)} dinares)` }, ...(jug(e, pid).herido ? [] : [{ id: 'Basra', texto: `Irme a Basra (barco de Sindbad, gratis)${conEscorbuto(jug(e, pid))}` }]), { id: 'varado', texto: 'Quedarme varado (alojamiento doble)' }], porDefecto: jug(e, pid).herido ? 'varado' : 'Basra', cont: { fn: 'ev.h11', args: {} } })); break;
    case 'H12': {
      const ids = humanosEn(e, ['Bagdad']);
      if (ids.length === 1) {
        const pid = ids[0], x = dado(e), j = jug(e, pid);
        mostrarDados(e, { por: pid, motivo: 'h12', grupos: [{ etq: `${j.nombre} en la guerra entre hermanos`, valores: [x] }], resumen: [par(x) ? 'Par: gana 15 dinares.' : 'Impar: paga 15 dinares.'] });
        if (par(x)) j.dinares += 15; else pagar(data, e, pid, 15);
      } else if (ids.length > 1) pedir(e, { tipo: 'historico', modo: 'todos', para: ids, titulo: 'Guerra entre hermanos herederos', texto: 'Elige tu bando en secreto: puño cerrado o mano abierta.', opciones: [{ id: 'puno', texto: 'Puño cerrado' }, { id: 'mano', texto: 'Mano abierta' }], porDefecto: 'puno', cont: { fn: 'ev.h12', args: {} } });
      break;
    }
    case 'H13': e.mods.cordoba = true; break;
    case 'H14': e.mods.selyuqui = true; cola(humanosEn(e, ['Isfahán']), (pid) => preguntaBanquete(data, e, pid)); break;
    case 'H15': e.mods.nilo = true; e.mods.niloAloj = true; break;
    case 'H16': e.mods.rihla = true; break;
    case 'H17': e.mods.especias = true; cola(humanosEn(e, ['Yemen', 'Basra', 'India']), (pid) => preguntaEspecias(data, e, pid)); break;
    case 'H18': e.mods.salteadores = true; break;
    case 'H19': {
      for (const ciudad of ['Bagdad', 'Basra', 'Damasco', 'El Cairo']) {
        let ids = enPartida(e).filter((x) => jug(e, x).ciudad === ciudad && !jug(e, x).transito);
        ids = ids.filter((x) => { if (tieneObj(jug(e, x), 'OB42')) { consumirObj(data, e, x, 'OB42'); log(e, `${jug(e, x).nombre} pasa inadvertido con su Disfraz de mendigo.`); return false; } return true; });
        if (!ids.length) continue;
        const max = Math.max(...ids.map((x) => jug(e, x).dinares)); // los dinares escondidos no cuentan
        for (const pid of ordenadoPorTurno(e, ids.filter((x) => jug(e, x).dinares === max))) {
          const j = jug(e, pid);
          if (j.npc) { if (j.dinares >= 40) { pagar(data, e, pid, 20); log(e, 'Yafar NPC paga a los recaudadores.'); } else mover(data, e, pid, vecinaBarata(data, ciudad), 0, 'huye de los recaudadores'); continue; }
          const vb = vecinaBarata(data, ciudad);
          pedir(e, { tipo: 'historico', para: [pid], titulo: 'Los recaudadores del Califa', texto: 'Tienes más dinares que nadie en esta ciudad: paga o vete.', opciones: [{ id: 'pagar', texto: 'Pagar 20 dinares' }, ...destinosBurro(data, j).map((d) => ({ id: 'burro:' + d, texto: `Irme en mi burro a ${d} (sin tarifa)` })), { id: 'ir', texto: `Irme a ${vb} (tarifa normal)${etiquetaBurro(j, vb)}` }], porDefecto: 'pagar', cont: { fn: 'ev.h19', args: {} } });
        }
      }
      break;
    }
    case 'H20': {
      for (const pid of humanosEn(e, ['Yemen', 'Basra'])) {
        const j = jug(e, pid);
        for (const animal of ['caballo', 'camello', 'burro', 'caballoMongol', 'yegua']) {   // Jorge (12 de noviembre): también yeguas y caballos mongoles
          const nom = ITEMS[animal].nombre.toLowerCase();
          // una sola vez por animal (antes el bucle seguía cobrando hasta dejarte sin dinares y perdías el animal igual)
          for (const c of j.mano.filter((x) => x.tipo === 'item' && x.ref === animal)) {
            if (tieneObj(j, 'OB18') && !j.extra.odreH20) { j.extra.odreH20 = true; consumirObj(data, e, pid, 'OB18'); log(e, `${j.nombre} paga el agua con su Odre.`, { pid }); continue; }
            if (j.dinares >= 5) { j.dinares -= 5; log(e, `${j.nombre} paga 5 dinares por el agua de su ${nom}.`, { pid }); } else { quitarCarta(j, c.uid); /* el burro que muere de sed no se repone (Jorge, 19 de noviembre) */ log(e, `${j.nombre} pierde su ${nom} por la sequía.`, { pid }); }
          }
        }
        for (const c of j.mano) if (c.extra?.h20) delete c.extra.h20;
        j.extra.odreH20 = false;
      }
      break;
    }
    default: break;
  }
}
// marca un animal como ya procesado en H20 para no repetir el cobro
function quitarSoloMarca(j, animal) { const c = j.mano.find((x) => x.tipo === 'item' && x.ref === animal && !x.extra?.h20); if (c) { c.extra = { ...(c.extra || {}), h20: true }; } const sig = j.mano.find((x) => x.tipo === 'item' && x.ref === animal && !x.extra?.h20); if (!sig) { /* fin: el bucle while se corta al marcar todos */ } }

function preguntaBanquete(data, e, pid) {
  pedir(e, { tipo: 'historico', para: [pid], titulo: 'La corte selyúcida en Isfahán', texto: 'Asistir al banquete del sultán cuesta 10 dinares y da 30 noches. Al final tiras un dado: con 1 no ganas nada más; con 2 a 5 te robas una alfombra del palacio (con 3 o 5 te descubren y te cortan una mano por ladrón: quedas herido, pero te quedas con la alfombra); con 6, propina de 30 dinares y 20 noches.', opciones: [{ id: 'si', texto: 'Asistir (10 dinares)' }, { id: 'no', texto: 'No asistir' }], porDefecto: 'no', cont: { fn: 'ev.h14', args: {} } });
}
function preguntaEspecias(data, e, pid) {
  const j = jug(e, pid);
  pedir(e, { tipo: 'historico', para: [pid], titulo: 'Temporada de especias', texto: 'Puedes comprar hasta 2 fardos a 15 dinares y venderlos en Bagdad por 30 sin impuesto.', modo: 'numero', min: 0, max: Math.min(2, Math.floor(j.dinares / 15)), porDefecto: 0, cont: { fn: 'ev.h17', args: {} } });
}

// Rebelión de los Zanj, esclavos fugitivos (Jorge, 28 de noviembre): «si no estás en Bagdad ni en Basra, cada jugador se encuentra un
// esclavo cargador o un esclavo peleador. Depende del dado, impar: peleador, par: cargador. Peleas con él, si lo vences, te lo quedas.
// Si te gana aplican las reglas de ataque a muerte. Pelear con cargador aplican las reglas de quien pelea sin destreza ni armas para el
// esclavo [...] el jugador es el defensor siempre.» El aviso «Te ataca un esclavo fugitivo» es la ventana de ese dado (sale antes de que
// se formen para pelear; durante la pelea no sale nada más). Uno por uno, en orden de turno; Yafar NPC también se lo encuentra.
export const ZANJ_FUGITIVO = {
  pelea: { nom: 'un esclavo fugitivo de pelea', bono: 2, partes: ['alfanje +2 (con destreza)'], intro: 'Un esclavo fugitivo de pelea, con alfanje y destreza en alfanje,', queda: 'esclavoPelea', figura: 'EP', arma: 'alfanje', etq: 'Esclavo fugitivo de pelea' },
  carga: { nom: 'un esclavo fugitivo de carga', bono: 0, partes: ['sin armas ni destreza'], intro: 'Un esclavo fugitivo de carga, sin armas ni destreza,', queda: 'esclavoCarga', figura: 'EC', arma: '', etq: 'Esclavo fugitivo de carga' },
};
const zanjAlcanza = (e, pid) => { const j = jug(e, pid); return !!j && !j.eliminado && !j.sacado && !['Bagdad', 'Basra'].includes(j.ciudad); };
function zanjFugitivos(data, e) {
  const ids = ordenadoPorTurno(e, enPartida(e).filter((x) => zanjAlcanza(e, x)));
  zanjSiguiente(data, e, ids);
}
function zanjSiguiente(data, e, resto) {
  const lista = resto.filter((x) => zanjAlcanza(e, x)); if (!lista.length) return;
  const [pid, ...sig] = lista, j = jug(e, pid), x = dado(e), A = par(x) ? ZANJ_FUGITIVO.carga : ZANJ_FUGITIVO.pelea;
  mostrarDados(e, { por: pid, npc: !!j.npc, motivo: 'evento', titulo: `¡A ${j.nombre} lo ataca un esclavo fugitivo!`, boton: 'Ver quién te ataca',
    grupos: [{ etq: `Rebelión de los Zanj: un esclavo fugitivo ataca a ${j.nombre} en ${j.ciudad}. Impar, es un esclavo de pelea; par, uno de carga`, valores: [x] }],
    resumen: [`¡Un esclavo fugitivo ataca a ${j.nombre}! Sale ${x}: es ${A.nom}, ${A.bono ? 'con alfanje y destreza en alfanje' : 'sin armas ni destreza'}. Si lo vence, se lo queda; si pierde, es un ataque a muerte.`] });
  log(e, `${A.etq} se planta frente a ${j.nombre} en ${j.ciudad} para pelear.`, { pid, peleaNPC: A.figura, etq: A.etq, armaNPC: A.arma, ...esclavosLog(e, null, j) });
  peleaRayhan(data, e, { por: null, victima: pid, nLog: e.logN, atacante: A, cont: { fn: 'zanj.sig', args: { resto: sig } } });
}
registrar('zanj.sig', (data, e, { resto = [] }) => zanjSiguiente(data, e, resto));
registrar('ev.h1', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  if (resp.opcion === 'quedar') {
    j.noches -= 30; (e.mods.sinIngreso ||= {})[pid] = true;
    const t = `${j.nombre} aguanta la rebelión de los Zanj en ${j.ciudad}: -30 noches y sin ingreso este turno.`;
    log(e, t, { pid, aviso: true }); HOOK.anunciar?.(e, pid, t, 'rojo'); return;   // Jorge (3 de diciembre): la consecuencia se ve
  }
  if (String(resp.opcion).startsWith('burro:')) { mover(data, e, pid, resp.opcion.slice(6), 0, 'huye de la rebelión en su burro'); return; }
  if (!huidaZanj(data).includes(resp.opcion)) return;
  mover(data, e, pid, resp.opcion, HUIDA_ZANJ, 'huye de la rebelión');
});
registrar('ev.h2', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  // Jorge (27 de noviembre, decisión D06): quien no puede pagar «paga lo que lleve y el rey lo escolta gratis al Magreb» (carta y R 17.2).
  const escolta = (porque) => { const lleva = Math.max(0, j.dinares); if (lleva) { j.dinares -= lleva; log(e, `${j.nombre} paga al rey cristiano todo lo que lleva: ${lleva} dinares.`, { pid }); } mover(data, e, pid, 'Magreb', 0, porque); };
  if (resp.opcion === 'quedar') { if (j.dinares < 20) { escolta('no tiene los 20 dinares y es escoltado por un rey cristiano'); return; } pagar(data, e, pid, 20); log(e, `${j.nombre} paga 20 dinares y se queda en Andalucía.`, { pid }); return; }
  const tramos = tramosToledo(data, e, j, resp.opcion);
  if (!tramos) { escolta('es escoltado al Magreb'); return; }   // nunca un viaje sin tarifa (antes Bagdad salía «(null)» y gratis)
  if (patrimonio(j) < tramos.reduce((s, x) => s + x.t, 0)) { escolta('no le alcanza para el viaje y es escoltado al Magreb'); return; }
  for (const x of tramos) mover(data, e, pid, x.d, x.t, 'abandona al-Ándalus');   // a Bagdad: dos tramos, cada uno cuenta como viaje
});
export const SAQUEO_H4 = 40;
registrar('ev.h4', (data, e, args, resp) => {
  // Jorge (28 de noviembre): todos los que saquean cobran lo mismo, 40 dinares (antes el segundo en la misma ciudad cobraba 20).
  for (const pid of ordenadoPorTurno(e, Object.keys(resp).filter((k) => resp[k].opcion === 'si'))) {
    const j = jug(e, pid);
    j.dinares += SAQUEO_H4; j.noches -= 20; marcarBuscado(data, e, j, { tipo: 'saqueo' });
    log(e, `${j.nombre} saquea durante la revolución: +${SAQUEO_H4} dinares, -20 noches y es Buscado.`, { pid });
  }
});
registrar('ev.h7', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  if (resp.opcion === 'alistar') { j.dinares += 30; j.extra.sinPrincipal = true; (e.mods.alistados ||= []).push(pid); log(e, `${j.nombre} se alista en la leva del sultán.`, { pid }); }
  else if (resp.opcion === 'pagar' && j.dinares >= 10) { j.dinares -= 10; } else { j.noches -= LEVA_NOCHES; }
  if (args.ultimo) {
    const por = {}; for (const x of e.mods.alistados || []) (por[jug(e, x).ciudad] ||= []).push(x);
    for (const [c, ids] of Object.entries(por)) for (let i = 0; i + 1 < ids.length; i += 2) { const g = luchaLibre(data, e, ids[i], ids[i + 1], 'Duelo de entrenamiento (sin heridas ni muertes)'); jug(e, g).dinares += 20; log(e, `${jug(e, g).nombre} gana el duelo de entrenamiento y 20 dinares.`, { pid: g }); }
    e.mods.alistados = [];
  }
});
registrar('ev.h11', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  if (resp.opcion === 'varado') { (e.mods.varado ||= {})[pid] = true; (e.mods.alojDoble ||= []).push('India'); log(e, `${j.nombre} queda varado en India.`, { pid }); return; }
  if (resp.opcion === 'Basra' && j.herido) { (e.mods.varado ||= {})[pid] = true; (e.mods.alojDoble ||= []).push('India'); log(e, `${j.nombre} está herido y no puede embarcarse: queda varado en India.`, { pid }); return; }
  if (resp.opcion === 'Basra') mover(data, e, pid, 'Basra', 0, 'embarca con Sindbad'); else mover(data, e, pid, 'Isfahán', Math.ceil(tarifa(data, e, j, 'India', 'Isfahán') / 2), 'se va de India');
});
registrar('ev.h12', (data, e, args, resp) => {
  const lados = { puno: [], mano: [] }; for (const [k, v] of Object.entries(resp)) lados[v.opcion].push(k);
  log(e, `Guerra entre hermanos: puño (${lados.puno.map((x) => nombre(e, x)).join(', ') || '—'}) frente a mano (${lados.mano.map((x) => nombre(e, x)).join(', ') || '—'}).`);
  if (lados.puno.length === lados.mano.length) return;
  const perd = lados.puno.length < lados.mano.length ? lados.puno : lados.mano, gan = perd === lados.puno ? lados.mano : lados.puno;
  for (const p of perd) {
    const j = jug(e, p);
    if (j.dinares >= 15 * gan.length) { for (const g of gan) { j.dinares -= 15; jug(e, g).dinares += 15; } log(e, `${j.nombre} paga 15 dinares a cada ganador.`, { pid: p }); }
    else mover(data, e, p, 'Damasco', 0, 'huye a Damasco');
  }
});
// H14 (Jorge, 8 de noviembre): la entrada cuesta 10 dinares y siempre da 30 noches; luego 1 dado con su botón. 1: nada más.
// 2 a 5: se roba una alfombra de Isfahán; con 3 o 5 además queda herido (le cortan una mano por ladrón), pero conserva la alfombra.
// 6: propina de 30 dinares y 20 noches.
registrar('ev.h14', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  if (resp.opcion !== 'si' || j.dinares < 10) return;
  j.dinares -= 10; j.noches += 30; const x = dado(e);
  const res = x === 1 ? 'No gana nada más: solo las 30 noches del banquete.'
    : x === 6 ? 'Propina del sultán: 30 dinares y 20 noches.'
    : par(x) ? 'Se roba una alfombra del palacio sin que nadie lo vea.'
    : 'Se roba una alfombra del palacio, pero lo descubren: le cortan una mano por ladrón y queda herido (se queda con la alfombra).';
  conContexto(e, 'La corte selyúcida en Isfahán', () => mostrarDados(e, { por: pid, motivo: 'h14', grupos: [{ etq: `${j.nombre} en el banquete`, valores: [x] }], resumen: [`${j.nombre} asiste al banquete del sultán: paga 10 dinares y gana 30 noches.`, res] }));
  if (x === 6) { j.dinares += 30; j.noches += 20; }
  else if (x >= 2) { darItem(e, j, 'alfombraIsfahan'); if (!par(x)) j.herido = true; }   // aparte de las 20 del bazar (Jorge, 19 de noviembre)
});
registrar('ev.h17', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid), n = Math.min(resp.numero || 0, Math.floor(j.dinares / 15));
  if (!n) return; j.dinares -= 15 * n; for (let i = 0; i < n; i++) darItem(e, j, 'especias', { ronda: e.ronda }); log(e, `${j.nombre} compra ${n} fardo(s) de especias.`, { pid });
});
registrar('ev.h19', (data, e, args, resp) => {
  const pid = resp.pid, j = jug(e, pid);
  if (resp.opcion === 'pagar' && j.dinares >= 20) { pagar(data, e, pid, 20); log(e, `${j.nombre} paga 20 dinares a los recaudadores.`, { pid }); return; }   // sin los 20 dinares completos, huye
  if (String(resp.opcion).startsWith('burro:')) { mover(data, e, pid, resp.opcion.slice(6), 0, 'huye de los recaudadores en su burro'); return; }
  const dest = vecinaBarata(data, j.ciudad); mover(data, e, pid, dest, tarifa(data, e, j, j.ciudad, dest) ?? 0, 'huye de los recaudadores');
});
registrar('ev.h13', (data, e, args, resp) => { const pid = resp.pid, j = jug(e, pid); if (resp.opcion === 'si' && j.dinares >= 10) { j.dinares -= 10; j.noches += 25; log(e, `${j.nombre} disfruta de los baños y el banquete de Córdoba: +25 noches.`, { pid }); } });

// ---------------------------------------------------------------- al salir: patrullas, emboscadas (E11, H6, H18)
export function salida(data, e, pid, args, paso = 0) {
  const j = jug(e, pid), origen = j.ciudad, dest = args.destino;
  const pasos = [];
  if (e.mods.emboscada) pasos.push('E11');
  if (e.mods.francos && ['Damasco', 'Aleppo'].includes(origen)) pasos.push('H6');
  if (e.mods.salteadores && ((origen === 'Bagdad' && dest === 'Isfahán') || (origen === 'Isfahán' && dest === 'Bagdad'))) pasos.push('H18');
  for (let i = paso; i < pasos.length; i++) {
    const p = pasos[i];
    if (p === 'E11') {
      const x = dado(e);
      mostrarDados(e, { por: pid, motivo: 'e11', grupos: [{ etq: `${j.nombre}: emboscada en el camino`, valores: [x] }], resumen: [x === 1 ? 'Bandidos: pierdes la mitad de tus dinares.' : 'Pasas sin problemas.'] });
      if (x === 1) { if (tieneObj(j, 'OB29')) { consumirObj(data, e, pid, 'OB29'); log(e, 'El Salvoconducto del Califa te libra de los bandidos.'); } else j.dinares = Math.ceil(j.dinares / 2); }
      continue;
    }
    if (tieneObj(j, 'OB29')) { consumirObj(data, e, pid, 'OB29'); log(e, `${j.nombre} muestra su Salvoconducto del Califa: nadie le cobra peaje.`, { pid }); continue; }
    const op = [];
    if (j.dinares >= 10) op.push({ id: 'pagar', texto: p === 'H6' ? 'Pagar la escolta (10 dinares)' : 'Pagar a los salteadores (10 dinares)' });
    op.push({ id: 'pelear', texto: 'Pelear contra la Patrulla (gana +20 dinares, pierde −20 y queda herido)' });
    pedir(e, { tipo: 'historico', para: [pid], titulo: p === 'H6' ? 'Los francos en el camino' : 'Salteadores de la ruta de Persia', texto: 'Paga o pelea.', opciones: op, porDefecto: op[0].id, cont: { fn: 'ev.salida', args: { pid, args, paso: i + 1 } } });
    return true;
  }
  return false;
}
registrar('ev.salida', (data, e, args, resp) => {
  const pid = args.pid, j = jug(e, pid);
  if (resp.opcion === 'pagar') { j.dinares -= 10; }
  else if (peleaNPC(data, e, pid, { etq: 'Patrulla', dados: 2, bono: 1 }))   // R 17.2: la Patrulla tira 2 dados y suma 1 (Jorge, 27 de noviembre, decisión D07)
  { j.dinares += 20; log(e, `${j.nombre} vence a la Patrulla: +20 dinares.`, { pid }); }
  else { pagar(data, e, pid, 20); const h = heridoTrasNPC(e, j); log(e, `${j.nombre} pierde ante la Patrulla: −20 dinares${h ? ' y herido' : ''}.`, { pid }); }
  if (j.eliminado) return;
  if (salida(data, e, pid, args.args, args.paso)) return;
  HOOK.partir(data, e, pid, args.args);
});

// ---------------------------------------------------------------- al llegar a una ciudad
export function alLlegar(data, e, pid, origen, primera) {
  const j = jug(e, pid), t = e.turno, c = j.ciudad, m = e.mods;
  if (m.almoravides && ((origen === 'Magreb' && c === 'Andalucía') || (origen === 'Andalucía' && c === 'Magreb'))) {
    j.noches += 15; const x = dado(e);
    mostrarDados(e, { por: pid, motivo: 'h5', grupos: [{ etq: `${j.nombre}: el ejército almorávide`, valores: [x] }], resumen: [x === 1 ? 'El ejército requisa 10 dinares.' : 'Sin requisas.'] });
    if (x === 1) j.dinares = Math.max(0, j.dinares - 10);
  }
  if (m.sabiduria && c === 'Bagdad' && j.mano.some(esLibro)) { j.dinares += 20; log(e, `${j.nombre} llega a la Casa de la Sabiduría con un libro: +20 dinares.`, { pid }); }
  if (m.oroMali && c === 'El Cairo') { j.dinares += 20; log(e, `${j.nombre} recibe una propina de oro en El Cairo: +20 dinares.`, { pid }); }
  if (m.seda && c === 'Samarcanda') { j.noches += 20; log(e, `${j.nombre} llega a Samarcanda por la Ruta de la Seda: +20 noches.`, { pid }); }
  if (m.rihla && t && t.tramos === 2 && !t.rihlaPagada) { t.rihlaPagada = true; j.noches += 20; log(e, `${j.nombre} completa un viaje de estudio: +20 noches.`, { pid }); }
  if (j.npc) return;
  if (m.cordoba && c === 'Andalucía') pedir(e, { tipo: 'historico', para: [pid], titulo: 'Esplendor de Córdoba', texto: 'Baños y banquete: paga 10 dinares y gana 25 noches.', opciones: [{ id: 'si', texto: 'Pagar 10 dinares' }, { id: 'no', texto: 'No' }], porDefecto: 'no', cont: { fn: 'ev.h13', args: {} } });
  if (m.selyuqui && c === 'Isfahán') preguntaBanquete(data, e, pid);
  if (m.especias && ['Yemen', 'Basra', 'India'].includes(c)) preguntaEspecias(data, e, pid);
}
export function finRonda(data, e) {}
