// Las filas que recorre Shift + flecha arriba o abajo (Jorge, 23 y 24 de noviembre). Primero lo que el jugador acaba de abrir a
// propósito (las reacciones rápidas, tecla e), luego lo que pide respuesta (las opciones de la carta abierta, las de la decisión)
// y al final el menú abierto (acciones, mercado, tratos). Sin filas, Shift + flechas mueve la cámara tres veces más rápido
// (escena3d/camara.js): por eso las dos partes preguntan aquí.
const visibles = (sel) => [...document.querySelectorAll(sel)].filter((f) => f.offsetParent && !f.disabled);
export function filasDeMenu() {
  let filas = visibles('.reacciones-lista button');
  if (!filas.length) filas = visibles('.carta .opciones button');
  if (!filas.length) filas = visibles('.decision .decision-botones > button, .decision .decision-opc > li, .decision > button, .decision-num ~ button');
  if (!filas.length) filas = visibles('[role="dialog"] .accion-fila, [role="dialog"] .lista-merc > li, [role="dialog"] .trato.entrante');
  if (!filas.length) filas = visibles('.hoja-ciudad .btn-viajar');   // la ventana de una ciudad (teclas «.» y «,»): Shift + flecha abajo marca «Viajar» (Jorge, 27 de noviembre)
  return filas;
}

// Jorge (3 de diciembre): en las ventanas para elegir un número (la decisión con − y +, como los sirvientes del reto R1, y la
// cantidad de un producto del Bazar) las teclas + y − suben y bajan el número, y mientras esa ventana esté abierta no acercan ni
// alejan la cámara. Devuelve los pares [−, +] visibles, el más indicado primero: el de la decisión, luego el de la fila marcada con
// Shift + flechas, luego el de la fila bajo el mouse y al final los demás, en orden.
export function paresDeNumero() {
  const pares = [...document.querySelectorAll('button[aria-label="Más"]')].filter((b) => b.offsetParent).map((mas) => {
    const caja = mas.parentElement, menos = caja && caja.querySelector('button[aria-label="Menos"]');
    return menos ? { menos, mas, caja } : null;
  }).filter(Boolean);
  const peso = ({ caja }) => (caja.closest('.decision') ? 0 : caja.closest('.fila-marcada') ? 1 : caja.closest('li:hover') ? 2 : 3);
  return pares.map((p, i) => ({ ...p, i })).sort((a, b) => peso(a) - peso(b) || a.i - b.i);
}
export const esTeclaMas = (ev) => ev.key === '+' || ev.code === 'NumpadAdd';
export const esTeclaMenos = (ev) => ev.key === '-' || ev.code === 'NumpadSubtract';
