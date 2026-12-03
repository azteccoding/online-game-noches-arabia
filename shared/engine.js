// Motor de reglas AUTORITATIVO de «Mil y una Noches». Código puro (sin DOM, sin APIs de Node):
// lo usan el servidor (server/index.js) y el adaptador demo del navegador (src/game/adapters/localAdapter.js).
// Los datos (JSON de src/data) se INYECTAN: nuevoJuego(data, ...), reducir(data, ...), vista(data, ...).
// Referencias al reglamento: «R 7.3» = sección 7.3 del reglamento extendido.
// Módulos: base (utilidades, decisiones, dados), pelea (R 11-12), objetos (R 15), retos (R 14), tesoros (R 16), eventos (R 17),
// npc (R 13, 20, 21), personajes (R 10).
import {
  VERSION_ESTADO, MIN_LECTURA_MS, MIN_DADOS_MS, AUTOCIERRE_DADOS_MS, rnd, dado, dados, suma, barajar, clone, ok, err, ciudadDe, pjDe, objDe, activos, humanosVivos, enCiudad, nombre, log,
  cartaDatos, itemDatos, publicarCarta, robar, siguienteDados, bloqueado, responderPend, vencerPend, tieneItem, tieneEsp, uid, darItem, quitarCarta, recortarMano, pagar, patrimonio,
  eliminar, HOOK, tarifa, ITEMS, mostrarDados, esLibro, valorLibro, valorVino, mostrarDados as _md, CONT, registrar, pedir,
textoBuscado, nEsclavos, esclavosDePelea, nochesTratoEsclavas, ESCLAVAS,
motivoNoSalir,
apurosZein, enPartida, POR_CIUDAD, EN_BOTIN, copiasPorCiudad, ponerExistencia, sacarExistencia, quitarPrimero, info, puedePrincipal, BURROS, esRutaMar, viajePorMar, HERIDO_BARCO, jambiyaEscondida, jambiyaALaMano, tramosMax, MSJ_HUIDA_TRAMO, huidaCuentaViaje, ciudadCerrada, motivoCerrada, cobrarDeudasAlLlegar, } from './base.js';
import { atacar, perfil, validarAtaque, anularPelea, deshacerPelea } from './pelea.js';
import * as OBJ from './objetos.js';
import * as RET from './retos.js';
import * as TES from './tesoros.js';
import * as EVE from './eventos.js';
import * as NPC from './npc.js';
import * as PJ from './personajes.js';
import * as EJ from './eventosJugador.js';
import * as ESC from './esclavos.js';
import { vista3d } from './vista3d.js';
import * as REA from './reacciones.js';

export { VERSION_ESTADO, MIN_LECTURA_MS, MIN_DADOS_MS, cartaDatos, clone };

export function multiplicadorRonda(data, ronda, nJugadores) {
  const tabla = nJugadores >= 7 ? data.config.multiplicador7a8Jugadores : data.config.multiplicadorNoches;   // R 6.5
  for (const [a, b, m] of tabla) if (ronda >= a && ronda <= b) return m;
  return 1;
}

// ---------------------------------------------------------------- creación
export function nuevoJuego(data, { codigo = 'MIL1', semilla = Date.now() & 0x7fffffff, ahora = Date.now(), opciones = {} } = {}) {
  return {
    v: VERSION_ESTADO, codigo, semilla, ahora, creado: ahora, fase: 'lobby', ronda: 0, host: null, pinHost: String(1000 + (semilla % 9000)),
    jugadores: {}, orden: [], turno: null, dados: null, colaDados: [], pend: null, colaPend: [], pelea: null, ultimaCarta: null, historial: [], log: [], tratos: {}, seq: 0,
    mazos: null, stock: {}, caravanas: [], ganadores: null, derrota: null, evento: { actual: null, historico: null }, mods: {}, sinCaravanasBagdad: false,
    opciones: { dificultad: 'normal', rapido: false, ...opciones }, solitario: false, asesinos: { actuaron: false, contrato: null }, firmanes: 3,
    kanmakan: { dueno: null, usada: false }, tesoros: {}, hayEliminados: false, cuentosSacados: [],
  };
}

function nuevoJugador(e, id, nombreJ, token) {
  return { id, nombre: String(nombreJ || 'Jugador').slice(0, 24), token, pj: null, listo: false, conectado: true, dinares: 0, noches: 0, ciudad: 'Bagdad', ciudadPrevia: null,
    visitadas: [], mano: [], herido: false, perdido: false, buscado: 0, eliminado: false, escondido: 0, mensajes: [], retosHechos: [], misiones: [], destreza: false, turnos: 0,
    transito: null, ventajaCombate: 0, extra: {} };
}
export function unir(e, { nombre: nom, token }) {
  const id = 'j' + (++e.seq);
  e.jugadores[id] = nuevoJugador(e, id, nom, token);
  e.orden.push(id);
  if (!e.host) e.host = id;
  return id;
}
// Regla de la casa: en la sala, el banco es el primero que eligió personaje, está conectado y marcó «listo». Hasta entonces lo es, de manera
// provisional, quien entró primero. Si alguien cede el banco o lo reclama con el PIN, esa decisión se respeta.
function bancoDeSala(e) {
  if (e.fase !== 'lobby' || (e.bancoFijo && e.jugadores[e.host]?.conectado !== false)) return;   // si el banco se desconecta, pasa al siguiente
  const c = Object.values(e.jugadores).filter((j) => j.pj && j.listo && j.conectado !== false).sort((a, b) => (a.listoEn || 0) - (b.listoEn || 0))[0];
  if (c) e.host = c.id;
}
// Regla de la casa: con todos conectados y listos arranca una cuenta regresiva; el banco también puede iniciar antes, a mano.
// Regla de la casa (Jorge, 7 de noviembre): «Esperar a más jugadores» detiene la cuenta; se marca sola con un solo jugador listo y, una vez que hay
// banco, solo el banco lo desmarca. Los desconectados no bloquean el inicio: no entran a la partida.
export const CUENTA_INICIO_MS = 15000, SACAR_SALA_MS = 20000;
const enSala = (e) => Object.values(e.jugadores).filter((j) => !j.npc && j.conectado !== false);
function salaLista(e) {
  if (e.esperarMas) return false;
  const js = enSala(e);
  if (!js.length || !js.every((j) => j.pj && j.listo)) return false;
  const conPj = js.filter((j) => j.pj);
  if (conPj.length > 8) return false;
  return conPj.length < 4 || conPj.some((j) => j.pj === 'B');
}
// Qué falta para que arranque la cuenta regresiva (se muestra en la sala).
function faltaParaIniciar(e) {
  const r = [];
  for (const j of Object.values(e.jugadores)) {
    if (j.npc) continue;
    if (j.conectado === false) continue;                                       // los desconectados no bloquean: no entran a la partida
    if (!j.pj) r.push(`${j.nombre} (sin personaje)`); else if (!j.listo) r.push(`${j.nombre} (no está listo)`);
  }
  const conPj = enSala(e).filter((j) => j.pj);
  if (e.esperarMas) r.push('que el banco desmarque «Esperar a más jugadores»');
  if (conPj.length >= 4 && !conPj.some((j) => j.pj === 'B')) r.push('alguien que juegue con Yafar el Bermekí (con 4 o más jugadores)');
  return r;
}
// Regla de la casa: se puede entrar tarde mientras no termine la primera ronda.
export const puedeUnirse = (e) => e.fase === 'juego' && e.ronda === 1 && Object.values(e.jugadores).filter((j) => j.pj).length < 8;
export function unirTarde(e, { nombre: nom, token }) {
  const id = 'j' + (++e.seq);
  e.jugadores[id] = { ...nuevoJugador(e, id, nom, token), tarde: true };           // aún no está en el orden: entra cuando elige personaje
  return id;
}
// Jorge (19 de noviembre): idiomas de inicio (Jamil, persa; Zein y Ruyán, árabe: el mismo marcador que dejan R46 y R47) y objetos de
// inicio (Anís: un Disfraz de mendigo, que no sale de ningún mercado).
// Jorge (19 de noviembre): Zein empieza con 15 dinares más: su mahr (dote), que le da su esposo. Sale una carta y los dinares
// llegan al cerrarla (como las cartas de cuentos; si no la cierra, a los 90 segundos).
export const MAHR = 15;
const palacioGratis = (j, d) => !!j.extra?.viajePalacio && j.turnos <= PJ.PALACIOS.turnos && PJ.PALACIOS.ciudades.includes(d);
function inicioExtra(e, j, p) {
  if (p.mahr) { const ent = publicarCarta(e, { id: 'mahr', deck: 'especial', titulo: 'Mahr', sub: 'Dote de Zein', texto: `Tu esposo te entrega tu mahr (dote): +${p.mahr} dinares.`, arte: 'es' }, j.id, [j.id]); j.extra.mahrPend = { monto: p.mahr, nro: ent.nro, t: e.ahora }; }
  if (j.pj === '6' && !j.npc) {   // Zubayda: viaje gratis a los palacios de los primos del Califa (Jorge, 20 de noviembre)
    j.extra.viajePalacio = true;
    publicarCarta(e, { id: 'palacio', deck: 'especial', titulo: 'Los palacios del Califa', sub: 'Zubayda', texto: `El Califa tiene palacios para sus primos en ${PJ.PALACIOS.ciudades.join(', ').replace(/, ([^,]*)$/, ' y $1')} y te manda como entretenimiento nocturno: en tus dos primeros turnos puedes viajar gratis a una de esas ciudades (un solo viaje). Si no lo usas, se pierde.`, arte: 'es' }, j.id, [j.id]);
  }
  // Jorge (24 de noviembre): Ruyán empieza con 200 noches y, al empezar, le sale su carta («noches del sabio Ruyán», pintada por Jorge). Solo avisa: las noches ya las tiene.
  if (j.pj === '5' && !j.npc && p.inicio?.noches) publicarCarta(e, { id: 'noches-ruyan', deck: 'especial', titulo: 'Noches del Sabio Ruyán', sub: 'Sabio Ruyán', texto: `Empiezas la partida con ${p.inicio.noches} noches.`, arte: 'es' }, j.id, [j.id]);
  if (p.destrezaJambiyaInicio) j.extra.destrezaJambiya = true;   // Zein empieza con destreza en la jambiya (Jorge, 19 de noviembre)
  if (p.idiomasInicio?.length) j.extra.idiomas = [...new Set([...(j.extra.idiomas || []), ...p.idiomasInicio])];
  for (const ref of p.objetosInicio || []) j.mano.push({ uid: uid(e), tipo: 'objeto', ref, pub: true });
}
function incorporarTarde(data, e, pid) {
  const j = e.jugadores[pid], p = pjDe(data, j.pj);
  if (!puedeUnirse(e)) return err('La primera ronda ya terminó: ya no se puede entrar a esta partida.');
  j.dinares = p.inicio.dinares; j.noches = p.inicio.noches || 0; j.ciudad = 'Bagdad'; j.visitadas = ['Bagdad']; j.ciudadPrevia = null; j.destreza = !!p.destreza; if (p.entrenado?.length) j.extra.entrenado = Object.fromEntries(p.entrenado.map((x) => [x, true]));   // Nureddín: cimitarra entrenada de inicio
  for (const arma of p.arma || []) j.mano.push({ uid: uid(e), tipo: 'item', ref: arma, pub: true });
  for (const ref of p.cartasInicio || []) j.mano.push({ uid: uid(e), tipo: 'item', ref, pub: true });   // Zein: Dados del Cairo
  inicioExtra(e, j, p);
  { const n = e.orden.filter((i) => e.jugadores[i].pj && !e.jugadores[i].npc).length + (e.orden.includes(pid) ? 0 : 1); e.firmanes += Math.max(0, firmanesEnVenta(n) - firmanesEnVenta(n - 1)); }   // quien entra tarde puede sumar uno a la venta
  j.tarde = false; j.listo = true; j.eliminado = false;
  e.orden = yafarAlFinal(e, [...e.orden.filter((x) => x !== pid), pid]);
  if (e.turno) e.turno.idx = e.orden.indexOf(e.turno.pid);
  e.participantes = (e.participantes || 0) + 1; e.solitario = false;
  // Jorge (19 de noviembre): los burros ya no dependen del número de jugadores (2 en Basra, luego 1 en Aleppo y 1 en Damasco)
  log(e, `${j.nombre} se une a la partida con ${p.nombre}: jugará al final de esta ronda.`, { pid, aviso: true });
  return ok();
}
export function conexion(e, pid, conectado) {
  const j = e.jugadores[pid];
  if (j && e.fase === 'juego' && !j.npc && !j.eliminado && j.conectado !== conectado) {   // aviso a todos: se desconectó / volvió
    const esperando = !conectado && e.turno?.pid === pid;
    log(e, conectado ? `${j.nombre} volvió a la partida.` : `⚠ ${j.nombre} se desconectó${esperando ? ': es su turno y la partida lo está esperando' : ''}.`, { aviso: true, pid });
  }
  if (j) { if (e.fase === 'lobby' && !conectado && j.conectado !== false) j.desconectadoEn = e.ahora; if (conectado) delete j.desconectadoEn; j.conectado = conectado; }
  bancoDeSala(e);
  if (!conectado && e.host === pid && e.cajaAbierta) { e.cajaAbierta = false; log(e, `Se cerró la caja del banco (${e.jugadores[pid].nombre} se desconectó).`, { caja: true }); }
}

// ---------------------------------------------------------------- mazos
function prepararMazos(data, e) {
  const cc = {};
  for (const t of data.trivias.trivias) (cc[t.ciudad] ||= []).push({ k: 't', id: t.id });
  // Jorge (27 de noviembre, D18): no hay cartas «De mesa»; se quitaron del juego, del reglamento y del mazo impreso. Solo salen trivias.
  for (const c of Object.keys(cc)) barajar(e, cc[c]);
  const botin = [], guardadas = [];
  e.stock = {};
  for (const o of data.objetos.mazo) {                                                                       // R 15.2: Botín 47 cartas, Mercado 89
    if (o.sinVenta) for (let i = 0; i < o.copias; i++) botin.push(o.id); else if (POR_CIUDAD[o.id]) { if (EN_BOTIN.includes(o.id)) botin.push(o.id); e.stock[o.id] = POR_CIUDAD[o.id].length * copiasPorCiudad(o.id); (e.stockCiudad ||= {})[o.id] = Object.fromEntries(POR_CIUDAD[o.id].map((c) => [c, copiasPorCiudad(o.id)])); continue; }   // pala y linterna: una en cada mercado, sin Botín (Jorge, 10 de noviembre)
    else { botin.push(o.id); e.stock[o.id] = Math.max(1, o.copias - 2); for (let i = e.stock[o.id]; i < o.copias - 1; i++) guardadas.push(o.id); }
  }
  // Escasez (regla de la casa): el mercado empieza con copias − 2 de cada objeto; las demás copias siguen en el juego y van saliendo, con lo vendido, al empezar cada ronda.
  e.reposicion = barajar(e, guardadas);
  e.mazos = {
    eventos: barajar(e, data.eventos.eventos.filter((x) => !x.carrera).flatMap((x) => Array(COPIAS_EVENTO[x.id] ?? 1).fill(x.id))), historicos: barajar(e, data.eventos.historicos.flatMap((x) => Array(COPIAS_HISTORICO[x.id] ?? 1).fill(x.id))),
    mensajes: barajar(e, data.mensajes.mensajes.map((x) => x.id)), cc, botin: barajar(e, botin), ifrit: barajar(e, data.objetos.ifrit.cartas.map((c) => c.id)),
    descarte: { eventos: [], historicos: [], mensajes: [] /* Mensajes fuera de juego: registro, nunca se barajan de nuevo */, botin: [], ifrit: [], cc: {} },
  };
  e.cuentosSacados = [];
}

// Escasez (regla de la casa): lo vendido o gastado no vuelve al mercado al instante; al empezar cada ronda regresan unos pocos objetos.
function reponerMercado(data, e) {
  const n = data.objetos.escasez?.reposicionPorRonda ?? 2;
  const vuelven = (e.reposicion ||= []).splice(0, n);
  for (const id of vuelven) ponerExistencia(e, id);
  if (vuelven.length) log(e, `Vuelven al bazar: ${vuelven.map((id) => objDe(data, id)?.nombre || id).join(', ')}.`);
}

// ---------------------------------------------------------------- partida
// Regla de la casa (Jorge, 7 de noviembre): a la venta hay 1 Firmán por cada 3 jugadores, redondeando hacia arriba; el que trae Yafar va aparte.
export const firmanesEnVenta = (n) => Math.ceil(Math.max(0, n) / 3);
// Punto 8 (Jorge): el Firmán de Yafar llega del Califa en su 3er turno, tiene costo cada turno y lo puede vender en Bagdad.
export const FIRMAN_YAFAR = { turno: 3, costo: { facil: 12, normal: 10, dificil: 5 }, venta: { facil: 20, normal: 25, dificil: 15 } };
const dif = (e) => (['facil', 'normal', 'dificil'].includes(e.opciones?.dificultad) ? e.opciones.dificultad : 'normal');
export const costoFirmanYafar = (e) => FIRMAN_YAFAR.costo[dif(e)];
export const ventaFirmanYafar = (e) => FIRMAN_YAFAR.venta[dif(e)];
const firmanDeYafar = (j) => j.mano.find((c) => c.tipo === 'especial' && c.ref === 'F1' && c.extra?.yafar);
function firmanYafarTurno(data, e, j) {
  if (j.pj !== 'B') return;
  if (j.turnos === FIRMAN_YAFAR.turno && !j.extra.firmanRecibido) {
    j.extra.firmanRecibido = true;
    j.mano.push({ uid: uid(e), tipo: 'especial', ref: 'F1', pub: true, extra: { yafar: true } });
    const s = data.objetos.especiales.find((x) => x.id === 'F1');
    publicarCarta(e, { id: 'F1', deck: 'especial', titulo: s.nombre + ' (de Yafar)', sub: 'Carta especial', texto: `El Califa le entrega a ${j.nombre} un Firmán: con él puede portar y usar arco y jambiya en Bagdad, y desafiar y robar allí. A Yafar le cuesta ${costoFirmanYafar(e)} dinares cada turno; puede venderlo en Bagdad por ${ventaFirmanYafar(e)} y entonces queda a la venta como un Firmán normal.`, arte: s.arte, ref: s.refReglamento }, null);
    log(e, `El Califa le entrega un Firmán a ${j.nombre}: arco y jambiya en Bagdad, y desafiar y robar allí. Le cuesta ${costoFirmanYafar(e)} dinares por turno.`, { pid: j.id, aviso: true });
    return;
  }
  const f = firmanDeYafar(j); if (!f) return;
  if (!j.npc) return;                                                    // Jorge: a Yafar jugador su Firmán no le cuesta
  const c = costoFirmanYafar(e);
  if (j.dinares >= c) { j.dinares -= c; log(e, `${j.nombre} paga ${c} dinares por mantener su Firmán.`, { pid: j.id }); }
  else { j.mano.splice(j.mano.indexOf(f), 1); e.firmanes = (e.firmanes || 0) + 1; log(e, `${j.nombre} no puede pagar los ${c} dinares de su Firmán: lo devuelve al Califa y queda a la venta.`, { pid: j.id, aviso: true }); }
}
export function venderFirmanYafar(data, e, pid) {
  const j = e.jugadores[pid], f = firmanDeYafar(j);
  if (j.pj !== 'B' || !f) return err('No tienes el Firmán de Yafar.');
  if (j.ciudad !== 'Bagdad') return err('El Firmán se le vende al Califa en Bagdad.');
  const v = ventaFirmanYafar(e); j.mano.splice(j.mano.indexOf(f), 1); j.dinares += v; e.firmanes = (e.firmanes || 0) + 1;
  log(e, `${j.nombre} le vende su Firmán al Califa por ${v} dinares: queda a la venta como un Firmán normal.`, { pid, aviso: true });
  return ok();
}
function iniciar(data, e) {
  for (const j of Object.values(e.jugadores)) if (!j.npc && j.conectado === false && j.pj) { j.pj = null; j.listo = false; }   // quien no está conectado no entra
  const ids = e.orden.filter((id) => e.jugadores[id].pj);
  if (ids.length < 1) return err('Nadie ha elegido personaje.');
  if (ids.length > 8) return err('Máximo 8 jugadores.');
  if (ids.some((id) => !e.jugadores[id].listo)) return err('Faltan jugadores por marcar «listo».');
  const conB = ids.some((id) => e.jugadores[id].pj === 'B');
  if (ids.length >= 4 && !conB) return err('Con 4 o más jugadores alguien debe jugar con Yafar el Bermekí (R 4.3).');
  for (const id of Object.keys(e.jugadores)) if (!e.jugadores[id].pj) e.jugadores[id].eliminado = true;
  prepararMazos(data, e);
  let orden = barajar(e, ids.slice());
  const pos = (pj) => orden.findIndex((i) => e.jugadores[i].pj === pj);
  if (pos('7') >= 0) { const [a] = orden.splice(pos('7'), 1); orden.push(a); }                       // R 4.4: Adí siempre último (solo Yafar va después)
  if (orden.length > 1 && e.jugadores[orden[orden.length - 1]].pj === '5') {                           // Ruyán nunca el último
    const n = orden.length; [orden[n - 1], orden[n - 2]] = [orden[n - 2], orden[n - 1]];
  }
  const sinNPC = orden.slice();
  const conNPC = !conB && !(e.opciones.sinYafar && ids.length < 4);
  if (conNPC) {                                                                                      // Yafar NPC (R 20.4, 21)
    const id = 'npc'; e.jugadores[id] = { ...nuevoJugador(e, id, 'Yafar el Bermekí (NPC)', null), pj: 'B', listo: true, npc: true };
    orden.push(id);
  }
  orden = yafarAlFinal(e, orden);
  e.solitario = ids.length === 1 && conNPC;
  e.participantes = ids.length + (conNPC ? 1 : 0);
  e.burros = BURROS.Basra; e.burrosNorte = null;   // Jorge (19 de noviembre)
  e.firmanes = firmanesEnVenta(ids.length);                                                  // regla de la casa: 1 Firmán a la venta por cada 3 jugadores (el de Yafar aparte)          // regla de la casa: N − 1 burros (Yafar no cuenta)
  // Regla de la casa: cada carrera de «dos noches» sale una sola vez, en una ronda al azar entre la 3 y la 12 (sin coincidir).
  const rondas = barajar(e, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  e.traicionRonda = TRAICION.desde + Math.floor(rnd(e) * (TRAICION.hasta - TRAICION.desde + 1));             // carta S4, una vez por partida
  e.carreras = Object.fromEntries(data.eventos.eventos.filter((x) => x.carrera).map((x, k) => [x.id, rondas[k]])); e.carrerasActivas = [];                                                     // para la regla del último en pie
  e.orden = orden.concat(Object.keys(e.jugadores).filter((i) => !orden.includes(i)));
  for (const id of orden) {
    const j = e.jugadores[id], p = pjDe(data, j.pj);
    j.dinares = p.inicio.dinares; j.noches = p.inicio.noches || 0; j.ciudad = 'Bagdad'; j.visitadas = ['Bagdad']; j.ciudadPrevia = null; j.destreza = !!p.destreza; if (p.entrenado?.length) j.extra.entrenado = Object.fromEntries(p.entrenado.map((x) => [x, true]));   // Nureddín: cimitarra entrenada de inicio
    if (e.solitario && !j.npc && e.opciones.dificultad === 'facil') j.dinares = 30;                                   // R 21.5
    if (j.npc) NPC.destrezaInicial(e, j);   // Jorge (22 de noviembre): según la dificultad (fácil, sin destreza; normal, en la jambiya; difícil, en todas y el arco)
    for (const arma of p.arma || []) { j.mano.push({ uid: uid(e), tipo: 'item', ref: arma, pub: true }); }
    for (const ref of p.cartasInicio || []) j.mano.push({ uid: uid(e), tipo: 'item', ref, pub: true });
    inicioExtra(e, j, p);
  }
  e.caravanas = ['Bagdad>Damasco', 'Damasco>Bagdad', 'Bagdad>Samarcanda'];
  e.fase = 'juego'; e.ronda = 0;
  log(e, e.solitario ? 'Empieza el modo solitario contra Yafar NPC.' : !conB && !conNPC ? 'Empieza la partida sin Yafar NPC.' : 'Empieza la partida.');
  return empezarRonda(data, e);
}

// Regla de la casa: Yafar (jugador o NPC) siempre juega el último de cada ronda; Adí, justo antes que él.
function yafarAlFinal(e, orden) {
  const esB = (i) => e.jugadores[i]?.pj === 'B';
  return orden.filter((i) => !esB(i)).concat(orden.filter(esB));
}

// Carta especial S4 «Traición en Jerusalén» (Jorge, 7 de noviembre): sale una sola vez por partida, al empezar una ronda al azar entre la 4
// y la 12 (se sortea al iniciar). El texto de la carta está en src/data/objetos.json (especiales, id «S4»). Todos los jugadores pierden
// 1 dinar y 1 noche (Yafar jugador también); Yafar NPC pierde 10 dinares y 10 noches. Es un pago obligatorio: los dinares pueden quedar
// en negativo (deuda); las noches no bajan de 0.
export const TRAICION = { desde: 4, hasta: 12, jugador: { dinares: 1, noches: 1 }, npc: { dinares: 10, noches: 10 } };
function traicionJerusalen(data, e) {
  const s = data.objetos.especiales.find((x) => x.id === 'S4'); if (!s) return;
  e.traicion = { ronda: e.ronda };
  publicarCarta(e, { id: 'S4', deck: 'especial', titulo: s.nombre, sub: 'Carta especial', texto: s.texto + ' ' + s.efecto, arte: s.arte, ref: s.refReglamento }, null);
  for (const id of enPartida(e)) {
    const j = e.jugadores[id], q = j.npc ? TRAICION.npc : TRAICION.jugador;
    j.dinares -= q.dinares; j.noches -= q.noches;   // las noches pueden quedar en negativo (Jorge, 19 de noviembre)
  }
  log(e, `Traición en Jerusalén: ${s.texto} Todos los jugadores pierden ${TRAICION.jugador.dinares} dinar y ${TRAICION.jugador.noches} noche${e.jugadores.npc ? `; Yafar NPC pierde ${TRAICION.npc.dinares} dinares y ${TRAICION.npc.noches} noches` : ''}.`, { aviso: true });
}
export function empezarRonda(data, e) {   // exportada para las pruebas
  e.orden = yafarAlFinal(e, e.orden);                                                             // también en partidas guardadas con el orden viejo
  e.ronda++;
  if (e.ronda === e.traicionRonda && !e.traicion) traicionJerusalen(data, e);
  OBJ.reponerMapasJorasan(e);   // Jorge (12 de noviembre): los escribas de Bagdad terminan un mapa del Jorasán
  for (const id of enPartida(e)) RET.recibirDestreza(data, e, id);   // entrenamientos de jambiya, cimitarra y alfanje: al iniciar la ronda siguiente (Jorge, 27 de noviembre)
  reponerMercado(data, e);
  e.mods = {}; e.sinCaravanasBagdad = false;
  e.evento = { actual: null, historico: null, buscadoE7: e.evento?.buscadoE7 && e.evento.rondaE7 === e.ronda - 1 ? null : null };
  const act = enPartida(e);
  // Jorge (27 de noviembre): sale un solo evento por ronda. Si a esta ronda le toca su carrera de «Dos noches», esa es el evento de la ronda
  // y no se roba otro del mazo.
  const hayCarrera = Object.values(e.carreras || {}).includes(e.ronda);
  let evId = hayCarrera ? null : robar(e, 'eventos');
  // R 13.4: E1 no sale antes de la ronda 3. Regla de la casa: tampoco antes de que algún jugador (que no sea Yafar) haya ido a Samarcanda.
  const conocen = (x) => Object.values(e.jugadores).some((j) => j.pj && j.pj !== 'B' && !j.npc && (j.visitadas || []).includes('Samarcanda'));
  if (evId === 'E1' && e.ronda >= 3 && !e.asesinos.actuaron && !conocen()) log(e, 'Los Asesinos aún no conocen a nadie: hasta que un jugador vaya a Samarcanda no ofrecerán sus servicios. La carta vuelve al mazo.', { aviso: true });
  if (evId === 'E1' && (e.ronda < 3 || e.asesinos.actuaron || !conocen())) {
    e.mazos.eventos.push(evId); barajar(e, e.mazos.eventos); evId = robar(e, 'eventos'); if (evId === 'E1') { e.mazos.eventos.push(evId); evId = robar(e, 'eventos'); if (evId === 'E1') evId = null; }
  }
  e.paso = 'eventos';
  for (const [id, r] of Object.entries(e.carreras || {})) if (r === e.ronda) {                           // carrera de «dos noches» de esta ronda
    const def = data.eventos.eventos.find((x) => x.id === id);
    (e.carrerasActivas ||= []).push({ id, ciudad: def.carrera, prog: {} });
    publicarCarta(e, cartaDatos(data, 'evento', id), null);
    log(e, `Carrera en la mesa: el primero que pase dos noches seguidas en ${def.carrera} gana ${premioCarrera(def.carrera).dinares} dinares y ${premioCarrera(def.carrera).noches} noches.`, { aviso: true });
  }
  if (evId) {
    if (evId !== 'E1') e.mazos.descarte.eventos.push(evId);
    e.evento.actual = evId;
    publicarCarta(e, cartaDatos(data, 'evento', evId), null);
    log(e, `Ronda ${e.ronda}: evento «${cartaDatos(data, 'evento', evId).titulo}».`);
  }
  const conHist = act.length <= 3 || e.ronda % 2 === 0;                                                   // R 6.1 (los NPC cuentan como jugadores)
  let hId = null;
  // Jorge (27 de noviembre): sale una sola carta histórica por ronda. Las obligadas van primero (fin de la Cruzada, Yusuf tras Toledo,
  // Reconquista), luego «Te presentan ante Saladino» (S1, ya es carta histórica) y, si no salió ninguna, la del mazo. La que no cabe
  // espera a la ronda siguiente: sus condiciones siguen cumplidas.
  let hayHist = false;
  // La Casa de la Sabiduría (H8, Jorge, 19 de noviembre): dura 3 rondas (la de su aparición y las dos siguientes), aunque salgan otros eventos.
  if (e.cruzada && !e.cruzada.fin && e.ronda >= e.cruzada.ronda + EVE.CRUZADA_MAX) {   // «La reconquista de Saladino» sale a fuerzas (Jorge, 19 de noviembre)
    publicarCarta(e, cartaDatos(data, 'historico', 'H22'), null); e.mazos.descarte.historicos.push('H22');
    EVE.saladinoLevante(data, e); hayHist = true;
  }
  if (!hayHist && e.toledo && !e.toledo.fin && e.ronda > e.toledo.ronda) {   // «Yusuf ibn Tashfín derrota a los infieles» sale al inicio de la ronda siguiente a Toledo (Jorge, 19 de noviembre)
    publicarCarta(e, cartaDatos(data, 'historico', 'H23'), null); EVE.yusufAndalucia(data, e); hayHist = true;
  }
  if (!hayHist && e.ronda >= RECONQUISTA.ronda && !e.reconquista && !(e.ganadores || []).length) { reconquista(data, e); hayHist = true; }
  if (!hayHist && e.saladinoListo && !e.saladino) hayHist = saladino(data, e);
  if (e.sabiduria) {
    if (e.ronda <= e.sabiduria.hasta) { e.mods.sabiduria = true; const q = e.sabiduria.hasta - e.ronda + 1; log(e, `La Casa de la Sabiduría sigue abierta: la biblioteca de Bagdad paga los libros a su valor completo (${q === 1 ? 'última ronda' : `quedan ${q} rondas`}).`, { aviso: true }); }
    else { log(e, 'La Casa de la Sabiduría cierra: la biblioteca de Bagdad vuelve a pagar los libros a la mitad.', { aviso: true }); e.sabiduria = null; }
  }
  if (conHist && !hayHist) {
    hId = robar(e, 'historicos');
    // y no puede salir antes de la ronda 3: como E1, vuelve al mazo barajada y sale otra en su lugar
    if (hId === 'H21' && e.cruzada) { e.mazos.descarte.historicos.push(hId); hId = robar(e, 'historicos'); }   // la Cruzada, una sola vez por partida
    if (hId === 'H8' && e.ronda < SABIDURIA.desdeRonda) { e.mazos.historicos.push(hId); barajar(e, e.mazos.historicos); hId = robar(e, 'historicos'); if (hId === 'H8') { e.mazos.historicos.push(hId); hId = robar(e, 'historicos'); if (hId === 'H8') { e.mazos.historicos.push(hId); hId = null; } } }
    if (hId) { e.mazos.descarte.historicos.push(hId); e.evento.historico = hId; publicarCarta(e, cartaDatos(data, 'historico', hId), null); }
  }
  e.turno = null;
  if (evId) EVE.aplicarEvento(data, e, evId);
  if (hId) EVE.aplicarHistorico(data, e, hId);
  return ok();
}

// Regla de la casa: si un jugador no tira su dado en 60 segundos, el banco decide sacarlo o esperarlo; nunca se tira por él.
// Jorge (28 de noviembre): «al sacar a un jugador que tardó mucho, la decisión es final e irrevocable». El sacado queda fuera de la
// partida para siempre: no vuelve (ni al reconectarse), nadie lo ataca, no se le espera en dados ni decisiones, y la pelea que
// tenía a medias contra él se anula (nadie gana ni pierde nada en ella). Antes volvía al final del orden al reconectarse.
const ESPERA_SACAR_MS = 60000;
export function esperaDado(e) {
  if (e.fase !== 'juego' || e.pend) return null;
  const d = e.dados, t = e.turno;
  const fuera = (id) => !e.jugadores[id] || e.jugadores[id].npc || e.jugadores[id].sacado;   // a quien ya sacaron no se le vuelve a ofrecer sacarlo (bug del 23 de noviembre)
  if (d) return !d.lanzado && !d.npc && !fuera(d.por) ? { pid: d.por, desde: d.t0 } : null;
  return t && t.fase === 'ingreso' && !fuera(t.pid) ? { pid: t.pid, desde: t.t0 ?? e.ahora } : null;
}
const sacable = (e, x = esperaDado(e)) => !!x && (e.jugadores[x.pid]?.conectado === false || e.ahora - x.desde >= ESPERA_SACAR_MS);   // desconectado: de inmediato
const pierdeSuTurno = (e, id) => {
  const j = e.jugadores[id];
  if (j.sacado) return true;                                                     // sacado: fuera para siempre
  if (j.npc || j.extra.turnoPerdido !== e.ronda) return false;
  return humanosVivos(e).some((x) => !e.jugadores[x].sacado);                    // si no queda nadie más, la partida no da vueltas sola
};
// Humanos vivos que siguen en la partida (sin los sacados).
const enJuegoHumanos = (e) => humanosVivos(e).filter((x) => !e.jugadores[x].sacado);
function alFinalDelOrden(e, pid) {
  const t = e.turno, i = e.orden.indexOf(pid);
  e.orden = yafarAlFinal(e, [...e.orden.filter((x) => x !== pid), pid]);
  if (t) t.idx = t.pid === pid ? i - 1 : e.orden.indexOf(t.pid);                 // quien sigue es quien venía después de él
}
function sacarDelTurno(data, e, pid, motivo = 'por no tirar su dado') {
  const j = e.jugadores[pid], t = e.turno;
  j.sacado = true; j.extra.turnoPerdido = e.ronda;
  log(e, `El banco saca a ${j.nombre} ${motivo}: queda fuera de la partida para siempre (la decisión es definitiva).`, { pid, aviso: true });
  if (t?.pid === pid) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null; t.fin = true; }
  else anularPeleasDe(data, e, pid);
  alFinalDelOrden(e, pid);
  return ok();
}
// La pelea que el sacado tenía a medias (Jorge, 28 de noviembre: «yafar cobró como si hubiese peleado»): si aún no se resolvía, se
// cancela; si ya se resolvió y faltaban sus dados, se deshace lo que la pelea cambió (dinares, noches, heridas, Buscado, cartas) y
// esos dados ya no salen. Los demás dados suyos que ya estaban decididos se destapan solos y nadie lo espera para cerrarlos.
function anularPeleasDe(data, e, pid) {
  const suyos = [e.dados, ...(e.colaDados || [])].filter((d) => d && d.por === pid && !d.lanzado);
  const anuladas = new Set();
  const P = e.pelea;
  if (P && [P.atk, P.def, P.ayudante].includes(pid)) { anuladas.add(P.id); anularPelea(data, e, `${e.jugadores[pid].nombre} salió de la partida`); }
  for (const d of suyos) if (d.pelea && !anuladas.has(d.pelea) && deshacerPelea(e, d.pelea)) {
    anuladas.add(d.pelea);
    log(e, `Se anula la pelea en la que faltaban los dados de ${e.jugadores[pid].nombre}: salió de la partida, así que nadie gana ni pierde nada en ella.`, { aviso: true });
  }
  if (anuladas.size) {
    const cur = e.dados;
    e.colaDados = (e.colaDados || []).filter((d) => !anuladas.has(d.pelea));
    if (cur && anuladas.has(cur.pelea)) siguienteDados(e);
  }
  for (const d of [e.dados, ...(e.colaDados || [])]) if (d?.por === pid && !d.lanzado) { d.lanzado = true; d.t0 = e.ahora; }   // estos dados ya estaban decididos: solo se destapan
}

// Evento de jugador al TERMINAR tu turno (Jorge, 28 de noviembre: «haz que la carta evento de jugador salga al finalizar el turno del
// jugador, no al inicio»; del 27 al 28 salía al iniciarlo). Sale en cada turno, termine como termine (con su botón, por un viaje o
// un entrenamiento que lo cierra), si esa noche duermes en una ciudad: no si estás en camino. Las del Jorasán, si empezaste el turno
// perdido y lo terminas perdido. Como máximo una por turno (la de R37 cuenta como la de ese turno). Sus consecuencias, al cerrar la carta.
function ejFinTurno(data, e) {
  const t = e.turno, j = t && e.jugadores[t.pid];
  if (!j || t.ejSacada || j.eliminado || j.npc || e.fase !== 'juego') return;
  if (!j.perdido && !j.transito) { if (EJ.alDormir(data, e, t.pid, { aloj: t.alojPagado || 0 })) t.ejSacada = true; }
  else if (j.perdido && t.perdidoInicio) { if (EJ.alSeguirPerdido(data, e, t.pid)) t.ejSacada = true; }
}
function siguienteTurno(data, e, desde) {
  ejFinTurno(data, e);
  { const jt = e.turno && e.jugadores[e.turno.pid]; if (jt) jt.extra.enCero = jt.dinares <= 0 ? (jt.extra.enCero || 0) + 1 : 0; }   // turnos seguidos que terminas sin dinares (servicio del Emir)
  if (e.turno) { NPC.revisarEncargo(data, e, e.turno.pid); carreraFinTurno(data, e); OBJ.animalesFinTurno(data, e, e.turno.pid); OBJ.caducarKanmakan(data, e, e.turno.pid); OBJ.caducarDados(data, e, e.turno.pid); OBJ.caducarAlforjas(data, e, e.turno.pid); OBJ.caducarSillas(data, e, e.turno.pid); RET.recibirDestreza(data, e, e.turno.pid); RET.finEstudio(data, e, e.turno.pid); RET.finForja(data, e, e.turno.pid); OBJ.anotarDuenos(e); hazanasFinTurno(data, e); }
  { const jt = e.turno && e.jugadores[e.turno.pid]; if (jt && e.turno.malHeridoAhora && jt.malHerido) jt.malHerido = false; }   // pasó su turno mal herido: el siguiente, solo herido
  if (e.turno && e.rayhan?.por === e.turno.pid) { RET.rayhanFinTurno(data, e, e.turno.pid); if (e.fase !== 'juego') return ok(); }   // R68: se cobra la deuda con Rayhán
  if (e.turno && e.asesinos?.pendiente?.victima === e.turno.pid) { NPC.actuanAsesinos(data, e); if (e.fase !== 'juego') return ok(); }   // los Asesinos actúan al cerrar el turno de su víctima
  let idx = desde;
  for (;;) {
    idx++;
    if (idx >= e.orden.length) { e.turnoPrevio = e.turno?.pid ?? null; e.turno = null; return cierreRonda(data, e); }   // turnoPrevio: la mesa sigue siendo suya mientras se ve lo último que hizo
    const id = e.orden[idx];
    if (!e.jugadores[id].eliminado && !pierdeSuTurno(e, id)) { iniciarTurno(data, e, id, idx); return ok(); }
  }
}

function cierreRonda(data, e) {
  for (const id of activos(e)) NPC.revisarEncargo(data, e, id);
  EVE.finRonda(data, e);
  NPC.finRonda(data, e);
  for (const id of activos(e)) { const j = e.jugadores[id]; if (j.buscado > 0) j.buscado--; if (j.extra.bajoTecho && j.extra.techoRonda !== e.ronda) j.extra.bajoTecho = false; }
  topeNoches(e, data.config.meta);
  // Jorge (19 de noviembre): tras «Volver a la partida» (e.trasFin) ya hay ganador: nadie más gana ni pierde por las 1,001 noches.
  // Jorge (30 nov): con varios jugadores, quien elige «Ganar ya» gana al cerrar la ronda, junto con los que lleguen a las 1,001 en ella.
  const ya = e.trasFin ? [] : activos(e).filter((id) => e.ganaYa?.[id]);
  const ganan = e.trasFin ? [] : [...new Set([...activos(e).filter((id) => e.jugadores[id].noches >= data.config.meta), ...ya])];         // R 2.3, 2.4, 20.6 (regla de la casa: solo cuentan las noches)
  // Jorge (19 de noviembre): quien eligió «Seguir jugando» no gana solo al cerrar la ronda (gana con su botón «Ganar ya»); pero si
  // Yafar NPC llega a las 1,001 y ese jugador las tiene, empate a favor de los jugadores (R 2.4): gana él.
  const sigue = (id) => !!e.sigueMil?.[id];
  if (ganan.length && (ganan.some((id) => e.jugadores[id].npc) || ganan.some((id) => !e.jugadores[id].npc && !sigue(id)))) {
    const npcId = ganan.find((id) => e.jugadores[id].npc);
    const hum = ganan.filter((id) => !e.jugadores[id].npc && (npcId || !sigue(id)));
    if (npcId && !hum.length) { e.fase = 'fin'; e.ganadores = []; e.derrota = 'npc'; e.turno = null; log(e, 'Yafar NPC llega primero a las 1,001 noches: los jugadores pierden.'); return ok(); }
    if (npcId && Math.max(...hum.map((id) => e.jugadores[id].noches)) < e.jugadores[npcId].noches) {                  // R 2.4: si ambos llegan, gana quien tenga más noches; empate: ganan los jugadores
      e.fase = 'fin'; e.ganadores = []; e.derrota = 'npc'; e.turno = null; log(e, 'Yafar NPC llega a las 1,001 noches con más noches que los jugadores: los jugadores pierden.'); return ok();
    }
    // Jorge (27 de noviembre, decisión D14; antes, punto 15 del 19 de noviembre: solo el primero): R 2.3 y 2.4, ganan juntos todos los que
    // llegan a las 1,001 noches en la misma ronda (en el orden en que llegaron).
    const g = hum.slice().sort((x, y) => (e.llegoMil?.[x] ?? Infinity) - (e.llegoMil?.[y] ?? Infinity));
    e.fase = 'fin'; e.ganadores = g; e.turno = null; e.finTurno = null;   // si puede volver a la partida, empieza una ronda nueva
    log(e, 'Fin de la partida: ' + g.map((i) => e.jugadores[i].nombre).join(', ') + (g.length > 1 ? ' alcanzan' : ' alcanza') + ' las 1,001 noches.');
    return ok();
  }
  const hv = humanosVivos(e);                                                                                // R 22.4: último jugador en pie
  if (!hv.length) { e.fase = 'fin'; if (!e.trasFin) { e.ganadores = []; e.derrota = 'muerte'; } log(e, 'No queda ningún jugador con vida.'); return ok(); }
  if (hv.length === 1 && e.jugadores.npc && !e.solitario && activos(e).length === 2) e.solitario = true;
  return empezarRonda(data, e);
}

function iniciarTurno(data, e, id, idx) {
  e.turnoPrevio = null;
  const j = e.jugadores[id], p = pjDe(data, j.pj);
  j.extra.descuentos = null;                                                // los descuentos de entrenar duran hasta tu siguiente turno
  PJ.asegurarLaud(e);                                                       // el laúd de Jamil, en partidas empezadas antes de que fuera una carta
  const t = e.turno = { pid: id, idx, t0: e.ahora, fase: 'ingreso', tramos: 0, ciudadInicio: j.ciudad, movio: false, llegadas: [], cc: 0, ccBien: 0, ccActual: null, principal: false, primerTurnoBagdad: !j.extra.jugoTurno, npc: !!j.npc, gastos: {} };
  const primerTurno = !j.extra.jugoTurno;
  j.extra.jugoTurno = true; j.turnos++;
  EJ.alIniciarTurno(data, e, id, t);                                        // eventos de jugador: la viuda de EJ26 y las salidas del Jorasán de EJ39 y EJ44
  t.perdidoInicio = !!j.perdido;
  if (j.extra.huidasPend) { t.huidas = j.extra.huidasPend; j.extra.huidasPend = 0; }   // huida obligada fuera de su turno: un viaje menos (Jorge, 21 de noviembre)
  if (j.extra.viajePalacio && j.turnos > PJ.PALACIOS.turnos) { j.extra.viajePalacio = false; log(e, `${j.nombre} ya no usó su viaje gratis a los palacios del Califa: se pierde.`, { pid: id }); }
  if (j.ciudad === 'Isfahán') j.extra.isfahanTurno = j.turnos;                 // para el Ejército de Kanmakán (punto 7)
  // Regla de Jorge (punto 1, solo Yafar NPC): llega ebrio a su primer turno y lo termina sin hacer nada.
  if (j.pj === 'B' && j.npc && primerTurno) { t.fase = 'mov'; t.principal = true; t.fin = true; t.ebrio = true; log(e, `${j.nombre} llega ebrio de la fiesta del palacio: pierde su primer turno sin hacer nada.`, { pid: id, aviso: true }); return; }
  if (j.extra.bajoTecho) j.extra.bajoTecho = false;
  // Mal herido (Jorge, 28 de noviembre: golpe de gracia fallido): un turno mal herido y el siguiente herido; los dos sin acción principal.
  if (j.herido && j.malHerido) { t.heridoAhora = true; t.principal = true; t.malHeridoAhora = true; log(e, `${j.nombre} está MAL HERIDO: este turno no tiene acción principal, y el siguiente seguirá herido.`, { pid: id }); }
  else if (j.herido) { t.heridoAhora = true; t.principal = true; j.herido = false; log(e, `${j.nombre} se recupera de su herida: este turno no tiene acción principal (no puede iniciar retos, robar, desafiar ni buscar tesoros).`, { pid: id }); }
  if (j.extra.sinPrincipal) { t.principal = true; j.extra.sinPrincipal = false; t.sinPrincipalMotivo = true; }
  RET.recibirDestreza(data, e, id, { inicio: true });   // por si quedó alguna pendiente de fuera de su turno (normalmente llega al terminar el turno: Jorge, 21 de noviembre)
  RET.turnoEstudio(data, e, id);   // Jorge (10 de noviembre): estudiando persa o árabe, la acción principal se va en las clases
  RET.turnoForja(data, e, id);     // R52: forjando acero de Damasco (Jorge, 17 de noviembre)
  turnoEmir(data, e, id);          // servicio del Emir: llega la Dádiva (Jorge, 18 de noviembre)
  if (j.pierdeTurno > 0) {
    j.pierdeTurno--; t.fase = 'mov'; t.principal = true; t.omitido = true;
    if (j.extra.nizam) { j.extra.nizam = false; j.herido = true; log(e, `${j.nombre} trabaja para el Nizam y pierde este turno; en el siguiente, rendido, no tendrá acción principal.`, { pid: id }); }   // R45
  }
  let ing = p.inicio.ingreso + (data.config.equilibrio?.ingresoExtra?.[j.pj] || 0);   // equilibrio: config.json
  if (e.mods.sinIngreso?.[id]) ing = 0;
  j.dinares += ing;
  RET.ingresoPolimata(e, id);   // R55 (Jorge, 19 de noviembre): +12 dinares en Bagdad, Estambul, El Cairo o Andalucía
  if (j.pj === '4') j.noches += 5;                                                                       // Jamil: +5 noches por turno (R 10.6)
  ESC.esclavasInicioTurno(data, e, id);      // esclavas abisinias (Jorge, 28 nov): 2 dinares y una «noche de placer» cada una; sin dinero, huyen
  OBJ.animalesInicioTurno(data, e, id);                                                                   // albéitar y comida de los animales
  ESC.inicioTurno(data, e, id);                                                                           // la paga de los esclavos y su amarre (Jorge, 27 de noviembre)
  TES.llegaMapaJorasan(data, e, id);                                                                      // mapa del Jorasán que le mandaron con los piratas
  firmanYafarTurno(data, e, j);
  log(e, `Turno de ${j.nombre}: cobra ${ing} dinares.`, { pid: id });
  PJ.inicioTurno(data, e, id);
  if (j.eliminado) return;
  RET.inicioTurno(data, e, id);
  if (j.eliminado) return;
  if (j.transito) {                                                                                       // viaje con transporte propio (R 7.1)
    j.transito.faltan--;
    if (j.transito.faltan > 0) { t.fase = 'mov'; t.principal = true; t.enTransito = true; t.fin = true; log(e, `${j.nombre} sigue de camino hacia ${j.transito.destino}.`, { pid: id }); return; }
    const tr = j.transito; j.transito = null; j.ciudad = tr.destino; t.movio = true;
    log(e, `${j.nombre} llega a ${tr.destino}.`, { pid: id });
    if (tr.jorasan) { j.perdido = true; j.ciudad = 'Jorasán'; OBJ.burroFueraDeZona(data, e, id); j.noches += NOCHES_JORASAN; log(e, `${j.nombre} llega al Jorasán (+${NOCHES_JORASAN} noches) y está perdido.`, { pid: id }); }
    else llegada(data, e, id, tr.desde);
  }
  if (j.npc) {
    t.fase = 'mov';
    if (j.pj === 'B') {                                                                                 // Yafar NPC también tira su dado de ingreso (punto 6)
      const v = dado(e);
      mostrarDados(e, { por: id, npc: true, motivo: 'npc:Yafar', grupos: [{ etq: 'Yafar NPC: dado de ingreso (con 1 soborna a sus primos)', valores: [v] }], resumen: [v === 1 ? 'Un 1: tiene que sobornar a sus primos.' : 'Sin sobornos esta vez.'] });
      if (v === 1) sobornoPrimos(e, j);
      esconderYafarNPC(e, j);
    }
  }
}

// Carreras de «dos noches»: cuenta los turnos seguidos que cada jugador cierra hospedado (sin moverse) en la ciudad de la carrera.
// Noches extra (regla de la casa, no se multiplican por ronda). Las hazañas valen hasta 2 veces en cada turno del jugador
// (config.equilibrio.hazanas) y, con el freno, tras cobrar una no vuelve a valer hasta que termine un turno fuera de su par de ciudades.
const NOCHES_JORASAN = 50;
// Visitar al-Quds: una sola vez por jugador en toda la partida (Jorge, 27 de noviembre, C02). Tariq sigue con el tope de config.hazanas.
export const HAZANAS = { quds: { nombre: 'Visitar al-Quds', noches: 40, par: ['El Cairo', 'Damasco'], unaVez: true }, tariq: { nombre: 'Hazaña de Tariq ibn Ziyad', noches: 60, par: ['Magreb', 'Andalucía'] } };
const confHazanas = (data) => ({ max: 2, por: 'turno', freno: true, ...(data.config.equilibrio?.hazanas || {}) });
const cuentaHazanas = (data, e, j) => (confHazanas(data).por === 'turno' ? (e.turno?.pid === j.id ? e.turno.hazanas || {} : {}) : j.extra.hazanas || {});
// Para la vista: cuántas le quedan este turno y si está bloqueada por el freno.
export function hazanasEstado(data, e, j) {
  const c = confHazanas(data), cuenta = cuentaHazanas(data, e, j);
  return Object.fromEntries(Object.entries(HAZANAS).map(([k, h]) => [k, { nombre: h.nombre, noches: h.noches, par: h.par, unaVez: !!h.unaVez, quedan: h.unaVez ? (j.extra.hazanaHecha?.[k] ? 0 : 1) : Math.max(0, c.max - (cuenta[k] || 0)), bloqueada: !h.unaVez && !!(c.freno && j.extra.hazanaBloq?.[k]), carta: cartaHazana(k, c) }]));
}
function hazana(data, e, pid, k) {
  const j = e.jugadores[pid], h = HAZANAS[k], c = confHazanas(data), st = hazanasEstado(data, e, j)[k];
  if (st.bloqueada) { log(e, `«${h.nombre}» no vale todavía para ${j.nombre}. Para volver a ganar estas noches, muévete a otra ciudad (fuera de ${h.par.join(' y ')}).`, { pid }); return; }
  if (st.quedan <= 0) { log(e, h.unaVez ? `${j.nombre} ya cobró «${h.nombre}» en esta partida: solo vale una vez.` : `${j.nombre} ya cobró ${c.max} veces «${h.nombre}»${c.por === 'turno' ? ' este turno' : ''}: no recibe más noches.`, { pid }); return; }
  if (h.unaVez) (j.extra.hazanaHecha ||= {})[k] = true;
  const cuenta = c.por === 'turno' ? (e.turno.hazanas ||= {}) : (j.extra.hazanas ||= {});
  cuenta[k] = (cuenta[k] || 0) + 1; j.noches += h.noches;
  log(e, `${j.nombre}: «${h.nombre}», +${h.noches} noches.`, { pid });
  if (k === 'quds') publicarCarta(e, { ...cartaHazana('quds'), texto: `${j.nombre} llega en burro a al-Quds, entre El Cairo y Damasco: +${h.noches} noches. Esta hazaña solo vale una vez por partida.` }, pid);
}
// Carta HZ1 «Visitar al-Quds» (pintura de Jorge, 27 de noviembre): sale para toda la mesa al cobrar la hazaña del burro, como sale un reto.
export function cartaHazana(k, c = { max: 2, freno: true }) {
  const h = HAZANAS[k];
  if (k === 'tariq') return { id: 'HZ2', deck: 'especial', titulo: h.nombre, sub: 'Hazaña', texto: `Cruzar entre ${h.par.join(' y ')}, en cualquier sentido, da +${h.noches} noches, hasta ${c.max} veces por turno.${c.freno ? ` Cuando la cobras queda bloqueada: para volver a ganar estas noches, termina un turno fuera de ${h.par.join(' y ')}.` : ''}`, arte: 'es' };   // la ficha «Tariq: bloqueada» (Jorge, 28 de noviembre)
  return { id: 'HZ1', deck: 'especial', titulo: h.nombre, sub: 'Hazaña', texto: `Viajar en burro entre ${h.par.join(' y ')}, en cualquier sentido, da +${h.noches} noches. Solo vale una vez por partida.`, arte: 'es' };
}
// Al cerrar el turno: la hazaña cobrada queda bloqueada; un turno posterior que termine fuera del par la libera.
export function hazanasFinTurno(data, e) {
  const t = e.turno, j = e.jugadores[t.pid];
  if (!j || !confHazanas(data).freno) return;
  for (const [k, h] of Object.entries(HAZANAS)) {
    if (t.hazanas?.[k]) (j.extra.hazanaBloq ||= {})[k] = true;                                            // cobrada: en tu siguiente turno ya no vale
    else if (j.extra.hazanaBloq?.[k] && !h.par.includes(j.ciudad) && !j.transito) delete j.extra.hazanaBloq[k];   // un turno entero terminado fuera del par la libera
  }
}
// Carta S1, «Te presentan ante Saladino» (regla de la casa): una vez por partida, en cuanto Aleppo y Damasco ya fueron
// visitadas por jugadores humanos (las visitas de Yafar NPC no cuentan; las de Yafar jugador, sí). Se muestra a toda la mesa y cada jugador vivo recibe 10 dinares y 50 noches; Yafar NPC no.
// Jorge (27 de noviembre): es una carta histórica; al cumplirse la condición queda lista y sale al inicio de la ronda siguiente, como la
// histórica de esa ronda (empezarRonda), porque solo sale una histórica por ronda.
function saladinoListo(e) {
  if (e.saladino || e.saladinoListo) return;
  if (['Aleppo', 'Damasco'].every((c) => Object.values(e.jugadores).some((x) => !x.npc && x.visitadas.includes(c)))) e.saladinoListo = { ronda: e.ronda };
}
function saladino(data, e) {
  if (e.saladino) return false;
  const s = data.objetos.especiales.find((x) => x.id === 'S1');
  if (!s) return false;
  e.saladino = { ronda: e.ronda };
  publicarCarta(e, { id: 'S1', deck: 'historico', titulo: s.nombre, sub: 'Evento histórico', texto: s.texto + ' ' + s.efecto, arte: s.arte, ref: s.refReglamento }, null);
  const quienes = enPartida(e).filter((id) => !e.jugadores[id].npc);   // Jorge (punto 3): Saladino no beneficia a Yafar NPC
  for (const id of quienes) { e.jugadores[id].dinares += 10; e.jugadores[id].noches += 50; }
  log(e, `Te presentan ante Saladino: ${quienes.map((id) => e.jugadores[id].nombre).join(', ')} ${quienes.length === 1 ? 'recibe' : 'reciben'} 10 dinares y 50 noches.`, { aviso: true });
  return true;
}
// Cartas especiales S2 y S3 (Jorge, 7 de noviembre), una vez por partida cada una:
// S2 «Mansa Musa despertó generoso»: con dos jugadores distintos que ya visitaron el Magreb (Yafar NPC no cuenta). Dura el resto de la ronda
//   y las 2 siguientes (cada jugador tiene al menos 2 turnos): quien haga R44 «Visitar Timbuktú» tira un dado de premio extra.
// S3 «Mansa Musa odia el nepotismo»: cuando todos los jugadores visitaron el Magreb (Yafar NPC no cuenta; Yafar jugador, sí), Yafar, sea NPC o
//   jugador, le pasa 1 noche a cada jugador activo (Jorge, 1 de diciembre; antes perdía 50). Si Yafar no está en la partida, no sale.
export const MANSA_RONDAS = 2;
export const MANSA_NEPOTISMO = 1;   // noches que Yafar le pasa a cada jugador activo con S3 (Jorge, 1 de diciembre; antes perdía 50)
export const SABIDURIA = { desdeRonda: 3, rondas: 3 };
// Reconquista (Jorge, 19 de noviembre): sale sola en la ronda 18 si nadie ha ganado. Andalucía queda cerrada para siempre; quienes estén
// ahí pagan su viaje al Magreb o a El Cairo (eligen; deuda si no les alcanza) y reciben 60 noches. Yafar se queda: es un traidor.
export const RECONQUISTA = { ronda: 18, noches: 60, destinos: ['Magreb', 'El Cairo'] };
function reconquista(data, e) {
  e.reconquista = { ronda: e.ronda }; (e.cerradas ||= {})['Andalucía'] = 'siempre';
  publicarCarta(e, { id: 'reconquista', deck: 'historico', titulo: 'Reconquista', sub: 'Evento histórico · Andalucía', texto: `Los reinos cristianos toman al-Ándalus: desde ahora nadie puede ir a Andalucía. Quienes estén ahí pagan su viaje al Magreb o a El Cairo y reciben ${RECONQUISTA.noches} noches.`, arte: 'hi' }, null);
  log(e, 'Reconquista: Andalucía queda en manos cristianas para siempre.', { aviso: true });
  EVE.yafarTraidor(data, e, ['Andalucía']);
  for (const j of Object.values(e.jugadores)) {
    if (j.eliminado || j.pj === 'B' || j.ciudad !== 'Andalucía') continue;
    if (j.npc) { CONT['reconquista.sale'](data, e, {}, { pid: j.id, opcion: 'Magreb' }); continue; }
    pedir(e, { tipo: 'historico', para: [j.id], titulo: 'Reconquista', texto: `Te expulsan de Andalucía: recibes ${RECONQUISTA.noches} noches y pagas tu viaje.`, opciones: RECONQUISTA.destinos.map((d) => ({ id: d, texto: `Irme a ${d} (${data.rutas.tarifas['Andalucía>' + d] ?? 0} dinares)` })), porDefecto: 'Magreb', limiteMs: 60000, cont: { fn: 'reconquista.sale', args: {} } });
  }
}
registrar('reconquista.sale', (data, e, args, resp) => {
  const j = e.jugadores[resp.pid]; if (!j || j.ciudad !== 'Andalucía') return;
  const d = RECONQUISTA.destinos.includes(resp.opcion) ? resp.opcion : 'Magreb', p = data.rutas.tarifas['Andalucía>' + d] ?? 0;
  pagar(data, e, j.id, p); j.noches += RECONQUISTA.noches; j.ciudad = d; huidaCuentaViaje(e, j.id);   // cuenta como viaje (Jorge, 21 de noviembre)
  const m = esRutaMar('Andalucía', d) ? viajePorMar(e, j.id, 'al huir de Andalucía') : null;
  log(e, `${j.nombre} huye de Andalucía a ${d}: paga ${p} dinares y recibe ${RECONQUISTA.noches} noches.${m ? ' ' + m : ''}`, { pid: j.id, aviso: true });
});
// Jorge (19 de noviembre): la Casa de la Sabiduría tiene 4 cartas en el mazo de históricos (antes 1).
export const COPIAS_EVENTO = { E3: 2 };   // Jorge (20 de noviembre): dos cartas de Tormenta de arena (sin caravanas desde Bagdad)
export const COPIAS_HISTORICO = { H8: 4, H22: 0, H23: 0 };   // H23 (Yusuf) sale sola al inicio de la ronda siguiente a «Los cristianos toman Toledo»   // H22 (Saladino) solo entra al mazo cuando sale la Cruzada
const cartaEspecial = (data, id) => { const s = data.objetos.especiales.find((x) => x.id === id); return s ? { id, deck: 'especial', titulo: s.nombre, sub: 'Carta especial', texto: s.texto + ' ' + s.efecto, arte: s.arte, ref: s.refReglamento } : null; };
export const mansaGenerosaActiva = (e) => !!e.mansaGenerosa && e.ronda <= e.mansaGenerosa.hasta;
function mansaMusa(data, e) {
  const humanos = Object.values(e.jugadores).filter((x) => x.pj && !x.npc && !x.eliminado && !x.sacado);
  const fueron = humanos.filter((x) => x.visitadas.includes('Magreb'));
  const carta = (id) => { const c = cartaEspecial(data, id); if (c) publicarCarta(e, c, null); };
  if (!e.mansaGenerosa && fueron.length >= 2) {
    e.mansaGenerosa = { ronda: e.ronda, hasta: e.ronda + MANSA_RONDAS }; carta('S2');
    log(e, `Mansa Musa despertó generoso: hasta el final de la ronda ${e.ronda + MANSA_RONDAS}, quien visite Timbuktú (R44, en el Magreb) tira un dado de premio extra.`, { aviso: true });
  }
  const yafar = Object.values(e.jugadores).find((x) => x.pj === 'B' && !x.eliminado);
  if (!e.mansaNepotismo && yafar && humanos.length && humanos.every((x) => x.visitadas.includes('Magreb'))) {
    e.mansaNepotismo = { ronda: e.ronda }; carta('S3');
    // transferencia entre jugadores: tope en lo que Yafar tiene (si no alcanza para todos, reciben en orden de turno)
    const reciben = (e.orden || Object.keys(e.jugadores)).map((id) => e.jugadores[id]).filter((x) => x && x.pj && x.id !== yafar.id && !x.eliminado && !x.sacado);
    const dieron = [];
    for (const x of reciben) { if (yafar.noches < MANSA_NEPOTISMO) break; yafar.noches -= MANSA_NEPOTISMO; x.noches += MANSA_NEPOTISMO; dieron.push(x.nombre); }
    log(e, dieron.length ? `Mansa Musa odia el nepotismo: ${yafar.nombre} le pasa ${MANSA_NEPOTISMO} noche a cada jugador (${dieron.join(', ')}).` : `Mansa Musa odia el nepotismo, pero ${yafar.nombre} no tiene noches que pasar.`, { aviso: true, pid: yafar.id });
  }
}
// Premio de las carreras «Dos noches» (Jorge, 10 de noviembre; antes 60 dinares y 50 noches en las tres)
export const PREMIO_CARRERA = { 'El Cairo': { dinares: 25, noches: 20 }, Aleppo: { dinares: 20, noches: 15 }, Damasco: { dinares: 20, noches: 15 } };
const premioCarrera = (ciudad) => PREMIO_CARRERA[ciudad] || { dinares: 20, noches: 15 };
export function carreraFinTurno(data, e) {
  const t = e.turno, j = e.jugadores[t.pid];
  if (!e.carrerasActivas?.length || t.carreraContada || !j || j.npc || j.eliminado) return;
  t.carreraContada = true;
  // Jorge (10 de noviembre): cuenta cada noche que pasas en la ciudad, también la del turno en que llegaste
  const hospedado = !j.perdido && !t.omitido && !j.transito;
  for (const c of e.carrerasActivas.slice()) {
    if (hospedado && j.ciudad === c.ciudad) c.prog[j.id] = (c.prog[j.id] || 0) + 1; else delete c.prog[j.id];
    if ((c.prog[j.id] || 0) >= 2) {
      const pc = premioCarrera(c.ciudad); j.dinares += pc.dinares; j.noches += pc.noches;
      if (['Damasco', 'Aleppo'].includes(c.ciudad)) { e.crimenPresenciado = true; e.testigoCarrera = j.id; }   // el más reciente es el testigo de R2   // R2: en ese alojamiento se presenció un crimen (Jorge, 10 de noviembre)
      e.carrerasActivas.splice(e.carrerasActivas.indexOf(c), 1);
      log(e, `${j.nombre} es el primero en pasar dos noches seguidas en ${c.ciudad}: gana ${pc.dinares} dinares y ${pc.noches} noches.`, { pid: j.id, aviso: true });
    } else if (c.prog[j.id] === 1) log(e, `${j.nombre} lleva una noche en ${c.ciudad} (carrera: 1 de 2).`, { pid: j.id });
  }
}

// Regla de la casa: si solo queda un participante vivo (Yafar NPC cuenta), gana al instante, sin esperar al cierre de ronda.
function ultimoEnPie(e) {
  if (e.fase !== 'juego' || !e.ronda || (e.participantes || 0) < 2 || e.trasFin) return false;   // tras volver a la partida ya hay ganador
  if (e.dados || (e.colaDados || []).length) return false;                 // primero se ven los dados y el desglose; el final, después
  const viv = activos(e);
  if (viv.length !== 1) return false;
  const j = e.jugadores[viv[0]];
  // Excepción (solitario): si el único humano derrota a Yafar NPC, gana, pero puede seguir jugando hasta las 1,001 noches.
  const humanos = Object.values(e.jugadores).filter((x) => x.pj && !x.npc).length;
  if (!j.npc && humanos === 1 && e.jugadores.npc?.eliminado) {
    if (!e.victoriaYafar) {
      e.victoriaYafar = { pid: j.id, ronda: e.ronda }; log(e, `¡${j.nombre} gana: derrotó a Yafar! Puede seguir jugando hasta las 1,001 noches.`, { pid: j.id, aviso: true });
    }
    return false;
  }
  e.finTurno = !j.npc && e.turno ? { turno: e.turno, paso: e.paso ?? null } : null;   // para «Volver a la partida»
  e.fase = 'fin'; e.turno = null; e.pend = null; e.colaPend = []; e.pelea = null; e.finUltimo = true;
  if (j.npc) { e.ganadores = []; e.derrota = 'npc'; log(e, 'Yafar NPC es el último en pie: gana la partida.', { aviso: true }); }
  else { e.ganadores = [j.id]; log(e, `${j.nombre} es el último en pie y gana la partida.`, { pid: j.id, aviso: true }); }
  return true;
}

// ---------------------------------------------------------------- avance automático (turnos de NPC, cierre de turno, eliminados)
export function avanzar(data, e) {
  for (let g = 0; g < 200; g++) {
    if (e.fase !== 'juego') return;
    if (e.pend) {
      const falta = e.pend.para.filter((x) => !e.pend.resp[x]);
      const ausente = (x) => !e.jugadores[x] || e.jugadores[x].eliminado || e.jugadores[x].npc || e.jugadores[x].sacado || (e.pend.tipo === 'subasta' && e.jugadores[x].conectado === false);   // en la subasta, quien está desconectado no puja
      if (falta.every(ausente)) { vencerPend(data, e, Infinity); continue; }
      return;
    }
    if (ultimoEnPie(e)) return;
    const conDados = !!e.dados || (e.colaDados || []).length > 0;        // el final de la partida espera a que se cierren los dados
    if (!conDados && e.trasFin && !humanosVivos(e).length) { e.fase = 'fin'; e.turno = null; log(e, 'No queda ningún jugador con vida: la partida termina.'); return; }   // conserva a los ganadores
    if (!conDados && e.solitario && !humanosVivos(e).length) { e.fase = 'fin'; e.ganadores = []; e.derrota = 'muerte'; e.turno = null; log(e, 'Has muerto: Yafar NPC gana la partida.'); return; }
    if (!conDados && !humanosVivos(e).length) { e.fase = 'fin'; e.ganadores = []; e.derrota = 'muerte'; e.turno = null; return; }
    if (!enJuegoHumanos(e).length) return;   // todos los que quedan vivos fueron sacados: la partida no da vueltas sola (aún puede entrar alguien tarde o proponerse una nueva)
    const t = e.turno;
    if (e.pelea) return;
    if (!t) { if (e.paso === 'eventos') { e.paso = null; siguienteTurno(data, e, -1); continue; } return; }
    const j = e.jugadores[t.pid];
    // Jorge (23 de noviembre, reto de Sherezada): si quien tiene el turno murió por una tirada suya, primero lanza y ve sus dados;
    // el turno no pasa ni la partida termina hasta que esos dados se cierren. Nunca las consecuencias antes de los dados.
    if (j.eliminado && !t.fin && [e.dados, ...(e.colaDados || [])].some((d) => d && d.por === t.pid && !d.npc)) return;
    if (j.eliminado || t.fin) { siguienteTurno(data, e, t.idx); continue; }
    // Jorge (3 de diciembre): «es un NPC, no debería tardarse más de 60 segundos [...] como máximo 90». Espera a que cierres tus cartas, pero
    // a lo más ESPERA_INICIO_NPC_MS; luego juega aunque alguna siga abierta (sus consecuencias igual esperan a que la cierres).
    if (t.npc && !t.npcIniciado) {
      t.esperaDesde ??= e.ahora;
      if (NPC.esperaLectura(e) && e.ahora - t.esperaDesde < ESPERA_INICIO_NPC_MS) return;
      t.npcIniciado = true; e.npcT0 = e.ahora; NPC.turnoNPC(data, e, t.pid); continue;
    }
    return;
  }
}

// ---------------------------------------------------------------- acciones
const esHost = (e, pid) => e.host === pid;
const CAJA_CERRADA = 'La caja del banco está cerrada: ábrela en el panel del banco.';
const hostAusente = (e) => !e.jugadores[e.host] || !e.jugadores[e.host].conectado;
const puedeNPC = (e, pid) => esHost(e, pid) || hostAusente(e);
const LIBRES = ['chat', 'jambiya', 'alfanjeEsclavo', 'datiles', 'volver', 'decidir', 'cerrarDados', 'lanzarDados', 'reclamarAnfitrion', 'cancelarTrato', 'proponerTrato', 'responderTrato', 'elegirPj', 'listo', 'iniciar', 'opciones', 'leido', 'votarReinicio', 'ganarYa', 'callarJamil'];

// Libro de saldos: tras cada acción o tic del reloj, cada cambio de dinares o noches de un jugador queda en el registro con
// el importe y el saldo nuevo (las líneas anteriores dicen el motivo).
const saldos = (e) => Object.fromEntries(Object.values(e.jugadores).map((j) => [j.id, [j.dinares, j.noches]]));
const fmt = (n) => n.toLocaleString('es-MX');
// Regla de la casa: nadie tiene más de 1,001 noches (la meta). Se aplica al cerrar cada acción o tick, antes del libro de saldos,
// y antes de comprobar la victoria al cierre de la ronda.
function topeNoches(e, meta) {
  for (const j of Object.values(e.jugadores)) if (j.pj && j.noches > meta) { j.noches = meta; log(e, `${j.nombre} llega al tope de ${fmt(meta)} noches: lo que pase de ahí no cuenta.`, { pid: j.id }); }
}
// Un trato pide estar en la misma ciudad: si alguno de los dos se fue, se cancela y se avisa a los dos.
function tratosSinCiudad(e) {
  for (const [id, tr] of Object.entries(e.tratos || {})) {
    const A = e.jugadores[tr.de], B = e.jugadores[tr.con];
    if (A && B && (A.ciudad !== B.ciudad || A.transito || B.transito)) { delete e.tratos[id]; log(e, `El trato entre ${A.nombre} y ${B.nombre} se cancela: ya no están en la misma ciudad.`, { pid: tr.de }); }
  }
}
// Punto 15 (Jorge): quien llega a 1,001 noches elige en ese momento «Ganar ya» o «Seguir jugando».
// Jorge (19 de noviembre): si sigue, la partida continúa sin fin automático para él (lo pueden robar o matar; otros pueden llegar y se les
// pregunta lo mismo). Mientras tenga 1,001 noches tiene el botón «Ganar ya» (acción secundaria, también fuera de su turno). Si baja de 1,001,
// pierde el botón, y si vuelve a llegar se le pregunta otra vez.
function llegarAMil(data, e) {
  if (e.fase !== 'juego' || e.trasFin) return;
  for (const j of Object.values(e.jugadores)) {
    if (!j.pj || j.npc) continue;
    if (e.llegoMil?.[j.id] && (j.eliminado || j.noches < data.config.meta)) {   // bajó de las 1,001 (o murió): pierde el botón
      delete e.llegoMil[j.id];
      if (e.sigueMil?.[j.id]) { delete e.sigueMil[j.id]; if (!j.eliminado) log(e, `${j.nombre} baja de las 1,001 noches: ya no puede ganar ya.`, { pid: j.id }); }
      continue;
    }
    if (j.eliminado || j.noches < data.config.meta || e.llegoMil?.[j.id]) continue;
    (e.llegoMil ||= {})[j.id] = ++e.seq;
    log(e, `¡${j.nombre} llega a las 1,001 noches!`, { pid: j.id, aviso: true });
    pedir(e, { tipo: 'meta', para: [j.id], titulo: '¡1,001 noches!', texto: 'Llegaste a las 1,001 noches. Puedes ganar ya, o seguir jugando: mientras conserves tus 1,001 noches tendrás el botón «Ganar ya» para terminar la partida cuando quieras (te pueden robar o matar, y si bajas de 1,001 lo pierdes).',
      opciones: [{ id: 'ganar', texto: 'Ganar ya' }, { id: 'seguir', texto: 'Seguir jugando' }], porDefecto: 'ganar', limiteMs: 60000, cont: { fn: 'meta.decision', args: {} } });
  }
}
// Jorge (30 nov): «en juego de varios jugadores humanos hay que esperar a terminar la ronda a ver si otro llega a las 1,001; con uno que
// elija ganar ya se acaba el juego». Con otros jugadores con vida, «Ganar ya» deja la partida terminando al cerrar la ronda.
function ganarYa(e, j, texto = null) {
  const otros = Object.values(e.jugadores).some((x) => x.pj && !x.npc && x.id !== j.id && !x.eliminado && !x.sacado);
  if (otros) {
    (e.ganaYa ||= {})[j.id] = true; if (e.sigueMil) delete e.sigueMil[j.id];
    log(e, `${j.nombre} elige ganar ya: la partida termina al cerrar esta ronda; también ganan quienes lleguen a las 1,001 noches antes.`, { pid: j.id, aviso: true });
    return;
  }
  ganarYaAhora(e, j, texto);
}
function ganarYaAhora(e, j, texto = null) {
  e.finTurno = e.turno ? { turno: e.turno, paso: e.paso ?? null, dados: e.dados, colaDados: e.colaDados || [], colaPend: e.colaPend || [] } : null;   // para «Volver a la partida»
  e.fase = 'fin'; e.ganadores = [j.id]; e.turno = null; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null;
  log(e, texto || `${j.nombre} gana la partida con 1,001 noches.`, { pid: j.id, aviso: true });
}
registrar('meta.decision', (data, e, args, resp) => {
  const j = e.jugadores[resp.pid];
  if (!j || e.fase !== 'juego') return;
  if (resp.opcion === 'seguir') { (e.sigueMil ||= {})[j.id] = true; log(e, `${j.nombre} decide seguir jugando con sus 1,001 noches: puede ganar cuando quiera.`, { pid: j.id }); return; }
  ganarYa(e, j);
});
export const puedeGanarYa = (data, e, pid) => { const j = e.jugadores[pid]; return e.fase === 'juego' && !e.trasFin && !!j && !j.eliminado && !e.ganaYa?.[pid] && ((!!e.sigueMil?.[pid] && j.noches >= data.config.meta) || e.victoriaYafar?.pid === pid); };   // o, en solitario, derrotó a Yafar NPC (Jorge, 30 nov: «continuar o ganar ya»)
function accionGanarYa(data, e, pid) {
  if (!puedeGanarYa(data, e, pid)) return err('Necesitas tener 1,001 noches o haber derrotado a Yafar (y haber elegido seguir jugando) para ganar ya.');
  if (e.dados || (e.colaDados || []).length) return err('Primero cierra los dados en pantalla.');
  ganarYa(e, e.jugadores[pid], e.victoriaYafar?.pid === pid && e.jugadores[pid].noches < data.config.meta ? `${e.jugadores[pid].nombre} gana la partida: derrotó a Yafar.` : null); return ok();
}
// Jorge (19 de noviembre): «Volver a la partida» solo cuando el ganador ya no tiene a nadie vivo (ni jugadores ni Yafar NPC): ganó por
// último en pie o eligió «Ganar ya» estando solo. Sigue jugando por diversión (moverse, viajar, retos); sus noches no pasan de 1,001
// y ya no hay nada que ganar ni perder por noches ni por quedar último en pie. Si muere, la partida termina con el mismo ganador.
export function puedeVolver(e) {
  const g = (e.ganadores || []).filter((id) => e.jugadores[id] && !e.jugadores[id].npc && !e.jugadores[id].eliminado);
  return e.fase === 'fin' && g.length > 0 && activos(e).every((id) => g.includes(id));
}
function volverPartida(data, e, pid) {
  if (!puedeVolver(e)) return err('Ya no se puede volver a esta partida.');
  if (!esHost(e, pid) && !e.ganadores.includes(pid)) return err('Solo el banco o quien ganó puede volver a la partida.');
  const f = e.finTurno; e.finTurno = null;
  e.fase = 'juego'; e.trasFin = true; e.finUltimo = false;
  log(e, `${e.jugadores[pid].nombre} vuelve a la partida: sigue jugando por diversión; ya ganó la partida.`, { pid, aviso: true });
  if (f && f.turno && e.jugadores[f.turno.pid]) { e.turno = f.turno; e.turno.t0 = e.ahora; e.paso = f.paso; e.dados = f.dados || null; e.colaDados = f.colaDados || []; e.colaPend = f.colaPend || []; return ok(); }
  e.turno = null; e.paso = null;
  return empezarRonda(data, e);
}
function anotarSaldos(e, antes, data) {
  if (!antes || e.fase === 'lobby') return;
  tratosSinCiudad(e);
  if (data) EJ.dromedarios(data, e);   // EJ49 (Jorge, 28 de noviembre)
  if (data) { topeNoches(e, data.config.meta); llegarAMil(data, e); }
  for (const j of Object.values(e.jugadores)) {
    const a = antes[j.id]; if (!a || !j.pj) continue;
    const dd = j.dinares - a[0], dn = j.noches - a[1];
    if (!dd && !dn) continue;
    const partes = [dd && `${dd > 0 ? '+' : '−'}${fmt(Math.abs(dd))} dinares`, dn && `${dn > 0 ? '+' : '−'}${fmt(Math.abs(dn))} noches`].filter(Boolean).join(' y ');
    log(e, `Saldo de ${j.nombre}: ${partes} (ahora ${fmt(j.dinares)} dinares y ${fmt(j.noches)} noches).`, { pid: j.id, saldo: { dd, dn } });
    if (a[0] < 0 && j.dinares >= 0) log(e, `${j.nombre} salda su deuda con el banco.`, { pid: j.id });
  }
}
export function reducir(data, e, pid, a, ahora = Date.now()) {
  const antes = saldos(e);
  try { return reducir0(data, e, pid, a, ahora); } finally { anotarSaldos(e, antes, data); }
}
function reducir0(data, e, pid, a, ahora) {
  e.ahora = ahora;
  RET.marcarAccion(e);   // desenlace de los retos que terminen en esta acción (Jorge, 21 de noviembre)
  const j = e.jugadores[pid];
  if (!j) return err('Jugador desconocido.');
  if (j.sacado && e.fase === 'juego' && !['chat', 'leido', 'cerrarDados'].includes(a.t)) return err('El banco te sacó de la partida: esa decisión es definitiva.');
  if (e.fase === 'fin' && a.t === 'volverPartida') { const r = volverPartida(data, e, pid); if (r && r.ok) avanzar(data, e); return r; }
  if (e.fase === 'fin' && !String(a.t).startsWith('host.')) return err('La partida terminó.');
  // Jorge (28 de noviembre, BUG3): la decisión pendiente de otro jugador no te cierra el mercado; solo la tuya, mientras no la respondas.
  const pendMia = !!e.pend && e.pend.para.includes(pid) && !e.pend.resp[pid];
  if (e.pend && !LIBRES.includes(a.t) && !String(a.t).startsWith('host.') && !(a.t === 'comprar' && !pendMia)) return err('Hay una decisión pendiente: respóndela primero.');
  // «Que se calle Jamil»: mientras dura la votación Jamil está tocando y no hace otra cosa; si lo callaron, solo le queda terminar el turno
  if (e.votoLaud?.pid === pid && !LIBRES.includes(a.t) && !String(a.t).startsWith('host.')) return err('Estás tocando el laúd: espera a ver si te dejan seguir.');
  if (e.turno?.callado && e.turno.pid === pid && !LIBRES.includes(a.t) && !['terminarTurno', 'responderCC'].includes(a.t) && !String(a.t).startsWith('host.')) return err('Te callaron: solo te queda terminar tu turno.');
  let r;
  const seq0 = e.seq || 0;
  try { r = despachar(data, e, pid, j, a, ahora); } catch (x) { if (x?.message?.startsWith('pend')) throw x; throw x; }
  marcarConsecuencias(e, seq0);
  if (r && r.ok) { postAccion(data, e); avanzar(data, e); }
  return r;
}

// REGLA de Jorge (11 de noviembre): si la acción dejó dados en la mesa, las cartas que esa misma acción publicó son consecuencias: se marcan
// con esos dados y no se muestran hasta que se tiren y se cierren (server/index.js, shared/congelar.js). También los dados que ya salen
// lanzados, como el de ingreso (bug del 13 de noviembre: con un 6, la carta del sheij salía antes de ver rodar el dado).
function marcarConsecuencias(e, seq0) {
  const nuevos = [e.dados, ...(e.colaDados || [])].filter((d) => d && d.id > seq0);
  if (!nuevos.length) return;
  const ultimo = Math.max(...nuevos.map((d) => d.id));
  // Jorge (19 de noviembre): la carta que CAUSA la tirada (la del reto, el evento de la ronda como la Ira del cornudo, un histórico…)
  // sale ANTES que los dados: no es su consecuencia. Se reconoce porque los dados llevan su título como contexto.
  const causa = (h) => h.causa || nuevos.some((d) => d.contexto && d.contexto === h.titulo && h.nro < d.id);
  for (const h of e.historial) if (h.nro > seq0 && !h.trasDados && !causa(h)) h.trasDados = ultimo;
}
function postAccion(data, e) {
  const t = e.turno;
  if (t && !t.npc) { const j = e.jugadores[t.pid]; if (j && !j.eliminado) RET.revisarKanmakan(data, e, t.pid); }
  for (const id of activos(e)) RET.revisarKanmakan(data, e, id);
  if (e.fase === 'juego') OBJ.anotarDuenos(e);   // dados y Kanmakán: el contador de caducidad arranca con su dueño actual
}

function despachar(data, e, pid, j, a, ahora) {
  const t = e.turno;
  switch (a.t) {
    // ---- lobby
    case 'elegirPj': {
      // Quien estaba en la sala sin personaje cuando empezó la partida también puede entrar tarde en la primera ronda (Jorge, 23 de noviembre).
      if (e.fase !== 'lobby' && !((j.tarde || (!j.pj && !j.npc)) && puedeUnirse(e))) return err('La partida ya empezó.');
      if (e.fase !== 'lobby') j.tarde = true;
      if (!pjDe(data, a.pj)) return err('Personaje inexistente.');
      if (Object.values(e.jugadores).some((x) => x.pj === a.pj && x.id !== pid)) return err('Ese personaje ya está tomado.');
      j.pj = a.pj; j.listo = false; j.listoEn = null; bancoDeSala(e); return ok();
    }
    case 'listo':
      if (j.tarde && j.pj && a.v) return incorporarTarde(data, e, pid);
      if (e.fase !== 'lobby' || !j.pj) return err('Elige personaje primero.');
      j.listo = !!a.v; j.listoEn = a.v ? ++e.seq : null; bancoDeSala(e); return ok();
    case 'opciones': {
      if (e.fase !== 'lobby') return err('La partida ya empezó.'); if (!esHost(e, pid)) return err('Solo el anfitrión.');
      if (['facil', 'normal', 'dificil'].includes(a.dificultad)) e.opciones.dificultad = a.dificultad;
      if (['facil', 'normal', 'dificil'].includes(a.dificultadAsesinos)) e.opciones.dificultadAsesinos = a.dificultadAsesinos;   // aparte de la de Yafar NPC
      if (typeof a.sinYafar === 'boolean') e.opciones.sinYafar = a.sinYafar;                       // jugar sin Yafar NPC (1 a 3 jugadores)
      return ok();
    }
    case 'iniciar': if (e.fase !== 'lobby') return err('Ya empezó.'); if (!esHost(e, pid)) return err('Solo el anfitrión (banco) inicia la partida.'); e.cuentaInicio = null; return iniciar(data, e);
    case 'esperarMas':
      if (e.fase !== 'lobby') return err('La partida ya empezó.'); if (!esHost(e, pid)) return err('Solo el banco puede cambiarlo.');
      e.esperarMas = !!a.v; e.esperarDecidido = true; if (e.esperarMas) e.cuentaInicio = null; return ok();
    case 'host.sacarSala': {
      if (e.fase !== 'lobby') return err('La partida ya empezó.'); if (!esHost(e, pid)) return err('Solo el banco.');
      const x = e.jugadores[a.pid]; if (!x || x.npc || a.pid === pid) return err('Jugador inexistente.');
      if (x.conectado !== false || e.ahora - (x.desconectadoEn ?? e.ahora) < SACAR_SALA_MS) return err('Solo se puede sacar a quien lleva 20 segundos desconectado.');
      delete e.jugadores[a.pid]; e.orden = e.orden.filter((i) => i !== a.pid); log(e, `El banco sacó de la sala a ${x.nombre}.`); bancoDeSala(e); return ok();
    }
    case 'chat': return chat(data, e, pid, a);
    case 'venderFirmanYafar': { if (e.fase !== 'juego' || e.turno?.pid !== pid) return err('En tu turno.'); if (e.turno.fase === 'ingreso') return err('Primero tira el dado de ingreso.'); return venderFirmanYafar(data, e, pid); }
    case 'reclamarAnfitrion': if (String(a.pin) !== e.pinHost) return err('PIN incorrecto.'); e.host = pid; e.bancoFijo = true; log(e, `${j.nombre} es ahora el banco/anfitrión.`); return ok();
    // ---- decisiones y dados
    case 'decidir': return responderPend(data, e, pid, a);
    case 'tirarDados': return tirarDados(data, e, pid, a);
    case 'lanzarDados': {
      if (!e.dados || e.dados.lanzado) return ok();
      if (pid !== e.dados.por) return err('Solo quien tira puede lanzar estos dados.');
      e.dados.lanzado = true; e.dados.t0 = ahora; return ok();
    }
    case 'cerrarDados': {
      if (!e.dados) return ok();
      if (!e.dados.lanzado) { if (pid !== e.dados.por) return err(`Esperando a que ${nombre(e, e.dados.por)} lance los dados.`); e.dados.lanzado = true; e.dados.t0 = ahora; return ok(); }
      if (ahora - e.dados.t0 < MIN_DADOS_MS) return err('Los dados siguen rodando.');
      // Jorge (puntos 5 y 11): nadie le cierra a otro el resultado. Cada quien lo cierra en su pantalla; se pasa al siguiente cuando lo
      // cierra quien tiró (si es una persona conectada) o, si tiró un NPC, cuando lo cerraron todos los conectados (o a los 30 s).
      const d = e.dados, cer = (d.cerrados ||= []);
      if (!cer.includes(pid)) cer.push(pid);
      const dueno = e.jugadores[d.por], humanos = Object.values(e.jugadores).filter((x) => x.pj && !x.npc && !x.eliminado && !x.sacado && x.conectado !== false);
      const listo = dueno && !dueno.npc && !dueno.sacado && dueno.conectado !== false ? cer.includes(d.por) : humanos.every((x) => cer.includes(x.id));   // al sacado no se le espera
      if (listo) siguienteDados(e);
      return ok();
    }
    // ---- turno
    case 'viajar': return viajar(data, e, pid, a);
    case 'terminarTurno': return terminarTurno(data, e, pid);
    case 'responderCC': return responderCC(data, e, pid, a);
    case 'jambiya': {
      if (!tieneItem(j, 'jambiya')) return err('No tienes jambiya.');
      const js = j.mano.filter((c) => c.tipo === 'item' && c.ref === 'jambiya');
      for (const c of js) c.extra = { ...(c.extra || {}), oculta: jambiyaEscondida(j, c) };   // cada jambiya guarda su propio estado
      delete j.extra.jambiyaOculta;
      const objetivo = a.uid ? js.filter((c) => c.uid === a.uid) : js;
      if (!objetivo.length) return err('No tienes esa jambiya.');
      for (const c of objetivo) c.extra.oculta = !!a.ocultar;
      log(e, `${j.nombre} ${a.ocultar ? 'esconde' : 'saca'} ${objetivo.length > 1 ? 'sus jambiyas' : 'una jambiya'}.`, { pid });
      return ok();
    }
    case 'leido': if (j.extra.ejPend && Number(a.nro) >= j.extra.ejPend.nro) EJ.resolver(data, e, j.id); if (j.extra.cuentoPend && Number(a.nro) >= j.extra.cuentoPend.nro) cobrarCuento(e, j); if (j.extra.mahrPend && Number(a.nro) >= j.extra.mahrPend.nro) cobrarMahr(e, j); if (j.extra.harenPend && Number(a.nro) >= j.extra.harenPend.nro) PJ.cobrarHaren(e, j); if (Number(a.nro) > (j.extra.leidoHasta || 0)) j.extra.leidoHasta = Math.min(Number(a.nro), e.seq); return ok();
    case 'omitirCC': if (!t || t.pid !== pid || !t.ccActual) return err('No hay Carta de Trivias pendiente.'); t.ccActual = null; if (t.finTrasCC) t.fin = true; return ok();
    case 'atacar': { const r = atacar(data, e, pid, { tipo: a.tipo, objetivo: a.objetivo, pedirDinares: a.pedirDinares, pedirNoches: a.pedirNoches, esclavo: !!a.esclavo }); if (r.ok) PJ.tras(data, e, pid, 'ataque'); return r; }
    case 'alfanjeEsclavo': {   // «Dárselo al esclavo» (Jorge, 30 de noviembre): desde la carta del alfanje, como «Esconder la jambiya»
      const c = j.mano.find((x) => x.uid === a.uid && x.tipo === 'item' && x.ref === 'alfanje'); if (!c) return err('No tienes ese alfanje.');
      const E = esclavosDePelea(j).find((x) => !x.extra?.alfanje); if (!E) return err(nEsclavos(j, 'esclavoPelea') ? 'Tu esclavo de pelea ya tiene su alfanje.' : 'No tienes esclavo de pelea.');
      if (e.pelea && [e.pelea.atk, e.pelea.def].includes(pid)) return err('En plena pelea no.');
      quitarCarta(j, c.uid); E.extra = { ...(E.extra || {}), alfanje: { dado: true } };
      log(e, `${j.nombre} le da un alfanje a su esclavo de pelea: ahora pelea con él (y con su destreza en alfanje). Ese alfanje ya no le pesa ni regresa a ${j.nombre}.`, { pid });
      return ok();
    }
    case 'comprar': return OBJ.comprar(data, e, pid, a);
    case 'vender': return OBJ.vender(data, e, pid, a);
    case 'tirar': return OBJ.tirar(data, e, pid, a);
    case 'usar': return OBJ.usar(data, e, pid, a);
    case 'lazo': return OBJ.accionLazo(data, e, pid, a);   // camello amarrado (Jorge, 19 de noviembre)
    case 'esclavo': return ESC.accion(data, e, pid, a);   // esclavos (Jorge, 27 de noviembre)
    case 'datiles': return OBJ.comerDatiles(data, e, pid);
    case 'proponerTrato': return proponerTrato(data, e, pid, a);
    case 'responderTrato': return responderTrato(data, e, pid, a);
    case 'cancelarTrato': { const tr = e.tratos[a.id]; if (tr && tr.de === pid) delete e.tratos[a.id]; return ok(); }
    case 'ofrecer5': return RET.ofrecer5(data, e, pid, a);
    case 'reto': return a.sub === 'sinDinares' ? sinDinares(data, e, pid) : RET.iniciarReto(data, e, pid, a);
    case 'tesoro': return TES.accion(data, e, pid, a);
    case 'esconder': return TES.esconder(data, e, pid, a);
    case 'recuperar': return TES.recuperar(data, e, pid, a);
    case 'asesinos': return NPC.contratar(data, e, pid, a);
    case 'pj': { const r = PJ.accion(data, e, pid, a); if (r.ok && e.votoLaud) cerrarVotoLaud(data, e); return r; }   // el voto de Yafar NPC puede ser ya la mayoría
    // ---- anfitrión / banco (R 22): reparte, baraja y corrige errores; no decide por nadie
    // Caja del banco: las acciones que mueven recursos solo funcionan con la caja abierta, y abrirla o cerrarla se anuncia a todos.
    case 'host.caja': {
      if (!esHost(e, pid)) return err('Solo el anfitrión.');
      const abrir = !!a.abrir; if (!!e.cajaAbierta === abrir) return ok();
      e.cajaAbierta = abrir; log(e, abrir ? `${j.nombre} abrió la caja del banco.` : `${j.nombre} cerró la caja del banco.`, { caja: true }); return ok();
    }
    case 'host.dar': if (!esHost(e, pid)) return err('Solo el anfitrión.'); if (!e.cajaAbierta) return err(CAJA_CERRADA); return hostDar(e, a);
    case 'host.corregir': if (!esHost(e, pid)) return err('Solo el anfitrión.'); if (!e.cajaAbierta) return err(CAJA_CERRADA); return hostCorregir(e, a);
    case 'host.repartir': if (!esHost(e, pid)) return err('Solo el anfitrión.'); if (!e.cajaAbierta) return err(CAJA_CERRADA); return hostRepartir(data, e, a);
    case 'host.barajar': if (!esHost(e, pid)) return err('Solo el anfitrión.'); return hostBarajar(e, a);
    case 'host.tirarNPC': if (!puedeNPC(e, pid)) return err('Solo el anfitrión (o cualquiera si el banco está desconectado).'); return tirarDadosLibres(e, pid, a);
    case 'host.pasarTurno': if (!esHost(e, pid)) return err('Solo el anfitrión.'); if (!t) return err('No hay turno.'); e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null; t.fin = true; return ok();
    case 'host.sacarEspera': {
      if (!puedeNPC(e, pid)) return err('Solo el banco.');
      const x = esperaDado(e);
      if (!x || x.pid !== a.pid || x.pid === pid) return err('Ese jugador ya no está esperando dados.');
      if (!sacable(e, x)) return err('Todavía no pasan 60 segundos (o el jugador sigue conectado).');
      return sacarDelTurno(data, e, x.pid);
    }
    case 'volver': return err('El banco te sacó de la partida: esa decisión es definitiva.');
    // «Sacar de la partida» en el aviso de desconectados: desde el 28 de noviembre también es definitivo (Jorge: «la decisión es
    // final e irrevocable»); del 10 al 28 volvía solo al final del orden al reconectarse.
    case 'host.sacarDesconectado': {
      if (!esHost(e, pid)) return err('Solo el banco.');
      const x = e.jugadores[a.pid];
      if (!x || x.npc || x.eliminado || a.pid === pid) return err('Jugador inexistente.');
      if (x.conectado !== false) return err('Ese jugador está conectado.');
      if (x.sacado) return ok();
      return sacarDelTurno(data, e, a.pid, 'porque se desconectó');
    }
    case 'host.reiniciar': if (!esHost(e, pid)) return err('Solo el anfitrión (banco) propone una partida nueva.'); return proponerReinicio(data, e, pid);
    case 'votarReinicio': return votarReinicio(data, e, pid, a);
    case 'callarJamil': { const r = PJ.votarCallar(e, pid, a.si !== false); if (r.ok) cerrarVotoLaud(data, e); return r; }
    case 'ganarYa': return accionGanarYa(data, e, pid);   // Jorge (19 de noviembre): con 1,001 noches, tras «Seguir jugando»
    case 'host.revelarCarta': if (!esHost(e, pid)) return err('Solo el anfitrión.'); return hostRevelar(data, e, a);
    case 'host.ceder': if (!esHost(e, pid)) return err('Solo el anfitrión.'); if (!e.jugadores[a.pid] || e.jugadores[a.pid].npc) return err('Jugador inexistente.'); e.bancoFijo = true; if (e.cajaAbierta) { e.cajaAbierta = false; log(e, `${j.nombre} cerró la caja del banco.`, { caja: true }); } e.host = a.pid; return ok();
    case 'host.eliminar': {
      if (!esHost(e, pid)) return err('Solo el anfitrión.');
      if (!e.cajaAbierta && e.jugadores[a.pid]?.conectado !== false) return err(CAJA_CERRADA);   // a un desconectado se le puede sacar sin abrir la caja
      const je = e.jugadores[a.pid]; if (!je || je.eliminado) return err('Jugador inexistente.');
      eliminar(data, e, a.pid, { causa: 'decisión del banco' }); return ok();
    }
    default: return err('Acción desconocida: ' + a.t);
  }
}

// ---------------------------------------------------------------- dados del turno
// Jorge (punto 6): con un 1 en su dado de ingreso, Yafar tiene que sobornar a sus primos en el gobierno (10 dinares, o lo que tenga).
// Punto 14 (Jorge): Yafar NPC esconde por fuerza parte de su dinero fuera de Bagdad: al pasar de 100 dinares deja 10 en una ciudad;
// al pasar de 150 deja 15 en dos ciudades distintas (30 en total). Esos dinares quedan enterrados y él ya no los usa.
function esconderYafarNPC(e, j) {
  if (j.dinares <= 100) { j.extra.esc100 = false; }
  if (j.dinares <= 150) { j.extra.esc150 = []; }
  if (j.ciudad === 'Bagdad') return;
  const deja = (n) => { j.dinares -= n; (e.enterradoYafar ||= {})[j.ciudad] = (e.enterradoYafar[j.ciudad] || 0) + n; log(e, `${j.nombre} tiene demasiado dinero y entierra ${n} dinares en ${j.ciudad}.`, { pid: j.id }); };
  if (j.dinares > 150 && (j.extra.esc150 ||= []).length < 2 && !j.extra.esc150.includes(j.ciudad)) { j.extra.esc150.push(j.ciudad); deja(15); return; }
  if (j.dinares > 100 && !j.extra.esc100) { j.extra.esc100 = true; deja(10); }
}
export const SOBORNO_PRIMOS = 10;
function sobornoPrimos(e, j) {
  const p = Math.min(SOBORNO_PRIMOS, Math.max(0, j.dinares)); j.dinares -= p;
  log(e, `Un 1: ${j.nombre} tiene que sobornar a sus primos en el gobierno y paga ${p} dinares.`, { pid: j.id, aviso: true });
}
function tirarDados(data, e, pid, a) {
  const t = e.turno;
  if (e.fase !== 'juego') return err('La partida no está en curso.');
  if (!t || t.pid !== pid) return err('No es tu turno.');
  if (t.fase !== 'ingreso') return err('Ya tiraste el dado de ingreso.');
  const j = e.jugadores[pid];
  const v = dado(e);
  const d = mostrarDados(e, { por: pid, motivo: 'ingreso', grupos: [{ etq: `${j.nombre}: dado de ingreso`, valores: [v] }], resumen: [] });
  log(e, `${j.nombre} tira el dado de ingreso: ${v}.`, { pid });
  t.fase = 'mov';
  const seis = data.config.minimoMensajeDado;
  const llego = v === seis && darMensaje(data, e, pid);                                    // R 6.2 y 18.2
  // Aviso en el resultado del dado: verde si llega una carta de sheij, rojo si no (y por qué, cuando salió el 6).
  const avisoSheij = (x, llega) => ({ ok: llega, texto: llega ? '¡Hay carta de sheij! Recibes un Mensaje.'
    : x !== seis ? `No hay carta de sheij (hace falta un ${seis}).`
      : !e.mazos.mensajes.length ? 'No hay carta de sheij: ya salieron todos los Mensajes.' : 'No hay carta de sheij: ya salió uno esta ronda.' });
  let recibe = !!llego, porTumba = false;
  d.sheij = avisoSheij(v, recibe);
  // Tumbas (R57 a R59, Jorge, 19 de noviembre): si no sacaste 6, un dado extra (con su botón) para intentarlo de nuevo.
  const pendientes = RET.dadosTumba(j), extras = v !== seis ? pendientes : [];
  for (const id of pendientes) delete j.extra.tumbas[id];   // Jorge: con 6 en el ingreso se pierden; si no, se lanzan y los que sobren tras un 6 se pierden
  if (v === seis && pendientes.length) log(e, `${j.nombre} saca 6 en el ingreso: ${pendientes.length === 1 ? 'su dado extra de la tumba se pierde' : 'sus dados extra de las tumbas se pierden'}.`, { pid });
  if (extras.length) {
    d.sheij = { ok: false, texto: `No sale ${seis}: ${extras.length === 1 ? 'tienes un dado extra' : `tienes ${extras.length} dados extra`} por tus visitas a las tumbas.` };
    for (const id of extras) {   // de uno en uno hasta que salga un 6; los que quedan se pierden
      const w = dado(e), nom = data.retos.retos.find((r) => r.id === id)?.nombre || id;
      const d2 = mostrarDados(e, { por: pid, motivo: 'tumba', grupos: [{ etq: `${j.nombre}: dado extra (${nom.replace(/^Visitar /, '')})`, valores: [w] }], resumen: [] });
      log(e, `${j.nombre} tira su dado extra (${nom.replace(/^Visitar /, '')}): ${w}.`, { pid });
      recibe = w === seis && darMensaje(data, e, pid); porTumba = recibe;
      d2.sheij = avisoSheij(w, recibe);
      if (w === seis) break;
    }
  }
  // Jorge (19 de noviembre): el dado de ingreso ajeno no se ve; queda en el registro y, solo si lo acierta (le llega un Mensaje), los demás
  // reciben un anuncio gris que se quita al tocarlo.
  if (recibe) RET.anunciar(e, pid, porTumba ? `${j.nombre} acertó su dado extra de la tumba (6): recibe un Mensaje de un sheij.` : `${j.nombre} acertó su dado de ingreso (${v}): recibe un Mensaje de un sheij.`, 'gris');
  return ok();
}
function tirarDadosLibres(e, pid, a) {
  const n = Math.min(Math.max(a.n || 2, 1), 4);
  const valores = dados(e, n);
  mostrarDados(e, { por: pid, motivo: 'npc:' + (a.quien || 'NPC'), npc: true, grupos: [{ etq: a.quien || 'Dados de NPC', valores }], resumen: [`${e.jugadores[pid].nombre} tira ${n} dado(s) por ${a.quien || 'un NPC'}: ${valores.join(' + ')}.`] });
  return ok();
}
function darMensaje(data, e, pid) {
  const j = e.jugadores[pid];
  if (j.npc) return false;                                               // Jorge (punto 3): los sheijs nunca benefician a Yafar NPC
  const yaEstaRonda = e.log.some((l) => l.msgRonda === e.ronda);                                                      // máx. 1 jugador por ronda
  if (yaEstaRonda) return false;
  const id = robar(e, 'mensajes');
  if (!id) return false;
  recibirMensaje(data, e, j, id);   // regla de la casa: se pueden tener varios a la vez
  publicarCarta(e, cartaDatos(data, 'mensaje', id), pid, [pid]);
  log(e, `${j.nombre} recibe un mensaje de un sheij.`, { msgRonda: e.ronda });
  return true;   // también si el Mensaje es una carta de permiso (va a la mano, no a los Mensajes)
}

// ---------------------------------------------------------------- viajes
// Jorge (19 de noviembre, más tarde): Zubayda ya no tiene viaje gratis en su primera salida de Bagdad: paga la caravana como todos.
// Jorge (24 de noviembre, solo en el 3D): con «La gran caravana de la Seda» (H10) el tramo entre Bagdad e Isfahán cuesta 2 dinares
// siempre que Isfahán sea solo de paso: llegas y sales de Isfahán en el mismo turno, sin quedarte ahí.
//  · De Isfahán a Bagdad, recién llegado a Isfahán en este turno: el pasaje ya sale en 2.
//  · De Bagdad a Isfahán se paga lo normal (no se sabe si te quedarás); si en ese mismo turno sigues de viaje, se te devuelve la diferencia.
export const SEDA_PASO = 2;
const recienLlegoAIsfahan = (e, j) => { const t = e.turno, u = t?.pid === j.id ? t.pagos?.[t.pagos.length - 1] : null; return e.mods?.seda && j.ciudad === 'Isfahán' && u?.a === 'Isfahán' ? u : null; };
export function tarifaTurno(data, e, j, destino) {
  const p = tarifa(data, e, j, j.ciudad, destino);
  return p !== null && p > SEDA_PASO && destino === 'Bagdad' && recienLlegoAIsfahan(e, j) ? SEDA_PASO : p;
}
const devolucionSeda = (e, j) => { const u = recienLlegoAIsfahan(e, j); return u && u.de === 'Bagdad' && u.precio > SEDA_PASO ? u.precio - SEDA_PASO : 0; };
export function viajar(data, e, pid, a) {
  const t = e.turno, j = e.jugadores[pid];
  const destino = a.destino;
  if (e.fase !== 'juego' || !t || t.pid !== pid) return err('No es tu turno.');
  if (t.fase === 'ingreso') return err('Primero tira el dado de ingreso.');
  if (j.perdido) return err('Estás perdido en el Jorasán.');
  if (j.transito) return err('Vas de camino.');
  if (t.omitido || t.fin) return err('Este turno está cerrado.');
  if (t.tramos >= tramosMax(data, t, j)) return err(t.huidas ? MSJ_HUIDA_TRAMO : 'Máximo 2 tramos por turno (R 7.3).');
  if (t.ccActual) return err('Resuelve primero la Carta de Trivias.');
  if (j.extra.sinViajar === e.ronda) return err('Un lazo te impide viajar esta ronda.');
  { const m = motivoNoSalir(e, j); if (m) return err(m); }
  if (destino === 'Bagdad' && j.extra.noBagdad > j.turnos) return err('Todavía no puedes volver a Bagdad.');
  const origen = j.ciudad;
  if (e.sinCaravanasBagdad && origen === 'Bagdad') return err('Tormenta de arena: esta ronda no salen caravanas desde Bagdad (E3).');
  if (e.mods.varado?.[pid]) return err('Estás varado por los vientos del monzón.');
  if (j.herido && esRutaMar(origen, destino)) return err(HERIDO_BARCO);
  let precio = tarifaTurno(data, e, j, destino);
  if (ciudadCerrada(e, a.destino)) return err(motivoCerrada(e, a.destino));
  if (precio === null) return err('No hay ruta directa o está cortada: usa un transbordo (R 7.3).');
  let gratis = false;
  if ((j.pj === '4' && origen === 'El Cairo' && destino === 'Bagdad') || (j.pj === '5' && origen === 'Bagdad' && destino === 'El Cairo')) { precio = 0; gratis = true; }   // R 10.5, 10.6
  if (a.gratisPrimerVisitante && j.extra.viajeGratisBagdad) precio = 0;
  if (j.extra.viajeZein && precio > 0) { precio = 0; gratis = true; j.extra.usaViajeZein = true; }               // Zein en apuros: un tramo gratis
  let palacio = false;
  if (palacioGratis(j, destino) && precio > 0) { precio = 0; gratis = true; palacio = true; }                       // Zubayda: palacios del Califa
  const args = { destino, precio, servicios: false, hilo: false, palacio, esclavos: pasajeEsclavos(data, e, j, destino) };
  const conDadiva = precio > 0 && tieneItem(j, 'dadivaEmir');   // Dádiva del Emir: paga este pasaje
  // Jorge (19 de noviembre): Zubayda ya no paga cualquier caravana con servicios («es demasiada ventaja»): paga como todos.
  {
    if (a.hilo) { const c = OBJ.hiloDe(j); if (!c || precio > 15) return err('Necesitas un Hilo de alfombra y un tramo de tarifa 15 o menos.'); args.hilo = true; args.precio = 0; }
    else if (a.califa) { if (!j.extra.viajeCalifa) return err('No tienes viaje gratis del Califa.'); if (destino === 'Samarcanda') return err('No a Samarcanda.'); args.precio = 0; args.califa = true; }
    if (!args.hilo && !args.califa && conDadiva) { args.dadiva = true; args.precio = 0; }
    if (!args.hilo && !args.califa && !args.dadiva && precio > 0 && !puedeDinares(j, precio + args.esclavos - devolucionSeda(e, j))) return err(`No te alcanzan los dinares (${precio + args.esclavos}).`);
    if (args.esclavos > 0 && !puedeDinares(j, (args.precio || 0) + args.esclavos)) return err(`No te alcanzan los dinares: tus esclavos de pelea pagan su pasaje (${args.esclavos}).`);
  }
  if (a.califa && !j.extra.viajeCalifa) return err('No tienes viaje gratis del Califa.');
  if (e.mods.huir?.[pid]) { /* la huida se resuelve en eventos: aquí no */ }
  if (EVE.salida(data, e, pid, args, 0)) return ok();
  return partir(data, e, pid, args);
}
const puedeDinares = (j, p) => j.dinares >= p;
// Jorge (27 de noviembre): en las caravanas cada esclavo de pelea paga su pasaje (la tarifa normal del tramo); los de carga nunca pagan.
export const pasajeEsclavos = (data, e, j, destino) => nEsclavos(j, 'esclavoPelea') * (tarifa(data, e, j, j.ciudad, destino) || 0);

export function partir(data, e, pid, args) {
  const t = e.turno, j = e.jugadores[pid];
  const origen = j.ciudad, destino = args.destino;
  { const dev = devolucionSeda(e, j);      // sale de Isfahán en el mismo turno en que llegó de Bagdad: iba de paso
    if (dev > 0) { j.dinares += dev; t.pagos[t.pagos.length - 1].precio = SEDA_PASO; log(e, `${j.nombre} solo va de paso por Isfahán: con la gran caravana de la Seda, el tramo de Bagdad a Isfahán le cuesta ${SEDA_PASO} dinares (recupera ${dev}).`, { pid }); } }
  if (args.precio > 0) { if (j.dinares < args.precio) { log(e, `${j.nombre} ya no puede pagar el viaje.`); return err('No te alcanzan los dinares.'); } j.dinares -= args.precio; }
  if (args.esclavos > 0) { j.dinares -= args.esclavos; log(e, `${j.nombre} paga ${args.esclavos} dinares de pasaje por sus esclavos de pelea.`, { pid }); }   // Jorge (27 nov): los de carga nunca pagan
  if (args.hilo) OBJ.gastarHilo(data, e, pid);
  if (args.califa) { j.extra.viajeCalifa = false; }
  if (args.dadiva) { quitarPrimero(j, 'item', 'dadivaEmir'); log(e, `${j.nombre} paga su pasaje con la Dádiva del Emir.`, { pid }); }
  if (args.palacio) { j.extra.viajePalacio = false; log(e, `${j.nombre} viaja gratis a ${destino}: el Califa la manda como entretenimiento nocturno a los palacios de sus primos.`, { pid }); }
  if (j.extra.usaViajeZein) { j.extra.viajeZein = false; j.extra.usaViajeZein = false; log(e, `${j.nombre} viaja gratis con lo que sacó de sus alhajas.`, { pid }); }
  t.tramos++; t.movio = true; (t.pagos ||= []).push({ de: origen, a: destino, precio: args.precio || 0 });
  const key = origen + '>' + destino;
  if (!e.caravanas.includes(key)) e.caravanas.push(key);                                                    // regla de la casa: primer viaje paga y crea la caravana (R 7.2)
  if (!e.caravanas.includes(destino + '>' + origen) && data.rutas.tarifas[destino + '>' + origen] !== undefined) e.caravanas.push(destino + '>' + origen);
  j.ciudad = destino;
  log(e, `${j.nombre} viaja de ${origen} a ${destino}${args.precio ? ` (${args.precio} dinares)` : ''}.`, { pid });
  if (esRutaMar(origen, destino)) viajePorMar(e, pid, 'en el viaje por mar');   // escorbuto (Jorge, 19 de noviembre); avisa con alerta roja (27 de noviembre)
  return llegada(data, e, pid, origen);
}

// Transporte propio (regla de la casa): llega en el mismo turno, sin tarifa ni caravana nueva. El caballo, el camello y la
// alfombra terminan el turno (en cuanto se resuelve la carta de Cuentos de la llegada); el burro no.
// Cartas de Ibn Hazm (M17) e Ibn Arabi (M18), Jorge (10 de noviembre): una sola vez, haces tu acción principal aunque hayas viajado en
// animal. Sin plazo; se extinguen al usarse. Caballo y camello terminan el turno: al llegar te pregunta si la usas.
const limiteMensaje = (data, e, id) => { const p = data.mensajes.mensajes.find((m) => m.id === id)?.plazoTurnos; return p == null ? null : e.ronda + p; };
const ANIMALES_VIAJE = ['caballo', 'camello', 'burro'];
// Las de permiso van a la mano como carta (se pueden vender a otro jugador en un trato, no al mercado); las demás son encargos.
function recibirMensaje(data, e, j, id) {
  const m = data.mensajes.mensajes.find((q) => q.id === id);
  if (m?.item) darItem(e, j, m.item, { msg: id }); else j.mensajes.push({ id, turnoLimite: limiteMensaje(data, e, id) });
}
export const cartaPermiso = (data, j) => j.mano.find((c) => c.tipo === 'item' && ITEMS[c.ref]?.msg) || null;
registrar('msg.permiso', (data, e, args, resp) => {
  const j = e.jugadores[args.pid], t = e.turno;
  if (!j || !t || t.pid !== args.pid) return;
  const m = cartaPermiso(data, j);
  if ((resp?.opcion ?? resp) === 'si' && m) {
    const c = data.mensajes.mensajes.find((q) => q.id === ITEMS[m.ref].msg);
    quitarCarta(j, m.uid); e.mazos.descarte.mensajes.push(c.id);
    publicarCarta(e, { ...cartaDatos(data, 'mensaje', c.id), sub: 'La usas: puedes hacer tu acción principal. La carta se extingue.' }, args.pid, [args.pid]);
    t.principal = false; t.fin = false; t.finTrasCC = false;
    log(e, `${j.nombre} usa la ${c.titulo.split(':')[0]}: hace su acción principal aunque viajó en ${args.animal}. La carta se extingue.`, { pid: args.pid });
  } else if (!t.ccActual) t.fin = true;
});
export function viajarPropio(data, e, pid, { destino, motivo, termina, consumeUid = null }) {
  const t = e.turno, j = e.jugadores[pid], origen = j.ciudad;
  if (consumeUid) quitarCarta(j, consumeUid);
  t.tramos++; t.movio = true; t.propioUsado = true; j.ciudad = destino;   // un solo viaje en transporte propio por turno (Jorge, 3 de diciembre)
  log(e, `${j.nombre} viaja de ${origen} a ${destino} en ${motivo}${termina ? ' y termina su turno' : ''}.`, { pid });
  if (motivo === 'burro' && [origen, destino].sort().join() === 'Damasco,El Cairo') hazana(data, e, pid, 'quds');
  if (termina) { t.principal = true; t.maxTramos = t.tramos; t.finTrasCC = true; }
  const r = llegada(data, e, pid, origen);
  const animal = ANIMALES_VIAJE.find((x) => motivo === x);
  if (termina && animal && cartaPermiso(data, j) && !j.eliminado && !j.perdido) {
    const c = data.mensajes.mensajes.find((q) => q.id === ITEMS[cartaPermiso(data, j).ref].msg);
    pedir(e, { tipo: 'reto', para: [pid], titulo: c.titulo, texto: `Viajaste en ${animal} y eso termina tu turno. ¿Usas la carta para hacer tu acción principal? ${c.efecto}`,
      opciones: [{ id: 'si', texto: 'Usar carta' }, { id: 'no', texto: 'Guardarla y terminar mi turno' }], porDefecto: 'no', limiteMs: 45000, cont: { fn: 'msg.permiso', args: { pid, animal } } });
    return r;
  }
  if (termina && !t.ccActual) t.fin = true;
  return r;
}
export function viajarTransporte(data, e, pid, { destino, motivo = 'transporte', turnos = 1, consumeUid = null, jorasan = false }) {
  const t = e.turno, j = e.jugadores[pid];
  if (consumeUid) quitarCarta(j, consumeUid);
  j.transito = { destino, faltan: turnos, desde: j.ciudad, jorasan };
  t.movio = true; t.principal = true; t.fin = true;
  log(e, `${j.nombre} parte hacia ${jorasan ? 'el Jorasán' : destino} (${motivo}).`, { pid });
  return ok();
}

export function llegada(data, e, pid, origen) {
  OBJ.burroFueraDeZona(data, e, pid);   // Jorge (10 de noviembre): el burro muere fuera de su zona
  if (e.jugadores[pid]?.ciudad === 'Isfahán') e.jugadores[pid].extra.isfahanTurno = e.jugadores[pid].turnos;   // Kanmakán (punto 7)
  OBJ.renovarDadosZein(e, pid);
  OBJ.cobrarAmarrados(e, pid);    // le compraron su camello amarrado: cobra al llegar
  OBJ.entregarPistaches(e, pid);  // R56: los costales de pistaches se entregan solos al llegar a Bagdad   // Zein llega a El Cairo con sus Dados del Cairo: duran 7 turnos en vez de 5 (Jorge, 19 de noviembre)
  const t = e.turno, j = e.jugadores[pid], c = ciudadDe(data, j.ciudad);
  const primera = !j.visitadas.includes(j.ciudad);
  const nadieAntes = !Object.values(e.jugadores).some((x) => x.visitadas.includes(j.ciudad));
  if (primera) j.visitadas.push(j.ciudad);
  if (j.ciudad === 'India' && !e.indiaVisitada) { e.indiaVisitada = true; log(e, `${j.nombre} llega a India: desde ahora el frasco con tinta de pulpo también se vende en Bagdad (6 dinares).`, { aviso: true }); }   // Jorge (17 de noviembre)
  if (nadieAntes && t) {
    for (const k of e.caravanas.slice()) { /* las caravanas de ida y vuelta ya existen por el primer viaje */ }
    const bagdad = data.rutas.tarifas[j.ciudad + '>Bagdad'] !== undefined;
    if (bagdad && !e.caravanas.includes(j.ciudad + '>Bagdad')) e.caravanas.push(j.ciudad + '>Bagdad');
    j.extra.viajeGratisBagdad = true;                                                                       // R 7.2: primer visitante, un viaje gratis a Bagdad
  }
  if (e.evento.actual === 'E4' && nadieAntes) j.extra.e4 = true;
  if (primera) { saladinoListo(e); if (j.ciudad === 'Magreb') mansaMusa(data, e); }
  if (t && [origen, j.ciudad].sort().join() === 'Andalucía,Magreb') hazana(data, e, pid, 'tariq');                 // cruzar el estrecho, con cualquier medio
  if (!t.llegadas.includes(j.ciudad) && j.ciudad !== j.ciudadPrevia) {                                      // R 8.2: no se ganan al volver a la ciudad que dejaste
    t.llegadas.push(j.ciudad);
    const mult = multiplicadorRonda(data, e.ronda, activos(e).length);
    let base = c.nochesLuego, bono = 0;
    if (c.nochesLlegada !== c.nochesLuego) {
      if (primera && c.nochesLlegada > c.nochesLuego) bono = c.nochesLlegada - c.nochesLuego;   // Magreb 50/5, Andalucía 40/8, Samarcanda 30/10: bono de primera visita
      else if (primera) base = c.nochesLlegada;                                                 // Jorge (8 de noviembre): Basra 5 y Bagdad 0 la primera vez; luego 25 y 20
    } else base = c.nochesLlegada;
    let n = base * mult + bono;
    if (j.npc && j.ciudad === 'Samarcanda') n = 0;                                              // Jorge (8 de noviembre): Yafar NPC no gana noches en Samarcanda
    if (e.mods.cordoba && j.ciudad === 'Andalucía') n *= 2;
    const npcSolo = j.npc && !enCiudad(e, j.ciudad, pid).some((x) => !e.jugadores[x].npc);   // regla de la casa: Yafar NPC solo cobra completo si alcanza a alguien
    if (npcSolo) n = Math.floor(n / 2);
    j.noches += n;
    log(e, `${j.nombre} gana ${n} noches en ${j.ciudad} (x${mult})${npcSolo ? ': la mitad, porque no hay ningún jugador en la ciudad' : ''}.`, { pid });
    if (e.evento.actual === 'E4' && nadieAntes) { j.noches += 20; log(e, `Peregrinación: ${j.nombre} gana 20 noches extra.`); }
  }
  RET.antesDeCobrar(data, e, pid);      // R67: primero te pagan los esclavos y luego pagas tu deuda (Jorge, 21 de noviembre)
  cobrarDeudasAlLlegar(data, e, pid);   // Jorge (21 de noviembre): al volver a la ciudad de una deuda te la cobran solos, con aviso
  PJ.alLlegar(data, e, pid, origen);
  NPC.revisarEncargo(data, e, pid);
  TES.quizaLampara(data, e, pid);
  RET.alLlegar(data, e, pid, origen);
  RET.mensajes(data, e, pid, 'llegada', { primera, origen });
  EVE.alLlegar(data, e, pid, origen, primera);
  const mazo = ['Bagdad', 'Isfahán', 'Aleppo', 'Damasco', 'Basra', 'El Cairo'].includes(j.ciudad) ? j.ciudad : c.mazoCC;
  // 3D (Jorge, 28 nov, 16:01): «la trivia solo sale por viajar a dos ciudades; si viajas solo a una no sale». Sale una, al llegar a la segunda.
  if (t && t.pid === pid) t.llegadasN = (t.llegadasN || 0) + 1;
  if (!j.npc && t && t.pid === pid && t.llegadasN === 2 && t.cc < data.config.maxCCPorTurno && !j.eliminado) robarCC(data, e, pid, mazo);
  return ok();
}

// ---------------------------------------------------------------- Cartas de Trivias (CT; Jorge, 20 de noviembre: antes «Cartas de Cuentos»)
export function robarCC(data, e, pid, ciudad) {
  const t = e.turno, m = e.mazos;
  // Regla de la casa: ninguna CC se repite en la partida hasta que hayan salido todas. Se saca del mazo de la ciudad;
  // si ya no le quedan sin salir, de cualquier otro mazo; cuando salieron todas, se rebarajan todas con las ya salidas.
  m.ccVistas ||= [];
  const nueva = (x) => x.k === 't' && !m.ccVistas.includes(x.k + x.id);   // una partida guardada podía traer cartas de mesa ('m'): ya no salen
  let origen = ciudad;
  if (!(m.cc[ciudad] || []).some(nueva)) origen = Object.keys(m.cc).find((k) => m.cc[k].some(nueva));
  if (!origen) {                                                                                             // salieron todas: mazo nuevo
    m.ccVistas = [];
    for (const k of Object.keys(m.cc)) m.cc[k] = barajar(e, m.cc[k].concat((m.descarte.cc[k] || []).splice(0)));
    origen = (m.cc[ciudad] || []).length ? ciudad : Object.keys(m.cc).find((k) => m.cc[k].length);
    if (!origen) return null;
    log(e, 'Ya salieron todas las Cartas de Trivias: se barajan de nuevo.');
  }
  const i = m.cc[origen].findIndex(nueva);
  const [c] = m.cc[origen].splice(i, 1);
  m.ccVistas.push(c.k + c.id);
  (m.descarte.cc[origen] ||= []).push(c);
  t.cc++;   // 3D (Jorge, 26 de noviembre): ya no salen las Cartas de Cuentos (R 19.7); las reemplaza el mazo de eventos de jugador
  const tipo = 'trivia';
  const datos = cartaDatos(data, tipo, c.id);
  const ent = publicarCarta(e, datos, pid);
  t.ccActual = { tipo, id: c.id, nro: ent.nro };
  return t.ccActual;
}

// R 19.7: cada mazo da su cuento de ambiente una sola vez por partida (si el mazo tiene varios, se elige uno al azar); quien lo saca lo lee y cobra 2 dinares del banco. Ni NPC ni eliminados cobran.
function cobrarMahr(e, j) {
  const m = j.extra.mahrPend; if (!m) return; j.extra.mahrPend = null;
  j.dinares += m.monto; log(e, `${j.nombre} recibe su mahr (dote) de su esposo: +${m.monto} dinares.`, { pid: j.id });
}
function cobrarCuento(e, j) {
  const c = j.extra.cuentoPend; if (!c) return; j.extra.cuentoPend = null;
  j.dinares += c.monto; log(e, `${j.nombre} recibe ${c.monto} dinares del banco por leer «${c.titulo}».`, { pid: j.id });
}
export function sacarCuento(data, e, pid, clave) {
  const j = e.jugadores[pid];
  e.cuentosSacados ||= [];
  if (!j || j.eliminado || j.npc || e.cuentosSacados.includes(clave)) return null;
  const grupo = data.cuentos.cuentos.filter((x) => x.clave === clave);               // varios cuentos por mazo: uno al azar por partida
  if (!grupo.length) return null;
  const c = grupo.length > 1 ? grupo[Math.floor(rnd(e) * grupo.length)] : grupo[0];
  e.cuentosSacados.push(clave);
  const ent = publicarCarta(e, cartaDatos(data, 'cuento', c.id), pid);
  if (j.extra.cuentoPend) cobrarCuento(e, j);                                        // no se pierde un cuento anterior sin cerrar
  j.extra.cuentoPend = { monto: c.premio, nro: ent.nro, t: e.ahora, titulo: c.titulo };   // se cobra al cerrar la carta
  log(e, `${j.nombre} lee en voz alta «${c.titulo}».`, { pid });
  return ent;
}

export const CRP_RUYAN = 5;
// Quedan en la cola más dados de la pelea que va en la mesa (entre fichas: pelea; contra un NPC con monito: peleaNPC). El choque de armas
// sale tras el último dado de SU pelea aunque detrás vengan dados de otra (Jorge, 1 de diciembre: Zanj y el esposo de Zein).
// Hay quien (conectado y con cliente que avisa lo leído) no ha cerrado una carta que salió antes que estos dados. Tope de 5 minutos por
// carta (por si un cliente nunca avisa); el minuto de cartasSinCerrar (npc.js) se quedaba corto con varias cartas en fila.
const ESPERA_CARTA_DADOS_MS = 300000;
// Tope del turno de Yafar NPC (Jorge, 3 de diciembre: «como máximo 90 segundos»): a lo más 20 s esperando a que cierres tus cartas antes
// de empezar, y sus propios dados dejan de esperar a las cartas 40 s después de que empezó a jugar (luego solo ruedan, 3 s cada fila).
export const ESPERA_INICIO_NPC_MS = 20000, ESPERA_DADOS_NPC_MS = 40000;
const dadosYafarNPC = (e, d) => String(d?.motivo || '').startsWith('npc:Yafar');
function cartaAntesDeDados(e, d, ids = humanosVivos(e)) {
  return ids.some((id) => {
    const j = e.jugadores[id]; if (!j || j.npc) return false;
    const hasta = j.extra?.leidoHasta; if (j.conectado !== true || hasta == null) return false;
    return (e.historial || []).some((h) => h.nro > hasta && h.nro < d.id && (!h.para || h.para.includes(id)) && e.ahora - h.t < ESPERA_CARTA_DADOS_MS);
  });
}
export const mismaPeleaEnCola = (e) => { const d = e.dados; if (!d) return false; const k = d.pelea ? 'pelea' : d.peleaNPC ? 'peleaNPC' : null; return !!k && (e.colaDados || []).some((x) => x?.[k] === d[k]); };
export const RODAR_NPC_MS = 3000;   // lo que tarda en rodar cada fila de dados en la mesa 3D (Dados.jsx, RUEDA_3D_MS)
export const dadosDeNPC = (e, d) => !!(d && d.motivo === 'npc:Yafar' && !d.alerta);   // ingreso, movimiento, decisión y CC de Yafar NPC (las peleas sí tienen ventana)
function responderCC(data, e, pid, a) {
  const t = e.turno;
  if (!t || t.pid !== pid || !t.ccActual || t.ccActual.tipo !== 'trivia') return err('No hay trivia pendiente.');
  const tr = data.trivias.trivias.find((x) => x.id === t.ccActual.id);
  if (!(a.opcion >= 0 && a.opcion < tr.opciones.length)) return err('Opción inválida.');
  const j = e.jugadores[pid];
  let acierto = a.opcion === tr.correcta, nota = tr.nota;
  // Ruyán (Jorge, 8 de noviembre): tiene 5 cartas de respuestas; si falla una trivia, se gasta una y cuenta como correcta.
  if (!acierto && j.pj === '5' && (j.extra.crp ?? CRP_RUYAN) > 0) {
    j.extra.crp = (j.extra.crp ?? CRP_RUYAN) - 1; acierto = true;
    nota = `Tu carta de respuestas te corrigió: cuenta como correcta (te quedan ${j.extra.crp}).${tr.nota ? ' ' + tr.nota : ''}`;
    log(e, `${j.nombre} usa una de sus cartas de respuestas para corregir la trivia (le quedan ${j.extra.crp}).`, { pid });
  }
  const ent = e.historial.find((h) => h.nro === t.ccActual.nro);
  if (ent) ent.resuelto = { elegida: a.opcion, correcta: tr.correcta, acierto, nota };      // CRP: la respuesta se publica SOLO ahora
  if (acierto) { j.dinares += tr.premio; t.ccBien++; }
  log(e, `${j.nombre} ${acierto ? 'acierta la trivia (+' + tr.premio + ' dinares)' : 'falla la trivia'}.`, { pid });
  t.ccActual = null; if (ent) e.ultimaCarta = ent.nro;
  if (t.finTrasCC) t.fin = true;                                                                             // llegó en caballo, camello o alfombra
  EJ.trasTrivia(e, j, acierto);                                                                              // EJ46: la trivia que sopló Ruyán
  if (acierto) RET.mensajes(data, e, pid, 'cc', { n: t.ccBien });
  RET.tras(data, e, pid, 'cc', { acierto });
  return ok();
}

// ---------------------------------------------------------------- fin de turno
export const CALLE_NOCHES = 5;   // dormir en la calle por no tener para el alojamiento (Jorge, 27 de noviembre)
function terminarTurno(data, e, pid) {
  const t = e.turno, j = e.jugadores[pid];
  if (e.fase !== 'juego' || !t || t.pid !== pid) return err('No es tu turno.');
  if (t.fase === 'ingreso') return err('Primero tira el dado de ingreso.');
  if (t.ccActual) return err('Resuelve primero la Carta de Trivias (o sáltala).');
  RET.mensajes(data, e, pid, 'finTurno', {});
  // Alojamiento (Jorge, 27 de noviembre): «si terminas tu turno pagas el alojamiento de esa ciudad», aunque acabes de llegar.
  // Antes solo pagaba quien terminaba donde había empezado.
  if (!j.perdido && !j.transito && !t.omitido && !t.sinAlojamiento) {                                        // R 6.2 fase 5 / 8.2: alojamiento
    if (j.pj === '2' && j.ciudad === 'Andalucía') log(e, `${j.nombre} no paga alojamiento en Andalucía.`, { pid });   // Jorge (19 de noviembre)
    else if (!t.primerTurnoBagdad || j.ciudad !== 'Bagdad') {
      const c = ciudadDe(data, j.ciudad); let costo = c.alojamiento * (j.pj === 'B' ? 2 : 1);
      if (e.mods.alojDoble?.includes(j.ciudad)) costo = c.alojamiento * 2 * (j.pj === 'B' ? 2 : 1);
      if (j.ciudad === 'El Cairo' && e.mods.niloAloj) costo = c.alojamiento * 2 * (j.pj === 'B' ? 2 : 1);   // inundación del Nilo: el doble
      const conSopa = costo > 0 && j.mano.some((x) => x.tipo === 'objeto' && x.ref === 'OB22') ? Math.ceil(costo / 2) : costo;
      if (costo > 0 && j.dinares < conSopa) {                                // Jorge (27 de noviembre): sin dinares duermes en la calle y pierdes 5 noches, aunque quedes en negativo
        j.noches -= CALLE_NOCHES;
        log(e, `${j.nombre} no tiene para el alojamiento de ${j.ciudad} (${conSopa} dinares): duerme en la calle y pierde ${CALLE_NOCHES} noches.`, { pid });
        info(e, pid, 'Duermes en la calle', `No te alcanza para el alojamiento de ${j.ciudad} (${conSopa} dinares): duermes en la calle y pierdes ${CALLE_NOCHES} noches.`);
      } else {
        costo = OBJ.sopa(data, e, pid, costo);
        pagar(data, e, pid, costo); t.alojPagado = costo;
        log(e, `${j.nombre} paga ${costo} dinares de alojamiento en ${j.ciudad}.`, { pid });
      }
    }
  }
  for (const m of j.mensajes.filter((x) => x.turnoLimite != null && e.ronda > x.turnoLimite)) { e.mazos.descarte.mensajes.push(m.id); j.mensajes = j.mensajes.filter((x) => x !== m); log(e, `${j.nombre} deja caducar un mensaje.`); }
  j.ciudadPrevia = t.movio ? t.ciudadInicio : j.ciudadPrevia;
  RET.finTurno(data, e, pid);
  t.fin = true;
  return ok();
}

// ---------------------------------------------------------------- sin dinares (Jorge, 18 de noviembre)
// Si no tienes dinares (cero o deuda) ni nada que se pueda vender (literalmente nada, por ejemplo porque te asaltaron), puedes
// ponerte al servicio del Emir de la ciudad:
// · En Bagdad, Estambul, El Cairo y Andalucía, cuando ya pasaste un turno entero en cero: te quedas dos turnos (este, que termina
//   aquí, y el siguiente, que pierdes) y al iniciar el tercero recibes la carta «Dádiva del Emir» (paga tu pasaje a una ciudad
//   conectada) y 5 dinares.
// · En las demás ciudades solo recibes 2 dinares, sin esperar un turno.
// En los dos casos se gasta tu acción principal y termina tu turno; mientras sirves no pagas alojamiento.
export const EMIR = { ciudades: ['Bagdad', 'Estambul', 'El Cairo', 'Andalucía'], dinares: 5, jornal: 2 };
const NO_SE_VENDE = /^(No se vende|Nadie la compra|Carta especial|El Firmán no se vende|El banco no lo compra)/;
export const algoQueVender = (data, e, pid) => e.jugadores[pid].mano.some((c) => { const d = OBJ.dondeVender(data, e, pid, c); return !!d && !NO_SE_VENDE.test(d); });
function motivoSinDinares(data, e, pid) {
  const j = e.jugadores[pid], t = e.turno;
  if (j.dinares > 0) return 'Solo si no tienes dinares.';
  if (algoQueVender(data, e, pid)) return 'Todavía tienes algo que se puede vender.';
  if (j.extra.emir) return 'Ya estás al servicio del Emir.';
  if (EMIR.ciudades.includes(j.ciudad) && !(j.extra.enCero >= 1)) return 'Tiene que pasar un turno entero sin dinares: podrás hacerlo en tu siguiente turno.';
  if (!puedePrincipal(t)) return 'Ya usaste tu acción principal en este turno.';
  return null;
}
function opcionSinDinares(data, e, pid) {
  const j = e.jugadores[pid], t = e.turno;
  if (!t || j.npc || j.transito || j.perdido || j.dinares > 0 || algoQueVender(data, e, pid)) return null;
  const emir = EMIR.ciudades.includes(j.ciudad);
  return { k: 'reto', id: 'EMIR', sub: 'sinDinares', boton: 'Aceptar',
    titulo: `Ponerse al servicio del Emir de ${j.ciudad}${emir ? '' : ` (${EMIR.jornal} dinares)`}`,
    texto: emir ? `No tienes dinares ni nada que vender. Sirves al Emir dos turnos: este, que termina aquí, y el siguiente, que pierdes. Al iniciar el tercero recibes la carta «Dádiva del Emir», que paga tu pasaje a una ciudad conectada (la que elijas), y ${EMIR.dinares} dinares. Mientras sirves no pagas alojamiento.`
      : `No tienes dinares ni nada que vender. Recibes ${EMIR.jornal} dinares: se gasta tu acción principal y termina tu turno. Este turno no pagas alojamiento.`,
    premio: emir ? `Dádiva del Emir y ${EMIR.dinares} dinares` : `${EMIR.jornal} dinares`, bloqueado: motivoSinDinares(data, e, pid) || undefined };
}
function sinDinares(data, e, pid) {
  const j = e.jugadores[pid], t = e.turno;
  if (e.fase !== 'juego' || !t || t.pid !== pid) return err('No es tu turno.');
  if (t.fase === 'ingreso') return err('Primero tira el dado de ingreso.');
  if (t.ccActual) return err('Resuelve primero la Carta de Trivias.');
  if (j.transito || j.perdido || t.fin || t.omitido) return err('No puedes ahora.');
  const m = motivoSinDinares(data, e, pid); if (m) return err(m);
  t.principal = true; t.sinAlojamiento = true; t.fin = true;
  if (EMIR.ciudades.includes(j.ciudad)) {
    j.extra.emir = { ciudad: j.ciudad, entrega: j.turnos + 2 }; j.pierdeTurno = (j.pierdeTurno || 0) + 1;
    log(e, `${j.nombre}, sin un dinar, se pone al servicio del Emir de ${j.ciudad}: pierde este turno y el siguiente, y después recibirá su dádiva.`, { pid, aviso: true });
    info(e, pid, 'Al servicio del Emir', `Sirves al Emir de ${j.ciudad}: tu turno termina aquí y pierdes el siguiente. Al iniciar el tercero recibirás la carta «Dádiva del Emir» y ${EMIR.dinares} dinares.`);
  } else {
    j.dinares += EMIR.jornal;
    log(e, `${j.nombre}, sin un dinar, se pone al servicio del Emir de ${j.ciudad} y recibe ${EMIR.jornal} dinares: termina su turno.`, { pid });
    info(e, pid, 'Al servicio del Emir', `Sirves al Emir de ${j.ciudad} y recibes ${EMIR.jornal} dinares. Tu turno termina aquí.`);
  }
  return ok();
}
export function turnoEmir(data, e, pid) {
  const j = e.jugadores[pid], s = j.extra.emir;
  if (!s) return;
  if (j.ciudad !== s.ciudad) { j.extra.emir = null; log(e, `${j.nombre} ya no está en ${s.ciudad}: se queda sin la dádiva del Emir.`, { pid }); return; }   // si un evento lo sacó de la ciudad
  if (j.turnos < s.entrega) { log(e, `${j.nombre} sigue al servicio del Emir de ${s.ciudad}: pierde este turno.`, { pid }); return; }
  j.extra.emir = null;
  darItem(e, j, 'dadivaEmir'); j.dinares += EMIR.dinares;
  publicarCarta(e, { ...itemDatos(data, 'dadivaEmir'), sub: `El Emir de ${j.ciudad} premia tu servicio: recibes esta carta y ${EMIR.dinares} dinares` }, pid, [pid]);
  log(e, `${j.nombre} recibe la Dádiva del Emir de ${j.ciudad} y ${EMIR.dinares} dinares.`, { pid, aviso: true });
}

// ---------------------------------------------------------------- tratos entre jugadores (R 8.6, 15.2)
// Cartas que cada jugador de tu ciudad puede intercambiar (para pedírselas en un trato). El libro de Ibn Hazm no se intercambia.
function comerciables(data, e, pid) {
  const j = e.jugadores[pid], r = {};
  if (!j || j.transito) return r;
  for (const k of Object.values(e.jugadores)) {
    if (k.id === pid || k.npc || k.eliminado || !k.pj || k.transito || k.ciudad !== j.ciudad) continue;
    r[k.id] = listaComerciable(k).map((c, i) => ({ i, titulo: datosMano(data, e, c)?.titulo || 'carta' }));   // por posición: los uid ajenos no viajan
  }
  return r;
}
const listaComerciable = (k) => k.mano.filter((c) => (c.tipo !== 'especial' || c.ref === 'F1') && c.ref !== 'libroIbnHazm');
// Un lado del trato tal como lo ve pid: sus propias cartas por uid; las ajenas, por posición en la lista de comerciables.
function ladoVisto(e, pid, duenoId, x) {
  if (duenoId === pid) return x;
  const lista = listaComerciable(e.jugadores[duenoId]);
  const { objetos, ...resto } = x;
  return { ...resto, objetos: [], idx: (objetos || []).map((u) => lista.findIndex((c) => c.uid === u)).filter((i) => i >= 0) };
}
const nombreRef = (data, ref) => objDe(data, ref)?.nombre || itemDatos(data, ref)?.titulo || ref;
// Regla de la casa: los tratos se proponen y responden en cualquier momento (sea o no tu turno), salvo en medio de una pelea
// o de una decisión propia; solo entre jugadores de la misma ciudad.
function tratoOcupado(e, ids) {
  const P = e.pelea; if (P && ids.some((x) => [P.atk, P.def, P.ayudante].includes(x))) return 'Esperen a que termine la pelea.';
  if (e.pend && ids.some((x) => e.pend.para.includes(x) && !e.pend.resp[x])) return 'Primero hay que responder la decisión pendiente.';
  return null;
}
function proponerTrato(data, e, pid, a) {
  const j = e.jugadores[pid], k = e.jugadores[a.con];
  if (!k || k.id === pid || k.eliminado || k.npc) return err('Destinatario inválido.');
  if (e.fase !== 'juego') return err('La partida no está en juego.');
  { const o = tratoOcupado(e, [pid, a.con]); if (o) return err(o); }
  if (j.ciudad !== k.ciudad || j.transito || k.transito) return err('Deben estar en la misma ciudad (R 8.6).');
  if (e.mods.sinComercio?.[pid] || e.mods.sinComercio?.[a.con] || j.extra.sinComercioHasta >= e.ronda || k.extra.sinComercioHasta >= e.ronda) return err('Nadie quiere comerciar con esa persona (difamación).');
  const esHazm = (de, us) => (us || []).some((u) => de.mano.some((c) => c.uid === u && c.ref === 'libroIbnHazm'));
  if (esHazm(j, a.ofrece?.objetos) || esHazm(k, a.pide?.objetos)) return err('El libro de Ibn Hazm solo se vende en la biblioteca de Bagdad: no se puede regalar ni vender a otro jugador.');
  // Cada lado puede combinar dinares, noches y cartas. Lo que se pide se nombra por tipo (la mano ajena es secreta).
  const val = (x, de) => {
    const lista = listaComerciable(de);
    const porIdx = (x?.idx || []).map((i) => lista[Math.floor(i)]?.uid).filter(Boolean);
    const objetos = [...new Set([...(x?.objetos || []), ...porIdx])].filter((u) => de.mano.some((c) => c.uid === u && c.tipo !== 'especial' || c.uid === u && c.ref === 'F1'));
    const refs = (x?.refs || []).filter((r) => typeof r === 'string' && r !== 'libroIbnHazm').slice(0, 6);
    const nombres = [...objetos.map((u) => datosMano(data, e, de.mano.find((c) => c.uid === u))?.titulo || 'carta'), ...refs.map((r) => nombreRef(data, r))];
    return { dinares: Math.min(500, Math.max(0, Math.floor(x?.dinares || 0))), noches: Math.min(900, Math.max(0, Math.floor(x?.noches || 0))), objetos, refs, nombres };
  };
  const ofrece = val(a.ofrece, j), pide = val(a.pide, k);
  if ((ofrece.dinares > 0 && ofrece.dinares > j.dinares) || (ofrece.noches > 0 && ofrece.noches > j.noches)) return err('No tienes todo lo que ofreces.');   // con noches o dinares en negativo se puede tratar sin ofrecerlos
  if (!ofrece.dinares && !ofrece.noches && !ofrece.nombres.length && !pide.dinares && !pide.noches && !pide.nombres.length) return err('El trato está vacío.');
  const id = 'tr' + (++e.seq);
  e.tratos[id] = { id, de: pid, con: a.con, ofrece, pide, t: e.ahora, contra: !!a.contra };
  return ok();
}
function responderTrato(data, e, pid, a) {
  const tr = e.tratos[a.id];
  if (!tr || tr.con !== pid) return err('Ese trato ya no está pendiente (ya se cerró, se rechazó o se canceló).');
  delete e.tratos[a.id];
  if (!a.ok) { log(e, `${e.jugadores[pid].nombre} rechaza el trato de ${e.jugadores[tr.de]?.nombre}${a.contra ? ' y le hace una contraoferta' : ''}.`, { pid: tr.de }); return ok(); }
  const A = e.jugadores[tr.de], B = e.jugadores[tr.con];
  if (A.eliminado || B.eliminado) return err('El trato ya no es posible.');
  { const o = tratoOcupado(e, [A.id, B.id]); if (o) { e.tratos[a.id] = tr; return err(o); } }
  if (A.ciudad !== B.ciudad) return err('Ya no están en la misma ciudad.');
  tr.ofrece.noches ||= 0; tr.pide.noches ||= 0; tr.ofrece.refs ||= []; tr.pide.refs ||= [];
  // solo se revisa lo que de verdad se entrega: con dinares o noches en negativo puedes tratar si no los ofreces (Jorge, 19 de noviembre)
  if ((tr.ofrece.dinares > 0 && A.dinares < tr.ofrece.dinares) || (tr.pide.dinares > 0 && B.dinares < tr.pide.dinares)) return err('Faltan dinares para el trato.');
  if ((tr.ofrece.noches > 0 && A.noches < tr.ofrece.noches) || (tr.pide.noches > 0 && B.noches < tr.pide.noches)) return err('Faltan noches para el trato.');
  // lo pedido por tipo: la primera carta de ese tipo de cada mano
  const elegir = (de, refs, ya) => { const r = []; for (const ref of refs) { const c = de.mano.find((x) => x.ref === ref && x.tipo !== 'especial' && !ya.includes(x.uid) && !r.includes(x.uid)); if (!c) return { falta: ref }; r.push(c.uid); } return { uids: r }; };
  const eA = elegir(A, tr.ofrece.refs, tr.ofrece.objetos), eB = elegir(B, tr.pide.refs, tr.pide.objetos);
  if (eA.falta) return err(`${A.nombre} no tiene «${nombreRef(data, eA.falta)}».`);
  if (eB.falta) return err(`${B.nombre} no tiene «${nombreRef(data, eB.falta)}»: no puede aceptar este trato.`);
  tr.ofrece.objetos = [...tr.ofrece.objetos, ...eA.uids]; tr.pide.objetos = [...tr.pide.objetos, ...eB.uids];
  if (!tr.ofrece.objetos.every((u) => A.mano.some((c) => c.uid === u)) || !tr.pide.objetos.every((u) => B.mano.some((c) => c.uid === u))) return err('Faltan objetos.');
  A.noches += tr.pide.noches - tr.ofrece.noches; B.noches += tr.ofrece.noches - tr.pide.noches;
  const sinImp = e.mods.feria || A.ciudad === 'Bagdad';
  const tasa = A.ciudad === 'Samarcanda' ? 50 : data.config.impuestoVentaPct;
  // casa (R 8.4): quien vende paga al banco el impuesto sobre el precio en dinares que cobra
  const imp = (de, din) => (sinImp || din <= 0 ? 0 : Math.floor(din * tasa / 100));
  const impA = tr.pide.objetos.length || tr.ofrece.objetos.length ? imp(A, tr.pide.dinares) : 0, impB = tr.ofrece.objetos.length || tr.pide.objetos.length ? imp(B, tr.ofrece.dinares) : 0;
  A.dinares += tr.pide.dinares - impA - tr.ofrece.dinares; B.dinares += tr.ofrece.dinares - impB - tr.pide.dinares;
  const mover = (de, a2, uids) => { for (const u of uids) { const c = quitarCarta(de, u); if (c) { c.priv = true; if (['caballo', 'burro', 'camello', 'caballoMongol'].includes(c.ref)) c.extra = { ...(c.extra || {}), usados: 0 }; a2.mano.push(c); } } };   // lo que pasa por un trato ya no es público; un animal llega con toda su vida (Jorge, 10 de noviembre)   // lo que pasa por un trato ya no es público
  const movA = tr.ofrece.objetos.map((u) => A.mano.find((c) => c.uid === u)).filter(Boolean), movB = tr.pide.objetos.map((u) => B.mano.find((c) => c.uid === u)).filter(Boolean);
  mover(A, B, tr.ofrece.objetos); mover(B, A, tr.pide.objetos);
  for (const c of movA) apurosZein(e, A, c.ref); for (const c of movB) apurosZein(e, B, c.ref);   // Zein vendió sus Dados del Cairo
  recortarMano(data, e, A.id); recortarMano(data, e, B.id);
  if (e.mods.feria && e.mods.feriaVentas !== false) { if (movA.length) A.dinares += 5; if (movB.length) B.dinares += 5; }     // E12: +5 del banco a quien vende un objeto
  // Jorge (28 de noviembre): vender esclavas abisinias entre jugadores da 50 noches más a los dos, por cada esclava vendida
  { const esE = (c) => c.tipo === 'item' && c.ref === 'esclava', nA = movA.filter(esE).length, nB = movB.filter(esE).length;
    const extra = nochesTratoEsclavas(nA, nB, tr.ofrece.dinares, tr.pide.dinares);
    if (extra) {
      const n = extra / ESCLAVAS.nochesTrato; A.noches += extra; B.noches += extra;
      const t = `Por la venta de ${n > 1 ? `${n} esclavas abisinias` : 'una esclava abisinia'}, ${A.nombre} y ${B.nombre} ganan ${extra} noches cada uno.`;
      log(e, t, { aviso: true });
      (e.anuncios ||= []).push({ id: ++e.seq, t: e.ahora, para: [A.id, B.id].filter((x) => !e.jugadores[x].npc), texto: `✨ ${t}`, tono: 'ok' });
    } }
  // Un trato cerrado invalida cualquier otra propuesta pendiente entre los dos (sus condiciones ya no valen).
  for (const id of Object.keys(e.tratos)) { const x = e.tratos[id]; if ((x.de === A.id && x.con === B.id) || (x.de === B.id && x.con === A.id)) delete e.tratos[id]; }
  log(e, `${A.nombre} y ${B.nombre} cierran un trato.`);
  RET.mensajes(data, e, A.id, 'trato', { dio: movA, recibio: movB, con: B.id });
  RET.mensajes(data, e, B.id, 'trato', { dio: movB, recibio: movA, con: A.id });
  RET.tras(data, e, A.id, 'trato', { movA, movB, con: B.id });
  return ok();
}

// ---------------------------------------------------------------- anfitrión / banco
function hostDar(e, a) {
  const j = e.jugadores[a.pid]; if (!j) return err('Jugador inexistente.');
  j.dinares += Math.floor(a.dinares || 0); j.noches += Math.floor(a.noches || 0);
  log(e, `El banco da a ${j.nombre} ${a.dinares || 0} dinares y ${a.noches || 0} noches.`); return ok();
}
function hostCorregir(e, a) {
  const j = e.jugadores[a.pid]; if (!j) return err('Jugador inexistente.');
  if (['dinares', 'noches', 'escondido', 'buscado'].includes(a.campo)) j[a.campo] = Math.max(0, Math.floor(a.valor));
  else if (['herido', 'perdido', 'destreza'].includes(a.campo)) j[a.campo] = !!a.valor;
  else if (a.campo === 'ciudad') { if (!ciudadDe({ ciudades: { ciudades: [] } }, 'x') && false) return err('x'); j.ciudad = String(a.valor); }
  else return err('Campo no corregible.');
  log(e, `El banco corrige ${a.campo} de ${j.nombre}.`); return ok();
}
function hostRepartir(data, e, a) {
  const j = e.jugadores[a.pid]; if (!j) return err('Jugador inexistente.');
  if (a.mazo === 'objeto') {
    if (!(e.stock[a.id] > 0)) return err('Sin existencias.');
    sacarExistencia(e, a.id, j.ciudad); j.mano.push({ uid: uid(e), tipo: 'objeto', ref: a.id });
    publicarCarta(e, cartaDatos(data, 'objeto', a.id), a.pid, [a.pid]); recortarMano(data, e, a.pid);
  } else if (a.mazo === 'botin') {
    const c = OBJ.robarBotinPublico(data, e, a.pid); if (!c) return err('El Botín está vacío.');
  } else if (a.mazo === 'mensaje') {
    const id = robar(e, 'mensajes'); if (!id) return err('No quedan mensajes: cada uno sale una sola vez por partida.');
    recibirMensaje(data, e, j, id); publicarCarta(e, cartaDatos(data, 'mensaje', id), a.pid, [a.pid]);
  } else return err('Mazo no repartible.');
  log(e, `El banco reparte una carta a ${j.nombre}.`); return ok();
}
function hostBarajar(e, a) {
  if (!e.mazos) return err('No hay mazos.');
  const m = a.mazo;
  // Regla de la casa: barajar reordena solo las cartas que quedan; las ya salidas no vuelven (al agotarse, el mazo se rebaraja solo).
  if (['eventos', 'historicos', 'botin', 'ifrit'].includes(m)) { barajar(e, e.mazos[m]); }
  else if (m === 'mensajes') { barajar(e, e.mazos.mensajes); }
  else if (m === 'cc') { for (const k of Object.keys(e.mazos.cc)) barajar(e, e.mazos.cc[k]); }   // reordena las que quedan; las ya salidas no vuelven
  else return err('Mazo inválido.');
  log(e, `El banco baraja el mazo ${m}.`); return ok();
}
function hostRevelar(data, e, a) {
  const tipo = a.mazo; if (!['evento', 'historico'].includes(tipo)) return err('Mazo inválido.');
  const id = robar(e, tipo === 'evento' ? 'eventos' : 'historicos'); if (!id) return err('Mazo vacío.');
  e.mazos.descarte[tipo === 'evento' ? 'eventos' : 'historicos'].push(id);
  publicarCarta(e, cartaDatos(data, tipo, id), null); return ok();
}

// ---------------------------------------------------------------- acciones disponibles para el jugador (guía para la interfaz y para los bots)
export function acciones(data, e, pid) {
  const t = e.turno, j = e.jugadores[pid];
  if (!j || e.fase !== 'juego' || !t || t.pid !== pid || e.pend || j.eliminado) return [];
  if (t.fase === 'ingreso') return [{ k: 'tirarDados', titulo: 'Tirar el dado de ingreso' }];
  const r = [];
  if (t.ccActual) r.push({ k: 'cc', titulo: 'Resolver la Carta de Trivias' });
  if (!t.omitido) for (const pd of RET.opcionesPagoDeuda(e, j)) r.push(pd);
  if (!t.omitido && !t.fin) for (const x of RET.opcionesR67(e, j)) r.push(x);   // R67: comprar esclavos en Basra   // las deudas con una ciudad se pagan cuando quieras (Jorge, 21 de noviembre)
  if (t.fin || t.omitido) { r.push({ k: 'terminarTurno', titulo: 'Terminar el turno' }); return r; }
  if (j.perdido) { if (tieneItem(j, 'alfombra')) r.push({ k: 'tesoro', sub: 'alfombra', titulo: 'Salir del Jorasán en tu alfombra mágica (sin dados)' }); for (const x of TES.opcionesMapaJorasan(data, e, pid)) r.push(x); r.push({ k: 'tesoro', sub: 'salir', titulo: 'Intentar salir del Jorasán', bloqueado: j.extra.salioJuntosRonda === e.ronda ? 'Ya intentaste salir esta ronda junto con otro jugador.' : (t.principal ? 'Ya usaste tu acción principal en este turno.' : undefined) }); for (const c of TES.compañerosJorasan(e, pid)) r.push({ k: 'tesoro', sub: 'juntos', con: c, titulo: `Salir juntos del Jorasán con ${e.jugadores[c].nombre}`, texto: 'Cada uno tira su dado de rumbo y basta con que uno saque par; el genio y los ghul les tocan a los dos.', bloqueado: t.principal ? 'Ya usaste tu acción principal en este turno.' : undefined }); r.push({ k: 'terminarTurno', titulo: 'Terminar el turno' }); return r; }
  if (!t.ccActual && t.tramos < tramosMax(data, t, j) && !j.transito) {
    const destinos = motivoNoSalir(e, j) ? [] : Object.keys(data.rutas.tarifas).filter((k) => k.startsWith(j.ciudad + '>')).map((k) => k.split('>')[1])
      .filter((d) => tarifa(data, e, j, j.ciudad, d) !== null && !(d === 'Bagdad' && j.extra.noBagdad > j.turnos) && !(j.herido && esRutaMar(j.ciudad, d)));   // herido no te embarcas
    for (const d of destinos) r.push({ k: 'viajar', destino: d, precio: (j.extra.viajeZein || tieneItem(j, 'dadivaEmir') || palacioGratis(j, d) ? 0 : tarifaTurno(data, e, j, d)) + pasajeEsclavos(data, e, j, d) });   // sin preguntar por los cítricos (Jorge, 27 de noviembre)
  }
  if (!t.principal && !t.ccActual) {
    const objetivos = activos(e).filter((x) => x !== pid && e.jugadores[x].ciudad === j.ciudad && !e.jugadores[x].transito);
    const conEsc = nEsclavos(j, 'esclavoPelea') > 0;
    for (const tipo of ['robo', 'matar', 'duelo']) {
      const vs = objetivos.map((x) => [x, validarAtaque(data, e, pid, { tipo, objetivo: x })]);
      // Jorge (30 de noviembre): con esclavo de pelea eliges en Acciones si peleas tú o lo mandas a él. modos[x] = el motivo por el que
      // no se puede de cada forma contra x (null = sí se puede); el ataque sale si alguna de las dos sirve contra alguien.
      const ve = conEsc ? Object.fromEntries(objetivos.map((x) => [x, validarAtaque(data, e, pid, { tipo, objetivo: x, esclavo: true })])) : {};
      const ob = vs.filter(([x, v]) => v.ok || ve[x]?.ok).map(([x]) => x);
      const modos = conEsc ? Object.fromEntries(vs.map(([x, v]) => [x, { yo: v.ok ? null : v.error, esclavo: ve[x].ok ? null : ve[x].error }])) : undefined;
      if (ob.length) r.push({ k: 'atacar', tipo, objetivos: ob, modos });
      // Jorge (28 nov, «¿por qué no puedo retar a muerte a Yafar?»): si nadie de aquí puede ser atacado así, la acción sale apagada con el motivo
      else if (vs.length) r.push({ k: 'atacar', tipo, objetivos: vs.map(([x]) => x), bloqueado: vs[0][1].error || 'Ahora no puedes.' });
    }
    for (const x of RET.disponibles(data, e, pid)) r.push(x);
    for (const x of TES.disponibles(data, e, pid)) r.push(x);
    for (const x of NPC.disponibles(data, e, pid)) r.push(x);
    for (const x of PJ.disponibles(data, e, pid)) r.push(x);
  } else if (!t.ccActual) for (const x of RET.disponibles(data, e, pid)) r.push(x);   // con la acción principal usada, los retos se ven apagados con su motivo (Jorge, 11 de noviembre)
  { const x = opcionSinDinares(data, e, pid); if (x) r.push(x); }
  for (const x of OBJ.disponibles(data, e, pid)) r.push(x);
  for (const x of OBJ.opcionesLazo(data, e, pid)) r.push(x);   // amarrar o recuperar el camello
  for (const x of ESC.opciones(data, e, pid)) r.push(x);   // dejar, tomar, amarrar o recuperar esclavos (Jorge, 27 de noviembre)
  for (const x of TES.opcionesMapaJorasan(data, e, pid)) r.push(x);   // en Yemen: mandar el mapa del Jorasán con los piratas
  if (j.pj === 'B' && j.ciudad === 'Bagdad' && firmanDeYafar(j)) r.push({ k: 'venderFirmanYafar', titulo: `Vender tu Firmán al Califa (${ventaFirmanYafar(e)} dinares)`, texto: 'Queda a la venta como un Firmán normal y ya no pagas su costo por turno.' });
  r.push({ k: 'terminarTurno', titulo: 'Terminar el turno' });
  return r;
}

// ---------------------------------------------------------------- vista filtrada por jugador (PRIVACIDAD en el servidor)
const manoPublica = (j) => j.mano.reduce((m, c) => { m[c.tipo] = (m[c.tipo] || 0) + 1; return m; }, {});   // casa: el NÚMERO de cartas por tipo es público

function datosMano(data, e, c) {
  if (c.tipo === 'especial') { const s = data.objetos.especiales.find((x) => x.id === c.ref); return { id: c.ref, deck: 'especial', titulo: s.nombre, sub: 'Carta especial', texto: c.ref === 'F1' ? 'Permite portar y usar arco y jambiya en Bagdad, desafiar y robar allí (R 15.3).' : c.ref === 'K1' ? '+2 a tus dados en cualquier pelea y no te pueden desafiar a duelo (R 15.5). Dura 2 turnos tuyos; pasar por Isfahán lo renueva por otros 2. Se disuelve al acabarse o al pelear si no has pasado por Isfahán en tus últimos 2 turnos.' + (e.jugadores[c.extra?.dueno] ? ` Le quedan ${OBJ.turnosKanmakan(e.jugadores[c.extra.dueno], c)} turno(s) después del actual.` : '') : s.nombre, arte: s.arte, ref: s.refReglamento }; }
  if (c.tipo === 'item') {
    const d = itemDatos(data, c.ref, c.extra || {});
    if (d && esLibro(c)) { d.valor = valorLibro(data, e, c); d.texto += ` Valor actual: ${d.valor} dinares.`; }
    if (d && c.ref === 'vino') { d.valor = valorVino(c, e); d.texto += ` Valor actual: ${d.valor} dinares.`; }
    // Dados: su texto en la mano dice cuántos turnos les quedan. Los Dados del Cairo ya traen en su texto cuánto duran (y lo de Zein en El Cairo), así que no se repite (Jorge, 21 de noviembre).
    // Jorge (21 de noviembre): nada de «el actual (o el próximo)», que se contradecía: si es el turno de su dueño cuenta este turno; si no, desde su próximo turno.
    if (d && OBJ.DADOS_CADUCAN.includes(c.ref) && e.jugadores[c.extra?.dueno]) { const n = OBJ.turnosDados(e, e.jugadores[c.extra.dueno], c); const suTurno = e.turno?.pid === c.extra.dueno; const quedan = n > 1 ? `les quedan ${n}${c.ref === 'dadosCairo' ? ' turnos de su dueño' : ''}, ${suTurno ? 'contando este turno' : 'a partir de su próximo turno'}` : suTurno ? 'este es su último turno' : 'su próximo turno es el último'; d.texto += c.ref === 'dadosCairo' ? ` Ahora ${quedan}.` : ` Duran ${OBJ.duracionDados(c)} turnos de su dueño: ${quedan}.`; }
    if (d && OBJ.animalDe(data, c.ref)) { const n = OBJ.turnosAnimal(data, c); d.vida = n; d.texto += n ? ` Le quedan ${n} turno${n === 1 ? '' : 's'} de vida.` : ' Es su último turno: muere al terminar.'; }
    return d;
  }
  if (c.tipo === 'ifrit') return cartaDatos(data, 'ifrit', c.ref);
  const d = cartaDatos(data, c.tipo, c.ref);
  if (c.tipo === 'objeto' && d?.duracion === '2 usos') d.texto += ` ${c.usos ? 'Le queda 1 uso.' : 'Le quedan 2 usos.'}`;   // sopa del mesón, ganzúa
  if (c.tipo === 'objeto' && c.ref === 'OB04' && d) { const f = c.extra?.flechazos || 0; d.texto += ` Flechazos: ${f} de 3.`; if (f) d.titulo += ` (flechazos: ${f} de 3)`; }   // escudo de cuero: lo ven su dueño y los demás (Jorge, 12 de noviembre)
  return d;
}

// ---------------------------------------------------------------- mensajes privados entre jugadores (Jorge, 7 de noviembre)
// Tres frases fijas: «Iré a [ciudad]», «Quiero venderte [carta mía]» y «Quiero comprarte [carta pública suya]». Solo los ve el destinatario.
// Pública = lo que la mesa vio entrar a su mano (marca «pub»: compras, premios, armas de inicio…); no lo que llegó por un trato o un robo, ni el mapa
// del escondite, ni la jambiya escondida.
export const CIUDADES_CHAT = ['Bagdad', 'Damasco', 'Aleppo', 'Basra', 'Estambul', 'Yemen', 'El Cairo', 'Isfahán', 'Samarcanda', 'India', 'Magreb', 'Andalucía'];
const esPublica = (j, c) => !!c.pub && !c.priv && !(c.tipo === 'item' && c.ref === 'mapa' && c.extra?.tesoro === 'jugador') && !jambiyaEscondida(j, c);
const tituloCarta = (data, e, c) => datosMano(data, e, c)?.titulo || c.ref;
// Respuestas a «Quiero venderte» (Jorge, 7 de noviembre): sarcástica, sincera o interesada.
export const RESPUESTAS_VENTA = { sarcastica: '¡Qué bueno! Bien por ti.', sincera: '¿Necesitas ayuda?', interesada: 'Sí, pero lleva buena morralla.' };
function chat(data, e, pid, a) {
  if (e.fase !== 'juego') return err('El chat es durante la partida.');
  if (a.tipo === 'responder') {
    const m = (e.chat || []).find((x) => x.id === a.a && x.para === pid && x.tipo === 'vender');
    if (!m) return err('Ese mensaje no es para ti.');
    if (m.respondido) return err('Ya respondiste ese mensaje.');
    if (!RESPUESTAS_VENTA[a.resp]) return err('Respuesta desconocida.');
    m.respondido = a.resp;
    e.chat.push({ id: ++e.seq, de: pid, para: m.de, tipo: 'respuesta', texto: RESPUESTAS_VENTA[a.resp], resp: a.resp, a: m.id, t: e.ahora });
    return ok();
  }
  const yo = e.jugadores[pid], otro = e.jugadores[a.para];
  if (!otro || otro.npc || a.para === pid || otro.eliminado || yo.eliminado) return err('Elige a otro jugador.');
  let texto;
  if (a.tipo === 'ire') { if (!CIUDADES_CHAT.includes(a.ciudad)) return err('Elige una ciudad.'); texto = `Iré a ${a.ciudad}.`; }
  else if (a.tipo === 'vender') { const c = yo.mano.find((x) => x.uid === a.uid); if (!c) return err('Esa carta no es tuya.'); texto = `Quiero venderte: ${tituloCarta(data, e, c)}.`; }
  else if (a.tipo === 'comprar') { const c = otro.mano.find((x) => x.uid === a.uid); if (!c || !esPublica(otro, c)) return err('Solo puedes pedir lo que se sabe que tiene.'); texto = `Quiero comprarte: ${tituloCarta(data, e, c)}.`; }
  else return err('Mensaje desconocido.');
  (e.chat ||= []).push({ id: ++e.seq, de: pid, para: a.para, tipo: a.tipo, texto, t: e.ahora });
  if (e.chat.length > 200) e.chat.splice(0, e.chat.length - 200);
  return ok();
}

export function vista(data, e, pid) {
  const yo = e.jugadores[pid];
  const jugadores = {};
  for (const id of Object.keys(e.jugadores)) {
    const j = e.jugadores[id];
    jugadores[id] = { id, nombre: j.nombre, pj: j.pj, listo: j.listo, conectado: j.conectado, dinares: j.dinares, noches: j.noches, ciudad: j.ciudad, herido: j.herido, malHerido: !!(j.herido && j.malHerido), perdido: j.perdido, npc: !!j.npc,
      buscado: j.buscado, eliminado: j.eliminado, destreza: j.destreza, destrezaJambiya: !!j.extra?.destrezaJambiya, entrenado: Object.keys(j.extra?.entrenado || {}).filter((k) => j.extra.entrenado[k]), arcoMaximo: !!j.extra?.arcoMaximo, idiomas: j.extra?.idiomas || [], polimata: !!j.extra?.polimata, estudiando: j.extra?.estudio ? { idioma: j.extra.estudio.idioma, hasta: j.extra.estudio.hasta - j.turnos } : null, forjando: !!j.extra?.forja, conEmir: j.extra?.emir?.ciudad || null, nMano: manoPublica(j), tieneMensaje: j.mensajes.length > 0, nMensajes: j.mensajes.length, transito: j.transito ? { faltan: j.transito.faltan } : null,
      kanmakan: !!tieneEsp(j, 'K1'), retosHechos: j.retosHechos.length, bajoTecho: !!j.extra.bajoTecho, escondido: id === pid ? j.escondido : undefined, hazanas: hazanasEstado(data, e, j), buscadoE7: e.evento?.buscadoE7 === id, sacado: !!j.sacado, tarde: !!j.tarde, buscadoInfo: textoBuscado(data, e, j) || null,
      buscadoClave: j.buscado > 0 || e.evento?.buscadoE7 === id ? `${j.extra.buscadoMotivo?.ronda ?? ''}-${j.extra.buscadoMotivo?.tipo ?? ''}-${e.evento?.buscadoE7 === id ? 'E7' + e.ronda : ''}` : null };
  }
  const t = e.turno && { pid: e.turno.pid, fase: e.turno.fase, tramos: e.turno.tramos, huidas: e.turno.huidas || 0, movio: e.turno.movio, cc: e.turno.cc, ciudadInicio: e.turno.ciudadInicio, principal: e.turno.principal, heridoAhora: !!e.turno.heridoAhora, fin: !!e.turno.fin,
    ccActual: e.turno.ccActual ? { tipo: e.turno.ccActual.tipo, nro: e.turno.ccActual.nro, descartada: e.turno.ccActual.descartada ?? null } : null };
  const historial = e.historial.filter((h) => !h.para || h.para.includes(pid)).slice(-120).map((h) => {
    const { resuelto, ...resto } = h;
    return h.deck === 'trivia' && !resuelto ? resto : h;                      // sin 'resuelto' = sin respuesta
  });
  const esAnf = e.host === pid;
  const p = e.pend;
  const ver = p && (!p.privado || p.para.includes(pid));                     // los avisos privados (Masrur, contratos) no viajan a los demás
  const pend = p && { id: p.id, tipo: p.tipo, titulo: ver ? p.titulo : 'Decisión privada', texto: ver ? p.texto : '', nota: ver ? p.nota : undefined, modo: p.modo, para: p.para, min: p.min, max: p.max, t0: p.t0, limiteMs: p.limiteMs ?? e.opciones?.limitePendMs ?? 90000,
    opciones: p.para.includes(pid) ? p.opciones : [], respondiste: !!p.resp[pid], faltan: p.para.filter((x) => !p.resp[x]), mia: p.para.includes(pid),
    subasta: p.tipo === 'subasta' ? { mejor: Math.max(0, ...Object.values(p.resp).map((r) => Number(r.numero ?? r.opcion ?? 0))), pujas: Object.values(p.resp).filter((r) => Number(r.numero ?? r.opcion) > 0).length, minimo: p.cont?.args?.min } : undefined };
  return {
    v: e.v, codigo: e.codigo, yo: pid, fase: e.fase, ronda: e.ronda, ahora: e.ahora, host: e.host, soyHost: esAnf, hostConectado: e.jugadores[e.host]?.conectado ?? false,
    armasCiudades: e.fase === 'juego' ? Object.fromEntries(data.ciudades.ciudades.map((c) => [c.id, OBJ.armasEnCiudad(data, e, c.id)])) : null, armasBagdad: !!e.mods?.armasBagdad,   // ficha de ciudad (Jorge, 12 de noviembre)
    quedanCiudades: e.fase === 'juego' ? Object.fromEntries(data.ciudades.ciudades.map((c) => [c.id, OBJ.quedanEnCiudad(data, e, c.id)])) : null,   // lo que se quedó en cada ciudad: animales, esclavos y esclavas (Jorge, 28 de noviembre)
    orden: e.orden, mult: e.ronda ? multiplicadorRonda(data, e.ronda, e.orden.length) : 1, jugadores, turno: t, turnoMesa: REA.turnoEnMesa(e), dados: e.dados, enCola: (e.colaDados || []).length, enColaPelea: mismaPeleaEnCola(e), anuncios: (e.anuncios || []).filter((x) => x.para.includes(pid)).map(({ id, t, texto, tono, propio }) => ({ id, t, texto, tono, ...(propio ? { propio: true } : {}) })), ultimaCarta: e.ultimaCarta, historial, log: e.log.slice(-80).map(({ t: tt, texto, pid: p2, n, saldo }) => ({ t: tt, texto, pid: p2, n, saldo: saldo ? 1 : undefined })),
    votoReinicio: vistaVoto(e, pid), votoLaud: PJ.vistaVotoLaud(e, pid), partidaN: e.partidaN || 1, puedeUnirse: puedeUnirse(e), cuenta: e.cuentaInicio ? Math.max(0, Math.ceil((e.cuentaInicio - e.ahora) / 1000)) : null, faltaInicio: e.fase === 'lobby' ? faltaParaIniciar(e) : [], esperarMas: !!e.esperarMas,
    mansaGenerosa: mansaGenerosaActiva(e) ? { quedan: e.mansaGenerosa.hasta - e.ronda + 1, carta: cartaEspecial(data, 'S2') } : null,
    sabiduria: e.sabiduria && e.ronda <= e.sabiduria.hasta ? { quedan: e.sabiduria.hasta - e.ronda + 1, carta: cartaDatos(data, 'historico', 'H8') } : null,
    eventoCarta: e.evento?.actual ? cartaDatos(data, 'evento', e.evento.actual) : null,   // la carta de la ficha de arriba (Jorge, 28 de noviembre: BUG1)
    quemadas: Object.entries(e.cerradas || {}).filter(([, v]) => v === 'cruzada').map(([c]) => c),   // flamas en el mapa durante la Cruzada (Jorge, 19 de noviembre)
    leidoHasta: e.jugadores[pid]?.extra?.leidoHasta ?? null,   // hasta qué carta cerró este jugador (consecuencias después de cerrar)
    chat: (e.chat || []).filter((m) => m.para === pid || m.de === pid).slice(-40),
    publicas: e.fase === 'juego' ? Object.fromEntries(Object.values(e.jugadores).filter((j) => j.id !== pid && !j.npc && !j.eliminado).map((j) => [j.id, j.mano.filter((c) => esPublica(j, c)).map((c) => ({ uid: c.uid, titulo: tituloCarta(data, e, c) }))])) : {},
    miMano: yo ? yo.mano.map((c) => ({ uid: c.uid, titulo: tituloCarta(data, e, c) })) : [],
    sacablesSala: e.fase === 'lobby' && esAnf ? Object.values(e.jugadores).filter((j) => !j.npc && j.id !== pid && j.conectado === false && e.ahora - (j.desconectadoEn ?? e.ahora) >= SACAR_SALA_MS).map((j) => j.id) : [],
    espera: (() => { const x = esperaDado(e); return x ? { ...x, sacable: sacable(e, x) } : null; })(), puedoSacar: puedeNPC(e, pid) && sacable(e) && esperaDado(e)?.pid !== pid, sinJugadores: e.fase === 'juego' && humanosVivos(e).length > 0 && !enJuegoHumanos(e).length,
    noSalir: yo && e.fase === 'juego' && e.turno?.pid === pid && e.turno.fase !== 'ingreso' && !e.turno.fin ? motivoNoSalir(e, yo) : null, jambiyaOculta: !!yo && tieneItem(yo, 'jambiya') && !jambiyaALaMano(yo),
    caravanas: e.caravanas, ganadores: e.ganadores, derrota: e.derrota, finUltimo: !!e.finUltimo, puedeVolver: puedeVolver(e) && (esHost(e, pid) || (e.ganadores || []).includes(pid)), trasFin: !!e.trasFin, puedoGanarYa: puedeGanarYa(data, e, pid), victoriaYafar: e.victoriaYafar || null, carreras: (e.carrerasActivas || []).map((c) => ({ id: c.id, ciudad: c.ciudad, prog: c.prog, premio: premioCarrera(c.ciudad), carta: cartaDatos(data, 'evento', c.id) })), sinCaravanasBagdad: e.sinCaravanasBagdad, evento: e.evento, mods: publicMods(e), solitario: e.solitario, cajaAbierta: !!e.cajaAbierta, opciones: { dificultad: e.opciones.dificultad, dificultadAsesinos: e.opciones.dificultadAsesinos || 'facil', sinYafar: !!e.opciones.sinYafar },
    pend, acciones: acciones(data, e, pid),
    mano: yo ? yo.mano.map((c) => ({ ...c, oculta: jambiyaEscondida(yo, c) || undefined, paraEsclavo: (c.tipo === 'item' && c.ref === 'alfanje' && esclavosDePelea(yo).some((x) => !x.extra?.alfanje)) || undefined, conAlfanje: (c.ref === 'esclavoPelea' && !!c.extra?.alfanje) || undefined, datos: datosMano(data, e, c), venta: OBJ.estimarVenta(data, e, pid, c), donde: [yo.perdido && c.tipo !== 'especial' ? OBJ.MSJ_PERDIDO_VENDER : OBJ.dondeVender(data, e, pid, c), RET.sirvePara(data, c)].filter(Boolean).join(' ') })) : [],
    tienda: OBJ.tienda(data, e, pid),
    misiones: yo ? RET.misionesVista(data, e, pid) : [], entrenando: yo ? RET.entrenamientosVista(e, pid) : [], retosHechos: yo ? yo.retosHechos : [], encargo: yo?.extra?.encargoAsesinos ? { tipo: yo.extra.encargoAsesinos.tipo, ciudad: yo.extra.encargoAsesinos.ciudad, hasta: yo.extra.encargoAsesinos.hasta } : null,
    mensajes: yo ? yo.mensajes.map((m) => ({ ...m, carta: cartaDatos(data, 'mensaje', m.id) })) : [],
    tratos: Object.values(e.tratos).filter((x) => x.de === pid || x.con === pid).map((x) => ({ ...x, ofrece: ladoVisto(e, pid, x.de, x.ofrece), pide: ladoVisto(e, pid, x.con, x.pide) })),
    comerciables: yo ? comerciables(data, e, pid) : {},
    asesinos: { actuaron: e.asesinos.actuaron }, kanmakan: { dueno: e.kanmakan.dueno, usada: e.kanmakan.usada }, firmanesLibres: e.firmanes,
    host_info: esAnf ? { pinHost: e.pinHost, stock: e.stock, mazos: { eventos: e.mazos?.eventos.length, historicos: e.mazos?.historicos.length, mensajes: e.mazos?.mensajes.length, botin: e.mazos?.botin.length, ifrit: e.mazos?.ifrit.length } } : undefined,
    stockPublico: e.stock,
    e3d: vista3d(data, e),   // capa 3D: armas a la vista, animales, último medio de viaje y pelea en curso
  };
}
const publicMods = (e) => { const { sinIngreso, varado, huir, ...r } = e.mods || {}; return r; };

// ---------------------------------------------------------------- terminar y empezar otra partida (regla de la casa del juego en línea)
// El banco lo propone en cualquier momento; votan los jugadores humanos conectados y basta la mayoría (más de la mitad).
// Al terminar la partida de forma normal, el banco empieza la nueva sin votación. La partida anterior se guarda en datos/.
export const VOTO_REINICIO_MS = 60000;
// Bug del 23 de noviembre: el sacado no vota (está fuera hasta que vuelva) y el banco conectado vota aunque no tenga personaje.
const votantes = (e) => Object.keys(e.jugadores).filter((id) => { const j = e.jugadores[id]; return !j.npc && !j.sacado && j.conectado !== false && (j.pj && !j.tarde ? e.orden.includes(id) : id === e.host); });
function proponerReinicio(data, e, pid) {
  if (e.fase === 'lobby') return err('La partida todavía no empieza.');
  if (e.fase === 'fin') return reiniciar(data, e);
  if (e.votoReinicio) return err('Ya hay una votación en curso.');
  e.votoReinicio = { por: pid, t0: e.ahora, limiteMs: VOTO_REINICIO_MS, votos: { [pid]: true } };
  log(e, `${e.jugadores[pid].nombre} (banco) propone terminar esta partida y empezar otra desde cero: voten sí o no.`, { aviso: true });
  return revisarVoto(data, e);
}
function votarReinicio(data, e, pid, a) {
  const v = e.votoReinicio;
  if (!v) return err('No hay ninguna votación en curso.');
  if (!votantes(e).includes(pid)) return err('No participas en esta votación.');
  v.votos[pid] = !!a.si;
  return revisarVoto(data, e);
}
// Jorge (25 de noviembre, solo en el 3D): «TODOS los jugadores que puedan votar deben votar y hasta el final de la votación se cuentan
// los votos y se desarrollan las consecuencias». Se cierra cuando ya votaron todos o se acaba el minuto (quien no votó cuenta como no).
function revisarVoto(data, e, vencido = false) {
  const v = e.votoReinicio; if (!v) return ok();
  const vs = votantes(e), si = vs.filter((id) => v.votos[id] === true).length, no = vs.filter((id) => v.votos[id] === false).length;
  if (!vencido && si + no < vs.length) return ok();                // faltan votos y todavía hay tiempo
  e.votoReinicio = null;
  if (si * 2 > vs.length) { log(e, `La mayoría aceptó (${si} de ${vs.length}): termina la partida y empieza otra desde cero.`, { aviso: true }); return reiniciar(data, e); }
  log(e, `No hubo mayoría para empezar de nuevo (${si} sí, ${no} no): la partida sigue.`, { aviso: true });
  return ok();
}
// «Que se calle Jamil» (personajes.js lleva la votación): si lo callan, aquí se le termina el turno.
function cerrarVotoLaud(data, e, vencido = false) {
  const v = e.votoLaud; if (!v) return false;
  const res = PJ.revisarVotoLaud(e, vencido);
  if (res === 'callado' && e.turno?.pid === v.pid) { const r = terminarTurno(data, e, v.pid); if (!r.ok && e.turno?.pid === v.pid) e.turno.callado = true; }
  return !e.votoLaud;
}
function vistaVoto(e, pid) {
  const v = e.votoReinicio; if (!v) return null;
  const vs = votantes(e);
  return { por: v.por, t0: v.t0, limiteMs: v.limiteMs, total: vs.length, si: vs.filter((id) => v.votos[id] === true).length, no: vs.filter((id) => v.votos[id] === false).length, votas: vs.includes(pid), miVoto: v.votos[pid] ?? null };
}
// Sala nueva con los mismos jugadores humanos (personaje elegido y «listo»), el mismo banco y las mismas opciones; los nuevos pueden unirse.
function reiniciar(data, e) {
  const archivo = serializar(e);
  const viejo = e.jugadores, humanos = e.orden.filter((id) => viejo[id] && !viejo[id].npc);
  const n = nuevoJuego(data, { codigo: e.codigo, semilla: (e.semilla ^ e.ahora) & 0x7fffffff, ahora: e.ahora, opciones: { ...e.opciones } });
  Object.assign(n, { seq: e.seq, logN: e.logN, host: e.host, bancoFijo: true, pinHost: e.pinHost, partidaN: (e.partidaN || 1) + 1, archivoPendiente: archivo });
  for (const id of humanos) {
    const o = viejo[id], j = nuevoJugador(n, id, o.nombre, o.token);
    Object.assign(j, { pj: o.pj, listo: !!o.pj, conectado: o.conectado, extra: o.extra?.clienteWeb ? { clienteWeb: true } : {} });
    n.jugadores[id] = j; n.orden.push(id);
  }
  for (const k of Object.keys(e)) delete e[k];
  Object.assign(e, n);
  log(e, `Partida nueva (${e.partidaN}): pueden cambiar de personaje y entrar jugadores nuevos; el banco la inicia cuando todos estén listos.`, { aviso: true });
  return ok();
}

// ---------------------------------------------------------------- reloj del servidor (cada segundo)
export function tick(data, e, ahora = Date.now()) {
  const antes = saldos(e);
  try { return tick0(data, e, ahora); } finally { anotarSaldos(e, antes, data); }
}
function tick0(data, e, ahora) {
  e.ahora = ahora;
  RET.marcarAccion(e);
  let cambio = false;
  if (e.turno?.fase === 'ingreso' && (e.pend || e.dados)) e.turno.t0 = ahora;   // los 60 segundos cuentan desde que puede tirar
  const sac = sacable(e); if (sac !== !!e.avisoSacar) { e.avisoSacar = sac; cambio = true; }
  for (const j of Object.values(e.jugadores)) if (j.extra?.cuentoPend && ahora - j.extra.cuentoPend.t > 90000) { cobrarCuento(e, j); cambio = true; }   // si nunca cierra la carta, cobra igual
  for (const j of Object.values(e.jugadores)) if (EJ.pendienteVencido(j, ahora)) { EJ.resolver(data, e, j.id); cambio = true; }   // el evento de jugador, igual
  for (const j of Object.values(e.jugadores)) if (j.extra?.mahrPend && ahora - j.extra.mahrPend.t > 90000) { cobrarMahr(e, j); cambio = true; }   // el mahr de Zein, igual
  for (const j of Object.values(e.jugadores)) if (j.extra?.harenPend && ahora - j.extra.harenPend.t > 90000) { PJ.cobrarHaren(e, j); cambio = true; }   // la noche de Zubayda en el harén, igual
  if (e.fase === 'lobby') {
    if (!e.esperarDecidido) { const v = enSala(e).filter((j) => j.pj && j.listo).length <= 1; if (v !== !!e.esperarMas) { e.esperarMas = v; cambio = true; } }
    for (const j of Object.values(e.jugadores)) if (j.conectado === false && j.desconectadoEn != null && !j.avisoSacarSala && ahora - j.desconectadoEn >= SACAR_SALA_MS) { j.avisoSacarSala = true; cambio = true; }
    const antes = e.cuentaInicio ? Math.ceil((e.cuentaInicio - ahora) / 1000) : null;
    if (!salaLista(e)) { if (e.cuentaInicio) { e.cuentaInicio = null; cambio = true; } }
    else if (!e.cuentaInicio) { e.cuentaInicio = ahora + CUENTA_INICIO_MS; cambio = true; }
    else if (ahora >= e.cuentaInicio) { e.cuentaInicio = null; iniciar(data, e); cambio = true; }
    else if (antes !== e.ultimaCuenta) { e.ultimaCuenta = antes; cambio = true; }
  }
  // Jorge (1 de diciembre): «Yafar peleó con el esposo de Zein pero no vi la animación». Los dados que lanza un NPC (Yafar NPC, el esposo
  // de Zein) salen ya lanzados y su reloj corría mientras aún leías la carta que los explica (la Ira del cornudo): a los 30 s se cerraban
  // sin haberse visto. Mientras alguien conectado tenga sin cerrar una carta anterior a estos dados, su reloj no corre.
  // Jorge (3 de diciembre, R29): «no deja continuar». Ese congelamiento movía t0, y cerrarDados exige 1.9 s desde t0: si el servidor creía
  // que quedaba una carta sin cerrar (la tuya o la de otro), «Los dados siguen rodando» salía para siempre. Ahora la espera va aparte
  // (tEspera) y solo detiene el autocierre; t0 sigue siendo cuando se lanzaron.
  // Yafar NPC (Jorge, 3 de diciembre: «como máximo 90 segundos»): sus dados dejan de esperar a las cartas ESPERA_DADOS_NPC_MS después de que empezó.
  if (e.dados && e.dados.lanzado && !(dadosYafarNPC(e, e.dados) && ahora - (e.npcT0 ?? 0) >= ESPERA_DADOS_NPC_MS) && cartaAntesDeDados(e, e.dados)) e.dados.tEspera = ahora;
  const relojDados = e.dados ? Math.max(e.dados.t0 || 0, e.dados.tEspera || 0) : 0;
  if (e.dados && e.dados.lanzado && ahora - relojDados > AUTOCIERRE_DADOS_MS) { siguienteDados(e); cambio = true; }
  // Jorge (8 de noviembre): las tiradas de Yafar NPC no tienen ventana de resultado: se ven rodar y, al terminar, siguen las consecuencias.
  else if (e.dados && e.dados.lanzado && dadosDeNPC(e, e.dados) && ahora - relojDados > RODAR_NPC_MS * Math.max(1, e.dados.grupos?.length || 1) + 400) { siguienteDados(e); cambio = true; }
  if (e.votoReinicio) { const v0 = e.votoReinicio; revisarVoto(data, e, ahora - v0.t0 > v0.limiteMs); if (e.votoReinicio !== v0) cambio = true; }   // también se cierra si quien faltaba se fue
  if (e.votoLaud && cerrarVotoLaud(data, e, ahora - e.votoLaud.t0 >= e.votoLaud.limiteMs)) cambio = true;
  if (e.fase === 'juego') {
    if (e.pend && e.dados) e.pend.t0 = ahora;                     // el plazo de una decisión empieza cuando se cierran los dados
    // Jorge (3 de diciembre): «salió la carta de Rebelión Zanj [...] no me salió la consecuencia, que es pagar algo o irme». La ventana
    // «Huye de Iraq o aguanta» no sale hasta que cierras las cartas de la ronda, pero su plazo de 90 s corría desde que salió la carta:
    // mientras leías, el servidor elegía solo «Aguantar» sin que vieras nada. Ahora el plazo de una decisión no corre mientras quien
    // debe decidir tenga sin cerrar una carta anterior a ella (igual que los dados).
    else if (e.pend && cartaAntesDeDados(e, e.pend, e.pend.para)) e.pend.t0 = ahora;
    else if (e.pend && vencerPend(data, e, ahora)) cambio = true;
    const antes = e.turno?.pid + ':' + e.ronda + ':' + (e.pend?.id || '') + ':' + e.fase;
    avanzar(data, e);
    if (antes !== e.turno?.pid + ':' + e.ronda + ':' + (e.pend?.id || '') + ':' + e.fase) cambio = true;
  }
  return cambio;
}

// ---------------------------------------------------------------- persistencia (R guardado automático)
export function serializar(e) { return JSON.stringify(e); }
export function restaurar(txt) { return migrar(JSON.parse(txt)); }
export function migrar(e) {
  if ((e.v || 1) >= VERSION_ESTADO) return e;
  e.v = VERSION_ESTADO;
  e.colaDados ||= []; e.colaPend ||= []; e.pend ||= null; e.pelea ||= null; e.mods ||= {}; e.opciones ||= { dificultad: 'normal', rapido: false };
  e.participantes ??= Object.values(e.jugadores).filter((j) => j.pj).length; e.carreras ||= {}; e.carrerasActivas ||= [];
  e.asesinos ||= { actuaron: false, contrato: null }; e.firmanes ??= 3; e.kanmakan ||= { dueno: null, usada: false }; e.tesoros ||= {}; e.derrota ||= null;
  if (e.mazos) { e.mazos.botin ||= []; e.mazos.ifrit ||= []; e.mazos.descarte.botin ||= []; e.mazos.descarte.ifrit ||= []; }
  for (const j of Object.values(e.jugadores)) { j.misiones ||= []; j.destreza ??= false; j.turnos ??= 0; j.transito ??= null; j.ventajaCombate ??= 0; j.extra ||= {}; j.retosHechos ||= []; j.mensajes ||= j.mensaje ? [j.mensaje] : []; delete j.mensaje; }
  return e;
}

// ---------------------------------------------------------------- enlaces para los demás módulos
HOOK.nuevoJugador = nuevoJugador; HOOK.partir = partir; HOOK.llegada = llegada; HOOK.siguienteTurno = (data, e) => siguienteTurno(data, e, e.turno ? e.turno.idx : -1); HOOK.viajarTransporte = viajarTransporte; HOOK.viajarPropio = viajarPropio; HOOK.robarCC = robarCC; HOOK.sacarCuento = sacarCuento;
// R37 da su carta en el momento; cuenta como la de ese turno: al terminarlo ya no sale otra (como el 26 de noviembre)
HOOK.sacarEJ = (data, e, pid) => { const c = EJ.alDormir(data, e, pid); if (c && e.turno?.pid === pid) e.turno.ejSacada = true; return c; };
HOOK.darMensaje = darMensaje; HOOK.avanzar = avanzar; HOOK.multiplicador = multiplicadorRonda; HOOK.sacarCuento = sacarCuento;
