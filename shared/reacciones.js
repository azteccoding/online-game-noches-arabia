// Reacciones rápidas entre jugadores (regla de la casa): burbujas breves que no bloquean nada ni quedan en el registro.
// «turno»: para quien está jugando (no te las puedes mandar a ti); «todos»: para la mesa.
export const REACCIONES = [
  { id: 'dormir', para: 'turno', emoji: '😴', texto: '¡Apúrate, que nos estamos durmiendo!' },
  { id: 'te', para: 'turno', emoji: '🫖', texto: '¡Que se enfría el té!' },
  { id: 'camellos', para: 'turno', emoji: '🐪', texto: 'Los camellos ya bostezan…' },
  { id: 'arena', para: 'turno', emoji: '⏳', texto: 'Se acaba la arena del reloj.' },
  { id: 'ojitos', para: 'turno', emoji: '👀', texto: '¿Ya merito?' },
  { id: 'pelea', para: 'todos', emoji: '⚔️', texto: '¡Pelea!' },
  { id: 'comercio', para: 'todos', emoji: '🤝', texto: '¡Comerciemos!' },
  { id: 'matemosYafar', para: 'todos', emoji: '🗡️', texto: '¡Matemos a Yafar!' },
  { id: 'vengan', para: 'todos', emoji: '🐫', texto: '¡Vengan conmigo a {ciudad}!' },   // {ciudad} = donde está quien la manda
  { id: 'bien', para: 'todos', emoji: '👏', texto: '¡Bien jugado!' },
  { id: 'enojo', para: 'todos', emoji: '😠', texto: '¡Por las barbas del Califa!' },
  { id: 'fiesta', para: 'todos', emoji: '🎉', texto: '¡Que viva la fiesta!' },
  { id: 'furia', para: 'todos', emoji: '😡', texto: '¡P#@$%T!*¿?#@M!' },
  { id: 'extranar', para: 'todos', emoji: '😢', texto: '¡Te extrañaremos!' },
  { id: 'manitas', para: 'todos', emoji: '👉👈', texto: 'Como que ya se tardó, ¿No?' },
];
export const ESPERA_REACCION_MS = 1000;   // antirrebote de 1 s

// Valida y arma la reacción; devuelve { error } o { r }. `ultima` = ms de la última reacción de ese jugador.
export function armarReaccion(e, pid, id, ahora, ultima = 0) {
  const def = REACCIONES.find((x) => x.id === id), j = e.jugadores[pid];
  if (!def) return { error: 'Reacción desconocida.' };
  if (!j || !j.pj || j.npc || (e.fase !== 'juego' && e.fase !== 'fin')) return { error: 'Las reacciones son para quien juega la partida.' };   // también eliminados y al final
  const falta = ESPERA_REACCION_MS - (ahora - ultima);
  if (falta > 0) return { error: `Espera ${Math.ceil(falta / 1000)} s para mandar otra reacción.` };
  const turno = turnoEnMesa(e) && e.jugadores[turnoEnMesa(e)];
  if (def.para === 'turno') {
    if (!turno) return { error: 'Ahora no está jugando nadie.' };
    if (turno.id === pid) return { error: 'Es tu turno: esa reacción es para los demás.' };
    if (turno.npc) return { error: 'Al NPC no le hacen falta prisas.' };
  }
  if (id === 'matemosYafar' && !Object.values(e.jugadores).some((x) => x.pj === 'B' && !x.eliminado)) return { error: 'Yafar no está en la partida.' };
  if (id === 'matemosYafar' && j.pj === 'B') return { error: 'Yafar no va a pedir que lo maten.' };
  const texto = def.texto.replace('{ciudad}', j.ciudad || 'Bagdad');
  return { r: { id, emoji: def.emoji, texto, de: pid, nombre: j.nombre, a: def.para === 'turno' ? turno.id : null, aNombre: def.para === 'turno' ? turno.nombre : null, ts: ahora } };
}

// Jorge (24 de noviembre, solo en el 3D): Yafar NPC contesta a dos reacciones, con su propia burbuja.
//  · «¡Matemos a Yafar!»: siempre contesta «Te estoy esperando», con un cuchillo.
//  · «Como que ya se tardó, ¿No?»: solo cuando es el turno de Yafar; una de cada tres veces «Paciencia, esclavo» y las otras dos
//    «Tardaré lo que tenga que tardar».
// Jorge (26 de noviembre): «Yafar no contesta a ese emoji y es su turno; debería responder "Paciencia, esclavo" y otro más». No
// contestaba porque su turno se juega al instante: en la mesa todavía se ve «Turno de Yafar» (sus dados siguen abiertos al empezar el
// turno del siguiente), pero en el servidor ya era el turno del otro. Ahora cuenta el turno que se ve en la mesa, como turnoVisible del
// tablero, con las dos respuestas que él dio el 24 de noviembre (no se inventa otra).
export const RESPUESTAS_YAFAR = {
  matemosYafar: [{ emoji: '🔪', texto: 'Te estoy esperando' }],
  manitas: [{ emoji: '😏', texto: 'Paciencia, esclavo' }, { emoji: '⏳', texto: 'Tardaré lo que tenga que tardar' }],
};
export const ESPERA_YAFAR_MS = 1200;   // lo que tarda en contestar
// De quién es el turno que se ve en la mesa: si el siguiente apenas empieza (ingreso) y los dados abiertos son del anterior, sigue
// siendo del anterior (lo mismo que turnoVisible en src/game/escena3d.js).
// Jorge (30 de noviembre: «es el turno de Yafar pero sale como si no fuera de nadie»): entre una ronda y otra (e.turno vacío mientras
// salen los eventos de la ronda nueva) la mesa sigue siendo de quien jugó al último (e.turnoPrevio), o de quien tiene sus dados
// abiertos, hasta que empiece el turno siguiente. Así se ve «Turno de Yafar», se le pueden mandar reacciones y contesta.
export function turnoEnMesa(e) {
  const t = e?.turno, d = e?.dados;
  if (t && d && t.fase === 'ingreso' && d.por !== t.pid && e.jugadores?.[d.por]) return d.por;
  if (!t && e?.fase === 'juego') {
    if (d && e.jugadores?.[d.por]) return d.por;
    if (e.turnoPrevio && e.jugadores?.[e.turnoPrevio] && !e.jugadores[e.turnoPrevio].eliminado) return e.turnoPrevio;
  }
  return t?.pid ?? null;
}
// r: la reacción recién mandada (la que devuelve armarReaccion). Devuelve la burbuja de Yafar NPC, o null si no contesta.
export function respuestaYafar(e, r, ahora, azar = Math.random()) {
  const y = Object.values(e?.jugadores || {}).find((x) => x.pj === 'B' && x.npc && !x.eliminado);
  if (!y || !r || r.de === y.id) return null;
  let c = null;
  if (r.id === 'matemosYafar') c = RESPUESTAS_YAFAR.matemosYafar[0];
  else if (r.id === 'manitas' && turnoEnMesa(e) === y.id) c = RESPUESTAS_YAFAR.manitas[azar < 1 / 3 ? 0 : 1];
  return c ? { id: 'yafar:' + r.id, emoji: c.emoji, texto: c.texto, de: y.id, nombre: y.nombre, a: r.de, aNombre: r.nombre, ts: ahora } : null;
}
