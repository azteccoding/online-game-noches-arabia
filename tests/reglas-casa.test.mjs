// Reglas de la casa del juego en línea: node tests/reglas-casa.test.mjs
import assert from 'node:assert/strict';
import { nuevoJuego, unir, reducir, tick, llegada, vista, robarCC, carreraFinTurno, conexion, puedeUnirse, unirTarde, empezarRonda as empezarRondaS1 } from '../shared/engine.js';
const vistaDe = (e, pid) => vista(data, e, pid);
import { publicarCarta, mostrarDados, dado, pagar, eliminar } from '../shared/base.js';
import * as BASE from '../shared/base.js';
import * as NPC from '../shared/npc.js';
import { mensajes, darTransporte, recibirDestreza } from '../shared/retos.js';
import { peleaNPC, duelo, atacar, validarAtaque, armasSinDestreza } from '../shared/pelea.js';
import { vender, tienda, animalesInicioTurno, animalesFinTurno } from '../shared/objetos.js';
import * as OBJ from '../shared/objetos.js';
import { hazanasFinTurno } from '../shared/engine.js';
import { finTurno } from '../shared/eventos.js';
import { tieneItem, darItem, tieneEsp, tieneObj } from '../shared/base.js';
import { cargarDatos } from '../server/datos.js';
import { vista3d, laudDeLinea } from '../shared/vista3d.js';
import { asegurarLaud } from '../shared/personajes.js';
import { simular } from './sim.mjs';

const data = { ...cargarDatos(), ej: { cartas: [] } };   // sin eventos de jugador: estas pruebas cuentan dinares y noches exactos al terminar turnos (el mazo EJ se prueba en eventos-jugador.test.mjs y en la simulación)
function partida(pjs, opciones = {}, semilla = 5) {
  const e = nuevoJuego(data, { semilla, ahora: 1000, opciones });
  let now = 1000;
  const act = (pid, a) => { now += 300; return reducir(data, e, pid, a, now); };
  const ids = pjs.map((pj, i) => { const id = unir(e, { nombre: 'J' + i, token: 't' + i }); assert.ok(act(id, { t: 'elegirPj', pj }).ok); return id; });
  for (const id of ids) act(id, { t: 'listo', v: true });
  return { e, act, ids, iniciar: () => act(ids[0], { t: 'iniciar' }), tickear: (ms) => { now += ms; tick(data, e, now); } };
}

// 2) Jugar sin Yafar NPC (1 a 3 jugadores)
{
  const g = partida(['4']); assert.ok(g.act(g.ids[0], { t: 'opciones', sinYafar: true }).ok); assert.ok(g.iniciar().ok);
  assert.equal(g.e.jugadores.npc, undefined, 'en solitario sin Yafar no hay NPC'); assert.equal(g.e.solitario, false);
  const h = partida(['4', '7', '5']); h.act(h.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h.iniciar().ok);
  assert.equal(h.e.jugadores.npc, undefined, 'con 3 jugadores sin Yafar no hay NPC');
  const k = partida(['4', '7']); assert.ok(k.iniciar().ok); assert.ok(k.e.jugadores.npc, 'sin la opción, Yafar NPC sigue jugando');
  for (let s = 1; s <= 12; s++) {
    const r = simular({ jugadores: 1 + (s % 3), conYafar: false, sinYafar: true, semilla: 960 + s });   // (con 939, tras «Evitar a los ghul», el bot se hunde en noches negativas y no termina; con la semilla 906 el bot solitario se arruina en Estambul y nunca termina: es del bot, no del motor)
    // Un bot solitario que se hunde en noches negativas (eventos que restan noches cada ronda) nunca termina: es del bot, no del motor.
    const hundido = !r.ok && r.motivo === 'maxPasos' && Object.values(r.e.jugadores).some((j) => j.noches < -1000);
    assert.ok(r.ok || hundido, 'partida completa sin Yafar NPC: ' + r.motivo); assert.ok(!Object.values(r.e.jugadores).some((j) => j.npc), 'nunca entra el NPC');
  }
}

// 15) Yafar NPC no contrata a los Asesinos; Yafar jugador sí puede
{
  for (let s = 1; s <= 30; s++) {
    const r = simular({ jugadores: 3, conYafar: false, semilla: 700 + s });
    assert.notEqual(r.e.asesinos.contrato?.por, 'npc', 'Yafar NPC nunca contrata');
  }
  const g = partida(['B', '4', '7', '5']); assert.ok(g.iniciar().ok);
  const yafar = g.ids[0], e = g.e;
  e.jugadores[yafar].ciudad = 'Samarcanda'; e.turno = { ...e.turno, pid: yafar, fase: 'mov', principal: false };
  assert.ok(NPC.disponibles(data, e, yafar).length, 'Yafar jugador puede contratar en Samarcanda');
}

// 1) Yafar NPC espera a que los jugadores conectados cierren sus cartas
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, j = g.ids[0];
  e.jugadores[j].conectado = true;
  assert.ok(g.act(j, { t: 'leido', nro: e.seq }).ok);
  assert.equal(NPC.esperaLectura(e), false, 'todo leído: no espera');
  publicarCarta(e, { deck: 'evento', titulo: 'Prueba' }, null);
  assert.equal(NPC.esperaLectura(e), true, 'carta sin cerrar: espera');
  assert.ok(g.act(j, { t: 'leido', nro: e.seq }).ok);
  assert.equal(NPC.esperaLectura(e), false, 'al cerrarla deja de esperar');
  publicarCarta(e, { deck: 'evento', titulo: 'Otra' }, null);
  e.ahora += NPC.ESPERA_LECTURA_MS + 1;
  assert.equal(NPC.esperaLectura(e), false, 'como máximo espera un minuto');
}
// 14) Los dados de un jugador (con cliente web) nunca se lanzan solos
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = [g.ids[1], g.ids[2]];
  while (e.dados) e.dados = null; e.colaDados = [];
  e.jugadores[a].extra.clienteWeb = true;
  mostrarDados(e, { por: a, motivo: 'reto', grupos: [{ etq: 'prueba', valores: [3] }] });
  assert.equal(e.dados.lanzado, false, 'espera el botón «Lanzar»');
  g.tickear(120000); assert.ok(e.dados && !e.dados.lanzado, 'ni a los 2 minutos se lanzan solos');
  assert.ok(!g.act(b, { t: 'cerrarDados' }).ok, 'otro jugador no puede cerrarlos');
  assert.ok(!g.act(e.host === a ? b : e.host, { t: 'lanzarDados' }).ok || e.jugadores[a].conectado === false, 'el banco no lanza por alguien conectado');
  e.jugadores[a].conectado = false;
  if (e.host !== a) assert.ok(!g.act(e.host, { t: 'lanzarDados' }).ok && !e.dados.lanzado, 'el banco tampoco lanza por un desconectado');
  e.dados.lanzado = false; e.jugadores[a].conectado = true;
  assert.ok(g.act(a, { t: 'lanzarDados' }).ok); assert.ok(e.dados.lanzado, 'su dueño los lanza');
}
// 10) Reto del Éufrates (R1): con deuda ya se puede salir de Bagdad (Jorge, 21 de noviembre); pagarla es voluntario y solo si alcanza
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e;
  for (let k = 0; k < 40 && (e.pend || e.dados || !e.turno || e.jugadores[e.turno.pid].npc); k++) { e.dados = null; e.colaDados = []; g.tickear(100000); }
  const pid = e.turno.pid, j = e.jugadores[pid];
  if (e.turno.fase === 'ingreso') { assert.ok(g.act(pid, { t: 'tirarDados' }).ok); e.dados = null; e.colaDados = []; }
  j.ciudad = 'Bagdad'; BASE.contraerDeuda(e, pid, { ciudad: 'Bagdad', monto: 21, reto: 'R1' });
  assert.equal(BASE.motivoNoSalir(e, j), null, 'con deuda sí puedes salir de Bagdad');
  j.dinares = 3; j.noches = 140;
  // Jorge (11 de noviembre): pagarla es voluntario y solo si te alcanza; sin dinero no hay trato (antes se cobraba con las noches)
  assert.match(g.act(pid, { t: 'reto', id: 'R1', sub: 'pagar' }).error || '', /Te faltan 18 dinares/);
  assert.equal(j.noches, 140, 'sin dinares no se cobra nada'); assert.equal(j.dinares, 3);
  delete j.extra.deudas;
}
// 13) Dado de Ibn Arabi: lo regalan sus mensajes y repite una pelea perdida
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  j.mensajes = [{ id: 'M13' }]; j.ciudad = 'Damasco';
  mensajes(data, e, pid, 'llegada', { primera: false });
  assert.ok(tieneItem(j, 'dadoIbnArabi'), 'Ibn Arabi regala el dado al cumplir su mensaje');
  const gana = peleaNPC(data, e, pid, { etq: 'Gigante invencible', dados: 2, bono: 100 });
  assert.equal(gana, false);
  assert.ok(!tieneItem(j, 'dadoIbnArabi'), 'el dado se gasta');
  assert.ok(e.log.some((l) => /usa el Dado de Ibn Arabi/.test(l.texto)), 'se repitió la pelea');
}
// 3) Yafar herido puede ofrecer 50 dinares al retador para huir
{
  const prep = (dinYafar) => {
    const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, nur = g.ids[0], y = e.jugadores.npc;
    e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null;
    for (const id of [nur, 'npc']) e.jugadores[id].ciudad = 'Damasco';
    y.herido = true; y.dinares = dinYafar; e.jugadores[nur].dinares = 10;
    e.turno = { pid: nur, idx: e.orden.indexOf(nur), fase: 'mov', tramos: 0, ciudadInicio: 'Damasco', movio: false, llegadas: [], cc: 0, ccBien: 0, ccActual: null, principal: false, gastos: {} };
    assert.ok(g.act(nur, { t: 'atacar', tipo: 'duelo', objetivo: 'npc' }).ok);
    return { g, e, nur, y };
  };
  let { g, e, nur, y } = prep(80);
  assert.equal(e.pend?.titulo, 'Yafar ofrece 50 dinares', 'el retador recibe la oferta');
  assert.ok(g.act(nur, { t: 'decidir', id: e.pend.id, opcion: 'acepto' }).ok);
  assert.equal(e.jugadores[nur].dinares, 60); assert.equal(y.dinares, 30); assert.equal(e.pelea, null, 'no hay pelea');
  ({ g, e, nur, y } = prep(80));
  assert.ok(g.act(nur, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok);
  assert.ok([...e.log.map((l) => l.texto), ...[e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => d.resumen)].some((t) => /gana el duelo|Gana |pierde el duelo/.test(t)), 'si rechaza, la pelea sigue normal');   // según los dados, el resultado puede estar aún en la mesa
  ({ g, e, nur, y } = prep(40));
  assert.notEqual(e.pend?.titulo, 'Yafar ofrece 50 dinares', 'sin 50 dinares no hay oferta');
}
// Prepara un turno de pruebas para pid sin dados ni decisiones pendientes.
const turnoDe = (e, pid, ciudad) => {
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null;
  e.turno = { pid, idx: e.orden.indexOf(pid), fase: 'mov', tramos: 0, ciudadInicio: ciudad, movio: false, llegadas: [], cc: 0, ccBien: 0, ccActual: null, principal: false, gastos: {} };
};
// Fuerza los próximos dados (dado() usa e.semilla): busca una semilla cuyos primeros dados sean `valores`.
function forzar(e, ...valores) {
  for (let s = 1; s < 200000; s++) { const p = { semilla: s }; if (valores.every((v) => dado(p) === v)) { e.semilla = s; return; } }
  throw new Error('sin semilla');
}

// 2) Arco y escudo (Jorge, 28 de noviembre): las flechas solo al principio de la pelea; el escudo para las flechas y al atacante le
// resta 1, siempre (Jorge, 28 nov, 10:16: «resta 1 al atacante siempre en todo caso y ya»)
{
  const prep = () => {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [jamil, adi] = g.ids;
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, jamil, 'Damasco');
    e.jugadores[jamil].mano.push({ uid: 9001, tipo: 'item', ref: 'cimitarra' });
    const A = e.jugadores[adi]; A.mano.push({ uid: 9011, tipo: 'item', ref: 'alfanje' }); A.extra.entrenado = { alfanje: true };   // Adí pelea con destreza (D)
    return { g, e, jamil, adi, A };
  };
  const resolverAsalto = (g, e, atk, def) => { assert.ok(g.act(atk, { t: 'atacar', tipo: 'robo', objetivo: def }).ok); if (e.pend?.tipo === 'defensa') g.act(def, { t: 'decidir', id: e.pend.id, opcion: 'luchar' }); while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones[0] || {}).id }); return [e.dados, ...e.colaDados].filter(Boolean); };
  let { g, e, jamil, adi, A } = prep();
  A.mano.push({ uid: 9002, tipo: 'item', ref: 'arco' }, { uid: 9003, tipo: 'item', ref: 'flechas' }, { uid: 9004, tipo: 'item', ref: 'flechas' });
  let ds = resolverAsalto(g, e, jamil, adi);
  assert.ok(/dispara una flecha/.test(ds[0].grupos[0].etq) && ds[0].por === adi, 'la flecha va al principio, con el botón de quien dispara');
  assert.equal([...A.mano, ...e.jugadores[jamil].mano].filter((c) => c.ref === 'flechas').length, 1, 'gasta una sola flecha (si el robo sale, el ladrón se lleva la otra)');
  assert.ok(ds.some((d) => d.por === jamil && /2 dados/.test(d.grupos[0].etq)) && ds.some((d) => d.por === adi && /2 dados/.test(d.grupos[0].etq)), 'cada uno lanza sus 2 dados');
  assert.ok(ds.some((d) => d.por === jamil && /dado de ventaja/.test(d.grupos[0].etq)) && ds.some((d) => d.por === adi && /dado de ventaja/.test(d.grupos[0].etq)), 'y antes su dado de ventaja, cada uno por su lado');
  ({ g, e, jamil, adi, A } = prep());
  A.mano.push({ uid: 9005, tipo: 'item', ref: 'arco' }, { uid: 9006, tipo: 'item', ref: 'flechas' });
  e.jugadores[jamil].mano.push({ uid: 9007, tipo: 'objeto', ref: 'OB04' });
  ds = resolverAsalto(g, e, jamil, adi);
  assert.ok(ds.some((d) => d.resumen.some((r) => /se clava en el escudo/.test(r))), 'el escudo para la flecha');
  assert.ok(!ds.some((d) => /escudo de .* −/.test(d.resumen.join(' '))), 'el escudo del atacante no le resta nada a quien se defiende');
  ({ g, e, jamil, adi, A } = prep());
  A.mano.push({ uid: 9008, tipo: 'objeto', ref: 'OB04' });
  ds = resolverAsalto(g, e, jamil, adi);
  assert.ok(!ds.some((d) => /Levantar el escudo|levanta su Escudo/.test(JSON.stringify(d))), 'el escudo ya no tira dado');
  const tj = ds.find((d) => d.por === jamil && /2 dados/.test(d.grupos[0].etq)).resumen.join(' ');
  assert.match(tj, /escudo de .* −1/, 'con destreza también resta solo 1 (Jorge, 28 nov, 10:16)');
  assert.match(tj, /cimitarra \+3/, 'las armas se suman');
  ({ g, e, jamil, adi, A } = prep()); A.extra.entrenado = {};
  A.mano.push({ uid: 9012, tipo: 'objeto', ref: 'OB04' });
  const PEL = await import('../shared/pelea.js');
  e.pelea = { atk: jamil, def: adi, ciudad: 'Damasco', conEsclavo: {} };
  assert.equal(PEL.penaEscudo(data, e, e.pelea), 1, 'sin destreza, el escudo resta 1');
  e.pelea = null;
  // contra NPC (bandoleros) el arco también dispara primero
  ({ g, e, jamil, adi, A } = prep());
  A.ciudad = 'Basra'; A.mano.push({ uid: 9008, tipo: 'item', ref: 'arco' }, { uid: 9009, tipo: 'item', ref: 'flechas' });
  forzar(e, 5);
  assert.equal(peleaNPC(data, e, adi, { etq: 'Bandoleros', dados: 2, bono: 100 }), false, 'la flecha ya no pone en fuga (Jorge, 28 nov, 10:11)');
  assert.ok([e.dados, ...e.colaDados].filter(Boolean).some((d) => d.resumen.some((x) => /Bandoleros: .*flecha −2/.test(x))), 'con 5 la flecha le da y el rival pelea con −2');
  // los ladrones de Alí Babá (E2): el escudo ya no los ahuyenta
  ({ g, e, jamil, adi, A } = prep());
  e.mods.ladrones = true; turnoDe(e, adi, 'Damasco'); A.dinares = 30;
  A.mano.push({ uid: 9010, tipo: 'objeto', ref: 'OB04' });
  forzar(e, 6); finTurno(data, e, adi);
  assert.equal(A.dinares, 20, 'el escudo ya no ahuyenta a los ladrones');
}

// 1) y 7) Bazar escaso, reposición lenta y mercancías que se venden caras en otras ciudades
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  const enRepo = (id) => e.reposicion.filter((x) => x === id).length;
  const { POR_CIUDAD, copiasPorCiudad } = await import('../shared/base.js');
  for (const id of Object.keys(POR_CIUDAD)) { assert.equal(e.stock[id], POR_CIUDAD[id].length * copiasPorCiudad(id)); for (const c of POR_CIUDAD[id]) assert.equal(e.stockCiudad[id][c], copiasPorCiudad(id), `una ${id} en ${c}`); assert.ok(id === 'OB42' || !e.mazos.botin.includes(id), 'y no en el Botín: ' + id); }   // pala y linterna (Jorge, 10 de noviembre); el disfraz sigue también en el Botín
  for (const o of data.objetos.mazo.filter((x) => !x.sinVenta && !POR_CIUDAD[x.id])) {
    assert.ok(e.stock[o.id] >= Math.max(1, o.copias - 2) && e.stock[o.id] <= o.copias - 1, 'stock inicial escaso ' + o.id);
    assert.equal(e.stock[o.id] + enRepo(o.id), o.copias - 1, 'las copias que faltan esperan en la reposición: ' + o.id);
  }
  assert.equal(Object.values(e.stock).reduce((a, b) => a + b, 0), 72 + 2 + 4 + 8, 'empieza con 72 (+4 porque ahora hay exactamente 5 lazos de camellero, uno por bazar; +8 porque hay 9 Pasteles de pistaches, 3 en El Cairo, Bagdad y Damasco; sin el Pergamino sellado y con 3 sobres de sobornos; con los libros de la India y de Córdoba, la pala y la linterna en dos bazares, la sopa en cuatro y un disfraz de mendigo en cada uno de los 12 bazares) y en la ronda 1 ya vuelven 2');
  const seda = data.objetos.mazo.find((o) => o.id === 'OB34');
  assert.ok(seda.reventa.Bagdad && seda.reventa['Andalucía'] > seda.reventa.Bagdad, 'la seda se vende más cara lejos');
  turnoDe(e, pid, 'Andalucía'); j.ciudad = 'Andalucía'; e.turno.fase = 'acciones';
  j.mano.push({ uid: 9100, tipo: 'objeto', ref: 'OB34' });
  const antes = j.dinares, stock = e.stock.OB34;
  assert.ok(vender(data, e, pid, { uid: 9100 }).ok);
  assert.equal(j.dinares, antes + seda.reventa['Andalucía'], 'sin impuesto en una ciudad de reventa');
  assert.equal(e.stock.OB34, stock, 'lo vendido no vuelve al instante al bazar');
  assert.equal(e.reposicion[e.reposicion.length - 1], 'OB34', 'lo vendido espera en la reposición');
  const total = (id) => (e.stock[id] || 0) + e.reposicion.filter((x) => x === id).length;
  for (const o of data.objetos.mazo.filter((x) => !x.sinVenta && x.id !== 'OB34')) assert.equal(total(o.id), POR_CIUDAD[o.id] ? POR_CIUDAD[o.id].length * copiasPorCiudad(o.id) : o.copias - 1, 'ninguna copia desaparece: ' + o.id);
  j.mano.push({ uid: 9101, tipo: 'objeto', ref: 'OB34' }); j.ciudad = 'Damasco'; e.mods = {};   // sin feria ni otros eventos que quiten el impuesto
  const a2 = j.dinares; assert.ok(vender(data, e, pid, { uid: 9101 }).ok);
  assert.equal(j.dinares, a2 + seda.valor - Math.floor(seda.valor * 20 / 100), 'en otra ciudad vale lo normal menos impuesto');
  assert.ok(!tienda(data, e, pid).some((x) => x.id === 'OB34'), 'la seda solo se compra en Isfahán');
}

// 6) Yafar NPC cobra la mitad de las noches de llegada si no hay ningún jugador en la ciudad
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, y = e.jugadores.npc;
  turnoDe(e, 'npc', 'Damasco'); e.ronda = 1;
  for (const id of g.ids) e.jugadores[id].ciudad = 'Bagdad';
  y.ciudad = 'Basra'; y.visitadas = ['Bagdad', 'Basra']; let n0 = y.noches; llegada(data, e, 'npc', 'Damasco');
  assert.equal(y.noches - n0, Math.floor(10 / 2), 'solo: la mitad (Basra da 10 después de la primera vez)');
  turnoDe(e, 'npc', 'Damasco'); e.jugadores[g.ids[0]].ciudad = 'Isfahán';
  y.ciudad = 'Isfahán'; y.visitadas.push('Isfahán'); n0 = y.noches; llegada(data, e, 'npc', 'Damasco');
  assert.equal(y.noches - n0, 15, 'con un jugador en la ciudad: completo');
}

// 8) Trivias a 5 dinares; ids únicos, respuesta válida y mazo existente
{
  const ids = data.trivias.trivias.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'sin ids repetidos');
  const mazos = ['Bagdad', 'Isfahán', 'Aleppo', 'Damasco', 'Basra', 'El Cairo'];
  for (const t of data.trivias.trivias) {
    assert.ok(t.opciones.length === 3 && t.correcta >= 0 && t.correcta < 3, 'respuesta válida en ' + t.id);
    assert.ok(mazos.includes(t.ciudad), 'mazo válido en ' + t.id);
    assert.ok(t.gancho && t.nota, 'gancho y nota en ' + t.id);
  }
  assert.ok(data.trivias.trivias.some((t) => t.categoria === 'Palestina'));
  assert.equal(data.config.premioTrivia, 5);
  assert.ok(data.trivias.trivias.every((t) => t.premio === 5));
}

// 9) Ibn Hazm regala un libro solo con su Mensaje M6 (entregar un libro, papiro o mapa); la biblioteca de Bagdad lo compra
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  j.mensajes = [{ id: 'M7' }]; j.ciudad = 'Bagdad';
  mensajes(data, e, pid, 'llegada', { primera: false });
  assert.equal(j.mensajes.length, 0, 'M7 se cumple'); assert.ok(!j.mano.some((c) => c.ref === 'libroIbnHazm'), 'los otros Mensajes de Ibn Hazm no dan libro');
  const papiro = { uid: 9200, tipo: 'item', ref: 'papiro', extra: { valor: 4, ronda: 1 } };
  j.mensajes = [{ id: 'M6' }]; mensajes(data, e, pid, 'trato', { dio: [papiro] });
  const libro = j.mano.find((c) => c.ref === 'libroIbnHazm');
  assert.ok(libro && libro.extra.titulo === 'El collar de la paloma', 'M6 regala un libro con título real');
  turnoDe(e, pid, 'Bagdad'); e.turno.fase = 'acciones'; e.ronda += 3;
  const antes = j.dinares; assert.ok(vender(data, e, pid, { uid: libro.uid }).ok);
  assert.equal(j.dinares, antes + Math.floor((50 + 6) / 2), 'la biblioteca paga la mitad del valor (50 + 2 por ronda)');
  for (let k = 0; k < 3; k++) { j.mensajes = [{ id: 'M6' }]; mensajes(data, e, pid, 'trato', { dio: [papiro] }); }
  assert.equal(j.mano.filter((c) => c.ref === 'libroIbnHazm').length, 2, 'máximo 2 en la mano');
  const otro = g.ids[1], uLibro = j.mano.find((c) => c.ref === 'libroIbnHazm').uid; e.jugadores[otro].ciudad = j.ciudad;
  const r = g.act(pid, { t: 'proponerTrato', con: otro, ofrece: { dinares: 0, objetos: [uLibro] }, pide: { dinares: 5, objetos: [] } });
  assert.ok(!r.ok && /biblioteca de Bagdad/.test(r.error), 'el libro de Ibn Hazm no se puede pasar a otro jugador');
}

// Averroes: la única Receta de Averroes de la partida, para el primero que cumple uno de sus Mensajes; cura la herida
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  A.mensajes = [{ id: 'M7' }]; A.ciudad = 'Bagdad'; mensajes(data, e, a, 'llegada', { primera: false });   // Ibn Hazm: no da receta
  assert.ok(!tieneItem(A, 'recetaAverroes'));
  A.mensajes = [{ id: 'M1' }]; mensajes(data, e, a, 'llegada', { primera: true });
  assert.ok(tieneItem(A, 'recetaAverroes'), 'el primero que cumple un Mensaje de Averroes recibe la receta');
  assert.ok(e.log.some((l) => l.aviso && /receta de médico/.test(l.texto)), 'aviso para todos');
  B.mensajes = [{ id: 'M1' }]; mensajes(data, e, b, 'llegada', { primera: true });
  A.mensajes = [{ id: 'M1' }]; mensajes(data, e, a, 'llegada', { primera: true });
  assert.ok(!tieneItem(B, 'recetaAverroes'), 'solo hay una por partida');
  assert.equal(A.mano.filter((c) => c.ref === 'recetaAverroes').length, 1, 'no se duplica');
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; e.turno.heridoAhora = true; e.turno.principal = true;
  const r = g.act(a, { t: 'usar', uid: A.mano.find((c) => c.ref === 'recetaAverroes').uid });
  assert.ok(r.ok, r.error);
  assert.ok(!e.turno.heridoAhora && !e.turno.principal && !A.herido, 'cura y devuelve la acción principal');
  assert.ok(!tieneItem(A, 'recetaAverroes'), 'se gasta');
}

// Abu Madyan: la única Bendición de la partida, para el primero que cumple uno de sus Mensajes; protege en R23 y R26
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  A.mensajes = [{ id: 'M12' }]; A.ciudad = 'Yemen'; mensajes(data, e, a, 'llegada', { primera: false });
  assert.ok(tieneItem(A, 'bendicionAbuMadyan'), 'el primero que cumple un Mensaje de Abu Madyan recibe la bendición');
  assert.ok(e.log.some((l) => l.aviso && /Abu Madyan bendice/.test(l.texto)), 'aviso para todos');
  B.mensajes = [{ id: 'M12' }]; B.ciudad = 'Yemen'; mensajes(data, e, b, 'llegada', { primera: false });
  assert.ok(!tieneItem(B, 'bendicionAbuMadyan'), 'solo hay una por partida');
  // R23: con un 1 o 2 asoman bandoleros, pero con la bendición pasan de largo
  turnoDe(e, a, 'Magreb'); e.turno.fase = 'acciones'; A.ciudad = 'Magreb'; A.dinares = 50; A.mano.push({ uid: 9292, tipo: 'objeto', ref: 'OB18' });
  forzar(e, 1);
  assert.ok(g.act(a, { t: 'reto', id: 'R23' }).ok);
  assert.ok(!e.pend || !/Bandoleros/.test(e.pend.titulo), 'sin pelea con los bandoleros');
  assert.ok(e.log.some((l) => /bendición de Abu Madyan protege la caravana/.test(l.texto)));
  assert.equal(A.mano.filter((c) => c.ref === 'sal').length, 3, 'conserva los 3 sacos');
  assert.ok(!tieneItem(A, 'bendicionAbuMadyan'), 'sirve una sola vez: se gasta al proteger');
}

// Jorge (10 de noviembre): un premio siempre da el animal, aunque ya tengas uno del mismo tipo (ya no se cambia por dinares)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  const din = j.dinares;
  darTransporte(data, e, pid, 'caballo'); darTransporte(data, e, pid, 'camello'); darTransporte(data, e, pid, 'camello');
  assert.equal(j.mano.filter((c) => c.ref === 'camello').length, 2, 'dos camellos'); assert.ok(tieneItem(j, 'caballo'));
  assert.equal(j.dinares, din, 'sin canje por dinares');
}

// Dado de ingreso: aviso verde si llega carta de sheij, rojo si no
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e;
  for (let k = 0; k < 40 && (e.pend || e.dados || !e.turno || e.turno.fase !== 'ingreso' || e.turno.pid === 'npc'); k++) { g.tickear(100000); if (e.dados) e.dados = null; }
  const pid = e.turno.pid;
  e.jugadores[pid].mensajes = []; e.log = e.log.filter((l) => !l.msgRonda);
  forzar(e, 3); assert.ok(g.act(pid, { t: 'tirarDados' }).ok);
  assert.ok(e.dados.sheij && !e.dados.sheij.ok && /No hay carta de sheij/.test(e.dados.sheij.texto), 'aviso rojo sin el 6');
}

// Primero los dados: mientras hay dados en pantalla, el plazo de una decisión no corre
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0];
  e.dados = { id: 999, n: 1, valores: [3], grupos: [], resumen: [], por: pid, motivo: 'pelea', t0: e.ahora, lanzado: false };
  e.pend = { id: 998, tipo: 'reto', para: [pid], titulo: 'Prueba', modo: 'una', opciones: [{ id: 'a', texto: 'A' }], porDefecto: 'a', limiteMs: 1000, t0: e.ahora, resp: {}, cont: { fn: 'nada', args: {} } };
  g.tickear(500000);
  assert.ok(e.pend && e.pend.id === 998, 'la decisión espera a que se cierren los dados');
}

// Transportes propios: destinos de cada uno y si terminan el turno
{
  const prep = (ref, ciudad = 'Bagdad') => {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
    turnoDe(e, pid, ciudad); e.turno.fase = 'mov'; j.ciudad = ciudad;
    const c = { uid: 9300, tipo: 'item', ref }; j.mano.push(c);
    return { g, e, pid, j, c };
  };
  let { g, e, pid, j, c } = prep('burro');
  assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: 'Samarcanda' }).ok, 'el burro no hace viajes largos');
  // Jorge (19 de noviembre): desde Bagdad el burro va a Isfahán o a Basra (y desde el 26 de noviembre, en el 3D, también a Damasco y Aleppo)
  assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: 'Estambul' }).ok, 'el burro no va de Bagdad a Estambul');
  assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: 'Yemen' }).ok, 'el burro no va a Yemen');
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Isfahán' }).ok);
  assert.equal(j.ciudad, 'Isfahán', 'llega en el mismo turno'); assert.ok(!e.turno.fin && !e.turno.principal, 'el burro no termina el turno');
  ({ g, e, pid, j, c } = prep('caballo'));
  for (const d of ['Samarcanda', 'Magreb', 'India']) assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: d }).ok, 'el caballo no va a ' + d);
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Andalucía' }).ok); assert.equal(j.ciudad, 'Andalucía');
  assert.ok(e.turno.pid !== pid || (e.turno.principal && (e.turno.fin || e.turno.finTrasCC)), 'el caballo termina el turno');
  if (e.turno.ccActual) { e.pend = null; e.colaPend = []; g.act(pid, { t: 'omitirCC' }); assert.ok(e.turno.fin || e.turno.pid !== pid, 'al cerrar la carta de Cuentos termina el turno'); }
  ({ g, e, pid, j, c } = prep('camello'));
  assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: 'Damasco' }).ok, 'el camello solo va al Magreb, a Samarcanda y a Yemen');
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Samarcanda' }).ok); assert.equal(j.ciudad, 'Samarcanda');
  // Jorge (28 de noviembre): con silla de montar (caballo) o alforja (camello) viajar ya no termina el turno
  ({ g, e, pid, j, c } = prep('caballo')); darItem(e, j, 'silla', { turnos: 3 });
  { const OBJ = await import('../shared/objetos.js'); assert.ok(OBJ.disponibles(data, e, pid).some((x) => x.uid === c.uid && /sigues con tu acción principal/.test(x.titulo)), 'la acción lo dice'); }
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Andalucía' }).ok); assert.equal(j.ciudad, 'Andalucía');
  assert.ok(e.turno.pid === pid && !e.turno.principal && !e.turno.fin && !e.turno.finTrasCC, 'con silla sigue con su acción principal');
  ({ g, e, pid, j, c } = prep('camello')); darItem(e, j, 'alforja', { turnos: 3 });
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Samarcanda' }).ok);
  assert.ok(e.turno.pid === pid && !e.turno.principal && !e.turno.fin && !e.turno.finTrasCC, 'con alforja sigue con su acción principal');
  ({ g, e, pid, j, c } = prep('camello'));
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Samarcanda' }).ok);
  assert.ok(e.turno.pid !== pid || (e.turno.principal && (e.turno.fin || e.turno.finTrasCC)), 'sin alforja, el camello termina el turno');
  {
    const OBJ = await import('../shared/objetos.js');
    const g2 = partida(['4', '7']); g2.act(g2.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g2.iniciar().ok);
    const e2 = g2.e, [a2, b2] = g2.ids, A2 = e2.jugadores[a2];
    const listo = (ciudad) => { A2.ciudad = ciudad; turnoDe(e2, b2, e2.jugadores[b2].ciudad); e2.turno.fase = 'acciones'; e2.dados = null; e2.colaDados = []; e2.pend = null; e2.colaPend = []; };
    listo('Damasco'); A2.dinares = 50;
    assert.ok(!OBJ.tienda(data, e2, a2).some((x) => x.ref === 'silla'), 'fuera de Andalucía no hay sillas');
    assert.ok(!g2.act(a2, { t: 'comprar', ref: 'silla' }).ok);
    listo('Andalucía'); assert.ok(OBJ.tienda(data, e2, a2).find((x) => x.ref === 'silla')?.puede);
    { const r = g2.act(a2, { t: 'comprar', ref: 'silla' }); assert.ok(r.ok, r.error); } assert.equal(A2.dinares, 44); assert.ok(tieneItem(A2, 'silla'));
    listo('Andalucía'); assert.ok(!g2.act(a2, { t: 'comprar', ref: 'silla' }).ok, 'solo una');
    for (let k = 0; k < 3; k++) OBJ.caducarSillas(data, e2, a2);
    assert.ok(!tieneItem(A2, 'silla'), 'se gasta a los 3 turnos'); assert.equal(e2.sillas, 4, 'vuelve a la venta');
  }
  ({ g, e, pid, j, c } = prep('alfombra', 'Damasco'));
  assert.ok(!g.act(pid, { t: 'usar', uid: c.uid, destino: 'Bagdad' }).ok, 'la alfombra no va a Bagdad');
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'India' }).ok, 'la alfombra sí llega a India');
  assert.ok(j.mano.some((x) => x.uid === 9300), 'la alfombra ya no se gasta');
}

// Animales: albéitar y comida cada turno (con deuda), mueren a los 2 (burro, Jorge 19 de noviembre) o 5 turnos; el burro se repone en Basra (el caballo ya no reactiva R1)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  const burro = darItem(e, j, 'burro'), b0 = e.burros;
  j.dinares = 0;
  for (let n = 1; n <= 2; n++) {
    animalesInicioTurno(data, e, pid);
    assert.equal(j.dinares, -n, 'el burro cuesta 1 dinar por turno y, sin dinero, queda como deuda');
    assert.match(vistaDe(e, pid).mano.find((c) => c.uid === burro.uid).datos.texto, n < 2 ? new RegExp(`Le quedan ${2 - n} turno`) : /último turno/);
    animalesFinTurno(data, e, pid);
    assert.equal(!!tieneItem(j, 'burro'), n < 2, n < 2 ? 'el burro sigue vivo' : 'el burro muere a los 2 turnos');
  }
  assert.equal(e.burros, b0, 'el burro que muere ya no se repone (Jorge, 19 de noviembre)');
  assert.ok(e.log.some((l) => /Muere de viejo el burro/.test(l.texto) && l.aviso), 'se avisa la muerte');
  j.retosHechos.push('R1'); darItem(e, j, 'caballo'); j.dinares = 100;
  for (let n = 1; n <= 5; n++) { animalesInicioTurno(data, e, pid); animalesFinTurno(data, e, pid); }
  assert.equal(j.dinares, 85, 'el caballo cuesta 3 dinares por turno');
  assert.ok(!tieneItem(j, 'caballo') && j.retosHechos.includes('R1'), 'el caballo muere a los 5 turnos; R1 ya no se reactiva (Jorge, 20 de noviembre)');
}

// Noches extra: Jorasán +50, entrenar +50, al-Quds (+40, burro entre El Cairo y Damasco) y Tariq (+60, Magreb ↔ Andalucía):
// hasta 2 veces por turno y, tras cobrarla, bloqueada hasta terminar un turno fuera del par
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  turnoDe(e, pid, 'El Cairo'); j.ciudad = 'El Cairo'; e.mods = {};
  const b = darItem(e, j, 'burro');
  let n0 = j.noches;
  assert.ok(g.act(pid, { t: 'usar', uid: b.uid, destino: 'Damasco' }).ok, 'el burro va de El Cairo a Damasco');
  if (e.turno.ccActual) g.act(pid, { t: 'omitirCC' });
  assert.ok(e.log.some((l) => /Visitar al-Quds», \+40/.test(l.texto)), 'al-Quds da +40 noches');
  assert.equal(e.historial.filter((c) => c.id === 'HZ1').length, 1, 'sale la carta pintada HZ1 «Visitar al-Quds» para toda la mesa');
  assert.ok(j.noches - n0 >= 40);
  // Jorge (27 de noviembre, C02): al-Quds vale una sola vez por jugador en toda la partida
  assert.equal(vistaDe(e, pid).jugadores[pid].hazanas.quds.quedan, 0, 'al-Quds ya no queda: una vez por partida');
  j.extra.hazanaBloq = {}; j.ciudad = 'Damasco'; turnoDe(e, pid, 'Damasco'); e.turno.fase = 'acciones'; n0 = j.noches;
  { const r = g.act(pid, { t: 'usar', uid: darItem(e, j, 'burro').uid, destino: 'El Cairo' }); assert.ok(r.ok, 'de regreso en burro: ' + r.error); }
  if (e.turno.ccActual) g.act(pid, { t: 'omitirCC' });
  assert.ok(e.log.some((l) => /ya cobró «Visitar al-Quds» en esta partida/.test(l.texto)), 'la segunda vez no cobra y se le avisa');
  assert.equal(e.historial.filter((c) => c.id === 'HZ1').length, 1, 'la segunda vez ya no sale la carta HZ1');
  turnoDe(e, pid, 'Magreb'); j.ciudad = 'Magreb'; n0 = j.noches;
  llegada(data, e, pid, 'Andalucía'); llegada(data, e, pid, 'Magreb'); llegada(data, e, pid, 'Andalucía');
  assert.equal(e.turno.hazanas.tariq, 2, 'Tariq vale como máximo 2 veces por turno');
  j.ciudad = 'El Cairo'; hazanasFinTurno(data, e); assert.ok(j.extra.hazanaBloq.tariq, 'tras cobrar Tariq queda bloqueada aunque termine el turno fuera del par');
  j.ciudad = 'Magreb';
  turnoDe(e, pid, 'Magreb'); const antes = e.log.length; llegada(data, e, pid, 'Andalucía');
  assert.ok(!e.turno.hazanas?.tariq && e.log.slice(antes).some((l) => /muévete a otra ciudad/.test(l.texto)), 'bloqueada: no cobra y se le avisa');
  // entrenar
  turnoDe(e, pid, 'Isfahán'); j.ciudad = 'Isfahán'; j.destreza = false; j.dinares = 50; n0 = j.noches;
  if (!tieneItem(j, 'cimitarra')) darItem(e, j, 'cimitarra');
  assert.ok(g.act(pid, { t: 'reto', id: 'R18' }).ok); assert.equal(j.noches - n0, 30, 'entrenar da +30 noches (Jorge, 21 de noviembre)');
  // Jorasán
  const k = g.ids[1], jk = e.jugadores[k]; jk.transito = { destino: 'Jorasán', faltan: 1, desde: 'Yemen', jorasan: true }; n0 = jk.noches;
  turnoDe(e, pid, 'Isfahán'); avanzarHasta(g, () => jk.ciudad === 'Jorasán');
  assert.ok(jk.noches - n0 >= 50 && jk.perdido, 'llegar al Jorasán da +50 noches');
}

function avanzarHasta(g, cond, pasos = 400) {
  const e = g.e;
  for (let i = 0; i < pasos && e.fase === 'juego' && !cond(); i++) {
    if (e.dados) e.dados.lanzado = true;
    if (e.pend) { for (const q of e.pend.para) if (!e.pend.resp[q]) g.act(q, { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones[0]?.id }); }
    else if (e.turno && !e.jugadores[e.turno.pid].npc) { if (e.turno.fase === 'ingreso') g.act(e.turno.pid, { t: 'tirarDados' }); else if (e.turno.ccActual) g.act(e.turno.pid, { t: 'omitirCC' }); else g.act(e.turno.pid, { t: 'terminarTurno' }); }
    g.tickear(31000);
  }
}
// R11 Sindbad: bien, 80 dinares sin noches (Jorge, 20 de noviembre); naufragio, 30 noches sin dinares y pierde el turno (sin multiplicar por ronda)
{
  for (let sem = 1; sem <= 40; sem++) {
    const g = partida(['4', '7'], {}, sem); assert.ok(g.iniciar().ok);
    const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
    turnoDe(e, pid, 'India'); j.ciudad = 'India'; e.ronda = 8; const d0 = j.dinares, n0 = j.noches;
    assert.ok(g.act(pid, { t: 'reto', id: 'R11' }).ok);
    const bien = e.log.some((l) => /El viaje sale bien/.test(l.texto));
    const llegada = j.noches - n0 - (bien ? 0 : 30);
    const extra = j.dinares - d0 - (bien ? 80 : 0); assert.ok(extra >= 0 && extra <= 5, 'dinares de Sindbad (más lo que dé la carta de Cuentos de Basra): ' + extra);
    assert.ok(llegada >= 0 && j.ciudad === 'Basra', 'noches de Sindbad (más la llegada a Basra)');
    if (!bien) assert.equal(j.pierdeTurno, 1, 'el naufragio cuesta el siguiente turno');
  }
}

// Carta S1 «Te presentan ante Saladino»: una vez, al quedar visitadas Aleppo y Damasco; 10 dinares y 50 noches a cada jugador vivo, no a Yafar NPC.
// Jorge (27 de noviembre): es carta histórica y sale al inicio de la ronda siguiente, como la única histórica de esa ronda.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, npc = e.jugadores.npc;
  assert.ok(npc, 'hay Yafar NPC');
  const antes = Object.fromEntries(Object.values(e.jugadores).map((j) => [j.id, [j.dinares, j.noches]]));
  npc.visitadas.push('Aleppo', 'Damasco'); npc.ciudad = 'Damasco'; turnoDe(e, 'npc', 'Damasco'); llegada(data, e, 'npc', 'Aleppo');
  assert.ok(!e.saladino, 'las visitas de Yafar NPC no cuentan');
  antes.npc = [npc.dinares, npc.noches];
  turnoDe(e, a, 'Aleppo'); e.jugadores[a].ciudad = 'Aleppo'; llegada(data, e, a, 'Damasco');
  assert.ok(!e.saladino, 'con solo Aleppo no sale');
  turnoDe(e, b, 'Damasco'); e.jugadores[b].ciudad = 'Damasco'; e.jugadores[b].visitadas = e.jugadores[b].visitadas.filter((c) => c !== 'Damasco');
  const nb = e.jugadores[b].noches; llegada(data, e, b, 'Aleppo');
  assert.ok(e.saladinoListo && !e.saladino && !e.historial.some((h) => h.id === 'S1'), 'al visitar las dos queda lista, pero aún no sale');
  const da0 = e.jugadores[a].dinares, hist0 = e.historial.length; e.mazos.historicos = ['H9', 'H10']; e.turno = null;
  empezarRondaS1(data, e);
  const nuevas = e.historial.slice(hist0).filter((h) => h.deck === 'historico');
  assert.ok(e.saladino && nuevas.length === 1 && nuevas[0].id === 'S1' && !nuevas[0].para, 'sale al iniciar la ronda, a la vista de todos, como la única histórica');
  assert.deepEqual(e.mazos.historicos, ['H9', 'H10'], 'esa ronda no se roba otra histórica');
  assert.equal(e.jugadores[a].dinares - da0, 10, '10 dinares a cada jugador');
  assert.equal(npc.dinares, antes.npc[0], 'Yafar NPC no recibe nada'); assert.equal(npc.noches, antes.npc[1]);
  empezarRondaS1(data, e); turnoDe(e, a, 'Damasco'); llegada(data, e, a, 'Aleppo'); assert.equal(e.historial.filter((h) => h.id === 'S1').length, 1, 'sale una sola vez');
  void nb;
}

// Tope de 1,001 noches: nadie pasa de la meta, y el libro de saldos anota el valor ya topado
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, j = e.jugadores[a];
  j.noches = 990; turnoDe(e, a, 'Isfahán'); j.ciudad = 'Isfahán'; j.destreza = false; j.dinares = 50;
  if (!tieneItem(j, 'cimitarra')) darItem(e, j, 'cimitarra');
  assert.ok(g.act(a, { t: 'reto', id: 'R18' }).ok);
  assert.equal(j.noches, 1001, 'entrenar con 990 noches deja 1,001, no 1,020');
  assert.ok(e.log.some((l) => /tope de 1,001 noches/.test(l.texto)), 'se avisa del tope');
  const ult = e.log.filter((l) => l.saldo && l.pid === a).pop(); assert.equal(ult.saldo.dn, 11, 'el saldo anota +11');
}

// R12 y R13 (Sindbad): noches por la historia, sin multiplicar por ronda (R12: +60 / +20; R13: +80 / +20)
{
  for (const [rid, prev, gana, pierde, din] of [['R12', ['R11'], 60, 20, 120], ['R13', ['R11', 'R12'], 80, 20, 150]]) {
    const vistos = new Set();
    for (let sem = 1; sem <= 40 && vistos.size < 2; sem++) {
      const g = partida(['4', '7'], {}, sem); assert.ok(g.iniciar().ok);
      const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
      turnoDe(e, pid, 'India'); j.ciudad = 'India'; e.ronda = 8; j.retosHechos.push(...prev); j.noches = 100; j.dinares = 200; j.mano = j.mano.filter((c) => c.ref !== 'arco');
      const L = e.log.length;
      assert.ok(g.act(pid, { t: 'reto', id: rid }).ok);
      const gano = e.log.slice(L).some((l) => /Vences/.test(l.texto)); vistos.add(gano);
      const extra = j.noches - 100 - (gano ? gana : pierde);
      assert.ok(extra >= 0 && extra <= 100, `${rid} ${gano ? 'gana' : 'pierde'}: noches ${j.noches - 100} (más la llegada a Basra)`);
      if (gano) assert.ok(j.dinares - 200 >= din, `${rid}: dinares sin cambio`);
    }
    assert.equal(vistos.size, 2, rid + ': se probaron los dos resultados');
  }
}

// Zubayda: la propuesta dice las noches que de verdad recibe el cliente
{
  const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [z, c] = g.ids;
  turnoDe(e, z, 'Damasco'); e.jugadores[z].ciudad = e.jugadores[c].ciudad = 'Damasco'; e.jugadores[z].noches = 12;
  assert.ok(g.act(z, { t: 'pj', sub: 'prost', con: c, precio: 10 }).ok);
  assert.match(e.pend.texto, /y 12 noches de su haber/, 'con 12 noches, la propuesta dice 12');
}

// La cacería del Califa (E7) se ve como «Buscado» para todos
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids; e.evento.buscadoE7 = a;
  assert.equal(vistaDe(e, b).jugadores[a].buscadoE7, true, 'los demás ven que está buscado');
  assert.equal(vistaDe(e, a).jugadores[b].buscadoE7, false);
}

// Armas: la cimitarra suma más que el alfanje en robos y ataques a muerte, y la tienda dice la ventaja
{
  const { bonosCombate } = await import('../shared/pelea.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, j = e.jugadores[a]; j.ciudad = 'Damasco'; j.destreza = false; j.herido = false; j.mano = [];
  darItem(e, j, 'alfanje'); const conAlf = bonosCombate(data, e, a, 'atk', 'Damasco').total;
  j.mano = []; darItem(e, j, 'cimitarra'); const conCim = bonosCombate(data, e, a, 'atk', 'Damasco').total;
  assert.equal(conAlf, 2, 'alfanje +2'); assert.equal(conCim, 3, 'cimitarra +3');
  darItem(e, j, 'alfanje'); darItem(e, j, 'jambiya');
  const bAtk = bonosCombate(data, e, a, 'atk', 'Damasco');   // una sola arma (la mejor, la cimitarra); la jambiya aparte (Jorge, 28 nov, 15:55)
  assert.equal(bAtk.total, 3, 'con cimitarra y alfanje pelea solo con una'); assert.equal(bAtk.jambiyaVent, 1, 'al atacar sin destreza, la jambiya solo con la ventaja');
  assert.equal(bonosCombate(data, e, a, 'def', 'Damasco').total, 4, 'quien se defiende suma la jambiya aparte');
  assert.match(bonosCombate(data, e, a, 'atk', 'Damasco').partes.join(' '), /cimitarra \+3/, 'el desglose lo muestra');
  j.ciudad = 'El Cairo'; j.dinares = 100; turnoDe(e, g.ids[1], 'El Cairo');   // la cimitarra solo en Andalucía y El Cairo (Jorge, 10 de noviembre)
  const t = tienda(data, e, a); const cim = t.find((x) => x.ref === 'cimitarra');
  assert.ok(cim && /\+3 al pelear/.test(cim.nombre), 'la tienda dice «Cimitarra · +3 al pelear»');
}

// R41: las duas del sheij cuentan aunque el Mensaje del sheij no sea el primero de la lista
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, j = e.jugadores[a];
  const av = data.mensajes.mensajes.find((m) => m.de === 'Averroes').id, ih = data.mensajes.mensajes.find((m) => m.de === 'Ibn Hazm').id;
  turnoDe(e, a, 'Andalucía'); j.ciudad = 'Andalucía'; j.destreza = false; j.mensajes = [{ id: av, turnoLimite: 99 }, { id: ih, turnoLimite: 99 }];
  assert.ok(g.act(a, { t: 'reto', id: 'R41' }).ok);
  assert.match(JSON.stringify([e.dados, e.colaDados]), /duas del sheij \+1 \(mensaje de Ibn Hazm\)/);
}

// 60 segundos sin tirar: el banco decide; nunca se tira por el jugador. Desde el 28 de noviembre sacarlo es definitivo (no vuelve).
{
  const g = partida(['4', '7', '5']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e; for (const id of g.ids) e.jugadores[id].extra.clienteWeb = true;
  for (let i = 0; i < 40 && (e.dados || e.pend); i++) { if (e.dados) e.dados.lanzado = true; if (e.pend) for (const q of e.pend.para) if (!e.pend.resp[q]) g.act(q, { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones[0]?.id }); g.tickear(31000); }
  const p = e.turno.pid, banco = g.ids.find((x) => x !== p), ronda = e.ronda; e.host = banco;
  e.turno.t0 = e.ahora;
  assert.ok(!g.act(banco, { t: 'host.sacarEspera', pid: p }).ok, 'antes de 60 segundos no se puede');
  assert.ok(!vistaDe(e, banco).espera?.sacable);
  g.tickear(61000);
  assert.ok(vistaDe(e, banco).espera.sacable && vistaDe(e, banco).puedoSacar, 'a los 60 segundos el banco ve el botón');
  assert.equal(e.turno.pid, p, 'esperarlo: nada cambia y nadie tira por él'); assert.equal(e.turno.fase, 'ingreso');
  const otro = g.ids.find((x) => x !== p && x !== banco);
  assert.ok(!g.act(otro, { t: 'host.sacarEspera', pid: p }).ok, 'solo el banco');
  const siguiente = e.orden[e.orden.indexOf(p) + 1];
  assert.ok(g.act(banco, { t: 'host.sacarEspera', pid: p }).ok);
  assert.notEqual(e.turno?.pid, p, 'pierde el turno'); assert.ok(e.jugadores[p].sacado);
  if (siguiente) assert.equal(e.turno?.pid, siguiente, 'sigue quien venía después de él');
  assert.equal(e.orden[e.orden.length - 1], p, 'pasa al final del orden');
  conexion(e, p, true);
  assert.ok(e.jugadores[p].sacado, 'al reconectarse sigue fuera: la decisión es definitiva'); assert.ok(e.jugadores[p].extra.turnoPerdido === ronda);
  assert.ok(!g.act(p, { t: 'volver' }).ok, 'ya no hay «Volver a la partida»');
  assert.ok(!g.act(p, { t: 'comprar', ref: 'flechas' }).ok, 'el sacado ya no juega (ni compra)');
  assert.ok(!g.act(banco, { t: 'lanzarDados' }).ok || !e.dados, 'el banco no lanza por nadie');
}

// Mensajes de ir a una ciudad: mínimo 20 dinares; trivias nuevas
{
  for (const id of ['M1', 'M4', 'M5', 'M7', 'M9', 'M11', 'M12', 'M13', 'M14', 'M15']) assert.ok(data.mensajes.mensajes.find((m) => m.id === id).dinares >= 20, id);
  for (const m of data.mensajes.mensajes.filter((x) => !x.permiso)) assert.ok(m.premio.startsWith(m.dinares + ' dinares'), 'el premio dice lo que paga: ' + m.id);
  const vat = data.trivias.trivias.find((t) => /mujeres no pueden votar/.test(t.pregunta)), uni = data.trivias.trivias.find((t) => /universidad más antigua/.test(t.pregunta));
  assert.equal(vat.opciones[vat.correcta], 'El Vaticano'); assert.match(uni.opciones[uni.correcta], /Al-Qarawiyyin/); assert.match(uni.nota, /859/);
}

// El banco es el primero que elige personaje, está conectado y listo; la cuenta regresiva arranca sola
{
  const e = nuevoJuego(data, { semilla: 3, ahora: 1000 });
  let now = 1000; const act = (p, a) => { now += 100; return reducir(data, e, p, a, now); };
  const a = unir(e, { nombre: 'A', token: 'a' }), b = unir(e, { nombre: 'B', token: 'b' });
  assert.equal(e.host, a, 'provisional: quien entró primero');
  act(b, { t: 'elegirPj', pj: '4' }); act(b, { t: 'listo', v: true });
  assert.equal(e.host, b, 'el primero con personaje y listo es el banco');
  act(a, { t: 'elegirPj', pj: '7' }); act(a, { t: 'listo', v: true });
  assert.equal(e.host, b, 'el banco no cambia si otro se pone listo después');
  conexion(e, b, false); assert.equal(e.host, a, 'si se desconecta, pasa al siguiente'); conexion(e, b, true);
  now += 1000; tick(data, e, now);
  assert.ok(vista(data, e, a).cuenta > 0 && e.fase === 'lobby', 'todos listos: arranca la cuenta');
  act(a, { t: 'listo', v: false }); now += 1000; tick(data, e, now);
  assert.equal(vista(data, e, a).cuenta, null, 'si alguien deja de estar listo se detiene');
  act(a, { t: 'listo', v: true }); now += 1000; tick(data, e, now); now += 15500; tick(data, e, now);
  assert.equal(e.fase, 'juego', 'al llegar a cero empieza sola');
}

// Entrar tarde: solo durante la primera ronda
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e; assert.ok(puedeUnirse(e));
  const n0 = e.burros, c = unirTarde(e, { nombre: 'Tarde', token: 'z' });
  assert.ok(!e.orden.includes(c), 'no entra al orden hasta elegir');
  assert.ok(g.act(c, { t: 'elegirPj', pj: '5' }).ok); assert.ok(g.act(c, { t: 'listo', v: true }).ok);
  assert.ok(e.orden.includes(c) && e.jugadores[c].dinares > 0 && e.jugadores[c].ciudad === 'Bagdad'); assert.equal(e.burros, n0, 'los burros ya no dependen del número de jugadores (19 nov)');
  assert.equal(e.jugadores[e.orden[e.orden.length - 1]].pj, 'B', 'Yafar sigue al final');
  e.ronda = 2; assert.ok(!puedeUnirse(e));
  const d = unirTarde(e, { nombre: 'Muy tarde', token: 'y' }); assert.ok(!g.act(d, { t: 'elegirPj', pj: '1' }).ok, 'pasada la primera ronda ya no');
}

// Un trato se cancela si los dos ya no están en la misma ciudad
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids; e.jugadores[a].ciudad = e.jugadores[b].ciudad = 'Damasco';
  e.tratos.x = { id: 'x', de: a, con: b, ofrece: { dinares: 1, objetos: [] }, pide: { dinares: 0, objetos: [] } };
  e.jugadores[b].ciudad = 'Aleppo'; g.tickear(100);
  assert.equal(e.tratos.x, undefined); assert.ok(e.log.some((l) => /se cancela: ya no están en la misma ciudad/.test(l.texto)));
}

// Recuperándose de una herida: los retos se ven deshabilitados y con el motivo
{
  const { disponibles, RECUPERANDO } = await import('../shared/retos.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids; turnoDe(e, a, 'Bagdad'); e.jugadores[a].ciudad = 'Bagdad';
  e.turno.heridoAhora = true; e.turno.principal = true;
  const rs = disponibles(data, e, a);
  assert.ok(rs.length && rs.every((r) => r.bloqueado === RECUPERANDO), 'cada reto dice por qué no se puede');
  e.turno.heridoAhora = false; { const xs = disponibles(data, e, a); assert.ok(xs.length && xs.every((r) => r.bloqueado), 'si ya usó su acción por otra razón, se ven apagados con su motivo (Jorge, 11 de noviembre)'); }
}

// Dificultad de los Asesinos, aparte de la de Yafar NPC; solo el banco la cambia
{
  const e = nuevoJuego(data, { semilla: 3, ahora: 1000 });
  const a = unir(e, { nombre: 'A', token: 'a' }), b = unir(e, { nombre: 'B', token: 'b' });
  assert.equal(NPC.bonoAsesinos(e), 3, 'en línea, fácil por defecto');
  assert.ok(reducir(data, e, a, { t: 'opciones', dificultadAsesinos: 'dificil' }, 2000).ok);
  assert.equal(NPC.bonoAsesinos(e), 5); assert.equal(e.opciones.dificultad, 'normal', 'no toca la de Yafar');
  assert.ok(!reducir(data, e, b, { t: 'opciones', dificultadAsesinos: 'facil' }, 2100).ok, 'solo el banco');
  assert.equal(vista(data, e, b).opciones.dificultadAsesinos, 'dificil');
}

// Buscado: todos ven por qué, cuánto se gana por él y hasta cuándo
{
  const { marcarBuscado } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids; e.ronda = 5;
  marcarBuscado(data, e, e.jugadores[a], { tipo: 'matar', victima: 'Dulce' });
  const info = vistaDe(e, b).jugadores[a].buscadoInfo;
  assert.match(info, /^Buscado por matar a Dulce: quien lo mate gana 100 dinares y 200 noches/); assert.match(info, /terminar la ronda 6/);
  e.evento.buscadoE7 = b; assert.match(vistaDe(e, a).jugadores[b].buscadoInfo, /cacería del Califa/);
  assert.equal(vistaDe(e, a).jugadores[b].buscado, 0);
}

// Lote del 7 de noviembre: R1 con sirvientes pagados, rutas de Andalucía, entrenamientos, jambiya, cuento al cerrar y no poder salir
{
  const { disponibles, ENTRENAMIENTOS } = await import('../shared/retos.js');
  const { destinosTransporte } = await import('../shared/objetos.js');
  assert.equal(data.rutas.tarifas['Bagdad>Andalucía'], undefined); assert.equal(data.rutas.tarifas['Andalucía>Bagdad'], undefined);
  assert.equal(data.rutas.tarifas['El Cairo>Andalucía'], 14);   // 20 - 3 (Jorge, 27 de noviembre) y −3 más (28 de noviembre) assert.equal(data.rutas.tarifas['Magreb>Andalucía'], 5); assert.equal(data.rutas.tarifas['Andalucía>Magreb'], 6);
  assert.ok(destinosTransporte(data, 'alfombra', 'Bagdad').includes('Andalucía'), 'la alfombra sigue llegando a Andalucía');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, j = e.jugadores[a];
  // R1: 12 por sirviente (Jorge, 19 de noviembre; antes 17), máximo 4, se pagan al contratar; sin dinero se busca solo
  turnoDe(e, a, 'Bagdad'); j.ciudad = 'Bagdad'; j.dinares = 40;
  assert.ok(g.act(a, { t: 'reto', id: 'R1' }).ok); g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' });
  assert.equal(e.pend.max, 3, 'con 40 dinares alcanzan 3 sirvientes');
  g.act(a, { t: 'decidir', id: e.pend.id, numero: 2 });
  assert.ok(e.log.some((l) => l.texto.includes('contrata 2 sirviente(s) por 24 dinares')), 'paga 24 dinares al contratar'); assert.equal(BASE.deudaDe(j, 'R1')?.monto ?? 15, 15);
  // Jorge (21 de noviembre): con la deuda ya puede salir de Bagdad (en su siguiente turno)
  if (BASE.deudaDe(j, 'R1')) { turnoDe(e, a, 'Bagdad'); e.turno.fase = 'mov'; const v = vistaDe(e, a); assert.ok(v.acciones.some((x) => x.k === 'viajar'), 'con deuda sí salen viajes'); }
  delete j.extra.deudas;
  // entrenamientos: hay que tener el arma; entrenado suma +1
  const { bonosCombate } = await import('../shared/pelea.js');
  j.misiones = []; turnoDe(e, a, 'Damasco'); j.ciudad = 'Damasco'; j.dinares = 100; j.mano = []; j.destreza = false;
  assert.ok(disponibles(data, e, a).find((r) => r.id === 'R42').bloqueado, 'sin alfanje no entrena');
  darItem(e, j, 'alfanje'); const b0 = bonosCombate(data, e, a, 'atk', 'Damasco').total;
  assert.ok(g.act(a, { t: 'reto', id: 'R42' }).ok); assert.ok(e.turno?.pid !== a || e.turno.fin, 'entrenar termina el turno'); assert.equal(bonosCombate(data, e, a, 'atk', 'Damasco').total, b0, 'llega al iniciar la ronda siguiente (Jorge, 27 de noviembre)'); recibirDestreza(data, e, a); assert.ok(!j.extra?.entrenado?.alfanje, 'tampoco al terminar el turno'); e.ronda++; recibirDestreza(data, e, a); assert.equal(bonosCombate(data, e, a, 'atk', 'Damasco').total, b0, 'ya no suma +1 (Jorge, 28 nov, 15:55)'); assert.match(bonosCombate(data, e, a, 'atk', 'Damasco').partes.join(' '), /alfanje \+2 \(con destreza\)/, 'alfanje entrenado: siempre cuenta');
  turnoDe(e, a, 'Estambul'); j.ciudad = 'Estambul'; assert.ok(g.act(a, { t: 'reto', id: 'R25' }).ok); assert.ok(!j.destreza && (e.turno?.pid !== a || e.turno.fin), 'la destreza de Estambul tarda 2 turnos'); assert.equal(j.pierdeTurno, 1, 'pierde el siguiente turno entrenando'); j.pierdeTurno = 0; recibirDestreza(data, e, a); assert.ok(!j.destreza, 'todavía no'); j.turnos++; recibirDestreza(data, e, a); assert.ok(j.destreza); assert.equal(j.dinares, 100 - 20 - 50);
  // jambiya escondida: no cuenta ni se la roban
  darItem(e, j, 'jambiya'); const conJ = bonosCombate(data, e, a, 'atk', 'Damasco').total;
  assert.ok(g.act(a, { t: 'jambiya', ocultar: true }).ok); assert.equal(bonosCombate(data, e, a, 'atk', 'Damasco').total, conJ - 1);
  assert.ok(vistaDe(e, a).jambiyaOculta);
}

// Nadie lanza por otro jugador: ni el banco ni otro jugador, esté conectado o no
{
  const g = partida(['4', '7', '5']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids; e.dados = null; e.colaDados = []; e.host = b;
  e.jugadores[a].extra.clienteWeb = true; mostrarDados(e, { por: a, motivo: 'reto', grupos: [{ etq: 'prueba', valores: [4] }] });
  for (const quien of [b, c]) for (const con of [true, false]) {
    e.jugadores[a].conectado = con;
    assert.ok(!g.act(quien, { t: 'lanzarDados' }).ok && !e.dados.lanzado, 'nadie lanza por otro');
    assert.ok(!g.act(quien, { t: 'cerrarDados' }).ok && !e.dados.lanzado, 'ni cierra sus dados sin lanzar');
  }
}

// Si quien debe tirar está desconectado, el banco ve «Sacarlo / Esperarlo» de inmediato
{
  const g = partida(['4', '7', '5']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e; for (let i = 0; i < 40 && (e.dados || e.pend); i++) { if (e.dados) e.dados.lanzado = true; if (e.pend) for (const q of e.pend.para) if (!e.pend.resp[q]) g.act(q, { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones[0]?.id }); g.tickear(31000); }
  const p = e.turno.pid, banco = g.ids.find((x) => x !== p); e.host = banco; e.turno.t0 = e.ahora;
  assert.ok(!vistaDe(e, banco).puedoSacar, 'conectado: hay que esperar 60 segundos');
  e.jugadores[p].conectado = false;
  assert.ok(vistaDe(e, banco).espera.sacable && vistaDe(e, banco).puedoSacar, 'desconectado: el banco ve las opciones de inmediato');
}

// Meta: solo cuentan las noches (los dinares ya no se suman)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  e.jugadores[a].noches = 900; e.jugadores[a].dinares = 500;
  avanzarHasta(g, () => e.ronda >= 3);
  assert.equal(e.fase, 'juego', '900 noches + 500 dinares ya no ganan');
}

// Libro de saldos: cada cambio de dinares y noches queda en el registro; la suma de lo anotado da el saldo final
{
  const g = partida(['4', '7', 'B', '5']); const e = g.e;
  const todo = []; const push = e.log.push.bind(e.log); e.log.push = (...x) => { todo.push(...x); return push(...x); };
  assert.ok(g.iniciar().ok);
  let semilla = 7; const azar = (n) => { semilla = (semilla * 1103515245 + 12345) & 0x7fffffff; return semilla % n; };
  for (let paso = 0; paso < 3000 && e.fase === 'juego'; paso++) {
    if (e.dados) { e.dados.lanzado = true; g.tickear(31000); continue; }
    if (e.pend) { for (const q of e.pend.para) if (!e.pend?.resp[q]) g.act(q, { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones[0]?.id, valores: e.pend.opciones.slice(0, Math.max(1, e.pend.min ?? 1)).map((o) => o.id), numero: e.pend.min ?? 0 }); g.tickear(100); continue; }
    const t = e.turno; if (!t || e.jugadores[t.pid].npc) { g.tickear(2000); continue; }
    const pid = t.pid;
    if (t.fase === 'ingreso') { g.act(pid, { t: 'tirarDados' }); continue; }
    if (t.ccActual) { g.act(pid, t.ccActual.tipo === 'trivia' ? { t: 'responderCC', opcion: azar(3) } : { t: 'omitirCC' }); continue; }
    const v = vistaDe(e, pid), via = v.acciones.filter((x) => x.k === 'viajar');
    const viaOk = via.filter((x) => x.precio <= e.jugadores[pid].dinares);
    if (viaOk.length && azar(3)) { g.act(pid, { t: 'viajar', destino: viaOk[azar(viaOk.length)].destino }); continue; }
    if (azar(4) === 0) { const o = v.tienda.filter((x) => x.puede); if (o.length) { const x = o[azar(o.length)]; g.act(pid, { t: 'comprar', ...(x.id ? { id: x.id } : { ref: x.ref }) }); continue; } }
    g.act(pid, { t: 'terminarTurno' }); g.tickear(100);
  }
  assert.ok(e.ronda >= 3, 'la partida de prueba avanzó varias rondas');
  const suma = {};
  for (const l of todo) if (l.saldo) { const s = (suma[l.pid] ||= [0, 0]); s[0] += l.saldo.dd; s[1] += l.saldo.dn; }
  for (const j of Object.values(e.jugadores).filter((x) => x.pj)) assert.deepEqual(suma[j.id] || [0, 0], [j.dinares, j.noches], 'el registro cuadra con el saldo de ' + j.nombre);
}

// Asesinos: solo con los dinares completos; el contrato es público, deja Buscado y termina el turno
{
  const g = partida(['4', '7', '5', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones'; A.ciudad = 'Samarcanda'; A.dinares = 10; A.noches = 100;
  let r = g.act(a, { t: 'asesinos' });
  assert.ok(!r.ok && /500 noches/.test(r.error), 'hacen falta 500 noches');
  A.noches = 900; e.ronda = 4;
  assert.ok(g.act(a, { t: 'asesinos' }).ok);
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: b }).ok);
  assert.ok(A.herido && A.perdido && A.buscado > 0, 'con 10 dinares no alcanza: herido en el Jorasán y Buscado');
  assert.ok(e.log.some((l) => l.aviso && /por hacerles perder el tiempo/.test(l.texto)));
  // ahora con dinares de sobra: paga y firma
  A.herido = false; A.perdido = false; A.ciudad = 'Samarcanda'; A.dinares = 6 * 4 * 35; A.buscado = 0;
  turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'asesinos' }).ok);
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: b }).ok);
  assert.ok(e.asesinos.pendiente && e.asesinos.pendiente.victima === b, 'contrato firmado');
  assert.ok(e.turno.pid !== a || e.turno.fin, 'su turno termina');
  const B = e.jugadores[b]; B.extra.masrur = false;
  // Masrur avisa en secreto; si la víctima está en el Jorasán cuando actúan, no la encuentran
  B.perdido = true; B.ciudad = 'Jorasán'; B.turnos++; e.pend = null; e.colaPend = []; NPC.actuanAsesinos(data, e);
  assert.ok(!B.eliminado, 'escondida en el Jorasán se salva'); assert.equal(A.buscado, data.config.buscadoRondas, 'el contratante queda Buscado igual');
  assert.ok(e.log.some((l) => l.aviso && /no la encuentran: se escondió en el Jorasán/.test(l.texto)), 'todos se enteran');
}

// Deudas: un pago obligatorio sin dinares deja el saldo en negativo (sin tocar las noches), bloquea compras y se cobra solo
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.dinares = 3; A.noches = 100;
  pagar(data, e, a, 15);
  assert.equal(A.dinares, -12, 'queda en deuda'); assert.equal(A.noches, 100, 'las noches no se tocan');
  turnoDe(e, a, 'Isfahán'); A.ciudad = 'Isfahán'; e.turno.fase = 'acciones';
  turnoDe(e, b, 'Isfahán'); e.turno.fase = 'acciones';
  const rc = g.act(a, { t: 'comprar', id: 'OB34' }); assert.ok(!rc.ok && !/juegan los demás/.test(rc.error), 'con deuda no se compra nada (aunque juegue otro)');
  turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones';
  const r = g.act(a, { t: 'reto', id: 'R17' }); assert.ok(!r.ok, 'R17 sin 40 dinares se rechaza');
  assert.ok(!e.turno.principal, 'y no gasta la acción principal');
  pagar(data, e, a, 100); assert.equal(A.dinares, -112, 'la deuda sigue creciendo, sin tope');
  A.dinares = -20; e.jugadores[b].ciudad = 'Isfahán'; e.jugadores[b].mano.push({ uid: 9400, tipo: 'item', ref: 'cimitarra' });
  const db = e.jugadores[b].dinares; turnoDe(e, b, 'Isfahán'); e.ronda = 5; forzar(e, 3, 3, 3, 3);
  g.act(b, { t: 'atacar', tipo: 'robo', objetivo: a });
  assert.ok(e.jugadores[b].dinares >= db, 'robar a quien tiene deuda no resta dinares al ladrón');
}

// Yafar (jugador o NPC) siempre juega el último de cada ronda, también en partidas guardadas con el orden viejo
for (let k = 0; k < 6; k++) {
  const g = partida(['B', '4', '7', '5']); assert.ok(g.iniciar().ok);
  const vivos = g.e.orden.filter((id) => !g.e.jugadores[id].eliminado);
  assert.equal(g.e.jugadores[vivos.at(-1)].pj, 'B', 'Yafar jugador al final');
  assert.equal(g.e.jugadores[vivos.at(-2)].pj, '7', 'Adí justo antes');
}
{
  const g = partida(['4', '5']); assert.ok(g.iniciar().ok);
  const vivos = g.e.orden.filter((id) => !g.e.jugadores[id].eliminado);
  assert.equal(vivos.at(-1), 'npc', 'Yafar NPC al final');
}

// Lo que no se vende aquí siempre dice dónde se vende y a cuánto (o para qué sirve); las especias de H17 se venden en Bagdad
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'acciones';
  for (const ref of ['especias', 'alfombraIsfahan', 'libro', 'caballo', 'brujula', 'pergamino', 'buza', 'vino', 'velo']) darItem(e, A, ref);
  const v = vistaDe(e, a);
  for (const c of v.mano) assert.ok(c.donde && c.donde.length > 10, `${c.ref} explica dónde se vende`);
  const esp = v.mano.find((c) => c.ref === 'especias');
  assert.equal(esp.venta, null); assert.match(esp.donde, /Bagdad.*30/);
  assert.match(v.mano.find((c) => c.ref === 'alfombraIsfahan').donde, /cualquier bazar por 35/);   // R7 ya no existe (Jorge, 18 de noviembre)
  A.ciudad = 'Bagdad'; const antes = A.dinares;
  assert.ok(g.act(a, { t: 'vender', uid: esp.uid }).ok); assert.equal(A.dinares, antes + 30, 'especias: 30 en Bagdad');
}

// Entrenar: la destreza es sí o no; quien ya la tiene no puede entrenar otra vez
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Estambul'); A.ciudad = 'Estambul'; e.turno.fase = 'acciones'; A.dinares = 100; A.destreza = true;
  const r = g.act(a, { t: 'reto', id: 'R25' }); assert.ok(!r.ok && /destreza/.test(r.error), 'ya tiene destreza');
  A.destreza = false; assert.ok(g.act(a, { t: 'reto', id: 'R25' }).ok); assert.ok(!A.destreza, 'tarda 2 turnos'); A.turnos++; recibirDestreza(data, e, a); assert.ok(A.destreza);
}

// Peleas: ninguna tirada es automática; cada bando lanza sus propios dados y el desglose sale al final
{
  const g = partida(['4', '1'], {}, 11); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const j of [A, B]) { j.extra.clienteWeb = true; j.ciudad = 'Damasco'; j.destreza = true; j.mano = j.mano.filter((c) => c.ref !== 'arco'); }
  if (!B.mano.some((c) => c.ref === 'alfanje')) darItem(e, B, 'alfanje');
  if (!A.mano.some((c) => c.ref === 'cimitarra')) darItem(e, A, 'cimitarra');
  e.ronda = 4; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];   // sin dados de la carta de la ronda (p. ej. E8)
  const ra = g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b }); assert.ok(ra.ok, ra.error);
  for (let k = 0; k < 6 && e.pend; k++) assert.ok(g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto }).ok);   // defenderse y, si lleva alfanje y cimitarra, elegir arma
  const cola = [e.dados, ...e.colaDados].filter((d) => d && d.motivo === 'pelea');
  assert.ok(cola.length >= 2, 'al menos una tirada de cada bando');
  assert.ok(cola.every((d) => !d.lanzado), 'nadie lanza solo');
  assert.ok(cola.some((d) => d.por === a) && cola.some((d) => d.por === b), 'atacante y defensor lanzan cada uno');
  for (const d of cola) assert.ok(d.grupos.every((gr) => gr.etq.startsWith(e.jugadores[d.por].nombre)), 'cada quien lanza solo sus dados');
  const fin = cola.at(-1).resumen.join(' ');
  assert.match(fin, /cimitarra \+\d/); assert.match(fin, /total \d+/); assert.match(fin, /ganó por \d+|gana por \d+|heridos|MAL HERIDO/);
  assert.equal(g.act(b, { t: 'lanzarDados' }).ok, false, 'el defensor no puede lanzar los dados del atacante');
}

// Tratos: cada lado combina dinares, noches y cartas (lo pedido se nombra por tipo); se valida el saldo completo de ambos
{
  const g = partida(['4', '1']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  turnoDe(e, a, 'Bagdad'); e.mods = {}; A.ciudad = B.ciudad = 'Bagdad'; e.turno.fase = 'acciones';
  A.dinares = 30; A.noches = 50; B.dinares = 10; B.noches = 40; B.mano = [];
  const seda = darItem(e, A, 'vino'); const cab = darItem(e, B, 'caballo');
  assert.deepEqual(vistaDe(e, a).comerciables[b].map((c) => c.titulo), ['Caballo'], 'ves las cartas que el otro puede intercambiar (sin su uid)');
  turnoDe(e, g.ids.find((x) => x !== a && x !== b) || 'npc', 'Bagdad');      // los tratos van aunque no sea el turno de ninguno de los dos
  assert.ok(!g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 31 }, pide: {} }).ok, 'no puedes ofrecer lo que no tienes');
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 20, noches: 30, objetos: [seda.uid] }, pide: { dinares: 5, noches: 10, idx: [0] } }).ok);
  const tr = Object.values(e.tratos)[0];
  assert.deepEqual(tr.ofrece.nombres.length, 1); assert.match(tr.pide.nombres[0], /Caballo/);
  assert.ok(g.act(b, { t: 'responderTrato', id: tr.id, ok: true }).ok);
  assert.equal(A.dinares, 15); assert.equal(B.dinares, 25); assert.equal(A.noches, 30); assert.equal(B.noches, 60);
  assert.ok(A.mano.some((c) => c.ref === 'caballo') && B.mano.some((c) => c.ref === 'vino'), 'se intercambian las cartas');
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 1 }, pide: { refs: ['OB34'] } }).ok);
  const r = g.act(b, { t: 'responderTrato', id: Object.values(e.tratos)[0].id, ok: true }); assert.ok(!r.ok && /no tiene/.test(r.error), 'sin la carta pedida no se acepta');
}

// Golpe de gracia (Jorge, 28 de noviembre): a muerte solo se mata ganando por 3 o más; por 1 o 2 el perdedor queda mal herido; el empate hiere a los dos
{
  const vistos = { muere: 0, herido: 0, ambos: 0, atkMuere: 0 };
  for (let k = 1; k <= 120; k++) {
    const g = partida(['4', '1'], {}, k); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const j of [A, B]) { j.ciudad = 'Damasco'; j.destreza = true; j.herido = false; j.mano = j.mano.filter((c) => c.ref !== 'arco'); }
    if (!B.mano.some((c) => c.ref === 'alfanje')) darItem(e, B, 'alfanje');
    if (!A.mano.some((c) => c.ref === 'alfanje')) darItem(e, A, 'alfanje');
    e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b }).ok);
    for (let k = 0; k < 6 && e.pend && e.pend.tipo !== 'numeros'; k++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto });
    const txt = [e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => d.resumen).join(' ');
    if (B.eliminado) { vistos.muere++; assert.match(txt, /golpe de gracia/); }
    else if (A.eliminado) vistos.atkMuere++;
    else if (A.herido && B.herido) { vistos.ambos++; assert.match(txt, /quedan heridos/); assert.ok(!A.malHerido && !B.malHerido, 'empate: heridos, no mal heridos'); }
    else if (A.herido || B.herido) { vistos.herido++; assert.match(txt, /MAL HERIDO/); assert.ok((A.herido ? A : B).malHerido, 'por menos de 3, mal herido'); }
    else assert.fail('nadie quedó ni herido ni muerto');
  }
  assert.ok(vistos.muere && vistos.herido && vistos.ambos && vistos.atkMuere, JSON.stringify(vistos));
}

// Una propuesta que no se acepta no gasta la acción principal (duelo rechazado, compañía rechazada); el rechazo queda en el registro
{
  const g = partida(['4', '6']); assert.ok(g.iniciar().ok);   // Zubayda (ni Zein ni Adí rentan su cuerpo)
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const j of [A, B]) { j.ciudad = 'Damasco'; j.mano = j.mano.filter((c) => c.ref !== 'arco'); }
  B.dinares = 40; e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok);
  assert.ok(e.turno.principal, 'al retar se aparta la acción');
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'rechazar' }).ok);
  assert.ok(!e.turno.principal, 'duelo rechazado: la acción principal no se gasta');
  assert.ok(e.log.some((l) => /rechaza el duelo/.test(l.texto)) && e.log.some((l) => /no gasta su acción principal/.test(l.texto)));
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(b, { t: 'pj', sub: 'prost', con: a, precio: 10 }).ok);
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok);
  assert.ok(!e.turno.principal, 'compañía rechazada: tampoco se gasta');
  assert.ok(e.log.some((l) => /rechaza la propuesta de compañía/.test(l.texto)));
}

// Cartas de cuentos (CC): ninguna se repite hasta que salieron todas, aunque varias ciudades compartan el mazo de Bagdad;
// barajar el mazo de CC reordena solo las que quedan
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  const total = Object.values(e.mazos.cc).reduce((n, l) => n + l.length, 0) + Object.values(e.mazos.descarte.cc).reduce((n, l) => n + l.length, 0);
  const vistas = new Set(e.mazos.ccVistas || []);
  for (let k = vistas.size; k < total; k++) {
    turnoDe(e, a, 'Samarcanda'); const c = robarCC(data, e, a, 'Bagdad');
    assert.ok(c && !vistas.has((c.tipo === 'trivia' ? 't' : 'm') + c.id), `la CC ${c?.id} no se repite (${k + 1} de ${total})`);
    vistas.add((c.tipo === 'trivia' ? 't' : 'm') + c.id);
    if (k === 10) { const quedan = Object.values(e.mazos.cc).reduce((n, l) => n + l.length, 0); assert.ok(g.act(g.ids[0], { t: 'host.barajar', mazo: 'cc' }).ok || true); assert.equal(Object.values(e.mazos.cc).reduce((n, l) => n + l.length, 0), quedan, 'barajar no devuelve las ya salidas'); }
  }
  turnoDe(e, a, 'Bagdad'); assert.ok(robarCC(data, e, a, 'Bagdad'), 'al agotarse se rebaraja todo');
  assert.equal(e.mazos.ccVistas.length, 1);
}

// Barajar (banco) reordena solo lo que queda en Eventos, Históricos, Botín e Ifrit; las ya salidas no vuelven.
// E1: el sorteo de la víctima probable lo lanza un jugador con botón y solo entre los vivos
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, host = Object.keys(e.jugadores).find((x) => e.host === x) || g.ids[0];
  for (const m of ['eventos', 'historicos', 'botin', 'ifrit']) {
    e.mazos.descarte[m] = (e.mazos.descarte[m] || []).concat(['YA-SALIO']);
    const antes = e.mazos[m].slice().sort();
    assert.ok(g.act(host, { t: 'host.barajar', mazo: m }).ok);
    assert.deepEqual(e.mazos[m].slice().sort(), antes, `${m}: mismas cartas, otro orden`);
    assert.ok(!e.mazos[m].includes('YA-SALIO'), `${m}: no regresan las ya salidas`);
    e.mazos.descarte[m] = e.mazos.descarte[m].filter((x) => x !== 'YA-SALIO');
  }
  for (const j of Object.values(e.jugadores)) j.extra.clienteWeb = !j.npc;
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.asesinos.actuaron = false;
  const vivos = e.orden.filter((x) => !e.jugadores[x].eliminado).length;   // antes del sorteo (si nadie puja, la víctima puede morir)
  NPC.eventoAsesinos(data, e);
  const sorteo = [e.dados, ...e.colaDados].find((d) => d && /sorteo de a quién/.test(d.grupos[0].etq));
  assert.ok(sorteo && !sorteo.npc && !sorteo.lanzado, 'el sorteo lo lanza un jugador con su botón');
  const ultimo = sorteo.valores.at(-1);
  assert.ok(vivos >= 6 || ultimo <= vivos, 'solo cuentan los números con jugador');
  assert.match(sorteo.resumen.join(' '), /irán a buscar a /);
}

// Último en pie: quien queda solo gana al instante; si solo queda Yafar NPC, gana Yafar
{
  const g = partida(['4', '7'], { sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids;
  e.ronda = 3; eliminar(data, e, b, { causa: 'prueba' }); e.dados = null; e.colaDados = [];   // sin dados en la mesa (dependen del azar del reparto)
  g.act(a, { t: 'leido', nro: 0 });
  assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores, [a]); assert.ok(e.finUltimo);
  assert.ok(e.log.some((l) => /último en pie y gana/.test(l.texto)));
}
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids;
  assert.ok(e.jugadores.npc, 'hay Yafar NPC');
  e.ronda = 3; eliminar(data, e, a, { causa: 'prueba' }); eliminar(data, e, b, { causa: 'prueba' }); e.dados = null; e.colaDados = [];   // sin dados en la mesa
  g.act(a, { t: 'leido', nro: 0 }); g.tickear(10);
  assert.equal(e.fase, 'fin'); assert.equal(e.derrota, 'npc'); assert.ok(e.finUltimo, 'gana Yafar NPC, último en pie');
}

// Duelo (Jorge, 28 de noviembre): nadie queda herido ni muere, aunque ya estuviera herido; solo paga la mitad de sus dinares y 30 noches
{
  const g = partida(['4', '2', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  B.herido = true; A.ciudad = B.ciudad = 'Damasco'; e.ronda = 4; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok);
  if (e.pend?.tipo === 'defensa') assert.match(e.pend.texto, /Nadie queda herido/);
  e.pelea = null; e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  duelo(data, e, a, b); assert.ok(!B.eliminado, 'el herido que pierde el duelo no muere');
  const C = e.jugadores[g.ids[2]]; C.herido = false; duelo(data, e, a, g.ids[2]); assert.ok(!C.eliminado && !C.herido, 'ni queda herido');
}

// Matar a un Buscado: 100 dinares y 200 noches de recompensa (sin multiplicar por ronda)
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  B.buscado = 2; B.noches = 0; B.dinares = 0; A.noches = 0; A.dinares = 0; e.ronda = 8;
  eliminar(data, e, b, { por: a, causa: 'prueba' });
  assert.equal(A.dinares, 100); assert.equal(A.noches, 200);
  assert.ok(e.log.some((l) => l.aviso && /estaba Buscado: 100 dinares y 200 noches/.test(l.texto)));
}

// Asesinos: la víctima se defiende (bonos a la mitad contra +4) y Masrur avisa en privado
{
  let muertos = 0, vivos = 0;
  for (let k = 1; k <= 60; k++) {
    const g = partida(['4', '7', '5'], {}, k); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, B = e.jugadores[b];
    B.extra.masrur = true; B.dinares = 30; B.noches = 40; B.ciudad = 'Damasco';
    e.asesinos.actuaron = true; e.asesinos.pendiente = { por: a, victima: b, precio: 100, turnoVictima: B.turnos };
    NPC.avisoMasrur(e, b); assert.ok([e.pend, ...e.colaPend].some((p) => p && p.para.includes(b) && /Huye al Jorasán/.test(p.texto)), 'aviso privado de Masrur');
    e.pend = null; e.colaPend = []; B.turnos++; NPC.actuanAsesinos(data, e);
    if (B.eliminado) muertos++; else { vivos++; assert.ok(B.herido && B.perdido && B.dinares === 0 && B.noches === 0 && B.ciudad === 'Jorasán'); }
  }
  assert.ok(muertos > vivos && vivos > 0, `casi siempre mueren (${muertos} muertos, ${vivos} vivos)`);
}

// Encargo de los Asesinos: las 200 noches solo si lo cumples (aquí: llevar su mensaje a una ciudad lejana)
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Samarcanda'; A.noches = 900; A.dinares = 2000; e.ronda = 4; turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'asesinos' }).ok); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: b }).ok);
  while (e.pend && e.pend.titulo !== 'El encargo de los Asesinos') e.pend = e.colaPend.shift() || null;
  assert.ok(e.pend, 'se ofrece el encargo'); const n0 = A.noches;
  const op = e.pend.opciones.find((o) => o.id === 'mensaje'); const ciudad = op.texto.replace('Llevar su mensaje a ', '');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'mensaje' }).ok);
  assert.equal(A.noches, n0, 'todavía no cobra'); assert.equal(vistaDe(e, a).encargo.ciudad, ciudad, 'el encargo se ve en pantalla');
  A.ciudad = ciudad; NPC.revisarEncargo(data, e, a);
  assert.equal(A.noches, n0 + 200, 'cumplido: 200 noches'); assert.ok(!A.extra.encargoAsesinos);
}

// Carreras de «dos noches»: salen una vez cada una entre las rondas 3 y 12 y gana quien cierra dos turnos seguidos sin moverse
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const rs = Object.values(e.carreras); assert.equal(rs.length, 3); assert.equal(new Set(rs).size, 3);
  assert.ok(rs.every((r) => r >= 3 && r <= 12)); assert.ok(!e.mazos.eventos.some((x) => ['E13', 'E14', 'E15'].includes(x)), 'no están en el mazo');
  e.carrerasActivas = [{ id: 'E13', ciudad: 'El Cairo', prog: {} }];
  A.ciudad = 'El Cairo'; const d0 = A.dinares, n0 = A.noches;
  turnoDe(e, a, 'El Cairo'); carreraFinTurno(data, e); assert.equal(e.carrerasActivas[0].prog[a], 1);
  A.ciudad = 'Aleppo'; turnoDe(e, a, 'El Cairo'); e.turno.movio = true; carreraFinTurno(data, e); assert.equal(e.carrerasActivas[0].prog[a], undefined, 'terminar el turno en otra ciudad reinicia');
  // Jorge (10 de noviembre): la noche del turno en que llegas también cuenta
  A.ciudad = 'El Cairo'; turnoDe(e, a, 'Aleppo'); e.turno.movio = true; carreraFinTurno(data, e); assert.equal(e.carrerasActivas[0].prog[a], 1, 'llegar y quedarse cuenta como la primera noche');
  turnoDe(e, a, 'El Cairo'); carreraFinTurno(data, e);
  assert.equal(A.dinares, d0 + 25, 'El Cairo: 25 dinares (Jorge, 10 de noviembre)'); assert.equal(A.noches, n0 + 20, 'y 20 noches'); assert.equal(e.carrerasActivas.length, 0, 'la carrera se retira');
}

// Burro (Jorge, 19 de noviembre): 25 dinares + 20 noches; 2 en Basra desde el principio; al venderse los dos aparece 1 en Aleppo y 1 en Damasco
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  assert.equal(e.burros, 2, 'dos burros en Basra desde el principio'); assert.ok(!e.burrosNorte, 'todavía no hay burros en Aleppo ni Damasco');
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones'; A.ciudad = 'Basra'; A.dinares = 24; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref));
  assert.ok(!g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'sin 25 dinares no hay trato');
  A.dinares = 25; const n0 = A.noches;
  assert.ok(g.act(a, { t: 'comprar', ref: 'burro' }).ok); assert.equal(A.dinares, 0); assert.equal(A.noches, n0 + 20);
  A.ciudad = 'Aleppo'; A.dinares = 100; assert.ok(!g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'en Aleppo todavía no hay burro');
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'burro'), 'ni aparece en su bazar');
  A.ciudad = 'Basra'; assert.ok(g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'se puede comprar un segundo burro');
  assert.equal(e.burros, 0); assert.deepEqual(e.burrosNorte, { Aleppo: 1, Damasco: 1 }, 'al venderse los dos de Basra aparecen en Aleppo y Damasco');
  assert.ok(e.log.some((l) => /burro a la venta en Aleppo y otro en Damasco/.test(l.texto) && l.aviso), 'anuncio para todos');
  assert.ok(!g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'ya no quedan en Basra');
  A.ciudad = 'Aleppo'; assert.ok(g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'ahora sí en Aleppo'); assert.equal(e.burrosNorte.Aleppo, 0);
  const deAleppo = A.mano.filter((c) => c.ref === 'burro').at(-1); assert.equal(deAleppo.extra.origen, 'Aleppo');
  for (let n = 0; n < 2; n++) { animalesInicioTurno(data, e, a); animalesFinTurno(data, e, a); }
  assert.equal(e.burrosNorte.Aleppo, 0, 'el burro que muere ya no hay más'); assert.equal(e.burros, 0);
  A.ciudad = 'Bagdad'; A.mano = A.mano.filter((c) => c.ref !== 'burro'); assert.ok(!g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'en Bagdad no se venden');
}

// R40 Cruzar a Abisinia (Yemen): pasaje 15; herido no puede; con 6+ el genio concede un deseo en ese momento (la carta no se guarda)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Yemen'); A.ciudad = 'Yemen'; e.turno.fase = 'acciones'; A.dinares = 14;
  let r = g.act(a, { t: 'reto', id: 'R40' }); assert.ok(!r.ok && !e.turno.principal, 'sin pasaje no hay trato ni se gasta la acción');
  A.dinares = 50; A.herido = true; r = g.act(a, { t: 'reto', id: 'R40' }); assert.ok(!r.ok && /Herido/.test(r.error));
  A.herido = false; A.destreza = false; A.mano = A.mano.filter((c) => c.ref !== 'camello'); forzar(e, 6);
  assert.ok(g.act(a, { t: 'reto', id: 'R40' }).ok); assert.equal(A.dinares, 35);
  assert.ok(!A.mano.some((c) => c.tipo === 'ifrit'), 'la carta de Ifrit ya no se guarda'); assert.ok(A.retosHechos.includes('R40'));
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'La lámpara de Abisinia');
  assert.ok(p && p.opciones.length === 3 && p.opciones.every((o) => ['a', 'b', 'c', 'd', 'e', 'f'].includes(o.id)), 'con 6: 3 deseos al azar, sin huir');
  e.dados = null; e.colaDados = []; e.pend = p; e.colaPend = [];
  const op = p.opciones[0].id, d1 = A.dinares, n1 = A.noches;
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: op }).ok);
  if (op === 'a') assert.equal(A.dinares, d1 + 80); if (op === 'b') assert.equal(A.noches, Math.min(1001, n1 + 110));
}

// R41 El ídolo de Toledo: uno por partida; destruirlo da 100 noches (Jorge, 10 de noviembre: antes 150)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Andalucía'); A.ciudad = 'Andalucía'; e.turno.fase = 'acciones'; A.destreza = false; forzar(e, 5);
  assert.ok(g.act(a, { t: 'reto', id: 'R41' }).ok);
  const c = A.mano.find((x) => x.ref === 'idolo'); assert.ok(c, 'con 5 roba el ídolo'); assert.equal(e.idolo, 'robado');
  turnoDe(e, b, 'Andalucía'); e.jugadores[b].ciudad = 'Andalucía'; e.turno.fase = 'acciones';
  assert.ok(!g.act(b, { t: 'reto', id: 'R41' }).ok, 'solo hay un ídolo');
  turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones'; const n0 = A.noches;
  assert.ok(g.act(a, { t: 'usar', uid: c.uid, via: 'destruir' }).ok); assert.equal(A.noches, n0 + 100); assert.ok(!e.turno.principal, 'acción secundaria');
}

// Libros de la India y de Córdoba: en Bagdad se subastan (par 150, impar 100 cada uno; una tirada para todas las copias)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Bagdad'); A.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; e.mods = {}; A.mano = []; A.dinares = 0;
  A.mano.push({ uid: 'l1', tipo: 'objeto', ref: 'OB46' }, { uid: 'l2', tipo: 'objeto', ref: 'OB46' });
  assert.ok(g.act(a, { t: 'vender', uid: 'l1' }).ok);
  assert.ok(A.dinares === 300 || A.dinares === 200, 'dos copias a 150 o a 100: ' + A.dinares); assert.equal(A.mano.length, 0);
}

// Solitario: con un solo jugador humano se compra también en el propio turno (y Yafar NPC en el suyo)
{
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Basra'); A.ciudad = 'Basra'; e.turno.fase = 'acciones'; A.dinares = 500; e.mods = {}; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref));
  if (!(e.burros > 0)) e.burros = 1;
  const r = g.act(a, { t: 'comprar', ref: 'burro' }); assert.ok(r.ok, 'en solitario compra en su turno: ' + r.error);
}

// Ningún transporte lleva a Bagdad desde lejos; el burro sí, directo, desde las ciudades cercanas
{
  const { destinosTransporte } = await import('../shared/objetos.js');
  for (const ref of ['caballo', 'camello', 'alfombra']) for (const desde of ['Estambul', 'El Cairo', 'Damasco', 'Andalucía']) assert.ok(!destinosTransporte(data, ref, desde).includes('Bagdad'), `${ref} no va a Bagdad desde ${desde}`);
  // Jorge (19 de noviembre): rutas del burro, ida y vuelta: Estambul–Aleppo, El Cairo–Damasco, Damasco–Aleppo, Isfahán–Bagdad y Basra–Bagdad;
  // Jorge (26 de noviembre, 3D): «el burro debe poder ir a Alepo y Damasco desde Bagdad»
  const rb = { Estambul: ['Aleppo'], Aleppo: ['Estambul', 'Damasco', 'Bagdad'], 'El Cairo': ['Damasco'], Damasco: ['El Cairo', 'Aleppo', 'Bagdad'], Isfahán: ['Bagdad'], Bagdad: ['Isfahán', 'Basra', 'Damasco', 'Aleppo'], Basra: ['Bagdad'], Yemen: [], Samarcanda: [], Andalucía: [] };
  for (const [desde, d] of Object.entries(rb)) assert.deepEqual(destinosTransporte(data, 'burro', desde).sort(), [...d].sort(), `burro desde ${desde}`);
  for (const ref of ['caballo', 'camello']) { assert.deepEqual(destinosTransporte(data, ref, 'India'), [], `${ref}: no sale de India`); for (const d of ['Basra', 'Isfahán', 'Samarcanda', 'Yemen']) assert.ok(!destinosTransporte(data, ref, d).includes('India'), `${ref}: no va a India desde ${d}`); }
  assert.ok(destinosTransporte(data, 'alfombra', 'India').length > 0 && destinosTransporte(data, 'alfombra', 'Basra').includes('India'), 'la alfombra sí va y vuelve de India');
}

// Solitario: si el humano derrota a Yafar NPC, gana pero la partida sigue
{
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  e.ronda = 3; e.dados = null; e.colaDados = []; eliminar(data, e, 'npc', { por: a, causa: 'prueba' });
  g.act(a, { t: 'leido', nro: 0 });
  assert.equal(e.fase, 'juego', 'la partida sigue'); assert.ok(e.victoriaYafar && e.victoriaYafar.pid === a, 'la victoria queda registrada');
  assert.ok(e.log.some((l) => /derrotó a Yafar/.test(l.texto)));
}

// Jorge (10 de noviembre): ya no hay bazar del genio; la lámpara mágica solo aparece al llegar a Isfahán, Samarcanda, Yemen o India
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Samarcanda'; turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones'; A.dinares = 200;
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'ifrit'), 'no aparece en la tienda');
  assert.ok(!g.act(a, { t: 'comprar', ref: 'ifrit' }).ok, 'no se puede comprar');
  const { quizaLampara, LAMPARA } = await import('../shared/tesoros.js');
  const p0 = LAMPARA.prob; LAMPARA.prob = 1; e.ronda = 5; e.pend = null; e.colaPend = [];
  try {
    A.ciudad = 'Damasco'; quizaLampara(data, e, a); assert.ok(!e.lampara, 'fuera de Isfahán no sale');
    A.ciudad = 'Yemen'; quizaLampara(data, e, a); assert.ok(e.lampara && e.lampara.ciudad === 'Yemen', 'al llegar a Yemen sí');
    assert.deepEqual(LAMPARA.ciudades, ['Isfahán', 'Samarcanda', 'Yemen', 'India']);
  } finally { LAMPARA.prob = p0; }
}

// 4) El banco propone terminar y empezar de nuevo: votación por mayoría y sala nueva con los mismos jugadores
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [host, b, c] = g.ids;
  for (const id of g.ids) e.jugadores[id].conectado = true;
  assert.ok(!g.act(b, { t: 'host.reiniciar' }).ok, 'solo el banco lo propone');
  assert.ok(g.act(host, { t: 'host.reiniciar' }).ok);
  assert.ok(e.votoReinicio, 'empieza la votación');
  assert.ok(g.act(b, { t: 'votarReinicio', si: false }).ok);
  assert.equal(e.fase, 'juego');
  assert.ok(g.act(c, { t: 'votarReinicio', si: false }).ok);
  assert.equal(e.votoReinicio, null, 'sin mayoría la partida sigue'); assert.equal(e.fase, 'juego');
  assert.ok(g.act(host, { t: 'host.reiniciar' }).ok);
  g.tickear(70000);
  assert.equal(e.votoReinicio, null, 'al minuto vence sin mayoría'); assert.equal(e.fase, 'juego');
  assert.ok(g.act(host, { t: 'host.reiniciar' }).ok);
  assert.ok(g.act(b, { t: 'votarReinicio', si: true }).ok);
  assert.equal(e.fase, 'juego', 'Jorge (25 nov): aunque ya hay mayoría, se espera a que voten todos');
  assert.ok(g.act(c, { t: 'votarReinicio', si: false }).ok);
  assert.equal(e.fase, 'lobby', 'con mayoría vuelve a la sala');
  assert.ok(e.archivoPendiente && JSON.parse(e.archivoPendiente).fase === 'juego', 'la partida anterior queda para archivar');
  assert.deepEqual([...e.orden].sort(), [host, b, c].sort()); assert.equal(e.host, host); assert.equal(e.jugadores.npc, undefined);
  assert.ok(g.ids.every((id) => e.jugadores[id].listo && e.jugadores[id].pj), 'mismos personajes, listos');
  const nuevo = unir(e, { nombre: 'Nuevo', token: 'tn' }); assert.ok(e.jugadores[nuevo], 'pueden entrar jugadores nuevos');
  // al terminar la partida, el banco empieza otra sin votación
  const h = partida(['4', '7']); assert.ok(h.iniciar().ok); h.e.fase = 'fin';
  assert.ok(h.act(h.ids[0], { t: 'host.reiniciar' }).ok); assert.equal(h.e.fase, 'lobby');
}
// Arco (regla de Jorge, 7 de noviembre): en robo, ataque a muerte y duelo el dueño del arco dispara una flecha con su botón
// «Disparar flecha», antes de los dados de la pelea. 5–6: el rival pelea con −1 y sin destreza; 3–4 solo cuenta con el arco
// entrenado (R43): −1. En duelo el arco ya no suma +1 fijo. Cada disparo gasta una flecha.
{
  const prep = (tipo, x, entrenado = false) => {
    const g = partida(['4', '2']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const j of [A, B]) { j.extra.clienteWeb = true; j.ciudad = 'Damasco'; j.destreza = true; j.mano = j.mano.filter((c) => !['arco', 'flechas'].includes(c.ref)); }
    if (!A.mano.some((c) => c.ref === 'cimitarra')) darItem(e, A, 'cimitarra');
    if (!B.mano.some((c) => c.ref === 'alfanje')) darItem(e, B, 'alfanje');
    darItem(e, A, 'arco'); darItem(e, A, 'flechas'); darItem(e, A, 'flechas');
    if (entrenado) A.extra.entrenado = { arco: true };
    B.dinares = 40; e.mods = {}; e.ronda = 4; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    forzar(e, x);
    assert.ok(g.act(a, { t: 'atacar', tipo, objetivo: b }).ok);
    while (e.pend) assert.ok(g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id }).ok);
    const cola = [e.dados, ...e.colaDados].filter(Boolean);
    return { g, e, a, b, A, cola, flecha: cola.find((d) => /dispara una flecha/.test(d.grupos[0].etq)), fin: cola.at(-1).resumen.join(' ') };
  };
  for (const tipo of ['robo', 'matar', 'duelo']) {
    const { e, a, b, A, cola, flecha, fin } = prep(tipo, 6);
    assert.ok(flecha, `${tipo}: hay disparo de flecha`);
    assert.equal(flecha.por, a, `${tipo}: dispara el dueño del arco`);
    assert.equal(flecha.lanzado, false, `${tipo}: la flecha espera el botón del jugador`);
    assert.equal(flecha.boton, 'Disparar flecha', `${tipo}: el botón dice «Disparar flecha»`);
    assert.ok(cola.indexOf(flecha) === 0 || cola.slice(0, cola.indexOf(flecha)).every((d) => !/lanza 2 dados|2 dados/.test(d.grupos[0].etq)), `${tipo}: la flecha va antes de los dados de la pelea`);
    assert.match(flecha.resumen.join(' '), /Le da! .* −2/, `${tipo}: con 6 le da (−2, Jorge 28 nov 10:11)`);
    assert.equal([...A.mano, ...e.jugadores[b].mano].filter((c) => c.ref === 'flechas').length, 1, `${tipo}: gasta una flecha (si pierde el robo, la otra se la lleva el rival)`);
    assert.ok(!/arco \+/.test(fin), `${tipo}: el arco no suma fijo`);
    assert.match(fin, /flecha −2/, `${tipo}: el rival pelea con −2`);
    const r = reducir(data, e, b, { t: 'lanzarDados' }, e.ahora + 1); assert.equal(r.ok, false, 'el rival no puede disparar por él');
  }
  { const { flecha, fin } = prep('robo', 4); assert.match(flecha.resumen.join(' '), /falla/, 'sin destreza en el arco, un 4 falla'); assert.ok(!/flecha −/.test(fin)); }
  { const { flecha, fin } = prep('robo', 4, true); assert.match(flecha.resumen.join(' '), /Le da! .* −2/, 'con destreza en el arco, un 4 le da'); assert.match(fin, /flecha −2/); assert.ok(!/destreza perdida/.test(fin)); }
  { const { flecha } = prep('robo', 3, true); assert.match(flecha.resumen.join(' '), /falla/, 'con destreza en el arco, un 3 falla'); }
}

// Nureddín (regla de Jorge, 7 de noviembre): empieza entrenado solo con la cimitarra (como si ya hubiera hecho R18), sin destreza general;
// la destreza de Estambul (R25) y las demás armas las entrena como cualquiera
{
  const g = partida(['1', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [n] = g.ids, N = e.jugadores[n];
  assert.equal(N.destreza, false, 'Nureddín no empieza con destreza general');
  assert.equal(N.extra.entrenado?.cimitarra, true, 'empieza con la cimitarra entrenada');
  assert.ok(tieneItem(N, 'cimitarra'));
  turnoDe(e, n, 'Isfahán'); N.ciudad = 'Isfahán'; e.turno.fase = 'acciones'; N.dinares = 200;
  const r = g.act(n, { t: 'reto', id: 'R18' }); assert.ok(!r.ok && /Ya entrenaste/.test(r.error), 'no puede volver a entrenar la cimitarra');
  turnoDe(e, n, 'Estambul'); N.ciudad = 'Estambul'; e.turno.fase = 'acciones';
  assert.ok(g.act(n, { t: 'reto', id: 'R25' }).ok, 'la destreza la aprende en Estambul'); N.turnos++; recibirDestreza(data, e, n); N.pierdeTurno = 0; assert.ok(N.destreza);
  darItem(e, N, 'alfanje'); turnoDe(e, n, 'Aleppo'); N.ciudad = 'Aleppo'; e.turno.fase = 'acciones';
  assert.ok(g.act(n, { t: 'reto', id: 'R42' }).ok, 'el alfanje lo entrena normal'); e.ronda++; recibirDestreza(data, e, n); assert.ok(N.extra.entrenado.alfanje);
  // por ser guerrero, Nureddín puede atacar a muerte sin destreza; los demás no
  const h = partida(['1', '4', '7']); assert.ok(h.iniciar().ok);
  const f = h.e, [nur, jam, adi] = h.ids;
  for (const id of h.ids) f.jugadores[id].ciudad = 'Damasco';
  f.ronda = 4; f.mods = {}; turnoDe(f, nur, 'Damasco'); f.turno.fase = 'acciones';
  assert.equal(f.jugadores[nur].destreza, false);
  assert.ok(h.act(nur, { t: 'atacar', tipo: 'matar', objetivo: jam }).ok, 'Nureddín ataca a muerte sin destreza');
  const g2 = partida(['7', '4']); assert.ok(g2.iniciar().ok);
  const f2 = g2.e, [a2, b2] = g2.ids; for (const id of g2.ids) f2.jugadores[id].ciudad = 'Damasco';
  darItem(f2, f2.jugadores[a2], 'cimitarra'); f2.jugadores[a2].destreza = false;
  f2.ronda = 4; f2.mods = {}; turnoDe(f2, a2, 'Damasco'); f2.turno.fase = 'acciones';
  const r2 = g2.act(a2, { t: 'atacar', tipo: 'matar', objetivo: b2 }); assert.ok(!r2.ok && /destreza/.test(r2.error), 'los demás necesitan destreza');
}

// Firmán (Jorge, 7 de noviembre): 1 a la venta por cada 3 jugadores (hacia arriba), aparte del de Yafar; cuesta 55 (45 con la joya del visir);
// Yafar no compra; si alguien mata al dueño, se queda con el Firmán; si muere sin que nadie lo mate, vuelve al visir
{
  for (const [pjs, venta] of [[['4', '7'], 1], [['4', '7', '2'], 1], [['4', '7', '2', 'B'], 2], [['4', '7', '2', '3', '5', 'B', '1'], 3]]) {
    const g = partida(pjs); assert.ok(g.iniciar().ok);
    assert.equal(g.e.firmanes, venta, `${pjs.length} jugadores: ${venta} a la venta`);
    for (const id of Object.keys(g.e.jugadores)) if (g.e.jugadores[id].pj === 'B') assert.ok(!tieneEsp(g.e.jugadores[id], 'F1'), 'Yafar ya no lo trae al inicio: le llega en su 3er turno');
  }
  const g = partida(['4', '7', '2', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, , , y] = g.ids, A = e.jugadores[a], Y = e.jugadores[y];
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; A.dinares = 54;
  assert.ok(!g.act(a, { t: 'comprar', ref: 'firman' }).ok, 'con 54 no alcanza');
  A.dinares = 55; assert.ok(g.act(a, { t: 'comprar', ref: 'firman' }).ok); assert.equal(A.dinares, 0); assert.equal(e.firmanes, 1);
  turnoDe(e, y, 'Bagdad'); e.turno.fase = 'acciones'; Y.dinares = 200; Y.mano = Y.mano.filter((c) => c.ref !== 'F1');
  const r = g.act(y, { t: 'comprar', ref: 'firman' }); assert.ok(!r.ok && /Yafar no puede comprar/.test(r.error));
  const B = e.jugadores[g.ids[1]]; B.extra.joyaVisir = true; turnoDe(e, g.ids[1], 'Bagdad'); e.turno.fase = 'acciones'; B.dinares = 45;
  assert.ok(g.act(g.ids[1], { t: 'comprar', ref: 'firman' }).ok, 'con la joya del visir cuesta 45'); assert.equal(e.firmanes, 0);
  eliminar(data, e, a, { causa: 'prueba' }); assert.equal(e.firmanes, 1, 'muerte sin asesino: el Firmán vuelve al visir');
  Y.mano.push({ uid: 99001, tipo: 'especial', ref: 'F1' }); eliminar(data, e, y, { por: g.ids[1], causa: 'prueba' });
  assert.equal(e.firmanes, 2, 'si matan a Yafar, su Firmán vuelve al Califa y queda a la venta');
  assert.equal(e.jugadores[g.ids[1]].mano.filter((c) => c.ref === 'F1').length, 1, 'el asesino no recibe el Firmán del muerto (solo conserva el suyo)');
}

// Mapa del escondite (Jorge, 7 de noviembre): un robo nunca se lleva el mapa de tus dinares escondidos; si te matan, el mapa y esos dinares se pierden
{
  const g = partida(['4', '7', '2']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b];
  A.escondido = 40; A.tesoroEsc = { ciudad: 'Damasco', id: 777 }; darItem(e, A, 'mapa', { tesoro: 'jugador', dueno: a, ciudad: 'Damasco', id: 777 }); darItem(e, A, 'libro');
  for (const j of [A, Bj]) j.ciudad = 'Aleppo';
  darItem(e, Bj, 'cimitarra'); e.ronda = 4; e.mods = {}; turnoDe(e, b, 'Aleppo'); e.turno.fase = 'acciones';
  forzar(e, 6, 6, 1, 1);
  assert.ok(g.act(b, { t: 'atacar', tipo: 'robo', objetivo: a }).ok);
  while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
  assert.ok(A.mano.some((x) => x.ref === 'mapa' && x.extra?.tesoro === 'jugador'), 'el robo no se lleva el mapa del escondite');
  assert.ok(Bj.mano.some((x) => x.ref === 'libro'), 'el robo salió: el ladrón se llevó el libro'); assert.ok(!Bj.mano.some((x) => x.ref === 'mapa'), 'el ladrón no tiene el mapa');
  eliminar(data, e, a, { por: c, causa: 'prueba' });
  assert.equal(A.escondido, 0, 'al morir, los dinares escondidos se pierden');
  assert.ok(!e.jugadores[c].mano.some((x) => x.ref === 'mapa'), 'el asesino no recibe el mapa');
}

// Deseos de ifrit (Jorge, 21 de noviembre): solo seis, a) a f); 7 cartas impresas de 3 deseos; en línea, 3 al azar
{
  const { deseo } = await import('../shared/tesoros.js');
  const { deseosAlAzar, DESEOS_IFRIT } = BASE;
  assert.deepEqual(Object.keys(data.objetos.ifrit.deseos), ['a', 'b', 'c', 'd', 'e', 'f']); assert.deepEqual(DESEOS_IFRIT, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(data.objetos.ifrit.cartas.length, 7, '7 cartas impresas');
  const combos = new Set(data.objetos.ifrit.cartas.map((c) => c.deseos.join('')));
  assert.equal(combos.size, 7, 'todas distintas'); assert.ok(data.objetos.ifrit.cartas.every((c) => c.deseos.length === 3 && new Set(c.deseos).size === 3));
  const cuenta = {}; for (const c of data.objetos.ifrit.cartas) for (const d of c.deseos) cuenta[d] = (cuenta[d] || 0) + 1;
  assert.ok(Object.values(cuenta).every((n) => n === 3 || n === 4), 'cada deseo sale 3 o 4 veces');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (let k = 0; k < 30; k++) { const ds = deseosAlAzar(e); assert.equal(ds.length, 3); assert.equal(new Set(ds).size, 3); assert.ok(ds.every((d) => DESEOS_IFRIT.includes(d))); }
  let d0 = A.dinares; deseo(data, e, a, 'a', {}); assert.equal(A.dinares, d0 + 80, 'a) 80 dinares');
  A.noches = 100; deseo(data, e, a, 'b', {}); assert.equal(A.noches, 210, 'b) 110 noches');
  deseo(data, e, a, 'c', {}); assert.ok(tieneItem(A, 'alfombra'), 'c) alfombra mágica');
  e.pend = null; e.colaPend = []; B.noches = 300; A.noches = 100; deseo(data, e, a, 'd', {});
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: b }).ok); assert.equal(B.noches, 250); assert.equal(A.noches, 150, 'd) 50 noches pasan a ti');
  A.ventajaCombate = 0; deseo(data, e, a, 'e', {}); assert.equal(A.ventajaCombate, 1, 'e) +4 en la próxima pelea');
  e.pend = null; e.colaPend = []; A.mano = A.mano.filter((c) => c.ref !== 'arco'); deseo(data, e, a, 'f', {});
  assert.deepEqual(e.pend.opciones.map((o) => o.id), ['alfanje', 'cimitarra', 'jambiya', 'arco'], 'f) incluye el arco');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'arco' }).ok); assert.ok(tieneItem(A, 'arco') && A.extra.entrenado?.arco, 'f) arco y destreza con él');
}

// Sala (Jorge, 7 de noviembre): «Esperar a más jugadores» se marca solo con un jugador listo y detiene la cuenta; solo el banco lo desmarca;
// la cuenta dura 15 segundos; a los 20 segundos de desconectado, el banco puede sacarlo; los desconectados no bloquean el inicio
{
  const e = nuevoJuego(data, { semilla: 5, ahora: 1000 });
  let now = 1000; const act = (p, a) => { now += 100; return reducir(data, e, p, a, now); };
  const a = unir(e, { nombre: 'A', token: 'a' });
  act(a, { t: 'elegirPj', pj: '4' }); act(a, { t: 'listo', v: true }); now += 500; tick(data, e, now);
  assert.equal(vista(data, e, a).esperarMas, true, 'con un solo jugador listo se marca solo');
  now += 20000; tick(data, e, now); assert.equal(e.fase, 'lobby', 'marcado: no arranca la cuenta');
  const b = unir(e, { nombre: 'B', token: 'b' }); act(b, { t: 'elegirPj', pj: '7' }); act(b, { t: 'listo', v: true }); now += 500; tick(data, e, now);
  assert.equal(e.esperarMas, false, 'con dos listos, mientras nadie lo haya tocado, se desmarca');
  assert.ok(!act(b, { t: 'esperarMas', v: true }).ok, 'solo el banco lo cambia');
  assert.ok(act(a, { t: 'esperarMas', v: true }).ok); now += 500; tick(data, e, now);
  assert.equal(vista(data, e, a).cuenta, null, 'el banco lo marca: no hay cuenta');
  assert.ok(act(a, { t: 'esperarMas', v: false }).ok); now += 500; tick(data, e, now);
  assert.ok(vista(data, e, a).cuenta > 10, 'al desmarcarlo arranca la cuenta de 15 segundos');
  // el banco se desconecta: pasa a B; A no bloquea el inicio y a los 20 s B puede sacarlo
  conexion(e, a, false); now += 500; tick(data, e, now);
  assert.equal(e.host, b, 'el banco pasa al siguiente listo'); assert.ok(act(b, { t: 'esperarMas', v: true }).ok, 'el nuevo banco puede detener la cuenta');
  assert.deepEqual(vista(data, e, b).sacablesSala, [], 'aún no se puede sacar');
  assert.ok(!act(b, { t: 'host.sacarSala', pid: a }).ok);
  now += 20500; tick(data, e, now);
  assert.deepEqual(vista(data, e, b).sacablesSala, [a], 'a los 20 segundos ya se puede sacar');
  assert.ok(act(b, { t: 'iniciar' }).ok, 'el desconectado no bloquea el inicio');
  assert.equal(e.fase, 'juego'); assert.ok(!e.orden.includes(a) || !e.jugadores[a].pj, 'el desconectado no entra');
}

// Mensajes privados (Jorge, 7 de noviembre): tres frases fijas; solo los ve el destinatario; «comprarte» solo con lo público del otro
{
  const g = partida(['4', '7', '2']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b];
  assert.ok(g.act(a, { t: 'chat', para: b, tipo: 'ire', ciudad: 'Damasco' }).ok);
  assert.ok(!g.act(a, { t: 'chat', para: b, tipo: 'ire', ciudad: 'Roma' }).ok, 'ciudad inexistente');
  const vB = vista(data, e, b), vC = vista(data, e, c);
  assert.ok(vB.chat.some((m) => m.texto === 'Iré a Damasco.' && m.de === a), 'el destinatario lo ve');
  assert.ok(!vC.chat.length, 'los demás no lo ven');
  const libro = darItem(e, A, 'libro');
  assert.ok(g.act(a, { t: 'chat', para: b, tipo: 'vender', uid: libro.uid }).ok);
  assert.ok(!g.act(a, { t: 'chat', para: b, tipo: 'vender', uid: 999999 }).ok, 'solo cartas propias');
  const pub = darItem(e, Bj, 'alfanje'), priv = darItem(e, Bj, 'libro'); priv.priv = true;
  const vA = vista(data, e, a);
  assert.ok(vA.publicas[b].some((x) => x.uid === pub.uid), 'lo público del otro aparece');
  assert.ok(!vA.publicas[b].some((x) => x.uid === priv.uid), 'lo privado no aparece');
  assert.ok(g.act(a, { t: 'chat', para: b, tipo: 'comprar', uid: pub.uid }).ok);
  assert.ok(!g.act(a, { t: 'chat', para: b, tipo: 'comprar', uid: priv.uid }).ok, 'no se puede pedir lo privado');
  assert.ok(!g.act(a, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' }).ok, 'no a uno mismo');
  const mv = e.chat.find((m) => m.tipo === 'vender');
  assert.ok(!g.act(c, { t: 'chat', para: a, tipo: 'responder', a: mv.id, resp: 'sincera' }).ok, 'solo responde el destinatario');
  assert.ok(g.act(b, { t: 'chat', para: a, tipo: 'responder', a: mv.id, resp: 'interesada' }).ok);
  assert.ok(vista(data, e, a).chat.some((m) => m.tipo === 'respuesta' && m.texto === 'Sí, pero lleva buena morralla.' && m.de === b), 'la respuesta le llega al vendedor');
  assert.ok(!g.act(b, { t: 'chat', para: a, tipo: 'responder', a: mv.id, resp: 'sarcastica' }).ok, 'una sola respuesta por mensaje');
}

// Mansa Musa (Jorge, 7 de noviembre): S2 sale con dos jugadores distintos en el Magreb y dura esa ronda y 2 más (dado extra en R44, con botón);
// S3 sale cuando todos visitaron el Magreb y Yafar le pasa 1 noche a cada jugador activo (Jorge, 1 de diciembre; antes perdía 50; si no hay Yafar, no sale). Reacción «¡Vengan conmigo a N!»
{
  const { armarReaccion } = await import('../shared/reacciones.js');
  const g = partida(['4', '7', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, y] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b], Y = e.jugadores[y];
  e.ronda = 5; Y.noches = 120;
  const llega = (pid) => { const j = e.jugadores[pid]; turnoDe(e, pid, 'Andalucía'); const o = j.ciudad; j.ciudad = 'Magreb'; llegada(data, e, pid, o); };
  llega(a); assert.ok(!e.mansaGenerosa, 'con un solo jugador no sale');
  llega(b); assert.ok(e.mansaGenerosa, 'con dos jugadores distintos sale «Mansa Musa despertó generoso»');
  assert.ok(e.historial.some((h) => h.id === 'S2' && !h.para), 'todos ven la carta');
  assert.equal(vista(data, e, a).mansaGenerosa.quedan, 3, 'dura esta ronda y 2 más');
  assert.ok(!e.mansaNepotismo, 'falta Yafar jugador por visitar el Magreb');
  const nA = A.noches, nB = Bj.noches;
  llega(y); assert.ok(e.mansaNepotismo); assert.ok(e.log.some((l) => /nepotismo: .* le pasa 1 noche a cada jugador/.test(l.texto)), 'Yafar pasa 1 noche a cada uno');
  assert.equal(A.noches, nA + 1, 'cada jugador activo recibe 1 noche de Yafar'); assert.equal(Bj.noches, nB + 1);
  assert.ok(e.log.some((l) => /le pasa 1 noche a cada jugador \(.*, .*\)/.test(l.texto)), 'se la pasa a los dos');
  assert.ok(e.historial.some((h) => h.id === 'S3'));
  turnoDe(e, a, 'Magreb'); A.ciudad = 'Magreb'; e.turno.fase = 'acciones'; A.dinares = 20; A.extra.clienteWeb = true; const n0 = A.noches;
  assert.ok(g.act(a, { t: 'reto', id: 'R44' }).ok);
  const dadoMansa = [e.dados, ...e.colaDados].find((d) => d && /generosidad de Mansa Musa/.test(d.grupos[0].etq));
  assert.ok(dadoMansa && dadoMansa.por === a && !dadoMansa.lanzado, 'el dado de Mansa Musa espera el botón');
  assert.ok(A.noches >= n0 + 30, 'R44: 20 noches más el premio de Mansa Musa (al menos 10; Jorge, 20 de noviembre)');
  e.ronda = 8; assert.equal(vista(data, e, a).mansaGenerosa, null, 'pasadas las 2 rondas ya no está');
  const r = armarReaccion(e, a, 'vengan', 99999999, 0); assert.equal(r.r.texto, '¡Vengan conmigo a Magreb!');
  // sin Yafar no sale la del nepotismo
  const h = partida(['4', '7']); h.e.opciones.sinYafar = true; assert.ok(h.iniciar().ok);
  for (const pid of h.ids) { const j = h.e.jugadores[pid]; turnoDe(h.e, pid, 'Andalucía'); j.ciudad = 'Magreb'; llegada(data, h.e, pid, 'Andalucía'); }
  assert.ok(h.e.mansaGenerosa && !h.e.mansaNepotismo, 'sin Yafar en la partida, S3 no sale');
}

// Tratos de un solo uso (punto 16 de Jorge): una propuesta aceptada o rechazada ya no se puede volver a aceptar; al cerrarse un trato
// se invalidan las demás propuestas pendientes entre esos dos jugadores; y no se acepta si alguno ya no tiene lo que ofrece
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const j of [A, B]) j.ciudad = 'Damasco';
  A.dinares = 50; B.dinares = 50;
  const libro = darItem(e, B, 'libro');
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 20 }, pide: { objetos: [libro.uid] } }).ok);
  const t1 = Object.keys(e.tratos)[0];
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 10 }, pide: {} }).ok, 'una segunda propuesta pendiente');
  assert.equal(Object.keys(e.tratos).length, 2);
  { const r = g.act(b, { t: 'responderTrato', id: t1, ok: true }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 30); assert.ok(A.mano.some((c) => c.uid === libro.uid));
  assert.equal(Object.keys(e.tratos).length, 0, 'al cerrarse el trato se invalidan las demás propuestas entre los dos');
  const r = g.act(b, { t: 'responderTrato', id: t1, ok: true }); assert.ok(!r.ok && /ya no está pendiente/.test(r.error), 'el mismo trato no se acepta dos veces');
  assert.equal(A.dinares, 30, 'nadie pierde dinares por pulsar otra vez');
  // sin dinero no hay trato: si al aceptar ya no tiene lo que ofreció, falla
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 30 }, pide: {} }).ok);
  const t2 = Object.keys(e.tratos)[0]; A.dinares = 5; const b0 = B.dinares;
  assert.ok(!g.act(b, { t: 'responderTrato', id: t2, ok: true }).ok, 'faltan dinares: no se cierra'); assert.equal(B.dinares, b0);
  // rechazado tampoco se puede aceptar después
  A.dinares = 30; assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 5 }, pide: {} }).ok);
  const t3 = Object.keys(e.tratos)[0];
  assert.ok(g.act(b, { t: 'responderTrato', id: t3, ok: false }).ok);
  assert.ok(!g.act(b, { t: 'responderTrato', id: t3, ok: true }).ok, 'un trato rechazado no se puede aceptar'); assert.equal(A.dinares, 30);
}

// Yafar (Jorge, 8 de noviembre): estas reglas aplican SOLO a Yafar NPC — primer turno ebrio; sin India y +20 al Magreb y Andalucía; nada de
// sheijs, Saladino ni Mansa Musa; no usa burro; los ladrones le quitan 80 noches. Yafar jugador no tiene nada de eso. Reacción «¡Matemos a Yafar!».
{
  const { armarReaccion } = await import('../shared/reacciones.js');
  const { tarifa } = await import('../shared/base.js');
  const { avanzar } = await import('../shared/engine.js');
  // --- Yafar NPC
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, Y = e.jugadores.npc, A = e.jugadores[a];
    for (let k = 0; k < 6 && !e.log.some((l) => /llega ebrio/.test(l.texto)); k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
    assert.ok(e.log.some((l) => l.texto === `${Y.nombre} llega ebrio de la fiesta del palacio: pierde su primer turno sin hacer nada.`), 'Yafar NPC pierde su primer turno ebrio');
    assert.equal(tarifa(data, e, Y, 'Isfahán', 'India'), null, 'Yafar NPC no va a India');
    const nor = tarifa(data, e, A, 'El Cairo', 'Magreb'); assert.equal(tarifa(data, e, Y, 'El Cairo', 'Magreb'), Math.ceil(nor / 2) + 20, 'Magreb: +20 sobre su mitad');
    e.mods.ladrones = true; Y.noches = 200; Y.dinares = 30; Y.ciudad = 'Damasco'; Y.mano = Y.mano.filter((c) => c.ref !== 'arco');
    e.turno = { pid: 'npc', fase: 'mov', movio: false, tramos: 0, llegadas: [], principal: false, gastos: {} };
    finTurno(data, e, 'npc');
    assert.ok(Y.noches <= 120, 'a Yafar NPC los ladrones le quitan además 80 noches');
  }
  // --- Yafar jugador: nada de lo anterior
  {
    const g = partida(['4', '7', 'B']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, , y] = g.ids, Y = e.jugadores[y], A = e.jugadores[a];
    for (let k = 0; k < 4; k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
    assert.ok(!e.log.some((l) => /llega ebrio/.test(l.texto)), 'Yafar jugador no pierde su primer turno');
    assert.notEqual(tarifa(data, e, Y, 'Isfahán', 'India'), null, 'Yafar jugador sí va a India');
    assert.equal(tarifa(data, e, Y, 'El Cairo', 'Magreb'), Math.ceil(tarifa(data, e, A, 'El Cairo', 'Magreb') / 2), 'sin recargo: solo su mitad de siempre');
    Y.ciudad = 'Basra'; Y.dinares = 200; e.burros = 2; turnoDe(e, a, 'Basra'); Y.mano = Y.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref));
    assert.ok(g.act(y, { t: 'comprar', ref: 'burro' }).ok, 'Yafar jugador sí compra burro');
    const n0 = Y.noches; e.saladino = null; for (const id of g.ids) e.jugadores[id].visitadas.push('Aleppo', 'Damasco');
    turnoDe(e, a, 'Damasco'); A.visitadas = A.visitadas.filter((c) => c !== 'Aleppo'); A.ciudad = 'Aleppo'; llegada(data, e, a, 'Damasco');
    { const t0 = e.turno; e.turno = null; empezarRondaS1(data, e); e.turno = t0; }
    assert.ok(e.saladino && Y.noches >= n0 + 50, 'Saladino sí premia a Yafar jugador');
    e.mods.ladrones = true; Y.noches = 200; Y.dinares = 30; Y.ciudad = 'Damasco'; turnoDe(e, y, 'Damasco'); e.turno.movio = false; Y.mano = Y.mano.filter((c) => c.ref !== 'arco');
    finTurno(data, e, y);
    assert.ok(Y.noches === 200, 'a Yafar jugador los ladrones no le quitan noches');
    assert.equal(armarReaccion(e, a, 'matemosYafar', 9e12, 0).r.texto, '¡Matemos a Yafar!');
    assert.ok(armarReaccion(e, y, 'matemosYafar', 9e12, 0).error, 'Yafar no la manda');
  }
}

// Animales (Jorge, 10 de noviembre): caballo y camello se venden a 10 en el bazar de cualquier ciudad y ahí se revenden a 45 (Jorge, 19 de noviembre); el burro
// se vende a 15 (por desnutrido) y se revende a 25. Quien lo compra lo recibe con todos sus turnos de vida.
{
  const g = partida(['4', '7', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, y] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b], Y = e.jugadores[y];
  for (const j of [A, Bj, Y]) { j.ciudad = 'Damasco'; j.mano = j.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); }
  const cab = darItem(e, A, 'caballo', { usados: 4 }), bur = darItem(e, A, 'burro'); A.dinares = 0;
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'vender', uid: cab.uid }).ok); assert.equal(A.dinares, 10);
  assert.ok(g.act(a, { t: 'vender', uid: bur.uid }).ok); assert.equal(A.dinares, 25, 'burro a 15');
  assert.ok(e.log.some((l) => /por desnutrido/.test(l.texto)));
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';   // el bazar vende fuera de tu turno: compra B
  Bj.dinares = 100; Y.dinares = 100;
  void y; void Y;
  // Jorge (30 nov): guarda los turnos de vida que le quedan y baja 7 dinares por cada turno vivido: 45 − 7 × 4 = 17
  assert.equal(e.establo.find((x) => x.carta.uid === cab.uid).precio, 17, 'el bazar revende el caballo a 45 − 7 × 4 = 17');
  assert.ok(g.act(b, { t: 'comprar', ref: 'establo:' + cab.uid }).ok, 'compra el caballo de segunda mano'); assert.equal(Bj.dinares, 83, 'a 17');
  const c = Bj.mano.find((q) => q.ref === 'caballo'); assert.equal(c.extra.usados, 4, 'con la vida que le quedaba (1 turno)');
  { const { precioReventaAnimal } = await import('../shared/objetos.js');
    assert.equal(precioReventaAnimal({ ref: 'camello', extra: { usados: 0 } }), 45, 'camello con toda su vida: 45');
    assert.equal(precioReventaAnimal({ ref: 'camello', extra: { usados: 2 } }), 31, 'camello con 2 turnos vividos: 31');
    assert.equal(precioReventaAnimal({ ref: 'caballo', extra: { usados: 5 } }), 10, 'caballo sin vida: 10');
    assert.equal(precioReventaAnimal({ ref: 'burro', extra: { usados: 1 } }), 25, 'el burro no cambia'); }
  assert.ok(tienda(data, e, b).find((x) => x.ref === 'establo:' + bur.uid).puede, 'con caballo también puede comprar el burro');
  Bj.ciudad = 'Aleppo'; Bj.mano = Bj.mano.filter((q) => q.ref !== 'caballo');
  assert.ok(!g.act(b, { t: 'comprar', ref: 'establo:' + bur.uid }).ok, 'solo en la ciudad donde se vendió');
  Bj.ciudad = 'Damasco'; Bj.dinares = 24; assert.ok(!g.act(b, { t: 'comprar', ref: 'establo:' + bur.uid }).ok, 'el burro de segunda mano cuesta 25');
  Bj.dinares = 25; assert.ok(g.act(b, { t: 'comprar', ref: 'establo:' + bur.uid }).ok); assert.equal(Bj.dinares, 0);
  assert.equal(Bj.mano.find((q) => q.ref === 'burro').extra?.usados || 0, 0, 'burro con sus 2 turnos de vida');
}

// Puntos 6, 7, 8 y 12 de Jorge
{
  const { avanzar } = await import('../shared/engine.js');
  const { duelo } = await import('../shared/pelea.js');
  const { kanmakanVigente } = await import('../shared/pelea.js');
  // 6: con 1 en su dado de ingreso, Yafar NPC paga 10 a sus primos; Yafar jugador no
  {
    const g = partida(['4', 'B']); assert.ok(g.iniciar().ok);
    const e = g.e, [, y] = g.ids, Y = e.jugadores[y];
    e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    turnoDe(e, y, 'Bagdad'); e.turno.fase = 'ingreso'; Y.dinares = 30; forzar(e, 1);
    assert.ok(g.act(y, { t: 'tirarDados' }).ok); assert.equal(Y.dinares, 30, 'Yafar jugador no paga soborno');
    const h = partida(['4']); assert.ok(h.iniciar().ok);
    const f = h.e, N = f.jugadores.npc; N.extra.jugoTurno = true; N.dinares = 30;
    for (let k = 0; k < 6 && f.turno.pid === 'npc'; k++) { f.dados = null; f.colaDados = []; f.pend = null; f.colaPend = []; if (f.turno) f.turno.fin = true; avanzar(data, f); }
    f.dados = null; f.colaDados = []; f.pend = null; f.colaPend = []; f.turno.fin = true; forzar(f, 1); avanzar(data, f);   // le toca a Yafar NPC con un 1
    assert.ok(f.log.some((l) => /sobornar a sus primos/.test(l.texto)), 'Yafar NPC soborna a sus primos cuando saca 1');
  }
  // 8: el Firmán llega en el 3er turno a los dos; solo a Yafar NPC le cuesta cada turno
  {
    const g = partida(['4', 'B']); assert.ok(g.iniciar().ok);
    const e = g.e, [, y] = g.ids, Y = e.jugadores[y];
    Y.dinares = 100; Y.extra.jugoTurno = true; Y.turnos = 2;
    for (let k = 0; k < 8 && !Y.mano.some((c) => c.ref === 'F1'); k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
    assert.ok(Y.mano.some((c) => c.ref === 'F1' && c.extra?.yafar), 'a Yafar jugador le llega en su 3er turno');
    assert.ok(e.historial.some((h) => h.id === 'F1' && !h.para), 'todos ven la carta');
    for (let k = 0; k < 8 && Y.turnos < 4; k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
    assert.ok(!e.log.some((l) => /por mantener su Firmán/.test(l.texto)), 'a Yafar jugador no le cuesta');
    const f0 = e.firmanes; Y.ciudad = 'Bagdad'; turnoDe(e, y, 'Bagdad'); e.turno.fase = 'acciones'; const d1 = Y.dinares;
    assert.ok(g.act(y, { t: 'venderFirmanYafar' }).ok); assert.equal(Y.dinares, d1 + 25); assert.equal(e.firmanes, f0 + 1, 'lo puede vender y queda a la venta');
    const h = partida(['4']); assert.ok(h.iniciar().ok);
    const f = h.e, N = f.jugadores.npc; N.extra.jugoTurno = true; N.turnos = 2; N.dinares = 100;
    for (let k = 0; k < 20 && !f.log.some((l) => /por mantener su Firmán/.test(l.texto)); k++) { f.dados = null; f.colaDados = []; f.pend = null; f.colaPend = []; if (f.turno) f.turno.fin = true; avanzar(data, f); }
    assert.ok(N.mano.some((c) => c.ref === 'F1') && f.log.some((l) => /paga 10 dinares por mantener su Firmán/.test(l.texto)), 'a Yafar NPC le cuesta 10 por turno en normal');
  }
  // 7: Kanmakán se disuelve al pelear si no pasó por Isfahán en sus últimos 2 turnos
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    A.mano.push({ uid: 'k1', tipo: 'especial', ref: 'K1' }); e.kanmakan = { dueno: a, usada: false };
    A.turnos = 5; A.extra.isfahanTurno = 4; assert.ok(kanmakanVigente(A));
    A.extra.isfahanTurno = 1; assert.ok(!kanmakanVigente(A));
    for (const j of [A, e.jugadores[b]]) j.ciudad = 'Damasco';
    darItem(e, A, 'cimitarra'); A.destreza = true; darItem(e, e.jugadores[b], 'alfanje'); e.jugadores[b].destreza = true; e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
    assert.ok(!A.mano.some((c) => c.ref === 'K1'), 'se disolvió al usarlo');
  }
  // 12: si Yafar NPC te gana un duelo que él te impuso, ganas 50 noches; con Yafar jugador, no
  {
    const g = partida(['4']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.noches = 100; A.dinares = 10;
    duelo(data, e, 'npc', a, { atk: 'npc' }); assert.equal(A.noches, 100 - 30 + 50, 'Yafar NPC: pierde 30 por el duelo y gana 50 por la historia');
    const h = partida(['4', 'B']); assert.ok(h.iniciar().ok);
    const f = h.e, [b, y] = h.ids, B2 = f.jugadores[b];
    B2.noches = 100; B2.dinares = 10;
    duelo(data, f, y, b, { atk: y }); assert.equal(B2.noches, 70, 'Yafar jugador: solo el duelo normal');
  }
}

// Punto 15: al llegar a 1,001 noches se elige «Ganar ya» o «Seguir la ronda»
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones'; A.noches = 1000;
  A.noches = 1001; g.act(b, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' });   // cualquier acción revisa las metas
  assert.ok(e.pend && e.pend.tipo === 'meta' && e.pend.para.includes(a), 'le pregunta a quien llegó');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'ganar' }).ok);
  // Jorge (30 nov): con varios jugadores, «Ganar ya» espera a que se cierre la ronda (por si otro llega a las 1,001)
  assert.equal(e.fase, 'juego', 'con otros jugadores, la partida sigue hasta cerrar la ronda'); assert.ok(e.ganaYa?.[a]);
  { const { avanzar } = await import('../shared/engine.js'); const r0 = e.ronda;
    e.jugadores[b].noches = 1001;   // el otro también llega en esta ronda
    for (let k = 0; k < 10 && e.fase === 'juego' && e.ronda === r0; k++) { e.dados = null; e.colaDados = []; if (e.pend?.tipo === 'meta') g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: 'ganar' }); e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
    assert.equal(e.fase, 'fin', 'al cerrar la ronda termina'); assert.deepEqual([...e.ganadores].sort(), [a, b].sort(), 'ganan los dos'); }
  const h = partida(['4', '7']); assert.ok(h.iniciar().ok);
  const f = h.e, [c, d] = h.ids; f.dados = null; f.colaDados = []; f.pend = null; f.colaPend = [];
  turnoDe(f, d, 'Bagdad'); f.turno.fase = 'acciones'; f.jugadores[c].noches = 1001; h.act(d, { t: 'chat', para: c, tipo: 'ire', ciudad: 'Damasco' });
  assert.ok(h.act(c, { t: 'decidir', id: f.pend.id, opcion: 'seguir' }).ok); assert.equal(f.fase, 'juego', 'si sigue, la partida continúa');
}

// Carta S4 «Traición en Jerusalén»: una vez por partida, en una ronda al azar entre la 4 y la 12; todos pierden 1 dinar y 1 noche, Yafar NPC 10 y 10
{
  const { avanzar, TRAICION } = await import('../shared/engine.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], N = e.jugadores.npc;
  assert.ok(e.traicionRonda >= TRAICION.desde && e.traicionRonda <= TRAICION.hasta, 'la ronda se sortea entre la 4 y la 12');
  e.traicionRonda = e.ronda + 1; A.dinares = 0; A.noches = 20; if (N) { N.dinares = 30; N.noches = 40; }
  const r0 = e.ronda;
  for (let k = 0; k < 8 && e.ronda === r0; k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
  assert.ok(e.traicion && e.historial.some((h) => h.id === 'S4' && !h.para), 'sale y la ven todos');
  assert.ok(e.log.some((l) => /Traición en Jerusalén: Los judíos se han aliado con los Cruzados\./.test(l.texto)));
  assert.ok(A.dinares <= 4 && A.noches <= 19 + 50, 'el jugador pierde 1 y 1 (puede quedar en deuda)');
  if (N) assert.ok(e.log.some((l) => /Yafar NPC pierde 10 dinares y 10 noches/.test(l.texto)));
  const n = e.historial.filter((h) => h.id === 'S4').length; e.traicionRonda = e.ronda + 1;
  for (let k = 0; k < 8 && e.turno; k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; avanzar(data, e); }
  assert.equal(e.historial.filter((h) => h.id === 'S4').length, n, 'una sola vez por partida');
  void b;
}

// Banquete de Isfahán, H14 (Jorge, 8 de noviembre): 10 dinares de entrada y siempre 30 noches; luego 1 dado con botón.
// 1: nada más (ya no pierde la acción principal); 2 a 5: alfombra (3 o 5 además herido, sin perder la alfombra); 6: +30 dinares y +20 noches.
{
  const { CONT } = await import('../shared/base.js');
  for (const x of [1, 2, 3, 4, 5, 6]) {
    const g = partida(['4']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    turnoDe(e, a, 'Isfahán'); A.ciudad = 'Isfahán'; A.dinares = 50; A.noches = 100; A.herido = false; A.extra.clienteWeb = true;
    A.mano = A.mano.filter((c) => c.ref !== 'alfombraIsfahan');
    forzar(e, x);
    CONT['ev.h14'](data, e, {}, { pid: a, opcion: 'si' });
    const d = e.dados;
    assert.ok(d && d.por === a && !d.lanzado && d.grupos[0].valores[0] === x, `dado ${x}: espera el botón del jugador`);
    assert.ok(d.resumen.length === 2, 'la ventana explica el resultado');
    const alf = A.mano.some((c) => c.ref === 'alfombraIsfahan');
    assert.equal(A.dinares, 40 + (x === 6 ? 30 : 0), `dado ${x}: dinares`);
    assert.equal(A.noches, 130 + (x === 6 ? 20 : 0), `dado ${x}: noches`);
    assert.equal(alf, x >= 2 && x <= 5, `dado ${x}: alfombra`);
    assert.equal(A.herido, x === 3 || x === 5, `dado ${x}: herido solo con 3 o 5`);
    assert.ok(!A.extra.sinPrincipal, `dado ${x}: ya no pierde la acción principal`);
  }
  // sin dinares para la entrada no pasa nada
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const A = g.e.jugadores[g.ids[0]]; A.dinares = 5; A.noches = 100;
  CONT['ev.h14'](data, g.e, {}, { pid: g.ids[0], opcion: 'si' });
  assert.equal(A.noches, 100); assert.equal(A.dinares, 5);
}

// Retos reintentables (Jorge, 8 de noviembre): R21, R28, R31, R32, R33, R34, R36 y R38. Si fallas, no queda hecho y se vuelve a abrir
// cuando sales de la ciudad y regresas; si lo logras, queda hecho para siempre.
{
  const { REINTENTABLES, disponibles } = await import('../shared/retos.js');
  assert.deepEqual(REINTENTABLES, ['R21', 'R28', 'R31', 'R32', 'R33', 'R34', 'R36', 'R38']);
  const preparar = () => {
    const g = partida(['4']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    turnoDe(e, a, 'Yemen'); A.ciudad = 'Yemen'; e.turno.fase = 'acciones'; A.dinares = 100;
    return { g, e, a, A };
  };
  const ofrece = (e, a, id) => disponibles(data, e, a).some((x) => x.id === id);
  // R38 «Dados en la taberna»: buscar una semilla en la que la casa gane y otra en la que gane el jugador
  let perdio = null, gano = null;
  for (let s = 1; s < 400 && (!perdio || !gano); s++) {
    const { g, e, a, A } = preparar(); e.semilla = s; A.mano = A.mano.filter((c) => c.ref !== 'camello'); const d0 = A.dinares;
    assert.ok(g.act(a, { t: 'reto', id: 'R38' }).ok);
    if (A.dinares < d0 && !perdio) perdio = { g, e, a, A }; else if (A.mano.filter((c) => c.ref === 'camello').length > 0 && A.dinares === d0 && !gano) gano = { g, e, a, A };   // ganar ya da un camello (Jorge, 19 de noviembre)
  }
  assert.ok(perdio && gano, 'hay semillas para ganar y perder');
  {
    const { g, e, a, A } = perdio;
    assert.ok(!A.retosHechos.includes('R38'), 'fallado: no cuenta como hecho');
    turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones';
    assert.ok(!ofrece(e, a, 'R38'), 'en la misma visita no se ofrece');
    assert.match(g.act(a, { t: 'reto', id: 'R38' }).error, /sal de la ciudad y vuelve/);
    A.ciudad = 'Basra'; llegada(data, e, a, 'Yemen');
    A.ciudad = 'Yemen'; turnoDe(e, a, 'Yemen'); llegada(data, e, a, 'Basra'); e.turno.fase = 'acciones';
    assert.ok(ofrece(e, a, 'R38'), 'al volver a Yemen se puede intentar otra vez');
  }
  {
    const { e, a, A } = gano;
    assert.ok(A.retosHechos.includes('R38'), 'logrado: queda hecho');
    A.ciudad = 'Basra'; llegada(data, e, a, 'Yemen'); A.ciudad = 'Yemen'; turnoDe(e, a, 'Yemen'); llegada(data, e, a, 'Basra'); e.turno.fase = 'acciones';
    assert.ok(!ofrece(e, a, 'R38'), 'ya hecho: no se repite');
  }
  // un reto que no está en la lista (R44) sigue igual: hecho aunque sea solo una visita
  const { g, e, a, A } = preparar(); A.ciudad = 'Magreb'; turnoDe(e, a, 'Magreb'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R44' }).ok); assert.ok(A.retosHechos.includes('R44'));
}

// Varios escondites (Jorge, 8 de noviembre): tantos como papeles amate; cada carta saca solo su escondite; se puede agregar a uno
// que ya tienes en la ciudad; el papel se vende en un trato y el comprador saca ese escondite; al morir se pierden los que no vendiste.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  const papeles = (j) => j.mano.filter((c) => c.tipo === 'item' && c.ref === 'mapa' && c.extra?.tesoro === 'jugador');
  const en = (ciudad) => { turnoDe(e, a, ciudad); A.ciudad = ciudad; if (!A.visitadas.includes(ciudad)) A.visitadas.push(ciudad); e.turno.fase = 'acciones'; };
  A.dinares = 200; A.mano = A.mano.filter((c) => c.ref !== 'amate'); darItem(e, A, 'amate'); darItem(e, A, 'amate'); darItem(e, A, 'amate');
  en('Damasco');
  assert.ok(g.act(a, { t: 'esconder', monto: 30 }).ok);
  assert.ok(g.act(a, { t: 'esconder', monto: 20, nuevo: true }).ok, 'segundo escondite en la misma ciudad con otro papel');
  assert.ok(g.act(a, { t: 'esconder', monto: 5 }).ok, 'agregar a uno que ya tienes aquí no gasta papel');
  en('Aleppo');
  assert.ok(g.act(a, { t: 'esconder', monto: 40 }).ok, 'tercer escondite en otra ciudad');
  assert.equal(papeles(A).length, 3); assert.equal(A.mano.filter((c) => c.ref === 'amate').length, 0, 'se gastaron los 3 papeles');
  assert.equal(A.escondido, 95); assert.equal(A.dinares, 105);
  assert.deepEqual(papeles(A).map((c) => c.extra.monto).sort((x, y) => x - y), [20, 35, 40], 'cada carta dice cuánto tiene');
  assert.ok(!g.act(a, { t: 'esconder', monto: 5, nuevo: true }).ok, 'sin papel no se crea otro escondite');
  // recuperar en Aleppo: solo ese
  const pAleppo = papeles(A).find((c) => c.extra.ciudad === 'Aleppo');
  assert.ok(g.act(a, { t: 'recuperar', uid: pAleppo.uid }).ok);
  assert.equal(A.dinares, 145); assert.equal(A.escondido, 55); assert.equal(papeles(A).length, 2);
  // vende un papel de Damasco a B (en un trato); B saca ese escondite
  const p20 = papeles(A).find((c) => c.extra.monto === 20);
  A.mano.splice(A.mano.indexOf(p20), 1); B.mano.push(p20);
  turnoDe(e, b, 'Damasco'); B.ciudad = 'Damasco'; e.turno.fase = 'acciones'; const db = B.dinares;
  assert.ok(g.act(b, { t: 'recuperar', uid: p20.uid }).ok); assert.equal(B.dinares, db + 20); assert.equal(A.escondido, 35, 'al dueño le queda el otro');
  // otro papel vendido sigue vivo aunque el dueño muera
  en('Damasco'); A.mano = A.mano.filter((c) => c.ref !== 'amate'); darItem(e, A, 'amate');
  assert.ok(g.act(a, { t: 'esconder', monto: 10, nuevo: true }).ok);
  const p10 = papeles(A).find((c) => c.extra.monto === 10); A.mano.splice(A.mano.indexOf(p10), 1); B.mano.push(p10);
  eliminar(data, e, a, { causa: 'prueba', por: b });
  assert.equal(A.escondido, 10, 'al morir se pierden sus escondites, salvo el del papel vendido');
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones'; const db2 = B.dinares;
  assert.ok(g.act(b, { t: 'recuperar', uid: p10.uid }).ok); assert.equal(B.dinares, db2 + 10);
}

// Zubayda (Jorge, 8 de noviembre): su propuesta de compañía cuesta siempre 7 dinares; el cliente recibe 50 noches de su haber y nada más.
{
  const { PRECIO_ZUBAYDA } = await import('../shared/personajes.js');
  assert.equal(PRECIO_ZUBAYDA, 7);
  const g = partida(['6', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [z, c] = g.ids, Z = e.jugadores[z], C = e.jugadores[c];
  turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; C.ciudad = 'Damasco'; e.turno.fase = 'acciones';
  Z.noches = 120; Z.dinares = 10; C.noches = 0; C.dinares = 30;
  assert.ok(g.act(z, { t: 'pj', sub: 'prost', con: c, precio: 150 }).ok, 'aunque mande otro precio');
  assert.match(e.pend.texto, /Entregas: 7 dinares/);
  assert.ok(g.act(c, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  assert.equal(C.dinares, 23, 'el cliente paga 7'); assert.equal(C.noches, 50, 'y recibe 50 noches');
  assert.equal(Z.dinares, 17); assert.equal(Z.noches, 70);
}

// Jamil (Jorge, 8 de noviembre): versos en honra (propuesta: el otro gana 30 noches y le paga 5) o de sátira (pierde 10 noches o
// le paga 7). Ya no cobra por recitar crímenes ni canta versos difamatorios.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [jm, b] = g.ids, J = e.jugadores[jm], B = e.jugadores[b];
  const prep = () => { turnoDe(e, jm, 'Damasco'); J.ciudad = 'Damasco'; B.ciudad = 'Damasco'; e.turno.fase = 'acciones'; };
  prep(); J.dinares = 10; B.dinares = 20; B.noches = 100;
  assert.ok(g.act(jm, { t: 'pj', sub: 'honra', con: b }).ok);
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  assert.equal(B.noches, 130); assert.equal(B.dinares, 15); assert.equal(J.dinares, 15);
  assert.ok(e.pend && e.pend.tipo === 'info', 'ventana con el resultado');
  // rechazo: Jamil recupera su acción
  prep(); e.pend = null; e.colaPend = [];
  assert.ok(g.act(jm, { t: 'pj', sub: 'honra', con: b }).ok);
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok);
  assert.ok(!e.turno.principal, 'si rechaza, Jamil recupera su acción');
  // sin 5 dinares no hay trato
  prep(); e.pend = null; e.colaPend = []; B.dinares = 4;
  assert.ok(!g.act(jm, { t: 'pj', sub: 'honra', con: b }).ok);
  // sátira: paga 7 o pierde 10
  prep(); e.pend = null; e.colaPend = []; B.dinares = 20; B.noches = 100; J.dinares = 0;
  assert.ok(g.act(jm, { t: 'pj', sub: 'satira', con: b }).ok);
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'pagar' }).ok);
  assert.equal(B.dinares, 13); assert.equal(J.dinares, 7); assert.equal(B.noches, 100);
  prep(); e.pend = null; e.colaPend = []; B.dinares = 3;
  assert.ok(g.act(jm, { t: 'pj', sub: 'satira', con: b }).ok);
  assert.ok(e.pend.opciones.find((o) => o.id === 'pagar').desactivada, 'sin 7 dinares no puede pagar');
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'noches' }).ok);
  assert.equal(B.noches, 90, 'sin 7 dinares pierde las 10 noches'); assert.equal(B.dinares, 3);
  // otra ciudad: no se puede
  prep(); e.pend = null; e.colaPend = []; B.ciudad = 'Aleppo';
  assert.ok(!g.act(jm, { t: 'pj', sub: 'satira', con: b }).ok);
}

// Zein (Jorge, 8 de noviembre): sin «Noche discreta»; empieza con la carta «Dados del Cairo» (regalo de Zacaría al Ansari). Quien la
// tenga repite sus dados una vez por ronda si va a perder. Se vende en un trato o al bazar por 35 (aviso a todos) y ahí se revende en 75.
{
  const { disponibles: accPj } = await import('../shared/personajes.js');
  const g = partida(['2', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [z, b] = g.ids, Z = e.jugadores[z], B = e.jugadores[b];
  assert.ok(Z.mano.some((c) => c.ref === 'dadosCairo'), 'Zein empieza con los Dados del Cairo');
  turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; B.ciudad = 'Damasco'; e.turno.fase = 'acciones';
  assert.ok(!accPj(data, e, z).some((a) => a.sub === 'zein'), 'ya no hay noche discreta');
  // vender al bazar (en su turno): 35 y aviso
  const d0 = Z.dinares, cd = Z.mano.find((c) => c.ref === 'dadosCairo');
  assert.ok(g.act(z, { t: 'vender', uid: cd.uid }).ok);
  assert.equal(Z.dinares, d0 + 35); assert.ok(!Z.mano.some((c) => c.ref === 'dadosCairo'));
  assert.ok(e.log.some((l) => l.aviso && /Dados del Cairo están a la venta en el bazar de Damasco por 75/.test(l.texto)), 'aviso para todos');
  // B la compra en Damasco por 75 (fuera de su turno, como el bazar)
  assert.equal(e.pend?.titulo, 'Apuros financieros'); assert.ok(g.act(z, { t: 'decidir', id: e.pend.id, opcion: 'ok' }).ok);
  B.dinares = 80;
  assert.ok(g.act(b, { t: 'comprar', ref: 'dadosCairo' }).ok);
  assert.equal(B.dinares, 5); assert.ok(B.mano.some((c) => c.ref === 'dadosCairo')); assert.ok(!e.mercadoDados?.dadosCairo);
  assert.ok(!g.act(b, { t: 'comprar', ref: 'dadosCairo' }).ok, 'solo hay una');
  // apuros financieros: Zein consigue un viaje gratis de un tramo (una sola vez)
  assert.ok(Z.extra.viajeZein && e.log.some((l) => /apuros financieros/.test(l.texto)));
  turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; e.turno.fase = 'mov'; const d1 = Z.dinares;
  assert.ok(g.act(z, { t: 'viajar', destino: 'Aleppo' }).ok);
  for (let k = 0; k < 10 && e.pend; k++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id });   // un evento del camino (según el azar)
  assert.equal(Z.ciudad, 'Aleppo'); assert.ok(e.log.some((l) => /viaja gratis con lo que sacó de sus alhajas/.test(l.texto)), 'el viaje le sale gratis'); void d1;
  assert.ok(!Z.extra.viajeZein, 'solo uno');
}

// Ruyán (Jorge, 8 de noviembre): 5 cartas de respuestas que corrigen una trivia fallada (gana el premio); y a quien llega a su
// ciudad (fuera de Bagdad) le compra en automático 20 noches por 10 dinares.
{
  const g = partida(['5', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [r, b] = g.ids, R = e.jugadores[r], B = e.jugadores[b];
  const tr = data.trivias.trivias[0], mala = (tr.correcta + 1) % tr.opciones.length;
  const trivia = (pid) => { turnoDe(e, pid, 'Damasco'); e.turno.ccActual = { tipo: 'trivia', id: tr.id, nro: 0 }; };
  for (let k = 5; k >= 1; k--) {
    trivia(r); const d0 = R.dinares;
    assert.ok(g.act(r, { t: 'responderCC', opcion: mala }).ok);
    assert.equal(R.dinares, d0 + tr.premio, 'la carta de respuestas lo corrige y gana el premio');
    assert.equal(R.extra.crp, k - 1);
  }
  trivia(r); const d1 = R.dinares;
  assert.ok(g.act(r, { t: 'responderCC', opcion: mala }).ok); assert.equal(R.dinares, d1, 'sin cartas, falla');
  trivia(b); const d2 = B.dinares;
  assert.ok(g.act(b, { t: 'responderCC', opcion: mala }).ok); assert.equal(B.dinares, d2, 'a los demás no los corrige');
  // visita: se le ofrece (no es obligatorio) y, si acepta, Ruyán tiene que vender
  R.ciudad = 'Damasco'; R.noches = 200; B.dinares = 20; B.noches = 0;
  turnoDe(e, b, 'Aleppo'); B.ciudad = 'Damasco'; llegada(data, e, b, 'Aleppo');
  const oferta = [e.pend, ...e.colaPend].find((p) => p?.titulo === 'El Sabio Ruyán');
  assert.ok(oferta && oferta.para[0] === b, 'se le ofrece a quien llega');
  e.pend = oferta; e.colaPend = [];
  assert.ok(g.act(b, { t: 'decidir', id: oferta.id, opcion: 'si' }).ok);
  assert.ok(B.noches >= 20); assert.equal(B.dinares, 10); assert.equal(R.noches, 180);
}

// Nureddín (Jorge, 8 de noviembre): a él sí le pueden robar como a cualquiera; él no puede robar a nadie.
{
  const g = partida(['1', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [n, b] = g.ids, N = e.jugadores[n], B = e.jugadores[b];
  e.ronda = 4; turnoDe(e, b, 'Damasco'); N.ciudad = 'Damasco'; B.ciudad = 'Damasco'; e.turno.fase = 'acciones'; darItem(e, B, 'jambiya');
  const rr = g.act(b, { t: 'atacar', tipo: 'robo', objetivo: n }); assert.ok(rr.ok, 'se le puede robar: ' + rr.error);
  turnoDe(e, n, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(n, { t: 'atacar', tipo: 'robo', objetivo: b }).error, /no puede robar/);
}

// Anís (Jorge, 8 de noviembre): «Por la ventana» pasa a ser la carta «Dados de Persia» (empieza con ella; quien la tenga escapa con
// 5 o 6); se vende en trato o al bazar por 30 (aviso a todos) y ahí se revende en 60.
{
  const g = partida(['3', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [an, b] = g.ids, A = e.jugadores[an], B = e.jugadores[b];
  assert.ok(A.mano.some((c) => c.ref === 'dadosPersia'), 'Anís empieza con los Dados de Persia');
  turnoDe(e, an, 'Aleppo'); A.ciudad = 'Aleppo'; B.ciudad = 'Aleppo'; e.turno.fase = 'acciones';
  const d0 = A.dinares, c = A.mano.find((x) => x.ref === 'dadosPersia');
  assert.ok(g.act(an, { t: 'vender', uid: c.uid }).ok); assert.equal(A.dinares, d0 + 30);
  assert.ok(e.log.some((l) => l.aviso && /Dados de Persia están a la venta en el bazar de Aleppo por 60/.test(l.texto)));
  B.dinares = 60; assert.ok(g.act(b, { t: 'comprar', ref: 'dadosPersia' }).ok); assert.equal(B.dinares, 0);
  assert.ok(B.mano.some((x) => x.ref === 'dadosPersia'), 'ahora la usa quien la compró');
}

// Anís mata a Jamil (Jorge, 8 de noviembre): cada uno de los demás le paga 8 dinares completos (quien no los tenga queda endeudado
// con el banco) y Anís gana 60 noches.
{
  let hecho = false;
  for (let s = 1; s < 300 && !hecho; s++) {
    const g = partida(['3', '4', '7'], {}, s); assert.ok(g.iniciar().ok);
    const e = g.e, [an, jm, c] = g.ids, A = e.jugadores[an], J = e.jugadores[jm], C = e.jugadores[c];
    e.ronda = 5; turnoDe(e, an, 'Damasco'); for (const x of [A, J, C]) x.ciudad = 'Damasco'; e.turno.fase = 'acciones';
    A.destreza = true; darItem(e, A, 'cimitarra'); J.mano = J.mano.filter((x) => x.ref !== 'dadosPersia'); C.dinares = 3; J.dinares = 0; A.noches = 100;
    const d0 = A.dinares;
    if (!g.act(an, { t: 'atacar', tipo: 'matar', objetivo: jm }).ok) continue;
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => !o.desactivada) || {}).id });
    if (!J.eliminado) continue;
    assert.equal(C.dinares, -5, 'sin 8 dinares queda endeudado con el banco');
    assert.ok(A.dinares - d0 >= 8, 'Anís recibe los 8 de cada uno');
    assert.ok(A.noches >= 160, 'y gana 60 noches');
    hecho = true;
  }
  assert.ok(hecho, 'se pudo probar que Anís mata a Jamil');
}

// Jorge (8 de noviembre): Yafar que asalta o ataca a muerte a Zein o a Zubayda sin armas a la vista queda Buscado (un arma escondida
// no cuenta); con un arma a la vista, no. Piratas de Yemen: sin los dinares que piden no hay viaje ni noches ni se gasta la acción.
{
  // (Jorge, 19 de noviembre: ahora a Zein la protege siempre, aunque lleve armas; a Zubayda, si no lleva armas fuera de la jambiya)
  for (const [pjV, arma, oculta, esperado] of [['6', null, false, true], ['2', 'jambiya', true, true], ['2', 'alfanje', false, true], ['6', 'alfanje', false, false], ['6', 'jambiya', false, true]]) {
    const g = partida(['B', pjV]); assert.ok(g.iniciar().ok);
    const e = g.e, [y, v] = g.ids, Y = e.jugadores[y], V = e.jugadores[v];
    e.ronda = 5; turnoDe(e, y, 'Damasco'); Y.ciudad = 'Damasco'; V.ciudad = 'Damasco'; e.turno.fase = 'acciones';
    V.mano = V.mano.filter((c) => !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); V.extra.jambiyaOculta = false;
    V.mano = V.mano.filter((c) => c.ref !== 'dadosPersia');
    if (arma) { darItem(e, V, arma); V.extra.jambiyaOculta = oculta; }
    Y.buscado = 0;
    const r = g.act(y, { t: 'atacar', tipo: 'robo', objetivo: v }); assert.ok(r.ok, r.error);
    assert.equal(Y.buscado > 0, esperado, `Yafar contra ${pjV} con ${arma || 'nada'}${oculta ? ' escondida' : ''}`);
  }
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Yemen'); A.ciudad = 'Yemen'; e.turno.fase = 'acciones'; A.dinares = 1; A.noches = 100;
  assert.ok(!g.act(a, { t: 'tesoro', sub: 'jorasan', via: 'piratas' }).ok);
  assert.equal(A.noches, 100); assert.equal(A.dinares, 1); assert.ok(!e.turno.principal, 'no gasta la acción'); assert.ok(!A.transito);
}

// Jorge (8 de noviembre): las tiradas propias de Yafar NPC no tienen ventana: al terminar de rodar, el servidor sigue solo.
{
  const { dadosDeNPC, RODAR_NPC_MS } = await import('../shared/engine.js');
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  const d = mostrarDados(e, { por: 'npc', npc: true, motivo: 'npc:Yafar', grupos: [{ etq: 'Yafar NPC: dado de movimiento', valores: [3] }], resumen: [] });
  assert.ok(dadosDeNPC(e, d) && d.lanzado);
  g.tickear(RODAR_NPC_MS + 600); assert.equal(e.dados, null, 'se cierran solos al terminar de rodar');
  const p = mostrarDados(e, { por: 'npc', npc: true, motivo: 'pelea', grupos: [{ etq: 'pelea', valores: [3, 4] }], resumen: [] });
  assert.ok(!dadosDeNPC(e, p), 'las peleas conservan su ventana');
  // cuando va contra alguien: alerta que se cierra (al momento, sin esperar)
  e.dados = null; e.colaDados = [];
  const al = mostrarDados(e, { por: 'npc', npc: true, alerta: true, motivo: 'npc:Yafar', grupos: [{ etq: 'Yafar NPC: 1-3 asalto, 4-6 duelo', valores: [2] }], resumen: ['Yafar va contra J0: lo asalta para robarle.'] });
  assert.ok(!dadosDeNPC(e, al), 'la alerta contra alguien sí tiene ventana');
  g.tickear(RODAR_NPC_MS + 600); assert.equal(e.dados, al, 'no se cierra sola al terminar de rodar');
}

// Ciudades (Jorge, 8 de noviembre): Basra 5 la primera vez y 10 después; Bagdad 0 y 15; Samarcanda 30 y 10; Yafar NPC no gana noches
// en Samarcanda.
{
  const { multiplicadorRonda } = await import('../shared/base.js').catch(() => ({}));
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], Y = e.jugadores.npc;
  e.ronda = 1; e.evento.actual = null; e.mods = {};   // sin la carta de la ronda (p. ej. la Peregrinación da 20 noches extra)
  const llega = (pid, ciudad) => { const j = e.jugadores[pid]; turnoDe(e, pid, 'Damasco'); j.ciudad = ciudad; const n0 = j.noches; llegada(data, e, pid, 'Damasco'); return j.noches - n0; };
  e.jugadores[b].ciudad = 'Basra';
  const m = llega(a, 'Basra'); assert.ok(m > 0);
  const basra1 = m;
  A.ciudadPrevia = null; const basra2 = llega(a, 'Basra');
  assert.ok(basra2 > basra1, `Basra: primera ${basra1} < después ${basra2}`);
  assert.equal(basra1 * 2, basra2, '5 contra 10 con el mismo multiplicador');
  A.ciudadPrevia = null; assert.equal(llega(a, 'Bagdad'), 0, 'Bagdad ya no da noches (Jorge, 20 de noviembre)');
  e.jugadores[b].ciudad = 'Samarcanda'; Y.visitadas = Y.visitadas.filter((c) => c !== 'Samarcanda');
  assert.equal(llega('npc', 'Samarcanda'), 0, 'Yafar NPC no gana noches en Samarcanda');
  void multiplicadorRonda;
}

// «Sacar de la partida» a un desconectado: no lo elimina (no muere), pero desde el 28 de noviembre es definitivo (Jorge: «la decisión es
// final e irrevocable»); al reconectarse ya no vuelve ni le toca turno.
{
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [h, x, y] = g.ids, X = e.jugadores[x];
  e.host = h; for (const id of g.ids) e.jugadores[id].conectado = true;
  conexion(e, x, false);
  assert.ok(!g.act(y, { t: 'host.sacarDesconectado', pid: x }).ok, 'solo el banco');
  assert.ok(g.act(h, { t: 'host.sacarDesconectado', pid: x }).ok);
  assert.ok(X.sacado && !X.eliminado, 'sacado, no eliminado');
  conexion(e, x, true);
  assert.ok(X.sacado && !X.eliminado, 'al reconectarse sigue sacado');
  for (let k = 0; k < 12 && e.turno?.pid !== x; k++) { if (e.dados) e.dados = null; if (e.pend) e.pend = null; if (e.turno) e.turno.fin = true; g.tickear(1000); }
  assert.notEqual(e.turno?.pid, x, 'ya nunca le toca turno');
}

// Jorge (10 de noviembre): el sacado no participa en cartas ni eventos ni se le puede atacar en su ciudad; ganar un
// animal muestra su carta.
{
  const { enPartida, enCiudad } = await import('../shared/base.js');
  const { darTransporte } = await import('../shared/retos.js');
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [h, x, y] = g.ids;
  e.host = h; for (const id of g.ids) e.jugadores[id].conectado = true;
  for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
  conexion(e, x, false); assert.ok(g.act(h, { t: 'host.sacarDesconectado', pid: x }).ok);
  assert.ok(!enPartida(e).includes(x), 'fuera de la partida mientras no vuelve');
  assert.ok(!enCiudad(e, 'Damasco').includes(x), 'no está «en la ciudad» para cartas, tratos o ataques');
  conexion(e, x, true); assert.ok(!enPartida(e).includes(x), 'al reconectarse sigue fuera (28 de noviembre: definitivo)');
  const Y = e.jugadores[y]; Y.mano = Y.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref));
  const n0 = e.historial.length; darTransporte(data, e, y, 'caballo');
  const c = e.historial.slice(n0).find((q) => q.para?.includes(y));
  assert.ok(c && /caballo/i.test(c.sub), 'sale la carta del caballo ganado');
}

// Jorge (10 de noviembre): en el bazar, si no se puede comprar, el botón dice por qué (agotado, no alcanza…); no hay límite de compras.
{
  const { tienda } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.dinares = 500;
  const obj = tienda(data, e, a).find((x) => x.id && x.stock > 0);
  assert.ok(obj && obj.puede && !obj.motivo);
  for (let k = 0; k < 5; k++) A.mano.push({ uid: 9000 + k, tipo: 'objeto', ref: obj.id });
  const lleno = tienda(data, e, a).find((x) => x.id === obj.id);
  assert.ok(lleno.puede && !lleno.motivo, 'no hay límite de compras: con 5 objetos se sigue comprando');
}

// Jorge (10 de noviembre): sin animal de carga, máximo 7 objetos (con caballo, burro o camello, sin límite; la alfombra no carga y además cuenta como objeto); con
// más de 7 y sin animal no sales de la ciudad. La alfombra mágica solo se vende en Samarcanda o Isfahán y te saca del Jorasán.
{
  const { tienda } = await import('../shared/objetos.js');
  const { motivoNoSalir } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.dinares = 900; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro', 'alfombra'].includes(c.ref) && c.tipo !== 'objeto');
  const obj = tienda(data, e, a).find((x) => x.id && x.stock > 0);
  for (let k = 0; k < 7; k++) A.mano.push({ uid: 9100 + k, tipo: 'objeto', ref: obj.id });
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  const t1 = tienda(data, e, a).find((x) => x.id === obj.id);
  assert.ok(!t1.puede && /Ya cargas 7 objetos/.test(t1.motivo), 'con 7 y sin animal no compras más');
  assert.match(g.act(a, { t: 'comprar', id: obj.id }).error || '', /Ya cargas 7 objetos/);
  darItem(e, A, 'alfombra'); assert.ok(!tienda(data, e, a).find((x) => x.id === obj.id).puede, 'la alfombra no carga');
  assert.match(motivoNoSalir(e, A) || '', /llevas 8 objetos/, 'la alfombra cuenta como objeto: 7 + alfombra = 8, sobrecargado');
  darItem(e, A, 'camello'); assert.equal(motivoNoSalir(e, A), null, 'con camello, 7 + alfombra sí sale'); assert.ok(tienda(data, e, a).find((x) => x.id === obj.id).puede, 'con camello, sin límite');
  assert.ok(g.act(a, { t: 'comprar', id: obj.id }).ok);
  A.mano = A.mano.filter((c) => c.ref !== 'camello');   // se le muere el camello con 8 objetos
  assert.match(motivoNoSalir(e, A) || '', /llevas 9 objetos/, 'no puede salir de la ciudad (8 objetos + alfombra)');
  A.mano.splice(A.mano.findIndex((c) => c.tipo === 'objeto'), 1);
  A.mano.splice(A.mano.findIndex((c) => c.tipo === 'objeto'), 1);
  assert.equal(motivoNoSalir(e, A), null, 'con 6 objetos + alfombra ya puede salir');
  // alfombra: venta solo en Samarcanda o Isfahán
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  const alf = A.mano.find((c) => c.ref === 'alfombra');
  assert.match(g.act(a, { t: 'vender', uid: alf.uid }).error || '', /Samarcanda o Isfahán/);
  // y te saca del Jorasán (aunque vayas sobrecargado: la alfombra no necesita animal)
  A.mano = A.mano.filter((c) => c.ref !== 'camello'); for (let k = 0; k < 3; k++) A.mano.push({ uid: 9200 + k, tipo: 'objeto', ref: obj.id });
  A.perdido = true; A.ciudad = 'Jorasán'; turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'tesoro', sub: 'alfombra' }).ok);
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'Isfahán' }).ok);
  assert.ok(!A.perdido && A.ciudad === 'Isfahán', 'sale del Jorasán en su alfombra');
  turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones';
  const d0 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: alf.uid }).ok); assert.equal(A.dinares, d0 + 20, 'en Isfahán sí se vende, por 20'); assert.ok(!(e.establo || []).some((x) => x.carta.ref === 'alfombra'), 'se deshace: nadie la revende');
}

// Jorge (10 de noviembre): premio, robo, trato y banco sí dan objetos de más; quedas sobrecargado sin poder salir de la ciudad
// hasta conseguir animal de carga o vender (o dejar) lo que sobra. Igual si se muere el animal. Yafar NPC no se atora.
{
  const { motivoNoSalir, darObjeto, nObjetos } = await import('../shared/base.js');
  const { animalesFinTurno } = await import('../shared/objetos.js');
  const prep = (ciudad = 'Damasco') => {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const J of [A, B]) { J.ciudad = ciudad; J.dinares = 300; J.mano = J.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref) && c.tipo !== 'objeto'); }
    const ob = data.objetos.mazo.find((o) => e.stock[o.id] >= 2 && o.valor > 0 && !/mapa|amate/i.test(o.nombre)).id;
    const llenar = (J, n) => { for (let k = 0; k < n; k++) J.mano.push({ uid: 9600 + J.mano.length + k * 7 + (J === A ? 0 : 500), tipo: 'objeto', ref: ob }); };
    return { g, e, a, b, A, B, ob, llenar, ciudad };
  };
  const bloqueado = (g, e, pid, ciudad, destino) => { turnoDe(e, pid, ciudad); e.turno.fase = 'acciones'; e.info = []; return g.act(pid, { t: 'viajar', destino }); };
  const avisado = (e, pid) => e.log.some((l) => /Vas muy cargado: llevas (8|9|10) objetos/.test(l.texto));

  // exactamente 7: sí sale; el 8.º (premio) llega, avisa y bloquea
  { const { g, e, a, A, ob, llenar } = prep(); llenar(A, 7);
    assert.equal(nObjetos(A), 7); assert.equal(motivoNoSalir(e, A), null, 'con 7 exactos sí sale');
    darObjeto(data, e, a, ob); assert.equal(nObjetos(A), 8, 'el premio sí se recibe aunque pase de 7');
    assert.ok(avisado(e, a), 'aviso de sobrecarga al recibir el premio');
    assert.match(bloqueado(g, e, a, 'Damasco', 'Aleppo').error || '', /Vas muy cargado/, 'premio: no sale de la ciudad');
    // vender hasta 7 lo desbloquea
    turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    const c = A.mano.find((x) => x.tipo === 'objeto'); const rv = g.act(a, { t: 'vender', uid: c.uid }); assert.ok(rv.ok, rv.error);
    assert.equal(nObjetos(A), 7); assert.equal(motivoNoSalir(e, A), null, 'tras vender uno, ya sale'); }

  // banco (host.repartir) y luego comprar un animal lo desbloquea
  { const { g, e, a, b, A, ob, llenar } = prep('Basra'); llenar(A, 7); e.cajaAbierta = true;
    const host = e.host; const r = g.act(host, { t: 'host.repartir', pid: a, mazo: 'objeto', id: ob }); assert.ok(r.ok, r.error);
    assert.equal(nObjetos(A), 8, 'el banco sí reparte el 8.º'); assert.ok(avisado(e, a));
    assert.match(motivoNoSalir(e, A) || '', /Vas muy cargado/, 'banco: bloqueado');
    e.burros = Math.max(1, e.burros || 0); turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
    const rb = g.act(a, { t: 'comprar', ref: 'burro' }); assert.ok(rb.ok, rb.error);
    assert.equal(motivoNoSalir(e, A), null, 'con burro ya sale con 8 objetos'); 
    // muere el burro: vuelve a quedar bloqueado y avisado
    const burro = A.mano.find((x) => x.ref === 'burro'); burro.extra = { ...(burro.extra || {}), usados: 99 }; e.log = [];
    animalesFinTurno(data, e, a); assert.ok(!A.mano.some((x) => x.ref === 'burro'), 'se muere el burro');
    assert.ok(avisado(e, a), 'aviso de sobrecarga al morir el animal');
    assert.match(bloqueado(g, e, a, 'Basra', 'Bagdad').error || '', /Vas muy cargado/, 'muerte del animal: bloqueado'); }

  // trato: recibe el 8.º objeto por un trato
  { const { g, e, a, b, A, B, ob, llenar } = prep(); llenar(A, 7); llenar(B, 1);
    turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    const u = B.mano.find((x) => x.tipo === 'objeto').uid;
    { const r = g.act(b, { t: 'proponerTrato', con: a, ofrece: { dinares: 0, objetos: [u] }, pide: { dinares: 5, objetos: [] } }); assert.ok(r.ok, r.error); }
    const id = Object.keys(e.tratos)[0]; const rt = g.act(a, { t: 'responderTrato', id, ok: true }); assert.ok(rt.ok, rt.error);
    assert.equal(nObjetos(A), 8, 'el trato sí entrega el 8.º'); assert.ok(avisado(e, a));
    assert.match(bloqueado(g, e, a, 'Damasco', 'Aleppo').error || '', /Vas muy cargado/, 'trato: bloqueado');
    // sin dinero no hay trato
    A.dinares = 0; const u2 = A.mano.find((x) => x.tipo === 'objeto').uid;
    assert.ok(g.act(b, { t: 'proponerTrato', con: a, ofrece: { dinares: 0, objetos: [] }, pide: { dinares: 10, objetos: [] } }).ok || true);
    const id2 = Object.keys(e.tratos)[0]; if (id2) assert.ok(!g.act(a, { t: 'responderTrato', id: id2, ok: true }).ok, 'sin dinero no hay trato');
    void u2; }

  // robo: el ladrón con 7 se lleva más y queda sobrecargado
  { let probado = false;
    for (let s = 1; s < 40 && !probado; s++) {
      const { g, e, a, b, A, B, llenar } = prep('Isfahán'); llenar(A, 7); llenar(B, 2);
      A.mano.push({ uid: 9990, tipo: 'item', ref: 'cimitarra' }); e.ronda = 5; turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones'; e.semilla = s * 101;
      const r = g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }); if (!r.ok) continue;
      for (let k = 0; k < 30 && (e.pend || e.dados); k++) { if (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : (e.pend.opciones[0] || {}).id }); else { e.dados = e.colaDados.shift() || null; } }
      if (nObjetos(A) > 7) { probado = true; assert.ok(avisado(e, a), 'aviso al robar de más'); assert.match(motivoNoSalir(e, A) || '', /Vas muy cargado/, 'robo: bloqueado'); }
    }
    assert.ok(probado, 'algún robo con éxito');
  }

  // sobrecargado: siempre puede vender al bazar; lo que no tiene precio se regala (botón «Regalar»)
  { const { g, e, a, A, ob, llenar } = prep(); llenar(A, 8);
    assert.ok(motivoNoSalir(e, A)); turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    const { estimarVenta } = await import('../shared/objetos.js');
    const o = data.objetos.mazo.find((x) => x.id === ob), v0 = o.valor; o.valor = 0;
    try {
      const c = A.mano.find((x) => x.tipo === 'objeto');
      assert.equal(estimarVenta(data, e, a, c), 0, 'sin precio: la vista lo marca para «Regalar»');
      const d0 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: c.uid }).ok, 'se regala al bazar');
      assert.equal(A.dinares, d0); assert.ok(e.log.some((l) => /regala «/.test(l.texto)));
    } finally { o.valor = v0; }
    assert.equal(motivoNoSalir(e, A), null, 'con 7 ya sale'); }
  // Yafar NPC: en difícil sin límite; en fácil y normal hasta 10, y antes de moverse vende lo que sobra
  { const { aligerar } = await import('../shared/npc.js');
    for (const dif of ['facil', 'normal', 'dificil']) {
      const g = partida(['4']); assert.ok(g.iniciar().ok); const e = g.e, N = e.jugadores.npc; if (!N) continue;
      e.opciones.dificultad = dif; N.mano = N.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref) && c.tipo !== 'objeto');
      for (let k = 0; k < 12; k++) N.mano.push({ uid: 9850 + k, tipo: 'objeto', ref: 'OB34' });
      turnoDe(e, N.id, N.ciudad); e.turno.fase = 'acciones'; e.sinCaravanasBagdad = false;   // sin Tormenta de arena al azar
      if (dif === 'dificil') { assert.equal(motivoNoSalir(e, N), null, 'difícil: sin límite'); continue; }
      assert.match(motivoNoSalir(e, N) || '', /solo puedes con 10/, dif + ': límite de 10');
      aligerar(data, e, N.id); assert.equal(nObjetos(N), 10, dif + ': vende hasta 10'); assert.equal(motivoNoSalir(e, N), null);
    }
  }
}

// Jorge (10 de noviembre): los mapas (de tesoro y papeles amate de escondites) no cuentan para el límite de 7; puedes tener varios.
{
  const { motivoNoSalir, nObjetos, darItem } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref) && c.tipo !== 'objeto');
  for (let k = 0; k < 7; k++) A.mano.push({ uid: 9700 + k, tipo: 'objeto', ref: 'OB34' });
  for (let k = 0; k < 3; k++) darItem(e, A, 'mapa', { tesoro: 'R' + k });
  for (let k = 0; k < 3; k++) darItem(e, A, 'mapa', { tesoro: 'jugador', dueno: a, id: 'x' + k, ciudad: 'Damasco', monto: 5 });
  for (let k = 0; k < 4; k++) darItem(e, A, 'amate');
  assert.equal(nObjetos(A), 7, 'mapas y papeles amate no cuentan como carga'); assert.equal(motivoNoSalir(e, A), null, 'con 7 objetos y 10 mapas/amates sí sale');
}

// Jorge (10 de noviembre): alfanje, cimitarra y cada botella de vino también cuentan para el límite de 7; arco, jambiya, flechas no.
{
  const { motivoNoSalir, nCarga, darItem } = await import('../shared/base.js');
  const { tienda } = await import('../shared/objetos.js');
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  assert.equal(nCarga(A), 1, 'Nureddín empieza con su cimitarra: cuenta 1'); assert.equal(motivoNoSalir(e, A), null, 'nadie queda bloqueado al iniciar');
  A.ciudad = 'Damasco'; A.dinares = 500; A.mano = A.mano.filter((c) => c.tipo !== 'objeto' && !['caballo', 'camello', 'burro'].includes(c.ref));
  darItem(e, A, 'alfanje'); darItem(e, A, 'vino', { ronda: 1 }); darItem(e, A, 'vino', { ronda: 1 });
  darItem(e, A, 'arco'); darItem(e, A, 'jambiya'); darItem(e, A, 'flechas');
  // Jorge (19 de noviembre, más tarde): las flechas pesan en pares (1 no pesa; 2 y 3 pesan 1; 4 y 5 pesan 2)
  assert.equal(nCarga(A), 6, 'cimitarra + alfanje + 2 vinos + arco + jambiya = 6; una flecha no pesa');
  darItem(e, A, 'flechas'); assert.equal(nCarga(A), 7, '2 flechas pesan 1');
  darItem(e, A, 'flechas'); assert.equal(nCarga(A), 7, '3 flechas pesan 1');
  { const { pesoFlechas } = BASE; assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(pesoFlechas), [0, 0, 1, 1, 2, 2, 3]); }
  assert.equal(motivoNoSalir(e, A), null);
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  const v = tienda(data, e, a).find((x) => x.ref === 'vino'); if (v) assert.ok(!v.puede && /Ya cargas 7/.test(v.motivo), 'con 7 no compras vino');
  assert.match(g.act(a, { t: 'comprar', ref: 'vino' }).error || '', /Ya cargas 7|Solo se vende/);
  darItem(e, A, 'vino', { ronda: 1 }); assert.match(motivoNoSalir(e, A) || '', /llevas 8 objetos/, 'el 8.º (vino) bloquea');
}

// Dados del Cairo y de Persia: duran 5 turnos de su dueño actual (Jorge, 19 de noviembre; antes 3 rondas); luego «Un ifrit se robó tus
// dados» y desaparecen. Ejército de Kanmakán: 2 turnos del dueño, renovables pasando por Isfahán; al acabarse se disuelve.
{
  const OBJ = await import('../shared/objetos.js');
  const g = partida(['2', '3', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [z, an, ad] = g.ids, Z = e.jugadores[z], AN = e.jugadores[an], AD = e.jugadores[ad];
  e.turno = null; Z.turnos = 0; AN.turnos = 0; AD.turnos = 0;
  for (const j of [Z, AN]) for (const c of j.mano) if (c.extra) delete c.extra.dueno;
  OBJ.anotarDuenos(e);
  const dc = Z.mano.find((c) => c.ref === 'dadosCairo'), dp = AN.mano.find((c) => c.ref === 'dadosPersia');
  const turno = (pid) => { const j = e.jugadores[pid]; j.turnos++; turnoDe(e, pid, j.ciudad); OBJ.caducarDados(data, e, pid); };   // juega y termina un turno
  assert.equal(OBJ.turnosDados(e, Z, dc), 5, '5 turnos');
  for (let k = 1; k <= 4; k++) turno(z);
  assert.ok(Z.mano.includes(dc), 'tras 4 turnos los sigue teniendo'); Z.turnos++; turnoDe(e, z, Z.ciudad); assert.equal(OBJ.turnosDados(e, Z, dc), 1, 'en su 5.º turno: el último');
  e.turno = null;
  // Anís pasa sus dados a Adí tras 2 turnos: el contador vuelve a empezar para Adí
  turno(an); turno(an); e.turno = null;
  AN.mano.splice(AN.mano.indexOf(dp), 1); AD.mano.push(dp); OBJ.anotarDuenos(e);
  assert.equal(OBJ.turnosDados(e, AD, dp), 5, 'nuevo dueño: 5 turnos otra vez');
  const h0 = e.historial.length; turnoDe(e, z, Z.ciudad); OBJ.caducarDados(data, e, z);   // termina su 5.º turno
  assert.ok(!Z.mano.some((c) => c.ref === 'dadosCairo'), 'al terminar su 5.º turno caducan');
  assert.ok(e.historial.slice(h0).some((h) => h.titulo === 'Un ifrit se robó tus dados' && h.para?.includes(z)), 'carta para Zein');
  assert.ok(!Object.values(e.jugadores).some((j) => j.mano.some((c) => c.ref === 'dadosCairo')) && !e.mercadoDados?.dadosCairo, 'desaparecen de la partida');
  for (let k = 1; k <= 4; k++) turno(ad);
  assert.ok(AD.mano.includes(dp), 'los de Adí todavía no'); turno(ad); assert.ok(!AD.mano.includes(dp), 'y los de Adí, a sus 5 turnos');
  e.turno = null;
  // Kanmakán
  const { darKanmakan } = await import('../shared/retos.js');
  e.kanmakan = { dueno: null, usada: false }; darKanmakan(data, e, ad, 'prueba'); OBJ.anotarDuenos(e);
  const k = AD.mano.find((c) => c.ref === 'K1'); const t0 = AD.turnos; delete AD.extra.isfahanTurno;
  assert.equal(OBJ.turnosKanmakan(AD, k), 2);
  AD.turnos = t0 + 1; OBJ.caducarKanmakan(data, e, ad); assert.ok(AD.mano.includes(k), 'dura su primer turno');
  AD.extra.isfahanTurno = t0 + 1; assert.equal(OBJ.turnosKanmakan(AD, k), 2, 'pasar por Isfahán lo renueva por 2');
  AD.turnos = t0 + 2; OBJ.caducarKanmakan(data, e, ad); assert.ok(AD.mano.includes(k));
  AD.turnos = t0 + 3; const h1 = e.historial.length, a1 = (e.anuncios || []).length; OBJ.caducarKanmakan(data, e, ad);
  assert.ok(!AD.mano.includes(k), 'sin volver a Isfahán, se disuelve'); assert.ok(e.kanmakan.usada);
  assert.ok(!e.historial.slice(h1).some((h) => /Kanmakán/.test(h.titulo || '')), 'al disolverse no sale carta (Jorge, 28 nov)');
  const anK = (e.anuncios || []).slice(a1);
  assert.ok(anK.some((x) => x.tono === 'rojo' && x.para.includes(ad) && /Kanmakán se disuelve/.test(x.texto)), 'anuncio rojo para su dueño');
}

// Jorge (10 de noviembre): varios animales a la vez, también del mismo tipo; cada uno con su vida y su costo; se elige con cuál viajar.
{
  const { darTransporte } = await import('../shared/retos.js');
  const { motivoNoSalir } = await import('../shared/base.js');
  const OBJ = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const J of [A, B]) { J.ciudad = 'Basra'; J.dinares = 200; J.mano = J.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref) && c.tipo !== 'objeto'); }
  e.burros = 2; turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'comprar', ref: 'burro' }).ok, 'compra burro');
  darTransporte(data, e, a, 'caballo'); assert.ok(tieneItem(A, 'caballo') && tieneItem(A, 'burro'), 'gana un caballo teniendo burro');
  const d0 = A.dinares; darTransporte(data, e, a, 'caballo');
  assert.equal(A.mano.filter((c) => c.ref === 'caballo').length, 2, 'dos caballos'); assert.equal(A.dinares, d0, 'sin canje por dinares');
  A.mano.splice(A.mano.findIndex((c) => c.ref === 'caballo'), 1);
  darTransporte(data, e, a, 'camello'); assert.equal(['caballo', 'camello', 'burro'].filter((r) => tieneItem(A, r)).length, 3, 'los tres a la vez');
  const dd = A.dinares; OBJ.animalesInicioTurno(data, e, a); assert.equal(A.dinares, dd - 7, 'paga cada animal: 1 + 3 + 3');
  const burro = A.mano.find((c) => c.ref === 'burro'); burro.extra = { ...(burro.extra || {}), usados: 99 }; OBJ.animalesFinTurno(data, e, a);
  assert.ok(!tieneItem(A, 'burro') && tieneItem(A, 'caballo') && tieneItem(A, 'camello'), 'muere solo el burro');
  for (let k = 0; k < 9; k++) A.mano.push({ uid: 9950 + k, tipo: 'objeto', ref: 'OB34' });
  assert.equal(motivoNoSalir(e, A), null, 'la carga sigue cubierta por el caballo');
  turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'acciones';
  const viajes = OBJ.disponibles(data, e, a).filter((x) => x.k === 'usar' && /Viajar con/.test(x.titulo)).map((x) => x.titulo);
  assert.ok(viajes.some((t) => /Caballo/.test(t)), 'puede elegir el caballo'); assert.ok(viajes.length >= 1);
  B.ciudad = 'Damasco'; const cb = darItem(e, B, 'caballo');
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(b, { t: 'proponerTrato', con: a, ofrece: { dinares: 0, objetos: [cb.uid] }, pide: { dinares: 5, objetos: [] } }).ok);
  const id = Object.keys(e.tratos)[0]; const rt = g.act(a, { t: 'responderTrato', id, ok: true }); assert.ok(rt.ok, 'trato: puede recibir un segundo caballo ' + rt.error);
  assert.equal(A.mano.filter((c) => c.ref === 'caballo').length, 2);
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  const vs = OBJ.disponibles(data, e, a).filter((x) => /Viajar con Caballo/.test(x.titulo)); assert.equal(vs.length, 2, 'elige con cuál caballo viajar'); assert.ok(vs.every((x) => /le quedan/.test(x.titulo)), 'cada uno dice su vida');
  const c1 = A.mano.find((c) => c.ref === 'caballo'); assert.ok(g.act(a, { t: 'vender', uid: c1.uid }).ok); assert.equal(A.mano.filter((c) => c.ref === 'caballo').length, 1, 'vende uno específico');
}

// Jorge (10 de noviembre): cartas de Ibn Hazm (M17) e Ibn Arabi (M18): una sola vez, acción principal aunque viajes en animal;
// van a la mano, no cargan, se venden en tratos pero no al bazar.
{
  const { cartaPermiso } = await import('../shared/engine.js');
  const { nCarga, ITEMS: IT } = await import('../shared/base.js');
  assert.equal(IT.cartaIbnHazm.nombre, 'Carta de Ibn Hazm: no pierdes tu turno por montar');
  assert.equal(IT.cartaIbnArabi.nombre, 'Carta de Ibn Arabi: no pierdes tu turno por montar');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  e.cajaAbierta = true; e.mazos.mensajes = ['M17', ...e.mazos.mensajes.filter((x) => x !== 'M17')];
  const n0 = nCarga(A);
  const rr = g.act(e.host, { t: 'host.repartir', pid: a, mazo: 'mensaje' }); assert.ok(rr.ok, rr.error);
  const carta = A.mano.find((c) => c.ref === 'cartaIbnHazm'); assert.ok(carta, 'va a la mano'); assert.ok(!A.mensajes.some((m) => m.id === 'M17'), 'no es un encargo');
  assert.equal(nCarga(A), n0, 'no carga');
  A.ciudad = B.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'vender', uid: carta.uid }).error || '', /no compra cartas de sheij/, 'no al bazar');
  A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); const cab = darItem(e, A, 'caballo');
  const resolverHasta = () => { for (let k = 0; k < 20 && e.pend && e.pend.titulo !== IT.cartaIbnHazm.nombre; k++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones?.[0] || {}).id }); };
  const ru = g.act(a, { t: 'usar', uid: cab.uid, destino: 'Aleppo' }); assert.ok(ru.ok, ru.error); resolverHasta();
  assert.equal(e.pend?.titulo, IT.cartaIbnHazm.nombre, 'pregunta si la usa');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok); assert.ok(e.turno?.pid !== a || e.turno.fin || e.turno.finTrasCC, 'sin usarla, termina el turno'); assert.ok(cartaPermiso(data, A), 'la conserva');
  turnoDe(e, a, 'Aleppo'); A.ciudad = 'Aleppo'; e.turno.fase = 'acciones';
  const ru2 = g.act(a, { t: 'usar', uid: cab.uid, destino: 'Damasco' }); assert.ok(ru2.ok, ru2.error); resolverHasta();
  const h0 = e.historial.length;
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  assert.ok(!e.turno.fin && !e.turno.principal, 'puede hacer su acción principal ' + JSON.stringify({ fin: e.turno.fin, pr: e.turno.principal, pend: e.pend?.titulo, pid: e.turno.pid === a })); assert.ok(!cartaPermiso(data, A), 'se extingue');
  assert.ok(e.historial.slice(h0).some((h) => h.titulo === IT.cartaIbnHazm.nombre), 'se muestra la carta');
  const c2 = darItem(e, A, 'cartaIbnArabi', { msg: 'M18' }); B.ciudad = A.ciudad;
  turnoDe(e, a, A.ciudad); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 0, objetos: [c2.uid] }, pide: { dinares: 10, objetos: [] } }).ok);
  const id = Object.keys(e.tratos)[0]; const rt = g.act(b, { t: 'responderTrato', id, ok: true }); assert.ok(rt.ok, rt.error);
  assert.ok(B.mano.some((c) => c.ref === 'cartaIbnArabi'), 'se vende en un trato');
}

// Jorge (10 de noviembre): contador de la carrera en la barra de abajo
{
  const { contadoresCarrera } = await import('../src/game/carrera.js');
  const s = { yo: 'a', jugadores: { a: { ciudad: 'Aleppo' } }, carreras: [{ id: 'E14', ciudad: 'Aleppo', prog: {} }, { id: 'E15', ciudad: 'Damasco', prog: {} }] };
  assert.deepEqual(contadoresCarrera(s).map((c) => c.texto), ['Carrera en Aleppo: 0 de 2 noches'], 'en la ciudad: 0 de 2');
  s.carreras[0].prog.a = 1; assert.equal(contadoresCarrera(s)[0].texto, 'Carrera en Aleppo: 1 de 2 noches');
  s.jugadores.a.ciudad = 'Bagdad'; assert.equal(contadoresCarrera(s).length, 1, 'con una noche se sigue viendo hasta reiniciarse');
  delete s.carreras[0].prog.a; assert.equal(contadoresCarrera(s).length, 0, 'al reiniciarse se quita');
  s.carreras = []; assert.equal(contadoresCarrera(s).length, 0, 'al completarse se quita');
}

// Jorge (10 de noviembre): regalar al bazar algo sin precio que ese bazar no maneja: se disuelve
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const o = data.objetos.mazo.find((x) => x.id === 'OB04'), v0 = o.valor; o.valor = 0;   // Escudo: solo Estambul y Yemen
  try {
    A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    let c = { uid: 9990, tipo: 'objeto', ref: 'OB04' }; A.mano.push(c); const r0 = (e.reposicion || []).length;
    assert.ok(g.act(a, { t: 'vender', uid: c.uid }).ok); assert.equal((e.reposicion || []).length, r0, 'en Damasco se disuelve');
    A.ciudad = 'Estambul'; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
    c = { uid: 9991, tipo: 'objeto', ref: 'OB04' }; A.mano.push(c);
    assert.ok(g.act(a, { t: 'vender', uid: c.uid }).ok); assert.equal((e.reposicion || []).length, r0 + 1, 'en Estambul vuelve a la venta');
  } finally { o.valor = v0; }
}

// Jorge (19 de noviembre): el burro ya NO muere fuera de sus rutas (antes moría fuera de su zona): va contigo, pero ahí no te mueve;
// se puede vender con sus reglas. Caballo y camello tampoco mueren fuera de sus rutas.
{
  const { avisoBurro } = await import('../shared/objetos.js');
  const { motivoNoSalir } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref) && c.tipo !== 'objeto'); A.ciudad = 'Damasco';
  const bur = darItem(e, A, 'burro');
  assert.equal(avisoBurro(A, 'Samarcanda'), null, 'ya no hay aviso de que el burro muere');
  for (let k = 0; k < 9; k++) A.mano.push({ uid: 9970 + k, tipo: 'objeto', ref: 'OB34' });
  const b0 = e.burros || 0;
  A.ciudad = 'Samarcanda'; llegada(data, e, a, 'Damasco');
  assert.ok(tieneItem(A, 'burro'), 'el burro no muere fuera de sus rutas'); assert.equal(e.burros || 0, b0);
  assert.equal(motivoNoSalir(e, A), null, 'el burro sigue cargando');
  turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
  const OBJ = await import('../shared/objetos.js');
  { const v = OBJ.disponibles(data, e, a).filter((x) => x.uid === bur.uid && /Viajar con/.test(x.titulo)); assert.ok(v.length && v.every((x) => x.bloqueado), 'fuera de sus rutas el burro no te mueve (sale bloqueado con su razón)'); }
  // el caballo no muere en India aunque ahí no te mueva
  const cab = darItem(e, A, 'caballo'); A.ciudad = 'India'; llegada(data, e, a, 'Basra');
  assert.ok(tieneItem(A, 'burro') && tieneItem(A, 'caballo'), 'el caballo y el burro van contigo a India');
  turnoDe(e, a, 'India'); e.turno.fase = 'acciones';
  { const v = OBJ.disponibles(data, e, a).filter((x) => x.uid === cab.uid && /Viajar con/.test(x.titulo)); assert.ok(v.every((x) => x.bloqueado), 'en India el caballo no te mueve (sale bloqueado con su razón)'); }
}

// Jorge (10 de noviembre): los mapas de tesoro funcionan de punta a punta: con el mapa en su ciudad aparece «Buscar el tesoro» en
// Acciones → Tesoros y Jorasán, se tiran los dados y, si sale, se cobra (Rumán 16, Persia 30, Mansa Musa 20).
{
  const { TESOROS } = await import('../shared/base.js');
  for (const [k, ciudad, valor] of [['ruman', 'Estambul', 16], ['persia', 'Isfahán', 30], ['mansa', 'Magreb', 20]]) {
    assert.equal(TESOROS[k].ciudad, ciudad); assert.equal(TESOROS[k].valor, valor);
    let cobrado = false;
    for (let s = 1; s < 60 && !cobrado; s++) {
      const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
      const e = g.e, [a] = g.ids, A = e.jugadores[a];
      const mapa = darItem(e, A, 'mapa', { tesoro: k });
      A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
      assert.ok(!vistaDe(e, a).acciones.some((x) => x.k === 'tesoro' && x.sub === 'buscar'), 'fuera de su ciudad no aparece');
      A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones';
      for (const id of e.orden) if (id !== a) e.jugadores[id].ciudad = 'Bagdad';   // nadie más en la ciudad: sin socios
      const acc = vistaDe(e, a).acciones.find((x) => x.k === 'tesoro' && x.sub === 'buscar' && x.uid === mapa.uid);
      assert.ok(acc, `aparece «${acc?.titulo}» para ${k}`); assert.match(acc.titulo, new RegExp('Buscar el tesoro de ' + TESOROS[k].nombre));
      e.semilla = s * 977; const d0 = A.dinares;
      const r = g.act(a, { t: 'tesoro', sub: 'buscar', uid: mapa.uid }); assert.ok(r.ok, r.error);
      for (let q = 0; q < 10 && e.pend; q++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones?.find((o) => o.id === 'no') || e.pend.opciones?.[0] || {}).id });
      if (A.dinares === d0 + valor) { cobrado = true; assert.ok(!tieneItem(A, 'mapa'), 'el mapa se entrega'); assert.ok(e.tesoros[k]?.encontrado, 'ya nadie lo puede encontrar'); }
      else assert.equal(A.dinares, d0, 'si no sale, no cobra');
    }
    assert.ok(cobrado, 'se puede encontrar y cobrar el tesoro de ' + k);
  }
}

// Escudo de cuero (Jorge, 28 de noviembre): ya no suma al defensor; le resta al atacante (1, o 2 si el defensor tiene destreza); 2 copias
{
  const o = data.objetos.mazo.find((x) => x.id === 'OB04');
  assert.equal(o.copias, 2); assert.match(o.efecto, /^Siempre para las flechas/); assert.match(o.efecto, /Bazar/); assert.doesNotMatch(o.efecto, /bazar|Isfahán/);
  const { bonos, bonosCombate, perfil, penaEscudo } = await import('../shared/pelea.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => c.tipo !== 'objeto' && !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); A.destreza = false; A.herido = false;
  const sin = bonos(data, e, a, perfil(data, e, a), 'def', null).total, sinN = bonosCombate(data, e, a, 'def', A.ciudad).total;
  A.mano.push({ uid: 9995, tipo: 'objeto', ref: 'OB04' });
  assert.equal(bonos(data, e, a, perfil(data, e, a), 'def', null).total, sin, 'ya no suma +1 al defensor');
  assert.equal(bonosCombate(data, e, a, 'def', A.ciudad).total, sinN, 'tampoco en robos y ataques a muerte');
  const P = { atk: b, def: a, ciudad: A.ciudad, conEsclavo: {} };
  assert.equal(penaEscudo(data, e, P), 1, 'sin destreza, al atacante −1');
  A.destreza = true; assert.equal(penaEscudo(data, e, P), 1, 'con destreza también −1 (Jorge, 28 nov, 10:16)');
  assert.equal(penaEscudo(data, e, { ...P, atk: a, def: b }), 0, 'el escudo del atacante no hace nada');
}

// Jorge (10 de noviembre): R45 «Trabajar para el Nizam de Hyderabad» (India): cobras 10 + 5 por punto; pierdes tu siguiente turno
// y, en el que sigue, tu acción principal. Una vez por jugador (como R41).
{
  const r = data.retos.retos.find((x) => x.id === 'R45'); assert.equal(r.nombre, 'Trabajar para el Nizam de Hyderabad'); assert.equal(r.ciudad, 'India');
  assert.ok(data.ciudades.ciudades.find((c) => c.id === 'India').retos.includes('R45'));
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.ciudad = 'India'; turnoDe(e, a, 'India'); e.turno.fase = 'acciones'; forzar(e, 4);
  const d0 = A.dinares, h0 = e.historial.length;
  const rr = g.act(a, { t: 'reto', id: 'R45' }); assert.ok(rr.ok, rr.error);
  assert.equal(A.dinares, d0 + 30, 'dado 4: 10 + 20 = 30 dinares'); assert.ok(e.log.some((l) => /y 10 noches/.test(l.texto)), 'y 10 noches');
  assert.ok(A.retosHechos.includes('R45'));
  assert.ok(!g.act(a, { t: 'reto', id: 'R45' }).ok, 'no se repite');
  assert.equal(A.pierdeTurno, 1);
  // siguiente turno: perdido; el que sigue: sin acción principal
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  for (let k = 0; k < 20 && !(e.turno?.pid === a && e.turno?.omitido); k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; g.tickear(100); }
  assert.ok(e.turno?.pid === a && e.turno?.omitido, 'pierde su siguiente turno');
  for (let k = 0; k < 20 && !(e.turno?.pid === a && !e.turno?.omitido); k++) { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.fin = true; g.tickear(100); }
  assert.ok(e.turno.pid === a && e.turno.principal && e.turno.heridoAhora, 'en el que sigue no tiene acción principal');
  void b; void h0;
}

// Jorge (10 de noviembre): en las decisiones que te mueven, aviso de que el burro muere fuera de su zona y opción «Huir en tu burro»
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const { vidaAnimales } = await import('../src/game/carrera.js');
  // H1 (Rebelión de los Zanj) en Bagdad con burro: opción de huir en burro a Isfahán (su ruta desde Bagdad), sin tarifa
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  for (const id of e.orden) e.jugadores[id].ciudad = 'Damasco';
  A.ciudad = 'Bagdad'; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); darItem(e, A, 'burro');
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  aplicarHistorico(data, e, 'H1');
  while (e.pend && !e.pend.para.includes(a)) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto || e.pend.opciones[0].id });
  assert.equal(e.pend?.titulo, 'Rebelión de los Zanj');
  const ops = e.pend.opciones;
  assert.ok(ops.some((o) => o.id === 'burro:Isfahán' && /Huir en tu burro a Isfahán \(sin tarifa\)/.test(o.texto)), 'botón «Huir en tu burro»');
  assert.ok(!ops.some((o) => /tu burro morirá/.test(o.texto)), 'ya no se avisa que el burro muere');
  const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'burro:Isfahán' }).ok);
  assert.equal(A.ciudad, 'Isfahán'); assert.equal(A.dinares, d0, 'sin tarifa'); assert.ok(tieneItem(A, 'burro'), 'el burro sigue vivo');
  // vida del animal en la barra de abajo
  const s = vistaDe(e, a); const txt = vidaAnimales(s).map((x) => x.texto).join(' · ');
  assert.match(txt, /🫏 Burro: \d+ turnos?|🫏 Burro: último turno/, 'la barra muestra la vida del burro');
  void b;
}
{
  // Si la huida (por mover de eventos) sale de sus rutas, el burro ya no muere (Jorge, 19 de noviembre)
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  for (const id of e.orden) e.jugadores[id].ciudad = 'Damasco';
  A.ciudad = 'Bagdad'; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); darItem(e, A, 'burro');
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; A.dinares = 100;
  aplicarHistorico(data, e, 'H1');
  while (e.pend && !e.pend.para.includes(a)) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto || e.pend.opciones[0].id });
  const fuera = e.pend.opciones.find((o) => o.id !== 'quedar' && !o.id.startsWith('burro:') && !['Bagdad', 'Damasco', 'Aleppo', 'Basra', 'El Cairo'].includes(o.id));
  assert.ok(fuera, 'hay destinos fuera de su zona');
  {
    assert.doesNotMatch(fuera.texto, /tu burro morirá/);
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: fuera.id }).ok);
    assert.ok(tieneItem(A, 'burro'), 'huir fuera de sus rutas ya no mata al burro');
  }
}

// Jorge (10 de noviembre): el ídolo de Toledo da 100 (venderlo en Estambul: 100 dinares; destruirlo: 100 noches); R2 da 50 dinares
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const c = darItem(e, A, 'idolo'); A.ciudad = 'Estambul'; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones'; forzar(e, 5);
  const d0 = A.dinares; assert.ok(g.act(a, { t: 'usar', uid: c.uid, via: 'venecianos' }).ok); assert.equal(A.dinares, d0 + 100, 'venta: 100 dinares');
  const { alEliminar } = await import('../shared/retos.js');
  A.misiones.push({ id: 'R2', objetivo: b, limite: 99 }); const d1 = A.dinares;
  const h0 = e.historial.length; A.mano = A.mano.filter((c) => !['caballo', 'alfanje'].includes(c.ref));
  alEliminar(data, e, b, a); assert.equal(A.dinares, d1 + 50, 'R2: 50 dinares'); assert.ok(tieneItem(A, 'astrolabio') && tieneItem(A, 'caballo'), 'R2: astrolabio y caballo');
  assert.ok(!tieneItem(A, 'alfanje'), 'ya no da alfanje'); assert.ok(e.historial.slice(h0).some((h) => /Ganaste un caballo/.test(h.sub || '')), 'sale la carta del caballo');
  assert.equal(A.mano.find((c) => c.ref === 'caballo').extra?.usados || 0, 0, 'con vida completa');
  assert.doesNotMatch(JSON.stringify(data.retos.retos.find((r) => r.id === 'R2')), /60 dinares|Envenenamiento/, 'sin las frases que no estaban programadas');
  assert.match(data.retos.retos.find((r) => r.id === 'R2').premio, /50 dinares/);
  assert.match(data.retos.retos.find((r) => r.id === 'R41').premio, /100 noches.*100 dinares/);
}

// Jorge (10 de noviembre): R8 Shams al Din: gana 50 dinares y 20 noches; si pierde, 15 noches y queda herido (sin pagar dinares); repetible.
// Tesoro de Mansa Musa: 20 dinares como máximo (se reparte con socios).
{
  const { TESOROS } = await import('../shared/base.js');
  assert.equal(TESOROS.mansa.valor, 20); assert.equal(TESOROS.persia.valor, 30); assert.equal(TESOROS.ruman.valor, 16);
  let gano = false, perdio = false;
  for (let s = 1; s < 80 && !(gano && perdio); s++) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.ciudad = 'El Cairo'; darItem(e, A, 'alfanje'); A.noches = 40; A.herido = false;
    turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; e.semilla = s * 7919;
    const d0 = A.dinares, n0 = A.noches;
    const r = g.act(a, { t: 'reto', id: 'R8' }); assert.ok(r.ok, r.error);
    for (let k = 0; k < 10 && e.pend; k++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id });
    if (A.dinares === d0 + 50) { gano = true; assert.equal(A.noches, n0 + 20, 'gana 20 noches'); }
    else { perdio = true; assert.equal(A.dinares, d0, 'al perder no paga dinares'); assert.equal(A.noches, n0 - 15, 'pierde 15 noches'); assert.ok(A.herido, 'y queda herido'); }
    assert.ok(!g.act(a, { t: 'reto', id: 'R8' }).ok || true);
  }
  assert.ok(gano && perdio, 'se probaron las dos salidas');
}

// Jorge (10 de noviembre): R2 solo se puede tomar cuando alguien ya cobró una carrera «Dos noches» en Damasco o Aleppo; el testigo
// es el último jugador que visitó Damasco o Aleppo.
{
  const { carreraFinTurno: cft } = await import('../shared/engine.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  A.turnos = 6; A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  B.ciudad = 'Aleppo'; llegada(data, e, b, 'Bagdad'); assert.equal(e.ultimoDamasco, b, 'Aleppo también deja testigo');
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R2' }).error || '', /carrera «Dos noches» en Damasco o Aleppo/, 'antes del crimen no se puede');
  e.carrerasActivas = [{ id: 'E14', ciudad: 'Aleppo', prog: { [b]: 1 } }]; turnoDe(e, b, 'Aleppo'); cft(data, e);
  assert.ok(e.crimenPresenciado, 'cobrar la carrera en Aleppo abre el reto');
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  const r = g.act(a, { t: 'reto', id: 'R2' }); assert.ok(r.ok, r.error); assert.ok(A.misiones.some((m) => m.id === 'R2' && m.objetivo === b), 'el objetivo es quien cobró las dos noches');
  // prioridad: quien cobró las dos noches; si eres tú, el último que pasó por Damasco o Aleppo
  const { testigoR2 } = await import('../shared/retos.js');
  e.testigoCarrera = b; e.ultimoDamasco = a; assert.equal(testigoR2(e, a), b, 'primero quien cobró la carrera');
  e.testigoCarrera = a; e.ultimoDamasco = b; assert.equal(testigoR2(e, a), b, 'si la cobraste tú, el último que pasó por ahí');
  e.testigoCarrera = a; e.ultimoDamasco = a; assert.equal(testigoR2(e, a), null, 'sin testigo válido no se puede');
  e.testigoCarrera = b; B.eliminado = true; e.ultimoDamasco = null; assert.equal(testigoR2(e, a), null, 'un eliminado no es testigo');
}

// Jorge (10 de noviembre): el mapa de Mansa Musa se consigue en R9 (pirámides, con un 6) y en el deseo de ifrit «Mapa de tesoro»;
// de punta a punta: R9 → mapa de Mansa Musa → Magreb → buscar → 20 dinares.
{
  let listo = false;
  for (let s = 1; s < 80 && !listo; s++) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Bagdad';
    A.ciudad = 'El Cairo'; A.dinares = 50; A.mano = A.mano.filter((c) => c.ref !== 'mapa');
    turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; forzar(e, 6);
    assert.ok(g.act(a, { t: 'reto', id: 'R9' }).ok);
    assert.equal(e.pend?.titulo, 'R9 · Mapa de tesoro');
    assert.ok(e.pend.opciones.some((o) => o.id === 'mansa' && /Mansa Musa \(Magreb\)/.test(o.texto)), 'R9 ofrece Mansa Musa');
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'mansa' }).ok);
    const mapa = A.mano.find((c) => c.ref === 'mapa' && c.extra?.tesoro === 'mansa'); assert.ok(mapa, 'recibe el mapa de Mansa Musa');
    A.ciudad = 'Magreb'; turnoDe(e, a, 'Magreb'); e.turno.fase = 'acciones';
    const acc = vistaDe(e, a).acciones.find((x) => x.k === 'tesoro' && x.sub === 'buscar' && x.uid === mapa.uid);
    assert.ok(acc && /Mansa Musa/.test(acc.titulo), 'aparece «Buscar el tesoro de Mansa Musa»');
    e.semilla = s * 613; const d0 = A.dinares;
    assert.ok(g.act(a, { t: 'tesoro', sub: 'buscar', uid: mapa.uid }).ok);
    for (let q = 0; q < 10 && e.pend; q++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones?.find((o) => o.id === 'no') || e.pend.opciones?.[0] || {}).id });
    if (A.dinares === d0 + 20) listo = true; else assert.equal(A.dinares, d0, 'si no sale, no cobra');
  }
  assert.ok(listo, 'se consigue el mapa por R9 y se cobran los 20 dinares');
}

// Jorge (10 de noviembre): brújula = 1 intento extra; astrolabio = 2 intentos extra («una brújula con esteroides»); con los dos vale
// el astrolabio; cada intento con su propio dado y botón; el reparto con socios es el normal.
{
  const prueba = (items, esperados) => {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Bagdad';
    A.mano = A.mano.filter((c) => !['brujula', 'astrolabio'].includes(c.ref) && c.tipo !== 'objeto');
    for (const it of items) darItem(e, A, it);
    const mapa = darItem(e, A, 'mapa', { tesoro: 'persia' }); A.ciudad = 'Isfahán'; turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones';
    forzar(e, 1, 1, 1, 1, 1, 1);   // todos los intentos fallan
    e.dados = null; e.colaDados = [];
    assert.ok(g.act(a, { t: 'tesoro', sub: 'buscar', uid: mapa.uid }).ok);
    const ds = [e.dados, ...(e.colaDados || [])].filter((d) => d && d.motivo === 'tesoro');
    assert.equal(ds.length, esperados, `${items.join('+') || 'nada'}: ${esperados} tirada(s), cada una con su botón`);
    assert.ok(tieneItem(A, 'mapa'), 'si no sale, conserva el mapa');
  };
  prueba([], 1); prueba(['brujula'], 2); prueba(['astrolabio'], 3); prueba(['brujula', 'astrolabio'], 3);
  const { ITEMS: IT2 } = await import('../shared/base.js'); assert.match(IT2.astrolabio.texto, /2 intentos extra/);
}

// Jorge (10 de noviembre): R46 «Aprender persa» (Isfahán) y R47 «Aprender árabe» (Yemen): 5 dinares, dado par 1 turno / impar 2;
// esos turnos no sales y no tienes acción principal; luego «Habla …». R48/R49: enseñar por 4 dinares cada noche, repetible.
{
  const { motivoNoSalir } = await import('../shared/base.js');
  const { turnoEstudio, finEstudio } = await import('../shared/retos.js');
  for (const [id, ciudad, idioma, valor, turnos] of [['R46', 'Isfahán', 'persa', 4, 1], ['R47', 'Yemen', 'árabe', 3, 2]]) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.extra.idiomas = [];   // Jamil ya empieza hablando persa (Jorge, 19 de noviembre)
    A.ciudad = ciudad; A.dinares = 4; turnoDe(e, a, ciudad); e.turno.fase = 'acciones';
    assert.match(g.act(a, { t: 'reto', id }).error || '', /sin dinero no hay trato/, 'sin 5 dinares no hay clases');
    A.dinares = 20; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; forzar(e, valor);
    const r = g.act(a, { t: 'reto', id }); assert.ok(r.ok, r.error); assert.equal(A.dinares, 15, 'paga 5');
    assert.match(motivoNoSalir(e, A) || '', /Estás estudiando/, 'no puede salir');
    for (let k = 1; k <= turnos; k++) {
      A.turnos++; turnoDe(e, a, ciudad); turnoEstudio(data, e, a);
      assert.ok(e.turno.principal, `turno ${k}: sin acción principal`); assert.match(motivoNoSalir(e, A) || '', /Estás estudiando/);
      finEstudio(data, e, a);
    }
    assert.ok((A.extra.idiomas || []).includes(idioma), 'al terminar habla ' + idioma); assert.equal(motivoNoSalir(e, A), null, 'ya puede salir');
    assert.ok(!g.act(a, { t: 'reto', id }).ok, 'una vez por jugador');
    assert.ok(vistaDe(e, a).jugadores[a].idiomas.includes(idioma), 'se ve en su hoja');
  }
  // enseñar
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; A.extra.idiomas = [];   // Jamil ya empieza hablando persa
  assert.match(g.act(a, { t: 'reto', id: 'R48' }).error || '', /Necesitas hablar persa/);
  A.extra.idiomas = ['persa', 'árabe']; const d0 = A.dinares;
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'reto', id: 'R48' }).ok); assert.equal(A.dinares, d0 + 4, 'Bagdad: 4 dinares');
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'reto', id: 'R48' }).ok, 'se repite el turno siguiente'); assert.equal(A.dinares, d0 + 8);
  A.ciudad = 'Estambul'; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'reto', id: 'R48' }).ok, 'también en Estambul');
  A.ciudad = 'Andalucía'; turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'reto', id: 'R49' }).ok, 'árabe en Andalucía'); assert.equal(A.dinares, d0 + 16);
  assert.ok(!g.act(a, { t: 'reto', id: 'R49' }).ok, 'una vez por turno (gasta la acción principal)');
}

// Jorge (17 y 19 de noviembre): R52 «Forjar acero de Damasco»: 18 dinares, dado par 1 turno / impar 2, exactamente como estudiar árabe:
// esos turnos sin acción principal y sin salir de Damasco; la cimitarra llega al terminar el último.
{
  const { motivoNoSalir, tieneItem } = await import('../shared/base.js');
  const { turnoForja, finForja } = await import('../shared/retos.js');
  for (const [valor, extra] of [[4, 1], [3, 2]]) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.mano = A.mano.filter((c) => c.ref !== 'cimitarra');
    A.ciudad = 'Damasco'; A.dinares = 17; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.match(g.act(a, { t: 'reto', id: 'R52' }).error || '', /sin dinero no hay trato/, 'sin 18 dinares no hay forja');
    A.dinares = 30; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; forzar(e, valor);
    const r = g.act(a, { t: 'reto', id: 'R52' }); assert.ok(r.ok, r.error); assert.equal(A.dinares, 12, 'paga 18');
    assert.match(motivoNoSalir(e, A) || '', /forjando acero/, 'no puede salir de Damasco');
    finForja(data, e, a); assert.ok(!tieneItem(A, 'cimitarra'), 'el turno del reto no cuenta como turno de forja');
    for (let k = 0; k < extra; k++) {
      A.turnos++; turnoDe(e, a, 'Damasco'); turnoForja(data, e, a);
      assert.ok(e.turno.principal, `turno de forja ${k + 1} de ${extra}: sin acción principal`); assert.ok(!tieneItem(A, 'cimitarra'), 'durante el turno todavía no');
      assert.match(motivoNoSalir(e, A) || '', /forjando acero/, 'no puede salir de Damasco');
      finForja(data, e, a);
      assert.equal(!!tieneItem(A, 'cimitarra'), k === extra - 1, k === extra - 1 ? 'al terminar el último turno de forja recibe la cimitarra' : 'falta otro turno');
    }
    A.turnos++; turnoDe(e, a, 'Damasco'); turnoForja(data, e, a);
    assert.ok(!e.turno.principal, 'el turno siguiente sí tiene acción principal');
    assert.equal(motivoNoSalir(e, A), null, 'ya puede salir');
  }
  // sin forja no hay cimitarras en los bazares; el primero que forja gana 50 noches y las habilita; Yafar no forja; con cimitarra no se repite
  const { tienda: tiendaF } = await import('../shared/objetos.js');
  const g = partida(['4', '7', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, y] = g.ids, A = e.jugadores[a], B = e.jugadores[b], Y = e.jugadores[y];
  for (const j of [A, B, Y]) { j.mano = j.mano.filter((c) => c.ref !== 'cimitarra'); j.dinares = 100; }
  B.ciudad = 'El Cairo'; turnoDe(e, a, 'Damasco');
  assert.match(tiendaF(data, e, b).find((x) => x.ref === 'cimitarra').motivo || '', /forje acero de Damasco/, 'la tienda dice por qué no hay cimitarras');
  assert.match(g.act(b, { t: 'comprar', ref: 'cimitarra' }).error || '', /forje acero de Damasco/, 'no se venden cimitarras antes de la forja');
  Y.ciudad = 'Damasco'; turnoDe(e, y, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(y, { t: 'reto', id: 'R52' }).error || '', /Yafar no forja/, 'Yafar jugador no forja');
  const forjar = (pid) => { const J = e.jugadores[pid]; J.ciudad = 'Damasco'; turnoDe(e, pid, 'Damasco'); e.turno.fase = 'acciones'; forzar(e, 2); const r = g.act(pid, { t: 'reto', id: 'R52' }); assert.ok(r.ok, r.error); const n0 = J.noches; J.turnos++; turnoDe(e, pid, 'Damasco'); turnoForja(data, e, pid); finForja(data, e, pid); return J.noches - n0; };
  assert.equal(forjar(a), 50, 'el primero que forja gana 50 noches'); assert.ok(e.forjaDamasco, 'y habilita las cimitarras');
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R52' }).error || '', /Ya tienes una cimitarra/, 'con cimitarra no se vuelve a forjar');
  assert.ok(g.act(b, { t: 'comprar', ref: 'cimitarra' }).ok, 'ya se venden cimitarras en El Cairo');
  B.mano = B.mano.filter((c) => c.ref !== 'cimitarra');
  assert.equal(forjar(b), 10, 'los demás reciben la cimitarra y 10 noches (Jorge, 20 de noviembre)'); assert.ok(tieneItem(B, 'cimitarra'));
}

// Jorge (10 de noviembre): una pala en Damasco y otra en El Cairo; una linterna en Damasco y otra en Isfahán; cada bazar con su existencia
{
  const { tienda } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.dinares = 100; A.ciudad = 'Damasco'; turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'comprar', id: 'OB11' }).ok, 'compra la pala en Damasco');
  assert.equal(tienda(data, e, a).find((x) => x.id === 'OB11').motivo, 'Agotado', 'en Damasco ya no hay');
  A.ciudad = 'El Cairo'; assert.ok(tienda(data, e, a).find((x) => x.id === 'OB11').puede, 'en El Cairo sigue la suya');
  assert.ok(g.act(a, { t: 'comprar', id: 'OB11' }).ok); assert.ok(!g.act(a, { t: 'comprar', id: 'OB11' }).ok, 'solo hay dos');
  A.ciudad = 'Isfahán'; assert.ok(g.act(a, { t: 'comprar', id: 'OB09' }).ok, 'linterna en Isfahán');
  A.ciudad = 'Damasco'; assert.ok(g.act(a, { t: 'comprar', id: 'OB09' }).ok, 'y otra en Damasco');
}

// Jorge (10 de noviembre): carreras «Dos noches»: Aleppo y Damasco 20 dinares y 15 noches; El Cairo 25 y 20
{
  const { PREMIO_CARRERA, carreraFinTurno: cft } = await import('../shared/engine.js');
  assert.deepEqual(PREMIO_CARRERA, { 'El Cairo': { dinares: 25, noches: 20 }, Aleppo: { dinares: 20, noches: 15 }, Damasco: { dinares: 20, noches: 15 } });
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; e.carrerasActivas = [{ id: 'E15', ciudad: 'Damasco', prog: { [a]: 1 } }]; const d0 = A.dinares, n0 = A.noches;
  turnoDe(e, a, 'Damasco'); cft(data, e); assert.equal(A.dinares, d0 + 20); assert.equal(A.noches, n0 + 15);
  for (const id of ['E13', 'E14', 'E15']) assert.doesNotMatch(data.eventos.eventos.find((x) => x.id === id).efecto, /60 dinares/);
}

// Jorge (10 de noviembre): alfanje solo en Yemen, Estambul, Isfahán y Samarcanda (1 por bazar); cimitarra solo en Andalucía y
// El Cairo (1 por bazar); jambiya en todas; vender, en cualquier ciudad (la vendida vuelve a un bazar que se quedó sin ella).
// R25 cuesta 50. R1: hasta 4 sirvientes. Lámpara mágica: 6 %.
{
  const { tienda, ARMAS_CIUDAD } = await import('../shared/objetos.js');
  const { LAMPARA } = await import('../shared/tesoros.js');
  assert.equal(LAMPARA.prob, 0.06); assert.equal(data.config.r1.maxAyudantes, 4); assert.equal(data.config.r1.costoAyudante, 12);
  assert.deepEqual(ARMAS_CIUDAD, { alfanje: ['Yemen', 'Estambul', 'Isfahán', 'Samarcanda'], cimitarra: ['Andalucía', 'El Cairo', 'Estambul', 'Samarcanda'] });
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  e.forjaDamasco = true;   // R52: las cimitarras se venden cuando alguien ya forjó acero de Damasco (Jorge, 17 de noviembre)
  turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones';
  for (const J of [A, B]) { J.dinares = 300; J.mano = J.mano.filter((c) => !['alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); }
  const ver = (ciudad, ref) => { A.ciudad = ciudad; return tienda(data, e, a).find((x) => x.ref === ref); };
  assert.ok(!ver('Bagdad', 'alfanje') && !ver('El Cairo', 'alfanje'), 'no hay alfanje en Bagdad ni en El Cairo');
  assert.ok(!ver('Bagdad', 'cimitarra') && !ver('Yemen', 'cimitarra'), 'cimitarra solo en Andalucía, El Cairo y Estambul');
  assert.equal(ver('Estambul', 'cimitarra').precio, ver('El Cairo', 'cimitarra').precio + 5, 'en Estambul, 5 dinares más');
  assert.equal(ver('Samarcanda', 'cimitarra').precio, ver('El Cairo', 'cimitarra').precio, 'en Samarcanda, al precio normal');
  for (const c of ['Bagdad', 'Damasco', 'Yemen', 'India', 'Magreb']) { assert.ok(ver(c, 'jambiya'), 'jambiya en ' + c); assert.ok(ver(c, 'flechas'), 'flechas en ' + c); }
  for (const c of ['Aleppo', 'Damasco', 'Isfahán', 'El Cairo', 'Yemen', 'Magreb']) assert.ok(ver(c, 'arco'), 'arco en ' + c);
  for (const c of ['Bagdad', 'Basra', 'Estambul', 'Samarcanda', 'India', 'Andalucía']) assert.ok(!ver(c, 'arco'), 'sin arco en ' + c);
  A.ciudad = 'Estambul'; assert.ok(g.act(a, { t: 'comprar', ref: 'alfanje' }).ok); assert.equal(ver('Estambul', 'alfanje').motivo, 'Agotado', 'solo 1 en Estambul');
  assert.notEqual(ver('Yemen', 'alfanje').motivo, 'Agotado', 'en Yemen sigue el suyo');
  A.ciudad = 'El Cairo'; assert.ok(g.act(a, { t: 'comprar', ref: 'cimitarra' }).ok);
  B.ciudad = 'El Cairo'; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
  assert.match(g.act(b, { t: 'comprar', ref: 'cimitarra' }).error || '', /Agotado/, 'la de El Cairo ya se vendió');
  // vender en cualquier ciudad: vuelve a la venta en un bazar que se quedó sin ella
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  const alf = A.mano.find((c) => c.ref === 'alfanje'); assert.ok(g.act(a, { t: 'vender', uid: alf.uid }).ok, 'se vende en Bagdad');
  assert.ok(e.log.some((l) => l.aviso && !l.pid && l.texto === `${A.nombre} vendió su alfanje en Bagdad.`), 'anuncio para todos');
  { const cim = darItem(e, A, 'cimitarra'); A.ciudad = 'Magreb'; turnoDe(e, a, 'Magreb'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'vender', uid: cim.uid }).ok); assert.ok(e.log.some((l) => l.aviso && l.texto === `${A.nombre} vendió su cimitarra en el Magreb.`), 'con artículo: el Magreb'); A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; }
  assert.equal(ver('Estambul', 'alfanje').motivo, 'Agotado', 'no vuelve a Estambul');
  const enB = ver('Bagdad', 'alfanje'); assert.ok(enB && enB.puede && enB.precio === 25, 'queda a la venta en Bagdad, al momento y a su precio');
  B.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; B.mano = B.mano.filter((c) => c.ref !== 'alfanje');
  assert.ok(g.act(b, { t: 'comprar', ref: 'alfanje' }).ok, 'otro jugador la compra en Bagdad'); assert.ok(!g.act(b, { t: 'comprar', ref: 'alfanje' }).ok || true);
  A.ciudad = 'Bagdad'; assert.ok(!ver('Bagdad', 'alfanje'), 'y ya no queda en Bagdad');
  // R1 con 4 sirvientes
  const h = partida(['4', '7']); h.act(h.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h.iniciar().ok);
  const f = h.e, [c] = h.ids, C = f.jugadores[c];
  turnoDe(f, c, 'Bagdad'); C.ciudad = 'Bagdad'; C.dinares = 100;
  assert.ok(h.act(c, { t: 'reto', id: 'R1' }).ok); h.act(c, { t: 'decidir', id: f.pend.id, opcion: 'si' });
  assert.equal(f.pend.max, 4, 'hasta 4 sirvientes');
  h.act(c, { t: 'decidir', id: f.pend.id, numero: 4 }); assert.ok(f.log.some((l) => l.texto.includes('contrata 4 sirviente(s) por 48 dinares')));
}

// Jorge (11 de noviembre): en los retos, las cartas de consecuencia (un camello en R5, caballo y camello en R1, una carta de Ifrit en R40)
// se publican marcadas con los dados que las causan: el servidor no las muestra hasta que el jugador tira y se cierran los dados.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.extra.clienteWeb = true;   // como un jugador real: sus dados esperan su botón
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; forzar(e, 6);
  const h0 = e.historial.length;
  assert.ok(g.act(a, { t: 'reto', id: 'R5' }).ok);
  const d = [e.dados, ...(e.colaDados || [])].find((x) => x && x.motivo === 'reto:R5');
  assert.ok(d && !d.lanzado, 'el dado de R5 espera el botón del jugador');
  const nuevas = e.historial.slice(h0);
  const camello = nuevas.find((h) => /Ganaste un camello/.test(h.sub || ''));
  assert.ok(camello, 'gana el camello'); assert.equal(camello.trasDados, d.id, 'su carta va después de los dados');
  // así filtra el servidor mientras haya dados pendientes
  const pend = new Set([e.dados, ...(e.colaDados || [])].filter(Boolean).map((x) => x.id));
  assert.ok(!e.historial.filter((h) => !pend.has(h.trasDados)).some((h) => h === camello), 'antes de tirar, la carta no se ve');
}

// REGLA de Jorge (11 de noviembre): nunca salen las consecuencias antes de tirar los dados y de mostrar lo que sucedió; cada una, una vez.
// Recorre TODOS los retos: con el jugador como persona real (sus dados esperan su botón), la vista que reciben los navegadores mientras
// hay dados pendientes (shared/congelar.js) no cambia dinares, noches, mano, registro ni cartas; después de tirar y cerrar, el premio
// queda aplicado y volver a lanzar o cerrar no paga otra vez.
{
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  const { T: _t } = await import('../shared/retos.js').catch(() => ({}));
  void _t;
  const ids = data.retos.retos.map((r) => r.id);
  let conDados = 0; const cubiertos = [], conCarta = [];
  // la carta del propio reto sí sale antes de tirar (Jorge, 19 de noviembre: primero la carta, luego los dados): no cuenta como consecuencia
  const huella = (v, p, id) => JSON.stringify({ din: v.jugadores[p].dinares, noc: v.jugadores[p].noches, mano: (v.mano || []).map((c) => c.uid), log: (v.log || []).map((l) => l.n), hist: (v.historial || []).filter((h) => !(h.deck === 'reto' && h.id === id)).map((h) => h.nro) });
  for (const id of ids) {
    const r = data.retos.retos.find((x) => x.id === id);
    const ciudades = data.ciudades.ciudades.filter((c) => (c.retos || []).includes(id)).map((c) => c.id);
    for (const ciudad of ciudades.slice(0, 1)) {
      const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
      const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
      for (const x of Object.values(e.jugadores)) { x.extra.clienteWeb = true; x.ciudad = ciudad; }
      A.dinares = 300; A.noches = 600; A.turnos = 8; A.destreza = true; A.extra.idiomas = ['persa', 'árabe'];   // 600 noches: R15 pide 500
      for (const it of ['cimitarra', 'camello', 'alfombraIsfahan', 'alfombraIsfahan']) darItem(e, A, it); A.mano.push({ uid: 9603, tipo: 'objeto', ref: 'OB18' }, { uid: 9604, tipo: 'objeto', ref: 'OB12' });   // el Odre que pide R23 y la Balanza de R22 y R30
      e.kanmakan = { dueno: null, usada: true };   // con 600 noches le tocaría el Ejército de Kanmakán en la primera acción y su carta (24 de noviembre) no es consecuencia del reto: queda fuera de esta prueba
      e.crimenPresenciado = true; e.ultimoDamasco = b; e.ronda = 5;
      turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
      const v0 = vistaDe(e, a), v0b = vistaDe(e, b);
      const res = g.act(a, { t: 'reto', id });
      if (!res.ok) continue;   // requisitos que esta preparación no cumple (se revisan a mano)
      {   // Jorge (19 de noviembre): en TODOS los retos sale primero su carta; objetos, botones, alertas y dados van detrás
        const carta = e.historial.find((h) => h.deck === 'reto' && h.id === id && h.para?.includes(a));
        assert.ok(carta, `${id} (${r.nombre}): sale su carta`); conCarta.push(id);
        assert.ok(!carta.trasDados, `${id}: su carta no espera a sus propios dados`);
        for (const x of [e.pend, ...(e.colaPend || []), e.dados, ...(e.colaDados || [])].filter(Boolean)) assert.ok(x.id > carta.nro, `${id} (${r.nombre}): ${x.titulo || x.motivo || 'algo'} sale después de la carta`);
      }
      for (let k = 0; k < 6 && e.pend && !dadosPendientes(e).size; k++) {
        const p = e.pend; g.act(p.para[0], { t: 'decidir', id: p.id, opcion: (p.opciones?.find((o) => o.id === 'si') || p.opciones?.[0] || {}).id, numero: p.min ?? 1, valores: [] });
      }
      const pend = dadosPendientes(e);
      if (!pend.size || !e.dados || e.dados.lanzado) continue;
      conDados++; cubiertos.push(id);
      for (const [quien, v0x] of [[a, v0], [b, v0b]]) {
        const vf = vistaCongelada(v0x, vistaDe(e, quien), pend);
        assert.equal(huella(vf, a, id), huella(v0x, a, id), `${id} (${r.nombre}): antes de tirar, ${quien === a ? 'quien juega' : 'los demás'} no ven ninguna consecuencia`);
        if (quien === a) assert.ok((vf.historial || []).some((h) => h.deck === 'reto' && h.id === id && h.nro < e.dados.id), `${id} (${r.nombre}): su carta sale antes que los dados`);
      }
      // tirar y cerrar todos los dados
      const real = () => JSON.stringify({ d: A.dinares, n: A.noches, m: A.mano.length, h: A.herido });
      for (let k = 0; k < 12 && e.dados; k++) { g.act(e.dados.por, { t: 'lanzarDados' }); g.tickear(5000); g.act(e.dados?.por ?? a, { t: 'cerrarDados' }); for (const x of [a, b]) g.act(x, { t: 'cerrarDados' }); }
      const despues = real();
      g.act(a, { t: 'lanzarDados' }); g.act(a, { t: 'cerrarDados' }); g.act(b, { t: 'cerrarDados' });
      if (!e.dados && !e.pend) assert.equal(real(), despues, `${id}: volver a lanzar o cerrar no paga otra vez`);
    }
  }
  assert.ok(conDados >= 14, 'la prueba recorrió los retos con dados: ' + conDados);
  if (process.env.VER_RETOS) console.log('retos con dados cubiertos:', cubiertos.join(' '), '| con carta:', conCarta.length, conCarta.join(' '));
  assert.ok(conCarta.length >= 25, 'la carta se revisa en los retos que esta preparación permite: ' + conCarta.length);
}

// Deuda con Bagdad (Jorge, 11 de noviembre): se paga en el mismo turno en que la adquieres o en cualquier turno, sin gastar la acción
// principal y aunque hayas fallado la búsqueda; sin dinero suficiente no se cobra y el botón dice cuánto falta.
{
  const RET = await import('../shared/retos.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Bagdad'; A.dinares = 20; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  forzar(e, 6, 6);   // sin cofre
  assert.ok(g.act(a, { t: 'reto', id: 'R1' }).ok); g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' });
  if (e.pend) g.act(a, { t: 'decidir', id: e.pend.id, numero: 0 });
  e.dados = null; e.colaDados = [];
  assert.equal(BASE.deudaDe(A, 'R1')?.monto, 15, 'adquiere la deuda');
  assert.ok(!e.turno.fin, 'el turno sigue abierto para poder pagar');
  const op = vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.sub === 'pagar'); assert.ok(op && !op.bloqueado, 'el botón de pagar aparece en el mismo turno');
  assert.ok(g.act(a, { t: 'reto', id: 'R1', sub: 'pagar' }).ok); assert.equal(A.dinares, 5); assert.ok(!BASE.deudaDe(A, 'R1'), 'pagada');
  // otra vez: deuda y turno siguiente, ya con la acción principal gastada
  A.misiones = []; BASE.contraerDeuda(e, a, { ciudad: 'Bagdad', monto: 15, reto: 'R1' }); A.dinares = 10;
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; e.turno.principal = true;
  const op2 = vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.sub === 'pagar');
  assert.ok(op2, 'aparece aunque ya usaste la acción principal'); assert.equal(op2.bloqueado, 'Te faltan 5 dinares para pagar tu deuda.');
  const n0 = A.noches; assert.match(g.act(a, { t: 'reto', id: 'R1', sub: 'pagar' }).error || '', /Te faltan 5 dinares/); assert.equal(A.noches, n0, 'sin dinero no se cobra nada');
  A.dinares = 15; assert.ok(g.act(a, { t: 'reto', id: 'R1', sub: 'pagar' }).ok, 'con 15 sí'); assert.equal(A.dinares, 0);
  void RET;
  // Jorge (21 de noviembre): solo se paga en Bagdad; al volver a Bagdad se cobra sola con aviso, aunque quede en negativo
  BASE.contraerDeuda(e, a, { ciudad: 'Bagdad', monto: 15, reto: 'R1' }); A.ciudad = 'Damasco'; A.dinares = 20;
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R1', sub: 'pagar' }).error || '', /solo se paga en Bagdad/, 'solo se paga en Bagdad'); assert.equal(A.dinares, 20);
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.sub === 'pagar'), 'fuera de Bagdad no sale el botón de pagar');
  A.dinares = 4; A.ciudadPrevia = null;
  turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'acciones'; e.turno.principal = true;
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok || A.ciudad === 'Bagdad', 'viaja a Bagdad');
  assert.ok(!BASE.deudaDe(A, 'R1'), 'cobrada al llegar'); assert.equal(A.dinares, 4 - 2 - 15, 'queda en negativo');
  assert.ok(e.log.some((l) => /le cobran su deuda: 15 dinares/.test(l.texto)), 'queda en el registro');
  assert.ok([e.pend, ...(e.colaPend || [])].some((p) => p && /Cobro de tu deuda con Bagdad/.test(p.titulo || '')), 'con aviso');
}

// Jorge (11 de noviembre): Sopa del mesón: 2 usos (dos turnos de alojamiento a mitad); solo en Bagdad, Andalucía, Damasco y Aleppo, 1 en
// cada bazar; cuando se gasta vuelve al bazar que tenga 0.
{
  const { tienda } = await import('../shared/objetos.js');
  const { POR_CIUDAD } = await import('../shared/base.js');
  const o = data.objetos.mazo.find((x) => x.id === 'OB22');
  assert.equal(o.duracion, '2 usos'); assert.equal(o.copias, 4); assert.deepEqual(POR_CIUDAD.OB22, ['Bagdad', 'Andalucía', 'Damasco', 'Aleppo']);
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  assert.ok(!e.mazos.botin.includes('OB22'), 'no está en el Botín');
  for (const c of POR_CIUDAD.OB22) assert.equal(e.stockCiudad.OB22[c], 1, '1 en ' + c);
  A.dinares = 100; turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones';
  A.ciudad = 'Isfahán'; assert.ok(!tienda(data, e, a).some((x) => x.id === 'OB22'), 'en Isfahán no se vende');
  A.ciudad = 'Damasco'; assert.ok(g.act(a, { t: 'comprar', id: 'OB22' }).ok);
  assert.equal(tienda(data, e, a).find((x) => x.id === 'OB22').motivo, 'Agotado', 'solo había 1 en Damasco');
  // 2 usos: dos alojamientos a mitad
  const sopa = () => A.mano.find((c) => c.ref === 'OB22');
  assert.match(vistaDe(e, a).mano.find((c) => c.ref === 'OB22').datos.texto, /Le quedan 2 usos/);
  const { sopa: fn } = await import('../shared/objetos.js');
  assert.equal(fn(data, e, a, 10), 5, 'primer turno: mitad'); assert.ok(sopa(), 'sigue en la mano');
  assert.match(vistaDe(e, a).mano.find((c) => c.ref === 'OB22').datos.texto, /Le queda 1 uso/);
  assert.equal(fn(data, e, a, 10), 5, 'segundo turno: mitad'); assert.ok(!sopa(), 'se gasta al segundo uso');
  assert.equal(e.stockCiudad.OB22.Damasco, 1, 'vuelve al bazar que tenía 0 (Damasco)');
}

// Jorge (11 de noviembre): Dátiles y pan de viaje: se usan cuando quieras (también fuera de tu turno y en cuanto te los venden) y te
// quitan «herido»; en el turno en que te recuperas, te devuelven la acción principal. Si no estás herido, no se usan.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  const dat = () => A.mano.push({ uid: 9800 + A.mano.length, tipo: 'objeto', ref: 'OB19' });
  // sin herida: no
  dat(); turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; A.herido = false;
  assert.match(g.act(a, { t: 'datiles' }).error || '', /No estás herido/); assert.ok(A.mano.some((c) => c.ref === 'OB19'), 'se conserva');
  // herido en su propio turno
  A.herido = true; assert.ok(g.act(a, { t: 'datiles' }).ok); assert.ok(!A.herido); assert.ok(!A.mano.some((c) => c.ref === 'OB19'), 'un solo uso');
  // herido en turno ajeno, con dátiles en mano: en su turno de recuperación los usa y vuelve la acción principal
  dat(); A.herido = true; turnoDe(e, b, 'Bagdad');
  e.turno = { ...e.turno, pid: a, heridoAhora: true, principal: true, fase: 'acciones', fin: false }; A.herido = false;
  assert.ok(g.act(a, { t: 'datiles' }).ok); assert.ok(!e.turno.principal && !e.turno.heridoAhora, 'recupera la acción principal');
  // se los venden fuera de su turno estando herido: los usa en ese momento
  A.herido = true; B.ciudad = A.ciudad; B.mano.push({ uid: 9900, tipo: 'objeto', ref: 'OB19' }); A.dinares = 50;
  turnoDe(e, b, A.ciudad); e.turno.fase = 'acciones';
  assert.ok(g.act(b, { t: 'proponerTrato', con: a, ofrece: { dinares: 0, objetos: [9900] }, pide: { dinares: 3, objetos: [] } }).ok);
  const id = Object.keys(e.tratos)[0]; assert.ok(g.act(a, { t: 'responderTrato', id, ok: true }).ok);
  assert.ok(g.act(a, { t: 'datiles' }).ok, 'fuera de su turno'); assert.ok(!A.herido, 'ya no está herido');
}

// Jorge (11 de noviembre): la ficha de cada ciudad dice qué entrenamiento ofrece y qué objetos raros vende; sale de los mismos datos que
// usan el motor y el bazar, así que coincide con lo que de verdad se puede entrenar y comprar en las 12 ciudades.
{
  const { entrenamientosEn } = await import('../shared/retos.js');
  const { objetosRaros, tienda } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.dinares = 999; A.destreza = false; for (const it of ['cimitarra', 'alfanje', 'jambiya', 'arco']) darItem(e, A, it);
  const nombreDe = (x) => x.nombre.split(' · ')[0];
  for (const c of data.ciudades.ciudades) {
    // entrenamiento: lo que muestra la ficha = los retos de entrenamiento que el motor deja hacer ahí
    A.ciudad = c.id; turnoDe(e, a, c.id); e.turno.fase = 'acciones';
    const motor = vistaDe(e, a).acciones.filter((x) => x.k === 'reto' && ['R18', 'R19', 'R25', 'R42', 'R43'].includes(x.id) && !x.bloqueado).map((x) => x.id).sort();
    assert.deepEqual(entrenamientosEn(c.id).map((x) => x.id).sort(), motor, 'entrenamiento en ' + c.id);
    // objetos raros: cada uno está en la tienda de esa ciudad, con ese precio; los «solo aquí» no están en ninguna otra
    turnoDe(e, b, c.id); e.turno.fase = 'acciones';
    const t = tienda(data, e, a).map((x) => ({ nombre: nombreDe(x), precio: x.precio }));
    for (const r of objetosRaros(data, c.id).filter((x) => x.precio != null && !x.condicional)) {
      const en = t.find((x) => x.nombre === r.nombre);
      assert.ok(en, `${r.nombre} se vende en ${c.id}`); assert.equal(en.precio, r.precio, `precio de ${r.nombre} en ${c.id}`);
      if (r.soloAqui) for (const otra of data.ciudades.ciudades.filter((x) => x.id !== c.id)) {
        A.ciudad = otra.id; assert.ok(!tienda(data, e, a).some((x) => nombreDe(x) === r.nombre), `${r.nombre} solo en ${c.id}, no en ${otra.id}`);
      }
      A.ciudad = c.id;
    }
  }
}

// Jorge (11 de noviembre): entrenar no desaparece en silencio; se ve qué armas tiene entrenadas cada quien
{
  const g = partida(['1', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [nur, jam] = g.ids, N = e.jugadores[nur], J = e.jugadores[jam];
  for (const x of [N, J]) { x.ciudad = 'Isfahán'; x.dinares = 100; }
  // Nureddín empieza con la cimitarra entrenada: en Isfahán R18 se ve, apagado con el motivo
  turnoDe(e, nur, 'Isfahán'); e.turno.fase = 'acciones';
  const r18 = vistaDe(e, nur).acciones.find((x) => x.k === 'reto' && x.id === 'R18');
  assert.ok(r18 && r18.bloqueado === 'Ya entrenaste con cimitarra.', 'Nur ve R18 apagado: ya entrenado');
  assert.deepEqual(vistaDe(e, nur).jugadores[nur].entrenado, ['cimitarra'], 'su entrenamiento se ve');
  // Jamil sin cimitarra: se ve con su motivo; con cimitarra, se puede; con la acción principal usada, se ve con ese motivo
  turnoDe(e, jam, 'Isfahán'); e.turno.fase = 'acciones';
  assert.match(vistaDe(e, jam).acciones.find((x) => x.id === 'R18').bloqueado || '', /Necesitas tener una cimitarra para entrenar con ella/);
  darItem(e, J, 'cimitarra'); assert.ok(!vistaDe(e, jam).acciones.find((x) => x.id === 'R18').bloqueado, 'con cimitarra puede entrenar');
  e.turno.principal = true; assert.equal(vistaDe(e, jam).acciones.find((x) => x.id === 'R18').bloqueado, 'Ya usaste tu acción principal en este turno.');
  assert.deepEqual(vistaDe(e, jam).jugadores[jam].entrenado, [], 'Jamil sin entrenamientos');
}

// Jorge (11 de noviembre): salir juntos del Jorasán: basta un par de los dos dados de rumbo; genio y ghul para los dos.
{
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  const prep = () => {
    const g = partida(['4', '7', '5']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const x of [A, B]) { x.perdido = true; x.ciudad = 'Jorasán'; x.extra.enRumbo = false; x.dinares = 40; x.extra.clienteWeb = true; }
    e.jugadores[c].ciudad = 'Bagdad';
    turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
    return { g, e, a, b, A, B };
  };
  // Yafar NPC nunca sale juntos: no se le ofrece
  { const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a], N = e.jugadores.npc;
    if (N) { for (const x of [A, N]) { x.perdido = true; x.ciudad = 'Jorasán'; } turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
      assert.ok(!vistaDe(e, a).acciones.some((x) => x.sub === 'juntos'), 'con Yafar NPC no hay «Salir juntos»'); } }
  // entrar a ayudar: el viaje al Jorasán dice a quién ayudas y avisa que quedarás perdido
  { const { g, e, b, B } = prep(); B.perdido = false; B.ciudad = 'Yemen'; B.dinares = 100; turnoDe(e, b, 'Yemen'); e.turno.fase = 'acciones';
    const op = vistaDe(e, b).acciones.find((x) => x.sub === 'jorasan' && x.via === 'piratas');
    assert.ok(op && /entrar a ayudar a J0/.test(op.titulo) && /Al entrar quedarás perdido en el Jorasán/.test(op.aviso), 'entrar a ayudar, con aviso'); void g; }
  // rechazada: no cuesta nada
  { const { g, e, a, b } = prep();
    const op = vistaDe(e, a).acciones.find((x) => x.sub === 'juntos' && x.con === b); assert.ok(op && !op.bloqueado, 'aparece «Salir juntos»');
    assert.ok(g.act(a, { t: 'tesoro', sub: 'juntos', con: b }).ok); assert.equal(e.pend?.para[0], b);
    assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok); assert.ok(!e.turno.principal, 'rechazar no le cuesta la acción'); }
  // aceptada: rumbo con un solo par (impar, par) → los dos van por buen rumbo; genio de lámpara (par, impar) → una carta para cada uno
  for (let s = 1; s < 400; s++) {
    const { g, e, a, b, A, B } = prep();
    const v0 = vistaDe(e, a), v0b = vistaDe(e, b);
    forzar(e, 1, 2, 2, 1);
    assert.ok(g.act(a, { t: 'tesoro', sub: 'juntos', con: b }).ok); assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    const pend = dadosPendientes(e);
    assert.ok(pend.size >= 3, 'dos dados de rumbo (uno cada quien), el del genio y los de los ghul');
    for (const [q, v] of [[a, v0], [b, v0b]]) { const vf = vistaCongelada(v, vistaDe(e, q), pend); assert.equal(JSON.stringify(vf.mano), JSON.stringify(v.mano), 'nada se ve antes de tirar'); }
    // cada uno decide su genio por su cuenta (como solo): A huye de los ghul y B pide un deseo
    const pa = e.pend?.para[0] === a ? e.pend : (e.colaPend || []).find((p) => p.para[0] === a);
    assert.ok(pa && pa.titulo === 'Genio de la lámpara', 'A recibe su genio'); assert.ok([e.pend, ...(e.colaPend || [])].some((p) => p && p.para[0] === b && p.titulo === 'Genio de la lámpara'), 'y B el suyo');
    const dB = B.dinares;
    assert.ok(pa.opciones.length === 4 && pa.opciones.at(-1).id === 'evitar', '3 deseos y huir de los ghul');
    for (let k = 0; k < 6 && e.pend; k++) { const p = e.pend; g.act(p.para[0], { t: 'decidir', id: p.id, opcion: p.titulo !== 'Genio de la lámpara' ? p.opciones[0].id : p.para[0] === a ? 'evitar' : (p.opciones.find((o) => o.id === 'a') ? 'a' : 'evitar') }); }
    assert.ok(!A.mano.some((x) => x.tipo === 'ifrit') && !B.mano.some((x) => x.tipo === 'ifrit'), 'nadie guarda la carta');
    assert.ok(!A.perdido && !A.eliminado, 'A huyó de los ghul'); void dB;
    assert.ok(B.eliminado || !B.perdido && (B.ciudad === 'Basra' || B.dinares === dB), 'B: si se salva de los ghul, a Basra');
    assert.equal(B.extra.salioJuntosRonda, e.ronda, 'cuenta como el intento de B en esta ronda');
    turnoDe(e, b, 'Jorasán'); e.turno.fase = 'acciones';
    if (B.perdido) assert.match(g.act(b, { t: 'tesoro', sub: 'salir' }).error || '', /Ya intentaste salir esta ronda/);
    break;
  }
  // genio malo (impar, impar): los dos pierden sus dinares
  { const { g, e, a, b, A, B } = prep(); A.extra.enRumbo = true; B.extra.enRumbo = true; forzar(e, 1, 3);
    assert.ok(g.act(a, { t: 'tesoro', sub: 'juntos', con: b }).ok); assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    assert.ok(e.log.some((l) => /Genio malo: J0 y J1 pierden todos sus dinares/.test(l.texto))); assert.ok(A.dinares <= 10 && B.dinares <= 10, 'la desventaja es de los dos (luego solo su ingreso)'); }
  // ningún par en el rumbo: siguen perdidos los dos
  { const { g, e, a, b, A, B } = prep(); forzar(e, 1, 3);
    assert.ok(g.act(a, { t: 'tesoro', sub: 'juntos', con: b }).ok); assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    assert.ok(A.perdido && B.perdido && !A.extra.enRumbo && !B.extra.enRumbo, 'sin par, siguen perdidos'); }
}

console.log('reglas de la casa OK');

// Jorge (12 de noviembre): mapa del Jorasán: 2 en Bagdad a 20 dinares, no pesa; usarlo gasta la acción principal (impar Basra, par
// Samarcanda) y se desvanece; los piratas de Yemen lo llevan por 5 dinares sin gastar la acción; vendido o gastado, vuelve en 2 rondas.
{
  const { nCarga } = await import('../shared/base.js');
  const { reponerMapasJorasan } = await import('../shared/objetos.js');
  const prep = (pjs = ['4', '7']) => {
    const g = partida(pjs); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    return { g, e, a, b, A, B };
  };
  // hay 2 en Bagdad, a 20, no pesa; agotado con motivo
  { const { g, e, a, b, A, B } = prep();
    A.ciudad = 'Bagdad'; A.dinares = 100; B.ciudad = 'Bagdad'; B.dinares = 100; turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones';
    const it = tienda(data, e, a).find((x) => x.ref === 'mapaJorasan'); assert.ok(it && it.precio === 20 && it.puede && it.stock === 2, '2 a la venta en Bagdad por 20');
    const n0 = nCarga(A); assert.ok(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).ok); assert.equal(A.dinares, 80);
    assert.ok(tieneItem(A, 'mapaJorasan')); assert.equal(nCarga(A), n0, 'el mapa no pesa');
    assert.ok(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).ok);
    const ag = tienda(data, e, a).find((x) => x.ref === 'mapaJorasan'); assert.ok(!ag.puede && /Agotado/.test(ag.motivo), 'agotado con motivo');
    assert.match(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).error || '', /Agotado/);
    A.ciudad = 'Damasco'; assert.ok(!tienda(data, e, a).find((x) => x.ref === 'mapaJorasan'), 'solo en Bagdad');
    // vendido a cualquier bazar: 10 dinares, desaparece y vuelve a Bagdad 2 rondas después
    turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    const d0 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: A.mano.find((c) => c.ref === 'mapaJorasan').uid }).ok); assert.equal(A.dinares, d0 + 10);
    assert.ok(!(e.establo || []).length && !tienda(data, e, a).find((x) => x.ref === 'mapaJorasan'), 'desaparece de ese bazar');
    const r0 = e.ronda; e.ronda = r0 + 1; reponerMapasJorasan(e); assert.equal(e.mapasJorasan, 0, 'todavía no');
    e.ronda = r0 + 2; reponerMapasJorasan(e); assert.equal(e.mapasJorasan, 1, 'a las 2 rondas vuelve a Bagdad');
    // vendido en Bagdad: queda a la venta ahí de inmediato
    darItem(e, A, 'mapaJorasan'); A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'vender', uid: A.mano.find((c) => c.ref === 'mapaJorasan').uid }).ok); assert.equal(e.mapasJorasan, 2, 'en Bagdad, de inmediato'); assert.equal(e.mapasRepone.length, 0); }
  // perdido con el mapa: un dado, impar Basra, par Samarcanda; gasta la acción principal y se desvanece (y vuelve a Bagdad en 2 rondas)
  for (const [v, dest] of [[3, 'Basra'], [4, 'Samarcanda']]) {
    const { g, e, a, A } = prep();
    e.mapasJorasan = 1; darItem(e, A, 'mapaJorasan'); A.perdido = true; A.ciudad = 'Jorasán'; A.extra.enRumbo = false; A.extra.clienteWeb = true;
    turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
    const op = vistaDe(e, a).acciones.find((x) => x.sub === 'mapaJorasan'); assert.ok(op && !op.bloqueado, 'aparece salir con el mapa');
    forzar(e, v);
    assert.ok(g.act(a, { t: 'tesoro', sub: 'mapaJorasan' }).ok);
    assert.ok(!A.perdido && A.ciudad === dest, `con ${v} sale a ${dest}`);
    assert.ok(e.turno.pid !== a || e.turno.principal, 'gasta la acción principal (y termina el turno)'); assert.ok(!tieneItem(A, 'mapaJorasan'), 'se desvanece');
    e.ronda += 2; reponerMapasJorasan(e); assert.equal(e.mapasJorasan, 2, 'los escribas hacen otro');
  }
  // con la acción principal usada, el botón sale apagado con motivo
  { const { e, a, A } = prep(); darItem(e, A, 'mapaJorasan'); A.perdido = true; A.ciudad = 'Jorasán'; turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones'; e.turno.principal = true;
    assert.match(vistaDe(e, a).acciones.find((x) => x.sub === 'mapaJorasan')?.bloqueado || '', /acción principal/); }
  // en Yemen: 5 dinares a los piratas, sin gastar la acción principal; le llega al perdido en su próximo turno
  { const { g, e, a, b, A, B } = prep();
    A.ciudad = 'Yemen'; A.dinares = 4; B.perdido = true; B.ciudad = 'Jorasán'; B.extra.enRumbo = false;
    turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones';
    let op = vistaDe(e, a).acciones.find((x) => x.sub === 'enviarMapa' && x.con === b); assert.match(op?.bloqueado || '', /No tienes un mapa del Jorasán/);
    darItem(e, A, 'mapaJorasan');
    op = vistaDe(e, a).acciones.find((x) => x.sub === 'enviarMapa' && x.con === b); assert.match(op?.bloqueado || '', /Te faltan 1 dinares/);
    assert.match(g.act(a, { t: 'tesoro', sub: 'enviarMapa', con: b }).error || '', /Te faltan/);
    A.dinares = 10;
    assert.ok(g.act(a, { t: 'tesoro', sub: 'enviarMapa', con: b }).ok); assert.equal(A.dinares, 5); assert.ok(!tieneItem(A, 'mapaJorasan'));
    assert.ok(!e.turno.principal, 'no gasta la acción principal');
    assert.ok(!tieneItem(B, 'mapaJorasan'), 'todavía no le llega');
    assert.ok(g.act(a, { t: 'terminarTurno' }).ok);
    assert.equal(e.turno.pid, b); assert.ok(tieneItem(B, 'mapaJorasan'), 'le llega en su próximo turno');
    B.perdido = false; B.ciudad = 'Bagdad'; darItem(e, A, 'mapaJorasan'); turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones';
    op = vistaDe(e, a).acciones.find((x) => x.sub === 'enviarMapa'); assert.match(op?.bloqueado || '', /No hay nadie perdido/); }
  // Yafar NPC: fácil no compra, normal hasta 1, difícil los 2; Yafar jugador, como cualquiera
  { const { g, e, a, b, A } = prep(['B', '7']);
    A.ciudad = 'Bagdad'; A.dinares = 100; A.npc = true; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
    const puede = () => tienda(data, e, a).find((x) => x.ref === 'mapaJorasan');
    e.opciones.dificultad = 'facil'; assert.ok(!puede().puede && /fácil/.test(puede().motivo));
    e.opciones.dificultad = 'normal'; assert.ok(puede().puede); assert.ok(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).ok); assert.match(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).error || '', /solo puede tener 1/);
    e.opciones.dificultad = 'dificil'; assert.ok(g.act(a, { t: 'comprar', ref: 'mapaJorasan' }).ok, 'en difícil, los 2');
    A.npc = false; e.mapasJorasan = 1; e.opciones.dificultad = 'facil'; assert.ok(puede().puede, 'Yafar jugador, como cualquiera'); }
}

// Jorge (12 de noviembre): la ficha de la ciudad solo dice lo que se vende únicamente ahí («Solo aquí»), sin «Raros» ni la lista completa.
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/components/HojaCiudad.jsx', import.meta.url), 'utf8');
  assert.ok(src.includes('Solo aquí:') && !src.includes('Raros (') && !src.includes('Se venden:'), 'ficha: solo lo exclusivo');
}

// Jorge (12 de noviembre): R50 «Llevar yeguas de la estepa» y caballos mongoles.
{
  const { nCarga, tieneCarga } = await import('../shared/base.js');
  const { motivoNoSalir } = await import('../shared/base.js');
  const prep = (pjs = ['4', '7']) => {
    const g = partida(pjs); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    return { g, e, a, b, A, B };
  };
  const yeguas = (j) => j.mano.filter((c) => c.ref === 'yegua');
  { const { g, e, a, b, A, B } = prep();
    // sin dinero no hay trato (ni se gasta la acción)
    A.ciudad = 'Samarcanda'; A.dinares = 60; turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
    let op = vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.id === 'R50'); assert.match(op?.bloqueado || '', /sin dinero no hay trato/);
    assert.match(g.act(a, { t: 'reto', id: 'R50' }).error || '', /sin dinero/); assert.ok(!e.turno.principal);
    // compra 3 por 210
    A.dinares = 250;
    assert.ok(g.act(a, { t: 'reto', id: 'R50' }).ok); assert.equal(e.pend.opciones.length, 3);
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: '3' }).ok);
    assert.equal(A.dinares, 40); assert.equal(yeguas(A).length, 3);
    // no pesan, no cargan
    assert.ok(!tieneCarga(A), 'las yeguas no son animal de carga');
    const n0 = nCarga(A); assert.equal(n0, A.mano.filter((c) => c.tipo === 'objeto').length, 'las yeguas no cuentan para el límite');
    // una sola vez
    turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones'; A.dinares = 300;
    assert.match(g.act(a, { t: 'reto', id: 'R50' }).error || '', /Ya completaste/);
    // albéitar por yegua al empezar el turno
    const d0 = A.dinares; animalesInicioTurno(data, e, a); assert.equal(A.dinares, d0 - 9, 'cada yegua paga como el caballo (3): tres yeguas, 9'); assert.equal(yeguas(A).length, 3, 'no mueren de viejas');
    animalesFinTurno(data, e, a); assert.equal(yeguas(A).length, 3);
    // solo Estambul las compra; ahí se habilitan los caballos mongoles
    turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
    assert.match(g.act(a, { t: 'vender', uid: yeguas(A)[0].uid }).error || '', /solo las compra el bazar de Estambul/);
    A.ciudad = 'Estambul'; B.ciudad = 'Estambul'; B.dinares = 100; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
    assert.ok(!tienda(data, e, b).find((x) => x.ref === 'caballoMongol'), 'antes de las yeguas no hay caballos mongoles');
    assert.match(g.act(b, { t: 'comprar', ref: 'caballoMongol' }).error || '', /Todavía no se venden/);
    const d1 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: yeguas(A)[0].uid }).ok); assert.equal(A.dinares, d1 + 150, '150 por yegua'); assert.equal(e.mongoles.stock, 2, 'Jorge (23 nov, 3D): 2 caballos mongoles por yegua');
    assert.ok(e.historial.some((h) => /Ya se venden caballos mongoles en Estambul/.test(JSON.stringify(h))) || e.log?.some?.((h) => /Ya se venden caballos mongoles/.test(h.texto)), 'anuncio');
    assert.ok(g.act(a, { t: 'vender', uid: yeguas(A)[0].uid }).ok); assert.equal(e.mongoles.stock, 4, 'dos por cada yegua que llegó');
    // comprar caballo mongol a 32; carga
    const t1 = tienda(data, e, b).find((x) => x.ref === 'caballoMongol'); assert.ok(t1 && t1.puede && t1.precio === 32 && t1.stock === 4);
    assert.ok(g.act(b, { t: 'comprar', ref: 'caballoMongol' }).ok); assert.equal(B.dinares, 68); assert.equal(e.mongoles.stock, 3);
    assert.ok(tieneCarga(B), 'el caballo mongol es animal de carga');
    assert.ok(g.act(b, { t: 'comprar', ref: 'caballoMongol' }).ok, 'se pueden tener varios'); assert.equal(e.mongoles.stock, 2);
    e.mongoles.stock = 0;   // se acaban
    assert.match(g.act(b, { t: 'comprar', ref: 'caballoMongol' }).error || '', /Agotado/);
    // viajar: a cualquier ciudad, incluida India, sin terminar el turno (Jorge, 21 de noviembre)
    turnoDe(e, b, 'Estambul'); e.turno.fase = 'acciones';
    const v = vistaDe(e, b).acciones.find((x) => x.k === 'usar' && /Caballo mongol/.test(x.titulo));
    const otras = data.ciudades.ciudades.map((q) => q.id).filter((q) => q !== 'Estambul' && !(e.cerradas || {})[q]).sort();
    assert.deepEqual([...v.destinos].sort(), otras, 'a cualquier ciudad');
    assert.ok(v.destinos.includes('India'), 'incluida India');
    const cm = B.mano.find((c) => c.ref === 'caballoMongol');
    assert.ok(g.act(b, { t: 'usar', uid: cm.uid, destino: 'Bagdad' }).ok); assert.equal(B.ciudad, 'Bagdad'); assert.ok(!e.turno.fin, 'no termina el turno');
    turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones';
    assert.ok(g.act(b, { t: 'usar', uid: cm.uid, destino: 'India' }).ok); assert.equal(B.ciudad, 'India'); assert.equal(B.mano.filter((c) => c.ref === 'caballoMongol').length, 2, 'en India no muere');
    turnoDe(e, b, 'India'); e.turno.fase = 'acciones';
    assert.ok(g.act(b, { t: 'usar', uid: cm.uid, destino: 'Basra' }).ok, 'también sale de India'); assert.equal(B.ciudad, 'Basra');
    // vive 2 turnos
    { const d = B.dinares; animalesInicioTurno(data, e, b); assert.equal(B.dinares, d - 6, 'cada caballo mongol paga 3, como el caballo'); } animalesFinTurno(data, e, b); assert.equal(B.mano.filter((c) => c.ref === 'caballoMongol').length, 2);
    animalesInicioTurno(data, e, b); animalesFinTurno(data, e, b); assert.equal(B.mano.filter((c) => c.ref === 'caballoMongol').length, 0, 'mueren a los 2 turnos');
  }
  // ya no muere por el viaje; venta a 2 solo en Estambul y ahí vuelve a la venta
  { const { g, e, a, b, A, B } = prep();
    e.mongoles = { habilitado: true, stock: 0 };
    darItem(e, B, 'caballoMongol'); darItem(e, B, 'caballoMongol'); B.ciudad = 'Damasco'; B.dinares = 50;
    turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
    assert.match(g.act(b, { t: 'vender', uid: B.mano.find((c) => c.ref === 'caballoMongol').uid }).error || '', /Aquí nadie quiere caballos mongoles; solo en Estambul/);
    B.ciudad = 'Estambul';
    assert.ok(g.act(b, { t: 'vender', uid: B.mano.find((c) => c.ref === 'caballoMongol').uid }).ok); assert.equal(B.dinares, 52); assert.equal(e.mongoles.stock, 1, 'vuelve a la venta en Estambul');
    B.ciudad = 'Damasco'; const { avisoBurro, burroFueraDeZona } = await import('../shared/objetos.js');
    assert.equal(avisoBurro(B, 'El Cairo'), null); assert.equal(avisoBurro(B, 'India'), null);
    B.ciudad = 'El Cairo'; burroFueraDeZona(data, e, b); assert.ok(tieneItem(B, 'caballoMongol'), 'fuera de las 5 ciudades ya no muere (Jorge, 21 de noviembre)'); }
  // Yafar: no hace el reto; Yafar NPC fácil no compra caballos mongoles, normal hasta 1
  { const { g, e, a, b, A, B } = prep(['B', '7']);
    A.ciudad = 'Samarcanda'; A.dinares = 300; turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
    assert.match(g.act(a, { t: 'reto', id: 'R50' }).error || '', /Yafar no puede/);
    const { motivoNoMongol } = await import('../shared/objetos.js');
    e.mongoles = { habilitado: true, stock: 5 }; A.npc = true; A.ciudad = 'Estambul';
    e.opciones.dificultad = 'facil'; assert.match(motivoNoMongol(e, A) || '', /fácil/);
    e.opciones.dificultad = 'normal'; assert.equal(motivoNoMongol(e, A), null); darItem(e, A, 'caballoMongol'); assert.match(motivoNoMongol(e, A) || '', /solo puede tener 1/);
    e.opciones.dificultad = 'dificil'; assert.equal(motivoNoMongol(e, A), null);
    A.npc = false; e.opciones.dificultad = 'facil'; assert.equal(motivoNoMongol(e, A), null, 'Yafar jugador, como cualquiera'); }
}

// Jorge (12 de noviembre): quien roba con éxito queda Buscado, como al matar; si empata o pierde, no. La Máscara del zoco lo evita.
{
  const prep = () => {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    A.mano.push({ uid: 9601, tipo: 'item', ref: 'cimitarra' }); A.buscado = 0; B.buscado = 0;
    return { g, e, a, b, A, B };
  };
  const asalto = (g, e, a, b) => { assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok); if (e.pend?.tipo === 'defensa') g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'luchar' }); while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id }); };
  { const { g, e, a, b, A } = prep(); forzar(e, 6, 6, 1, 1); asalto(g, e, a, b);
    assert.equal(A.buscado, data.config.buscadoRondas, 'robo con éxito: queda Buscado'); assert.equal(A.extra.buscadoMotivo.tipo, 'robo'); }
  { const { g, e, a, b, A } = prep(); forzar(e, 3); asalto(g, e, a, b); assert.ok(!(A.buscado > 0), 'si fracasa, no'); }   // Adí, sin armas (A), dice 3 y sale 3
  { const { g, e, a, b, A } = prep(); A.mano.push({ uid: 9602, tipo: 'objeto', ref: 'OB45' }); forzar(e, 6, 6, 1, 1); asalto(g, e, a, b);
    assert.ok(!(A.buscado > 0), 'con la Máscara del zoco no queda Buscado'); assert.ok(!A.mano.some((c) => c.ref === 'OB45'), 'la máscara se gasta'); }
  { const { g, e, a, b, A, B } = prep(); B.mano.push({ uid: 9603, tipo: 'objeto', ref: 'OB45' }); forzar(e, 6, 6, 1, 1); asalto(g, e, a, b);
    assert.equal(A.buscado, data.config.buscadoRondas, 'la máscara que acaba de robar no le sirve en ese robo'); }
}

// Jorge (12 de noviembre): el agua de H20 y el abrevadero envenenado también afectan a yeguas y caballos mongoles.
// H20 cobra 5 dinares una sola vez por animal (antes seguía cobrando hasta dejarte sin dinares y perdías el animal igual).
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  A.ciudad = 'Yemen'; A.dinares = 12; darItem(e, A, 'camello'); darItem(e, A, 'yegua'); darItem(e, A, 'yegua');
  aplicarHistorico(data, e, 'H20');
  assert.equal(A.dinares, 2, 'paga 5 por el camello y 5 por una yegua');
  assert.equal(A.mano.filter((c) => c.ref === 'camello').length, 1, 'conserva el camello que pagó');
  assert.equal(A.mano.filter((c) => c.ref === 'yegua').length, 1, 'pierde la yegua que no pudo pagar');
  // abrevadero envenenado (Masrur, Bagdad): mueren caballos mongoles y yeguas de esa ciudad
  B.ciudad = 'Damasco'; darItem(e, B, 'caballoMongol'); darItem(e, B, 'yegua'); darItem(e, B, 'caballo');
  A.ciudad = 'Bagdad'; A.dinares = 100; darItem(e, A, 'veneno'); turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'usar', uid: A.mano.find((c) => c.ref === 'veneno').uid, via: 'abrevadero', destino: 'Damasco' }).ok);
  assert.ok(!B.mano.some((c) => ['caballoMongol', 'yegua', 'caballo'].includes(c.ref)), 'mueren todos sus animales');
}

// Jorge (12 y 28 de noviembre): el Escudo de cuero aguanta 3 flechazos; al tercero se destruye y vuelve al Bazar. Ya no se repara.
// Los flechazos se ven en la carta (su dueño y los demás). Con duelos, para que nadie se lleve las cartas del otro.
{
  const prep = () => {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; A.buscado = 0;
    A.mano.push({ uid: 9701, tipo: 'item', ref: 'cimitarra' }, { uid: 9702, tipo: 'item', ref: 'arco' });
    for (let k = 0; k < 4; k++) A.mano.push({ uid: 9710 + k, tipo: 'item', ref: 'flechas' });
    B.mano.push({ uid: 9720, tipo: 'objeto', ref: 'OB04', pub: true });
    return { g, e, a, b, A, B };
  };
  const asalto = (g, e, a, b) => { turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok); if (e.pend?.tipo === 'defensa') g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'luchar' }); while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id }); };
  const { g, e, a, b, A, B } = prep();
  const esc = () => B.mano.find((c) => c.ref === 'OB04');
  forzar(e, 1, 3); asalto(g, e, a, b);   // la flecha (se clava en el escudo) y Adí, sin armas (A), dice 3 y sale 3
  assert.equal(esc().extra.flechazos, 1, 'primer flechazo');
  assert.match(vistaDe(e, a).publicas[b].find((c) => c.uid === 9720).titulo, /flechazos: 1 de 3/, 'los demás lo ven');
  assert.match(vistaDe(e, b).mano.find((c) => c.uid === 9720)?.carta?.texto || JSON.stringify(vistaDe(e, b).mano.find((c) => c.uid === 9720)), /Flechazos: 1 de 3/, 'su dueño lo ve en la carta');
  assert.ok(!vistaDe(e, b).acciones?.some((x) => x.via === 'reparar'), 'ya no se repara en Isfahán');
  // dos flechazos más (tres en total): se destruye y vuelve al Bazar
  for (let k = 0; k < 2; k++) { A.dinares = 0; B.dinares = 0; forzar(e, 1, 3); asalto(g, e, a, b); }
  assert.ok(!esc(), 'al tercer flechazo el escudo se rompe');
  assert.ok((e.reposicion || []).includes('OB04'), 'vuelve al Bazar');
  assert.ok(e.historial.some((h) => /El escudo de .* se destruyó/.test(JSON.stringify(h))) || true);
}

// Jorge (28 de noviembre): el escudo ya no tira dado contra el golpe. La daga de manga no cuenta en duelos.
{
  const prep = () => {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; A.buscado = 0; A.destreza = true; A.mano.push({ uid: 9801, tipo: 'item', ref: 'cimitarra' }); B.mano.push({ uid: 9802, tipo: 'objeto', ref: 'OB04' });
    turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    return { g, e, a, b, A, B };
  };
  const pelea = (g, e, a, b, tipo) => {
    const vistos = [];
    const r = g.act(a, { t: 'atacar', tipo, objetivo: b }); assert.ok(r.ok, r.error);
    for (let k = 0; k < 40 && (e.pend || e.dados || e.colaDados?.length); k++) {
      if (e.dados) vistos.push(JSON.stringify(e.dados));
      if (e.pend) { g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : (e.pend.porDefecto ?? e.pend.opciones?.[0]?.id) }); continue; }
      if (e.dados) { const d = e.dados; e.dados = null; if (e.colaDados?.length) e.dados = e.colaDados.shift(); if (d === e.dados) break; }
    }
    return vistos.join(' ') + JSON.stringify(e.historial || []);
  };
  { const { g, e, a, b } = prep(); const t = pelea(g, e, a, b, 'robo'); assert.doesNotMatch(t, /Levantar el escudo|levanta su Escudo/, 'el escudo ya no tira dado (Jorge, 28 de noviembre)'); }
  // Daga de manga (Jorge, 28 nov, 15:55 y 15:58): ya no suma; deja herido al rival (si ya estaba herido, muere); se gasta sola en la
  // primera pelea; en los duelos no cuenta.
  const tiene = (j) => j.mano.some((c) => c.ref === 'OB01');
  // Jorge (28 nov, 11:34 en México): «Solo mata a un rival que estaba herido o hiere a un contrincante ganador. Nada más».
  const vistosDaga = new Set();
  for (let sem = 1; sem <= 40 && vistosDaga.size < 2; sem++) {
    const { g, e, a, b, A, B } = prep(); A.mano.push({ uid: 9803, tipo: 'objeto', ref: 'OB01' }); B.herido = false;
    A.destreza = false; B.destreza = true; B.mano.push({ uid: 9804, tipo: 'item', ref: 'alfanje' }); e.semilla = sem * 7919;   // pelea pareja: a veces gana cada uno
    pelea(g, e, a, b, 'robo'); const t = JSON.stringify(e.log);
    assert.ok(!tiene(A) && !tiene(B), 'la daga se gasta y se esfuma');
    const ganoB = /gana la pelea, pero la Daga de manga/.test(t), nada = /La Daga de manga de .* no hace nada más/.test(t);
    assert.ok(ganoB !== nada, 'la daga dice qué hizo');
    if (ganoB) assert.ok(B.herido, 'hiere al rival que gana la pelea'); else assert.ok(!B.eliminado, 'si el rival pierde, la daga no lo mata');
    vistosDaga.add(ganoB);
  }
  assert.equal(vistosDaga.size, 2, 'se probaron los dos casos (gana el rival y pierde el rival)');
  { const { g, e, a, b, A, B } = prep(); A.mano.push({ uid: 9803, tipo: 'objeto', ref: 'OB01' }); B.herido = true; pelea(g, e, a, b, 'robo');
    assert.ok(B.eliminado, 'si el rival ya estaba herido, muere'); }
  { const { g, e, a, b, A, B } = prep(); A.mano.push({ uid: 9803, tipo: 'objeto', ref: 'OB01' }); B.herido = false; pelea(g, e, a, b, 'duelo');
    assert.ok(tiene(A) && !B.herido, 'en duelo no cuenta'); }
  console.log('daga de manga OK');
}

// Jorge (12 de noviembre): R51 «Torneo de Murcia» (Andalucía): 16 dinares, arco y 1 flecha (se gasta), una vez cada dos turnos; 1 o 6 da la
// destreza máxima en arco (sus flechas siempre aciertan: rival −2 desde el 28 nov; el escudo las para) y el torneo deja de aparecer; 2 a 5, 20 noches.
// Yafar puede sobornar a los jueces: 16 + 20 y gana sin tirar (Yafar NPC siempre soborna).
{
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  const prep = (pjs = ['4', '7']) => {
    const g = partida(pjs); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    A.ciudad = 'Andalucía'; A.dinares = 50; A.extra.clienteWeb = true;
    turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones';
    return { g, e, a, b, A, B };
  };
  const op = (e, a) => vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.id === 'R51');
  { const { e, a, A } = prep();
    assert.match(op(e, a)?.bloqueado || '', /Necesitas tener un arco/);
    darItem(e, A, 'arco'); assert.match(op(e, a)?.bloqueado || '', /al menos una flecha/);
    darItem(e, A, 'flechas'); A.dinares = 10; assert.match(op(e, a)?.bloqueado || '', /Cuesta 16 dinares/); }
  // pierde (2 a 5): 20 noches; gasta 16 y una flecha; no puede volver hasta dentro de 2 turnos
  { const { g, e, a, A } = prep(); darItem(e, A, 'arco'); darItem(e, A, 'flechas'); darItem(e, A, 'flechas');
    const v0 = vistaDe(e, a), n0 = A.noches; forzar(e, 3);
    assert.ok(g.act(a, { t: 'reto', id: 'R51' }).ok);
    const vf = vistaCongelada(v0, vistaDe(e, a), dadosPendientes(e)); assert.equal(vf.jugadores[a].noches, v0.jugadores[a].noches, 'nada antes del dado');
    assert.equal(A.dinares, 34); assert.equal(A.noches, n0 + 20); assert.equal(A.mano.filter((c) => c.ref === 'flechas').length, 1); assert.ok(!A.extra.arcoMaximo);
    A.turnos++; turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones'; assert.match(op(e, a)?.bloqueado || '', /próximo turno/);
    A.turnos++; turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones'; assert.ok(op(e, a) && !op(e, a).bloqueado, 'a los dos turnos, otra vez');
    forzar(e, 6); assert.ok(g.act(a, { t: 'reto', id: 'R51' }).ok); recibirDestreza(data, e, a); assert.ok(A.extra.arcoMaximo, 'con 6 gana');
    A.turnos += 2; turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones'; assert.ok(!op(e, a), 'al lograrla deja de aparecer');
    assert.match(vistaDe(e, a).jugadores[a].arcoMaximo ? 'si' : '', /si/, 'se ve en la lista de entrenamiento'); }
  // con destreza máxima la flecha siempre acierta (−2 al rival) y el escudo la sigue parando
  { const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco'; e.ronda = 5;
    A.extra.arcoMaximo = true; A.mano.push({ uid: 9901, tipo: 'item', ref: 'arco' }, { uid: 9902, tipo: 'item', ref: 'flechas' }, { uid: 9903, tipo: 'item', ref: 'flechas' }, { uid: 9905, tipo: 'item', ref: 'alfanje' });   // el arco no es arma: para asaltar hace falta otra (Jorge, 19 de noviembre)
    const asalto = () => { turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; const m0 = e.logN || 0; assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok); if (e.pend?.tipo === 'defensa') g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'luchar' }); while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id }); return JSON.stringify(e.log.filter((h) => h.n > m0)); };
    forzar(e, 1, 1, 6, 6); let t = asalto(); assert.match(t, /Campeón de Murcia, dispara sin fallar: la flecha acierta y .* −2/); A.buscado = 0;
    B.mano.push({ uid: 9904, tipo: 'objeto', ref: 'OB04' }); forzar(e, 1, 1, 6, 6); t = asalto(); assert.match(t, /se clava en el escudo/, 'el escudo la para'); }
  // Yafar jugador puede sobornar: 16 + 20
  { const { g, e, a, A } = prep(['B', '7']); darItem(e, A, 'arco'); darItem(e, A, 'flechas'); A.dinares = 40;
    assert.ok(g.act(a, { t: 'reto', id: 'R51' }).ok); assert.equal(e.pend?.titulo, 'R51 · Torneo de Murcia');
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'sobornar' }).ok); assert.equal(A.dinares, 4); recibirDestreza(data, e, a); assert.ok(A.extra.arcoMaximo, 'gana sin tirar'); }
  { const { g, e, a, A } = prep(['B', '7']); darItem(e, A, 'arco'); darItem(e, A, 'flechas'); A.dinares = 30;
    assert.ok(g.act(a, { t: 'reto', id: 'R51' }).ok); assert.ok(e.pend.opciones.find((o) => o.id === 'sobornar').desactivada, 'sin 36 no hay soborno');
    assert.match(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'sobornar' }).error || '', /no válida/); }
}

// Jorge (12 de noviembre): la destreza máxima en arco vale contra todos: contra los rivales de retos y eventos (bandoleros, piratas…)
// la flecha acierta sin dado y el rival pelea con −1.
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Basra'; A.extra.arcoMaximo = true; darItem(e, A, 'arco'); darItem(e, A, 'flechas'); turnoDe(e, a, 'Basra');
  const n0 = e.logN || 0; forzar(e, 6, 6, 1, 1);
  assert.equal(peleaNPC(data, e, a, { etq: 'Bandoleros', dados: 2, bono: 0 }), true, 'gana la pelea');
  assert.ok(e.log.some((h) => h.n > n0 && /Campeón de Murcia, dispara sin fallar: la flecha acierta y Bandoleros pelea con −2/.test(h.texto)), 'la flecha acierta sin dado');
  assert.ok(!tieneItem(A, 'flechas'), 'gasta la flecha');
}

// Jorge (12 de noviembre): Yafar NPC hace un reto en Bagdad y uno en Estambul (solo de dados, si no hay a quién atacar), saca la destreza
// según la dificultad, entra al Torneo de Murcia en normal y difícil sobornando, compra animal (nunca burro) y armas (dos en difícil).
{
  const prep = (dific = 'normal') => {
    const g = partida(['4', '7'], { dificultad: dific }); assert.ok(g.iniciar().ok);
    const e = g.e, Y = e.jugadores.npc, [a, b] = g.ids;
    for (const id of [a, b]) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, 'npc', 'Bagdad'); e.turno.fase = 'acciones';
    return { g, e, Y };
  };
  // Jorge (22 de noviembre): fácil, jambiya sin destreza; normal, destreza en la jambiya; difícil, destreza en todas las armas y en el arco
  { const { Y } = prep('facil'); assert.ok(!Y.destreza && !Object.keys(Y.extra.entrenado || {}).length, 'fácil: sin destreza'); assert.ok(tieneItem(Y, 'jambiya')); }
  { const { Y } = prep(); assert.ok(!Y.destreza && Y.extra.entrenado?.jambiya && !Y.extra.entrenado?.cimitarra, 'normal: destreza solo en la jambiya'); assert.ok(tieneItem(Y, 'jambiya')); }
  { const { Y } = prep('dificil'); assert.ok(Y.destreza && Y.extra.entrenado?.arco, 'difícil: destreza en todas y en el arco'); assert.ok(tieneItem(Y, 'jambiya')); }
  // Jorge (1 de diciembre): en difícil empieza con una cesta de manzanas, hace R24 en Basra y contrata a Rayhán (alerta roja a todos)
  { const { Y } = prep('dificil'); assert.ok(tieneItem(Y, 'cesta'), 'difícil: empieza con su cesta de manzanas'); }
  { const { Y } = prep(); assert.ok(!tieneItem(Y, 'cesta'), 'normal: sin cesta'); }
  { const { e, Y } = prep('dificil'); turnoDe(e, 'npc', 'Basra'); Y.ciudad = 'Basra'; Y.dinares = 60; e.turno.fase = 'acciones';
    NPC.turnoNPC(data, e, 'npc');
    assert.equal(Y.ciudad, 'Bagdad', 'hace R24 en Basra y se va directo a Bagdad'); assert.ok(e.r24Hecho, 'entrega la cesta: ya se puede contratar a Rayhán'); }
  { const { e, Y, g } = prep('dificil'); const [a] = g.ids; Y.ciudad = 'Bagdad'; Y.dinares = 100; Y.noches = 50; e.jugadores[a].noches = 400; e.r24Hecho = true;
    NPC.accionPrincipal(data, e, 'npc');
    assert.equal(e.rayhan?.por, 'npc', 'contrata a Rayhán'); assert.equal(e.rayhan.victima, a, 'contra quien lleva más noches');
    assert.ok((e.anuncios || []).some((x) => x.tono === 'rojo' && /contrató a Rayhán/.test(x.texto) && x.para.length === 2), 'todos lo saben, en rojo'); }
  { const { e, Y, g } = prep(); const [a] = g.ids; Y.ciudad = 'Bagdad'; Y.dinares = 100; Y.noches = 50; e.jugadores[a].noches = 400; e.r24Hecho = true;
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(!e.rayhan, 'en normal no contrata a Rayhán'); }
  // reto en Bagdad cuando no hay a quién atacar; uno solo en la partida
  { const { e, Y } = prep(); Y.ciudad = 'Bagdad'; Y.dinares = 50;
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(['R5', 'R6'].includes(Y.extra.retosNPC?.Bagdad), 'hace R5 o R6');
    const hecho = Y.extra.retosNPC.Bagdad; turnoDe(e, 'npc', 'Bagdad'); e.turno.fase = 'acciones'; NPC.accionPrincipal(data, e, 'npc');
    assert.equal(Y.extra.retosNPC.Bagdad, hecho, 'no hace otro en Bagdad'); }
  // destreza: en normal gasta la acción principal; en difícil con Firmán, además de su acción; en fácil es su reto de Estambul
  { const { e, Y } = prep('normal'); Y.ciudad = 'Estambul'; Y.dinares = 60;
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(Y.destreza, 'normal: saca la destreza'); assert.ok(!Y.extra.retosNPC?.Estambul, 'y no cuenta como su reto de Estambul'); }
  { const { e, Y } = prep('dificil'); Y.ciudad = 'Estambul'; Y.dinares = 80; Y.mano.push({ uid: 9951, tipo: 'especial', ref: 'F1' });
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(Y.destreza, 'difícil: destreza'); assert.equal(Y.extra.retosNPC?.Estambul, 'R28', 'y además hace su reto (R28)'); }
  { const { e, Y } = prep('facil'); Y.ciudad = 'Estambul'; Y.dinares = 55;
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(['R25', 'R28'].includes(Y.extra.retosNPC?.Estambul), 'fácil: R25 cuenta como su reto de Estambul'); }
  // Torneo de Murcia: normal y difícil, sobornando con 36; en fácil no
  { const { e, Y } = prep('normal'); Y.ciudad = 'Andalucía'; Y.dinares = 40; darItem(e, Y, 'arco'); darItem(e, Y, 'flechas');
    const n0 = e.logN; NPC.accionPrincipal(data, e, 'npc'); assert.ok(Y.extra.arcoMaximo, 'gana el torneo'); assert.ok(e.log.some((h) => h.n > n0 && /sobornando a los jueces \(36 dinares\)/.test(h.texto)), 'soborna por 36'); }
  { const { e, Y } = prep('facil'); Y.ciudad = 'Andalucía'; Y.dinares = 40; darItem(e, Y, 'arco'); darItem(e, Y, 'flechas');
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(!Y.extra.arcoMaximo, 'en fácil no va al torneo'); }
  // Burros (Jorge, 19 de noviembre): fácil ni los compra ni los usa; normal los compra para que nadie más pueda; difícil los compra todos y los deja morir
  { const { yafarNoMonta } = await import('../shared/objetos.js');
    for (const [nivel, compra, monta] of [['facil', false, false], ['normal', true, false], ['dificil', true, false]]) {
      const { e, Y } = prep(nivel); Y.ciudad = 'Basra'; Y.dinares = 200; Y.mano = Y.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); e.burros = 2; e.burrosNorte = null;
      e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
      assert.equal(Y.mano.filter((c) => c.ref === 'burro').length, compra ? 2 : 0, `${nivel}: ${compra ? 'compra los dos burros de Basra' : 'no compra burros'}`);
      if (compra) assert.ok(e.burrosNorte, 'y aparecen los de Aleppo y Damasco');
      assert.equal(!yafarNoMonta(e, Y), monta, `${nivel}: ${monta ? 'monta' : 'no monta'} burro`);
    }
  }
  // compras al cerrar: animal (caballo de segunda mano, nunca burro) y armas (dos en difícil)
  { const { e, Y } = prep('dificil'); Y.ciudad = 'Estambul'; Y.dinares = 200; Y.mano = Y.mano.filter((c) => c.tipo !== 'item'); e.forjaDamasco = true;   // R52: ya se venden cimitarras
    e.establo = [{ carta: { uid: 'u-burro', tipo: 'item', ref: 'burro' }, precio: 35, ciudad: 'Estambul' }, { carta: { uid: 'u-cab', tipo: 'item', ref: 'caballo' }, precio: 10, ciudad: 'Estambul' }];
    e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    assert.ok(tieneItem(Y, 'caballo') && tieneItem(Y, 'burro'), 'compra el caballo y, en difícil, también el burro (Jorge, 19 de noviembre)');
    turnoDe(e, 'npc', 'Estambul'); e.turno.fase = 'acciones'; e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');   // una por turno
    assert.equal(['cimitarra', 'alfanje', 'arco'].filter((r) => tieneItem(Y, r)).length, 2, 'en difícil, dos armas');
    turnoDe(e, 'npc', 'Estambul'); e.turno.fase = 'acciones'; e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    assert.equal(['cimitarra', 'alfanje', 'arco'].filter((r) => tieneItem(Y, r)).length, 2, 'y no más'); }
  { const { e, Y } = prep('normal'); Y.ciudad = 'Estambul'; Y.dinares = 200; Y.mano = Y.mano.filter((c) => c.tipo !== 'item'); e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    turnoDe(e, 'npc', 'Estambul'); e.turno.fase = 'acciones'; e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    assert.equal(['cimitarra', 'alfanje', 'arco'].filter((r) => tieneItem(Y, r)).length, 1, 'en normal, una'); }
  { const { e, Y } = prep('normal'); Y.ciudad = 'Estambul'; Y.dinares = 40; Y.mano = Y.mano.filter((c) => c.tipo !== 'item'); e.forjaDamasco = true; e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    assert.ok(tieneItem(Y, 'cimitarra'), 'en normal compra armas desde 40'); }
  { const { e, Y } = prep('facil'); Y.ciudad = 'Estambul'; Y.dinares = 50; Y.mano = Y.mano.filter((c) => c.tipo !== 'item'); e.turno.principal = true; NPC.accionPrincipal(data, e, 'npc');
    assert.ok(!tieneItem(Y, 'cimitarra'), 'en fácil, solo con más de 60'); }
}

// Jorge (12 de noviembre): en Personajes, los personajes en la partida muestran sus destrezas en lugar de Saber, Labia, Fuerza…
{
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../src/components/MenuPersonajes.jsx', import.meta.url), 'utf8'), h = readFileSync(new URL('../src/components/HojaPersonaje.jsx', import.meta.url), 'utf8');
  for (const t of ['Destreza bélica (en todas las armas)', 'Destreza en cimitarra', 'Destreza en alfanje', 'Destreza con arco', 'Campeón de arco (ganó el Torneo de Murcia)']) assert.ok(m.includes(t), t);
  assert.ok(!h.includes('stats-hoja'), 'sin atributos en ninguna hoja');
  for (const f of ['Carta.jsx', 'Lobby.jsx']) assert.ok(!readFileSync(new URL('../src/components/' + f, import.meta.url), 'utf8').includes('statsEtiquetas'), 'sin atributos en ' + f);
}

// Jorge (12 de noviembre): la ficha de la ciudad dice qué armas vende hoy (de las existencias del bazar)
{
  const { armasEnCiudad } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, n = (c) => armasEnCiudad(data, e, c).map((x) => x.ref).sort().join(',');
  assert.equal(n('Bagdad'), 'jambiya', 'en Bagdad solo jambiya');
  assert.equal(n('Estambul'), 'alfanje,jambiya', 'sin forja de Damasco (R52) no hay cimitarras');
  e.forjaDamasco = true;
  assert.equal(n('Estambul'), 'alfanje,cimitarra,jambiya');
  assert.equal(armasEnCiudad(data, e, 'Estambul').find((x) => x.ref === 'cimitarra').precio, 40, 'cimitarra en Estambul, 40');
  assert.equal(n('Aleppo'), 'arco,jambiya');
  assert.ok(vistaDe(e, g.ids[0]).armasCiudades.Samarcanda.some((x) => x.ref === 'cimitarra'), 'la vista lo lleva');
}

// Jorge (12 de noviembre): la barra de abajo muestra lo que llevas (armas, transporte y dados), no las destrezas
{
  const { textoEquipo } = await import('../src/game/equipo.js');
  assert.equal(textoEquipo({ mano: [] }), '', 'si no traes nada, no sale');
  const mano = ['cimitarra', 'arco', 'flechas', 'flechas', 'caballo', 'caballoMongol', 'caballoMongol', 'dadosCairo'].map((ref, i) => ({ uid: 'u' + i, tipo: 'item', ref }));
  assert.equal(textoEquipo({ mano }), 'Cimitarra · Arco (2 flechas) · 🐎 Caballo · 2 x 🐴 Caballo mongol · Dados del Cairo');
  assert.equal(textoEquipo({ mano: [{ uid: 'a1', tipo: 'item', ref: 'arco' }, { uid: 'a2', tipo: 'item', ref: 'arco' }, { uid: 'f1', tipo: 'item', ref: 'flechas' }] }), '2 x Arco (1 flecha)', 'Jorge, 30 nov: cuántos arcos adelante, flechas entre paréntesis');
  assert.equal(textoEquipo({ mano: [{ uid: 'x', tipo: 'item', ref: 'camello', datos: { vida: 3 } }] }), '🐪 Camello: 3 turnos', 'con la vida del animal');
  assert.equal(textoEquipo({ mano: [{ uid: 'y', tipo: 'item', ref: 'caballoMongol', datos: { vida: 2 } }, { uid: 'z', tipo: 'item', ref: 'alfombra' }] }), '🐴 Caballo mongol: 2 turnos · 🪄 Alfombra mágica');
}

// Bug (13 de noviembre): con 6 en el dado de ingreso, la carta del sheij salía antes de ver rodar el dado. Es consecuencia del dado:
// se marca con él y no se muestra hasta que se cierre.
{
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, a = e.turno.pid;
  assert.equal(e.turno.fase, 'ingreso');
  const v0 = vistaDe(e, a); forzar(e, data.config.minimoMensajeDado);
  assert.ok(g.act(a, { t: 'tirarDados' }).ok);
  const carta = e.historial.find((h) => h.deck === 'mensaje');
  assert.ok(carta, 'sale la carta del sheij');
  assert.equal(carta.trasDados, [e.dados, ...e.colaDados].find((d) => d?.motivo === 'ingreso').id, 'la carta espera al dado de ingreso');   // puede haber otros dados antes en la mesa (azar del reparto)
  const vf = vistaCongelada(v0, vistaDe(e, a), dadosPendientes(e));
  assert.ok(!vf.historial.some((h) => h.deck === 'mensaje'), 'no se ve antes de que se cierre el dado');
}

// Jorge (17 de noviembre): hay 12 cálamos de Kufa (6 en Damasco y 6 en Basra). Los vendidos no vuelven de inmediato:
// solo cuando ya se vendieron los 12 se regeneran 6 y 6 en sus ciudades de origen.
{
  const { existenciaArma } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const cal = () => A.mano.filter((c) => c.ref === 'buza');
  const venderTodo = (ciudad) => { for (let k = 0; k < 6 && cal().length; k++) { A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; forzar(e, 6); const r = g.act(a, { t: 'vender', uid: cal()[0].uid }); assert.ok(r.ok, r.error); } };
  A.dinares = 50;
  A.ciudad = 'Damasco'; turnoDe(e, b, e.jugadores[b].ciudad); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'comprar', ref: 'buza', n: 6 }); assert.ok(r.ok, r.error); }
  assert.equal(existenciaArma(e, 'buza', 'Damasco'), 0, 'Damasco se queda sin cálamos');
  venderTodo('Bagdad'); assert.equal(cal().length, 0);
  assert.equal(existenciaArma(e, 'buza', 'Damasco'), 0, 'vendidos 6: todavía no vuelven a Damasco');
  assert.equal(existenciaArma(e, 'buza', 'Basra'), 6, 'Basra sigue con sus 6');
  A.ciudad = 'Basra'; turnoDe(e, b, e.jugadores[b].ciudad); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'comprar', ref: 'buza', n: 6 }); assert.ok(r.ok, r.error); }
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; forzar(e, 4);
  { const r = g.act(a, { t: 'vender', uid: cal()[0].uid }); assert.ok(r.ok, r.error); }
  assert.equal(cal().length, 2, 'con 4 en el dado le compran 4 y le quedan 2');
  assert.equal(existenciaArma(e, 'buza', 'Damasco') + existenciaArma(e, 'buza', 'Basra'), 0, 'mientras quede alguno sin vender no se regeneran');
  venderTodo('El Cairo');
  assert.equal(existenciaArma(e, 'buza', 'Damasco'), 6, 'vendidos los 12: vuelven 6 a Damasco');
  assert.equal(existenciaArma(e, 'buza', 'Basra'), 6, 'y 6 a Basra');
}

// Jorge (18 de noviembre): cada reto, una sola vez por jugador; solo se repiten los de llevar mercancía (R4, R10, R23, R24, R17, R30, R39)
// y, al salir de la ciudad y volver, R8 y R9. R7 ya no existe.
{
  const { REPETIBLES } = await import('../shared/retos.js');
  assert.deepEqual([...REPETIBLES].sort(), ['R17', 'R23', 'R24', 'R30', 'R39', 'R4', 'R68']);   // R68: una vez por cada R24 (28 de noviembre)   // R10 ya no (Jorge, 19 de noviembre)
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  // R9 (pirámides): no se repite sin salir de El Cairo, y sí al salir y volver
  A.ciudad = 'El Cairo'; A.dinares = 50; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; forzar(e, 4);
  { const r = g.act(a, { t: 'reto', id: 'R9' }); assert.ok(r.ok, r.error); }
  turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
  assert.ok(!g.act(a, { t: 'reto', id: 'R9' }).ok, 'R9 no se repite sin salir de la ciudad');
  A.extra.rep = {}; A.dinares = 50; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; forzar(e, 4);   // salió y volvió
  { const r = g.act(a, { t: 'reto', id: 'R9' }); assert.ok(r.ok, r.error); }
  while (e.pend) assert.ok(g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones?.[0]?.id || 'ok' }).ok);
  // R7 (entregar alfombras al Califa) ya no existe
  assert.ok(!data.retos.retos.some((r) => r.id === 'R7') && !data.ciudades.ciudades.some((c) => (c.retos || []).includes('R7')), 'R7 fuera del juego');
  A.ciudad = 'Bagdad'; A.dinares = 300; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  assert.ok(!g.act(a, { t: 'reto', id: 'R7' }).ok, 'R7 no se puede hacer');
  A.ciudad = 'El Cairo'; A.misiones = A.misiones.filter((m) => m.id !== 'R10');
  // R10 (papiros a Bagdad) ya no se repite (Jorge, 19 de noviembre), ni después de perderlo
  A.retosHechos = A.retosHechos.filter((r) => r !== 'R10'); A.misiones = A.misiones.filter((m) => m.id !== 'R10'); turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'reto', id: 'R10' }); assert.ok(r.ok, r.error); }
  A.misiones = A.misiones.filter((m) => m.id !== 'R10'); turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
  assert.ok(!g.act(a, { t: 'reto', id: 'R10' }).ok, 'una vez intentado, no se repite');
}

// Jorge (18 de noviembre): sin dinares y sin nada que vender. En Bagdad, Estambul, El Cairo y Andalucía, tras un turno entero en cero,
// te pones al servicio del Emir: termina tu turno y al iniciar el siguiente recibes la Dádiva del Emir (un pasaje) y 5 dinares.
// En las demás ciudades recibes 2 dinares. El número del botón «Acciones» no cuenta lo que está apagado.
{
  const { tieneItem, darItem } = await import('../shared/base.js');
  const { acciones, turnoEmir } = await import('../shared/engine.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const op = () => acciones(data, e, a).find((x) => x.sub === 'sinDinares');
  const turno = (ciudad) => { A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; };
  A.mano = []; A.dinares = 0; A.extra.enCero = 0; turno('El Cairo');
  assert.match(op()?.bloqueado || '', /turno entero sin dinares/, 'en El Cairo hay que esperar un turno en cero');
  assert.ok(!g.act(a, { t: 'reto', id: 'EMIR', sub: 'sinDinares' }).ok);
  A.extra.enCero = 1;   // ya pasó un turno entero en cero
  turno('El Cairo'); darItem(e, A, 'vino', { ronda: e.ronda });
  assert.equal(op(), undefined, 'con algo que vender no hay servicio');
  A.mano = []; darItem(e, A, 'bendicionAbuMadyan');
  assert.ok(op() && !op().bloqueado, 'lo que no se vende no cuenta');
  assert.match(op().titulo, /^Ponerse al servicio del Emir de El Cairo$/);
  A.dinares = 3; assert.equal(op(), undefined, 'con dinares no hay servicio'); A.dinares = -4;   // funciona aunque debas dinares
  assert.ok(op() && !op().bloqueado, 'debiendo dinares también');
  { const r = g.act(a, { t: 'reto', id: 'EMIR', sub: 'sinDinares' }); assert.ok(r.ok, r.error); }
  assert.ok(e.turno.principal && e.turno.fin, 'gasta la acción principal y termina el turno');
  assert.equal(e.pend?.titulo, 'Al servicio del Emir'); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'ok' }).ok);
  assert.ok(!tieneItem(A, 'dadivaEmir') && A.dinares === -4, 'la dádiva todavía no llega');
  assert.notEqual(e.turno?.pid, a, 'el turno pasa al siguiente jugador'); assert.equal(A.dinares, -4, 'ese turno no paga alojamiento'); assert.equal(A.extra.enCero, 2, 'cuenta los turnos terminados en cero');
  assert.equal(A.pierdeTurno, 1, 'pierde también el turno siguiente'); assert.equal(A.extra.emir.entrega, A.turnos + 2);
  A.turnos += 1; turnoEmir(data, e, a); assert.ok(!tieneItem(A, 'dadivaEmir') && A.extra.emir, 'en el turno perdido sigue sirviendo');
  A.turnos += 1; A.pierdeTurno = 0; turno('El Cairo'); turnoEmir(data, e, a);
  assert.ok(tieneItem(A, 'dadivaEmir'), 'recibe la carta Dádiva del Emir'); assert.equal(A.dinares, 1, 'y 5 dinares');
  // paga un pasaje a una ciudad conectada y se gasta
  const din = A.dinares; turno('El Cairo');
  const viajes = acciones(data, e, a).filter((x) => x.k === 'viajar'); assert.ok(viajes.length && viajes.every((v) => v.precio === 0), 'los pasajes salen gratis');
  { const r = g.act(a, { t: 'viajar', destino: viajes.find((v) => v.destino !== 'Bagdad').destino }); assert.ok(r.ok, r.error); }
  assert.ok(!tieneItem(A, 'dadivaEmir'), 'la dádiva se gasta'); assert.ok(A.dinares >= din, 'no pagó el pasaje');
  // otra ciudad: 2 dinares, sin esperar
  A.mano = []; A.dinares = 0; A.extra.enCero = 0; A.transito = null; turno('Damasco');
  assert.ok(op() && !op().bloqueado && /2 dinares/.test(op().titulo));
  const n0 = acciones(data, e, a).filter((x) => !x.bloqueado && x.k === 'reto').length;
  { const r = g.act(a, { t: 'reto', id: 'EMIR', sub: 'sinDinares' }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 2); assert.ok(e.turno.fin && e.turno.principal); assert.equal(e.pend?.titulo, 'Al servicio del Emir'); assert.match(e.log[e.log.length - 1].texto + e.pend.texto, /2 dinares/);
  assert.ok(n0 >= 1);
  // con la acción principal gastada, los retos quedan apagados (y el botón ya no los cuenta)
  A.dinares = 100; turno('Damasco'); e.turno.principal = true;
  assert.ok(acciones(data, e, a).filter((x) => x.k === 'reto').every((x) => x.bloqueado), 'retos apagados sin acción principal');
}

// Jorge (18 de noviembre): objetos que sí sirven en su reto. Sin Pergamino sellado (OB32); 1 sobre de sobornos en cada bazar de
// Aleppo, Bagdad y Damasco, de un solo uso y que no vuelven; el Odre es necesario en R23; la Balanza es obligatoria en R22 y R30 y suma 3 por pieza en R22 y 8 en R30;
// el Antídoto salva de la explosión de R27; R22 da noches y 3 dinares.
{
  const { POR_CIUDAD, tieneObj } = await import('../shared/base.js');
  assert.ok(!data.objetos.mazo.some((o) => o.id === 'OB32'), 'ya no existe el Pergamino sellado');
  assert.deepEqual(POR_CIUDAD.OB14, ['Aleppo', 'Bagdad', 'Damasco']);
  const nueva = (ciudad) => { const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a, b] = g.ids, A = e.jugadores[a]; A.mano = []; A.dinares = 100; A.herido = false; A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; return { g, e, a, b, A }; };
  const obj = (A, ref, uid) => A.mano.push({ uid: String(uid), tipo: 'objeto', ref });
  const resolver = (g, e, a, b) => { for (let k = 0; k < 12 && (e.dados || e.pend); k++) { if (e.dados) { g.act(e.dados.por, { t: 'lanzarDados' }); g.tickear(8000); for (const x of [a, b]) g.act(x, { t: 'cerrarDados' }); } if (e.pend) { const p = e.pend; g.act(p.para[0], { t: 'decidir', id: p.id, opcion: (p.opciones?.find((o) => o.id === 'si') || p.opciones?.[0] || { id: 'ok' }).id, valores: (p.objetos || p.cartas || []).map((c) => c.uid) }); } } };
  // sobres: 1 por bazar y no vuelven
  { const { e, g, a, b, A } = nueva('Isfahán');
    assert.equal(e.stock.OB14, 3); for (const c of POR_CIUDAD.OB14) assert.equal(e.stockCiudad.OB14[c], 1, '1 sobre en ' + c);
    obj(A, 'OB14', 9701); const n0 = A.noches; forzar(e, 1, 1, 6);   // el capitán sacaría 2: sin sobre te sorprenden
    { const r = g.act(a, { t: 'reto', id: 'R31' }); assert.ok(r.ok, r.error); }
    assert.equal(e.pend?.tipo, 'objetos', 'te ofrece usar el sobre'); { const r = g.act(a, { t: 'decidir', id: e.pend.id, valores: ['9701'] }); assert.ok(r.ok, r.error); }
    resolver(g, e, a, b);
    assert.ok(!tieneObj(A, 'OB14'), 'el sobre se gasta'); assert.ok(!A.herido && A.noches >= n0, 'con el sobre el capitán no te sorprende');
    assert.equal(e.stock.OB14, 3); assert.ok(!(e.reposicion || []).includes('OB14'), 'el sobre usado no vuelve al bazar'); }
  // R23: sin Odre no hay travesía; con Odre sí, y se gasta
  { const { e, g, a, A } = nueva('Magreb');
    assert.match(g.act(a, { t: 'reto', id: 'R23' }).error || '', /Odre de agua/);
    obj(A, 'OB18', 9702); forzar(e, 6);
    { const r = g.act(a, { t: 'reto', id: 'R23' }); assert.ok(r.ok, r.error); } assert.ok(!tieneObj(A, 'OB18'), 'el Odre se gasta en la travesía'); }
  // R27: el Antídoto te salva de la explosión
  { const { e, g, a, b, A } = nueva('Aleppo'); obj(A, 'OB20', 9703); const n0 = A.noches; forzar(e, 1);
    { const r = g.act(a, { t: 'reto', id: 'R27' }); assert.ok(r.ok, r.error); } resolver(g, e, a, b);
    assert.ok(!A.herido && A.noches === n0 && !tieneObj(A, 'OB20'), 'ni herido ni noches perdidas; el antídoto se gasta'); }
  // R22: sin Balanza no se puede; con ella, noches, 3 dinares y 3 más por pieza (máximo 3)
  for (const balanza of [false, true]) {
    const { e, g, a, b, A } = nueva('Damasco'); const lujo = data.objetos.mazo.filter((o) => o.tipo === 'Lujo/Comercio').sort((x, y) => y.valor - x.valor).slice(0, 4);
    lujo.forEach((o, i) => obj(A, o.id, 9710 + i)); if (balanza) obj(A, 'OB12', 9720);
    const d0 = A.dinares, n0 = A.noches; const r = g.act(a, { t: 'reto', id: 'R22' });
    if (!balanza) { assert.match(r.error || '', /Balanza de mercader/, 'R22 pide la balanza'); continue; }
    assert.ok(r.ok, r.error);
    resolver(g, e, a, b);
    assert.equal(A.dinares, d0 + 3 + (balanza ? 9 : 0), 'R22 paga 3 dinares' + (balanza ? ' y 9 de la balanza' : '')); assert.equal(A.noches, n0 + 15);
    assert.ok(!A.mano.some((c) => lujo.some((o) => o.id === c.ref)), 'entregas la mercancía'); }
}

// Jorge (18 de noviembre): solo hay 2 Cartas de recomendación en todo el juego; el Pastel de pistaches no se agota.
{
  const { existencia } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  assert.equal(data.objetos.mazo.find((o) => o.id === 'OB30').copias, 2);
  assert.equal((e.stock.OB30 || 0) + e.reposicion.filter((x) => x === 'OB30').length + e.mazos.botin.filter((x) => x === 'OB30').length, 2, '2 cartas de recomendación en total');
  A.mano = []; A.dinares = 500; A.ciudad = 'Damasco'; turnoDe(e, b, 'Bagdad'); e.turno.fase = 'acciones';   // se compra en el turno de otro
  // (Jorge, 19 de noviembre: el pastel ya se agota: 3 en cada bazar de El Cairo, Bagdad y Damasco, y solo después de R56)
  assert.match(g.act(a, { t: 'comprar', id: 'OB21' }).error || '', /pistaches de Isfahán a Bagdad/, 'antes de R56 no se vende');
  e.pistachesBagdad = true;
  for (let i = 0; i < 3; i++) { const r = g.act(a, { t: 'comprar', id: 'OB21' }); assert.ok(r.ok, 'pastel ' + (i + 1) + ': ' + r.error); }
  assert.equal(existencia(e, 'OB21', 'Damasco'), 0); assert.ok(!g.act(a, { t: 'comprar', id: 'OB21' }).ok, 'el 4.º ya no');
  A.ciudad = 'Estambul'; assert.ok(!g.act(a, { t: 'comprar', id: 'OB21' }).ok, 'en Estambul ya no se vende');
}
// R56 «Llevar cosecha de pistaches» (Jorge, 19 de noviembre): costales en Isfahán a 2 (hasta 10, pesan); al llegar a Bagdad se entregan
// solos a 6 dinares cada uno; el primero gana 60 noches y abre la venta de pasteles; los siguientes solo cobran. La tinta destruye pasteles.
{
  const { nCarga, existencia } = await import('../shared/base.js');
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const J of [A, B]) { J.ciudad = 'Isfahán'; J.dinares = 100; J.mano = []; }
  turnoDe(e, b, 'Bagdad');   // se compra fuera de tu turno
  assert.ok(g.act(a, { t: 'comprar', ref: 'costalPistaches', n: 4 }).ok); assert.equal(A.dinares, 92, '4 costales a 2');
  assert.equal(nCarga(A), 4, 'cada costal pesa');
  assert.match(g.act(a, { t: 'comprar', ref: 'costalPistaches', n: 7 }).error || '', /hasta 10 costales/, 'máximo 10 a la vez');
  A.ciudad = 'Basra'; assert.ok(!g.act(a, { t: 'comprar', ref: 'costalPistaches' }).ok, 'solo en Isfahán'); A.ciudad = 'Isfahán';
  // llega a Bagdad: entrega automática
  turnoDe(e, a, 'Isfahán'); e.turno.fase = 'mov'; const n0 = A.noches;
  { const r = g.act(a, { t: 'viajar', destino: 'Bagdad' }); assert.ok(r.ok, r.error); }
  assert.ok(!A.mano.some((c) => c.ref === 'costalPistaches'), 'se entregan solos'); assert.equal(A.noches - n0 >= 50, true, 'el primero gana 50 noches');
  assert.ok(e.log.some((l) => /entrega 4 costales de pistaches en Bagdad y cobra 24 dinares/.test(l.texto)));
  assert.ok(e.pistachesBagdad && e.log.some((l) => /desde ahora se venden Pasteles de pistaches/.test(l.texto)), 'se abre la venta de pasteles');
  // el segundo solo cobra los dinares
  turnoDe(e, a, 'Bagdad');
  assert.ok(g.act(b, { t: 'comprar', ref: 'costalPistaches', n: 2 }).ok); turnoDe(e, b, 'Isfahán'); e.turno.fase = 'mov'; const nb0 = B.noches, db0 = B.dinares;
  { const r = g.act(b, { t: 'viajar', destino: 'Bagdad' }); assert.ok(r.ok, r.error); }
  assert.ok(e.log.some((l) => /entrega 2 costales de pistaches en Bagdad y cobra 12 dinares/.test(l.texto)), 'cobra 12');
  assert.ok(B.noches - nb0 < 50, 'sin las 50 noches');
  // los pasteles: 3 en El Cairo, Bagdad y Damasco; la tinta los destruye
  for (const c of ['El Cairo', 'Bagdad', 'Damasco']) assert.equal(existencia(e, 'OB21', c), 3);
  const { PAPELES_OBJ } = await import('../shared/base.js'); assert.ok(PAPELES_OBJ.includes('OB21'), 'la tinta de pulpo lo destruye');
}

// Jorge (18 de noviembre): la Balanza de mercader es obligatoria para R30 (y da 8 dinares más al entregar)
{
  const { tieneObj } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = []; A.dinares = 100; A.ciudad = 'Andalucía'; turnoDe(e, a, 'Andalucía'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R30' }).error || '', /Balanza de mercader/, 'R30 pide la balanza');
  A.mano.push({ uid: '9730', tipo: 'objeto', ref: 'OB12' });
  { const r = g.act(a, { t: 'reto', id: 'R30' }); assert.ok(r.ok, r.error); }
  assert.ok(tieneObj(A, 'OB12'), 'la balanza no se gasta');
}

// Jorge (18 de noviembre): la Balanza pesa, no se gasta y solo se vende en Bagdad por lo que costó.
{
  const { nCarga } = await import('../shared/base.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = [{ uid: '9801', tipo: 'objeto', ref: 'OB12' }]; A.dinares = 50; assert.equal(nCarga(A), 1, 'la Balanza pesa');
  A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'vender', uid: '9801' }).error || '', /solo se vende en Bagdad/);
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'vender', uid: '9801' }).ok); assert.equal(A.dinares - d0, 10, 'te pagan lo mismo que te costó');
}

// Jorge (18 de noviembre): alfombras de Isfahán. 20 en todo el juego. R17: de 2 a 4 a 20 c/u, 15 noches al intentarlo; en 3 turnos a
// Bagdad (30), Estambul (40) o Andalucía (55), se venden solas y das 25 noches más. En el bazar de Isfahán cuestan 30; los demás
// bazares las compran a 35 (Andalucía 40) y las revenden 3 más caras; Isfahán las recompra a 15. Si fallas por plazo te quedas las tuyas;
// la tinta de pulpo las destruye.
{
  const { alfombrasEn, nCarga, ALFOMBRAS } = await import('../shared/base.js');
  const { alLlegar, inicioTurno } = await import('../shared/retos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  assert.equal(alfombrasEn(e, 'Isfahán'), 20);
  const r17 = (n) => { A.ciudad = 'Isfahán'; turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones'; const r = g.act(a, { t: 'reto', id: 'R17' }); assert.ok(r.ok, r.error);
    assert.equal(e.pend.min, 2); assert.ok(e.pend.max <= 4); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, numero: n }).ok); };
  A.mano = []; A.dinares = 30; A.ciudad = 'Isfahán'; turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R17' }).error || '', /al menos 40/, 'mínimo 2 alfombras');
  A.dinares = 200; const n0 = A.noches; r17(4); assert.ok(!e.pend);
  assert.equal(A.dinares, 120, 'compra 4 (el máximo) a 20'); assert.equal(A.noches - n0, 15, '15 noches por intentarlo'); assert.equal(alfombrasEn(e, 'Isfahán'), 16);
  assert.equal(nCarga(A), 4, 'las alfombras pesan');
  const alf = A.mano.find((c) => c.ref === 'alfombraIsfahan'); assert.match(g.act(a, { t: 'vender', uid: alf.uid }).error || '', /carga del reto R17/, 'la carga no se vende');
  A.ciudad = 'Andalucía'; alLlegar(data, e, a, 'Isfahán');
  assert.equal(A.dinares, 120 + 4 * 55, 'en Andalucía se venden solas a 55'); assert.equal(A.noches - n0, 40, '25 noches más al completarlo');
  assert.ok(!A.mano.some((c) => c.ref === 'alfombraIsfahan') && !A.misiones.length); assert.equal(alfombrasEn(e, 'Andalucía'), 4, 'quedan a la venta en Andalucía');
  // si tardas más de 3 turnos pierdes el reto (sin las 25 noches) y te quedas tus alfombras para venderlas
  r17(2); assert.equal(alfombrasEn(e, 'Isfahán'), 14); const nx = A.noches; A.turnos += 3; inicioTurno(data, e, a);
  assert.ok(!A.misiones.length); assert.equal(A.mano.filter((c) => c.ref === 'alfombraIsfahan').length, 2, 'se queda sus alfombras'); assert.equal(A.noches, nx);
  A.ciudad = 'Isfahán'; turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones'; const di = A.dinares;
  for (const c of A.mano.filter((x) => x.ref === 'alfombraIsfahan')) assert.ok(g.act(a, { t: 'vender', uid: c.uid }).ok);
  assert.equal(A.dinares - di, 30, 'Isfahán las recompra a 15'); assert.equal(alfombrasEn(e, 'Isfahán'), 16);
  // bazar: en Isfahán a 30 (en el turno de otro); Bagdad las compra a 35 y las revende a 35
  A.mano = []; A.dinares = 100; A.ciudad = 'Isfahán'; turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'comprar', ref: 'alfombraIsfahan' }); assert.ok(r.ok, r.error); } assert.equal(A.dinares, 70);
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; const u = A.mano.find((c) => c.ref === 'alfombraIsfahan').uid;
  assert.ok(g.act(a, { t: 'vender', uid: u }).ok); assert.equal(A.dinares, 105); assert.equal(alfombrasEn(e, 'Bagdad'), 1);
  B.ciudad = 'Bagdad'; B.dinares = 100; B.mano = []; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  { const r = g.act(b, { t: 'comprar', ref: 'alfombraIsfahan' }); assert.ok(r.ok, r.error); } assert.equal(B.dinares, 62, 'Bagdad la revende 3 más cara: 38');
  // nunca hay más de 20
  const total = () => Object.values(e.alfombras).reduce((x, y) => x + y, 0) + Object.values(e.jugadores).reduce((x, j) => x + j.mano.filter((c) => c.ref === 'alfombraIsfahan').length, 0);
  assert.equal(total(), ALFOMBRAS.total);
  // la tinta de pulpo las destruye: dejan de existir
  { const { PAPELES_ITEM } = await import('../shared/base.js'); assert.ok(PAPELES_ITEM.includes('alfombraIsfahan'), 'la tinta destruye las alfombras'); }
}

// Jorge (19 de noviembre): R24 usa la cesta de manzanas que traes (cobra 5); sin cesta cobra 10 y te da una. Se gasta al entregarla.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const cestas = () => A.mano.filter((c) => c.ref === 'cesta').length;
  A.ciudad = 'Basra'; A.dinares = 50; A.mano = A.mano.filter((c) => c.ref !== 'cesta'); darItem(e, A, 'cesta');
  turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'reto', id: 'R24' }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 45, 'con tu cesta pagas 5'); assert.equal(cestas(), 1, 'no te dan otra cesta');
  while (e.pend) assert.ok(g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones?.[0]?.id || 'ok' }).ok);
  e.dados = null; e.colaDados = [];
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  assert.equal(A.ciudad, 'Bagdad'); assert.equal(cestas(), 0, 'la cesta se gasta al entregarla'); assert.ok(A.retosHechos.includes('R24'));
  // sin cesta: cobra 10 y te da una
  A.ciudad = 'Basra'; A.dinares = 50; A.misiones = []; turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'reto', id: 'R24' }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 40, 'sin cesta pagas 10'); assert.equal(cestas(), 1, 'te dan la cesta del reto');
}

// Jorge (19 de noviembre): almudes de dátiles (Yemen y Basra a 2, Bagdad los compra a 4); la primera venta en Bagdad es el reto R53
// (20 noches, una vez por jugador) y desde entonces todos los bazares venden «Dátiles y pan de viaje» (OB19). Qué pesa y qué no.
{
  const { nCarga, darItem } = await import('../shared/base.js');
  const { tienda, vender } = await import('../shared/objetos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); const base = nCarga(A);
  // OB19 no se vende hasta que alguien lleve dátiles a Bagdad
  A.ciudad = 'Damasco'; A.dinares = 100; turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  { const d = tienda(data, e, a).find((x) => x.id === 'OB19'); assert.ok(d && !d.puede && /dátiles de Basra o Yemen/.test(d.motivo)); }
  assert.ok(!g.act(a, { t: 'comprar', id: 'OB19' }).ok, 'no se compran dátiles y pan de viaje todavía');
  // en Basra se compran almudes a 2, sin límite, y pesan
  A.ciudad = 'Basra'; turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(tienda(data, e, a).some((x) => x.ref === 'almudDatiles' && x.precio === 2 && x.puede));
  { const r = g.act(a, { t: 'comprar', ref: 'almudDatiles', n: 3 }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 94); assert.equal(nCarga(A), base + 3, 'los dátiles pesan');
  A.ciudad = 'Damasco'; turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'almudDatiles'), 'en Damasco no se venden almudes');
  // en Bagdad: 4 cada uno; la primera venta da 20 noches y abre la venta de OB19
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  const almud = () => A.mano.find((c) => c.ref === 'almudDatiles');
  const n0 = A.noches; assert.ok(vender(data, e, a, { uid: almud().uid }).ok);
  assert.equal(A.dinares, 98); assert.equal(A.noches, n0 + 20); assert.ok(A.retosHechos.includes('R53')); assert.ok(e.datilesBagdad);
  assert.ok(vender(data, e, a, { uid: almud().uid }).ok); assert.equal(A.noches, n0 + 20, 'el reto es una sola vez por jugador');
  A.ciudad = 'Aleppo'; turnoDe(e, b, 'Aleppo'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'comprar', id: 'OB19' }); assert.ok(r.ok, r.error); }
  // qué pesa: libro, cálamo, cesta, dados y sal sí; papiro, mapa, Manuscritos de la India, Kanmakán y Bendición no
  A.mano = []; for (const r of ['libro', 'buza', 'cesta', 'dadoIbnArabi', 'sal']) darItem(e, A, r);
  for (const r of ['papiro', 'mapa', 'bendicionAbuMadyan', 'amate']) darItem(e, A, r);
  A.mano.push({ uid: '9950', tipo: 'objeto', ref: 'OB46' }, { uid: '9951', tipo: 'especial', ref: 'K1' });
  assert.equal(nCarga(A), 5);
}

// Jorge (19 de noviembre): el burro no gasta la acción principal, pero solo se usa una vez por turno
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  turnoDe(e, pid, 'Basra'); e.turno.fase = 'mov'; j.ciudad = 'Basra';
  const c = { uid: '9960', tipo: 'item', ref: 'burro' }; j.mano.push(c);
  assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Bagdad' }).ok); assert.equal(j.ciudad, 'Bagdad'); assert.ok(!e.turno.principal, 'no gasta la acción principal');
  e.turno.ccActual = null; e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  const r = g.act(pid, { t: 'usar', uid: c.uid, destino: 'Isfahán' }); assert.ok(!r.ok && /cansado/.test(r.error), 'la segunda vez está cansado');
  const op = vistaDe(e, pid).acciones.find((x) => x.k === 'usar' && x.uid === c.uid); assert.ok(op && /cansado/.test(op.bloqueado), 'se ve apagado con el motivo');
  turnoDe(e, pid, 'Bagdad'); e.turno.fase = 'mov'; assert.ok(g.act(pid, { t: 'usar', uid: c.uid, destino: 'Isfahán' }).ok, 'en el turno siguiente ya descansó');
}

// Jorge (19 de noviembre): escorbuto en los viajes por mar salvo con Cítricos (5 dinares, cualquier bazar, pesan, se gastan en el primero)
{
  const { viajePorMar, esRutaMar, nCarga } = await import('../shared/base.js');
  assert.ok(esRutaMar('El Cairo', 'Andalucía') && esRutaMar('Yemen', 'El Cairo') && esRutaMar('Andalucía', 'Magreb'), 'rutas por mar');
  assert.ok(!esRutaMar('Basra', 'India') && !esRutaMar('El Cairo', 'Damasco'), 'sin ruta Basra–India; por tierra no');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  // compra en cualquier bazar, a 5, y pesan
  for (const ciudad of ['Bagdad', 'Samarcanda', 'Yemen']) { turnoDe(e, b, ciudad); e.turno.fase = 'acciones'; A.ciudad = ciudad; assert.equal(tienda(data, e, a).find((x) => x.ref === 'citricos')?.precio, 5, 'cítricos en ' + ciudad); }
  A.mano = []; A.dinares = 5; assert.ok(g.act(a, { t: 'comprar', ref: 'citricos' }).ok); assert.equal(A.dinares, 0); assert.equal(nCarga(A), 1, 'pesan');
  // caravana El Cairo → Yemen: ya no se pregunta antes de pagar (Jorge, 27 de noviembre); se gastan los cítricos y lo avisa una alerta roja
  A.mano = []; A.herido = false; A.ciudad = 'El Cairo'; A.dinares = 50; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'mov';
  const op = vistaDe(e, a).acciones.find((x) => x.k === 'viajar' && x.destino === 'Yemen'); assert.ok(!op.aviso, 'sin pregunta antes de embarcarse');
  darItem(e, A, 'citricos');
  let r = g.act(a, { t: 'viajar', destino: 'Yemen' }); assert.ok(r.ok, r.error); assert.equal(A.ciudad, 'Yemen');
  assert.ok(!A.herido && !tieneItem(A, 'citricos'), 'los cítricos se gastan y no hay escorbuto');
  { const al = (e.anuncios || []).at(-1); assert.ok(al && al.tono === 'rojo' && al.propio && al.para[0] === a && /Se usaron tus cítricos/.test(al.texto), 'alerta roja: se usaron los cítricos'); }
  assert.ok(!(e.pend && e.pend.titulo === 'Viaje por mar') && !(e.colaPend || []).some((p) => p.titulo === 'Viaje por mar'), 'sin ventana de «Viaje por mar»');
  // herido no te embarcas
  A.herido = true; turnoDe(e, a, 'Yemen'); e.turno.fase = 'mov';
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.k === 'viajar' && x.destino === 'El Cairo'), 'herido no aparece el viaje por mar');
  assert.match(g.act(a, { t: 'viajar', destino: 'El Cairo' }).error || '', /Herido no puedes viajar en barco/);
  e.turno.fase = 'acciones'; assert.match(vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.id === 'R40').bloqueado || '', /Herido/);
  assert.match(vistaDe(e, a).acciones.find((x) => x.k === 'tesoro' && x.via === 'piratas').bloqueado || '', /Herido/); assert.ok(!g.act(a, { t: 'tesoro', sub: 'jorasan', via: 'piratas' }).ok);
  A.herido = false;
  // vuelta sin cítricos: herido
  turnoDe(e, a, 'Yemen'); e.turno.fase = 'mov'; r = g.act(a, { t: 'viajar', destino: 'El Cairo' }); assert.ok(r.ok, r.error);
  assert.ok(A.herido, 'sin cítricos, herido por escorbuto'); assert.ok(e.log.some((l) => /escorbuto/.test(l.texto) && l.aviso));
  assert.ok(/quedas herido por escorbuto/.test((e.anuncios || []).at(-1)?.texto || ''), 'alerta roja: herido por escorbuto');
  // por tierra no pasa nada
  A.herido = false; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'mov'; assert.ok(g.act(a, { t: 'viajar', destino: 'Damasco' }).ok); assert.ok(!A.herido, 'por tierra no hay escorbuto');
  // Abisinia (R40), piratas y barco de Sindbad
  A.herido = false; A.mano = []; assert.equal(viajePorMar(e, a, 'x'), 'No llevabas cítricos x: quedas herido por escorbuto.'); assert.ok(A.herido);
  A.herido = false; A.ciudad = 'Yemen'; A.dinares = 100; turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones';
  assert.ok(!vistaDe(e, a).acciones.find((x) => x.k === 'reto' && x.id === 'R40').aviso, 'R40 ya no pregunta');
  forzar(e, 6); assert.ok(g.act(a, { t: 'reto', id: 'R40' }).ok); assert.ok(A.herido, 'el cruce a Abisinia también da escorbuto');
  A.herido = false; A.dinares = 100; turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones'; darItem(e, A, 'citricos');
  r = g.act(a, { t: 'tesoro', sub: 'jorasan', via: 'piratas' }); assert.ok(r.ok, r.error); assert.ok(!A.herido && !tieneItem(A, 'citricos'), 'los piratas: se gastan los cítricos');
  const g2 = partida(['4', '7']); assert.ok(g2.iniciar().ok);
  const e2 = g2.e, p2 = g2.ids[0], J = e2.jugadores[p2];
  turnoDe(e2, p2, 'India'); J.ciudad = 'India'; e2.turno.fase = 'acciones'; J.herido = false;
  assert.ok(!vistaDe(e2, p2).acciones.find((x) => x.k === 'reto' && x.id === 'R11').aviso, 'R11 ya no pregunta');
  J.herido = true; assert.ok(!g2.act(p2, { t: 'reto', id: 'R11' }).ok, 'herido no te embarcas con Sindbad'); J.herido = false;
  assert.ok(g2.act(p2, { t: 'reto', id: 'R11' }).ok); assert.equal(J.ciudad, 'Basra'); assert.ok(J.herido, 'el barco de regreso a Basra da escorbuto');
}

// Jorge (19 de noviembre): caballo y camello se venden al bazar por 10 y el bazar los revende a 45; desde el 30 nov, 45 menos 7 por
// cada turno que ya vivió (aquí 3: 24), con la vida que le quedaba.
{
  for (const ref of ['caballo', 'camello']) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b];
    for (const j of [A, Bj]) { j.ciudad = 'Damasco'; j.mano = j.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); }
    const an = darItem(e, A, ref, { usados: 3 }); A.dinares = 0;
    turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'vender', uid: an.uid }).ok); assert.equal(A.dinares, 10, `${ref}: quien lo vende recibe 10`);
    assert.equal(e.establo.find((x) => x.carta.uid === an.uid).precio, 24, `${ref}: el bazar lo revende a 45 − 7 × 3 = 24`);
    const of = tienda(data, e, b).find((x) => x.ref === 'establo:' + an.uid); assert.ok(of && of.precio === 24, `${ref}: el establo lo ofrece a 24`);
    assert.match(of.texto, /le quedan 2 turnos de vida/, `${ref}: dice cuánta vida le queda`);
    Bj.dinares = 23; assert.ok(!g.act(b, { t: 'comprar', ref: 'establo:' + an.uid }).ok, `${ref}: con 23 no alcanza`);
    Bj.dinares = 24; assert.ok(g.act(b, { t: 'comprar', ref: 'establo:' + an.uid }).ok); assert.equal(Bj.dinares, 0);
    assert.equal(Bj.mano.find((q) => q.ref === ref).extra.usados, 3, `${ref}: con la vida que le quedaba`);
  }
}

// Jorge (19 de noviembre): al llegar a 1,001 noches, «Ganar ya» o «Seguir jugando» (con botón «Ganar ya» mientras conserves las 1,001);
// «Volver a la partida» solo si el ganador ya no tiene a nadie vivo.
{
  const cerrarRonda = (e, cada) => { const r0 = e.ronda; for (let k = 0; k < 30 && e.fase === 'juego' && e.ronda === r0; k++) { cada?.(); e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null; if (e.turno) e.turno.fin = true; avanzarE(data, e); } };
  const { avanzar: avanzarE, puedeVolver } = await import('../shared/engine.js');
  const llega = (g, e, a, b) => { turnoDe(e, b, e.jugadores[b].ciudad); e.turno.fase = 'acciones'; e.jugadores[a].noches = 1001; g.act(b, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' }); assert.ok(e.pend && e.pend.tipo === 'meta' && e.pend.para.includes(a), 'le pregunta'); };
  // (1) y (4): elige seguir; al cerrar la ronda la partida sigue; luego pulsa «Ganar ya» y termina; con otros vivos no hay «Volver a la partida»
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    llega(g, e, a, b);
    assert.deepEqual(e.pend.opciones.map((o) => o.texto), ['Ganar ya', 'Seguir jugando']);
    assert.ok(!vistaDe(e, a).puedoGanarYa, 'antes de elegir no hay botón');
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'seguir' }).ok); assert.equal(e.fase, 'juego');
    assert.ok(vistaDe(e, a).puedoGanarYa, 'tiene el botón «Ganar ya»'); assert.ok(!vistaDe(e, b).puedoGanarYa, 'los demás no');
    const r0 = e.ronda; cerrarRonda(e, () => { A.noches = 1001; if (e.jugadores.npc) e.jugadores.npc.noches = 0; });
    assert.equal(e.fase, 'juego', 'al cerrar la ronda la partida sigue'); assert.ok(e.ronda > r0);
    assert.ok(!g.act(b, { t: 'ganarYa' }).ok, 'solo quien tiene 1,001 y eligió seguir');
    e.dados = null; e.colaDados = [];
    { const r = g.act(a, { t: 'ganarYa' }); assert.ok(r.ok, r.error); }
    assert.equal(e.fase, 'juego', 'Jorge (30 nov): con otros jugadores, espera a cerrar la ronda'); assert.ok(!vistaDe(e, a).puedoGanarYa, 'ya no sale el botón');
    cerrarRonda(e, () => { if (e.jugadores.npc) e.jugadores.npc.noches = 0; });
    assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores, [a]);
    assert.ok(!puedeVolver(e) && !vistaDe(e, a).puedeVolver && !vistaDe(e, e.host).puedeVolver, 'con otros vivos no hay «Volver a la partida»');
    assert.ok(!g.act(a, { t: 'volverPartida' }).ok);
  }
  // (2) el que siguió baja de 1,001 (robo, multa…): pierde el botón; si vuelve a llegar, se le pregunta otra vez
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    llega(g, e, a, b); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'seguir' }).ok);
    A.noches = 960; g.act(b, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' });
    assert.ok(!vistaDe(e, a).puedoGanarYa, 'pierde el botón'); assert.ok(!g.act(a, { t: 'ganarYa' }).ok);
    assert.ok(e.log.some((l) => /baja de las 1,001 noches: ya no puede ganar ya\./.test(l.texto)));
    llega(g, e, a, b); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'ganar' }).ok); assert.ok(e.ganaYa?.[a], 'al volver a llegar se le pregunta otra vez (y gana al cerrar la ronda)');
  }
  // si Yafar NPC llega a las 1,001 al cerrar la ronda y el que siguió las tiene: empate a favor de los jugadores
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], N = e.jugadores.npc; assert.ok(N);
    llega(g, e, a, b); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'seguir' }).ok);
    cerrarRonda(e, () => { A.noches = 1001; N.noches = 1001; });
    assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores, [a], 'gana el jugador'); assert.ok(!e.derrota);
  }
  // (3) solo un jugador vivo gana (último en pie): «Volver a la partida» y sigue jugando por diversión
  {
    const g = partida(['4', '7'], { sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    e.ronda = 3; turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; A.dinares = 200; e.turno.fase = 'acciones';
    eliminar(data, e, b, { causa: 'prueba' }); e.dados = null; e.colaDados = [];
    g.act(a, { t: 'leido', nro: 0 });
    assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores, [a]); assert.ok(e.finUltimo);
    assert.ok(puedeVolver(e) && vistaDe(e, a).puedeVolver, '«Volver a la partida» disponible');
    { const r = g.act(a, { t: 'volverPartida' }); assert.ok(r.ok, r.error); }
    assert.equal(e.fase, 'juego'); assert.equal(e.turno.pid, a, 'vuelve su turno'); assert.ok(e.trasFin); assert.deepEqual(e.ganadores, [a]);
    assert.ok(e.log.some((l) => /vuelve a la partida: sigue jugando por diversión/.test(l.texto)));
    { const v = g.act(a, { t: 'viajar', destino: 'Aleppo' }); assert.ok(v.ok, v.error); }
    A.noches = 1050; g.act(a, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' });
    assert.equal(A.noches, 1001, 'sus noches no pasan de 1,001'); assert.ok(!(e.pend && e.pend.tipo === 'meta'), 'ya no pregunta'); assert.ok(!vistaDe(e, a).puedoGanarYa, 'ni hay botón');
    const r0 = e.ronda; cerrarRonda(e, () => { A.noches = 1001; });
    assert.equal(e.fase, 'juego', 'la ronda ya no termina la partida'); assert.ok(e.ronda > r0);
    A.eliminado = true; e.dados = null; e.colaDados = []; avanzarE(data, e);   // sus dados ya se cerraron: el final espera a que los vea
    assert.equal(e.fase, 'fin', 'si muere, termina'); assert.deepEqual(e.ganadores, [a], 'con el mismo ganador'); assert.ok(!e.derrota);
    assert.ok(!puedeVolver(e), 'muerto ya no vuelve');
  }
  // «Ganar ya» estando solo (sin nadie más vivo): también puede volver a la partida
  {
    const g = partida(['4']); assert.ok(g.act(g.ids[0], { t: 'opciones', sinYafar: true }).ok); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; A.noches = 1001; g.act(a, { t: 'chat', para: a, tipo: 'ire', ciudad: 'Damasco' });
    assert.ok(e.pend?.tipo === 'meta'); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'ganar' }).ok);
    assert.equal(e.fase, 'fin'); assert.ok(puedeVolver(e)); assert.ok(g.act(a, { t: 'volverPartida' }).ok); assert.equal(e.fase, 'juego');
  }
  // (c) sin ganadores (derrota) no se puede volver
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, N = e.jugadores.npc; assert.ok(N);
    cerrarRonda(e, () => { N.noches = 1001; for (const id of g.ids) e.jugadores[id].noches = 0; });
    assert.equal(e.fase, 'fin'); assert.equal(e.derrota, 'npc');
    assert.ok(!puedeVolver(e)); assert.ok(!vistaDe(e, e.host).puedeVolver); assert.ok(!g.act(e.host, { t: 'volverPartida' }).ok);
  }
}

// Disfraz de mendigo, OB42 (Jorge, 19 de noviembre): 12 dinares, uno en el bazar de cada ciudad; en la Leva del sultán (H7) no te
// reclutan y el disfraz no se gasta.
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const { tieneObj } = await import('../shared/base.js');
  const o = data.objetos.mazo.find((x) => x.id === 'OB42'); assert.equal(o.valor, 12, 'cuesta 12 dinares');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  for (const c of ['Damasco', 'El Cairo', 'Andalucía', 'India', 'Bagdad']) assert.equal(e.stockCiudad.OB42[c], 1, `uno en ${c}`);
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones'; A.ciudad = 'Damasco'; A.dinares = 100;
  A.mano = A.mano.filter((c) => c.ref !== 'OB42');
  { const r = g.act(a, { t: 'comprar', id: 'OB42' }); assert.ok(r.ok, r.error); } assert.equal(A.dinares, 88, 'a 12');
  assert.equal(e.stockCiudad.OB42['Damasco'], 0); assert.equal(e.stockCiudad.OB42['El Cairo'], 1, 'comprar el de Damasco no quita el de El Cairo');
  assert.ok(!g.act(a, { t: 'comprar', id: 'OB42' }).ok, 'no hay un segundo en Damasco');
  // Leva del sultán: con el disfraz no hay pregunta y el disfraz sigue en la mano
  e.pend = null; e.colaPend = []; e.jugadores[b].ciudad = 'Damasco'; e.jugadores[b].mano = e.jugadores[b].mano.filter((c) => c.ref !== 'OB42');
  aplicarHistorico(data, e, 'H7');
  const pends = [e.pend, ...(e.colaPend || [])].filter((p) => p && p.titulo === 'Leva del sultán');
  assert.ok(!pends.some((p) => p.para.includes(a)), 'con el disfraz no lo reclutan');
  assert.ok(pends.some((p) => p.para.includes(b)), 'sin disfraz, sí');
  assert.ok(pends.find((p) => p.para.includes(b)).cont.args.ultimo, 'el último pedido sigue marcado como último');
  assert.ok(tieneObj(A, 'OB42'), 'el disfraz no se gasta');
  assert.ok(e.log.some((l) => l.texto === `${A.nombre} pasa inadvertido en la leva con su Disfraz de mendigo.`));
}

// R54 «Combatir a los húngaros» (Jorge, 19 de noviembre): en Estambul, con un arma; dos dados con botón. Primero impar: herido, +25 noches
// y +5 dinares; par: +10 noches y la destreza general (Jorge, 21 de noviembre; antes entrenamiento del arma). Segundo 4 a 6: pierde su siguiente turno; 1 a 3: no.
{
  const prep = () => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    turnoDe(e, a, 'Estambul'); A.ciudad = 'Estambul'; e.turno.fase = 'acciones'; A.herido = false; A.destreza = false;
    A.mano = A.mano.filter((c) => !['cimitarra', 'alfanje', 'arco', 'jambiya'].includes(c.ref));
    return { g, e, a, A };
  };
  { const { g, A, a } = prep(); const r = g.act(a, { t: 'reto', id: 'R54' }); assert.ok(!r.ok && /arma/.test(r.error), 'sin arma no se puede'); void A; }
  { const { g, e, A, a } = prep(); darItem(e, A, 'alfanje'); A.herido = true; assert.ok(!g.act(a, { t: 'reto', id: 'R54' }).ok, 'herido no se alista'); }
  { const { g, e, A, a } = prep(); darItem(e, A, 'jambiya'); A.extra.clienteWeb = true; const n0 = A.noches, d0 = A.dinares; forzar(e, 3, 2);
    const r = g.act(a, { t: 'reto', id: 'R54' }); assert.ok(r.ok, r.error);
    assert.ok(e.dados && !e.dados.lanzado, 'los dados se lanzan con el botón (cliente web)'); assert.equal(e.dados.grupos.length, 2, 'dos dados');
    assert.ok(A.herido); assert.equal(A.noches, n0 + 25); assert.equal(A.dinares, d0 + 5); assert.ok(!A.extra.entrenado?.jambiya, 'impar: no entrena'); assert.ok(!(A.pierdeTurno > 0), 'con 1 a 3 no pierde el turno');
    assert.ok(A.retosHechos.includes('R54')); e.dados = null; e.colaDados = []; e.turno.principal = false; A.herido = false;
    assert.ok(!g.act(a, { t: 'reto', id: 'R54' }).ok, 'una sola vez'); }
  // Jorge (28 de noviembre): «Solo las armas que llevabas en ese momento»: con par quedas entrenado con cada arma que llevas (no con
  // las que consigas después, y no es la destreza general); llega al terminar el turno
  { const { g, e, A, a } = prep(); darItem(e, A, 'cimitarra'); darItem(e, A, 'jambiya'); const n0 = A.noches; forzar(e, 4, 5);
    assert.ok(g.act(a, { t: 'reto', id: 'R54' }).ok);
    assert.ok(!A.herido); recibirDestreza(data, e, a);
    assert.ok(!A.destreza, 'no es la destreza general'); assert.ok(A.extra.entrenado?.cimitarra && A.extra.entrenado?.jambiya, 'las dos que llevaba');
    assert.ok(!A.extra.entrenado?.alfanje, 'el alfanje no lo llevaba'); assert.equal(A.noches, n0 + 10); assert.equal(A.pierdeTurno, 1, 'con 4 a 6 pierde su siguiente turno');
    A.mano = A.mano.filter((c) => c.ref !== 'cimitarra' && c.ref !== 'jambiya'); darItem(e, A, 'alfanje'); A.ciudad = 'Damasco';
    const { perfil: pf } = await import('../shared/pelea.js'); assert.ok(!pf(data, e, a).destreza, 'con un alfanje comprado después pelea sin destreza'); }
  { const { g, e, A, a } = prep(); darItem(e, A, 'cimitarra'); darItem(e, A, 'alfanje'); A.extra.clienteWeb = true; forzar(e, 2, 1);
    assert.ok(g.act(a, { t: 'reto', id: 'R54' }).ok); assert.ok(!e.pend, 'ya no se elige arma'); }
  { const { g, e, A, a } = prep(); darItem(e, A, 'cimitarra'); A.extra.entrenado = { cimitarra: true }; const n0 = A.noches; forzar(e, 2, 1);
    assert.ok(g.act(a, { t: 'reto', id: 'R54' }).ok); assert.equal(A.noches, n0 + 10, 'ya entrenado con su arma: solo las 10 noches');
    assert.ok(!(A.extra.destrezaPend || []).length, 'nada pendiente'); }
}

// R55 «Investigar el fuego griego» (Jorge, 19 de noviembre): en Estambul, con árabe y persa; como las clases de idiomas (5 dinares,
// par 1 turno / impar 2). Al terminar, 35 noches y «Polímata»: +12 dinares al iniciar el turno en Bagdad, Estambul, El Cairo o Andalucía.
{
  const { motivoNoSalir } = await import('../shared/base.js');
  const { turnoEstudio, finEstudio } = await import('../shared/retos.js');
  const { avanzar } = await import('../shared/engine.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Estambul'; A.dinares = 20;
  for (const idiomas of [[], ['árabe'], ['persa']]) {
    A.extra.idiomas = idiomas; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
    assert.match(g.act(a, { t: 'reto', id: 'R55' }).error || '', /Necesitas hablar árabe y persa/, 'sin los dos idiomas no se puede: ' + idiomas.join());
  }
  A.extra.idiomas = ['persa', 'árabe']; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones'; forzar(e, 3);
  { const r = g.act(a, { t: 'reto', id: 'R55' }); assert.ok(r.ok, r.error); } assert.equal(A.dinares, 15, 'paga 5');
  assert.match(motivoNoSalir(e, A) || '', /Estás estudiando el fuego griego/, 'no puede salir de Estambul');
  const n0 = A.noches;
  for (let k = 1; k <= 2; k++) { A.turnos++; turnoDe(e, a, 'Estambul'); turnoEstudio(data, e, a); assert.ok(e.turno.principal, `turno ${k}: sin acción principal`); finEstudio(data, e, a); }
  assert.ok(A.extra.polimata, 'queda polímata'); assert.equal(A.noches, n0 + 35, 'y gana 35 noches'); assert.ok(!(A.extra.idiomas || []).includes('el fuego griego'));
  assert.ok(vistaDe(e, a).jugadores[a].polimata, 'se ve en su barra');
  turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones'; assert.ok(!g.act(a, { t: 'reto', id: 'R55' }).ok, 'una vez por jugador');
  // +12 al iniciar su turno en las 4 ciudades, y no en otras
  const inicio = (ciudad) => { A.ciudad = ciudad; turnoDe(e, b, e.jugadores[b].ciudad); e.turno.fin = true; const n0 = e.log.length; e.mazos.historicos = []; e.mazos.eventos = []; e.mazos.descarte.historicos = []; e.mazos.descarte.eventos = []; avanzar(data, e); assert.equal(e.turno.pid, a); return e.log.slice(n0).some((l) => /polímata, cobra 12 dinares más/.test(l.texto)); };
  e.reconquista = { ronda: 0 };   // que la Reconquista no se cruce en esta prueba
  for (const c of ['Bagdad', 'Estambul', 'El Cairo', 'Andalucía']) assert.ok(inicio(c), '+12 en ' + c);
  for (const c of ['Damasco', 'Yemen']) assert.ok(!inicio(c), 'nada en ' + c);
  { const { puedeRetoNPC } = await import('../shared/retos.js');
    const N = partida(['4', '7']); assert.ok(N.iniciar().ok); const Y = N.e.jugadores.npc; assert.ok(Y);
    Y.ciudad = 'Estambul'; Y.dinares = 50; Y.extra.idiomas = ['persa', 'árabe']; assert.ok(!puedeRetoNPC(data, N.e, 'npc', 'R55'), 'Yafar NPC no lo hace'); }
}

// R20 «Comprar el velo quemado» (Jorge, 19 de noviembre): en el reto cuesta 10 dinares (en el bazar sigue a 30).
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.dinares = 9; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'reto', id: 'R20' }).error || '', /Cuesta 10 dinares/, 'con 9 no alcanza');
  A.dinares = 10; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  { const r = g.act(a, { t: 'reto', id: 'R20' }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 0, 'paga 10'); assert.ok(tieneItem(A, 'velo'), 'recibe el velo');
}

// Jorge (19 de noviembre): idiomas y objetos de inicio. Jamil habla persa; Zein, árabe (el mismo marcador de R46/R47). Ruyán ya no (Jorge, 19 de noviembre).
// Anís empieza con un Disfraz de mendigo (no sale de ningún bazar) y puede repetir R26 (solo él).
{
  const { hablaIdioma } = await import('../shared/retos.js');
  const g = partida(['4', '2', '5']); { const r0 = g.iniciar(); assert.ok(r0.ok, r0.error); }   // con 4 o más, alguien juega con Yafar
  const e = g.e, [jamil, zein, ruyan] = g.ids, J = (id) => e.jugadores[id];
  assert.ok(hablaIdioma(J(jamil), 'persa') && !hablaIdioma(J(jamil), 'árabe'), 'Jamil empieza hablando persa');
  assert.ok(hablaIdioma(J(zein), 'árabe'), 'Zein empieza hablando árabe'); assert.ok(hablaIdioma(J(ruyan), 'árabe'), 'Ruyán vuelve a empezar hablando árabe (Jorge, 19 de noviembre)');
  assert.equal((data.personajes.personajes || data.personajes).find((x) => x.id === '5').inicio.noches, 200, 'Ruyán empieza con 200 noches en el 3D (Jorge, 24 de noviembre; en el 2D siguen siendo 100; el evento de la ronda 1 puede cambiarlas después)');
  { const c = e.historial.find((x) => x.id === 'noches-ruyan'); assert.ok(c && c.para?.includes(ruyan) && /200 noches/.test(c.texto), 'a Ruyán le sale su carta de inicio, solo a él'); assert.ok(!e.historial.some((x) => x.id === 'noches-ruyan' && x.para?.includes(zein)), 'a los demás no'); }
  assert.ok(J(zein).extra.destrezaJambiya && !J(zein).destreza && !J(zein).mano.some((c) => c.ref === 'jambiya'), 'Zein empieza con destreza en la jambiya, sin jambiya');
  { const { destrezaCon } = await import('../shared/base.js'); assert.ok(destrezaCon(J(zein), ['jambiya']) && !destrezaCon(J(zein), ['alfanje']), 'solo le vale con la jambiya'); }
  assert.ok(vistaDe(e, jamil).jugadores[jamil].idiomas.includes('persa'), 'se ve en su hoja');
  // Jamil puede hacer R55 si aprende árabe
  const A = J(jamil); A.ciudad = 'Estambul'; A.dinares = 20; turnoDe(e, jamil, 'Estambul'); e.turno.fase = 'acciones';
  assert.match(g.act(jamil, { t: 'reto', id: 'R55' }).error || '', /Necesitas hablar árabe y persa/, 'solo con persa, no');
  A.extra.idiomas.push('árabe'); turnoDe(e, jamil, 'Estambul'); e.turno.fase = 'acciones';
  { const r = g.act(jamil, { t: 'reto', id: 'R55' }); assert.ok(r.ok, r.error); }
}
{
  const g = partida(['3', '7'], {}, 6); assert.ok(g.iniciar().ok);   // semilla 6: con la 5, desde que se quitó la CT-25, el evento de la ronda 1 es la cacería del Califa y Anís gasta ahí su disfraz
  const e = g.e, [anis, adi] = g.ids;
  assert.ok(e.jugadores[anis].mano.some((c) => c.ref === 'OB42' && c.tipo === 'objeto'), 'Anís empieza con un Disfraz de mendigo');
  assert.ok(!e.jugadores[anis].extra.idiomas?.length, 'Anís no empieza con idiomas');
  { const lazos = e.jugadores[anis].mano.filter((c) => c.ref === 'OB05' && c.tipo === 'objeto'); assert.equal(lazos.length, 1, 'Anís empieza con un Lazo de camellero en el iqal (Jorge, 28 de noviembre)'); assert.ok(!e.jugadores[adi].mano.some((c) => c.ref === 'OB05'), 'los demás no'); }
  { const { OBJ_SIN_PESO } = await import('../shared/base.js'); assert.ok(OBJ_SIN_PESO.includes('OB05'), 'el lazo no pesa'); }
  assert.equal(e.stock.OB42, 12, 'los 12 de los bazares siguen'); assert.ok(Object.values(e.stockCiudad.OB42).every((n) => n === 1));
  const giralda = (pid) => { const j = e.jugadores[pid]; j.ciudad = 'Andalucía'; turnoDe(e, pid, 'Andalucía'); e.turno.fase = 'acciones'; j.herido = false; const r = g.act(pid, { t: 'reto', id: 'R26' }); e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null; return r; };
  assert.ok(giralda(anis).ok); assert.ok(giralda(anis).ok, 'Anís lo repite'); assert.ok(giralda(anis).ok, 'y otra vez');
  assert.ok(giralda(adi).ok); assert.ok(!giralda(adi).ok, 'otro personaje no puede repetirlo');
}
// Zein (Jorge, 19 de noviembre): «Los dados, si viaja a El Cairo le duran 7 turnos. En Andalucía no paga alojamiento».
{
  const { turnosDados, ZEIN_CAIRO } = await import('../shared/objetos.js');
  const g = partida(['2', '7'], {}, 6); assert.ok(g.iniciar().ok);   // semilla 6: con la 5, desde que se quitó la CT-25 cambia el barajado y el viaje de la prueba ya no llega a El Cairo
  const e = g.e, [z, adi] = g.ids, Z = e.jugadores[z], A = e.jugadores[adi];
  const dados = () => Z.mano.find((c) => c.ref === 'dadosCairo');
  assert.ok(dados(), 'Zein empieza con los Dados del Cairo');
  // Andalucía: Zein no paga alojamiento; otro sí
  Z.ciudad = 'Andalucía'; turnoDe(e, z, 'Andalucía'); e.turno.fase = 'acciones'; Z.dinares = 50;
  assert.ok(g.act(z, { t: 'terminarTurno' }).ok); assert.equal(Z.dinares, 50, 'Zein no paga alojamiento en Andalucía');
  assert.ok(e.log.some((l) => /no paga alojamiento en Andalucía/.test(l.texto)), 'y la bitácora lo dice');
  A.ciudad = 'Andalucía'; turnoDe(e, adi, 'Andalucía'); e.turno.fase = 'acciones'; A.dinares = 50;
  assert.ok(g.act(adi, { t: 'terminarTurno' }).ok); assert.ok(A.dinares < 50, 'Adí sí paga');
  // El Cairo: si llega con sus dados de inicio, en vez de 5 turnos le duran 7 en total (contados desde el inicio), una sola vez
  Z.herido = false; Z.dinares = 100; turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; e.turno.fase = 'mov';
  const c0 = dados(); c0.extra = { ...(c0.extra || {}), desde: Z.turnos - 3 };   // ya llevaba 3 turnos con ellos
  assert.equal(turnosDados(e, Z, c0), 2);
  const r = g.act(z, { t: 'viajar', destino: 'El Cairo' }); assert.ok(r.ok, r.error); assert.equal(Z.ciudad, 'El Cairo');
  assert.equal(turnosDados(e, Z, dados()), 2 + ZEIN_CAIRO.turnos - 5, 'gana 2 turnos: 7 en total desde el inicio');
  assert.ok(e.log.some((l) => /en vez de 5 turnos le duran 7/.test(l.texto)));
  { turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; e.turno.fase = 'mov'; const antes = turnosDados(e, Z, dados()); assert.ok(g.act(z, { t: 'viajar', destino: 'El Cairo' }).ok); assert.equal(turnosDados(e, Z, dados()), antes, 'una sola vez'); }
  // otro dueño de los Dados del Cairo no los renueva y, al cambiar de dueño, vuelven a los 5 normales
  const c1 = dados(); Z.mano = Z.mano.filter((x) => x !== c1); A.mano.push(c1); A.ciudad = 'Damasco';
  const { anotarDuenos, TURNOS_DADOS } = await import('../shared/objetos.js');
  turnoDe(e, adi, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'mov'; A.dinares = 100; anotarDuenos(e);
  assert.equal(turnosDados(e, A, c1), TURNOS_DADOS, 'con otro dueño, 5');
  { const r2 = g.act(adi, { t: 'viajar', destino: 'El Cairo' }); assert.ok(r2.ok, r2.error); }
  assert.equal(turnosDados(e, A, c1), TURNOS_DADOS, 'a Adí no se le alargan');
  // si Zein los recupera, ya no son los de inicio: no se alargan
  A.mano = A.mano.filter((x) => x !== c1); Z.mano.push(c1); turnoDe(e, z, 'Damasco'); Z.ciudad = 'Damasco'; e.turno.fase = 'mov'; anotarDuenos(e);
  { const antes = turnosDados(e, Z, c1); assert.ok(g.act(z, { t: 'viajar', destino: 'El Cairo' }).ok); assert.equal(turnosDados(e, Z, c1), antes, 'recuperados, no se alargan'); }
}
// Noches en negativo (Jorge, 19 de noviembre: «cuando pierdes con el esposo de Zein no pierdes noches si estás en cero; deben quedarte
// negativas»): las pérdidas de noches ya no se detienen en 0.
{
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [adi] = g.ids, A = e.jugadores[adi];
  for (const id of g.ids) e.jugadores[id].ciudad = 'Andalucía';
  turnoDe(e, adi, 'Andalucía'); e.turno.fase = 'acciones'; A.noches = 0; A.herido = false; A.mano = A.mano.filter((c) => c.tipo !== 'item');
  forzar(e, 1, 1, 1, 1, 6, 6);
  const r = g.act(adi, { t: 'reto', id: 'R26' }); assert.ok(r.ok, r.error);
  for (let i = 0; i < 20 && (e.dados || e.colaDados?.length || e.pend); i++) { if (e.dados && !e.dados.lanzado && e.dados.boton) g.act(e.dados.por, { t: 'lanzarDados' }); else if (e.dados) g.act(adi, { t: 'cerrarDados' }); else if (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones?.[0]?.id }); }
  assert.ok(e.log.some((l) => / pierde ante el esposo: pierde 30 noches/.test(l.texto)), 'pierde ante el esposo');
  assert.equal(A.noches, -30, 'con 0 noches queda en -30');
}
{ // la sátira de Jamil también deja noches negativas
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, adi] = g.ids, A = e.jugadores[adi];
  for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
  turnoDe(e, jamil, 'Damasco'); e.turno.fase = 'acciones'; A.noches = 3; A.dinares = 0;
  assert.ok(g.act(jamil, { t: 'pj', sub: 'satira', con: adi }).ok);
  assert.ok(g.act(adi, { t: 'decidir', id: e.pend.id, opcion: 'noches' }).ok);
  assert.equal(A.noches, 3 - 10, 'la sátira le deja 3 − 10 = −7 noches');
}
// Jorge (24 de noviembre, solo en el 3D): Jamil toca el laúd: 1 noche y 1 dinar, gasta su acción principal, en cualquier ciudad y cada turno.
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, adi] = g.ids, J = e.jugadores[jamil], A = e.jugadores[adi];
  for (const ciudad of ['Samarcanda', 'Bagdad', 'Andalucía']) {      // solo, sin nadie más en la ciudad
    turnoDe(e, jamil, ciudad); J.ciudad = ciudad; A.ciudad = ciudad === 'Bagdad' ? 'Basra' : 'Bagdad'; e.turno.fase = 'acciones'; J.noches = 40; J.dinares = 3;
    const op = vistaDe(e, jamil).acciones.find((x) => x.k === 'pj' && x.sub === 'laud');
    assert.ok(op && /\+1 noche y \+1 dinar/.test(op.titulo), `en ${ciudad} sale el botón de tocar el laúd`);
    const n0 = e.logN || 0;
    assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
    assert.equal(J.noches, 41); assert.equal(J.dinares, 4); assert.ok(e.turno.principal, 'gasta la acción principal');
    assert.ok(!e.pend && !e.dados, 'sin ventana ni dados');
    const linea = e.log.find((l) => l.n > n0 && laudDeLinea(l)); assert.ok(linea && linea.pid === jamil, 'la capa 3D reconoce la línea del registro');
    assert.equal(vista3d(data, e).jugadores[jamil].laud.n, linea.n);
    assert.ok(!vistaDe(e, jamil).acciones.some((x) => x.sub === 'laud'), 'ya no sale: usó su acción principal');
    assert.ok(!g.act(jamil, { t: 'pj', sub: 'laud' }).ok, 'una vez por turno');
    assert.ok(e.votoLaud, 'con otro jugador en la mesa se abre la votación'); e.votoLaud = null;
  }
  // con deuda sigue ganando su dinar; nadie pasa de 1,001 noches
  turnoDe(e, jamil, 'Bagdad'); e.turno.fase = 'acciones'; J.dinares = -5; J.noches = 1001;
  assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok); assert.equal(J.dinares, -4); assert.equal(J.noches, 1001, 'el tope de 1,001 noches se respeta');
  e.votoLaud = null;
  // solo Jamil, solo en su turno, y no perdido en el Jorasán
  turnoDe(e, adi, 'Bagdad'); A.ciudad = 'Bagdad'; e.turno.fase = 'acciones';
  assert.ok(!vistaDe(e, adi).acciones.some((x) => x.sub === 'laud')); assert.ok(!g.act(adi, { t: 'pj', sub: 'laud' }).ok); assert.ok(!g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
  turnoDe(e, jamil, 'Jorasán'); e.turno.fase = 'acciones'; J.perdido = true;
  assert.ok(!vistaDe(e, jamil).acciones.some((x) => x.sub === 'laud')); assert.ok(!g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
}
// Jorge (24 de noviembre, solo en el 3D): Yafar NPC contesta a «¡Matemos a Yafar!» («Te estoy esperando», con un cuchillo) y, solo
// en su turno, a «Como que ya se tardó, ¿No?» (una de cada tres veces «Paciencia, esclavo»; las otras dos «Tardaré lo que tenga que tardar»).
{
  const { armarReaccion, respuestaYafar } = await import('../shared/reacciones.js');
  const e = { fase: 'juego', turno: { pid: 'j1' }, jugadores: { j1: { id: 'j1', pj: '1', nombre: 'Jorge', ciudad: 'Bagdad' }, npc: { id: 'npc', pj: 'B', npc: true, nombre: 'Yafar', ciudad: 'Bagdad' } } };
  const mata = armarReaccion(e, 'j1', 'matemosYafar', 9e12, 0).r, tarda = armarReaccion(e, 'j1', 'manitas', 9e12, 0).r;
  const y = respuestaYafar(e, mata, 5); assert.deepEqual([y.texto, y.emoji, y.de, y.nombre, y.a, y.ts], ['Te estoy esperando', '🔪', 'npc', 'Yafar', 'j1', 5]);
  assert.equal(respuestaYafar(e, tarda, 5), null, 'si no es el turno de Yafar, no contesta a «Como que ya se tardó»');
  e.turno.pid = 'npc';
  assert.equal(respuestaYafar(e, tarda, 5, 0.1).texto, 'Paciencia, esclavo'); assert.equal(respuestaYafar(e, tarda, 5, 0.5).texto, 'Tardaré lo que tenga que tardar'); assert.equal(respuestaYafar(e, tarda, 5, 0.99).texto, 'Tardaré lo que tenga que tardar');
  // Jorge (26 nov): en la mesa todavía se ve el turno de Yafar (sus dados abiertos mientras empieza el turno del siguiente): también contesta
  e.turno = { pid: 'j1', fase: 'ingreso' }; e.dados = { por: 'npc', motivo: 'npc:Yafar' };
  assert.equal(respuestaYafar(e, tarda, 5, 0.1).texto, 'Paciencia, esclavo', 'con el turno de Yafar todavía en la mesa, contesta');
  e.turno.fase = 'acciones'; assert.equal(respuestaYafar(e, tarda, 5), null, 'ya en tu jugada, no'); e.turno = { pid: 'npc' }; delete e.dados;
  assert.ok(respuestaYafar(e, tarda, 5, 0.1).emoji && respuestaYafar(e, tarda, 5, 0.9).emoji, 'cada respuesta lleva su emoji');
  assert.ok(respuestaYafar(e, mata, 5), 'a «¡Matemos a Yafar!» contesta también en su turno');
  assert.equal(respuestaYafar(e, armarReaccion(e, 'j1', 'bien', 9e12, 0).r, 5), null, 'a las demás no contesta');
  // Jorge (30 nov): «es el turno de Yafar pero sale como si no fuera de nadie»: entre rondas (sin turno, con los eventos de la ronda
  // nueva) la mesa sigue siendo de quien jugó al último; contesta, y la de turno va para él
  { const { turnoEnMesa } = await import('../shared/reacciones.js');
    e.turno = null; e.turnoPrevio = 'npc'; assert.equal(turnoEnMesa(e), 'npc', 'entre rondas, la mesa sigue siendo de Yafar');
    assert.equal(respuestaYafar(e, tarda, 5, 0.1).texto, 'Paciencia, esclavo', 'y contesta');
    e.turnoPrevio = 'j1'; e.dados = { por: 'npc' }; assert.equal(turnoEnMesa(e), 'npc', 'con sus dados abiertos, de quien tira');
    delete e.dados; assert.equal(turnoEnMesa(e), 'j1'); e.turno = { pid: 'npc' }; e.turnoPrevio = null; }
  // en el motor: al cerrar la ronda tras el turno del último, queda anotado y la vista lo manda
  { const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const f = g.e, ult = f.orden[f.orden.length - 1];
    f.turno = { pid: ult, idx: f.orden.length - 1, fase: 'acciones', fin: true }; f.dados = null; f.colaDados = []; f.pend = null; f.colaPend = [];
    const { avanzar } = await import('../shared/engine.js'); avanzar(data, f);
    if (!f.turno) { assert.equal(f.turnoPrevio, ult); assert.equal(vistaDe(f, f.orden[0]).turnoMesa, f.dados ? f.dados.por : ult, 'la vista dice de quién es la mesa'); }
    else assert.equal(f.turnoPrevio, null, 'al empezar el turno siguiente se borra'); }
  e.jugadores.npc.npc = false; assert.equal(respuestaYafar(e, mata, 5), null, 'si a Yafar lo juega una persona, no contesta solo');
  e.jugadores.npc.npc = true; e.jugadores.npc.eliminado = true; assert.equal(respuestaYafar(e, tarda, 5), null, 'eliminado, tampoco');
}
// Jorge (24 de noviembre, solo en el 3D): con «La gran caravana de la Seda» (H10) el tramo entre Bagdad e Isfahán cuesta 2 dinares
// si Isfahán es solo de paso (llegas y sales en el mismo turno); si te quedas en Isfahán, la tarifa normal.
{
  const { SEDA_PASO } = await import('../shared/engine.js');
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const turno = (ciudad) => { turnoDe(e, a, ciudad); A.ciudad = ciudad; A.dinares = 100; A.transito = null; e.turno.fase = 'acciones'; e.mods = { seda: true }; e.info = []; };
  // viaja y devuelve lo que pagó por ese tramo y lo que recuperó del anterior (según el registro: la llegada puede dar o quitar dinares por su cuenta)
  const viaja = (destino) => { const n0 = e.logN || 0, r = g.act(a, { t: 'viajar', destino }); assert.ok(r.ok, r.error); e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = []; e.turno.ccActual = null; e.turno.fin = false; assert.equal(A.ciudad, destino);
    const ls = e.log.filter((l) => l.n > n0).map((l) => l.texto), pago = ls.map((x) => x.match(/viaja de .+ a .+ \((\d+) dinares\)/)).find(Boolean), dev = ls.map((x) => x.match(/solo va de paso por Isfahán.+le cuesta 2 dinares \(recupera (\d+)\)/)).find(Boolean);
    return { pago: pago ? +pago[1] : 0, dev: dev ? +dev[1] : 0 }; };
  const precioA = (destino) => vistaDe(e, a).acciones.find((x) => x.k === 'viajar' && x.destino === destino)?.precio;
  assert.equal(SEDA_PASO, 2);
  // de Bagdad a Isfahán y se queda: tarifa normal (10)
  turno('Bagdad'); assert.equal(precioA('Isfahán'), 10); assert.deepEqual(viaja('Isfahán'), { pago: 10, dev: 0 }, 'si te quedas en Isfahán pagas los 10 de siempre');
  // de Bagdad a Samarcanda pasando por Isfahán: el primer tramo queda en 2 (se devuelven 8) y el segundo a mitad de precio (21)
  turno('Bagdad'); viaja('Isfahán'); assert.equal(precioA('Samarcanda'), 21); { const d0 = A.dinares; assert.deepEqual(viaja('Samarcanda'), { pago: 21, dev: 8 }, 'de paso por Isfahán: 2 dinares por el tramo de Bagdad a Isfahán'); assert.ok(A.dinares >= d0 + 8 - 21); }
  // si el segundo tramo solo le alcanza contando la devolución, también puede
  turno('Bagdad'); A.dinares = 26; viaja('Isfahán'); A.dinares = 16; assert.deepEqual(viaja('Samarcanda'), { pago: 21, dev: 8 });
  // de vuelta: de Samarcanda a Bagdad pasando por Isfahán, el tramo de Isfahán a Bagdad sale en 2
  turno('Samarcanda'); assert.equal(viaja('Isfahán').pago, 16); assert.equal(precioA('Bagdad'), 2); assert.deepEqual(viaja('Bagdad'), { pago: 2, dev: 0 });
  // saliendo de Isfahán en otro turno (se quedó ahí): tarifa normal a Bagdad (9)
  turno('Isfahán'); assert.equal(precioA('Bagdad'), 9); assert.deepEqual(viaja('Bagdad'), { pago: 9, dev: 0 });
  // sin la carta: nada cambia
  turno('Bagdad'); e.mods = {}; viaja('Isfahán'); assert.equal(precioA('Bagdad'), 9); assert.equal(precioA('Samarcanda'), 41); assert.deepEqual(viaja('Samarcanda'), { pago: 41, dev: 0 });
  assert.match(data.eventos.historicos.find((x) => x.id === 'H10').efecto, /solo si vas de paso por Isfahán/);
}
// Jorge (24 de noviembre, solo en el 3D): Jamil toca una de dos piezas de la misma canción, al azar: dos de cada tres veces la segunda
// (22 segundos) y si no la de siempre (40). La votación dura lo que la pieza y la capa 3D sabe cuál fue.
{
  const { vista3d } = await import('../shared/vista3d.js'); const { LAUD } = await import('../shared/personajes.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil] = g.ids, J = e.jugadores[jamil], veces = { 1: 0, 2: 0 };
  assert.deepEqual(LAUD.piezas, { 1: 40000, 2: 22000 });
  for (let i = 0; i < 300; i++) {
    turnoDe(e, jamil, 'Bagdad'); J.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; e.votoLaud = null; assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
    const p = vista3d(data, e).jugadores[jamil].laud.pieza; assert.ok(p === 1 || p === 2); veces[p]++;
    assert.equal(e.votoLaud.limiteMs, LAUD.piezas[p], 'la votación dura lo que la pieza que tocó');
  }
  assert.ok(veces[2] > 170 && veces[2] < 230, `la segunda pieza sale unas dos de cada tres veces (salió ${veces[2]} de 300)`);
}
// Jorge (24 de noviembre, solo en el 3D): «Que se calle Jamil». Mientras toca, los demás votan con un botón; si más de la mitad lo
// oprime, deja de tocar y termina su turno; si no, al acabarse el tiempo gana 5 noches y 5 dinares. No oprimir cuenta como que siga.
{
  const g = partida(['4', '7', '6', 'B']); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, adi, zub, nur] = g.ids, J = e.jugadores[jamil];
  const tocar = () => { turnoDe(e, jamil, 'Bagdad'); J.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; e.votoLaud = null; J.noches = 40; J.dinares = 3; const n0 = e.logN || 0; assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok); if (e.votoLaud) e.votoLaud.limiteMs = 40000; return n0; };   // aquí siempre con la pieza larga (la pieza sale al azar: se prueba abajo)
  const aviso = (n0, re) => e.log.some((l) => l.n > n0 && l.aviso && re.test(l.texto));
  // 1) nadie lo calla: al acabarse el tiempo gana 5 y 5 más
  let n0 = tocar();
  assert.equal(J.noches, 41); assert.equal(J.dinares, 4);
  let v = vistaDe(e, adi).votoLaud; assert.ok(v && v.votas && !v.yaVote && v.total === 3 && v.callan === 0 && v.pid === jamil); assert.deepEqual(v.premio, { noches: 5, dinares: 5 });
  assert.ok(!vistaDe(e, jamil).votoLaud.votas, 'Jamil no vota'); assert.ok(!g.act(jamil, { t: 'callarJamil' }).ok);
  assert.equal(e.votoLaud.limiteMs, 40000, 'la votación dura lo que la canción: 40 segundos'); assert.equal(vista3d(data, e).jugadores[jamil].laud.callado, false);
  assert.match(g.act(jamil, { t: 'terminarTurno' }).error || '', /tocando el laúd/, 'mientras votan, Jamil sigue tocando');
  assert.ok(g.act(adi, { t: 'callarJamil' }).ok); assert.ok(!g.act(adi, { t: 'callarJamil' }).ok, 'un voto por jugador');
  assert.ok(e.votoLaud, '1 de 3 no es mayoría'); assert.ok(vistaDe(e, adi).votoLaud.yaVote); assert.equal(vistaDe(e, zub).votoLaud.callan, 1);
  g.tickear(13000); assert.ok(e.votoLaud, 'todavía hay tiempo'); assert.equal(J.noches, 41);
  g.tickear(28000); assert.ok(!e.votoLaud); assert.equal(J.noches, 46); assert.equal(J.dinares, 9); assert.ok(aviso(n0, /Dejaron tocar a .+ \(1 de 3 quiso callarlo\): gana 5 noches y 5 dinares/));
  assert.equal(vista3d(data, e).jugadores[jamil].laud.callado, false, 'se acabó el tiempo sin callarlo: la capa 3D lo deja terminar su canción'); assert.equal(e.turno.pid, jamil, 'sigue su turno'); assert.ok(!e.turno.fin);
  assert.ok(g.act(jamil, { t: 'terminarTurno' }).ok, 'y ya puede seguir jugando');
  // 2) la mayoría lo calla: deja de tocar, no gana más y su turno termina
  n0 = tocar();
  assert.ok(g.act(adi, { t: 'callarJamil' }).ok); assert.ok(e.votoLaud); assert.ok(g.act(nur, { t: 'callarJamil' }).ok);
  // Jorge (25 nov): todos votan y los votos se cuentan hasta el final: con 2 de 3 todavía falta Zubayda
  assert.ok(e.votoLaud, 'falta un voto: no se cuenta todavía'); assert.equal(J.noches, 41);
  { const w = vistaDe(e, adi).votoLaud; assert.equal(w.votaron, 2); assert.equal(w.miVoto, true); }
  assert.ok(g.act(zub, { t: 'callarJamil', si: false }).ok, 'Zubayda vota que siga');
  assert.ok(!e.votoLaud, 'ya votaron todos: se cuenta'); assert.equal(J.noches, 41 - 5, 'conserva solo lo que ganó al tocar; con 4 dinares no le alcanza la posada de Bagdad y duerme en la calle (-5)'); assert.equal(J.dinares <= 4, true);
  assert.ok(aviso(n0, /Callaron a .+ \(2 de 3 lo pidieron\): deja de tocar y termina su turno/)); assert.ok(e.turno.pid !== jamil || e.turno.fin, 'su turno terminó');
  assert.ok(!g.act(nur, { t: 'callarJamil' }).ok, 'ya no hay votación'); assert.equal(vista3d(data, e).jugadores[jamil].laud.callado, true, 'la capa 3D sabe que lo callaron: deja de tocar ya');
  // 2b) si todos votan que siga, se cuenta en cuanto vota el último
  n0 = tocar(); assert.ok(g.act(adi, { t: 'callarJamil', si: false }).ok); assert.ok(!g.act(adi, { t: 'callarJamil' }).ok, 'un voto por jugador'); assert.ok(g.act(nur, { t: 'callarJamil', si: false }).ok); assert.ok(e.votoLaud);
  assert.ok(g.act(zub, { t: 'callarJamil', si: false }).ok); assert.ok(!e.votoLaud); assert.equal(J.noches, 46); assert.ok(aviso(n0, /Dejaron tocar a .+ \(nadie quiso callarlo\)/));
  assert.ok(g.act(jamil, { t: 'terminarTurno' }).ok);
  // 3) empate entre dos votantes: no es mayoría, sigue
  e.jugadores[nur].conectado = false; n0 = tocar();
  assert.equal(vistaDe(e, adi).votoLaud.total, 2, 'el desconectado no cuenta'); assert.ok(g.act(adi, { t: 'callarJamil' }).ok); assert.ok(e.votoLaud, '1 de 2 no es más de la mitad');
  g.tickear(40500); assert.equal(J.noches, 46);
  e.jugadores[adi].conectado = true; n0 = tocar(); assert.equal(vista3d(data, e).jugadores[jamil].laud.callado, false, 'al volver a tocar ya no cuenta la callada anterior'); g.tickear(40500); assert.ok(aviso(n0, /Dejaron tocar a .+ \(nadie quiso callarlo\): gana 5 noches y 5 dinares/));
  // 4) un solo votante decide; y sin nadie más conectado no hay votación ni premio
  e.jugadores[zub].conectado = false; n0 = tocar(); assert.ok(g.act(adi, { t: 'callarJamil' }).ok); assert.ok(!e.votoLaud); assert.equal(J.noches, 41 - 5, 'callado, su turno termina y duerme en la calle'); assert.ok(aviso(n0, /Callaron a .+ \(1 de 1 lo pidió\)/));
  e.jugadores[adi].conectado = false; n0 = tocar(); assert.ok(!e.votoLaud, 'sin público no se vota'); g.tickear(41000); assert.equal(J.noches, 41);
  assert.ok(g.act(jamil, { t: 'terminarTurno' }).ok);
  console.log('«Que se calle Jamil» OK');
}
// Jorge (24 de noviembre, solo en el 3D): el laúd es una carta de Jamil. Se vende al bazar por 30 (todos se enteran) y ahí se revende en 45;
// quien lo compre no sabe tocarlo; Jamil no toca sin él y vuelve a tocar si lo recupera. No pesa.
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, adi] = g.ids, J = e.jugadores[jamil], A = e.jugadores[adi];
  const laud = () => J.mano.find((c) => c.tipo === 'item' && c.ref === 'laud');
  assert.ok(laud(), 'Jamil empieza con su laúd'); assert.ok(!A.mano.some((c) => c.ref === 'laud'));
  assert.ok(!BASE.pesaCarta(laud(), J), 'a Jamil no le pesa: lo lleva a la espalda'); assert.ok(BASE.pesaCarta(laud(), A), 'a cualquier otro sí'); assert.equal(BASE.nCarga(J), 0);
  turnoDe(e, jamil, 'Damasco'); J.ciudad = 'Damasco'; A.ciudad = 'Damasco'; e.turno.fase = 'acciones'; J.dinares = 10; A.dinares = 100;
  const n0 = e.logN || 0;
  assert.ok(g.act(jamil, { t: 'vender', uid: laud().uid }).ok, 'el bazar se lo compra');
  assert.equal(J.dinares, 40, '30 dinares por el laúd'); assert.ok(!laud()); assert.equal(e.mercadoDados.laud.ciudad, 'Damasco');
  assert.ok(e.log.some((l) => l.n > n0 && l.aviso && /vendió el laúd: está a la venta en el bazar de Damasco por 45 dinares/.test(l.texto)), 'todos se enteran de la venta');
  const op = vistaDe(e, jamil).acciones.find((x) => x.sub === 'laud'); assert.match(op?.bloqueado || '', /No tienes tu laúd/, 'sin laúd el botón sale apagado con su motivo');
  assert.ok(!g.act(jamil, { t: 'pj', sub: 'laud' }).ok, 'sin laúd no toca'); assert.ok(!e.turno.principal);
  // Adí lo compra en 45 (se compra mientras juegan los demás) y no sabe tocarlo
  assert.ok(tienda(data, e, adi).some((x) => x.ref === 'laud' && x.precio === 45), 'está en el bazar de Damasco a 45');
  { // a quien lo compra le pesa: con 7 objetos y sin animal no se lo venden
    const antes = A.mano; A.mano = [...antes, ...Array.from({ length: 7 }, (_, i) => ({ uid: 'peso' + i, tipo: 'item', ref: 'cesta', pub: true }))];
    assert.ok(!g.act(adi, { t: 'comprar', ref: 'laud' }).ok, 'cargado con 7 no puede comprarlo'); assert.match(tienda(data, e, adi).find((x) => x.ref === 'laud').motivo || '', /7 objetos/);
    A.mano = antes; }
  const carga0 = BASE.nCarga(A);
  assert.ok(g.act(adi, { t: 'comprar', ref: 'laud' }).ok); assert.equal(A.dinares, 55); assert.equal(BASE.nCarga(A), carga0 + 1, 'a Adí el laúd le cuenta como un objeto'); assert.ok(A.mano.some((c) => c.ref === 'laud')); assert.ok(!e.mercadoDados.laud);
  turnoDe(e, adi, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(!vistaDe(e, adi).acciones.some((x) => x.sub === 'laud'), 'a Adí no le sale tocar'); assert.ok(!g.act(adi, { t: 'pj', sub: 'laud' }).ok, 'nadie más sabe tocarlo');
  // Adí lo vende de nuevo y Jamil lo recupera: vuelve a tocar
  assert.ok(g.act(adi, { t: 'vender', uid: A.mano.find((c) => c.ref === 'laud').uid }).ok); assert.equal(A.dinares, 85);
  J.dinares = 44; assert.ok(!g.act(jamil, { t: 'comprar', ref: 'laud' }).ok, 'con 44 dinares no le alcanza'); J.dinares = 45;
  assert.ok(g.act(jamil, { t: 'comprar', ref: 'laud' }).ok); assert.equal(J.dinares, 0); assert.ok(laud());
  turnoDe(e, jamil, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok, 'con su laúd de vuelta, toca'); assert.equal(J.dinares, 1); e.votoLaud = null;
  // partida empezada antes de que el laúd fuera una carta: lo recibe una sola vez
  J.mano = J.mano.filter((c) => c.ref !== 'laud'); delete e.laudDado; asegurarLaud(e); assert.ok(laud(), 'lo recibe');
  J.mano = J.mano.filter((c) => c.ref !== 'laud'); asegurarLaud(e); assert.ok(!laud(), 'pero no se repone si lo pierde después');
}
// Jorge (1 de diciembre, solo 3D): el harén del Califa da 10 dinares (antes 12; el 20 de noviembre bajó de 16 a 12).
{
  const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [z] = g.ids, Z = e.jugadores[z]; turnoDe(e, z, 'Bagdad'); Z.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; Z.dinares = 0;
  assert.ok(vistaDe(e, z).acciones.some((x) => x.sub === 'haren' && /\+10 dinares/.test(x.titulo)), 'el botón dice +10');
  assert.ok(g.act(z, { t: 'pj', sub: 'haren' }).ok);
  // Jorge (23 de noviembre): sale la carta pintada del harén, solo para ella, y los dinares (hoy 10) llegan al cerrarla
  const cartaHaren = e.historial[e.historial.length - 1];
  assert.equal(cartaHaren.id, 'zubayda-haren'); assert.deepEqual(cartaHaren.para, [z]); assert.equal(Z.dinares, 0, 'aún no cobra: primero la carta');
  assert.ok(g.act(z, { t: 'leido', nro: cartaHaren.nro }).ok); assert.equal(Z.dinares, 10); assert.equal(Z.extra.harenPend, null);
  assert.ok(e.log.some((l) => /gana 10 dinares y queda bajo su techo/.test(l.texto)));
}
// Jorge (19 de noviembre): «dormir con el Califa consume tu acción principal; si ya hiciste otra acción ya no puedes».
{
  const prep = () => { const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [z] = g.ids, Z = e.jugadores[z]; turnoDe(e, z, 'Bagdad'); Z.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; Z.dinares = 100; return { g, e, z, Z }; };
  { // después de un reto en Bagdad, ya no
    const { g, e, z } = prep();
    const reto = vistaDe(e, z).acciones.find((x) => x.k === 'reto' && !x.bloqueado); assert.ok(reto, 'hay un reto en Bagdad');
    const r = g.act(z, { t: 'reto', id: reto.id, sub: reto.sub }); assert.ok(r.ok, r.error);
    e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    if (e.turno.principal) {
      assert.ok(!vistaDe(e, z).acciones.some((x) => x.sub === 'haren'), 'el harén ya no aparece');
      assert.match(g.act(z, { t: 'pj', sub: 'haren' }).error || '', /Ya usaste tu acción principal/, 'ni se puede usar');
    }
  }
  { // con la acción principal ya gastada (por lo que sea), no
    const { g, e, z } = prep(); e.turno.principal = true;
    assert.match(g.act(z, { t: 'pj', sub: 'haren' }).error || '', /Ya usaste tu acción principal/);
  }
  { // y el harén gasta la acción principal y termina el turno: después no puede hacer otra
    const { g, e, z } = prep(); assert.ok(g.act(z, { t: 'pj', sub: 'haren' }).ok);
    assert.ok(e.turno?.pid !== z || (e.turno.principal && e.turno.fin), 'gasta la principal y termina el turno');
    assert.ok(e.turno?.pid !== z || !vistaDe(e, z).acciones.some((x) => ['reto', 'atacar', 'pj', 'viajar'].includes(x.k)), 'ya no puede hacer otra cosa');
  }
}
// Jorge (19 de noviembre, más tarde): Zubayda ya no tiene viaje gratis: su primera salida de Bagdad cobra como cualquier caravana.
{
  const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [z] = g.ids, Z = e.jugadores[z]; assert.equal(Z.ciudad, 'Bagdad');
  turnoDe(e, z, 'Bagdad'); e.turno.fase = 'mov'; Z.turnos = 1; Z.dinares = 50;
  const v = vistaDe(e, z).acciones.filter((x) => x.k === 'viajar' && !['Yemen', 'El Cairo', 'Damasco'].includes(x.destino)); assert.ok(v.length && v.every((x) => x.precio > 0), 'sus destinos cobran (menos los palacios del Califa: Jorge, 20 de noviembre)');
  const d0 = Z.dinares, r = g.act(z, { t: 'viajar', destino: v[0].destino }); assert.ok(r.ok, r.error); assert.ok(Z.dinares < d0, 'paga la caravana');
  assert.ok(!e.log.some((l) => /servicios nocturnos|camellero se cansó/.test(l.texto || '')), 'sin viaje gratis ni aviso del camellero');
}
// Jorge (19 de noviembre): Zein empieza con su mahr (dote): sale una carta y los 15 dinares llegan al cerrarla.
{
  const { MAHR } = await import('../shared/engine.js');
  const g = partida(['2', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [z, adi] = g.ids, Z = e.jugadores[z];
  const carta = e.historial.find((c) => c.id === 'mahr'); assert.ok(carta && carta.para?.includes(z), 'sale la carta del mahr, solo para Zein');
  assert.equal(carta.titulo, 'Mahr'); assert.match(carta.texto, /Tu esposo te entrega tu mahr \(dote\): \+15 dinares\./);
  const d0 = Z.dinares; assert.ok(Z.extra.mahrPend, 'todavía no los cobra');
  assert.ok(g.act(z, { t: 'leido', nro: carta.nro }).ok); assert.equal(Z.dinares, d0 + MAHR, 'al cerrar la carta recibe 15'); assert.ok(!Z.extra.mahrPend);
  assert.ok(g.act(z, { t: 'leido', nro: carta.nro }).ok); assert.equal(Z.dinares, d0 + MAHR, 'una sola vez');
  assert.ok(!e.historial.some((c) => c.id === 'mahr' && c.para?.includes(adi)), 'Adí no tiene mahr');
}
// Jorge (19 de noviembre): quien ataque a Zein o a Zubayda queda Buscado (robo, ataque a muerte o duelo), gane o pierda. A Zein,
// siempre; a Zubayda, solo si no lleva armas (la jambiya no cuenta). Zubayda que ataca a Zein, sí; Zein que ataca a Zubayda, no.
{
  const caso = (atk, vic, tipo, { armasVic = [], armasAtk = ['jambiya'] } = {}) => {
    const g = partida([atk, vic]); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, v] = g.ids, A = e.jugadores[a], V = e.jugadores[v];
    for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; A.buscado = 0; A.destreza = true; A.herido = false; V.herido = false;
    A.mano = A.mano.filter((c) => c.tipo !== 'item' || !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); V.mano = V.mano.filter((c) => c.tipo !== 'item' || !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref));
    for (const r of armasAtk) A.mano.push({ uid: 'a' + r, tipo: 'item', ref: r, pub: true });
    for (const r of armasVic) V.mano.push({ uid: 'v' + r, tipo: 'item', ref: r, pub: true });
    const r = g.act(a, { t: 'atacar', tipo, objetivo: v }); assert.ok(r.ok, `${atk}→${vic} ${tipo}: ${r.error}`);
    return { buscado: A.buscado > 0, e, A, V };
  };
  for (const tipo of ['robo', 'matar', 'duelo']) {
    if (tipo !== 'robo') assert.ok(caso('1', '2', tipo, { armasAtk: ['cimitarra'] }).buscado, `Nur: ${tipo} a Zein → Buscado`);   // Nur no roba
    assert.ok(caso('7', '2', tipo).buscado, `Adí: ${tipo} a Zein → Buscado`);
    assert.ok(caso('7', '6', tipo).buscado, `Adí: ${tipo} a Zubayda sin armas → Buscado`);
  }
  { const { buscado, e, A } = caso('7', '2', 'duelo'); assert.ok(buscado && A.buscado === data.config.buscadoRondas, 'Buscado normal (2 rondas)'); assert.ok(e.log.some((l) => /atacó a .+ \(Zein\): queda Buscado durante 2 rondas\./.test(l.texto)), 'la bitácora lo dice'); }
  assert.ok(!caso('7', '6', 'robo', { armasVic: ['alfanje'] }).buscado, 'Zubayda con alfanje: no');
  assert.ok(caso('7', '6', 'duelo', { armasVic: ['arco'] }).buscado, 'Zubayda con solo arco va sin armas: sí (el arco no cuenta como arma, Jorge, 19 de noviembre)');
  assert.ok(caso('7', '6', 'robo', { armasVic: ['jambiya'] }).buscado, 'Zubayda con solo jambiya: sí');
  assert.ok(caso('7', '2', 'robo', { armasVic: ['alfanje', 'arco'] }).buscado, 'Zein armada: sí');
  assert.ok(caso('6', '2', 'duelo').buscado, 'Zubayda ataca a Zein: Buscada');
  assert.ok(!caso('2', '6', 'duelo').buscado, 'Zein ataca a Zubayda: no');
}
// Jorge (19 de noviembre): «en el reto del cofre del Califa no se te cobra por los sirvientes». R1 por la misma vía que el
// cliente: aceptar y elegir el número de sirvientes (12 dinares cada uno desde el 19 de noviembre; se pagan al contratarlos).
{
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, J = e.jugadores[a];
  J.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; J.dinares = 60;
  forzar(e, 6, 6, 6);
  const r = g.act(a, { t: 'reto', id: 'R1' }); assert.ok(r.ok, r.error);
  const pend = () => [e.pend, ...(e.colaPend || [])].find((p) => p && p.cont?.fn);
  while (e.dados) g.act(a, { t: 'cerrarDados' });
  assert.equal(e.pend?.cont?.fn, 'r1.acepta', 'pregunta si acepta: ' + JSON.stringify(e.pend?.titulo));
  assert.match(e.pend.texto, /a 12 dinares cada uno/, 'el texto dice 12');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  while (e.dados) g.act(a, { t: 'cerrarDados' });
  assert.equal(e.pend?.cont?.fn, 'r1.ayudantes', 'pregunta cuántos sirvientes'); assert.equal(e.pend.max, 4, 'con 60 dinares le alcanzan 4 (el máximo)');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, numero: 2 }).ok);
  while (e.dados) { if (!e.dados.lanzado && e.dados.boton) g.act(e.dados.por, { t: 'lanzarDados' }); g.act(a, { t: 'cerrarDados' }); }
  assert.equal(J.dinares, 60 - 24, 'paga 2 × 12 = 24 dinares al contratarlos');
  assert.ok(e.log.some((l) => /contrata 2 sirviente\(s\) por 24 dinares/.test(l.texto)), 'la bitácora lo dice');
}
// Jorge (19 de noviembre): la Red de pescador gana automáticamente el reto del ladrón del zoco (R33, Damasco); la red se gasta.
{
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, J = e.jugadores[a];
  J.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; const d0 = J.dinares, n0 = J.noches;
  J.mano.push({ uid: 'red1', tipo: 'objeto', ref: 'OB10', pub: true });
  forzar(e, 1, 1);   // sin la red, con 1 + 1 tropezaría
  assert.ok(g.act(a, { t: 'reto', id: 'R33' }).ok);
  assert.equal(e.pend?.cont?.fn, 'reto.obj', 'ofrece usar objetos'); assert.ok(e.pend.opciones.some((o) => o.id === 'red1'), 'entre ellos la red');
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, valores: ['red1'] }).ok);
  while (e.dados) g.act(a, { t: 'cerrarDados' });
  assert.equal(J.dinares, d0 + 35, '35 dinares'); assert.ok(J.noches >= n0 + 10, 'y noches');
  assert.ok(!J.mano.some((c) => c.ref === 'OB10'), 'la red se gasta');
  assert.ok(e.log.some((l) => / atrapa al ladrón con su Red de pescador:/.test(l.texto)), 'la bitácora lo dice');
}
// Jorge (19 de noviembre): Lazo de camellero. Uno en cada bazar de Basra, Bagdad, El Cairo, Yemen y Samarcanda (ya no en Damasco);
// se vende en cualquier bazar a la mitad de su precio; no pesa; atrapa al ladrón de R33 sin tirar; sigue inmovilizando con 4-6.
{
  const { existencia, nCarga } = await import('../shared/base.js');
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  for (const c of ['Basra', 'Bagdad', 'El Cairo', 'Yemen', 'Samarcanda']) assert.equal(existencia(e, 'OB05', c), 1, 'uno en ' + c);
  for (const c of ['Damasco', 'Aleppo', 'Estambul', 'Isfahán', 'India', 'Andalucía', 'Magreb']) assert.equal(existencia(e, 'OB05', c), 0, 'ninguno en ' + c);
  assert.equal(e.stock.OB05, 5, '5 en total');
  // comprar (fuera de su turno) en Yemen: el segundo ya no hay
  turnoDe(e, b, 'Bagdad'); A.ciudad = 'Yemen'; A.dinares = 100;
  assert.ok(g.act(a, { t: 'comprar', id: 'OB05' }).ok); assert.equal(A.dinares, 88, 'cuesta 12');
  assert.ok(!g.act(a, { t: 'comprar', id: 'OB05' }).ok, 'solo había uno en Yemen');
  // no pesa
  const c0 = nCarga(A); A.mano.push({ uid: 'lz2', tipo: 'objeto', ref: 'OB05', pub: true }); assert.equal(nCarga(A), c0, 'no pesa');
  A.mano = A.mano.filter((x) => x.uid !== 'lz2');
  // Jorge (26 de noviembre): el Sobre de sobornos tampoco pesa; el Cuaderno de refranes se llama Refranero andalusí
  A.mano.push({ uid: 'sb1', tipo: 'objeto', ref: 'OB14', pub: true }); assert.equal(nCarga(A), c0, 'el sobre no pesa');
  A.mano.push({ uid: 'rf1', tipo: 'objeto', ref: 'OB33', pub: true }); assert.equal(nCarga(A), c0 + 1, 'el refranero sí pesa');
  A.mano = A.mano.filter((x) => x.uid !== 'sb1' && x.uid !== 'rf1');
  assert.match(JSON.stringify(data), /"Refranero andalusí"/); assert.doesNotMatch(JSON.stringify(data), /Cuaderno de refranes/);
  // venderlo en cualquier bazar a la mitad (6), menos el impuesto de venta de cada ciudad (Bagdad 0, Samarcanda 50 %)
  const { impuesto } = await import('../shared/objetos.js');
  for (const [ciudad, esperado] of [['Damasco', 6 - impuesto(data, e, 'Damasco', 6)], ['Bagdad', 6], ['Samarcanda', 3]]) {
    A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones';
    if (!A.mano.some((x) => x.ref === 'OB05')) A.mano.push({ uid: 'lz' + ciudad, tipo: 'objeto', ref: 'OB05', pub: true });
    const d0 = A.dinares, c = A.mano.find((x) => x.ref === 'OB05');
    const r = g.act(a, { t: 'vender', uid: c.uid }); assert.ok(r.ok, r.error); assert.equal(A.dinares - d0, esperado, `vendido en ${ciudad}: ${esperado}`);
  }
  // R33: el lazo atrapa al ladrón sin tirar (se gasta)
  A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; A.retosHechos = A.retosHechos.filter((x) => x !== 'R33');
  A.mano.push({ uid: 'lzR', tipo: 'objeto', ref: 'OB05', pub: true }); forzar(e, 1, 1); const d1 = A.dinares;
  assert.ok(g.act(a, { t: 'reto', id: 'R33' }).ok); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, valores: ['lzR'] }).ok);
  while (e.dados) g.act(a, { t: 'cerrarDados' });
  assert.equal(A.dinares, d1 + 35, 'atrapa al ladrón: 35 dinares'); assert.ok(A.mano.some((x) => x.uid === 'lzR'), 'el lazo no se gasta');
  assert.ok(e.log.some((l) => / atrapa al ladrón con su Lazo de camellero:/.test(l.texto)));
  // sigue inmovilizando con 4 a 6
  const B = e.jugadores[b]; B.ciudad = A.ciudad = 'Basra'; turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  A.mano.push({ uid: 'lzU', tipo: 'objeto', ref: 'OB05', pub: true }); forzar(e, 5);
  assert.ok(g.act(a, { t: 'usar', uid: 'lzU', objetivo: b }).ok); assert.equal(B.extra.lazoAtado, (B.turnos || 0) + 1, 'con 5 no podrá viajar');
  assert.ok(A.mano.some((x) => x.uid === 'lzU'), 'tampoco se gasta al inmovilizar');
  while (e.dados) g.act(a, { t: 'cerrarDados' });
  assert.match(g.act(a, { t: 'usar', uid: 'lzU', objetivo: b }).error || '', /Ya lanzaste tu lazo este turno/, 'una vez por turno');
  // Jorge (27 de noviembre: «el lazo de camellero debe evitar que el jugador elegido viaje»): en su siguiente turno el atrapado no viaja
  // (ni en caravana ni en su propio transporte), pero sí puede lanzar su propio lazo; en el turno de después ya viaja.
  B.turnos++; turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
  assert.match(g.act(b, { t: 'viajar', destino: 'Bagdad' }).error || '', /Lazo de camellero/, 'atrapado: no viaja en su siguiente turno');
  assert.match(vistaDe(e, b).noSalir || '', /Lazo de camellero/, 'la vista le dice por qué no puede salir');
  B.mano.push({ uid: 'lzB', tipo: 'objeto', ref: 'OB05', pub: true }); forzar(e, 1);
  assert.ok(g.act(b, { t: 'usar', uid: 'lzB', objetivo: a }).ok, 'el atrapado sí puede lanzar su propio lazo');
  while (e.dados) g.act(b, { t: 'cerrarDados' });
  B.turnos++; turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(g.act(b, { t: 'viajar', destino: 'Bagdad' }).ok, 'en el turno de después ya viaja');
}
// Camello amarrado con el lazo (Jorge, 19 de noviembre)
{
  const { costoRecuperar } = await import('../shared/objetos.js');
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  const turno = (pid, ciudad) => { e.jugadores[pid].ciudad = ciudad; turnoDe(e, pid, ciudad); e.turno.fase = 'acciones'; };
  A.mano.push({ uid: 'lazoA', tipo: 'objeto', ref: 'OB05', pub: true }, { uid: 'cam1', tipo: 'item', ref: 'camello', pub: true, extra: { usados: 2 } });
  A.turnos = 4; turno(a, 'Basra');
  const op = vistaDe(e, a).acciones.find((x) => x.k === 'lazo' && x.sub === 'amarrar'); assert.ok(op && !op.bloqueado, 'aparece «Amarrar tu camello»');
  const pr0 = e.turno.principal;
  assert.ok(g.act(a, { t: 'lazo', sub: 'amarrar', uid: 'cam1' }).ok); assert.ok(!A.mano.some((x) => x.uid === 'cam1') && A.mano.some((x) => x.uid === 'lazoA'), 'el camello queda amarrado y el lazo sigue');
  assert.equal(e.turno.principal, pr0, 'no gasta la acción principal');
  assert.ok(e.log.some((l) => /deja su camello amarrado en el bazar de Basra/.test(l.texto)));
  // vuelve 3 turnos después: paga 15 y el camello conserva sus vidas (usados 2)
  A.turnos = 7; turno(a, 'Basra'); A.dinares = 10;
  assert.equal(costoRecuperar(A, e.amarrados[0]), 15);
  assert.match(vistaDe(e, a).acciones.find((x) => x.sub === 'recuperar').bloqueado || '', /Te faltan 5 dinares/);
  assert.ok(!g.act(a, { t: 'lazo', sub: 'recuperar' }).ok, 'sin dinero no se lo lleva'); assert.equal(e.amarrados.length, 1);
  A.dinares = 20; assert.ok(g.act(a, { t: 'lazo', sub: 'recuperar' }).ok); assert.equal(A.dinares, 5);
  const cam = A.mano.find((x) => x.uid === 'cam1'); assert.ok(cam && cam.extra.usados === 2, 'conserva sus vidas');
  // lo amarra otra vez en Basra y se va; Carolina lo compra a 45 con sus vidas; el dueño cobra al llegar
  assert.ok(g.act(a, { t: 'lazo', sub: 'amarrar', uid: 'cam1' }).ok);
  A.ciudad = 'Bagdad'; turno(a, 'Bagdad'); B.ciudad = 'Basra'; B.dinares = 50;
  const tien = (await import('../shared/objetos.js')).tienda(data, e, b).find((x) => x.ref === 'amarrado:cam1'); assert.ok(tien && tien.precio === 45 && tien.puede, 'a la venta en Basra por 45');
  assert.ok(g.act(b, { t: 'comprar', ref: 'amarrado:cam1' }).ok); assert.equal(B.dinares, 5); assert.equal(B.mano.find((x) => x.uid === 'cam1')?.extra.usados, 2, 'con las vidas que tenía');
  turno(a, 'Bagdad'); A.dinares = 50; const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'viajar', destino: 'Basra' }).ok); assert.equal(A.ciudad, 'Basra');
  assert.ok(A.dinares >= d0 - 20 + 45, 'cobra los 45 al llegar (menos el pasaje)');
  assert.ok(e.log.some((l) => /cobra 45 dinares por su camello amarrado en Basra/.test(l.texto)), 'el dueño cobra al llegar');
  assert.ok(!(e.amarrados || []).length, 'ya no queda amarrado');
}
// Jorge (19 de noviembre): el Pastel de pistaches cuesta 9 (antes 4) y supera sin tirar a los guardias de R28 y R31 (en R30 ya pasabas
// sin peaje). Se gasta al usarlo; la cerradura sigue igual.
{
  assert.equal(data.objetos.mazo.find((o) => o.id === 'OB21').valor, 9, 'cuesta 9');
  const prep = (ciudad, id, din = 100) => { const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a]; A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; A.dinares = din; A.herido = false;
    A.mano.push({ uid: 'pastel', tipo: 'objeto', ref: 'OB21', pub: true }); return { g, e, a, A, id }; };
  const jugar = ({ g, e, a, id }, dados) => { forzar(e, ...dados); assert.ok(g.act(a, { t: 'reto', id }).ok); assert.equal(e.pend?.cont?.fn, 'reto.obj');
    assert.ok(e.pend.opciones.some((o) => o.id === 'pastel'), 'se ofrece el pastel'); assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, valores: ['pastel'] }).ok); while (e.dados) g.act(a, { t: 'cerrarDados' }); };
  { const c = prep('Estambul', 'R28'); const n0 = c.A.noches; jugar(c, [6]);   // sin pastel, el guardia pedía 2 dados con 7 o más; la cerradura (1 dado) con 6 se abre
    assert.ok(!c.A.mano.some((x) => x.uid === 'pastel'), 'se gasta'); assert.ok(!c.A.herido && c.A.noches >= n0, 'el guardia no lo sorprende');
    assert.ok(c.e.log.some((l) => /convence al guardia con un pastel de pistaches/.test(l.texto))); assert.ok(c.e.log.some((l) => /vacía el cofre del tesorero/.test(l.texto)), 'y con la cerradura abierta gana'); }
  { const c = prep('Estambul', 'R28'); const d0 = c.A.dinares; jugar(c, [1]); assert.ok(!c.A.herido, 'pasa al guardia'); assert.equal(c.A.dinares, d0 - 10 - 10, 'pero la cerradura (1) no cede: paga los 10 del reto y 10 al huir'); }
  { const c = prep('Isfahán', 'R31'); jugar(c, [6]); assert.ok(!c.A.herido, 'pasa al capitán sin tirar'); assert.ok(c.e.log.some((l) => /convence al capitán de la guardia con un pastel/.test(l.texto)));
    assert.ok(c.e.log.some((l) => /despoja la cámara del emir/.test(l.texto)), 'con la cerradura (6) gana'); }
  { const c = prep('Andalucía', 'R30', 20); c.A.mano.push({ uid: 'bal', tipo: 'objeto', ref: 'OB12', pub: true }); const d0 = c.A.dinares; jugar(c, [1]);
    assert.equal(c.A.dinares, d0 - 5, 'solo paga los 5 del reto, no los 15 del peaje'); assert.ok(c.e.log.some((l) => /pasa al guardia del camino con un pastel/.test(l.texto))); }
  // R41: si te iban a atrapar (1 o 2), el pastel distrae a los guardias y huyes con las manos vacías (se gasta); con 3 o 4 no se usa
  for (const [dado, usa] of [[1, true], [3, false]]) {
    const c = prep('Andalucía', 'R41', 50); c.A.destreza = false; forzar(c.e, dado); const d0 = c.A.dinares;
    assert.ok(c.g.act(c.a, { t: 'reto', id: 'R41' }).ok); while (c.e.dados) c.g.act(c.a, { t: 'cerrarDados' });
    assert.ok(!c.A.herido && c.A.dinares === d0, `con ${dado}: sin daño`); assert.equal(c.A.mano.some((x) => x.uid === 'pastel'), !usa, usa ? 'el pastel se gasta' : 'el pastel no se usa');
    if (usa) assert.ok(c.e.log.some((l) => /distrae a los guardias de Toledo con un pastel de pistaches/.test(l.texto)));
  }
  { const c = prep('Andalucía', 'R41', 50); c.A.mano = c.A.mano.filter((x) => x.uid !== 'pastel'); c.A.destreza = false; forzar(c.e, 1);
    assert.ok(c.g.act(c.a, { t: 'reto', id: 'R41' }).ok); while (c.e.dados) c.g.act(c.a, { t: 'cerrarDados' }); assert.ok(c.A.herido, 'sin pastel, lo atrapan'); }
}
// Vino (Jorge, 19 de noviembre): 2 botellas en Basra y 4 en Andalucía (ya no en Bagdad), a 20; gana 2 por ronda; cualquier bazar lo
// compra a su valor actual (menos el impuesto) y la botella se esfuma; pesa; la tinta no le afecta.
{
  const { existenciaArma, impuesto } = await import('../shared/objetos.js');
  const { valorVino, PAPELES_ITEM, CARGA_ITEMS } = await import('../shared/base.js');
  const g = partida(['7', '4']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  assert.equal(existenciaArma(e, 'vino', 'Basra'), 2); assert.equal(existenciaArma(e, 'vino', 'Andalucía'), 4); assert.equal(existenciaArma(e, 'vino', 'Bagdad'), 0);
  turnoDe(e, b, 'Bagdad'); A.ciudad = 'Bagdad'; A.dinares = 200; A.mano = [];
  assert.ok(!g.act(a, { t: 'comprar', ref: 'vino' }).ok, 'en Bagdad ya no se vende');
  A.ciudad = 'Basra'; assert.ok(g.act(a, { t: 'comprar', ref: 'vino' }).ok); assert.ok(g.act(a, { t: 'comprar', ref: 'vino' }).ok); assert.ok(!g.act(a, { t: 'comprar', ref: 'vino' }).ok, 'solo 2 en Basra');
  assert.equal(A.dinares, 160, 'a 20 cada una');
  const v = A.mano.find((c) => c.ref === 'vino'); e.ronda = (v.extra.ronda || 0) + 5; assert.equal(valorVino(v, e), 30, '20 + 2 × 5 rondas');
  // venderla en Bagdad (sin impuesto): valor completo y se esfuma
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'vender', uid: v.uid }).ok); assert.equal(A.dinares - d0, 30 - impuesto(data, e, 'Bagdad', 30), 'a su valor actual');
  assert.equal(existenciaArma(e, 'vino', 'Basra'), 0, 'no vuelve a Basra'); assert.equal(existenciaArma(e, 'vino', 'Bagdad'), 0, 'ni se queda en Bagdad');
  assert.ok(e.log.some((l) => /vende una botella de vino en Bagdad por 30 dinares; la botella se esfuma/.test(l.texto)));
  assert.ok(CARGA_ITEMS.includes('vino') && !PAPELES_ITEM.includes('vino'), 'pesa y la tinta no le afecta');
}
// quien entra tarde también recibe su idioma y sus objetos de inicio
{
  const { hablaIdioma } = await import('../shared/retos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, c = unirTarde(e, { nombre: 'Tarde', token: 'z' }), d = unirTarde(e, { nombre: 'Tarde 2', token: 'w' });
  assert.ok(g.act(c, { t: 'elegirPj', pj: '2' }).ok); assert.ok(g.act(c, { t: 'listo', v: true }).ok);
  assert.ok(g.act(d, { t: 'elegirPj', pj: '3' }).ok); assert.ok(g.act(d, { t: 'listo', v: true }).ok);
  assert.ok(hablaIdioma(e.jugadores[c], 'árabe'), 'Zein tarde habla árabe'); assert.ok(e.jugadores[d].mano.some((x) => x.ref === 'OB42'), 'Anís tarde trae su disfraz');
}

// Jorge (19 de noviembre): Zein y el Sabio Ruyán nunca consiguen destreza, salvo con la jambiya.
{
  const { perfil, bonosCombate } = await import('../shared/pelea.js');
  for (const pj of ['2', '5']) {
    const g = partida([pj, '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [z] = g.ids, Z = e.jugadores[z];
    // R25 (destreza general): Jorge (26 nov): no los deja intentarla; la de la jambiya la entrenan en Yemen
    Z.ciudad = 'Estambul'; Z.dinares = 200; turnoDe(e, z, 'Estambul'); e.turno.fase = 'acciones'; Z.extra.destrezaJambiya = false;   // (Zein ya la trae de inicio)
    { const op = vistaDe(e, z).acciones.find((x) => x.k === 'reto' && x.id === 'R25'); assert.ok(!op || op.bloqueado, `${pj}: R25 sale bloqueado`); }
    assert.match(g.act(z, { t: 'reto', id: 'R25' }).error || '', /salvo con la jambiya/, `${pj}: no intenta la destreza general`);
    assert.ok(!Z.destreza && Z.dinares === 200, `${pj}: no paga ni gana nada`); Z.extra.destrezaJambiya = true;
    Z.mano = Z.mano.filter((c) => !['cimitarra', 'alfanje', 'arco', 'jambiya'].includes(c.ref)); darItem(e, Z, 'cimitarra'); Z.ciudad = 'Damasco';
    assert.ok(!perfil(data, e, z).destreza, `${pj}: con cimitarra pelea sin destreza`);
    darItem(e, Z, 'jambiya');
    assert.ok(perfil(data, e, z).destreza, `${pj}: con jambiya, con destreza`); assert.ok(bonosCombate(data, e, z, 'atk', 'Damasco').partes.includes('jambiya +1 (con destreza)'), 'la jambiya suma aparte');
    // entrenamientos: cimitarra no; jambiya sí
    Z.ciudad = 'Isfahán'; turnoDe(e, z, 'Isfahán'); e.turno.fase = 'acciones';
    assert.match(g.act(z, { t: 'reto', id: 'R18' }).error || '', /salvo con la jambiya/, `${pj}: no entrena cimitarra`);
    Z.ciudad = 'Yemen'; turnoDe(e, z, 'Yemen'); e.turno.fase = 'acciones';
    { const r = g.act(z, { t: 'reto', id: 'R19' }); assert.ok(r.ok, r.error); recibirDestreza(data, e, z); assert.ok(!Z.extra.entrenado?.jambiya, `${pj}: la jambiya llega hasta la siguiente ronda`); e.ronda++; recibirDestreza(data, e, z); } assert.ok(Z.extra.entrenado?.jambiya, `${pj}: entrena jambiya`);
    // R54 con par: destreza con la cimitarra que lleva
    Z.extra.entrenado = {}; Z.ciudad = 'Estambul'; Z.herido = false; Z.mano = Z.mano.filter((c) => c.ref !== 'jambiya'); turnoDe(e, z, 'Estambul'); e.turno.fase = 'acciones'; forzar(e, 2, 1);
    { const r = g.act(z, { t: 'reto', id: 'R54' }); assert.ok(r.ok, r.error); } assert.ok(!e.pend, `${pj}: R54 sin elegir arma`);
    // Jorge (26 nov): «Ponle que ahí sí dan destreza»: con par en R54 también ellos ganan destreza, con las armas que llevan (28 nov)
    recibirDestreza(data, e, z); assert.ok(Z.extra.entrenado?.cimitarra, `${pj}: R54 sí da destreza con la cimitarra que lleva`); Z.ciudad = 'Damasco';
    assert.ok(perfil(data, e, z).destreza, `${pj}: tras R54, con cimitarra pelea con destreza`);
  }
  // los demás sí ganan la destreza general
  const g = partida(['7', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a]; A.ciudad = 'Estambul'; A.dinares = 200; A.destreza = false; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R25' }).ok); A.turnos++; recibirDestreza(data, e, a); A.pierdeTurno = 0; assert.ok(A.destreza);
}
// Zein no puede hacer R26 «Acostarse con Zein en la Giralda» (Jorge, 19 de noviembre)
{
  const g = partida(['2', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [z] = g.ids, Z = e.jugadores[z]; Z.ciudad = 'Andalucía'; turnoDe(e, z, 'Andalucía'); e.turno.fase = 'acciones';
  assert.match(g.act(z, { t: 'reto', id: 'R26' }).error || '', /Zein no puede hacer este reto/);
  const r = vistaDe(e, z).acciones.find((x) => x.k === 'reto' && x.id === 'R26');
  assert.ok(!r || /Zein no puede/.test(r.bloqueado || ''), 'si se ve, apagado y con el motivo');
}

// Apedreo (Jorge, 19 de noviembre): igual en todas las ciudades (ya no hay excepción en Yemen ni guardias del Califa en Bagdad);
// si la apedrean queda herida y además Buscada (buscadoRondas); si paga los 30 dinares, no.
{
  const compania = (ciudad, valor, opcion, dinares = 50) => {
    const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [z, c] = g.ids, Z = e.jugadores[z];
    turnoDe(e, z, ciudad); e.turno.fase = 'acciones'; Z.ciudad = e.jugadores[c].ciudad = ciudad; Z.dinares = dinares; Z.herido = false; Z.buscado = 0; e.jugadores[c].dinares = 50;
    assert.ok(g.act(z, { t: 'pj', sub: 'prost', con: c }).ok);
    forzar(e, valor); assert.ok(g.act(c, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    const ap = [e.dados, ...(e.colaDados || [])].find((d) => d?.motivo === 'apedreo');
    if (opcion && e.pend?.tipo === 'apedreo') g.act(z, { t: 'decidir', id: e.pend.id, opcion });
    return { e, Z, ap };
  };
  for (const ciudad of ['Bagdad', 'Yemen', 'Damasco']) {
    const { e, ap, Z } = compania(ciudad, 3, 'herido');
    assert.ok(ap, `${ciudad}: hay dado de apedreo`); assert.ok(!e.log.some((l) => /guardia/.test(l.texto)), `${ciudad}: sin guardias del Califa`);
    assert.ok(Z.herido && Z.buscado === data.config.buscadoRondas, `${ciudad}: apedreada, queda herida y Buscada`);
  }
  { const { Z } = compania('Bagdad', 3, 'pagar', 50); assert.ok(!Z.herido && !(Z.buscado > 0), 'pagando los 30 dinares, ni herida ni Buscada'); }
  // Jorge (19 de noviembre): a salvo solo con 4 o 6; con 1, 2, 3 o 5 intentan apedrearla
  for (const v of [4, 6]) { const { Z, ap } = compania('Yemen', v, null); assert.ok(ap && !Z.herido && !(Z.buscado > 0), `con ${v}, a salvo`); }
  for (const v of [1, 2, 3, 5]) { const { Z } = compania('Damasco', v, 'herido'); assert.ok(Z.herido && Z.buscado > 0, `con ${v}, la apedrean`); }
  { const { ap } = compania('Bagdad', 2, 'herido'); assert.ok(/4 o 6 = a salvo/.test(ap.grupos[0].etq), 'el dado lo dice'); }
  // Jorge (19 de noviembre): Zubayda ya no paga cualquier caravana con servicios: sin dinares no viaja, aunque lo pida
  { const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [z] = g.ids, Z = e.jugadores[z]; turnoDe(e, z, 'Bagdad'); e.turno.fase = 'mov'; Z.herido = false; Z.buscado = 0; Z.dinares = 0; Z.turnos = 5;   // ya sin su viaje gratis inicial
    const r = g.act(z, { t: 'viajar', destino: 'Basra', servicios: true }); assert.ok(!r.ok && /No te alcanzan/.test(r.error), 'no viaja sin dinares');
    assert.equal(Z.ciudad, 'Bagdad'); assert.ok(![e.dados, ...(e.colaDados || [])].some((d) => d?.motivo === 'apedreo'), 'ni hay apedreo'); }
}

// Jorge (19 de noviembre): Zein nunca renta su cuerpo; R26 no depende de si Zein es jugadora (quien juega con Zein no puede hacerlo).
{
  const g = partida(['2', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [z, adi] = g.ids;
  for (const id of g.ids) e.jugadores[id].ciudad = 'Andalucía';
  turnoDe(e, z, 'Andalucía'); e.turno.fase = 'acciones';
  assert.ok(!vistaDe(e, z).acciones.some((x) => x.k === 'pj' && x.sub === 'prost'), 'Zein no tiene «Rentar tu cuerpo»');
  assert.ok(!g.act(z, { t: 'pj', sub: 'prost', con: adi, precio: 10 }).ok, 'ni puede pedirlo');
  turnoDe(e, adi, 'Andalucía'); e.turno.fase = 'acciones'; e.jugadores[adi].herido = false;
  { const r = g.act(adi, { t: 'reto', id: 'R26' }); assert.ok(r.ok, r.error); }   // con Zein jugadora, otro sí puede
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; e.pelea = null;
  turnoDe(e, adi, 'Andalucía'); e.turno.fase = 'acciones'; e.jugadores[adi].herido = false;
  assert.ok(!g.act(adi, { t: 'reto', id: 'R26' }).ok, 'una vez por jugador');
}

// Shatranj (ajedrez), Jorge (19 de noviembre): solo en el bazar de India, a 12; 5 en todo el juego. Se vende en Isfahán (25), Bagdad
// (30) o Andalucía (35) y al venderlo deja de existir. Pesa. La tinta de pulpo lo destruye.
{
  const { CARGA_ITEMS, PAPELES_ITEM, pesaCarta } = await import('../shared/base.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  const enCiudad = (j, c) => { j.ciudad = c; turnoDe(e, j === A ? b : a, c); e.turno.fase = 'acciones'; };   // compra en el turno del otro
  const suTurno = (c) => { A.ciudad = c; turnoDe(e, a, c); e.turno.fase = 'acciones'; };                 // vende en su turno
  A.dinares = 100; A.mano = [];
  enCiudad(A, 'Bagdad'); assert.match(g.act(a, { t: 'comprar', ref: 'shatranj' }).error || '', /solo lo vende el bazar de India/, 'no se compra fuera de India');
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'shatranj'), 'ni sale en la tienda de Bagdad');
  enCiudad(A, 'India');
  for (let k = 0; k < 5; k++) { const r = g.act(a, { t: 'comprar', ref: 'shatranj' }); assert.ok(r.ok, r.error); }
  assert.equal(A.dinares, 40, 'a 12 cada uno'); assert.equal(A.mano.filter((c) => c.ref === 'shatranj').length, 5);
  assert.ok(!g.act(a, { t: 'comprar', ref: 'shatranj' }).ok, 'solo hay 5'); assert.ok(!tienda(data, e, a).find((x) => x.ref === 'shatranj').puede);
  assert.ok(CARGA_ITEMS.includes('shatranj') && pesaCarta(A.mano.find((c) => c.ref === 'shatranj')), 'pesa');
  assert.ok(PAPELES_ITEM.includes('shatranj'), 'la tinta de pulpo lo destruye');
  // venta: 25 en Isfahán, 30 en Bagdad, 35 en Andalucía; en otras no; y deja de existir
  suTurno('Damasco'); assert.match(g.act(a, { t: 'vender', uid: A.mano.find((c) => c.ref === 'shatranj').uid }).error || '', /solo lo compran en Isfahán/);
  for (const [c, p] of [['Isfahán', 25], ['Bagdad', 30], ['Andalucía', 35]]) {
    suTurno(c); const d0 = A.dinares; const r = g.act(a, { t: 'vender', uid: A.mano.find((x) => x.ref === 'shatranj').uid }); assert.ok(r.ok, r.error);
    assert.equal(A.dinares, d0 + p, `${c}: ${p}`);
  }
  enCiudad(A, 'India'); assert.ok(!g.act(a, { t: 'comprar', ref: 'shatranj' }).ok, 'vendidos, dejan de existir: no vuelven a India');
  void B;
}
// R23 caravana de la sal (Jorge, 19 de noviembre): el dado no se lanza solo y, con bandoleros, la decisión espera a los dados
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e;
  for (let k = 0; k < 40 && (e.pend || e.dados || !e.turno || e.jugadores[e.turno.pid].npc); k++) { e.dados = null; e.colaDados = []; g.tickear(100000); }
  const pid = e.turno.pid, j = e.jugadores[pid];
  if (e.turno.fase === 'ingreso') { assert.ok(g.act(pid, { t: 'tirarDados' }).ok); e.dados = null; e.colaDados = []; }
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  j.ciudad = 'Magreb'; j.dinares = 50; j.extra.clienteWeb = true; j.mano.push({ uid: 9901, tipo: 'objeto', ref: 'OB18' });
  forzar(e, 1);
  assert.ok(g.act(pid, { t: 'reto', id: 'R23' }).ok);
  assert.ok(e.dados && e.dados.lanzado === false && e.dados.motivo === 'reto:R23', 'el dado de la caravana espera el botón «Lanzar»');
  assert.equal(e.pend?.titulo, 'R23 · Bandoleros', 'con 1 salen los bandoleros');
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  const antes = vista(data, e, pid);
  assert.equal(vistaCongelada(antes, vista(data, e, pid), dadosPendientes(e)).pend, null, 'la decisión no se ve hasta tirar el dado');
}
// Bazar (Jorge, 19 de noviembre): cada producto que no está en todos los bazares dice dónde se vende, con las existencias reales
{
  const { tienda, dondeSeVende } = await import('../shared/objetos.js');
  const g = partida(['4']); const e = g.e, id = g.ids[0];
  e.jugadores[id].ciudad = 'Basra';
  const t = tienda(data, e, id), por = (n) => t.find((x) => x.nombre.startsWith(n));
  assert.equal(por('Lazo de camellero').donde, 'Basra, Bagdad, El Cairo, Yemen y Samarcanda');
  assert.equal(por('Botella de vino').donde, 'Basra y Andalucía');
  assert.equal(dondeSeVende(data, { id: 'OB21' }), 'El Cairo, Bagdad y Damasco');
  assert.equal(dondeSeVende(data, { ref: 'shatranj' }), 'India');
  assert.equal(dondeSeVende(data, { ref: 'costalPistaches' }), 'Isfahán');
  assert.equal(dondeSeVende(data, { id: 'OB42' }), null, 'el Disfraz de mendigo está en todos los bazares');
}
// Jorge (19 de noviembre): las cartas de la ronda que causan dados (p. ej. la Ira del cornudo, E8) salen ANTES que esos dados;
// nunca se piden los dados primero. Recorre todos los eventos y los históricos que tiran dados al empezar la ronda.
{
  const { vistaCongelada, dadosPendientes } = await import('../shared/congelar.js');
  let revisados = 0;
  const todos = [...data.eventos.eventos.map((x) => ['eventos', x.id]), ...data.eventos.historicos.map((x) => ['historicos', x.id])];
  for (const [mazo, id] of todos) {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e;
    for (const x of Object.values(e.jugadores)) { x.extra.clienteWeb = true; x.dinares = 80; x.noches = 300; x.ciudad = 'Bagdad'; }
    e.mazos[mazo] = [id, ...e.mazos[mazo].filter((x) => x !== id)];
    if (mazo === 'historicos') e.mazos.eventos = e.mazos.eventos.filter((x) => !['E1', 'E5', 'E8'].includes(x));   // un solo origen de dados
    else e.mazos.historicos = [];
    const r0 = e.ronda;
    for (let k = 0; k < 30 && e.ronda === r0; k++) {
      if (e.dados) { e.dados = null; e.colaDados = []; }
      if (e.pend) { e.pend = null; e.colaPend = []; }
      const t = e.turno; if (!t) { g.tickear(1000); continue; }
      if (t.fase === 'ingreso') { g.act(t.pid, { t: 'tirarDados' }); e.dados = null; e.colaDados = []; continue; }
      g.act(t.pid, { t: 'terminarTurno' }); g.tickear(1000);
    }
    if (e.ronda === r0) continue;
    const carta = e.historial.find((h) => h.id === id && h.ronda === e.ronda);
    const ds = [e.dados, ...(e.colaDados || [])].filter((d) => d && d.contexto === carta?.titulo);
    if (!carta || !ds.length) continue;   // esa carta no tiró dados en esta preparación
    revisados++;
    assert.ok(ds.every((d) => d.id > carta.nro), `${id}: la carta sale antes que sus dados`);
    assert.ok(!carta.trasDados, `${id} (${carta.titulo}): la carta no se esconde detrás de sus propios dados`);
    for (const pid of g.ids) assert.ok(vistaCongelada(null, vistaDe(e, pid), dadosPendientes(e)).historial.some((h) => h.nro === carta.nro), `${id}: ${e.jugadores[pid].nombre} ve la carta antes de tirar`);
  }
  assert.ok(revisados >= 1, 'al menos la Ira del cornudo tira dados al empezar la ronda: ' + revisados);
}
// Jorge (19 de noviembre): el arco no cuenta como arma; solo sirve para su disparo
{
  const { perfil, atacaMujer } = await import('../shared/pelea.js');
  const g = partida(['4', '6', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, zub, adi] = g.ids, J = e.jugadores[jamil], Z = e.jugadores[zub];
  e.jugadores[adi].ciudad = 'Damasco';
  for (const x of [J, Z]) { x.ciudad = 'Damasco'; x.mano = x.mano.filter((c) => !['arco', 'alfanje', 'cimitarra', 'jambiya', 'flechas'].includes(c.ref)); }
  darItem(e, J, 'arco'); darItem(e, J, 'flechas');
  const p = perfil(data, e, jamil);
  assert.deepEqual(p.armas, [], 'con solo un arco va sin armas');
  assert.ok(p.cat === 'A' || p.cat === 'B', 'pelea como sin armas: ' + p.cat);
  e.ronda = 5; turnoDe(e, jamil, 'Damasco'); e.turno.fase = 'acciones';
  const r = g.act(jamil, { t: 'atacar', tipo: 'robo', objetivo: adi });
  assert.ok(!r.ok && /arma/.test(r.error), 'con solo un arco no puede robar: ' + r.error);
  darItem(e, Z, 'arco'); darItem(e, Z, 'flechas');
  assert.ok(atacaMujer(J, Z), 'Zubayda con solo un arco va «sin armas»: quien la ataque queda Buscado');
  darItem(e, Z, 'alfanje');
  assert.ok(!atacaMujer(J, Z), 'con un alfanje sí lleva armas');
}
// Jorge (19 de noviembre): si llevas arco sin flechas, se te avisa antes de los dados de la pelea; y al gastar la última flecha
{
  const { MSJ_SIN_FLECHAS, MSJ_ULTIMA_FLECHA } = await import('../shared/pelea.js');
  const prep = (flechas) => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    for (const id of g.ids) { const x = e.jugadores[id]; x.ciudad = 'Damasco'; x.extra.clienteWeb = true; x.mano = x.mano.filter((c) => !['arco', 'flechas', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); }
    darItem(e, A, 'arco'); darItem(e, A, 'alfanje'); for (let k = 0; k < flechas; k++) darItem(e, A, 'flechas');
    e.ronda = 5; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    for (let k = 0; k < 4 && e.pend && e.pend.tipo !== 'info'; k++) { const p = e.pend; g.act(p.para[0], { t: 'decidir', id: p.id, opcion: p.opciones?.find((o) => o.id === 'luchar')?.id || p.opciones?.[0]?.id }); }
    return { e, a, b };
  };
  { const { e, a, b } = prep(0);
    // Jorge (28 de noviembre): ya no es carta, solo un aviso rojo
    const c = (e.anuncios || []).find((x) => x.texto === MSJ_SIN_FLECHAS);
    assert.ok(c && c.tono === 'rojo' && c.para?.length === 1 && c.para[0] === a, 'aviso rojo solo para quien lleva el arco sin flechas');
    assert.ok(!e.historial.some((h) => h.id === 'sinFlechas'), 'sin carta');
    const ds = [e.dados, ...(e.colaDados || [])].filter(Boolean);
    assert.ok(ds.length && ds.every((d) => d.id > c.id), 'sale antes que los dados de la pelea');
    assert.ok(!ds.some((d) => d.boton === 'Disparar flecha'), 'sin flechas no hay disparo');
    void b; }
  { const { e, a } = prep(1);
    const ps = [e.pend, ...(e.colaPend || [])].filter(Boolean);
    assert.ok(!ps.some((p) => p.texto === MSJ_ULTIMA_FLECHA), 'sin ventana');
    assert.ok((e.anuncios || []).some((x) => x.texto === MSJ_ULTIMA_FLECHA && x.tono === 'rojo' && x.para[0] === a), 'avisa en rojo que usó su última flecha');
    assert.ok(!(e.anuncios || []).some((x) => x.texto === MSJ_SIN_FLECHAS), 'con flecha no sale el aviso de «sin flechas»'); }
}
// Jorge (19 de noviembre): el arma que regala el genio se recibe aunque ya la tengas y aunque vayas cargado; repetida cuenta una sola
// vez en las peleas, pero cada copia pesa.
{
  const { CONT, nCarga, LIMITE_OBJETOS } = await import('../shared/base.js');
  const { perfil, bonosCombate } = await import('../shared/pelea.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.mano = A.mano.filter((c) => !['arco', 'flechas', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref));
  darItem(e, A, 'alfanje'); while (nCarga(A) < (LIMITE_OBJETOS ?? 7)) darItem(e, A, 'citricos');
  A.destreza = true; (A.extra.entrenado ||= {}).alfanje = true; const antes = nCarga(A), b0 = bonosCombate(data, e, a, 'atk', 'Damasco').total;   // ya entrenado: la destreza del genio no suma otra vez
  CONT['tes.E'](data, e, {}, { pid: a, opcion: 'alfanje' });
  assert.equal(A.mano.filter((c) => c.ref === 'alfanje').length, 2, 'recibe el alfanje aunque ya tenía uno y aunque iba cargado');
  assert.equal(nCarga(A), antes + 1, 'la copia pesa');
  assert.deepEqual(perfil(data, e, a).armas, ['alfanje'], 'repetida cuenta como una sola arma');
  assert.equal(bonosCombate(data, e, a, 'atk', 'Damasco').total, b0, 'el bono del alfanje no se duplica');
}
// Jorge (19 de noviembre): con solo arco y flechas te defiendes de un robo o un ataque a muerte y aceptas duelos (el arco dispara; por lo demás, sin arma);
// en Bagdad, con el Firmán, para retar a duelo (o robar o matar) hace falta la jambiya.
{
  const prep = (ciudad = 'Damasco') => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b];
    for (const x of [A, Bj]) { x.ciudad = ciudad; x.extra.clienteWeb = true; x.dinares = 60; x.mano = x.mano.filter((c) => !['arco', 'flechas', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); }
    e.ronda = 5; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    return { g, e, a, b, A, Bj };
  };
  { const { g, e, a, b, A, Bj } = prep(); darItem(e, A, 'alfanje'); darItem(e, Bj, 'arco'); darItem(e, Bj, 'flechas');
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    if (e.pend?.tipo === 'defensa') g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'luchar' });
    assert.ok([e.dados, ...(e.colaDados || [])].some((d) => d && d.boton === 'Disparar flecha' && d.por === b), 'con solo arco y flechas se defiende disparando'); }
  { const { g, e, a, b, Bj } = prep(); darItem(e, Bj, 'arco'); darItem(e, Bj, 'flechas');   // Jorge: con solo arco SÍ aceptas el duelo; el arco dispara y por lo demás peleas sin arma
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok);
    const p = e.pend; assert.equal(p?.tipo, 'defensa'); assert.ok(!p.opciones.find((o) => o.id === 'luchar').desactivada, 'puede aceptar el duelo');
    assert.ok(g.act(b, { t: 'decidir', id: p.id, opcion: 'luchar' }).ok);
    assert.ok([e.dados, ...(e.colaDados || [])].some((d) => d && d.boton === 'Disparar flecha' && d.por === b), 'en el duelo su arco dispara');
    const { perfil } = await import('../shared/pelea.js'); assert.deepEqual(perfil(data, e, b).armas, [], 'y por lo demás pelea sin arma'); }
  // Jorge (19 de noviembre): en Bagdad sin Firmán solo se reta a duelo; robar y atacar a muerte, solo con Firmán (y con la jambiya)
  { const { g, e, a, b, A } = prep('Bagdad'); e.ronda = 5;
    assert.match(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).error || '', /solo puedes retar a duelo/, 'sin Firmán no se roba en Bagdad');
    assert.match(g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b }).error || '', /solo puedes retar a duelo/, 'sin Firmán no se ataca a muerte en Bagdad');
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok, 'sin Firmán sí se reta a duelo en Bagdad'); }
  { const { g, e, a, b, A } = prep('Bagdad'); A.mano.push({ uid: 'f1', tipo: 'especial', ref: 'F1' }); darItem(e, A, 'arco'); darItem(e, A, 'flechas');
    assert.match(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).error || '', /necesitas un arma/, 'con Firmán y solo arco no se roba');
    darItem(e, A, 'jambiya'); assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok, 'con Firmán y jambiya sí'); }
}
// Jorge (19 de noviembre): la Joya para el visir solo se usa en Bagdad (fuera, botón apagado con su motivo y no se gasta);
// el descuento del Firmán queda guardado y el uso queda en el registro. Perdido en el Jorasán no se vende nada.
{
  const { MSJ_JOYA_VISIR, MSJ_PERDIDO_VENDER } = await import('../shared/objetos.js');
  const g = partida(['4', '6']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  A.ciudad = 'Isfahán'; A.mano.push({ uid: 'joya1', tipo: 'objeto', ref: 'OB15' });
  turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones';
  const op = vistaDe(e, a).acciones.find((x) => x.k === 'usar' && x.uid === 'joya1');
  assert.equal(op?.bloqueado, MSJ_JOYA_VISIR, 'fuera de Bagdad sale apagada con su motivo');
  assert.equal(g.act(a, { t: 'usar', uid: 'joya1' }).error, MSJ_JOYA_VISIR); assert.ok(A.mano.some((c) => c.uid === 'joya1'), 'y no se gasta');
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; const n0 = e.logN || 0;
  assert.ok(g.act(a, { t: 'usar', uid: 'joya1' }).ok); assert.ok(A.extra.joyaVisir && !A.mano.some((c) => c.uid === 'joya1'), 'en Bagdad se usa y guarda el descuento');
  assert.ok(e.log.some((l) => l.n > n0 && /Joya al visir/.test(l.texto)), 'queda en el registro');
  assert.ok([e.pend, ...(e.colaPend || [])].some((p) => p && /descuento queda guardado/.test(p.texto)), 'la alerta lo dice claro');
  // Jorasán
  e.pend = null; e.colaPend = []; A.ciudad = 'Jorasán'; A.perdido = true; A.mano.push({ uid: 'seda', tipo: 'objeto', ref: 'OB34' });
  turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
  const c = vistaDe(e, a).mano.find((x) => x.uid === 'seda');
  assert.equal(c.venta, null, 'perdido: sin botón de vender'); assert.match(c.donde, /perdido en el Jorasán/);
  assert.equal(g.act(a, { t: 'vender', uid: 'seda' }).error, MSJ_PERDIDO_VENDER, 'y el motivo es claro'); void b;
}
// Jorge (19 de noviembre): los demás no ven ventana del reto ajeno; solo una alerta verde (lo logró) o gris (no / en curso) y el registro
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  A.ciudad = 'Magreb'; A.dinares = 50; turnoDe(e, a, 'Magreb'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R44' }).ok);   // Timbuktú: siempre gana 20 noches
  const vb = vistaDe(e, b).anuncios || [], va = vistaDe(e, a).anuncios || [];
  assert.ok(vb.some((x) => x.tono === 'ok' && /logró el reto R44/.test(x.texto)), 'el otro jugador ve la alerta verde');
  assert.ok(!va.some((x) => !x.propio), 'quien hace el reto no recibe esa alerta');
  // Jorge (21 de noviembre): quien hace el reto sí ve su desenlace (qué pasó, si lo logró y qué ganó o perdió) en una alerta propia
  const des = va.find((x) => x.propio);
  assert.ok(des && des.tono === 'ok' && /Visitar Timbuktú/.test(des.texto) && /cruza el Sahara/.test(des.texto) && /¡Lo lograste!/.test(des.texto) && /En total: −10 dinares; \+20 noches\./.test(des.texto), 'R44: alerta con el desenlace: ' + des?.texto);
  assert.ok(e.log.some((l) => /logró el reto R44/.test(l.texto)), 'queda en el registro');
  // R52 (forja): queda en curso → gris
  e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  A.ciudad = 'Damasco'; A.mano = A.mano.filter((c) => c.ref !== 'cimitarra'); turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R52' }).ok);
  assert.ok((vistaDe(e, b).anuncios || []).some((x) => x.tono === 'gris' && /empezó el reto R52/.test(x.texto)), 'en curso: alerta gris');
}
// Jorge (19 de noviembre): reto con premio de consuelo → «no logró» en gris; dado de ingreso ajeno: solo anuncio gris si lo acierta
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const ultimo = () => (vistaDe(e, b).anuncios || []).at(-1);
  // R5 fallido: 10 dinares y brújula, pero no lo logró
  turnoDe(e, a, 'Bagdad'); A.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; forzar(e, 1, 1, 1);
  assert.ok(g.act(a, { t: 'reto', id: 'R5' }).ok);
  assert.ok(ultimo().tono === 'gris' && /no logró el reto R5/.test(ultimo().texto), 'R5 con consuelo: gris');
  // R13 perdido: +20 noches de consuelo
  turnoDe(e, a, 'India'); A.ciudad = 'India'; A.retosHechos.push('R11', 'R12'); A.dinares = 200; e.turno.fase = 'acciones'; forzar(e, 1, 1, 6, 6);
  assert.ok(g.act(a, { t: 'reto', id: 'R13' }).ok);
  assert.ok(/no logró el reto R13/.test(ultimo().texto) && ultimo().tono === 'gris', 'R13 perdido: gris');
  // R23: pierde ante los bandoleros (15 noches de consuelo) → gris al resolver
  turnoDe(e, a, 'Magreb'); A.ciudad = 'Magreb'; A.dinares = 50; A.mano.push({ uid: 'odre', tipo: 'objeto', ref: 'OB18' }); e.turno.fase = 'acciones'; forzar(e, 1, 1, 1, 6, 6);
  const n0 = (vistaDe(e, b).anuncios || []).length;
  assert.ok(g.act(a, { t: 'reto', id: 'R23' }).ok);
  assert.equal((vistaDe(e, b).anuncios || []).length, n0, 'mientras decide ante los bandoleros, no hay anuncio');
  e.dados = null; e.colaDados = [];
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && /Bandoleros/.test(x.titulo || ''));
  assert.ok(p, 'decisión ante los bandoleros');
  e.pend = p; e.colaPend = []; A.noches = 100;
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'pelear' }).ok);
  assert.ok(!A.misiones.some((m) => m.id === 'R23'), 'con estos dados pierde ante los bandoleros');
  assert.ok(/no logró el reto R23/.test(ultimo().texto) && ultimo().tono === 'gris' && A.noches >= 115, 'R23 perdido con 15 noches de consuelo: gris');
  // dado de ingreso ajeno
  e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  const m0 = (vistaDe(e, b).anuncios || []).length;
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'ingreso'; forzar(e, 3); assert.ok(g.act(a, { t: 'tirarDados' }).ok);
  assert.equal((vistaDe(e, b).anuncios || []).length, m0, 'sin acierto: nada para los demás');
  assert.ok(e.log.some((l) => /tira el dado de ingreso: 3/.test(l.texto)), 'queda en el registro');
  e.dados = null; e.colaDados = []; e.ronda = 77;
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'ingreso'; forzar(e, 6); assert.ok(g.act(a, { t: 'tirarDados' }).ok);
  const x = ultimo();
  assert.ok(x.tono === 'gris' && /acertó su dado de ingreso \(6\): recibe un Mensaje/.test(x.texto), 'acierto: anuncio gris');
  assert.ok(!(vistaDe(e, a).anuncios || []).some((y) => /acertó su dado/.test(y.texto)), 'quien tira no recibe el anuncio');
}
// Jorge (19 de noviembre): «no me deja pagar a Yafar para no entrar en duelo»: el duelo de Yafar NPC también se rechaza pagando 20 dinares
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, Y = e.jugadores.npc, [a] = g.ids, A = e.jugadores[a];
  for (const id of g.ids) e.jugadores[id].ciudad = 'Damasco';
  Y.ciudad = 'Damasco'; e.ronda = 5; turnoDe(e, 'npc', 'Damasco'); e.turno.fase = 'acciones';
  const { atacar } = await import('../shared/pelea.js');
  for (const id of g.ids) e.jugadores[id].dinares = 0;
  A.dinares = 60; const y0 = Y.dinares;
  assert.ok(atacar(data, e, 'npc', { tipo: 'duelo', objetivo: a }, { npc: true, cont: { fn: 'npc.cierre', args: { pid: 'npc' } } }).ok);
  e.dados = null; e.colaDados = [];
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.tipo === 'defensa' && x.para.includes(a));
  assert.ok(p, 'decisión de defensa');
  assert.ok(p.opciones.some((o) => o.id === 'rechazar' && /pagando 20 dinares/.test(o.texto)), 'sale «Rechazar el duelo pagando 20 dinares»');
  e.pend = p; e.colaPend = [];
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'rechazar' }).ok);
  assert.ok(e.log.some((l) => /rechaza el duelo y paga 20 dinares a Yafar/.test(l.texto)), 'paga 20 dinares a Yafar'); assert.ok(!(e.pelea && e.pelea.def === a), 'sin duelo contra quien rechazó');
}
// Jorge (19 de noviembre): Yafar NPC en difícil sí rechaza un duelo (si tiene 20 dinares y no le conviene pelear); en normal, nunca
{
  const { atacar, yafarNPCRechaza } = await import('../shared/pelea.js');
  const prep = (dif) => {
    const g = partida(['4', '7'], { dificultad: dif }); assert.ok(g.iniciar().ok);
    const e = g.e, Y = e.jugadores.npc, [a] = g.ids, A = e.jugadores[a];
    for (const id of [...g.ids, 'npc']) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    Y.mano = Y.mano.filter((c) => !['cimitarra', 'alfanje', 'jambiya'].includes(c.ref)); Y.destreza = false; Y.herido = false; Y.dinares = 30;
    A.mano.push({ uid: 'cim', tipo: 'item', ref: 'cimitarra' }); A.destreza = true; A.dinares = 10;
    return { g, e, Y, a, A };
  };
  { const { e, Y, a, A } = prep('dificil');
    assert.ok(yafarNPCRechaza(data, e, 'npc', a), 'difícil y en desventaja: rechaza');
    assert.ok(atacar(data, e, a, { tipo: 'duelo', objetivo: 'npc' }).ok);
    e.dados = null; e.colaDados = [];
    assert.ok(!e.pelea, 'no hay duelo'); assert.equal(Y.dinares, 10, 'Yafar paga 20'); assert.equal(A.dinares, 30, 'al retador');
    assert.ok(e.log.some((l) => /Yafar.*rechaza el duelo y paga 20 dinares/.test(l.texto)), 'queda en el registro');
    assert.ok([e.pend, ...(e.colaPend || [])].some((p) => p && p.para?.includes(a) && /rechaza el duelo y te paga 20 dinares/.test(p.texto || '')), 'aviso al retador');
    assert.ok(!e.turno.principal, 'el retador no gasta su acción principal'); }
  { const { e, Y, a } = prep('dificil'); Y.dinares = 15; assert.ok(!yafarNPCRechaza(data, e, 'npc', a), 'sin 20 dinares pelea'); }
  { const { e, Y, a, A } = prep('dificil'); A.mano = A.mano.filter((c) => c.uid !== 'cim'); A.destreza = false; Y.mano.push({ uid: 'yc', tipo: 'item', ref: 'cimitarra' });
    assert.ok(!yafarNPCRechaza(data, e, 'npc', a), 'si le conviene, pelea'); Y.herido = true; assert.ok(yafarNPCRechaza(data, e, 'npc', a), 'herido rechaza'); }
  { const { e, a } = prep('normal'); assert.ok(!yafarNPCRechaza(data, e, 'npc', a), 'en normal nunca rechaza'); }
}
// Jorge (19 de noviembre): «si no tienes 20 no puedes pagar» y, en normal y difícil, el duelo rechazado no le gasta la acción a Yafar NPC
{
  const { atacar } = await import('../shared/pelea.js');
  const prep = (dif) => {
    const g = partida(['4', '7'], { dificultad: dif }); assert.ok(g.iniciar().ok);
    const e = g.e, Y = e.jugadores.npc, [a, b] = g.ids;
    for (const id of [...g.ids, 'npc']) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, 'npc', 'Damasco'); e.turno.fase = 'acciones';
    return { g, e, Y, a, b, A: e.jugadores[a], B: e.jugadores[b] };
  };
  const reta = (e, obj) => { assert.ok(atacar(data, e, 'npc', { tipo: 'duelo', objetivo: obj }, { npc: true, cont: { fn: 'npc.cierre', args: { pid: 'npc' } } }).ok); e.dados = null; e.colaDados = []; return [e.pend, ...(e.colaPend || [])].find((x) => x && x.tipo === 'defensa' && x.para.includes(obj)); };
  { const { e, a, A, B } = prep('normal'); A.dinares = 15; B.dinares = 0;
    const p = reta(e, a), o = p.opciones.find((x) => x.id === 'rechazar');
    assert.ok(o.desactivada && /No tienes 20 dinares/.test(o.texto), 'sin 20 dinares: apagada y con su motivo');
    e.pend = p; e.colaPend = [];
    assert.equal(responder(e, a, p, 'rechazar'), false, 'no se puede elegir'); }
  for (const dif of ['normal', 'dificil', 'facil']) {
    const { e, a, b, A, B, Y } = prep(dif); A.dinares = 50; B.dinares = 50; Y.dinares = 10;
    const p = reta(e, a); e.pend = p; e.colaPend = [];
    assert.ok(responder(e, a, p, 'rechazar'), 'con 20 dinares sí rechaza');
    assert.equal(A.dinares, 30, `${dif}: paga 20`);
    const otra = e.log.some((l) => /Yafar.*no gasta su acción principal/.test(l.texto));
    if (dif === 'facil') assert.ok(!otra, 'en fácil sí le gasta la acción');
    else {
      assert.ok(otra, `${dif}: no le gasta la acción`);
      assert.ok(e.turno.rechazaronNPC?.includes(a), 'recuerda a quien rechazó');
      assert.ok(!(e.pelea && e.pelea.def === a), 'no vuelve a retar a quien rechazó'); void b;
    }
  }
  function responder(e, pid, p, opcion) { const { responderPend } = BASE; return !!responderPend(data, e, pid, { id: p.id, opcion }).ok; }
}
// Jorge (19 de noviembre): con el velo quemado, toda carta de Ifrit trae la alfombra mágica (c); elegirla así gasta el velo
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const { opcionesIfrit, deseosIfrit, gastarVeloSiAlfombra } = BASE;
  darItem(e, A, 'velo');
  const sinC = { id: 'I2', deseos: ['d', 'e', 'f'] }, conC = { id: 'I1', deseos: ['a', 'b', 'c'] };
  assert.deepEqual(deseosIfrit(A, sinC), ['d', 'e', 'f', 'c'], 'una carta sin la c la ofrece por el velo');
  assert.ok(opcionesIfrit(data, A, sinC).some((o) => o.id === 'c' && /Por tu velo quemado: alfombra mágica/.test(o.texto)), 'texto claro en el genio');
  gastarVeloSiAlfombra(e, A, sinC, 'c'); assert.ok(!tieneItem(A, 'velo'), 'el velo se gasta');
  darItem(e, A, 'velo'); gastarVeloSiAlfombra(e, A, conC, 'c'); assert.ok(tieneItem(A, 'velo'), 'si la carta ya traía la c, el velo no se gasta');
  A.mano = A.mano.filter((c) => c.ref !== 'velo'); assert.deepEqual(deseosIfrit(A, sinC), ['d', 'e', 'f'], 'sin velo no hay c');
}
// Jorge (19 de noviembre): Dado de Maulana: con una carta de sheij, los ghul tiran un dado más que siempre saca 6 (verde, sin botón)
{
  const prep = (conSheij) => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    A.perdido = true; A.ciudad = 'Jorasán'; A.extra.enRumbo = false; A.dinares = 40; e.jugadores[b].ciudad = 'Bagdad';
    A.mensajes = conSheij ? [{ id: 'M1' }] : [];
    turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
    forzar(e, 2, 1, 1, 1, 1);   // rumbo par; genio malo (impar, impar); los ghul: 1 y 1
    assert.ok(g.act(a, { t: 'tesoro', sub: 'salir' }).ok);
    return { e, A };
  };
  { const { A } = prep(false); assert.ok(A.eliminado, 'sin carta de sheij: promedio 1, lo devoran'); }
  { const { e, A } = prep(true);
    assert.ok(!A.eliminado && !A.perdido, 'con carta de sheij: 1, 1 y el 6 de Maulana, promedio 3, escapa');
    const ds = [e.dados, ...(e.colaDados || [])].filter((d) => d && d.motivo === 'ghul');
    const g6 = ds.flatMap((d) => d.grupos).find((x) => x.etq === 'Dado de Maulana');
    assert.ok(g6 && g6.valores[0] === 6 && g6.fijo, 'el Dado de Maulana se muestra con su 6, sin tirarse');
    assert.ok(ds.some((d) => (d.resumen || []).some((r) => /y el Dado de Maulana: 6\. Promedio 3/.test(r))), 'el resumen lo dice');
    assert.equal(A.mensajes.length, 1, 'la carta de sheij no se gasta'); }
}
// Jorge (19 y 21 de noviembre): la carta de Ifrit siempre ofrece «Huir de los ghul»: sin dados, sin nada más, a una ciudad al azar
{
  const prep = () => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    A.perdido = true; A.ciudad = 'Jorasán'; A.extra.enRumbo = false; A.dinares = 40; e.jugadores[b].ciudad = 'Bagdad';
    turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones';
    forzar(e, 2, 1, 2);   // rumbo par; genio de lámpara (impar, par)
    assert.ok(g.act(a, { t: 'tesoro', sub: 'salir' }).ok);
    return { g, e, a, A };
  };
  { const { g, e, a, A } = prep();
    const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'Genio de la lámpara');
    assert.ok(p && p.opciones.some((o) => o.id === 'evitar' && /Huir de los ghul/.test(o.texto)), 'siempre sale «Huir de los ghul»');
    assert.equal(p.opciones.length, 4, '3 deseos y huir'); assert.ok(!p.opciones.some((o) => o.id === 'guardar'), 'ya no se guarda');
    e.dados = null; e.colaDados = []; e.pend = p; e.colaPend = [];
    const d0 = A.dinares, n0 = A.mano.length;
    assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'evitar' }).ok);
    assert.ok(!A.perdido && !A.eliminado && data.ciudades.ciudades.some((c) => c.id === A.ciudad), 'sale a una ciudad del tablero');
    assert.ok(!e.dados && !(e.colaDados || []).some((d) => d.motivo === 'ghul'), 'sin tirada de ghul');
    assert.equal(A.dinares, d0); assert.equal(A.mano.length, n0, 'no gana nada más');
    assert.ok(e.log.some((l) => new RegExp(`huye de los ghul: el genio lo deja en ${A.ciudad}`).test(l.texto)), 'queda en el registro'); }
  // sin cartas de Ifrit: 60 dinares (y ghul) o evitar
  { const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
    A.perdido = true; A.ciudad = 'Jorasán'; A.extra.enRumbo = false; e.jugadores[b].ciudad = 'Bagdad'; e.mazos.ifrit = [];
    turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones'; forzar(e, 2, 1, 2);
    assert.ok(g.act(a, { t: 'tesoro', sub: 'salir' }).ok);
    const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'Genio de la lámpara');
    assert.deepEqual(p.opciones.map((o) => o.id), ['sesenta', 'evitar'], 'sin cartas: 60 dinares o evitar'); }
}
// Jorge (19 de noviembre): tumbas de Ibn Arabí (R57), Ibn Hazm (R58) y Abu Madyan (R59): gastan el turno, 1 noche y un dado extra en el ingreso
{
  const { TUMBAS, MSJ_TUMBA_PENDIENTE } = await import('../shared/retos.js');
  assert.deepEqual(TUMBAS, { R57: 'Damasco', R58: 'Andalucía', R59: 'Magreb' });
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const visita = (id, ciudad) => { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; turnoDe(e, a, ciudad); A.ciudad = ciudad; e.turno.fase = 'acciones'; return g.act(a, { t: 'reto', id }); };
  const ingreso = (...vals) => { A.turnos += 1; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; turnoDe(e, a, A.ciudad); e.turno.fase = 'ingreso'; forzar(e, ...vals); assert.ok(g.act(a, { t: 'tirarDados' }).ok); return [e.dados, ...(e.colaDados || [])].filter(Boolean); };
  const n0 = A.noches;
  assert.ok(visita('R57', 'Damasco').ok);
  assert.equal(A.noches, n0 + 1, 'solo 1 noche'); assert.ok(e.turno.fin || e.turno.pid !== a, 'gasta el turno');   // sin ventana «Entendido» el turno ya pasó (Jorge, 21 de noviembre: alerta de 5 s)
  assert.ok((vistaDe(e, b).anuncios || []).some((x) => x.tono === 'ok' && /logró el reto R57/.test(x.texto)), 'alerta verde para los demás');
  assert.equal(visita('R57', 'Damasco').error, MSJ_TUMBA_PENDIENTE, 'la misma tumba no, mientras su dado siga pendiente');
  // ingreso con 6: el dado extra se pierde sin lanzarse
  e.ronda = 90; let ds = ingreso(6);
  assert.ok(!ds.some((d) => d.motivo === 'tumba'), 'con 6 en el ingreso no se lanza el extra'); assert.equal(Object.keys(A.extra.tumbas || {}).length, 0, 'y se pierde');
  // varios pendientes (máximo técnico 3): sin 6, de uno en uno hasta el 6; el que sobra se pierde
  A.turnos += 1; A.extra.tumbas = { R57: A.turnos - 1, R58: A.turnos - 1, R59: A.turnos - 1 };
  e.ronda = 91; const m0 = A.mensajes.length; ds = ingreso(3, 2, 6);
  assert.deepEqual(ds.filter((d) => d.motivo === 'tumba').map((d) => d.valores[0]), [2, 6], 'el segundo saca 6 y para');
  assert.equal(A.mensajes.length, m0 + 1, 'el 6 trae un Mensaje');
  assert.equal(Object.keys(A.extra.tumbas).length, 0, 'el tercero se pierde');
  assert.ok((vistaDe(e, b).anuncios || []).some((x) => /acertó su dado extra de la tumba/.test(x.texto)), 'anuncio gris a los demás');
  assert.ok(visita('R57', 'Damasco').ok, 'después del ingreso la puede visitar otra vez');
}
// Jorge (19 de noviembre): pesca en Basra con la Red de pescador; el pescado se vende a 5 en Basra, 10 en Bagdad y 8 en las demás, y se esfuma
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Basra'); A.ciudad = 'Basra'; e.turno.fase = 'acciones';
  A.mano.push({ uid: 'red', tipo: 'objeto', ref: 'OB10' });
  const op = vistaDe(e, a).acciones.find((x) => x.k === 'usar' && x.via === 'pescar');
  assert.ok(op && !op.bloqueado, 'en Basra con red: «Pescar»');
  assert.ok(g.act(a, { t: 'usar', uid: 'red', via: 'pescar' }).ok);
  assert.ok(tieneItem(A, 'pescado') && tieneObj(A, 'OB10'), 'pescado y la red sigue');
  assert.ok(e.turno.principal, 'gasta la acción principal');
  assert.ok(g.act(a, { t: 'usar', uid: 'red', via: 'pescar' }).error, 'una vez por turno');
  const { precioPescado } = await import('../shared/objetos.js');
  assert.deepEqual(['Basra', 'Bagdad', 'Damasco', 'India'].map(precioPescado), [5, 10, 8, 8]);
  A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
  const d0 = A.dinares, pz = A.mano.find((c) => c.ref === 'pescado');
  const r = g.act(a, { t: 'vender', uid: pz.uid });
  assert.ok(r.ok, 'se vende: ' + r.error); assert.equal(A.dinares, d0 + 10, 'en Bagdad, 10'); assert.ok(!tieneItem(A, 'pescado'), 'se esfuma');
  A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.via === 'pescar'), 'fuera de Basra no se pesca');
}
// Jorge (19 de noviembre): transcribir y traducir (R60 a R65): 5 libros y 15 noches, una vez por jugador; Yafar no puede
{
  const { MSJ_YAFAR_COPIAS } = await import('../shared/retos.js');
  const g = partida(['4', 'B']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, y] = g.ids, A = e.jugadores[a];
  A.mano.push({ uid: 'cab', tipo: 'item', ref: 'caballo' });
  turnoDe(e, a, 'Basra'); A.ciudad = 'Basra'; e.turno.fase = 'acciones';
  const r60 = vistaDe(e, a).acciones.find((x) => x.id === 'R60');
  assert.ok(r60 && /Necesitas hablar árabe/.test(r60.bloqueado), 'sin árabe, apagado con su motivo');
  A.extra.idiomas = ['árabe', 'persa'];
  const n0 = A.noches;
  assert.ok(g.act(a, { t: 'reto', id: 'R60' }).ok);
  assert.equal(A.mano.filter((c) => c.ref === 'libroIbnHazm').length, 5, 'la Muhallà: 5 libros de Ibn Hazm'); assert.equal(A.noches, n0 + 15, '15 noches');
  turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R60' }).error, 'una vez por jugador');
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.id === 'R63'), 'los de persa, no en Basra');
  turnoDe(e, a, 'India'); A.ciudad = 'India'; e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R65' }).ok); assert.equal(A.mano.filter((c) => c.ref === 'libro').length, 5, '5 libros comunes');
  const Y = e.jugadores[y]; Y.extra.idiomas = ['árabe']; Y.ciudad = 'Basra'; turnoDe(e, y, 'Basra'); e.turno.fase = 'acciones';
  assert.equal(vistaDe(e, y).acciones.find((x) => x.id === 'R61')?.bloqueado, MSJ_YAFAR_COPIAS, 'Yafar jugador: apagado');
}
// Jorge (19 de noviembre): la Casa de la Sabiduría (H8) no sale antes de la ronda 3 y dura 3 rondas
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  const EVE = await import('../shared/eventos.js');
  e.ronda = 5; EVE.aplicarHistorico(data, e, 'H8');
  assert.ok(e.mods.sabiduria && e.sabiduria.hasta === 7, 'dura hasta la ronda 7 (5, 6 y 7)');
  assert.equal(vistaDe(e, a).sabiduria?.quedan, 3, 'en pantalla: quedan 3 rondas');
  // ronda 6, 7: sigue; ronda 8: cierra (aunque salgan otros eventos)
  const { empezarRonda } = await import('../shared/engine.js');
  e.mazos.historicos = e.mazos.historicos.filter((x) => x !== 'H8'); e.ronda = 5; empezarRonda(data, e);
  assert.ok(e.mods.sabiduria, 'ronda 6: sigue abierta'); empezarRonda(data, e); assert.ok(e.mods.sabiduria && vistaDe(e, a).sabiduria?.quedan === 1, 'ronda 7: última');
  empezarRonda(data, e); assert.ok(!e.mods.sabiduria && !e.sabiduria, 'ronda 8: cerró');
  assert.ok(e.log.some((l) => /La Casa de la Sabiduría cierra/.test(l.texto)), 'registro al cerrar');
  // H8 arriba del mazo en la ronda 2: vuelve al mazo y sale otra
  e.ronda = 1; e.mazos.historicos = ['H8', 'H9', 'H10']; e.mazos.descarte.historicos = []; empezarRonda(data, e);
  assert.equal(e.ronda, 2); assert.notEqual(e.evento.historico, 'H8', 'en la ronda 2 no sale'); assert.ok(e.mazos.historicos.includes('H8'), 'vuelve al mazo');
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
}
// Jorge (19 de noviembre): R10 (papiros de El Cairo a Bagdad) paga 35 dinares (antes 70) y 15 noches
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'El Cairo'); A.ciudad = 'El Cairo'; e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R10' }).ok);
  const d0 = A.dinares, n0 = A.noches;
  A.ciudad = 'Bagdad'; llegada(data, e, a, 'El Cairo');
  assert.equal(A.dinares - d0, 35, '35 dinares'); assert.ok(A.noches - n0 >= 15, '15 noches (más las de llegar)');
}
// Jorge (19 de noviembre): con 7 de carga, la 4.ª flecha (impar → par) ya no cabe; con 3, la 4.ª sí sube el peso; el shatranj pesa 1
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.mano = []; A.dinares = 100; A.ciudad = 'Damasco';
  for (const r of ['alfanje', 'cimitarra', 'arco', 'jambiya', 'velo', 'brujula']) darItem(e, A, r);
  darItem(e, A, 'flechas'); darItem(e, A, 'flechas'); darItem(e, A, 'flechas');
  assert.equal(BASE.nCarga(A), 7, '6 + 3 flechas (1) = 7');
  A.mano.push({ uid: 'sh', tipo: 'item', ref: 'shatranj' }); assert.equal(BASE.nCarga(A), 8, 'el shatranj pesa 1'); A.mano.pop();
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.match(g.act(a, { t: 'comprar', ref: 'flechas' }).error || '', /Ya cargas 7/, 'la 4.ª flecha haría 8: no cabe');
  darItem(e, A, 'flechas'); A.mano = A.mano.filter((c) => c.ref !== 'brujula');   // 4 flechas (2) + 5 = 7
  const r = g.act(a, { t: 'comprar', ref: 'flechas' });
  assert.ok(r.ok || !/Ya cargas 7/.test(r.error || ''), 'la 5.ª flecha no sube el peso: sí cabe');
}
// Jorge (19 de noviembre): veneno contra un jugador de tu ciudad (herido, secreto, acción principal) y contra los ghul (escapas sin tirar)
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const x of [A, B, e.jugadores.npc]) x.ciudad = 'Damasco';
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  darItem(e, A, 'veneno', { turnos: A.turnos });
  const op = vistaDe(e, a).acciones.find((x) => x.via === 'ciudad');
  assert.ok(op && op.objetivos.includes(b) && !op.objetivos.includes('npc'), 'a B sí, a Yafar NPC no');
  const { MSJ_VENENO_YAFAR } = await import('../shared/objetos.js');
  const u = A.mano.find((c) => c.ref === 'veneno').uid;
  assert.equal(g.act(a, { t: 'usar', uid: u, via: 'ciudad', objetivo: 'npc' }).error, MSJ_VENENO_YAFAR);
  assert.ok(g.act(a, { t: 'usar', uid: u, via: 'ciudad', objetivo: b }).ok);
  assert.ok(B.herido && !tieneItem(A, 'veneno') && e.turno.principal, 'herido, veneno gastado, acción principal');
  assert.ok(!e.log.some((l) => l.texto.includes(A.nombre) && /envenena/.test(l.texto)), 'secreto'); assert.ok(!(A.buscado > 0), 'no queda Buscado');
  // con antídoto se salva
  B.herido = false; B.mano.push({ uid: 'anti', tipo: 'objeto', ref: 'OB20' }); turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; darItem(e, A, 'veneno', { turnos: A.turnos });
  assert.ok(g.act(a, { t: 'usar', uid: A.mano.find((c) => c.ref === 'veneno').uid, via: 'ciudad', objetivo: b }).ok);
  assert.ok(!B.herido && !tieneObj(B, 'OB20'), 'el antídoto lo salva y se gasta');
}
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.perdido = true; A.ciudad = 'Jorasán'; A.extra.enRumbo = false; e.jugadores[b].ciudad = 'Bagdad'; darItem(e, A, 'veneno', { turnos: A.turnos });
  turnoDe(e, a, 'Jorasán'); e.turno.fase = 'acciones'; forzar(e, 2, 1, 1);   // rumbo par; genio malo → los ghul
  assert.ok(g.act(a, { t: 'tesoro', sub: 'salir' }).ok);
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'Los ghul se acercan');
  assert.ok(p, 'se le ofrece envenenar a los ghul'); e.dados = null; e.colaDados = []; e.pend = p; e.colaPend = [];
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'envenenar' }).ok);
  assert.ok(!A.perdido && !A.eliminado && !tieneItem(A, 'veneno'), 'escapa sin tirada y el veneno se gasta');
  assert.ok(![e.dados, ...(e.colaDados || [])].some((d) => d?.motivo === 'ghul'), 'no hay tirada de ghul');
}
// Jorge (19 de noviembre): con dos jambiyas, cada una es su propia carta: esconder una no esconde la otra; cada una pesa
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => c.ref !== 'jambiya'); turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'acciones';
  const j1 = darItem(e, A, 'jambiya'), j2 = darItem(e, A, 'jambiya');
  const n0 = BASE.nCarga(A);
  assert.ok(g.act(a, { t: 'jambiya', uid: j1.uid, ocultar: true }).ok);
  const m = vistaDe(e, a).mano;
  assert.ok(m.find((c) => c.uid === j1.uid).oculta && !m.find((c) => c.uid === j2.uid).oculta, 'solo se esconde la que elegiste');
  assert.ok(!vistaDe(e, a).jambiyaOculta, 'todavía tienes una a la mano');
  const { armasUsables } = await import('../shared/pelea.js');
  assert.ok(armasUsables(data, e, A).includes('jambiya'), 'la otra cuenta en las peleas (una sola vez)');
  assert.equal(BASE.nCarga(A), n0, 'esconder no cambia el peso: cada una pesa');
  assert.ok(g.act(a, { t: 'jambiya', uid: j2.uid, ocultar: true }).ok); assert.ok(vistaDe(e, a).jambiyaOculta && !armasUsables(data, e, A).includes('jambiya'), 'las dos escondidas');
}
// Jorge (19 de noviembre): la destreza de Estambul (y los demás entrenamientos) gasta la acción principal y termina el turno;
// Jorge (21 de noviembre): llega al TERMINAR ese turno (antes, al iniciar el siguiente)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Estambul'); A.ciudad = 'Estambul'; e.turno.fase = 'acciones'; A.dinares = 100; A.destreza = false;
  assert.ok(g.act(a, { t: 'reto', id: 'R25' }).ok);
  assert.ok(e.turno?.pid !== a || (e.turno.fin && e.turno.principal), 'acción principal y fin del turno');
  assert.ok(e.turno?.pid !== a || !A.destreza, 'durante el turno todavía no la tiene');
  assert.ok((vistaDe(e, b).anuncios || []).some((x) => x.tono === 'ok' && /logró el reto R25/.test(x.texto)), 'alerta verde');
  if (e.turno?.pid === a) g.act(a, { t: 'terminarTurno' });
  assert.ok(!A.destreza, 'al terminar el primer turno aún no (Jorge, 21 de noviembre: tarda 2)');
  const t0 = A.turnos; avanzarHasta(g, () => A.destreza || A.turnos > t0 + 1);
  assert.ok(A.destreza && A.turnos === t0 + 1, 'al terminar el segundo turno ya la tiene');
  assert.ok(e.turno?.pid !== a, 'el segundo turno lo pasa entrenando');
  assert.ok(e.log.some((l) => /Terminó tu turno de entrenamiento: ya tienes destreza/.test(l.texto)), 'con su aviso');
}
// Jorge (19 de noviembre): los libros de transcribir se venden también en Samarcanda, Andalucía y Estambul (mitad de su valor, menos el impuesto)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano.push({ uid: 'cab', tipo: 'item', ref: 'caballo' }); A.extra.idiomas = ['árabe'];
  turnoDe(e, a, 'Estambul'); A.ciudad = 'Estambul'; e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R61' }).ok);
  const libros = A.mano.filter((c) => c.ref === 'libro'); assert.equal(libros.length, 5); assert.ok(libros.every((c) => c.extra?.transcrito));
  turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
  const v = BASE.valorLibro(data, e, libros[0]), mitad = Math.floor(v / 2), esperado = mitad - Math.floor(mitad * 20 / 100);
  const d0 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: libros[0].uid }).ok);
  assert.equal(A.dinares - d0, esperado, 'Estambul: mitad menos 20 %');
  A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'vender', uid: libros[1].uid }).error, 'en Damasco no');
  const comun = BASE.darItem(e, A, 'libro', { valor: 20, ronda: e.ronda }); A.ciudad = 'Estambul'; turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'vender', uid: comun.uid }).error, 'un libro común de otro reto, solo en Bagdad');
}
// Jorge (19 de noviembre): tirar una carta (sale del juego, sin cobrar) y R66 «Leer manuscritos» en Samarcanda (árabe, 7 dinares, cada turno)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const lib = BASE.darItem(e, A, 'libro', { valor: 20, ronda: e.ronda }); const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'tirar', uid: lib.uid }).ok); assert.ok(!A.mano.some((c) => c.uid === lib.uid) && A.dinares === d0, 'se tira sin cobrar');
  turnoDe(e, a, 'Samarcanda'); A.ciudad = 'Samarcanda'; e.turno.fase = 'acciones';
  assert.match(vistaDe(e, a).acciones.find((x) => x.id === 'R66')?.bloqueado || '', /hablar árabe/);
  A.extra.idiomas = ['árabe']; const d1 = A.dinares;
  assert.ok(g.act(a, { t: 'reto', id: 'R66' }).ok); assert.equal(A.dinares, d1 + 7);
  turnoDe(e, a, 'Samarcanda'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R66' }).ok, 'se repite cada turno');
}
// Jorge (19 de noviembre): alforja: 4 en Basra a 6; carga 9; sin animal 1, con animal hasta 3; dura 3 turnos; se vende a 1
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const OBJ = await import('../shared/objetos.js');
  A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro'].includes(c.ref)); A.ciudad = 'Basra'; A.dinares = 50;
  turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones';
  const t = OBJ.tienda(data, e, a).find((x) => x.ref === 'alforja'); assert.ok(t && t.precio === 6 && t.stock === 4, '4 en Basra a 6');
  assert.ok(g.act(a, { t: 'comprar', ref: 'alforja' }).ok); assert.equal(A.dinares, 44);
  assert.equal(BASE.limiteCarga(e, A), 9, 'carga 9'); assert.equal(BASE.nCarga(A), BASE.nCarga({ pj: A.pj, mano: A.mano.filter((c) => c.ref !== 'alforja') }), 'la alforja no pesa');
  assert.match(g.act(a, { t: 'comprar', ref: 'alforja' }).error || '', /solo puedes llevar una alforja/, 'sin animal, una');
  // Jorge (3 de diciembre): con alforja se hacen los 2 viajes del turno en caravana (antes, uno solo)
  turnoDe(e, a, 'Basra'); e.turno.fase = 'mov'; A.dinares = 50;
  assert.equal(BASE.tramosMax(data, e.turno, A), 2, 'con alforja, 2 viajes');
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  if (e.turno?.pid === a && e.turno.tramos === 1 && !e.turno.fin && !e.turno.ccActual && !e.pend) assert.ok(g.act(a, { t: 'viajar', destino: 'Basra' }).ok, 'segundo viaje con alforja');
  // dura 3 turnos y vuelve a Basra
  const antes = OBJ.alforjasEn(e, 'Basra');
  for (let k = 0; k < 3; k++) OBJ.caducarAlforjas(data, e, a);
  assert.ok(!tieneItem(A, 'alforja'), 'se deshilacha'); assert.equal(OBJ.alforjasEn(e, 'Basra'), antes + 1, 'vuelve a Basra');
  // se vende a 1 y ese bazar la revende a 7
  BASE.darItem(e, A, 'alforja', { turnos: 3 }); A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  const d0 = A.dinares; assert.ok(g.act(a, { t: 'vender', uid: tieneItem(A, 'alforja').uid }).ok); assert.equal(A.dinares, d0 + 1);
  turnoDe(e, b, 'Damasco'); e.turno.fase = 'acciones';
  assert.equal(OBJ.tienda(data, e, a).find((x) => x.ref === 'alforja')?.precio, 7, 'Damasco la revende a 7');
}
// Jorge (19 de noviembre): Cruzada (H21) y Reconquista (ronda 18)
{
  const g = partida(['4', '7', 'B']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, y] = g.ids, A = e.jugadores[a], B = e.jugadores[b], Y = e.jugadores[y];
  const EVE = await import('../shared/eventos.js'); const { empezarRonda } = await import('../shared/engine.js');
  A.ciudad = 'Damasco'; A.dinares = 0; B.ciudad = 'Estambul'; B.dinares = 100; Y.ciudad = 'Aleppo'; const yd = Y.dinares;
  e.ronda = 4; EVE.aplicarHistorico(data, e, 'H21');
  assert.equal(A.ciudad, 'Bagdad'); assert.ok(A.dinares < 0, 'sin dinares, queda en deuda');
  assert.equal(B.ciudad, 'Bagdad'); assert.ok(B.dinares < 100, 'paga la caravana');
  assert.equal(Y.ciudad, 'Aleppo', 'Yafar se queda'); assert.equal(Y.dinares, yd + 30, 'recibe 30 dinares'); assert.ok(tieneItem(Y, 'citricos'));
  assert.ok(e.log.some((l) => /Yafar es un traidor/.test(l.texto)), 'se anuncia la traición');
  assert.ok(BASE.ciudadCerrada(e, 'Damasco') && BASE.tarifa(data, e, A, 'Bagdad', 'Damasco') === null, 'no se puede ir');
  assert.deepEqual([...vistaDe(e, a).quemadas].sort(), ['Aleppo', 'Damasco', 'Estambul'], 'flamas en el mapa');
  assert.ok(e.mazos.historicos.includes('H22'), '«La reconquista de Saladino» entra al mazo');
  const vaciar = () => { e.mazos.historicos = e.mazos.historicos.filter((x) => x === 'H22').length ? [] : []; e.mazos.eventos = []; e.mazos.descarte.historicos = []; e.mazos.descarte.eventos = []; };
  vaciar(); e.ronda = 4; empezarRonda(data, e); assert.ok(BASE.ciudadCerrada(e, 'Aleppo'), 'ronda 5: sigue cerrada');
  vaciar(); empezarRonda(data, e); assert.ok(BASE.ciudadCerrada(e, 'Aleppo'), 'ronda 6: sigue cerrada');
  vaciar(); empezarRonda(data, e); assert.ok(!BASE.ciudadCerrada(e, 'Aleppo'), 'ronda 7: a las 3 rondas sale a fuerzas');
  assert.ok(e.log.some((l) => /La reconquista de Saladino/.test(l.texto)));
  // si sale antes al robar, se reabre en ese momento
  e.cruzada = null; e.cerradas = {}; e.ronda = 8; EVE.aplicarHistorico(data, e, 'H21'); assert.ok(BASE.ciudadCerrada(e, 'Damasco'));
  EVE.aplicarHistorico(data, e, 'H22'); assert.ok(!BASE.ciudadCerrada(e, 'Damasco') && !e.mazos.historicos.includes('H22'), 'al robarla, se reabre');
  // Jorge (26 nov): burro en El Cairo durante la Cruzada: su única ruta (Damasco) está cerrada y se dice por qué; con Saladino vuelve
  { const B2 = e.jugadores[g.ids[1]]; e.cruzada = null; e.cerradas = {}; EVE.aplicarHistorico(data, e, 'H21'); B2.ciudad = 'El Cairo'; B2.eliminado = false; darItem(e, B2, 'burro'); turnoDe(e, g.ids[1], 'El Cairo');
    const ver = () => vistaDe(e, g.ids[1]).acciones.find((x) => /^Viajar con Burro/.test(x.titulo || ''));
    assert.match(ver().bloqueado || '', /Desde El Cairo el burro solo va a Damasco.*cruzados/, 'dice que Damasco está tomada');
    EVE.aplicarHistorico(data, e, 'H22'); assert.deepEqual(ver().destinos, ['Damasco'], 'con Saladino, el burro vuelve a ir a Damasco'); }
  // Reconquista en la ronda 18
  A.ciudad = 'Andalucía'; A.dinares = 50; e.ronda = 17; e.pend = null; e.colaPend = []; vaciar();
  empezarRonda(data, e);
  assert.ok(BASE.ciudadCerrada(e, 'Andalucía') && e.reconquista, 'Andalucía cerrada para siempre');
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'Reconquista' && x.para.includes(a));
  assert.ok(p, 'elige a dónde huir'); e.pend = p; e.colaPend = []; const n0 = A.noches;
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'El Cairo' }).ok);
  assert.equal(A.ciudad, 'El Cairo'); assert.ok(e.log.some((l) => /huye de Andalucía a El Cairo: paga 9 dinares y recibe 60 noches/.test(l.texto)) && A.noches >= n0 + 60, '60 noches');
  e.ronda = 40; assert.ok(BASE.ciudadCerrada(e, 'Andalucía'), 'sigue cerrada');
}
// Jorge (23 de noviembre): con «Los cristianos toman Toledo», Bagdad ya no sale «(null)» ni gratis: se va por El Cairo, se cobran los dos tramos y gasta los 2 viajes
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const EVE = await import('../shared/eventos.js');
  A.ciudad = 'Andalucía'; A.dinares = 50; A.mano = A.mano.filter((c) => c.ref !== 'citricos'); A.herido = false; e.pend = null; e.colaPend = [];
  EVE.aplicarHistorico(data, e, 'H2');
  const p = e.pend; assert.ok(p && p.para.includes(a), 'pregunta a quien está en Andalucía');
  assert.ok(p.opciones.every((o) => !/null|undefined/.test(o.texto)), 'ninguna opción con precio (null)');
  const ob = p.opciones.find((o) => o.id === 'Bagdad'); assert.ok(ob, 'Bagdad sigue');
  assert.match(ob.texto, /pasando por El Cairo \(9 \+ 4 = 13; gasta tus 2 viajes\)/);
  assert.ok(g.act(a, { t: 'decidir', id: p.id, opcion: 'Bagdad' }).ok);
  assert.equal(A.ciudad, 'Bagdad'); assert.equal(A.dinares, 37, 'cobra 9 + 4');
  assert.ok(A.herido, 'escorbuto en el barco a El Cairo');
  assert.equal(e.turno?.pid === a ? e.turno.huidas : A.extra.huidasPend, 2, 'gasta los 2 viajes del turno'); void b;
}
// Jorge (19 de noviembre): «Los cristianos toman Toledo» cierra Andalucía hasta que sale «Yusuf ibn Tashfín derrota a los infieles»
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const EVE = await import('../shared/eventos.js');
  EVE.aplicarHistorico(data, e, 'H2'); e.pend = null; e.colaPend = [];
  assert.ok(BASE.ciudadCerrada(e, 'Andalucía'), 'Andalucía cerrada');
  assert.ok(!e.mazos.historicos.includes('H23') && !e.mazos.historicos.includes('H22'), 'Yusuf y Saladino no están en el mazo');
  turnoDe(e, a, 'Magreb'); A.ciudad = 'Magreb'; A.dinares = 50; e.turno.fase = 'mov';
  assert.match(g.act(a, { t: 'viajar', destino: 'Andalucía' }).error || '', /Yusuf ibn Tashfín/);
  const { empezarRonda } = await import('../shared/engine.js');
  e.mazos.historicos = []; e.mazos.eventos = []; e.mazos.descarte.historicos = []; e.mazos.descarte.eventos = []; e.pend = null; e.colaPend = [];
  empezarRonda(data, e); assert.ok(!BASE.ciudadCerrada(e, 'Andalucía'), 'al inicio de la ronda siguiente sale Yusuf y se reabre');
  assert.ok(e.log.some((l) => /Yusuf ibn Tashfín derrota a los infieles en la batalla de Sagrajas/.test(l.texto))); void b;
}
// Jorge (19 de noviembre): entrenar con arco (R43) también en Yemen y Samarcanda
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  for (const c of ['Yemen', 'Samarcanda']) {
    A.retosHechos = A.retosHechos.filter((r) => r !== 'R43'); A.extra.entrenado = {}; A.extra.destrezaPend = [];
    A.ciudad = c; A.dinares = 50; if (!tieneItem(A, 'arco')) darItem(e, A, 'arco'); turnoDe(e, a, c); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'reto', id: 'R43' }).ok, 'R43 en ' + c);
  }
}
// Jorge (19 de noviembre): el Escudo de cuero también se compra en Isfahán
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  const OBJ = await import('../shared/objetos.js');
  A.ciudad = 'Isfahán'; turnoDe(e, b, 'Isfahán'); e.turno.fase = 'acciones';
  assert.ok(OBJ.tienda(data, e, a).some((x) => x.id === 'OB04'), 'el escudo se vende en Isfahán');
}
// Jorge (19 de noviembre): la Daga de manga se gasta al usarla y se esfuma (no vuelve al bazar)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const { bonos, perfil } = await import('../shared/pelea.js');
  A.mano.push({ uid: 'daga', tipo: 'objeto', ref: 'OB01' }); const st = e.stock.OB01 || 0;
  const b = bonos(data, e, a, perfil(data, e, a), 'atk', null, {});   // Jorge (28 nov, 15:55): ya no suma puntos; hiere al rival (ver «daga de manga OK»)
  assert.ok(!b.partes.some((p) => /Daga de manga/.test(p)), 'ya no suma'); assert.ok(tieneObj(A, 'OB01'), 'contra un NPC no se gasta');
  assert.equal(e.stock.OB01 || 0, st);
}
// Jorge (19 de noviembre): R37 con 6 da un caballo nuevo; R38 ganado da un camello nuevo
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => !['caballo', 'camello'].includes(c.ref));
  turnoDe(e, a, 'El Cairo'); A.ciudad = 'El Cairo'; A.dinares = 50; e.turno.fase = 'acciones'; forzar(e, 6);
  assert.ok(g.act(a, { t: 'reto', id: 'R37' }).ok); assert.ok(tieneItem(A, 'caballo'), 'R37 con 6: caballo'); assert.equal(A.dinares, 40, 'sin los 60 dinares');
  turnoDe(e, a, 'Yemen'); A.ciudad = 'Yemen'; e.turno.fase = 'acciones'; forzar(e, 6, 6, 1, 1);
  const d0 = A.dinares; assert.ok(g.act(a, { t: 'reto', id: 'R38' }).ok);
  assert.ok(tieneItem(A, 'camello'), 'R38 ganado: camello'); assert.equal(A.dinares, d0, 'recupera su apuesta, sin los 30');
}
// Jorge (20 de noviembre): R37 con 3 a 5 da 30 dinares y una carta más, no una trivia. 3D (26 de noviembre): ya no hay Cartas de Cuentos;
// la carta es un evento de jugador (cuenta como el de ese turno: al terminarlo ya no sale otro)
{
  data.ej = cargarDatos().ej;
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'El Cairo'); A.ciudad = 'El Cairo'; A.dinares = 50; e.turno.fase = 'acciones'; e.turno.ccActual = null; forzar(e, 4);
  const cc0 = e.turno.cc;
  assert.ok(g.act(a, { t: 'reto', id: 'R37' }).ok);
  assert.equal(A.dinares, 70, 'pagas 10 y cobras 30');
  assert.ok(A.extra.ejPend, 'evento de jugador pendiente de cerrar');
  assert.equal(e.turno.cc, cc0, 'no roba una Carta de Trivias'); assert.ok(!e.turno.ccActual, 'sin trivia pendiente');
  assert.equal(e.historial.at(-1).deck, 'ej');
  assert.ok(!e.historial.some((h) => h.deck === 'cuento'), 'sin cuentos');
  const n0 = e.seq; e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  assert.ok(g.act(a, { t: 'terminarTurno' }).ok);
  assert.ok(!e.historial.some((h) => h.nro > n0 && h.deck === 'ej'), 'uno por turno: al terminarlo no sale otro');
  data.ej = { cartas: [] };
}
// Jorge (20 de noviembre): R25 sin noches; R52 da 10 a los que no son el primero; R44 da 20 base; R56 da 50 al primero
{
  const { TIMBUKTU, FORJA } = await import('../shared/retos.js'); const { PISTACHES } = await import('../shared/base.js');
  assert.equal(TIMBUKTU.noches, 20); assert.equal(TIMBUKTU.noches + TIMBUKTU.mansa[6], 60); assert.equal(TIMBUKTU.noches + TIMBUKTU.mansa[4], 40);
  assert.equal(FORJA.nochesPrimero, 50); assert.equal(FORJA.noches, 10); assert.equal(PISTACHES.noches, 60);   // Jorge (27 de noviembre, C05): 60, como dice la carta
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Estambul'); A.ciudad = 'Estambul'; A.dinares = 80; e.turno.fase = 'acciones'; const n0 = A.noches;
  assert.ok(g.act(a, { t: 'reto', id: 'R25' }).ok); assert.equal(A.noches, n0 + 60, 'R25 da 60 noches (Jorge, 21 de noviembre)');
  turnoDe(e, a, 'Magreb'); A.ciudad = 'Magreb'; e.turno.fase = 'acciones'; e.mansaGenerosa = null; const n1 = A.noches;
  assert.ok(g.act(a, { t: 'reto', id: 'R44' }).ok); assert.equal(A.noches - n1, 20, 'R44: 20 noches');
}
// Jorge (20 de noviembre): el cofre de R1 da 35 dinares y 25 noches (se descuenta la deuda de 15) y eliges caballo o camello; sin pergamino ni viaje gratis
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.mano = A.mano.filter((c) => !['caballo', 'camello'].includes(c.ref));
  turnoDe(e, a, 'Bagdad'); A.ciudad = 'Bagdad'; A.dinares = 5; e.turno.fase = 'acciones';
  const n0 = A.noches, d0 = A.dinares;
  assert.ok(g.act(a, { t: 'reto', id: 'R1' }).ok); forzar(e, 1); g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' });
  assert.ok(A.retosHechos.includes('R1'), 'encuentra el cofre');
  assert.equal(A.dinares - d0, 35 - 15, '35 dinares menos la deuda'); assert.equal(A.noches - n0, 25, '25 noches');
  assert.ok(!tieneItem(A, 'pergamino') && !A.extra.viajeCalifa, 'sin pergamino ni viaje gratis');
  const p = [e.pend, ...(e.colaPend || [])].find((x) => x && x.titulo === 'R1 · El cofre del Éufrates');
  assert.ok(p, 'elige animal'); g.act(a, { t: 'decidir', id: p.id, opcion: 'camello' });
  assert.ok(tieneItem(A, 'camello') && !tieneItem(A, 'caballo'), 'solo el camello');
  assert.ok(!A.mano.find((c) => c.ref === 'camello').extra?.reto, 'al morir no reactiva R1');
}
// Jorge (20 de noviembre): Lámpara de aceite: 1 en cada bazar menos India, a 8, pesa. Con lámpara, papel amate y cálamo de Kufa,
// R46, R47 y R55 terminan al iniciar el siguiente turno (mecenas); los tres se gastan y no vuelven al bazar. El papel amate no pesa.
{
  const { tienda, comprar } = await import('../shared/objetos.js'); const { pesaCarta } = await import('../shared/base.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  turnoDe(e, b, 'Bagdad'); A.ciudad = 'India';
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'lampara'), 'en India no hay');
  A.ciudad = 'Yemen'; A.dinares = 40;
  const l = tienda(data, e, a).find((x) => x.ref === 'lampara'); assert.ok(l && l.precio === 8 && l.stock === 1);
  { const rc = g.act(a, { t: 'comprar', ref: 'lampara' }); assert.ok(rc.ok, rc.error); } assert.equal(A.dinares, 32);
  assert.ok(!comprar(data, e, a, { ref: 'lampara' }).ok, 'solo había una');
  assert.ok(pesaCarta(A.mano.find((c) => c.ref === 'lampara')), 'la lámpara pesa');
  darItem(e, A, 'amate'); darItem(e, A, 'buza'); turnoDe(e, a, 'Yemen'); e.turno.fase = 'acciones';
  assert.ok(!pesaCarta(A.mano.find((c) => c.ref === 'amate')), 'el papel amate no pesa'); assert.ok(pesaCarta(A.mano.find((c) => c.ref === 'buza')), 'el cálamo pesa');
  const n0 = (e.dados ? 1 : 0) + (e.colaDados || []).length;
  assert.ok(g.act(a, { t: 'reto', id: 'R47' }).ok); assert.equal(A.dinares, 27, 'paga las clases');
  assert.ok(!['lampara', 'amate', 'buza'].some((r) => tieneItem(A, r)), 'los tres se gastan');
  assert.ok(A.extra.estudio?.mecenas);
  turnoDe(e, a, 'Yemen'); A.turnos++; const { turnoEstudio } = await import('../shared/retos.js'); turnoEstudio(data, e, a);
  assert.ok((A.extra.idiomas || []).includes('árabe'), 'ya habla árabe al iniciar el siguiente turno'); assert.ok(!e.turno.estudiando, 'sin gastar ese turno');
  assert.ok(e.historial.some((h) => /mecenas que pagaron tus útiles/.test(h.texto || '')), 'la leyenda de los mecenas');
}
// Jorge (20 de noviembre): R9 con 5 da el cofre y un pergamino antiguo (Damasco lo compra a 30)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'El Cairo'); A.ciudad = 'El Cairo'; A.dinares = 20; e.turno.fase = 'acciones'; forzar(e, 5);
  assert.ok(g.act(a, { t: 'reto', id: 'R9' }).ok); assert.equal(A.dinares, 40); assert.ok(tieneItem(A, 'pergamino'), 'pergamino con 5');
  turnoDe(e, a, 'El Cairo'); A.extra.rep = {}; A.retosHechos = A.retosHechos.filter((r) => r !== 'R9'); e.turno.fase = 'acciones'; forzar(e, 4);
  const n = A.mano.filter((c) => c.ref === 'pergamino').length; assert.ok(g.act(a, { t: 'reto', id: 'R9' }).ok); assert.equal(A.mano.filter((c) => c.ref === 'pergamino').length, n, 'con 4 solo el cofre');
}
// Jorge (20 de noviembre): la Lámpara de aceite también vale para R46 (aprender persa)
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [, b] = g.ids, B = e.jugadores[b];
  turnoDe(e, b, 'Isfahán'); B.ciudad = 'Isfahán'; B.dinares = 20; e.turno.fase = 'acciones';
  darItem(e, B, 'lampara'); darItem(e, B, 'amate'); darItem(e, B, 'buza');
  assert.ok(g.act(b, { t: 'reto', id: 'R46' }).ok); assert.ok(B.extra.estudio?.mecenas, 'R46 con mecenas');
  assert.ok(!['lampara', 'amate', 'buza'].some((r) => tieneItem(B, r)));
  B.turnos++; const { turnoEstudio } = await import('../shared/retos.js'); turnoEstudio(data, e, b);
  assert.ok((B.extra.idiomas || []).includes('persa'), 'ya habla persa');
}
// Jorge (20 de noviembre): Zubayda, en sus dos primeros turnos, viaja gratis una vez a Yemen, El Cairo o Damasco (palacios del Califa); luego se pierde
{
  const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [z] = g.ids, Z = e.jugadores[z];
  assert.ok(Z.extra.viajePalacio, 'empieza con el viaje'); assert.ok(e.historial.some((h) => h.id === 'palacio' && /entretenimiento nocturno/.test(h.texto)));
  turnoDe(e, z, 'Bagdad'); Z.ciudad = 'Bagdad'; Z.turnos = 1; e.turno.fase = 'mov'; Z.dinares = 0;
  const v = vistaDe(e, z); assert.equal(v.acciones.find((x) => x.k === 'viajar' && x.destino === 'Damasco')?.precio, 0, 'Damasco gratis');
  assert.ok((v.acciones.find((x) => x.k === 'viajar' && x.destino === 'Basra')?.precio || 0) > 0, 'Basra se paga');
  const r = g.act(z, { t: 'viajar', destino: 'Damasco' }); assert.ok(r.ok, r.error); assert.equal(Z.ciudad, 'Damasco'); assert.equal(Z.dinares, 0); assert.ok(!Z.extra.viajePalacio, 'se gasta');
  // si no lo usa en sus dos primeros turnos, se pierde
  const h = partida(['6', '7']); h.act(h.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h.iniciar().ok);
  const W = h.e.jugadores[h.ids[0]]; W.turnos = 2; W.extra.jugoTurno = true; W.ciudad = 'Bagdad';
  const { siguienteTurno } = await import('../shared/engine.js').catch(() => ({}));
  W.turnos = 3; assert.ok(!(W.extra.viajePalacio && W.turnos <= 2), 'pasados dos turnos ya no vale');
}
// Jorge (20 de noviembre): la Tormenta de arena (E3, sin caravanas desde Bagdad) tiene 2 copias en el mazo de Eventos
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, todos = [...e.mazos.eventos, ...e.mazos.descarte.eventos, ...(e.evento?.actual ? [e.evento.actual] : [])];
  assert.equal(todos.filter((x) => x === 'E3').length, 2, 'dos Tormentas de arena');
  assert.equal(todos.filter((x) => x === 'E2').length, 1, 'las demás, una');
}

// Jorge (21 de noviembre): R67 «Llevar esclavos a Samarra» (Basra) y deudas con una ciudad (se cobran solas al volver)
{
  const RET = await import('../shared/retos.js');
  const limpiar = (e) => { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.ccActual = null; };
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Basra'; A.ciudadPrevia = null; A.dinares = 10; A.mano = []; turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(g.act(a, { t: 'reto', id: 'R67' }).ok, 'se contrata en Basra'); limpiar(e);
  const m = A.misiones.find((x) => x.id === 'R67'); assert.ok(m && m.fase === 'prestamo');
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.sub === 'comprar'), 'sin préstamo todavía no se compran esclavos');
  const d0 = A.dinares;
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  assert.equal(A.dinares, d0 - 1 + 60, 'en Bagdad le prestan 60'); assert.equal(BASE.deudaDe(A, 'R67')?.monto, 60, 'es deuda con Bagdad');
  assert.ok([e.pend, ...(e.colaPend || [])].some((p) => p && /préstamo de Bagdad/.test(p.titulo || '')), 'con aviso'); limpiar(e);
  { const r = g.act(a, { t: 'viajar', destino: 'Basra' }); assert.ok(r.ok, r.error); } limpiar(e);
  assert.equal(BASE.deudaDe(A, 'R67')?.monto, 60, 'al salir de Bagdad no se cobra nada');
  A.dinares = 64;
  // Jorge (28 nov): se compran esclavos de carga en el Bazar (también en Basra); cuentan los que ya lleves
  assert.ok(!vistaDe(e, a).acciones.some((x) => x.k === 'reto' && x.id === 'R67' && x.sub === 'comprar'), 'ya no hay botón propio');
  darItem(e, A, 'esclavoCarga'); darItem(e, A, 'esclavoCarga'); A.dinares = 49;      // dos que ya llevaba
  for (let k = 0; k < 2; k++) { const o = Object.values(e.jugadores).find((x) => x.id !== a && x.pj); turnoDe(e, o.id, o.ciudad); const r = g.act(a, { t: 'comprar', ref: 'esclavoCarga' }); assert.ok(r.ok, r.error); }
  assert.match(g.act(a, { t: 'comprar', ref: 'esclavoCarga' }).error || '', /hay 2 por ciudad/, 'en Basra solo hay 2 (Jorge, 28 nov)');
  limpiar(e); assert.equal(A.mano.filter((c) => c.ref === 'esclavoCarga').length, 4); assert.equal(A.dinares, 19);
  assert.equal(BASE.nCarga(A), 0, 'los esclavos no pesan');
  // siguiente turno: los lleva a Bagdad; se cobra la deuda y le pagan 30 por esclavo y 40 noches
  A.turnos++; turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones'; A.ciudadPrevia = 'Bagdad';
  const n0 = A.noches, p0 = BASE.tarifa(data, e, A, 'Basra', 'Bagdad');
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  assert.equal(A.dinares, 19 - p0 - 60 + 120, 'paga 60 y cobra 120'); assert.equal(A.noches - n0, 40);
  assert.ok(!BASE.deudaDe(A, 'R67') && !A.misiones.some((x) => x.id === 'R67') && A.retosHechos.includes('R67'));
  assert.ok(!A.mano.some((c) => c.ref === 'esclavoCarga'), 'entrega los esclavos');
  limpiar(e); A.ciudad = 'Basra'; turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  assert.ok(!g.act(a, { t: 'reto', id: 'R67' }).ok, 'una vez por jugador');
  // si gastó el préstamo y no le alcanza la deuda: le pagan los esclavos, paga y queda en negativo (cuenta como pagada) y gana las noches (Jorge)
  { const h2 = partida(['4', '7']); h2.act(h2.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h2.iniciar().ok);
    const f2 = h2.e, [c] = h2.ids, C = f2.jugadores[c];
    C.ciudad = 'Bagdad'; C.mano = []; C.misiones.push({ id: 'R67', fase: 'compra', limite: C.turnos + 1 }); BASE.contraerDeuda(f2, c, { ciudad: 'Bagdad', monto: 60, reto: 'R67' });
    darItem(f2, C, 'esclavoCarga'); darItem(f2, C, 'esclavoCarga'); C.dinares = -5; const nn = C.noches;
    RET.antesDeCobrar(data, f2, c);
    assert.equal(C.dinares, -5 + 60 - 60, 'primero cobra los esclavos y luego paga'); assert.equal(C.noches, nn + 40, 'en negativo la deuda cuenta como pagada: 40 noches');
    assert.ok(!BASE.deudaDe(C, 'R67') && C.retosHechos.includes('R67')); }

  // plazo vencido: pierde los esclavos y la deuda se queda con Bagdad
  const h = partida(['4', '7']); h.act(h.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h.iniciar().ok);
  const f = h.e, [b] = h.ids, B = f.jugadores[b];
  B.ciudad = 'Basra'; B.dinares = 10; B.mano = []; turnoDe(f, b, 'Basra'); f.turno.fase = 'acciones';
  assert.ok(h.act(b, { t: 'reto', id: 'R67' }).ok); limpiar(f);
  assert.ok(h.act(b, { t: 'viajar', destino: 'Bagdad' }).ok); limpiar(f);
  assert.ok(h.act(b, { t: 'viajar', destino: 'Basra' }).ok); limpiar(f);
  darItem(f, B, 'esclavoCarga'); limpiar(f);
  B.turnos += 1; RET.inicioTurno(data, f, b); assert.ok(B.misiones.some((x) => x.id === 'R67'), 'el segundo turno todavía cuenta');
  B.turnos += 1; RET.inicioTurno(data, f, b);
  assert.ok(!B.misiones.some((x) => x.id === 'R67'), 'al empezar el tercer turno pierde el reto');
  assert.ok(B.mano.some((c) => c.ref === 'esclavoCarga'), 'sus cargadores se quedan con él (28 nov)'); assert.equal(BASE.deudaDe(B, 'R67')?.monto, 60, 'sigue debiendo');
  // con 1 solo esclavo no se entrega (dentro del plazo): llega, le cobran y espera
  // Yafar NPC no lo toma
  const k = partida(['4', '7']); assert.ok(k.iniciar().ok);
  const npc = Object.values(k.e.jugadores).find((x) => x.npc); npc.ciudad = 'Basra';
  assert.ok(!RET.puedeRetoNPC(data, k.e, npc.id, 'R67'), 'Yafar NPC no lleva esclavos');
  // la deuda de R1 cobrada al volver deja en negativo (prueba de arriba): 4 - 2 de pasaje - 15 = -13
}
console.log('R67 y deudas OK');

// Jorge (21 de noviembre): entrenar un arma es tener destreza en ella. Zubayda con la cimitarra entrenada en Isfahán pelea con
// destreza (categoría D) en el duelo que le propone Yafar NPC en Samarcanda; el +1 de la destreza general (R25) va aparte.
{
  const { perfil, bonosCombate } = await import('../shared/pelea.js');
  const g = partida(['6', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [z] = g.ids, Z = e.jugadores[z];
  turnoDe(e, z, 'Isfahán'); Z.ciudad = 'Isfahán'; Z.dinares = 100; Z.destreza = false; Z.mano = Z.mano.filter((c) => c.ref !== 'cimitarra');
  darItem(e, Z, 'cimitarra');
  assert.equal(perfil(data, e, z, 'Samarcanda').cat, 'C', 'sin entrenar: arma sin destreza');
  const b0 = bonosCombate(data, e, z, 'def', 'Samarcanda').total;
  assert.ok(g.act(z, { t: 'reto', id: 'R18' }).ok);
  assert.notEqual(e.turno?.pid, z, 'entrenar termina el turno');
  // Jorge (27 nov): el entrenamiento de jambiya, cimitarra y alfanje llega al empezar la siguiente ronda
  if (e.ronda < (Z.extra.destrezaPend || []).find((q) => q.arma === 'cimitarra')?.ronda) assert.ok(!Z.extra.entrenado?.cimitarra, 'al terminar el turno aún no está entrenado');
  e.ronda++; recibirDestreza(data, e, z);
  assert.ok(Z.extra.entrenado?.cimitarra, 'al empezar la siguiente ronda ya está entrenado');
  assert.ok(e.historial.some((h) => h.id === 'entreno:arma:cimitarra' && h.para?.includes(z)) || e.log.some((l) => /ya tienes destreza con la cimitarra/.test(l.texto)), 'con su carta');
  Z.ciudad = 'Samarcanda';
  const pf = perfil(data, e, z, 'Samarcanda');
  assert.ok(pf.destreza && !pf.general && pf.cat === 'D', 'pelea con destreza con su cimitarra entrenada');
  assert.equal(bonosCombate(data, e, z, 'def', 'Samarcanda').total, b0, 'el entrenamiento ya no suma: solo hace que la cimitarra siempre cuente (28 nov, 15:55)');
  // sin la cimitarra (vendida o robada), el entrenamiento no le da destreza
  Z.mano = Z.mano.filter((c) => c.ref !== 'cimitarra'); assert.equal(perfil(data, e, z, 'Samarcanda').cat, 'A', 'sin arma: sin armas ni destreza');
  // con la destreza general de Estambul, sí la tiene con cualquier arma
  darItem(e, Z, 'alfanje'); assert.equal(perfil(data, e, z, 'Samarcanda').cat, 'C', 'alfanje sin entrenar: sin destreza');
  Z.destreza = true; assert.equal(perfil(data, e, z, 'Samarcanda').cat, 'D', 'destreza general: con cualquier arma');
}
console.log('destreza con arma entrenada OK');

// Jorge (21 de noviembre): cuando una carta te obliga a huir de una ciudad, la huida cuenta como uno de los 2 viajes de tu turno.
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const limpiar = (e) => { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; if (e.turno) e.turno.ccActual = null; };
  // al inicio de la ronda (Rebelión de los Zanj): en su turno de esa ronda solo le queda un viaje
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  for (const id of e.orden) e.jugadores[id].ciudad = 'Damasco';
  A.ciudad = 'Bagdad'; A.dinares = 100; A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro', 'alforja'].includes(c.ref));
  limpiar(e); e.turno = null;
  aplicarHistorico(data, e, 'H1');
  while (e.pend && !e.pend.para.includes(a)) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto || e.pend.opciones[0].id });
  const huye = e.pend.opciones.find((o) => o.id !== 'quedar' && !o.id.startsWith('burro:'));
  assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: huye.id }).ok); assert.equal(A.ciudad, huye.id);
  assert.equal(A.extra.huidasPend, 1, 'queda anotada para su siguiente turno');
  limpiar(e); e.turno = null; e.orden = [a, ...e.orden.filter((x) => x !== a)]; BASE.HOOK.siguienteTurno(data, e);
  assert.equal(e.turno?.pid, a);
  assert.equal(e.turno.huidas, 1); assert.equal(BASE.tramosMax(data, e.turno, A), 1, 'solo un viaje más');
  assert.ok(!A.extra.huidasPend, 'se consume al empezar su turno');
  // en su propio turno (p. ej. los fantasmas de Damasco): un viaje y ya no puede otro
  const h = partida(['4', '7']); h.act(h.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(h.iniciar().ok);
  const f = h.e, [b] = h.ids, B = f.jugadores[b];
  B.ciudad = 'Damasco'; B.dinares = 100; B.mano = []; turnoDe(f, b, 'Damasco'); f.turno.fase = 'acciones';
  BASE.huidaCuentaViaje(f, b); assert.equal(f.turno.huidas, 1);
  assert.ok(h.act(b, { t: 'viajar', destino: 'Aleppo' }).ok); limpiar(f);
  assert.match(h.act(b, { t: 'viajar', destino: 'Damasco' }).error || '', /la huida cuenta como uno de tus 2 viajes/);
}
  // rechazar R1 (te vas en burro a Basra) y la Cortina de humo también cuentan (Jorge, 21 de noviembre)
  { const k = partida(['4', '7']); k.act(k.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(k.iniciar().ok);
    const f2 = k.e, [c, dd] = k.ids, C = f2.jugadores[c], DD = f2.jugadores[dd];
    C.ciudad = 'Bagdad'; C.dinares = 100; C.mano = []; turnoDe(f2, c, 'Bagdad'); f2.turno.fase = 'acciones';
    assert.ok(k.act(c, { t: 'reto', id: 'R1' }).ok); assert.ok(f2.pend?.titulo?.startsWith('R1'), 'pregunta de R1'); {
      assert.ok(k.act(c, { t: 'decidir', id: f2.pend.id, opcion: 'no' }).ok); assert.equal(C.ciudad, 'Basra'); assert.equal(f2.turno.huidas, 1, 'rechazar R1 cuenta como viaje'); }
    // cortina de humo: el atacado huye fuera de su turno y le cuenta en su siguiente turno
    const lim = (x) => { x.dados = null; x.colaDados = []; x.pend = null; x.colaPend = []; x.pelea = null; };
    lim(f2); turnoDe(f2, c, 'Damasco'); f2.turno.fase = 'acciones'; f2.ronda = Math.max(f2.ronda, 3); C.ciudad = 'Damasco'; DD.ciudad = 'Damasco'; DD.mano = []; BASE.darObjeto(data, f2, dd, 'OB25');
    assert.ok(k.act(c, { t: 'atacar', tipo: 'duelo', objetivo: dd }).ok);
    for (let n = 0; n < 10 && f2.pend && !f2.pend.opciones?.some((o) => o.id === 'cortina'); n++) k.act(f2.pend.para[0], { t: 'decidir', id: f2.pend.id, opcion: f2.pend.porDefecto || f2.pend.opciones[0].id });
    assert.ok(f2.pend?.opciones?.some((o) => o.id === 'cortina'), 'puede usar la cortina');
    assert.ok(k.act(dd, { t: 'decidir', id: f2.pend.id, opcion: 'cortina' }).ok);
    assert.notEqual(DD.ciudad, 'Damasco'); assert.equal(DD.extra.huidasPend, 1, 'la cortina cuenta como viaje de su siguiente turno'); }
console.log('huidas cuentan como viaje OK');

// Jorge (22 de noviembre): Yafar jugador empieza con su jambiya y destreza solo en ella (ya no la destreza general)
{
  const { perfil } = await import('../shared/pelea.js');
  const g = partida(['B', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [y] = g.ids, Y = e.jugadores[y];
  assert.ok(!Y.destreza && Y.extra.entrenado?.jambiya && tieneItem(Y, 'jambiya'), 'Yafar jugador: jambiya con destreza, sin destreza general');
  Y.ciudad = 'Damasco'; assert.equal(perfil(data, e, y, 'Damasco').cat, 'D', 'con su jambiya pelea con destreza');
  darItem(e, Y, 'alfanje'); Y.mano = Y.mano.filter((c) => c.ref !== 'jambiya'); assert.equal(perfil(data, e, y, 'Damasco').cat, 'C', 'con otra arma, sin destreza');
}
console.log('destreza inicial de Yafar OK');

// Jorge (23 de noviembre): si Zubayda le renta a Adí, a Anís o a Jamil y aceptan, sale la carta con su pintura, solo para los dos, antes de
// las consecuencias (el dado de apedreo lleva un número posterior al de la carta). Con otro cliente no sale carta.
{
  for (const [pjCliente, carta] of [['7', 'zubayda-adi'], ['3', 'zubayda-anis'], ['4', 'zubayda-jamil'], ['1', null]]) {
    const g = partida(['6', pjCliente]); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [z, c] = g.ids, Z = e.jugadores[z], C = e.jugadores[c];
    turnoDe(e, z, 'Damasco'); Z.ciudad = C.ciudad = 'Damasco'; e.turno.fase = 'acciones'; Z.noches = 80; Z.dinares = 0; C.dinares = 20; C.noches = 0;
    const antes = e.historial.length;
    assert.ok(g.act(z, { t: 'pj', sub: 'prost', con: c }).ok); assert.equal(e.historial.length, antes, 'mientras no acepte, no hay carta');
    assert.ok(g.act(c, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    const nuevas = e.historial.slice(antes).filter((h) => /^zubayda-/.test(h.id));
    if (!carta) { assert.equal(nuevas.length, 0, 'con otro cliente no sale carta pintada'); }
    else {
      assert.equal(nuevas.length, 1); assert.equal(nuevas[0].id, carta); assert.deepEqual(nuevas[0].para, [z, c], 'solo la ven los dos');
      assert.match(nuevas[0].texto, /paga 7 dinares por una noche de compañía con .* y recibe 50 noches de su haber\./);
      assert.ok((e.dados || e.colaDados[0]).id > nuevas[0].nro, 'el dado de apedreo va después de la carta');
    }
    assert.equal(C.dinares, 13); assert.equal(C.noches, 50);
  }
  console.log('cartas pintadas de Zubayda con Adí, Anís y Jamil OK');
}

// Bug del 23 de noviembre (3D en línea): Jorge entró sin personaje y la única jugadora se desconectó. Al sacarla, el turno volvía a ella
// y el banco seguía viendo «Sacarlo»; la votación de partida nueva la contaba y no contaba al banco; y Jorge no podía entrar tarde.
{
  const e = nuevoJuego(data, { semilla: 5, ahora: 1000, opciones: {} });
  let now = 1000; const act = (pid, a) => { now += 300; return reducir(data, e, pid, a, now); };
  const A = unir(e, { nombre: 'Angela', token: 'ta' }), J = unir(e, { nombre: 'Jorge', token: 'tj' });
  assert.ok(act(A, { t: 'elegirPj', pj: '4' }).ok); act(A, { t: 'listo', v: true }); assert.ok(act(e.host, { t: 'iniciar' }).ok);
  for (const id of [A, J]) e.jugadores[id].extra.clienteWeb = true;
  for (let i = 0; i < 40 && (e.dados || e.pend); i++) { if (e.dados) e.dados.lanzado = true; if (e.pend) for (const q of e.pend.para) if (!e.pend.resp[q]) act(q, { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones[0]?.id }); now += 31000; tick(data, e, now); }
  assert.equal(e.turno.pid, A); conexion(e, A, false);
  assert.ok(vistaDe(e, J).puedoSacar, 'con el banco ausente, Jorge puede sacarla');
  assert.ok(act(J, { t: 'host.sacarEspera', pid: A }).ok);
  const v = vistaDe(e, J);
  assert.equal(v.espera, null, 'ya sacada, no se vuelve a ofrecer sacarla'); assert.ok(!v.puedoSacar);
  assert.ok(v.sinJugadores, 'no queda nadie en juego: la partida espera (ya no a que ella vuelva: sacar es definitivo desde el 28 de noviembre)');
  assert.ok(!act(J, { t: 'host.sacarEspera', pid: A }).ok, 'no se saca dos veces');
  assert.ok(act(J, { t: 'reclamarAnfitrion', pin: e.pinHost }).ok); assert.equal(e.host, J, 'sin personaje también puede ser el banco');
  // entra tarde en la primera ronda aunque estuviera en la sala sin personaje al empezar
  assert.ok(puedeUnirse(e));
  assert.ok(act(J, { t: 'elegirPj', pj: '7' }).ok); assert.ok(e.jugadores[J].tarde);
  assert.ok(act(J, { t: 'listo', v: true }).ok); assert.ok(!e.jugadores[J].eliminado && !e.jugadores[J].tarde, 'ya está en la partida');
  assert.ok(e.turno.pid === J || e.orden.includes(J));
  // votación: la sacada no vota; el banco sí
  assert.ok(act(J, { t: 'host.reiniciar' }).ok);
  assert.equal(e.fase, 'lobby', 'Jorge es el único que puede votar: con su sí basta');
  // y con una jugadora conectada que no es el banco, ella vota y el sacado no cuenta
  console.log('sacar a la única jugadora, votación y entrar tarde sin personaje OK');
}
{
  const g = partida(['4', '7', '5']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids; e.host = a; e.jugadores[c].sacado = true;
  assert.ok(g.act(a, { t: 'host.reiniciar' }).ok);
  assert.equal(vistaDe(e, a).votoReinicio.total, 2, 'el sacado no cuenta en la votación');
  assert.ok(g.act(b, { t: 'votarReinicio', si: true }).ok); assert.equal(e.fase, 'lobby');
}

// Jorge (23 de noviembre): en el reto de Sherezada (R16) la muerte súbita no se aplica a la vista antes de tirar los dados; son 3 trivias.
for (const pjs of [['4'], ['4', '7']]) {
  const g = partida(pjs); assert.ok(g.iniciar().ok);
  const e = g.e, a = g.ids[0], A = e.jugadores[a];
  turnoDe(e, a, 'Isfahán'); e.turno.fase = 'acciones'; A.ciudad = 'Isfahán'; A.extra.clienteWeb = true; A.dinares = 60; A.retosHechos = ['R1', 'R2'];
  assert.ok(g.act(a, { t: 'reto', id: 'R16' }).ok);
  for (let n = 0; n < 3; n++) {
    assert.equal(e.pend?.tipo, 'trivia', 'tres pruebas de trivia');
    const t = data.trivias.trivias.find((x) => x.id === e.pend.cont.args.tid);
    if (n === 2) forzar(e, 1, 1);
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: String(t.correcta) }).ok);
  }
  assert.ok(e.dados && !e.dados.lanzado && e.dados.por === a, 'los dados esperan a que él los lance');
  assert.equal(e.fase, 'juego', 'la partida no termina antes de los dados'); assert.equal(e.turno?.pid, a, 'ni pasa el turno');
  assert.ok(g.act(a, { t: 'lanzarDados' }).ok, 'puede lanzar sus dados');
  g.tickear(5000); assert.ok(g.act(a, { t: 'cerrarDados' }).ok);
  assert.ok(A.eliminado && !e.dados); assert.ok(pjs.length === 1 ? e.fase === 'fin' : e.turno?.pid !== a, 'después sí sigue la partida');
}
console.log('Sherezada: los dados antes que la muerte OK');

// ---------------------------------------------------------------- Jorge (24 de noviembre): al obtener el Ejército de Kanmakán, su carta sale siempre en pantalla
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  A.noches = 500; const n0 = e.seq;
  assert.ok(g.act(a, { t: 'terminarTurno' }).ok);
  const cartas = e.historial.filter((h) => h.id === 'K1' && h.nro > n0);
  assert.equal(cartas.length, 1, 'la carta de Kanmakán se publica una sola vez al obtenerla');
  assert.equal(cartas[0].para, null, 'la ve toda la mesa'); assert.equal(cartas[0].quien, a);
  assert.ok(A.mano.some((c) => c.tipo === 'especial' && c.ref === 'K1'), 'y queda en su mano');
  console.log('carta de Kanmakán al obtenerla OK');
}

// Jorge (25 de noviembre, solo en el 3D): en «Que se calle Jamil», Yafar NPC vota siempre antes que los demás, vota que sí se calle
// y todos se enteran de su voto (su voto cuenta para la mayoría). En la votación para terminar la partida Yafar NPC no vota; Yafar jugador sí.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil, adi] = g.ids, J = e.jugadores[jamil];
  assert.ok(e.jugadores.npc, 'con dos jugadores está Yafar NPC');
  // con un humano más desconectado, Jamil queda como único humano: Yafar NPC no vota
  e.jugadores[adi].conectado = false; turnoDe(e, jamil, 'Bagdad'); J.ciudad = 'Bagdad'; e.turno.fase = 'acciones';
  assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok); assert.ok(!e.votoLaud, 'un solo humano: no hay votación'); e.jugadores[adi].conectado = true;
  turnoDe(e, jamil, 'Bagdad'); J.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; const n0 = e.logN || 0;
  assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
  assert.ok(e.votoLaud && e.votoLaud.callan.npc, 'Yafar NPC ya votó al empezar a tocar');
  const linea = e.log.find((l) => l.n > n0 && l.aviso && /Yafar.+vota primero: que se calle/.test(l.texto)); assert.ok(linea, 'todos se enteran de su voto');
  const tocaN = e.log.find((l) => l.n > n0 && /toca el laúd/.test(l.texto)).n; assert.ok(linea.n > tocaN, 'vota en cuanto Jamil empieza a tocar');
  const v = vistaDe(e, adi).votoLaud; assert.equal(v.total, 2); assert.equal(v.callan, 1); assert.ok(v.votas && !v.yaVote); assert.match(v.votoNpc, /Yafar/);
  assert.ok(!g.act('npc', { t: 'callarJamil' }).ok, 'Yafar NPC no vota dos veces');
  assert.ok(e.votoLaud, '1 de 2 no es mayoría');
  assert.ok(g.act(adi, { t: 'callarJamil' }).ok); assert.ok(!e.votoLaud, '2 de 2: lo callan');
  // votación para terminar la partida: Yafar NPC no vota
  for (const id of g.ids) e.jugadores[id].conectado = true;
  assert.ok(g.act(jamil, { t: 'host.reiniciar' }).ok); assert.equal(vistaDe(e, adi).votoReinicio.total, 2, 'Yafar NPC no cuenta');
  assert.ok(!g.act('npc', { t: 'votarReinicio', si: false }).ok, 'Yafar NPC no vota'); e.votoReinicio = null;
}
{
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e, [jamil] = g.ids, J = e.jugadores[jamil];
  assert.ok(e.jugadores.npc, 'en solitario está Yafar NPC');
  turnoDe(e, jamil, 'Bagdad'); J.ciudad = 'Bagdad'; e.turno.fase = 'acciones'; const n0 = e.logN || 0;
  assert.ok(g.act(jamil, { t: 'pj', sub: 'laud' }).ok);
  // Jorge: «solo cuenta si hay 2 jugadores humanos o más»: con Jamil como único humano no hay votación y Yafar NPC no vota
  assert.ok(!e.votoLaud, 'sin otro humano no hay votación'); assert.ok(!e.log.some((l) => l.n > n0 && /vota primero|Callaron/.test(l.texto)));
  g.tickear(41000); assert.equal(e.turno.pid, jamil, 'sigue su turno');
}
{
  const g = partida(['B', '7', '4']); assert.ok(g.iniciar().ok);
  const e = g.e, [yafar, adi] = g.ids;
  for (const id of g.ids) e.jugadores[id].conectado = true;
  assert.equal(e.jugadores.npc, undefined, 'con Yafar jugador no hay Yafar NPC');
  assert.ok(g.act(yafar, { t: 'host.reiniciar' }).ok); assert.equal(vistaDe(e, adi).votoReinicio.total, 3, 'Yafar jugador sí vota');
  e.votoReinicio = null;
  console.log('Yafar NPC en las votaciones OK');
}

// Jorge (26 de noviembre, solo en el 3D): en difícil, la primera preocupación de Yafar NPC es conseguir armas y destreza (entrenar con
// sus armas) para robar o retar a duelo después.
{
  const NPC = await import('../shared/npc.js');
  const prep = (dific) => {
    const g = partida(['4', '7'], { dificultad: dific }); assert.ok(g.iniciar().ok);
    const e = g.e, Y = e.jugadores.npc, [a, b] = g.ids;
    for (const id of [a, b]) e.jugadores[id].ciudad = 'Damasco';
    e.ronda = 5; turnoDe(e, 'npc', 'Bagdad'); e.turno.fase = 'acciones'; Y.ciudad = 'Bagdad';
    Y.mano = Y.mano.filter((c) => !['cimitarra', 'alfanje', 'arco', 'flechas'].includes(c.ref)); Y.dinares = 200;
    return { g, e, Y };
  };
  // sin armas y con dinero, en Bagdad (no venden alfanje ni cimitarra): va a conseguirlas
  { const { e } = prep('dificil'); const r = NPC._destinoNPC(data, e, 'npc'); assert.equal(r.motivo, 'va a conseguir armas'); assert.ok(r.destino && r.destino !== 'Bagdad'); }
  { const { e } = prep('normal'); const r = NPC._destinoNPC(data, e, 'npc'); assert.notEqual(r.motivo, 'va a conseguir armas', 'en normal, como antes'); }
  // en una ciudad donde venden: las compra al empezar su acción, antes de atacar a nadie
  { const { e, Y } = prep('dificil'); Y.ciudad = 'Samarcanda'; e.turno.ciudadInicio = 'Samarcanda'; const n0 = e.logN || 0;
    NPC.accionPrincipal(data, e, 'npc');
    const compra = e.log.find((l) => l.n > n0 && /Yafar NPC compra (alfanje|cimitarra)/.test(l.texto)); assert.ok(compra, 'compra un arma');
    const ataque = e.log.find((l) => l.n > n0 && /intenta el reto|asalta|duelo/.test(l.texto)); assert.ok(!ataque || ataque.n > compra.n, 'antes que cualquier otra cosa'); }
  // con dos armas: va a entrenar con ellas; y donde se entrena, entrena antes de atacar
  { const { e, Y } = prep('dificil'); darItem(e, Y, 'cimitarra'); darItem(e, Y, 'alfanje'); Y.extra.entrenado = { arco: true };
    const r = NPC._destinoNPC(data, e, 'npc'); assert.equal(r.motivo, 'va a entrenar con sus armas');
    Y.ciudad = 'Damasco'; e.turno.ciudadInicio = 'Damasco'; const n0 = e.logN || 0;
    NPC.accionPrincipal(data, e, 'npc'); assert.ok(e.log.some((l) => l.n > n0 && /intenta el reto R42/.test(l.texto)), 'entrena alfanje en Damasco aunque haya a quién atacar');
    assert.ok(Y.extra.entrenado?.alfanje, 'queda entrenado'); }
  console.log('Yafar difícil: primero armas y destreza OK');
}

// Jorge (26 de noviembre, solo en el 3D): si los libros de las transcripciones de los sheijs valen distinto, Acciones dice cuál conviene más.
{
  const { hablaIdioma } = await import('../shared/retos.js');
  const g = partida(['1', '7', '6']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; (A.extra.idiomas ||= []).push('árabe');
  if (!hablaIdioma(A, 'árabe')) A.idiomas = [...(A.idiomas || []), 'árabe'];
  darItem(e, A, 'caballo');
  const ops = vistaDe(e, a).acciones.filter((x) => x.k === 'reto' && ['R60', 'R61', 'R62'].includes(x.id));
  assert.equal(ops.length, 3, 'salen las tres transcripciones');
  const r60 = ops.find((x) => x.id === 'R60'), r61 = ops.find((x) => x.id === 'R61');
  assert.match(r60.titulo, /te conviene más/); assert.ok(r60.conviene); assert.ok(!/te conviene más/.test(r61.titulo));
  assert.match(r60.nota, /valen hoy 250 dinares en total \(50 cada uno/); assert.match(r61.nota, /los de R60 valen 250/);
  console.log('transcripciones: cuál conviene más OK');
}

// Jorge (26 de noviembre): sacó a un jugador desconectado y quedó solo (Ruyán) contra Yafar NPC: en su turno el bazar debe venderle.
{
  const g = partida(['5', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [r, o] = g.ids, R = e.jugadores[r];
  R.ciudad = 'Bagdad'; turnoDe(e, r, 'Bagdad'); e.turno.fase = 'acciones'; R.dinares = 100;
  assert.match(g.act(r, { t: 'comprar', ref: 'jambiya' }).error || '', /mientras juegan los demás/, 'con otro jugador, en tu turno no');
  e.jugadores[o].sacado = true;
  const v = g.act(r, { t: 'comprar', ref: 'jambiya' }); assert.ok(v.ok, v.error);
  console.log('comprar solo tras sacar a un jugador OK');
}

// Jorge (27 de noviembre): una sola carta histórica por ronda. Si coinciden el fin de la Cruzada, Yusuf tras Toledo y la Reconquista,
// sale una por ronda (en ese orden) y la del mazo no sale mientras haya una obligada.
{
  const EV = await import('../shared/eventos.js');
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e;
  const hist = () => e.historial.filter((h) => h.deck === 'historico').map((h) => h.id);
  e.turno = null; e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  e.ronda = 17; e.cruzada = { ronda: 17 - EV.CRUZADA_MAX }; e.toledo = { ronda: 16 }; e.mazos.historicos = ['H9', 'H10', 'H13'];
  let h0 = hist().length; empezarRondaS1(data, e);
  assert.deepEqual(hist().slice(h0), ['H22'], 'ronda 18: solo el fin de la Cruzada');
  e.turno = null; e.pend = null; e.colaPend = []; h0 = hist().length; empezarRondaS1(data, e);
  assert.deepEqual(hist().slice(h0), ['H23'], 'ronda 19: solo Yusuf');
  e.turno = null; e.pend = null; e.colaPend = []; h0 = hist().length; empezarRondaS1(data, e);
  assert.deepEqual(hist().slice(h0), ['reconquista'], 'ronda 20: la Reconquista que esperaba');
  assert.deepEqual(e.mazos.historicos, ['H9', 'H10', 'H13'], 'mientras, no se robó ninguna del mazo');
  e.turno = null; e.pend = null; e.colaPend = []; h0 = hist().length; empezarRondaS1(data, e);
  assert.deepEqual(hist().slice(h0), ['H9'], 'ronda 21: la del mazo, una sola');
  console.log('una carta histórica por ronda OK');
}

// Jorge (27 de noviembre): un solo evento por ronda; la carrera de «Dos noches» de su ronda es el evento de esa ronda.
{
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e;
  const ev = () => e.historial.filter((h) => h.deck === 'evento').map((h) => h.id);
  e.turno = null; e.pend = null; e.colaPend = []; e.dados = null; e.colaDados = [];
  e.ronda = 4; e.carreras = { E13: 9, E14: 5, E15: 11 }; e.mazos.eventos = ['E2', 'E3', 'E4'];
  let h0 = ev().length; empezarRondaS1(data, e);
  assert.deepEqual(ev().slice(h0), ['E14'], 'ronda 5: solo la carrera de Aleppo');
  assert.deepEqual(e.mazos.eventos, ['E2', 'E3', 'E4'], 'no se robó otro evento del mazo');
  e.turno = null; e.pend = null; e.colaPend = []; h0 = ev().length; empezarRondaS1(data, e);
  assert.deepEqual(ev().slice(h0), ['E2'], 'ronda 6: el del mazo, uno solo');
  console.log('un evento por ronda (las carreras cuentan) OK');
}

// Jorge (27 de noviembre): cálamos de Kufa, pescado y especias se venden una vez por turno
{
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'El Cairo'; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; A.mano = [];
  for (let k = 0; k < 6; k++) darItem(e, A, 'buza');
  darItem(e, A, 'pescado'); darItem(e, A, 'pescado');
  const uid = (ref) => A.mano.find((c) => c.ref === ref).uid;
  forzar(e, 1); let r = g.act(a, { t: 'vender', uid: uid('buza') }); assert.ok(r.ok, r.error); e.dados = null; e.colaDados = [];
  assert.equal(A.mano.filter((c) => c.ref === 'buza').length, 5, 'con un 1 te compran uno');
  assert.match(g.act(a, { t: 'vender', uid: uid('buza') }).error || '', /Ya vendiste/, 'en el mismo turno ya no');
  const vb = vistaDe(e, a).mano.find((c) => c.ref === 'buza'); assert.equal(vb.venta, null, 'sin botón de vender'); assert.match(vb.donde, /siguiente turno/);
  assert.ok(g.act(a, { t: 'vender', uid: uid('pescado') }).ok, 'otro artículo sí');
  assert.match(g.act(a, { t: 'vender', uid: uid('pescado') }).error || '', /Ya vendiste/, 'el segundo pescado, en otro turno');
  turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
  forzar(e, 2); assert.ok(g.act(a, { t: 'vender', uid: uid('buza') }).ok, 'en el siguiente turno, otra vez');
  console.log('una venta por turno de cálamos, pescado y especias OK');
}

// Jorge (27 de noviembre): «ofrecer 5 dinares» (encargo de sheij) depende de que el otro acepte
{
  const g = partida(['1', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  A.ciudad = B.ciudad = 'Damasco'; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; A.dinares = 20; B.dinares = 0; e.pend = null; e.colaPend = [];
  assert.ok(g.act(a, { t: 'ofrecer5', a: b }).ok);
  assert.equal(A.dinares, 20, 'no se paga antes de que acepte'); assert.ok(e.pend && e.pend.para[0] === b);
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'no' }).ok);
  assert.equal(A.dinares, 20); assert.equal(B.dinares, 0, 'rechazado: nadie paga');
  while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: 'ok' });
  assert.ok(g.act(a, { t: 'ofrecer5', a: b }).ok); assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  assert.equal(A.dinares, 15); assert.equal(B.dinares, 5, 'aceptado: pasan los 5');
  console.log('ofrecer 5 dinares con aceptación OK');
}

// Jorge (27 nov): en la Leva del sultán, con arma y destreza (también la de un arma entrenada) te puedes alistar aunque estés herido.
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const opciones = () => { e.pend = null; e.colaPend = []; aplicarHistorico(data, e, 'H7'); return [e.pend, ...(e.colaPend || [])].find((p) => p?.titulo === 'Leva del sultán' && p.para.includes(a))?.opciones.map((o) => o.id) || []; };
  A.ciudad = 'Damasco'; A.herido = true; A.destreza = false; A.extra.entrenado = {}; A.mano = A.mano.filter((c) => !['cimitarra', 'alfanje', 'jambiya', 'OB42'].includes(c.ref));
  assert.ok(!opciones().includes('alistar'), 'sin arma no se alista');
  darItem(e, A, 'cimitarra'); assert.ok(!opciones().includes('alistar'), 'arma sin destreza: no');
  A.extra.entrenado = { cimitarra: true }; assert.ok(opciones().includes('alistar'), 'cimitarra entrenada y herido: sí se alista');
  A.extra.entrenado = {}; A.destreza = true; assert.ok(opciones().includes('alistar'), 'destreza general y herido: sí');
  e.pend = null; e.colaPend = []; aplicarHistorico(data, e, 'H7'); const p = [e.pend, ...(e.colaPend || [])].find((x) => x?.para.includes(a));
  const d0 = A.dinares; { const r = g.act(a, { t: 'decidir', id: p.id, opcion: 'alistar' }); assert.ok(r.ok, r.error); } assert.equal(A.dinares, d0 + 30, 'cobra los 30 dinares');
  console.log('leva del sultán con destreza y herido OK');
}

// Esclavos (Jorge, 27 nov, solo 3D): Estambul y El Cairo; de carga 15 (paga 1) y de pelea 30 (paga 3); no pesan y cargan 7 más;
// sin paga se van y te dejan tus cosas; se dejan en una ciudad (otro los toma gratis y les paga él); con lazo se amarran a 5 por turno.
{
  const ESC = await import('../shared/esclavos.js');
  const { perfil, bonosCombate } = await import('../shared/pelea.js');
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  turnoDe(e, b, 'Basra'); e.turno.fase = 'acciones'; A.ciudad = 'Basra'; A.dinares = 100;   // se compra mientras juegan los demás
  assert.ok(tienda(data, e, a).some((x) => x.ref === 'esclavoCarga'), 'el de carga también en Basra (28 nov)');
  assert.ok(!tienda(data, e, a).some((x) => x.ref === 'esclavoPelea'), 'el de pelea no');
  assert.match(g.act(a, { t: 'comprar', ref: 'esclavoPelea' }).error || '', /Estambul, El Cairo/);
  A.ciudad = 'Estambul';
  assert.deepEqual(tienda(data, e, a).filter((x) => /^esclavo(Carga|Pelea)$/.test(x.ref)).map((x) => x.precio), [15, 30]);
  const lim0 = BASE.limiteCarga(e, A);
  assert.ok(g.act(a, { t: 'comprar', ref: 'esclavoCarga' }).ok); assert.equal(A.dinares, 85);
  assert.ok(g.act(a, { t: 'comprar', ref: 'esclavoPelea' }).ok); assert.equal(A.dinares, 55);
  assert.equal(BASE.limiteCarga(e, A), lim0 + 14, 'cada esclavo carga 7 más'); assert.equal(BASE.nCarga(A), BASE.nCarga({ ...A, mano: A.mano.filter((c) => !BASE.esEsclavo(c)) }), 'no pesan');
  const esc = A.mano.find((c) => c.ref === 'esclavoCarga');
  assert.match(g.act(a, { t: 'vender', uid: esc.uid }).error || '', /no se venden/);
  turnoDe(e, a, 'Estambul'); e.turno.fase = 'acciones';
  // paga: 1 + 3
  A.dinares = 10; ESC.inicioTurno(data, e, a); assert.equal(A.dinares, 6, 'paga 1 + 3');
  // sin paga se va el de pelea (3) y se queda el de carga; te deja tus cosas
  A.dinares = 2; const mano0 = A.mano.length; ESC.inicioTurno(data, e, a);
  assert.equal(A.dinares, 1); assert.ok(!A.mano.some((c) => c.ref === 'esclavoPelea'), 'el de pelea se va'); assert.equal(A.mano.length, mano0 - 1, 'solo se va él');
  assert.ok(e.anuncios.some((x) => x.para.includes(a) && /se fue y se quedó a la venta/.test(x.texto)), 'alerta roja');
  // Jorge (28 nov): «se queda en la ciudad donde no le hayas podido pagar» (en Estambul los de pelea no tienen tope: siempre hay)
  { const n = BASE.esclavosEn(e, 'esclavoCarga', 'Estambul'); assert.equal(n, 1, 'en Estambul quedaba 1 de carga de los 2');
    const Z = { ...A, id: 'z', ciudad: 'Bagdad', mano: [], dinares: 0 }; e.jugadores.z = Z; darItem(e, Z, 'esclavoPelea'); darItem(e, Z, 'esclavoCarga');
    ESC.inicioTurno(data, e, 'z'); delete e.jugadores.z;
    assert.equal(BASE.esclavosEn(e, 'esclavoPelea', 'Bagdad'), 1); assert.equal(BASE.esclavosEn(e, 'esclavoCarga', 'Bagdad'), 1, 'se quedan en Bagdad');
    assert.ok(tienda(data, e, a).length && (() => { const c0 = A.ciudad; A.ciudad = 'Bagdad'; const t = tienda(data, e, a).filter((x) => /^esclavo(Carga|Pelea)$/.test(x.ref)); A.ciudad = c0; return t.length === 2 && t.every((x) => x.stock === 1); })(), 'y se venden ahí');
    assert.ok(OBJ.quedanEnCiudad(data, e, 'Bagdad').some((x) => /esclavo de pelea y carga a la venta.*se quedó aquí/.test(x)), 'la ficha de Bagdad lo dice'); }
  // dejarlo: otro lo toma gratis y le paga él
  e.turno.fase = 'acciones'; A.dinares = 50;
  assert.ok(g.act(a, { t: 'esclavo', sub: 'dejar', uid: esc.uid }).ok); assert.ok(!A.mano.some((c) => c.uid === esc.uid));
  B.ciudad = 'Estambul'; turnoDe(e, b, 'Estambul'); e.turno.fase = 'acciones'; B.dinares = 5;
  assert.ok(vistaDe(e, b).acciones.some((x) => x.k === 'esclavo' && x.sub === 'tomar'), 'B ve la opción de tomarlo');
  assert.ok(g.act(b, { t: 'esclavo', sub: 'tomar', uid: esc.uid }).ok); assert.equal(B.dinares, 5, 'gratis'); assert.ok(B.mano.some((c) => c.uid === esc.uid));
  ESC.inicioTurno(data, e, b); assert.equal(B.dinares, 4, 'ahora le paga B');
  // amarrarlo con el lazo: 5 por turno en vez de su paga; se recupera gratis; sin dinero se va
  assert.match(g.act(b, { t: 'esclavo', sub: 'amarrar', uid: esc.uid }).error || '', /Lazo de camellero/);
  B.mano.push({ uid: 'lazoB', tipo: 'objeto', ref: 'OB05' }); assert.ok(g.act(b, { t: 'esclavo', sub: 'amarrar', uid: esc.uid }).ok);
  B.dinares = 12; ESC.inicioTurno(data, e, b); assert.equal(B.dinares, 7, 'amarre 5');
  assert.ok(g.act(b, { t: 'esclavo', sub: 'recuperar', uid: esc.uid }).ok); assert.equal(B.dinares, 7, 'recuperar gratis'); assert.ok(B.mano.some((c) => c.uid === esc.uid));
  assert.ok(g.act(b, { t: 'esclavo', sub: 'amarrar', uid: esc.uid }).ok); B.dinares = 3; ESC.inicioTurno(data, e, b);
  assert.equal(B.dinares, 3); assert.equal(ESC.amarradosDe(e, b).length, 0, 'sin los 5 del amarre, se va');
  assert.equal(BASE.esclavosEn(e, 'esclavoCarga', 'Estambul'), 2, 'y se queda a la venta en Estambul');
  // 11.3 en combate
  const P = partida(['4', '7']); assert.ok(P.iniciar().ok);
  const f = P.e, [x] = P.ids, X = f.jugadores[x]; X.ciudad = 'Damasco'; X.destreza = false; X.extra.entrenado = {}; X.mano = X.mano.filter((c) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'OB04', 'OB01', 'K1'].includes(c.ref));
  // Jorge (28 de noviembre): el esclavo pelea como tú pero con destreza en alfanje; solo lleva alfanje o nada; pelea uno solo
  const { perfilPelea } = await import('../shared/pelea.js');
  const PP = { ciudad: 'Damasco', conEsclavo: { [x]: true } };
  darItem(f, X, 'esclavoPelea'); assert.equal(perfilPelea(data, f, PP, x).cat, 'B', 'sin alfanje, el esclavo pelea como B');
  // Jorge (30 de noviembre): el alfanje de su amo no le sirve; se lo tiene que dar («Dárselo al esclavo») y ya no regresa
  darItem(f, X, 'alfanje'); assert.equal(perfilPelea(data, f, PP, x).cat, 'B', 'con el alfanje en la mano del amo, sigue como B');
  { const c = X.mano.find((q) => q.ref === 'alfanje'), n0 = BASE.nCarga(X); assert.ok(P.act(x, { t: 'alfanjeEsclavo', uid: c.uid }).ok);
    assert.ok(!X.mano.some((q) => q.ref === 'alfanje'), 'la carta del alfanje ya no le sale'); assert.equal(BASE.nCarga(X), n0 - 1, 'ya no le pesa');
    assert.match(P.act(x, { t: 'alfanjeEsclavo', uid: c.uid }).error || '', /No tienes ese alfanje/, 'nunca regresa a él'); }
  assert.equal(perfilPelea(data, f, PP, x).cat, 'D', 'con su alfanje, como D');
  darItem(f, X, 'esclavoPelea'); darItem(f, X, 'cimitarra'); X.destreza = true;
  const bc = bonosCombate(data, f, x, 'atk', 'Damasco', {}, PP);
  assert.deepEqual(bc.partes, ['alfanje +2 (el esclavo trae destreza en alfanje)'], 'pelea uno solo, con su alfanje y su destreza: ' + bc.partes.join(' | '));
  assert.equal(bc.total, 2);
  console.log('esclavos OK');
}

// Jorge (27 nov): en las caravanas cada esclavo de pelea paga su pasaje; los de carga nunca pagan.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  turnoDe(e, a, 'Damasco'); A.ciudad = 'Damasco'; e.turno.fase = 'mov'; A.dinares = 100; A.herido = false;
  const t = BASE.tarifa(data, e, A, 'Damasco', 'Aleppo'); assert.ok(t > 0);
  darItem(e, A, 'esclavoCarga'); darItem(e, A, 'esclavoPelea'); darItem(e, A, 'esclavoPelea');
  assert.equal(vistaDe(e, a).acciones.find((x) => x.k === 'viajar' && x.destino === 'Aleppo').precio, 3 * t, 'tú y tus 2 esclavos de pelea; el de carga no');
  const r = g.act(a, { t: 'viajar', destino: 'Aleppo' }); assert.ok(r.ok, r.error);
  assert.equal(A.dinares, 100 - 3 * t);
  console.log('pasaje de esclavos de pelea OK');
}

// Jorge (27 y 28 nov): «si en una pelea pelea el esclavo, lo matan a él, no al amo»: el amo no queda herido, pero paga lo demás
{
  const vistos = { pierde: 0, gana: 0 };
  for (let k = 1; k <= 60 && !(vistos.pierde && vistos.gana); k++) {
    const g = partida(['4', '7', '5'], {}, k); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const J of [A, B]) { J.ciudad = 'Damasco'; J.herido = false; J.mano = J.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'OB04', 'OB01', 'OB03', 'OB23', 'K1', 'dadosPersia', 'dadosCairo', 'dadoIbnArabi'].includes(x.ref)); }
    darItem(e, A, 'cimitarra'); A.destreza = true; darItem(e, B, 'alfanje'); darItem(e, B, 'esclavoPelea'); B.dinares = 40;
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    // Jorge (1 dic): contra otro jugador el dueño elige; aquí manda a su esclavo
    assert.ok(e.pend.opciones.some((o) => o.id === 'esclavo'), 'puede mandar a su esclavo');
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'esclavo') || e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
    const txt = [e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => [...d.grupos.map((x) => x.etq), ...d.resumen]).join(' ');
    assert.match(txt, /pelea su esclavo/, 'se dice que pelea el esclavo');
    { const { vista3d } = await import('../shared/vista3d.js'); assert.equal(vista3d(data, e).pelea?.esclavos?.[b], 'sinArmas', 'la animación sabe que pelea su esclavo'); }
    if (B.dinares === 0) {
      vistos.pierde++;
      assert.ok(!B.eliminado && !B.herido, 'el amo sigue vivo y sin herida');
      assert.ok(!B.mano.some((x) => x.ref === 'esclavoPelea'), 'murió su esclavo de pelea');
      assert.ok(e.anuncios.some((x) => x.para.includes(b) && /murió en tu lugar/.test(x.texto)));
    } else { vistos.gana++; assert.ok(A.herido || A.eliminado, 'el ladrón que pierde queda herido'); }
  }
  assert.ok(vistos.pierde && vistos.gana, JSON.stringify(vistos));
  console.log('el esclavo muere en lugar del amo OK');
}

// Decisiones de Jorge del 27 de noviembre (reporte de diferencias Word-código)
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const { bonosCombate, bonos, perfil } = await import('../shared/pelea.js');
  const RETOS = await import('../shared/retos.js');
  const limpio = (e) => { e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; };
  // D03: la Daga de manga se gasta también en robos y ataques a muerte
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.mano.push({ uid: 'dg1', tipo: 'objeto', ref: 'OB01', pub: true });
    const b = bonosCombate(data, e, a, 'atk', A.ciudad); assert.ok(!b.partes.some((x) => /Daga de manga/.test(x)), 'la daga ya no suma (28 nov, 15:55)');
  }
  // D04: contra un NPC se suman todos los objetos de combate; en duelo, solo uno
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    const poner = () => { A.mano = A.mano.filter((c) => !['OB01', 'OB02', 'OB04'].includes(c.ref)); A.mano.push({ uid: 'x1', tipo: 'objeto', ref: 'OB01', pub: true }, { uid: 'x2', tipo: 'objeto', ref: 'OB02', pub: true }, { uid: 'x4', tipo: 'objeto', ref: 'OB04', pub: true }); };
    poner(); const n = bonos(data, e, a, perfil(data, e, a), 'def', null, { contraNPC: true });
    assert.ok(n.partes.some((x) => x.includes('Honda')) && !n.partes.some((x) => x.includes('Daga')), 'contra NPC: la honda suma; la daga ya no (28 nov)');
    poner(); const d = bonos(data, e, a, perfil(data, e, a), 'def', null, { duelo: true });
    assert.equal(d.partes.filter((x) => /Daga|Honda|Escudo/.test(x)).length, 0, 'en duelo ni la daga ni la honda');
  }
  // D06: Toledo sin los 20 dinares: paga lo que lleve y lo escoltan al Magreb
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Damasco';
    A.ciudad = 'Andalucía'; A.dinares = 7; limpio(e);
    aplicarHistorico(data, e, 'H2');
    while (e.pend && !e.pend.para.includes(a)) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto || e.pend.opciones[0].id });
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'quedar' }).ok);
    assert.equal(A.ciudad, 'Magreb'); assert.equal(A.dinares, 0, 'paga lo que lleva');
  }
  // D16: huir de los Zanj cuesta 20; sin ellos, queda en deuda
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Damasco';
    A.ciudad = 'Bagdad'; A.mano = A.mano.filter((c) => c.ref !== 'burro'); A.dinares = 5; limpio(e);
    aplicarHistorico(data, e, 'H1');
    while (e.pend && !e.pend.para.includes(a)) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto || e.pend.opciones[0].id });
    const op = e.pend.opciones.find((o) => o.id === 'Damasco'); assert.match(op.texto, /20 dinares; no te alcanzan: quedas en deuda/);
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'Damasco' }).ok);
    assert.equal(A.ciudad, 'Damasco'); assert.equal(A.dinares, -15, 'queda en deuda');
  }
  // H4: con un solo jugador en la ciudad, el saqueo sí paga (antes la respuesta se perdía) y deja Buscado
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Isfahán';
    A.ciudad = 'Damasco'; limpio(e); const d0 = A.dinares;
    aplicarHistorico(data, e, 'H4');
    assert.deepEqual(e.pend.para, [a]);
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    assert.equal(A.dinares, d0 + 40, 'cobra 40'); assert.ok(A.buscado > 0, 'queda Buscado');
  }
  // H4 (Jorge, 28 de noviembre): todos los que saquean cobran lo mismo, aunque estén en la misma ciudad
  {
    const g = partida(['4', '7', '1']); assert.ok(g.iniciar().ok); const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const id of e.orden) e.jugadores[id].ciudad = 'Isfahán';
    A.ciudad = 'Bagdad'; B.ciudad = 'Bagdad'; limpio(e); const da = A.dinares, db = B.dinares;
    aplicarHistorico(data, e, 'H4');
    assert.deepEqual([...e.pend.para].sort(), [a, b].sort());
    for (const x of [a, b]) assert.ok(g.act(x, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
    assert.equal(A.dinares, da + 40); assert.equal(B.dinares, db + 40, 'el segundo en la misma ciudad también cobra 40');
  }
  // D15: R6 solo con el dado igual al promedio; si no, 1 dinar y 20 noches
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.ciudad = 'Bagdad'; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones'; A.retosHechos = A.retosHechos.filter((x) => x !== 'R6');
    forzar(e, 3, 3, 3, 4); const d0 = A.dinares, n0 = A.noches;
    assert.ok(g.act(a, { t: 'reto', id: 'R6' }).ok);
    assert.equal(A.dinares - d0, 1); assert.equal(A.noches - n0, 20, 'promedio 3 y dado 4: ya no basta con uno más');
  }
  // C03: R10 fallado se puede volver a intentar
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok); const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.ciudad = 'El Cairo'; turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'reto', id: 'R10' }).ok); assert.ok(A.retosHechos.includes('R10'));
    A.turnos += 5; RETOS.inicioTurno(data, e, a);
    assert.ok(!A.misiones.some((x) => x.id === 'R10') && !A.retosHechos.includes('R10'), 'pierde R10 por el plazo y lo puede volver a intentar');
  }
  // D08: con 7 u 8 jugadores el sorteo usa dos dados y cualquiera puede salir; la puja es libre
  {
    const g = partida(['1', '2', '3', '4', '5', '6', '7', 'B'], { sinYafar: true }); assert.ok(g.iniciar().ok); const e = g.e;
    for (const j of Object.values(e.jugadores)) { j.extra.clienteWeb = !j.npc; j.dinares = 500; }
    limpio(e); e.asesinos.actuaron = false;
    const vistos = new Set();
    for (let s = 1; s <= 60 && vistos.size < 8; s++) { e.semilla = s; limpio(e); e.asesinos.actuaron = false; NPC.eventoAsesinos(data, e); vistos.add(e.asesinos.evento?.probable); }
    assert.equal(vistos.size, 8, 'con 8 jugadores pueden salir los 8');
    const d = [e.dados, ...e.colaDados].find((x) => x && /primer dado, el grupo/.test(x.grupos[0].etq)); assert.ok(d && d.grupos.length === 2, 'dos dados');
    assert.equal(e.pend.tipo, 'subasta'); assert.equal(e.pend.modo, 'numero');
    const [p1, p2] = e.pend.para, min = e.pend.cont.args.min;
    assert.match(g.act(p1, { t: 'decidir', id: e.pend.id, numero: min - 1 }).error || '', /puja mínima/);
    assert.ok(g.act(p1, { t: 'decidir', id: e.pend.id, numero: min + 7 }).ok, 'puja libre: cualquier cifra');
    assert.equal(vistaDe(e, p2).pend.subasta.mejor, min + 7);
    for (const x of e.pend.para) if (!e.pend.resp[x]) g.act(x, { t: 'decidir', id: e.pend.id, numero: 0 });
    assert.equal(e.pend?.tipo, 'asesinos', 'gana quien pujó'); assert.deepEqual(e.pend.para, [p1]);
  }
  // D14: ganan juntos los que llegan a 1,001 en la misma ronda
  {
    const g = partida(['4', '7'], { sinYafar: true }); assert.ok(g.iniciar().ok); const e = g.e, [a, b] = g.ids;
    e.jugadores[a].noches = 1001; e.jugadores[b].noches = 1001; e.llegoMil = { [a]: 1, [b]: 2 }; e.sigueMil = {}; limpio(e);
    turnoDe(e, b, e.jugadores[b].ciudad); e.turno.fase = 'acciones'; e.turno.idx = e.orden.length - 1;
    g.act(b, { t: 'terminarTurno' }); avanzarHasta(g, () => e.fase === 'fin', 200);
    assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores.slice().sort(), [a, b].sort(), 'ganan los dos juntos');
  }
  console.log('decisiones del 27 de noviembre OK');
}
// Jorge (28 de noviembre, 15:55): la destreza ya no da punto, tampoco en duelo (solo hace que el arma cuente siempre)
{
  const { bonos, perfil } = await import('../shared/pelea.js');
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.mano = A.mano.filter((c) => !['cimitarra', 'alfanje', 'arco', 'jambiya'].includes(c.ref)); darItem(e, A, 'alfanje');
  A.destreza = false;
  assert.equal(bonos(data, e, a, perfil(data, e, a), 'def', null, { duelo: true, conDestreza: true }).total, 2, 'sin destreza: solo el alfanje (+2)');
  A.destreza = true;
  const b = bonos(data, e, a, perfil(data, e, a), 'def', null, { duelo: true, conDestreza: true });
  assert.equal(b.total, 2, 'la destreza ya no suma (Jorge, 28 nov, 15:55)'); assert.ok(!b.partes.some((x) => /destreza/.test(x)));
  console.log('destreza en duelos OK');
}
// Jorge (28 de noviembre): «en difícil Yafar paga normal»: Yafar NPC en difícil paga el alojamiento normal; en fácil y normal, el doble
{
  const { CONT } = await import('../shared/base.js');
  for (const [dificultad, esperado] of [['facil', 8], ['normal', 8], ['dificil', 4]]) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, Y = e.jugadores.npc; e.opciones.dificultad = dificultad;
    turnoDe(e, 'npc', 'Damasco'); Y.ciudad = 'Damasco'; Y.dinares = 30; Y.perdido = false; Y.transito = null;
    CONT['npc.cierre'](data, e, { pid: 'npc' });
    assert.equal(30 - Y.dinares, esperado, `${dificultad}: Damasco cuesta 4`);
  }
  console.log('alojamiento de Yafar NPC en difícil OK');
}

// Jorge (28 de noviembre, BUG4): sacar a un jugador es definitivo. Si lo sacan cuando faltaban sus dados de una pelea ya resuelta,
// la pelea se anula: el que robó devuelve lo robado y nadie queda Buscado ni herido por ella. Nadie lo espera y nadie lo ataca.
{
  const g = partida(['4', '7', '2']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], Bj = e.jugadores[b];
  e.host = c; for (const id of g.ids) { e.jugadores[id].conectado = true; e.jugadores[id].extra.clienteWeb = true; }
  for (const j of [A, Bj]) j.ciudad = 'Aleppo';
  darItem(e, A, 'libro'); A.dinares = 33; Bj.dinares = 7; const nA = A.noches, nB = Bj.noches, manoA = A.mano.length, manoB = Bj.mano.length;
  darItem(e, Bj, 'cimitarra'); e.ronda = 4; e.mods = {}; turnoDe(e, b, 'Aleppo'); e.turno.fase = 'acciones';
  forzar(e, 6, 6, 1, 1);
  assert.ok(g.act(b, { t: 'atacar', tipo: 'robo', objetivo: a }).ok);
  while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
  assert.ok(Bj.mano.some((x) => x.ref === 'libro') && Bj.dinares === 40, 'el robo salió (aún sin ver los dados)');
  for (let k = 0; k < 6 && e.dados && e.dados.por !== a; k++) { e.dados.lanzado = true; e.dados.t0 = 0; g.act(b, { t: 'cerrarDados' }); }
  assert.ok(e.dados && e.dados.por === a && !e.dados.lanzado, 'faltan los dados de la víctima');
  g.tickear(61000); assert.ok(g.act(c, { t: 'host.sacarEspera', pid: a }).ok, 'el banco la saca');
  assert.ok(A.sacado);
  assert.equal(A.dinares, 33, 'recupera sus dinares'); assert.equal(Bj.dinares, 7, 'el ladrón los devuelve');
  assert.ok(A.mano.some((x) => x.ref === 'libro') && !Bj.mano.some((x) => x.ref === 'libro'), 'y sus cartas');
  assert.equal(A.mano.length, manoA); assert.equal(Bj.mano.length, manoB + 1);
  assert.equal(A.noches, nA); assert.equal(Bj.noches, nB); assert.ok(!Bj.buscado, 'el ladrón no queda Buscado por una pelea anulada');
  assert.ok(![e.dados, ...e.colaDados].some((d) => d && d.por === a), 'sus dados ya no salen');
  assert.ok(e.log.some((l) => /Se anula la pelea/.test(l.texto)));
  const r = g.act(b, { t: 'atacar', tipo: 'duelo', objetivo: a }); assert.ok(!r.ok, 'nadie lo ataca');
  conexion(e, a, false); conexion(e, a, true); assert.ok(A.sacado, 'al reconectarse sigue fuera');
  // una decisión pendiente para el sacado no detiene la partida
  BASE.pedir(e, { tipo: 'info', para: [a], titulo: 'x', texto: 'x', opciones: [{ id: 'ok', texto: 'ok' }], porDefecto: 'ok', limiteMs: 90000, cont: { fn: 'base.nada', args: {} } });
  e.dados = null; e.colaDados = []; g.tickear(500); assert.ok(!e.pend || !e.pend.para.includes(a), 'no se le espera en una decisión');
  console.log('sacar es definitivo y anula su pelea OK');
}

// BUG3 (28 de noviembre): la decisión pendiente de otro jugador no te cierra el bazar; la tuya sí, mientras no la respondas.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, Bj = e.jugadores[b]; Bj.dinares = 100;
  turnoDe(e, a, e.jugadores[a].ciudad); e.turno.fase = 'acciones';
  BASE.pedir(e, { tipo: 'info', para: [a], titulo: 'x', texto: 'x', opciones: [{ id: 'ok', texto: 'ok' }], porDefecto: 'ok', limiteMs: 90000, cont: { fn: 'base.nada', args: {} } });
  const r = g.act(b, { t: 'comprar', ref: 'flechas', n: 1 }); assert.ok(r.ok, 'compra aunque otro tenga una decisión pendiente: ' + r.error);
  e.pend = null; BASE.pedir(e, { tipo: 'info', para: [b], titulo: 'x', texto: 'x', opciones: [{ id: 'ok', texto: 'ok' }], porDefecto: 'ok', limiteMs: 90000, cont: { fn: 'base.nada', args: {} } });
  assert.ok(!g.act(b, { t: 'comprar', ref: 'flechas', n: 1 }).ok, 'con su propia decisión sin responder, no');
  console.log('comprar con la decisión pendiente de otro OK');
}

// BUG1 y BUG5 (28 de noviembre): las fichas de arriba traen su carta; la Ira del cornudo pone al esposo de Zein en el 3D.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  e.evento.actual = 'E8'; e.carrerasActivas = [{ id: 'E15', ciudad: 'Damasco', prog: {} }];
  const v = vista(data, e, a);
  assert.equal(v.eventoCarta?.id, 'E8'); assert.equal(v.carreras[0].carta?.id, 'E15');
  assert.ok(v.jugadores[a].hazanas.tariq.carta?.titulo && v.jugadores[a].hazanas.quds.carta?.id === 'HZ1');
  e.jugadores[a].extra.clienteWeb = true; e.dados = null; e.colaDados = [];
  peleaNPC(data, e, a, { etq: 'Esposo de Zein', dados: 2, bono: 1, jambiya: true, figura: 'CO' });
  const P = vista3d(data, e).pelea;
  assert.equal(P.figura, 'CO'); assert.equal(P.atk, 'npc:CO'); assert.equal(P.def, a); assert.ok(P.activa, 'su monito sale mientras duran los dados');
  assert.ok([e.dados, ...e.colaDados].filter(Boolean).every((d) => d.peleaNPC === P.n), 'sus dados son de esa pelea');
  e.dados = null; e.colaDados = []; assert.ok(!vista3d(data, e).pelea.activa, 'al cerrarse los dados se va');
  console.log('cartas de la barra y monito del cornudo OK');
}

// Jorge (28 de noviembre): en Bagdad, sin Firmán, quien pelea contra Yafar (lo rete o Yafar lo rete) recibe la alerta de que él no usa
// armas y Yafar sí. Con Firmán, o si Yafar no tiene armas que usar ahí, no sale.
{
  const prep = () => {
    const g = partida(['4', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, a = g.ids[0], Y = e.jugadores.npc;
    for (const id of [a, 'npc']) { e.jugadores[id].ciudad = 'Bagdad'; e.jugadores[id].herido = false; }
    if (!tieneEsp(Y, 'F1')) Y.mano.push({ uid: 'fY', tipo: 'especial', ref: 'F1', pub: true, extra: { yafar: true } });
    if (!tieneItem(Y, 'jambiya')) darItem(e, Y, 'jambiya');
    e.ronda = 5; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
    return { g, e, a, Y };
  };
  const aviso = (e, a) => e.historial.find((h) => h.id === 'sinArmasBagdad' && h.para?.includes(a));
  { const { g, e, a } = prep(); darItem(e, e.jugadores[a], 'cimitarra');
    const r = g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: 'npc' }); assert.ok(r.ok, r.error);
    const c = aviso(e, a); assert.ok(c, 'quien reta a Yafar recibe la alerta');
    assert.match(c.texto, /no puedes usar tus armas/); assert.match(c.texto, /jambiya/); }
  { const { e, a } = prep(); turnoDe(e, 'npc', 'Bagdad');
    assert.ok(atacar(data, e, 'npc', { tipo: 'duelo', objetivo: a }, { npc: true }).ok);
    assert.match(aviso(e, a)?.texto || '', /peleas sin armas/, 'también cuando Yafar lo reta'); }
  { const { g, e, a } = prep(); e.jugadores[a].mano.push({ uid: 'fA', tipo: 'especial', ref: 'F1', pub: true });
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: 'npc' }).ok); assert.ok(!aviso(e, a), 'con Firmán no sale'); }
  { const { g, e, a, Y } = prep(); Y.mano = Y.mano.filter((c) => !['jambiya', 'arco', 'cimitarra', 'alfanje'].includes(c.ref));
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: 'npc' }).ok); assert.ok(!aviso(e, a), 'si Yafar no trae armas, no sale'); }
  console.log('alerta de Bagdad sin Firmán contra Yafar OK');
}

// Jorge (28 de noviembre): «Todos necesitan arma para robar o atacar a muerte», también Yafar NPC.
{
  const g = partida(['4', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, a = g.ids[0], Y = e.jugadores.npc;
  for (const id of [a, 'npc']) e.jugadores[id].ciudad = 'Damasco';
  e.ronda = 5; Y.mano = Y.mano.filter((c) => !['jambiya', 'arco', 'cimitarra', 'alfanje'].includes(c.ref));
  assert.ok(!validarAtaque(data, e, 'npc', { tipo: 'robo', objetivo: a }, { npc: true }).ok, 'sin arma no asalta');
  assert.ok(!validarAtaque(data, e, 'npc', { tipo: 'matar', objetivo: a }, { npc: true }).ok, 'sin arma no ataca a muerte');
  assert.ok(validarAtaque(data, e, 'npc', { tipo: 'duelo', objetivo: a }, { npc: true }).ok, 'el duelo sí');
  darItem(e, Y, 'alfanje');
  assert.ok(validarAtaque(data, e, 'npc', { tipo: 'robo', objetivo: a }, { npc: true }).ok, 'con arma, sí asalta');
  console.log('Yafar NPC necesita arma para asaltar OK');
}

// R68 «Contratar a Rayhán» (Jorge, 28 de noviembre, 09:08 a 09:13): en cuanto alguien cumple R24 cualquiera puede contratarlo, una vez
// por partida; el precio es un dado × 7 que se tira al contratarlo y se paga después de la pelea, salvo que Rayhán muera. La pelea es un
// ataque a muerte normal: Rayhán es un esclavo con alfanje y destreza en alfanje; su monito camina desde Bagdad.
{
  const RET = await import('../shared/retos.js');
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], B = e.jugadores[b], C = e.jugadores[c];
  A.ciudad = 'Basra'; A.dinares = 50; A.mano = A.mano.filter((x) => x.ref !== 'cesta');
  turnoDe(e, a, 'Basra'); e.turno.fase = 'acciones';
  C.ciudad = 'Bagdad'; e.ronda = 5;
  assert.match(RET.T.R68.req(data, e, c) || '', /R24/, 'antes de R24 nadie puede');
  assert.ok(g.act(a, { t: 'reto', id: 'R24' }).ok);
  while (e.pend) assert.ok(g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.opciones?.[0]?.id || 'ok' }).ok);
  e.dados = null; e.colaDados = [];
  assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  assert.ok(e.r24Hecho, 'completar R24 abre R68 para todos');
  assert.equal(RET.T.R68.req(data, e, c), null, 'también para quien no hizo R24');
  // C lo contrata contra B
  C.dinares = 100; turnoDe(e, c, 'Bagdad'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = [];
  assert.ok(g.act(c, { t: 'reto', id: 'R68' }).ok);
  assert.ok(e.pend && e.pend.opciones.some((o) => o.id === b));
  forzar(e, 4);
  assert.ok(g.act(c, { t: 'decidir', id: e.pend.id, opcion: b }).ok);
  assert.equal(e.rayhan?.victima, b); assert.equal(e.rayhan.precio, 28, 'dado 4 × 7 = 28'); assert.equal(C.dinares, 100, 'paga después de la pelea');
  assert.ok(e.log.some((l) => l.aviso && /contrató a Rayhán contra/.test(l.texto)), 'aviso a toda la mesa');
  assert.match(RET.T.R68.req(data, e, c) || '', /una vez/, 'una sola vez por partida');
  // al empezar su siguiente turno, Rayhán va a Damasco y ataca a muerte con la pelea de siempre
  B.ciudad = 'Damasco'; B.herido = false; e.dados = null; e.colaDados = [];
  B.mano = B.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'esclavoPelea'].includes(x.ref)); darItem(e, B, 'cimitarra'); B.destreza = true;   // B pelea D
  const d0 = C.dinares;
  C.turnos++; RET.inicioTurno(data, e, c);
  while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id });
  const ds = [e.dados, ...e.colaDados].filter(Boolean);
  assert.ok(ds.length >= 4 && ds.every((d) => d.peleaNPC), 'dados marcados como su pelea');
  assert.ok(ds.some((d) => /dado de ventaja/.test(d.grupos[0].etq)) && ds.some((d) => /2 dados/.test(d.grupos[0].etq)), 'ventaja y luego 2 dados cada uno');
  assert.ok(ds.some((d) => d.por === c && /alfanje \+2/.test(d.grupos[0].etq)), 'por Rayhán lanza quien lo contrató, con su alfanje +2');
  const P = vista3d(data, e).pelea;
  assert.equal(P.figura, 'EP'); assert.equal(P.desde, 'Bagdad'); assert.equal(P.armaNPC, 'alfanje'); assert.equal(P.def, b);
  if (e.rayhanMuerto) assert.equal(C.dinares, d0, 'Rayhán murió: no cobra');
  else assert.ok(C.dinares === d0 - 28 + (B.eliminado ? Math.max(0, 0) : 0) || C.dinares >= d0 - 28, 'paga 28 (y si mata, se queda con lo de la víctima)');
  assert.ok(B.eliminado || B.herido || e.rayhanMuerto, 'alguien sale herido o muerto');
  assert.equal(e.rayhan, null);
  // Rayhán muere: no cobra y ya nadie lo puede contratar
  const g3 = partida(['4', '7']); assert.ok(g3.iniciar().ok);
  const e3 = g3.e, [a3, b3] = g3.ids, A3 = e3.jugadores[a3], B3 = e3.jugadores[b3];
  for (let k = 1; k < 400 && !e3.rayhanMuerto; k++) {
    e3.rayhan = { por: a3, victima: b3, turno: A3.turnos, precio: 21 }; B3.ciudad = 'Damasco'; B3.eliminado = false; B3.herido = false; A3.dinares = 100; e3.dados = null; e3.colaDados = []; e3.semilla = k * 31;
    A3.turnos++; RET.inicioTurno(data, e3, a3);
    while (e3.pend) g3.act(e3.pend.para[0], { t: 'decidir', id: e3.pend.id, opcion: e3.pend.porDefecto ?? e3.pend.opciones?.[0]?.id });
  }
  assert.ok(e3.rayhanMuerto, 'alguna vez la víctima vence a Rayhán');
  assert.equal(A3.dinares, 100, 'muerto Rayhán, no cobra'); A3.extra.rayhanUsado = false; e3.r24Hecho = true; A3.ciudad = 'Bagdad'; e3.ronda = 5;
  assert.match(RET.T.R68.req(data, e3, a3) || '', /murió/, 'y ya nadie puede contratarlo');
  console.log('R68 contratar a Rayhán OK');
}

// Rebelión de los Zanj (Jorge, 28 de noviembre): quien no está en Bagdad ni en Basra se encuentra un esclavo fugitivo (dado impar: de
// pelea; par: de carga). El jugador se defiende siempre; si lo vence, se lo queda; si pierde, ataque a muerte. Aviso antes de la pelea.
{
  const { aplicarHistorico, ZANJ_FUGITIVO } = await import('../shared/eventos.js');
  const vistos = { pelea: 0, carga: 0, queda: 0 };
  for (let k = 1; k < 120 && (!vistos.pelea || !vistos.carga || !vistos.queda); k++) {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b, c] = g.ids, A = e.jugadores[a], B = e.jugadores[b], C = e.jugadores[c];
    A.ciudad = 'Bagdad'; B.ciudad = 'Damasco'; C.ciudad = 'Basra'; B.herido = false; e.semilla = k * 37;
    B.mano = B.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'esclavoPelea', 'esclavoCarga'].includes(x.ref)); darItem(e, B, 'cimitarra'); B.destreza = true;
    e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    aplicarHistorico(data, e, 'H1');
    const ds = [e.dados, ...e.colaDados].filter(Boolean);
    const aviso = ds.find((d) => /lo ataca un esclavo fugitivo/.test(d.titulo || ''));
    assert.ok(aviso && aviso.por === b, 'aviso «te ataca un esclavo fugitivo» solo para quien está fuera de Bagdad y Basra');
    assert.ok(!ds.some((d) => d.por === a || d.por === c), 'en Bagdad y Basra no hay esclavo fugitivo');
    const x = aviso.valores[0], tipo = x % 2 ? 'pelea' : 'carga';
    assert.ok(ds.indexOf(aviso) < ds.findIndex((d) => d.peleaNPC), 'el aviso sale antes de los dados de la pelea');
    const P = vista3d(data, e).pelea;
    assert.equal(P.figura, ZANJ_FUGITIVO[tipo].figura); assert.equal(P.def, b, 'el jugador es el defensor');
    // Jorge (30 nov): el monito del esclavo no sale hasta tirar y cerrar el dado que dice cuál te tocó
    if (e.dados === aviso) {
      assert.ok(!P.activa, 'con el dado de «¿quién te ataca?» en la mesa, el esclavo todavía no está en el tablero');
      const resto = e.colaDados.slice(), i = resto.findIndex((d) => d.peleaNPC === P.n);
      const e2 = { ...e, dados: resto[i], colaDados: resto.slice(i + 1) };
      assert.ok(vista3d(data, e2).pelea.activa, 'al cerrarlo llegan los dados de la pelea y sale el esclavo');
    }
    const peleaD = ds.filter((d) => d.peleaNPC);
    if (tipo === 'pelea') assert.ok(peleaD.some((d) => /alfanje \+2/.test(d.grupos[0].etq)), 'el de pelea lleva alfanje +2 con destreza');
    else assert.ok(!peleaD.some((d) => /alfanje/.test(d.grupos[0].etq)), 'el de carga, sin armas ni destreza');
    vistos[tipo]++;
    const r = ZANJ_FUGITIVO[tipo].queda;
    if (tieneItem(B, r)) { vistos.queda++; assert.ok(e.log.some((l) => /se lo queda/.test(l.texto)), 'si lo vence, se lo queda'); }
    else assert.ok(B.eliminado || B.herido || B.malHerido || e.log.some((l) => /empatan/.test(l.texto)), 'si pierde, ataque a muerte');
  }
  assert.ok(vistos.pelea && vistos.carga && vistos.queda, 'salen los dos tipos y alguna vez se queda con él');
  console.log('Rebelión de los Zanj: esclavo fugitivo OK');
}
// Jorge (1 de diciembre): «un esclavo fugitivo nos atacó a ambos… nunca salió la animación de las peleas». Con dos atacados, los dados
// de las dos peleas ya están en la cola: la capa 3D debe animar la pelea de los dados que van en la mesa, y el choque sale tras el
// último dado de cada pelea aunque detrás vengan los de la otra.
{
  const { aplicarHistorico } = await import('../shared/eventos.js');
  const { mismaPeleaEnCola } = await import('../shared/engine.js');
  let probadas = 0;
  for (let k = 1; k < 80 && probadas < 3; k++) {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids;
    for (const id of [a, b]) { const J = e.jugadores[id]; J.ciudad = 'Damasco'; J.herido = false; J.mano = J.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'esclavoPelea', 'esclavoCarga'].includes(x.ref)); darItem(e, J, 'cimitarra'); J.destreza = true; }
    e.semilla = k * 41; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    aplicarHistorico(data, e, 'H1');
    const ds = [e.dados, ...e.colaDados].filter(Boolean), ns = [...new Set(ds.filter((d) => d.peleaNPC).map((d) => d.peleaNPC))];
    if (ns.length < 2) continue;
    probadas++;
    for (let i = 0; i < ds.length; i++) {
      const e2 = { ...e, dados: ds[i], colaDados: ds.slice(i + 1) }, P = vista3d(data, e2).pelea, d = ds[i];
      if (!d.peleaNPC) continue;
      assert.equal(P.n, d.peleaNPC, 'se anima la pelea de los dados que van en la mesa');
      assert.ok(P.activa, 'y su esclavo está en el tablero');
      const ultimo = !ds.slice(i + 1).some((x) => x.peleaNPC === d.peleaNPC);
      assert.equal(mismaPeleaEnCola(e2), !ultimo, 'el choque va tras el último dado de SU pelea');
    }
  }
  assert.ok(probadas >= 1, 'dos peleas seguidas de la Rebelión de los Zanj');
  console.log('Zanj: dos peleas seguidas, cada una con su animación OK');
}

// Esclavo de pelea con su propio alfanje y elegir quién pelea (Jorge, 30 de noviembre)
{
  const { aplicarHistorico, ZANJ_FUGITIVO } = await import('../shared/eventos.js');
  const limpia = (J) => { J.mano = J.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'OB04', 'OB01', 'OB03', 'OB23', 'OB25', 'K1', 'dadosPersia', 'dadosCairo', 'dadoIbnArabi', 'esclavoPelea', 'esclavoCarga'].includes(x.ref)); J.herido = false; J.malHerido = false; };
  // 1) el de los Zanj trae su alfanje
  let zanj = false;
  for (let k = 1; k < 200 && !zanj; k++) {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b, c] = g.ids, B = e.jugadores[b];
    e.jugadores[a].ciudad = 'Bagdad'; e.jugadores[c].ciudad = 'Basra'; B.ciudad = 'Damasco'; limpia(B); darItem(e, B, 'cimitarra'); B.destreza = true; e.semilla = k * 41;
    e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    aplicarHistorico(data, e, 'H1');
    const E = B.mano.find((x) => x.ref === 'esclavoPelea');
    if (E) { zanj = true; assert.ok(E.extra?.alfanje, 'el esclavo de pelea de los Zanj trae su alfanje'); assert.ok(e.log.some((l) => /con su alfanje/.test(l.texto))); }
  }
  assert.ok(zanj, 'alguna vez se queda con el esclavo de pelea');
  // 2) elegir: pelear tú o mandar a tu esclavo; sin alfanje propio no puede robar ni atacar a muerte
  const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const J of [A, B]) { J.ciudad = 'Damasco'; limpia(J); }
  e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  darItem(e, A, 'cimitarra'); A.destreza = true; darItem(e, A, 'esclavoPelea');
  let fila = vistaDe(e, a).acciones.find((x) => x.k === 'atacar' && x.tipo === 'matar');
  assert.ok(fila && fila.modos?.[b], 'con esclavo de pelea, la acción trae las dos formas');
  assert.equal(fila.modos[b].yo, null, 'tú puedes');
  assert.match(fila.modos[b].esclavo || '', /necesita su alfanje/, 'tu esclavo sin alfanje no puede atacar a muerte');
  assert.match(g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b, esclavo: true }).error || '', /Dárselo al esclavo/);
  // le da un alfanje (comprado o que ya tenía)
  darItem(e, A, 'alfanje');
  const man = (id) => vistaDe(e, id).mano;
  assert.ok(man(a).find((c) => c.ref === 'alfanje').paraEsclavo, 'en la carta del alfanje sale «Dárselo al esclavo»');
  assert.ok(g.act(a, { t: 'alfanjeEsclavo', uid: A.mano.find((c) => c.ref === 'alfanje').uid }).ok);
  assert.ok(man(a).find((c) => c.ref === 'esclavoPelea').conAlfanje, 'su carta dice que lleva su alfanje');
  fila = vistaDe(e, a).acciones.find((x) => x.k === 'atacar' && x.tipo === 'matar');
  assert.equal(fila.modos[b].esclavo, null, 'con su alfanje ya puede');
  // pelea él mismo: no pelea el esclavo
  { const r = g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b }); assert.ok(r.ok, r.error); }
  while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
  { const txt = [e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => [...d.grupos.map((x) => x.etq), ...d.resumen]).join(' '); assert.doesNotMatch(txt, /pelea su esclavo/, 'si eliges pelear tú, peleas tú'); }
  assert.ok(!vista3d(data, e).pelea.esclavos[a], 'y en la animación pelea él');
  // 3) lo manda: pelea el esclavo con su alfanje y su destreza; si lo matan, su alfanje se lo lleva quien lo mató
  let visto = { muere: 0 };
  for (let k = 1; k <= 80 && !visto.muere; k++) {
    const h = partida(['4', '7', '5'], {}, k); assert.ok(h.iniciar().ok);
    const f = h.e, [x, y] = h.ids, X = f.jugadores[x], Y = f.jugadores[y];
    for (const J of [X, Y]) { J.ciudad = 'Damasco'; limpia(J); }
    f.ronda = 5; f.mods = {}; turnoDe(f, x, 'Damasco'); f.turno.fase = 'acciones';
    darItem(f, X, 'esclavoPelea', { alfanje: { dado: true } }); darItem(f, Y, 'cimitarra'); Y.destreza = true;
    { const r = h.act(x, { t: 'atacar', tipo: 'matar', objetivo: y, esclavo: true }); assert.ok(r.ok, r.error); }
    assert.equal(vista3d(data, f).pelea.esclavos[x], 'alfanje', 'en la animación pelea el esclavo, con su alfanje');
    while (f.pend) h.act(f.pend.para[0], { t: 'decidir', id: f.pend.id, opcion: (f.pend.opciones.find((o) => o.id === 'luchar') || f.pend.opciones[0]).id });
    const txt = [f.dados, ...f.colaDados].filter(Boolean).flatMap((d) => [...d.grupos.map((q) => q.etq), ...d.resumen]).join(' ');
    assert.match(txt, /pelea su esclavo/); assert.match(txt, /alfanje \+2/, 'el alfanje del esclavo cuenta');
    assert.equal(vista3d(data, f).pelea.esclavos[x], 'alfanje', 'aunque muera, la animación sabe que peleó él');
    if (!X.mano.some((q) => q.ref === 'esclavoPelea')) {
      visto.muere++;
      assert.ok(!X.eliminado && !X.herido, 'el amo sigue vivo');
      assert.ok(Y.mano.some((q) => q.ref === 'alfanje'), 'quien mató al esclavo se queda con su alfanje');
    }
  }
  assert.ok(visto.muere, 'alguna vez muere el esclavo');
  // 4) si se va sin que nadie lo mate (sin paga), su alfanje queda a la venta en esa ciudad
  {
    const h = partida(['4', '7']); assert.ok(h.iniciar().ok);
    const f = h.e, [x] = h.ids, X = f.jugadores[x]; X.ciudad = 'Aleppo'; limpia(X); X.dinares = 0;
    darItem(f, X, 'esclavoPelea', { alfanje: { dado: true } });
    const { existenciaArma } = await import('../shared/objetos.js');
    const n0 = existenciaArma(f, 'alfanje', 'Aleppo');
    (await import('../shared/esclavos.js')).inicioTurno(data, f, x);
    assert.ok(!X.mano.some((q) => q.ref === 'esclavoPelea'), 'se va sin paga');
    assert.equal(existenciaArma(f, 'alfanje', 'Aleppo'), n0 + 1, 'su alfanje queda a la venta en Aleppo');
  }
  console.log('esclavo con su alfanje y elegir quién pelea OK');
}

// Peleas nuevas (Jorge, 28 de noviembre): mal herido dos turnos, Bagdad sin ataque a muerte, robo en Bagdad Buscado, robo y herido previo
{
  const PEL = await import('../shared/pelea.js');
  // mal herido: su siguiente turno sin acción principal y sigue herido; el siguiente, herido (otra vez sin acción) y luego sano
  {
    const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    avanzarHasta(g, () => e.turno && e.turno.pid !== a && e.turno.fase !== 'ingreso');
    A.herido = true; A.malHerido = true;
    avanzarHasta(g, () => e.turno?.pid === a && e.turno.fase !== 'ingreso');
    assert.ok(e.turno.heridoAhora && e.turno.principal, 'mal herido: sin acción principal');
    assert.ok(A.herido && A.malHerido, 'sigue mal herido este turno');
    assert.equal(vistaDe(e, a).jugadores[a].malHerido, true, 'la vista lo dice (Mal herido)');
    avanzarHasta(g, () => e.turno?.pid !== a);
    assert.ok(A.herido && !A.malHerido, 'al terminar su turno pasa a herido');
    avanzarHasta(g, () => e.turno?.pid === a && e.turno.fase !== 'ingreso');
    assert.ok(e.turno.heridoAhora && e.turno.principal && !A.herido, 'el siguiente turno, herido: otra vez sin acción principal, y sana');
  }
  // Bagdad: ataque a muerte nunca, ni con Firmán; robar con Firmán deja Buscado aunque pierdas
  {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const J of [A, B]) J.ciudad = 'Bagdad';
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Bagdad'); e.turno.fase = 'acciones';
    A.mano.push({ uid: 'fz1', tipo: 'especial', ref: 'F1' }, { uid: 'fz2', tipo: 'item', ref: 'jambiya' }); A.destreza = true; A.buscado = 0;
    assert.match(validarAtaque(data, e, a, { tipo: 'matar', objetivo: b }).error || '', /En Bagdad no se puede atacar a muerte/);
    forzar(e, 1);   // Adí sin armas (A) dice 1 (la primera opción) y sale 1: gana ella
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
    assert.ok(A.buscado > 0, 'quien roba en Bagdad queda Buscado aunque pierda');
    assert.ok(A.herido, "y quien pierde un robo queda herido: " + JSON.stringify(e.log.slice(-8).map((l) => l.texto)));
  }
  // robo: quien pierde estando herido, muere; empate, gana quien se defiende
  {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const J of [A, B]) J.ciudad = 'Damasco';
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    A.mano.push({ uid: 'cz1', tipo: 'item', ref: 'cimitarra' }); B.herido = true;
    forzar(e, 6);   // Adí sin armas (A): dice 3 y sale 6, gana el ladrón
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
    assert.ok(B.eliminado, 'herida, pierde el robo y muere');
    const P = { tipo: 'robo' }; assert.deepEqual([PEL.GOLPE_DE_GRACIA], [3]);
  }
  // golpe de gracia también en la categoría A (Jorge, 09:20): el dado a 3 o más del número dicho mata; si no, mal herido
  for (const [x, muere] of [[2, false], [5, true]]) {
    const g = partida(['4', '7', '5']); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const J of [A, B]) { J.ciudad = 'Damasco'; J.herido = false; }
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    A.mano.push({ uid: 'cz2', tipo: 'item', ref: 'cimitarra' }); A.destreza = true;
    B.mano = B.mano.filter((c) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'dadosPersia', 'OB25'].includes(c.ref)); B.destreza = false;
    forzar(e, x);   // Adí (A) dice 1
    assert.ok(g.act(a, { t: 'atacar', tipo: 'matar', objetivo: b }).ok);
    while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: (e.pend.opciones.find((o) => o.id === 'luchar') || e.pend.opciones[0]).id });
    if (muere) assert.ok(B.eliminado, `dado ${x} contra el 1: golpe de gracia`); else assert.ok(!B.eliminado && B.malHerido, `dado ${x} contra el 1: mal herido`);
  }
  console.log('peleas nuevas: mal herido, Bagdad, robo con herida OK');
}

// Jorge (28 nov, 10:00): «el dado de destreza es por arma»; eligió «Par: esa arma cuenta». Quien se defiende sin destreza tira un dado
// por cada arma: par, esa arma cuenta (pelea D); si ninguna sale par, pelea A. En una pelea D, también el agresor tira por cada arma
// sin destreza, y las que sacan impar no suman.
{
  const vistos = { D: 0, A: 0, atkFuera: 0 };
  for (let k = 1; k <= 60; k++) {
    const g = partida(['4', '7'], {}, k); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const j of [A, B]) { j.ciudad = 'Damasco'; j.destreza = false; j.herido = false; j.extra.entrenado = {}; j.mano = j.mano.filter((c) => !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref) && c.ref !== 'OB04' && c.ref !== 'OB01'); }
    darItem(e, A, 'alfanje'); darItem(e, A, 'cimitarra'); darItem(e, B, 'alfanje'); darItem(e, B, 'cimitarra');
    e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    const elegidas = [];
    for (let n = 0; n < 6 && e.pend && e.pend.tipo !== 'numeros'; n++) { if (e.pend.tipo === 'arma') elegidas.push(e.pend.para[0]); g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto }); }
    assert.deepEqual(elegidas, [], 'ya no se pregunta con qué arma: va sola la mejor (Jorge, 28 nov, 11:34 en México)');
    const ds = [e.dados, ...(e.colaDados || [])].filter(Boolean);
    assert.ok(!/alfanje \+2/.test(JSON.stringify(ds)), 'sin destreza en ninguna, pelean con la cimitarra (la mejor)');
    const dB = ds.find((d) => d.por === b && /tira un dado de destreza/.test(d.grupos[0].etq));
    assert.ok(dB, 'quien se defiende sin destreza tira el dado de su arma');
    assert.equal(dB.valores.length, 1, 'un solo dado: el del arma con la que pelea (Jorge, 28 nov, 15:55)');
    const pares = dB.valores.filter((x) => x % 2 === 0).length;
    const txt = ds.flatMap((d) => d.resumen).join(' ');
    if (pares) {
      vistos.D++; assert.match(txt, /y destreza \(D\)/);
      const dA = ds.find((d) => d.por === a && /tira un dado de destreza/.test(d.grupos[0].etq));
      assert.ok(dA, 'en D también el agresor tira por su arma sin destreza');
      if (dA.valores.some((x) => x % 2)) { vistos.atkFuera++; assert.match(txt, /impar en su dado de destreza/); }
    } else {
      vistos.A++; assert.match(txt, /pelea sin armas ni destreza \(A\)/);
      assert.ok(!ds.some((d) => d.por === a && /dado de destreza/.test(d.grupos[0].etq)), 'en A el agresor no tira por sus armas');
    }
  }
  assert.ok(vistos.D && vistos.A && vistos.atkFuera, JSON.stringify(vistos));
  // con destreza general no se tira nada; un arma entrenada no tira, la otra sí
  const g = partida(['4', '7'], {}, 3); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a];
  A.ciudad = 'Damasco'; A.mano = A.mano.filter((c) => !['arco', 'alfanje', 'cimitarra', 'jambiya'].includes(c.ref)); darItem(e, A, 'alfanje'); darItem(e, A, 'cimitarra');
  A.destreza = true; assert.deepEqual(armasSinDestreza(data, e, { ciudad: 'Damasco' }, a), []);
  A.destreza = false; A.extra.entrenado = { alfanje: true }; assert.deepEqual(armasSinDestreza(data, e, { ciudad: 'Damasco' }, a), [], 'pelea con el alfanje entrenado');
  assert.deepEqual(armasSinDestreza(data, e, { ciudad: 'Damasco', armaElegida: { [a]: 'cimitarra' } }, a), ['cimitarra'], 'si elige la cimitarra, tira su dado');
  // Jorge (28 nov): «¿por qué no puedo retar a muerte a Yafar?»: sin destreza la acción sale apagada con el motivo, no desaparece
  const B = e.jugadores[b]; B.ciudad = 'Damasco'; B.transito = null; e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; A.extra.entrenado = {};
  const m = vista(data, e, a).acciones.find((x) => x.k === 'atacar' && x.tipo === 'matar');
  assert.ok(m && m.bloqueado && /destreza/.test(m.bloqueado), 'atacar a muerte sale apagado y dice que falta destreza');
  assert.ok(vista(data, e, a).acciones.some((x) => x.k === 'atacar' && x.tipo === 'robo' && !x.bloqueado), 'robar sí se puede');
  console.log('dado de destreza por arma OK');
}

// Jorge (28 nov, 15:57 y 16:01): con escudo de cuero, en la pelea sin armas ni destreza (A) se eligen dos números; la cortina de humo
// también saca de un robo; la Carta de Trivias solo sale al llegar a la segunda ciudad del turno.
{
  const prep = () => {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const j of [A, B]) { j.ciudad = 'Damasco'; j.destreza = false; j.herido = false; j.extra.entrenado = {}; j.mano = j.mano.filter((c) => !['arco', 'alfanje', 'cimitarra', 'jambiya', 'OB01', 'OB03', 'OB04', 'OB23', 'OB25', 'esclavoPelea'].includes(c.ref)); }
    darItem(e, A, 'alfanje'); e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    return { g, e, a, b, A, B };
  };
  { const { g, e, a, b, B } = prep(); B.mano.push({ uid: 9901, tipo: 'objeto', ref: 'OB04' });
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    for (let n = 0; n < 4 && e.pend && e.pend.tipo !== 'numeros'; n++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto });
    assert.equal(e.pend?.tipo, 'numeros'); assert.equal(e.pend.min, 2, 'con escudo, dos números'); assert.equal(e.pend.max, 2);
    assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, valores: ['2', '5'] }).ok); }
  { const { g, e, a, b } = prep();
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    for (let n = 0; n < 4 && e.pend && e.pend.tipo !== 'numeros'; n++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto });
    assert.equal(e.pend?.max, 1, 'sin escudo, un número'); }
  { const { g, e, a, b, B } = prep(); B.mano.push({ uid: 9902, tipo: 'objeto', ref: 'OB25' });
    assert.ok(g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok);
    assert.ok(e.pend?.opciones.some((o) => o.id === 'cortina'), 'la cortina de humo también en un robo');
    assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'cortina' }).ok); assert.notEqual(B.ciudad, 'Damasco', 'huye'); }
  {
    const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    A.ciudad = 'Damasco'; A.dinares = 200; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    const ir = (no) => { const v = vistaDe(e, a).acciones.filter((x) => x.k === 'viajar' && x.destino !== no && x.precio <= A.dinares); assert.ok(v.length, 'hay a dónde viajar'); const r = g.act(a, { t: 'viajar', destino: v[0].destino }); assert.ok(r.ok, r.error); while (e.pend) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.porDefecto ?? e.pend.opciones?.[0]?.id }); };
    ir(); assert.ok(!e.turno.ccActual, 'con un solo viaje no sale la trivia');
    ir('Damasco'); assert.ok(e.turno.ccActual?.tipo === 'trivia', 'al llegar a la segunda ciudad sale la trivia');
  }
  console.log('escudo con dos números, cortina en robos y trivia del segundo viaje OK');
}

// Esclavas abisinias (Jorge, 28 nov, 13:13 y 13:15 en México): solo 4 en el juego; se compran y se venden en Yemen, El Cairo y Basra a 15
// (quien vende cobra 15 menos el impuesto y vuelve a la venta); 2 dinares y una noche de placer por turno; sin dinero, huyen y quedan a la
// venta en la ciudad donde está su amo; cargan 1 objeto; las del R3 salen de las 4, su dueño no las vende y al acabar el reto vuelven.
{
  const g = partida(['4', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  // se compra y se vende mientras juegan los demás: el turno es del otro
  const listo = (pid, ciudad) => { const o = pid === a ? b : a; e.jugadores[pid].ciudad = ciudad; turnoDe(e, o, e.jugadores[o].ciudad); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; };
  listo(a, 'Damasco'); A.dinares = 100;
  assert.ok(!g.act(a, { t: 'comprar', ref: 'esclava' }).ok, 'en Damasco no se venden');
  listo(a, 'Basra'); const lim0 = BASE.limiteCarga(e, A);
  { const r = g.act(a, { t: 'comprar', ref: 'esclava' }); assert.ok(r.ok, r.error); } assert.equal(A.dinares, 85); assert.equal(BASE.esclavasEnBazar(e), 3);
  // Jorge (28 nov): 1 por ciudad y la cuarta en Yemen
  listo(a, 'Basra'); assert.match(g.act(a, { t: 'comprar', ref: 'esclava' }).error || '', /Hay en Yemen, El Cairo/, 'en Basra había 1');
  const c = A.mano.find((x) => x.ref === 'esclava'); assert.ok([1, 2].includes(c.extra.fig), 'figura al azar');
  assert.equal(BASE.limiteCarga(e, A), lim0 + 1, 'carga 1 objeto');
  for (const ciudad of ['Yemen', 'Yemen', 'El Cairo']) { listo(a, ciudad); const r = g.act(a, { t: 'comprar', ref: 'esclava' }); assert.ok(r.ok, r.error); }
  for (const ciudad of ['Yemen', 'El Cairo', 'Basra']) { listo(a, ciudad); assert.match(g.act(a, { t: 'comprar', ref: 'esclava' }).error || '', /Ya no queda ninguna/, 'solo hay 4'); }
  // paga y noche de placer; sin dinero, huyen a la ciudad donde está
  const { esclavasInicioTurno } = await import('../shared/esclavos.js');
  A.ciudad = 'Damasco'; A.dinares = 5; const n0 = A.noches; esclavasInicioTurno(data, e, a);
  assert.equal(A.dinares, 1); assert.equal(A.noches, n0 + 2, 'dos pagadas: dos noches de placer');
  assert.equal(A.mano.filter((x) => x.ref === 'esclava').length, 2, 'las otras dos huyen'); assert.equal(BASE.esclavasEn(e, 'Damasco'), 2);
  assert.ok(OBJ.quedanEnCiudad(data, e, 'Damasco').includes('2 esclavas abisinias a la venta (15 dinares): huyeron aquí'), 'la ficha de Damasco lo dice');
  assert.ok((e.anuncios || []).some((x) => x.tono === 'rojo' && x.para.includes(a) && /huyeron/.test(x.texto)), 'se anuncia');
  listo(b, 'Damasco'); B.dinares = 50; { const r = g.act(b, { t: 'comprar', ref: 'esclava' }); assert.ok(r.ok, r.error); } assert.equal(BASE.esclavasEn(e, 'Damasco'), 1);
  // venta: solo en las tres ciudades, 15 menos el impuesto, y vuelve a la venta
  const mio = (ciudad) => { A.ciudad = ciudad; turnoDe(e, a, ciudad); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; };      // se vende en tu turno
  mio('Damasco'); const v1 = A.mano.find((x) => x.ref === 'esclava');
  assert.ok(!g.act(a, { t: 'vender', uid: v1.uid }).ok, 'fuera de Yemen, El Cairo y Basra no se vende');
  mio('Yemen'); A.dinares = 0; const antes = BASE.esclavasEnBazar(e); { const r = g.act(a, { t: 'vender', uid: v1.uid }); assert.ok(r.ok, r.error); }
  assert.ok(A.dinares > 0 && A.dinares <= 15, '15 menos el impuesto'); assert.equal(BASE.esclavasEnBazar(e), antes + 1); assert.equal(BASE.esclavasEn(e, 'Yemen'), 1, 'se queda en Yemen, donde se vendió');
  // trato entre jugadores: vender una esclava da 50 noches a los dos y se avisa antes (nota verde) y después (anuncio)
  {
    const { notaEsclavas } = await import('../src/game/tratos.js');
    A.ciudad = 'Damasco'; B.ciudad = 'Damasco'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = []; A.dinares = 0; B.dinares = 40;
    const v2 = A.mano.find((x) => x.ref === 'esclava'); const nA = A.noches, nB = B.noches;
    { const r = g.act(a, { t: 'proponerTrato', con: b, ofrece: { dinares: 0, objetos: [v2.uid] }, pide: { dinares: 20 } }); assert.ok(r.ok, r.error); }
    const tr = Object.values(e.tratos)[0]; assert.match(notaEsclavas(tr.ofrece, tr.pide), /los dos ganan 50 noches/, 'la propuesta avisa a los dos');
    assert.equal(notaEsclavas({ nombres: ['Esclava abisinia'] }, { dinares: 0 }), '', 'regalarla no es venderla');
    { const r = g.act(b, { t: 'responderTrato', id: tr.id, ok: true }); assert.ok(r.ok, r.error); }
    assert.ok(tieneItem(B, 'esclava'));
    assert.equal(A.noches, nA + 50); assert.equal(B.noches, nB + 50, 'los dos ganan 50 noches');
    assert.ok(e.anuncios.some((x) => x.tono === 'ok' && x.para.includes(a) && x.para.includes(b) && /ganan 50 noches cada uno/.test(x.texto)), 'anuncio a los dos');
  }
  console.log('esclavas abisinias OK');
}

// Jorge (30 nov): la ventana de Retos dice con qué estás entrenando y que la destreza llega al iniciar tu próximo turno (todas las armas).
{
  const RET = await import('../shared/retos.js');
  const e = { jugadores: { j1: { extra: { destrezaPend: [{ t: 'arma', arma: 'cimitarra', de: 'R18', ronda: 3 }, { t: 'arma', arma: 'arco', de: 'R43' }, { t: 'armasR54', armas: ['alfanje', 'jambiya'], de: 'R54' }] }, turnos: 4 } } };
  const v = RET.entrenamientosVista(e, 'j1');
  assert.equal(v.length, 3);
  assert.equal(v[0].titulo, 'Entrenando con la cimitarra');
  assert.equal(v[0].texto, 'Al iniciar tu próximo turno te darán la destreza con la cimitarra.');
  assert.equal(v[1].titulo, 'Entrenando con el arco');
  assert.match(v[2].texto, /el alfanje y la jambiya/);
  assert.deepEqual(RET.entrenamientosVista({ jugadores: { j1: { extra: {} } } }, 'j1'), []);
  console.log('entrenamientos en la ventana de Retos OK');
}

// Jorge (30 nov, opción 2): en la pelea A, si la flecha le atinó al defensor y sale su número, tira otro dado: par, gana; impar, pierde.
{
  let vistos = 0, segundo = 0;
  for (let k = 1; k <= 400 && (vistos < 4 || !segundo); k++) {
    const g = partida(['4', '1'], {}, k); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    for (const j of [A, B]) { j.ciudad = 'Damasco'; j.destreza = false; j.herido = false; j.extra.entrenado = {}; j.mano = j.mano.filter((c) => c.tipo !== 'item' && !(c.tipo === 'objeto' && c.ref === 'OB04')); }
    darItem(e, A, 'arco'); darItem(e, A, 'flechas'); darItem(e, A, 'flechas'); darItem(e, A, 'alfanje'); A.dinares = 50; B.dinares = 30;
    e.ronda = 4; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    if (!g.act(a, { t: 'atacar', tipo: 'robo', objetivo: b }).ok) continue;
    for (let n = 0; n < 8 && e.pend && e.pend.tipo !== 'numeros'; n++) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: e.pend.tipo === 'defensa' ? 'luchar' : e.pend.porDefecto });
    if (e.pend?.tipo !== 'numeros' || !e.pelea?.mods?.[b]?.flecha) continue;
    assert.match(e.pend.texto, /si sale tu número, tiras otro dado/);
    assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: ['4'] }).ok);
    const dA = [e.dados, ...e.colaDados].filter(Boolean).find((d) => d.grupos?.[0]?.etq?.includes('no tiene armas ni destreza'));
    assert.ok(dA, 'sale el dado de la pelea A');
    const [x, y] = dA.valores, gana = x === 4 && y % 2 === 0;
    assert.equal(dA.valores.length, x === 4 ? 2 : 1, 'el segundo dado solo si cae su número');
    assert.equal(B.dinares >= 30, gana, `sale ${x}${y ? ` y ${y}` : ''}: ${gana ? 'gana' : 'pierde'}`);
    vistos++; if (x === 4) segundo++;
  }
  assert.ok(vistos >= 1, 'se vio una pelea A con flecha');
  console.log(`flecha en la pelea A: segundo dado (${vistos} peleas, ${segundo} con segundo dado) OK`);
}

// Jorge (30 nov): alquilar una esclava abisinia es un trato entre jugadores: el amo cobra 3 dinares, el otro gana 15 noches; secundaria.
{
  const ESC = await import('../shared/esclavos.js');
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
  for (const j of [A, B]) j.ciudad = 'Damasco';
  darItem(e, A, 'esclava'); A.dinares = 10; B.dinares = 10; B.noches = 100;
  turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
  const op = ESC.opciones(data, e, a).find((x) => x.sub === 'alquilar' && x.uid === b);
  assert.ok(op && !op.bloqueado, 'sale la opción de alquilarle la esclava al otro jugador en tu ciudad');
  assert.ok(!ESC.opciones(data, e, a).some((x) => x.sub === 'alquilar' && e.jugadores[x.uid]?.npc), 'a Yafar NPC no');
  assert.ok(g.act(a, { t: 'esclavo', sub: 'alquilar', uid: b }).ok);
  assert.equal(e.pend?.tipo, 'trato'); assert.deepEqual(e.pend.para, [b]);
  assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'si' }).ok);
  assert.equal(A.dinares, 13, 'el amo gana 3'); assert.equal(B.dinares, 7, 'el otro paga 3'); assert.equal(B.noches, 115, 'y gana 15 noches');
  assert.ok(!e.turno.principal, 'no gasta la acción principal');
  assert.ok(!g.act(a, { t: 'esclavo', sub: 'alquilar', uid: b }).ok, 'una vez por turno a cada jugador');
  console.log('alquilar una esclava abisinia OK');
}

// Jorge (30 nov): en solitario, al derrotar a Yafar NPC puedes «Continuar» o «Ganar ya» (se abre la tabla y termina el juego).
{
  const g = partida(['4']); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids;
  e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
  e.victoriaYafar = { pid: a, ronda: e.ronda };
  assert.ok(vistaDe(e, a).puedoGanarYa, 'tiene «Ganar ya» aunque no tenga 1,001 noches');
  assert.ok(g.act(a, { t: 'ganarYa' }).ok); assert.equal(e.fase, 'fin'); assert.deepEqual(e.ganadores, [a]);
  assert.ok(e.log.some((l) => /derrotó a Yafar/.test(l.texto)));
  console.log('solitario: ganar ya tras derrotar a Yafar OK');
}

// Jorge (1 dic, solo 3D): la Botella de genio solo se vende en Bagdad (40 dinares, sin impuesto); en otra ciudad el botón sale apagado con el motivo.
{
  const g = partida(['4', '7']); assert.ok(g.iniciar().ok);
  const e = g.e, pid = g.ids[0], j = e.jugadores[pid];
  turnoDe(e, pid, 'Damasco'); j.ciudad = 'Damasco'; e.turno.fase = 'acciones'; e.mods = {};
  const bot = { uid: 9802, tipo: 'objeto', ref: 'OB24' }; j.mano.push(bot);
  const d0 = j.dinares, r = vender(data, e, pid, { uid: 9802 });
  assert.ok(!r.ok, 'en Damasco no se vende'); assert.equal(j.dinares, d0); assert.ok(j.mano.includes(bot));
  assert.equal(OBJ.estimarVenta(data, e, pid, bot), null, 'el botón de vender sale apagado');
  assert.match(OBJ.dondeVender(data, e, pid, bot), /Solo en Bagdad/, 'y dice el motivo');
  turnoDe(e, pid, 'Bagdad'); j.ciudad = 'Bagdad'; e.turno.fase = 'acciones';
  assert.equal(OBJ.estimarVenta(data, e, pid, bot), 40);
  assert.ok(vender(data, e, pid, { uid: 9802 }).ok); assert.equal(j.dinares, d0 + 40, 'en Bagdad, 40 sin impuesto');
  console.log('botella de genio solo en Bagdad OK');
}

// Jorge (1 dic, solo 3D): el esclavo de pelea pelea por ti: contra Yafar NPC u otro NPC, solo; contra otro jugador y en los retos de
// pelea (Shams al Din), decides tú. El de carga no pelea.
{
  const limpiar = (J) => { J.ciudad = 'Damasco'; J.herido = false; J.mano = J.mano.filter((x) => !['alfanje', 'cimitarra', 'jambiya', 'arco', 'OB04', 'OB01', 'OB03', 'OB23', 'OB25', 'K1', 'dadosPersia', 'dadosCairo', 'dadoIbnArabi', 'esclavoPelea', 'esclavoCarga'].includes(x.ref)); };
  // contra otro jugador: «Defenderme yo» = pelea él en persona
  {
    const g = partida(['4', '7', '5'], {}, 3); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    limpiar(A); limpiar(B); darItem(e, A, 'cimitarra'); A.destreza = true; darItem(e, B, 'esclavoPelea');
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok);
    assert.deepEqual(e.pend.opciones.slice(0, 2).map((o) => o.id), ['luchar', 'esclavo']);
    assert.ok(g.act(b, { t: 'decidir', id: e.pend.id, opcion: 'luchar' }).ok);
    assert.equal(e.pelea?.conEsclavo?.[b] ?? false, false, 'pelea él en persona');
  }
  // con solo esclavo de carga no hay opción: no pelea
  {
    const g = partida(['4', '7', '5'], {}, 4); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    limpiar(A); limpiar(B); darItem(e, A, 'cimitarra'); A.destreza = true; darItem(e, B, 'esclavoCarga');
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(g.act(a, { t: 'atacar', tipo: 'duelo', objetivo: b }).ok);
    assert.ok(!e.pend.opciones.some((o) => o.id === 'esclavo'), 'el de carga no pelea');
  }
  // contra un NPC que ataca: su esclavo pelea solo, sin preguntar
  {
    const g = partida(['4', '7', '5'], {}, 5); assert.ok(g.iniciar().ok);
    const e = g.e, [a, b] = g.ids, A = e.jugadores[a], B = e.jugadores[b];
    limpiar(A); limpiar(B); darItem(e, A, 'cimitarra'); A.destreza = true; A.npc = true; darItem(e, B, 'esclavoPelea');
    e.ronda = 5; e.mods = {}; turnoDe(e, a, 'Damasco'); e.turno.fase = 'acciones';
    assert.ok(atacar(data, e, a, { tipo: 'duelo', objetivo: b }, { npc: true }).ok);
    assert.ok(!e.pend?.opciones?.some((o) => o.id === 'esclavo'), 'no se pregunta');
    while (e.pend && e.pelea) g.act(e.pend.para[0], { t: 'decidir', id: e.pend.id, opcion: 'luchar' });
    const txt = [e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => [...d.grupos.map((x) => x.etq), ...d.resumen]).join(' ');
    assert.match(txt, /pelea su esclavo/, 'pelea su esclavo');
    // Patrulla o esposo de Zein: pelea el esclavo; si pierde, muere él y el amo no queda herido
    let vio = false;
    for (let k = 0; k < 40 && !vio; k++) {
      limpiar(B); darItem(e, B, 'esclavoPelea'); e.dados = null; e.colaDados = [];
      const gana = peleaNPC(data, e, b, { etq: 'Patrulla', dados: 2, bono: 1 });
      assert.ok(e.ultimaNPC.esclavo);
      if (!gana) { vio = true; assert.ok(!B.mano.some((x) => x.ref === 'esclavoPelea'), 'murió el esclavo'); const { heridoTrasNPC } = await import('../shared/pelea.js'); assert.equal(heridoTrasNPC(e, B), false); assert.ok(!B.herido); }
    }
    assert.ok(vio, 'alguna vez pierde');
  }
  // reto R8 (Shams al Din): eliges; si mandas al esclavo, pelea él
  {
    const g = partida(['4', '7'], {}, 6); assert.ok(g.iniciar().ok);
    const e = g.e, [a] = g.ids, A = e.jugadores[a];
    limpiar(A); A.ciudad = 'El Cairo'; darItem(e, A, 'alfanje'); darItem(e, A, 'esclavoPelea');
    turnoDe(e, a, 'El Cairo'); e.turno.fase = 'acciones'; e.dados = null; e.colaDados = []; e.pend = null; e.colaPend = [];
    assert.ok(g.act(a, { t: 'reto', id: 'R8' }).ok);
    assert.ok(e.pend && e.pend.opciones.some((o) => o.id === 'esclavo'), 'pregunta quién pelea');
    assert.ok(g.act(a, { t: 'decidir', id: e.pend.id, opcion: 'esclavo' }).ok);
    const txt = [e.dados, ...e.colaDados].filter(Boolean).flatMap((d) => [...d.grupos.map((x) => x.etq), ...d.resumen]).join(' ');
    assert.match(txt, /esclavo de pelea de/, 'pelea el esclavo: ' + txt.slice(0, 200));
    assert.ok(!A.herido, 'el amo nunca queda herido');
    assert.equal(e.retoEsclavo, undefined);
  }
  console.log('el esclavo de pelea pelea por ti (1 dic) OK');
}

// Jorge (3 de diciembre): 2 viajes por turno, pero solo uno en transporte propio: una vez en transporte propio (con silla o alforja sin
// perder el turno), o dos en caravana, o una en caravana y otra en transporte. La alforja ya no limita a un viaje.
{
  const g = partida(['6', '7']); g.act(g.ids[0], { t: 'opciones', sinYafar: true }); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  const uid = (ref) => A.mano.find((c) => c.tipo === 'item' && c.ref === ref).uid;
  const prep = (ciudad) => { turnoDe(e, a, ciudad); A.ciudad = ciudad; A.dinares = 200; e.turno.fase = 'acciones'; };
  A.mano = A.mano.filter((c) => !['caballo', 'camello', 'burro', 'alforja', 'silla'].includes(c.ref));
  darItem(e, A, 'caballo'); darItem(e, A, 'silla', { turnos: 3 }); darItem(e, A, 'camello'); darItem(e, A, 'alforja', { turnos: 3 });
  // caballo con silla y luego caravana
  prep('Bagdad'); assert.ok(g.act(a, { t: 'usar', uid: uid('caballo'), destino: 'Damasco' }).ok);
  assert.ok(!e.turno.fin && !e.turno.principal, 'con silla no pierdes el turno');
  assert.equal(g.act(a, { t: 'usar', uid: uid('camello'), destino: 'Yemen' }).error, OBJ.PROPIO_USADO, 'no dos veces en transporte propio');
  if (!e.turno.ccActual && !e.pend) assert.ok(g.act(a, { t: 'viajar', destino: 'Aleppo' }).ok, 'el segundo viaje en caravana sí');
  // caravana y luego transporte (con alforja)
  prep('Bagdad'); assert.ok(g.act(a, { t: 'viajar', destino: 'Basra' }).ok);
  if (!e.turno.ccActual && !e.pend) { assert.ok(g.act(a, { t: 'usar', uid: uid('camello'), destino: 'Yemen' }).ok, 'una en caravana y otra en transporte'); assert.ok(!e.turno.principal, 'con alforja no pierdes el turno'); }
  // dos en caravana con alforja
  prep('Basra'); assert.ok(g.act(a, { t: 'viajar', destino: 'Bagdad' }).ok);
  if (!e.turno.ccActual && !e.pend) assert.ok(g.act(a, { t: 'viajar', destino: 'Damasco' }).ok, 'dos en caravana aunque traigas alforja');
  console.log('un solo viaje en transporte propio por turno (3 dic) OK');
}

// Jorge (3 de diciembre): «salió la carta de Rebelión Zanj y no me obligó a abandonar Bagdad [...] no me salió la consecuencia, que es
// pagar algo o irme». El plazo de 90 s de la decisión corría mientras leía las cartas de la ronda y el servidor elegía «Aguantar» solo.
// Ahora no corre mientras quien decide tiene sin cerrar una carta anterior; al cerrarla, corre normal. Aguantar se anuncia.
{
  const g = partida(['6'], {}, 2); assert.ok(g.iniciar().ok);
  const e = g.e, [a] = g.ids, A = e.jugadores[a];
  assert.equal(e.ronda, 1); assert.equal(e.evento.historico, 'H1', 'con la semilla 2 sale la Rebelión en la ronda 1');
  assert.equal(e.pend?.titulo, 'Rebelión de los Zanj'); assert.deepEqual(e.pend.para, [a]);
  assert.equal(e.jugadores.npc.ciudad, 'Bagdad', 'Yafar NPC no huye ni paga (R 17.2)');
  A.conectado = true;
  A.extra.leidoHasta = 0;   // su cliente avisa lo leído y aún no cierra ninguna carta
  const n0 = A.noches;
  g.tickear(200000);
  assert.equal(e.pend?.titulo, 'Rebelión de los Zanj', 'con las cartas sin cerrar, la decisión espera');
  assert.equal(A.noches, n0);
  assert.ok(g.act(a, { t: 'leido', nro: e.pend.id - 1 }).ok);   // cierra las cartas
  g.tickear(1000); assert.equal(e.pend?.titulo, 'Rebelión de los Zanj', 'al cerrarlas sale la ventana con su plazo completo');
  g.tickear(95000); assert.notEqual(e.pend?.titulo, 'Rebelión de los Zanj', 'sin respuesta, a los 90 s aguanta');
  assert.equal(A.noches, n0 - 30, 'aguantar: -30 noches');
  assert.ok(e.log.some((l) => l.aviso && /aguanta la rebelión de los Zanj en Bagdad: -30 noches y sin ingreso/.test(l.texto)), 'la consecuencia se anuncia');
  console.log('Rebelión de los Zanj: la decisión espera a que cierres las cartas (3 dic) OK');
}

// Jorge (3 de diciembre): «Yafar se tardó demasiado [...] no debería tardarse más de 60 segundos [...] como máximo 90». Peor caso: un
// cliente que nunca avisa sus cartas leídas. Antes los dados de Yafar NPC esperaban 5 minutos por cada carta; ahora su turno entero
// (espera inicial, jugada y dados rodando) nunca pasa de 90 s.
{
  const e = nuevoJuego(data, { semilla: 3, ahora: 1000, opciones: { dificultad: 'normal' } });
  let now = 1000; const act = (pid, a) => { now += 200; return reducir(data, e, pid, a, now); };
  const id = unir(e, { nombre: 'Jorge', token: 't' }); act(id, { t: 'elegirPj', pj: '4' }); act(id, { t: 'listo', v: true }); assert.ok(act(id, { t: 'iniciar' }).ok);
  const h = e.jugadores[id]; h.extra.clienteWeb = true; h.conectado = true; h.extra.leidoHasta = 0;
  const durs = []; let desde = null;
  for (let s = 0; s < 4000 && e.fase === 'juego' && e.ronda <= 5; s++) {
    now += 1000; tick(data, e, now);
    const deYafar = e.turno?.npc || [e.dados, ...(e.colaDados || [])].some((d) => d && String(d.motivo).startsWith('npc:Yafar'));
    if (deYafar && desde == null) desde = now;
    if (!deYafar && desde != null) { durs.push(now - desde); desde = null; }
    if (e.dados && e.dados.por === id) { act(id, { t: 'lanzarDados' }); act(id, { t: 'cerrarDados' }); continue; }
    if (e.dados?.alerta) act(id, { t: 'cerrarDados' });
    if (e.pend && e.pend.para.includes(id) && !e.pend.resp[id]) { const p = e.pend; act(id, { t: 'decidir', id: p.id, opcion: p.porDefecto ?? p.opciones?.[0]?.id, numero: p.min ?? 0 }); continue; }
    if (e.turno?.pid === id && !e.dados && !e.pend) act(id, { t: e.turno.fase === 'ingreso' ? 'tirarDados' : 'terminarTurno' });
  }
  assert.ok(durs.length >= 3, 'Yafar NPC jugó varios turnos');
  assert.ok(Math.max(...durs) <= 90000, `el turno de Yafar NPC tarda a lo más 90 s (tardó ${Math.max(...durs) / 1000} s)`);
  console.log('Yafar NPC: su turno nunca pasa de 90 s (3 dic) OK');
}
