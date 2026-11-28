import { nochesTratoEsclavas, esNombreEsclava } from '../../shared/base.js';
// Avisos en los tratos entre jugadores (Jorge, 8 de noviembre): leyenda roja «Trato costoso» si se piden más de 50 dinares o más
// de 100 noches; «Trato demasiado barato» si el trato lleva dinares (pedidos u ofrecidos) entre 1 y 4. Sin dinares, no sale.
export const COSTOSO_DINARES = 50, COSTOSO_NOCHES = 100, BARATO_DINARES = 5, ALERTA_DINARES = 100, ALERTA_NOCHES = 200;
const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
export function avisosTrato(ofrece = {}, pide = {}) {
  const r = [];
  if (n(pide.dinares) > COSTOSO_DINARES || n(pide.noches) > COSTOSO_NOCHES) r.push('Trato costoso');
  if ([n(pide.dinares), n(ofrece.dinares)].some((d) => d > 0 && d < BARATO_DINARES)) r.push('Trato demasiado barato');
  // Jorge (23 de noviembre): una alerta cuando los dinares pasan de 100 y otra cuando las noches pasan de 200 (de cualquiera de los dos lados)
  if (Math.max(n(pide.dinares), n(ofrece.dinares)) > ALERTA_DINARES) r.push(`Más de ${ALERTA_DINARES} dinares`);
  if (Math.max(n(pide.noches), n(ofrece.noches)) > ALERTA_NOCHES) r.push(`Más de ${ALERTA_NOCHES} noches`);
  return r;
}
// Jorge (28 de noviembre): «deja claro a ambos en mensajes que les ganarán noches con esa compra». Nota verde en la propuesta, para quien
// la manda y para quien la recibe: vender esclavas abisinias entre jugadores da 50 noches a cada uno (por esclava vendida).
export function notaEsclavas(ofrece = {}, pide = {}) {
  const c = (x) => (x.nombres || []).filter(esNombreEsclava).length;
  const extra = nochesTratoEsclavas(c(ofrece), c(pide), n(ofrece.dinares), n(pide.dinares));
  if (!extra) return '';
  return `Venta de esclava abisinia: al cerrar este trato, los dos ganan ${extra} noches cada uno.`;
}
