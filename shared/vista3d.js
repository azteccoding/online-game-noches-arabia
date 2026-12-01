// Datos públicos que la capa 3D necesita para animar lo que YA decidió el motor: qué arma se le ve a cada jugador, qué animal
// lleva, con qué viajó la última vez y quiénes pelean. No decide nada ni revela nada que no fuera público ya.
import { tieneItem, tieneObj, jambiyaALaMano, ITEMS, nEsclavos } from './base.js';
import { armasUsables, ARMAS_ATAQUE, alfanjeEsclavoSirve } from './pelea.js';

const ORDEN_ARMAS = ['cimitarra', 'alfanje', 'jambiya'];
const ANIMALES = ['caballoMongol', 'caballo', 'camello', 'burro'];
// «X viaja de A a B en burro[ y termina su turno].» lo escribe viajarPropio (engine.js); el medio es el nombre de la carta en minúsculas.
const MEDIOS = Object.fromEntries(['burro', 'caballo', 'camello', 'alfombra', 'caballoMongol'].map((ref) => [String(ITEMS[ref]?.nombre || ref).toLowerCase(), ref]));
const RE_VIAJE = /^.+ viaja de .+ a .+ en (.+?)(?: y termina su turno)?\.$/;
export const medioDeViaje = (texto) => { const m = RE_VIAJE.exec(texto || ''); return m ? MEDIOS[m[1]] || null : null; };

// Arma que se le ve: la jambiya escondida no cuenta (igual que en las peleas); el arco no es arma de cuerpo a cuerpo.
const armaVisible = (j) => ORDEN_ARMAS.find((r) => tieneItem(j, r) && !(r === 'jambiya' && !jambiyaALaMano(j))) || '';
// La última pelea entre fichas, leída de la línea del registro que escribe atacar() (shared/pelea.js).
const RE_PELEA = /^(.+?) (grita «¡Esto es un asalto!» contra|ataca a muerte a|desafía a duelo a) (.+)\.$/;
const TIPO_PELEA = { 'grita «¡Esto es un asalto!» contra': 'robo', 'ataca a muerte a': 'matar', 'desafía a duelo a': 'duelo' };
export function peleaDeLinea(e, l) {
  if (!l?.pid || !e.jugadores?.[l.pid]) return null;
  if (l.peleaNPC) return { n: l.n, tipo: 'npc', atk: 'npc:' + l.peleaNPC, def: l.pid, figura: l.peleaNPC, armaNPC: l.armaNPC || (l.peleaNPC === 'CO' ? 'jambiya' : ''), nombre: l.etq || '', ciudad: e.jugadores[l.pid].ciudad, desde: l.desde || null, esclavos: l.escDef ? { [l.pid]: l.escDef } : {} };   // peleaNPC (pelea.js)
  // Lucha libre (torneo del Califa E5, duelo de entrenamiento H7): pelea.js luchaLibre escribe quién se defiende en peleaLibre.
  if (l.peleaLibre) return e.jugadores[l.peleaLibre] ? { n: l.n, tipo: 'libre', atk: l.pid, def: l.peleaLibre, id: l.peleaId, esclavos: {} } : null;
  const m = RE_PELEA.exec(l.texto || ''); if (!m) return null;
  const def = Object.values(e.jugadores).find((x) => x.id !== l.pid && x.nombre === m[3]); if (!def) return null;
  return { n: l.n, tipo: TIPO_PELEA[m[2]], atk: l.pid, def: def.id, ...(l.peleaId ? { id: l.peleaId } : {}), esclavos: { ...(l.escAtk ? { [l.pid]: l.escAtk } : {}), ...(l.escDef ? { [def.id]: l.escDef } : {}) } };
}

// «X toca el laúd en C: gana…» lo escribe la acción de Jamil (shared/personajes.js, case 'laud'). Con su número de línea, la capa 3D
// sabe que tocó otra vez: lo anima y pone la música.
const RE_LAUD = /^.+ toca el laúd en .+: gana /;
export const laudDeLinea = (l) => (l?.pid && RE_LAUD.test(l.texto || '') ? { n: l.n, texto: l.texto, pieza: l.pieza === 2 ? 2 : 1 } : null);
// «Callaron a X (…)» lo escribe la votación «Que se calle Jamil» (revisarVotoLaud) cuando la mayoría lo pide: ahí deja de tocar.
const RE_CALLARON = /^Callaron a .+: deja de tocar/;
// «X queda eliminado (Asesinos)…» lo escribe eliminar() (base.js): su ficha espera a que el tablero anime a los Asesinos.
const RE_ASESINADO = /^.+ queda eliminado \(Asesinos\)/;

export function vista3d(data, e) {
  const jugadores = {};
  const viajes = {}, lauds = {}, callados = {}, asesinados = {};
  let pelea = null;
  const porId = {};   // peleas por su número: con dos parejas en el torneo del Califa, se anima la de los dados que van
  const porN = {};    // peleas contra un NPC con monito, por su línea (sus dados llevan peleaNPC = ese número)
  for (const l of e.log || []) {
    if (!l.pid) continue;
    const medio = medioDeViaje(l.texto); if (medio) viajes[l.pid] = { n: l.n, medio };
    const pl = peleaDeLinea(e, l); if (pl) { pelea = pl; if (pl.id) porId[pl.id] = pl; if (pl.figura) porN[pl.n] = pl; }
    // Jorge (1 de diciembre): quien se defiende de otro jugador elige después si manda a su esclavo de pelea (pelea.js elegirDefensa)
    else if (l.escElige && l.peleaId && porId[l.peleaId]) porId[l.peleaId].esclavos[l.pid] = l.escElige;
    const laud = laudDeLinea(l); if (laud) lauds[l.pid] = laud; else if (RE_CALLARON.test(l.texto || '')) callados[l.pid] = l.n;
    if (RE_ASESINADO.test(l.texto || '')) asesinados[l.pid] = l.n;
  }
  for (const id of Object.keys(e.jugadores || {})) {
    const j = e.jugadores[id]; if (!j?.mano) continue;
    const u = armasUsables(data, e, j, j.ciudad);                                // en Bagdad, sin Firmán, se pelea sin armas
    // Esclavo peleador (Jorge, 27 de noviembre): quien lleva al menos un esclavo de pelea tiene su monito al lado (los esclavos van a
    // la vista: son cartas públicas). esclavoArma: el arma con la que ese esclavo pelea en lugar de su amo en esta ciudad (11.3);
    // '' si no tiene ninguna. Es solo para animar: la pelea la resuelve pelea.js.
    // cargador: quien lleva al menos un esclavo de carga tiene también el monito del cargador (el de la cesta); ese nunca pelea.
    const deAtaque = ORDEN_ARMAS.filter((r) => u.includes(r) && ARMAS_ATAQUE.includes(r)), esclavo = nEsclavos(j, 'esclavoPelea') > 0;
    jugadores[id] = { arma: armaVisible(j), armaPelea: deAtaque[0] || '', arco: u.includes('arco'),
      esclavo, esclavoArma: esclavo && alfanjeEsclavoSirve(e, j) ? 'alfanje' : '',   // Jorge (30 de noviembre): SU alfanje (el de los Zanj o el que le diste) o nada
      cargador: nEsclavos(j, 'esclavoCarga') > 0,
      // Jorge (28 de noviembre): «deberían salir tantos monitos como esclavos tengas». esclavosMas: los que van además del primer
      // peleador y del primer cargador ('EP,EC,EC' = uno de pelea y dos de carga más); estos no pelean en la animación.
      esclavosMas: [...Array(Math.max(0, nEsclavos(j, 'esclavoPelea') - 1)).fill('EP'), ...Array(Math.max(0, nEsclavos(j, 'esclavoCarga') - 1)).fill('EC')].join(','),
      // esclavas abisinias (Jorge, 28 de noviembre): cuál monito acompaña a cada una ('1,2' = la 1 y la 2); no pelean
      esclavas: j.mano.filter((c) => c.tipo === 'item' && c.ref === 'esclava').map((c) => c.extra?.fig === 2 ? 2 : 1).join(','),
      escudo: !!tieneObj(j, 'OB04'),      // el escudo de cuero va a la vista (Jorge, 12 de noviembre: lo ven su dueño y los demás)
      transporte: ANIMALES.find((r) => tieneItem(j, r)) || null, viaje: viajes[id] || null,
      // arreos pintados (Jorge, 28 de noviembre): la silla se ve puesta en su caballo y las alforjas en su camello
      silla: tieneItem(j, 'silla'), alforja: tieneItem(j, 'alforja'),
      // la última vez que tocó el laúd (solo Jamil); callado: esa vez lo callaron en la votación «Que se calle Jamil» (deja de tocar ya)
      laud: lauds[id] ? { ...lauds[id], callado: (callados[id] || 0) > lauds[id].n } : null };
  }
  // viva: la pelea sigue abierta (falta que el retado decida, o faltan dados). La animación empieza con los primeros dados de la pelea.
  const idDados = e.dados?.pelea || (e.colaDados || []).find((d) => d?.pelea)?.pelea;
  // Jorge (1 de diciembre): «un esclavo fugitivo nos atacó a ambos… nunca salió la animación de las peleas». Con dos peleas contra NPC
  // seguidas (Rebelión de los Zanj: una por jugador), todos sus dados ya están en la cola y la última línea es la del segundo: se anima
  // la pelea de los dados que van en la mesa, no la última del registro.
  const vaNPC = e.dados ? e.dados.peleaNPC : !idDados && (e.colaDados || []).find((d) => d?.peleaNPC)?.peleaNPC;
  if (vaNPC && porN[vaNPC]) pelea = porN[vaNPC];
  else if (idDados && porId[idDados]) pelea = porId[idDados];
  if (pelea) pelea.viva = !!e.pelea && e.pelea.atk === pelea.atk && e.pelea.def === pelea.def;
  // Ataque de un NPC (Rayhán, esclavo fugitivo de los Zanj) que espera tu decisión antes de sus dados (Di tu número): sigue abierta.
  // Sin esto la mesa la daba por terminada sin pelear y ya no se formaban (Jorge, 1 de diciembre).
  if (pelea?.figura && e.peleaRayhan?.nLog === pelea.n) pelea.viva = true;
  // Pelea contra un NPC con monito (el esposo de Zein): activa mientras queden sus dados en la mesa; mientras tanto su monito está en el tablero.
  // Jorge (30 nov, Rebelión de los Zanj): el monito sale cuando llegan a la mesa los dados de SU pelea, no antes. Si antes va otro
  // dado (el que dice qué esclavo fugitivo te tocó), primero se tira y se cierra ése, y solo entonces aparece el esclavo.
  if (pelea?.figura) pelea.activa = e.dados ? e.dados.peleaNPC === pelea.n : (e.colaDados || []).some((d) => d && d.peleaNPC === pelea.n);
  return { jugadores, pelea, asesinados };
}
