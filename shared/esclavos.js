// Esclavos (Jorge, 27 de noviembre, solo en el 3D).
//  - Se compran en Estambul y El Cairo: de carga a 15 dinares (paga 1 dinar por turno) o de pelea y carga a 30 (paga 3 por turno).
//  - No pesan y cada uno carga 7 objetos más (base.limiteCarga).
//  - Hay 2 esclavos de carga en cada ciudad que los vende (Jorge, 28 de noviembre); los de pelea, sin tope (base.esclavosEn).
//  - Si al empezar tu turno no te alcanza para su paga, el esclavo se va y se queda a la venta en la ciudad donde estás (Jorge, 28 de
//    noviembre: «se queda en la ciudad donde no le hayas podido pagar»), pero te deja tus cosas: puedes quedar sobrecargado.
//  - Puedes dejarlo en una ciudad: cualquiera que esté ahí lo toma gratis y desde entonces le paga él.
//  - Con el Lazo de camellero lo amarras en el mercado: 5 dinares por cada turno tuyo (en vez de su paga) y lo recuperas gratis.
//    Si no te alcanza para el amarre, también se va y se queda a la venta en esa ciudad. Nadie más puede tomar un esclavo amarrado.
//  - En combate, el de pelea sigue la regla 11.3 del reglamento extendido (pelea.js: esclavosArmados).
//  - No se venden al mercado; un ladrón que te gana se los lleva con lo demás (11.3: «el ladrón los captura»).
import { alfanjeEsclavoAlMercado } from './objetos.js';
import { ok, err, log, pedir, registrar, tieneObj, quitarCarta, darItem, info, alertaRoja, ITEMS, ESCLAVOS, esEsclavo, cargaExcedida, sobrecarga, ESCLAVAS, ciudadesEsclavo, esclavosEn, sacarEsclavo, dejarEsclavoEn, devolverEsclava, esclavasPorCiudad } from './base.js';

// Esclavas abisinias (Jorge, 28 de noviembre), al empezar el turno de su ama o amo: por cada una paga 2 dinares y gana una «noche de
// placer» (+1 noche). Si no le alcanza para alguna, esa huye y queda a la venta en el bazar de la ciudad donde está: se anuncia
// (alerta roja para su amo, gris para los demás).
export function esclavasInicioTurno(data, e, pid) {
  const j = e.jugadores[pid]; if (!j?.mano) return;
  const suyas = j.mano.filter((c) => c.tipo === 'item' && c.ref === 'esclava'); if (!suyas.length) return;
  let pagadas = 0, huyen = 0;
  for (const c of suyas) {
    if (j.dinares >= ESCLAVAS.paga) { j.dinares -= ESCLAVAS.paga; j.noches += ESCLAVAS.noches; pagadas++; continue; }
    quitarCarta(j, c.uid); huyen++;
    devolverEsclava(e, j.ciudad);      // queda a la venta donde huyó
  }
  if (pagadas) log(e, `${j.nombre} paga ${ESCLAVAS.paga * pagadas} dinares a ${pagadas === 1 ? 'su esclava abisinia' : `sus ${pagadas} esclavas abisinias`} y gana ${pagadas === 1 ? 'una noche de placer' : `${pagadas} noches de placer`}.`, { pid });
  if (huyen) {
    const una = huyen === 1, donde = `en el bazar de ${j.ciudad}`;
    log(e, `A ${j.nombre} no le alcanzan los ${ESCLAVAS.paga} dinares de su paga: ${una ? 'una esclava abisinia huye y queda' : `${huyen} esclavas abisinias huyen y quedan`} a la venta ${donde}.`, { pid, aviso: true });
    if (!j.npc) alertaRoja(e, pid, `No te alcanzó para su paga: ${una ? 'tu esclava abisinia huyó y quedó' : `${huyen} de tus esclavas abisinias huyeron y quedaron`} a la venta ${donde}.`);
    const para = Object.values(e.jugadores).filter((x) => x.id !== pid && !x.npc && x.pj).map((x) => x.id);
    if (para.length) { (e.anuncios ||= []).push({ id: ++e.seq, t: e.ahora, para, texto: `${una ? 'Una esclava abisinia' : `${huyen} esclavas abisinias`} de ${j.nombre} ${una ? 'huyó: está' : 'huyeron: están'} a la venta ${donde}.`, tono: 'gris' }); if (e.anuncios.length > 30) e.anuncios.splice(0, e.anuncios.length - 30); }
    if (cargaExcedida(j, e)) info(e, pid, 'Vas sobrecargado', sobrecarga(j, e));
  }
}

const SIN_MERCADO = ['Jorasán'];
const nombreDe = (c) => ITEMS[c.ref].nombre.toLowerCase();
const sueltosEn = (e, ciudad) => (e.esclavosSueltos || []).filter((x) => x.ciudad === ciudad);
export const amarradosDe = (e, pid) => (e.esclavosAmarrados || []).filter((x) => x.dueno === pid);

// Lo que se ve en el mercado de Estambul y El Cairo (objetos.tienda).
export function enTienda(e, j, cai = 1) {
  if (j.npc) return [];
  return Object.entries(ESCLAVOS.tipos).filter(([ref]) => ciudadesEsclavo(ref).includes(j.ciudad) || esclavosEn(e, ref, j.ciudad) > 0).map(([ref, T]) => {
    const precio = T.precio * cai, n = esclavosEn(e, ref, j.ciudad), hay = n > 0;
    return { ref, nombre: ITEMS[ref].nombre, tipo: 'Esclavo', texto: ITEMS[ref].texto, precio, stock: Number.isFinite(n) ? n : undefined, puede: hay && j.dinares >= precio,
      motivo: !hay ? `Agotado: hay ${T.tope} por ciudad` : j.dinares < precio ? 'No te alcanza' : undefined, donde: ciudadesEsclavo(ref).join(', ') };
  });
}
export function comprar(e, pid, ref, cai = 1) {
  const j = e.jugadores[pid], T = ESCLAVOS.tipos[ref];
  if (!T) return err('Eso no se vende.');
  if (j.npc) return err('Yafar NPC no compra esclavos.');
  const n = esclavosEn(e, ref, j.ciudad);
  if (!(n > 0)) return err(ciudadesEsclavo(ref).includes(j.ciudad) ? `Ya no quedan esclavos de carga en ${j.ciudad}: hay ${T.tope} por ciudad.` : `El ${nombreDe({ ref })} solo se vende en ${ciudadesEsclavo(ref).join(', ')}.`);
  const p = T.precio * cai;
  if (j.dinares < p) return err(`Cuesta ${p} dinares.`);
  j.dinares -= p; sacarEsclavo(e, ref, j.ciudad); darItem(e, j, ref);
  log(e, `${j.nombre} compra un ${nombreDe({ ref })} en ${j.ciudad} por ${p} dinares.`, { pid });
  return ok();
}

// Al empezar el turno de su dueño: la paga de cada esclavo y el amarre de los amarrados.
export function inicioTurno(data, e, pid) {
  const j = e.jugadores[pid]; if (!j) return;
  const idos = [];
  for (const c of j.mano.filter(esEsclavo)) {
    const paga = ESCLAVOS.tipos[c.ref].paga;
    if (j.dinares >= paga) { j.dinares -= paga; continue; }
    quitarCarta(j, c.uid); idos.push(nombreDe(c)); dejarEsclavoEn(e, c.ref, j.ciudad); alfanjeEsclavoAlMercado(e, c, j.ciudad);
    log(e, `A ${j.nombre} no le alcanza para la paga de su ${nombreDe(c)} (${paga} dinar${paga === 1 ? '' : 'es'}): se va y se queda a la venta en ${j.ciudad}, pero le deja sus cosas.`, { pid, aviso: true });
  }
  for (const x of amarradosDe(e, pid)) {
    if (j.dinares >= ESCLAVOS.amarre) { j.dinares -= ESCLAVOS.amarre; continue; }
    e.esclavosAmarrados.splice(e.esclavosAmarrados.indexOf(x), 1); idos.push(`${nombreDe(x.carta)} amarrado en ${x.ciudad}`); dejarEsclavoEn(e, x.carta.ref, x.ciudad); alfanjeEsclavoAlMercado(e, x.carta, x.ciudad);
    log(e, `A ${j.nombre} no le alcanza para el amarre de su ${nombreDe(x.carta)} en ${x.ciudad}: se suelta y se queda a la venta en ${x.ciudad}.`, { pid, aviso: true });
  }
  if (idos.length && !j.npc) {
    const txt = `No te alcanzó para su paga: ${idos.length === 1 ? 'tu ' + idos[0] + ' se fue' : 'se fueron tu ' + idos.join(' y tu ')} y se ${idos.length === 1 ? 'quedó' : 'quedaron'} a la venta en esa ciudad. Te ${idos.length === 1 ? 'dejó' : 'dejaron'} tus cosas.`;
    alertaRoja(e, pid, txt);
    if (cargaExcedida(j, e)) info(e, pid, 'Vas sobrecargado', sobrecarga(j, e));
  }
}

// Opciones en Acciones (sección «Tus esclavos»). Son acciones secundarias: no gastan la acción principal.
export function opciones(data, e, pid) {
  const j = e.jugadores[pid], t = e.turno, r = [];
  if (!t || t.pid !== pid || t.fase === 'ingreso' || j.transito || j.perdido || j.npc || SIN_MERCADO.includes(j.ciudad)) return r;
  const propios = j.mano.filter(esEsclavo), lazo = !!tieneObj(j, 'OB05');
  for (const c of propios) {
    r.push({ k: 'esclavo', sub: 'dejar', uid: c.uid, titulo: `Dejar a tu ${nombreDe(c)} en ${j.ciudad}`, texto: `Cualquiera que esté en ${j.ciudad} lo puede tomar gratis, y desde entonces le paga él. Ya no te carga nada.` });
    r.push({ k: 'esclavo', sub: 'amarrar', uid: c.uid, titulo: `Amarrar a tu ${nombreDe(c)} en el bazar de ${j.ciudad}`, texto: `Con el Lazo de camellero: pagas ${ESCLAVOS.amarre} dinares por cada turno tuyo en vez de su paga y lo recuperas gratis. Nadie más lo puede tomar. El lazo no se gasta.`, bloqueado: lazo ? undefined : 'Necesitas el Lazo de camellero.' });
  }
  for (const x of sueltosEn(e, j.ciudad)) r.push({ k: 'esclavo', sub: 'tomar', uid: x.carta.uid, titulo: `Tomar al ${nombreDe(x.carta)} que ${x.de === pid ? 'dejaste' : `dejó ${e.jugadores[x.de]?.nombre || 'alguien'}`} aquí`, texto: `Gratis. Desde ahora le pagas tú: ${ESCLAVOS.tipos[x.carta.ref].paga} dinar${ESCLAVOS.tipos[x.carta.ref].paga === 1 ? '' : 'es'} por turno.` });
  // Jorge (30 nov): alquilar una esclava abisinia es un trato entre jugadores: el otro te paga 3 dinares y gana 15 noches del banco.
  if (j.mano.some(esEsclava)) for (const o of clientesEsclava(e, pid)) {
    const ya = t.alquiler?.[o.id];
    r.push({ k: 'esclavo', sub: 'alquilar', uid: o.id, titulo: `Alquilarle una esclava abisinia a ${o.nombre}`, texto: `${o.nombre} te paga ${ALQUILER_ESCLAVA.dinares} dinares y pasa ${ALQUILER_ESCLAVA.noches} noches con ella (las gana del banco). Acción secundaria: no gasta la acción principal de nadie.`,
      bloqueado: ya ? 'Ya se la ofreciste en este turno.' : o.dinares < ALQUILER_ESCLAVA.dinares ? `${o.nombre} no tiene ${ALQUILER_ESCLAVA.dinares} dinares.` : undefined });
  }
  for (const x of amarradosDe(e, pid).filter((q) => q.ciudad === j.ciudad)) r.push({ k: 'esclavo', sub: 'recuperar', uid: x.carta.uid, titulo: `Recuperar a tu ${nombreDe(x.carta)} amarrado`, texto: 'Gratis. Vuelve a cobrar su paga desde tu siguiente turno.' });
  return r;
}
export function accion(data, e, pid, a) {
  const j = e.jugadores[pid], t = e.turno;
  if (e.fase !== 'juego' || !t || t.pid !== pid) return err('En tu turno.');
  if (t.fase === 'ingreso') return err('Primero tira el dado de ingreso.');
  if (j.npc) return err('Yafar NPC no tiene esclavos que manejar.');
  if (j.transito || j.perdido || SIN_MERCADO.includes(j.ciudad)) return err('Aquí no puedes hacerlo.');
  if (a.sub === 'dejar' || a.sub === 'amarrar') {
    const c = j.mano.find((x) => x.uid === a.uid && esEsclavo(x)); if (!c) return err('No tienes ese esclavo.');
    if (a.sub === 'amarrar' && !tieneObj(j, 'OB05')) return err('Necesitas el Lazo de camellero.');
    quitarCarta(j, c.uid);
    if (a.sub === 'dejar') { (e.esclavosSueltos ||= []).push({ carta: c, ciudad: j.ciudad, de: pid }); log(e, `${j.nombre} deja a su ${nombreDe(c)} en ${j.ciudad}: quien esté ahí lo puede tomar.`, { pid }); }
    else { (e.esclavosAmarrados ||= []).push({ carta: c, ciudad: j.ciudad, dueno: pid }); log(e, `${j.nombre} amarra a su ${nombreDe(c)} en el bazar de ${j.ciudad} con su Lazo de camellero.`, { pid }); }
    if (cargaExcedida(j, e)) info(e, pid, 'Vas sobrecargado', sobrecarga(j, e));
    return ok();
  }
  if (a.sub === 'tomar') {
    const x = sueltosEn(e, j.ciudad).find((q) => q.carta.uid === a.uid); if (!x) return err('Ese esclavo ya no está aquí.');
    e.esclavosSueltos.splice(e.esclavosSueltos.indexOf(x), 1); x.carta.pub = true; j.mano.push(x.carta);
    log(e, `${j.nombre} toma al ${nombreDe(x.carta)} que estaba en ${j.ciudad}${x.de !== pid ? ` (era de ${e.jugadores[x.de]?.nombre || 'alguien'})` : ''}.`, { pid });
    return ok();
  }
  if (a.sub === 'alquilar') {
    if (!j.mano.some(esEsclava)) return err('No tienes esclava abisinia.');
    const o = clientesEsclava(e, pid).find((q) => q.id === a.uid); if (!o) return err('Tiene que ser otro jugador en tu misma ciudad.');
    if (t.alquiler?.[o.id]) return err('Ya se la ofreciste en este turno.');
    if (o.dinares < ALQUILER_ESCLAVA.dinares) return err(`${o.nombre} no tiene ${ALQUILER_ESCLAVA.dinares} dinares.`);
    (t.alquiler ||= {})[o.id] = true;
    pedir(e, { tipo: 'trato', para: [o.id], titulo: 'Alquilar una esclava abisinia', texto: `${j.nombre} te ofrece pasar ${ALQUILER_ESCLAVA.noches} noches con su esclava abisinia: le pagas ${ALQUILER_ESCLAVA.dinares} dinares y ganas ${ALQUILER_ESCLAVA.noches} noches. No gasta tu acción principal.`,
      opciones: [{ id: 'si', texto: `Aceptar (pagar ${ALQUILER_ESCLAVA.dinares} dinares)`, desactivada: o.dinares < ALQUILER_ESCLAVA.dinares }, { id: 'no', texto: 'Rechazar' }], porDefecto: 'no', limiteMs: 45000, cont: { fn: 'esc.alquilar', args: { amo: pid } } });
    return ok();
  }
  if (a.sub === 'recuperar') {
    const x = amarradosDe(e, pid).find((q) => q.carta.uid === a.uid && q.ciudad === j.ciudad); if (!x) return err('No tienes ese esclavo amarrado aquí.');
    e.esclavosAmarrados.splice(e.esclavosAmarrados.indexOf(x), 1); j.mano.push(x.carta);
    log(e, `${j.nombre} recupera a su ${nombreDe(x.carta)} amarrado en ${j.ciudad}.`, { pid });
    return ok();
  }
  return err('Acción desconocida.');
}

// Alquilar una esclava abisinia (Jorge, 30 de noviembre): «es un trato que se puede dar entre jugadores. El amo gana 3 dinares que salen
// de la cuenta del otro jugador; a cambio, el otro pasa 15 noches con la esclava (gana 15 noches del banco). No gasta la acción principal
// de ninguno, es secundaria». Lo ofrece el amo en su turno, a otro jugador (no Yafar NPC) en su misma ciudad; una vez por turno a cada uno.
export const ALQUILER_ESCLAVA = { dinares: 3, noches: 15 };
const esEsclava = (c) => c.tipo === 'item' && c.ref === 'esclava';
function clientesEsclava(e, pid) {
  const j = e.jugadores[pid];
  return Object.values(e.jugadores).filter((o) => o.id !== pid && !o.npc && !o.eliminado && !o.sacado && !o.transito && !o.perdido && o.ciudad === j.ciudad);
}
registrar('esc.alquilar', (data, e, args, resp) => {
  const A = e.jugadores[args.amo], C = e.jugadores[resp.pid];
  if (!A || !C) return;
  if (resp.opcion !== 'si') { log(e, `${C.nombre} no acepta alquilar la esclava abisinia de ${A.nombre}.`, { pid: args.amo }); return; }
  if (A.eliminado || C.eliminado || A.ciudad !== C.ciudad || !A.mano.some(esEsclava) || C.dinares < ALQUILER_ESCLAVA.dinares) { log(e, `El alquiler de la esclava abisinia de ${A.nombre} no se llevó a cabo.`, { pid: args.amo }); return; }
  C.dinares -= ALQUILER_ESCLAVA.dinares; A.dinares += ALQUILER_ESCLAVA.dinares; C.noches += ALQUILER_ESCLAVA.noches;
  log(e, `${C.nombre} le alquila una esclava abisinia a ${A.nombre}: le paga ${ALQUILER_ESCLAVA.dinares} dinares y gana ${ALQUILER_ESCLAVA.noches} noches.`, { pid: args.amo });
});

// Lo que se quedó en una ciudad (Jorge, 28 de noviembre: «en la ventana de ciudad sale que ahí hay uno»): esclavos y esclavas a la venta,
// los que alguien dejó ahí y los amarrados. Para la ficha de ciudad (HojaCiudad).
export function enCiudad(e, ciudad) {
  const r = [], pl = (n, uno, varios) => (n === 1 ? uno : `${n} ${varios}`);
  for (const [ref, T] of Object.entries(ESCLAVOS.tipos)) {
    const n = esclavosEn(e, ref, ciudad), suya = ciudadesEsclavo(ref).includes(ciudad), p = T.precio;
    if (!Number.isFinite(n)) continue;      // los de pelea en Estambul y El Cairo: siempre hay
    if (n > 0) r.push(`${pl(n, `1 ${ITEMS[ref].nombre.toLowerCase()}`, ref === 'esclavoCarga' ? 'esclavos de carga' : 'esclavos de pelea y carga')} a la venta (${p} dinares)${suya ? '' : ': se quedó aquí'}`);
    else if (suya) r.push(`Esclavos de carga: agotados (hay ${T.tope} por ciudad)`);
  }
  const ea = esclavasPorCiudad(e)[ciudad] || 0;
  if (ea > 0) r.push(`${pl(ea, '1 esclava abisinia', 'esclavas abisinias')} a la venta (${ESCLAVAS.precio} dinares)${ESCLAVAS.ciudades.includes(ciudad) ? '' : ': ' + (ea === 1 ? 'huyó aquí' : 'huyeron aquí')}`);
  else if (ESCLAVAS.ciudades.includes(ciudad)) r.push('Esclavas abisinias: agotadas');
  for (const x of sueltosEn(e, ciudad)) r.push(`${ITEMS[x.carta.ref].nombre} que dejó ${e.jugadores[x.de]?.nombre || 'alguien'} (gratis para quien lo tome)`);
  for (const x of (e.esclavosAmarrados || []).filter((q) => q.ciudad === ciudad)) r.push(`${ITEMS[x.carta.ref].nombre} amarrado de ${e.jugadores[x.dueno]?.nombre || 'alguien'}`);
  return r;
}
