import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Carta, { tieneLectura } from './Carta.jsx';
import { enviar, marcarCartaEnPantalla, marcarCartaPorLeer, useJuego } from '../game/store.js';
import { escenaActual } from '../game/escena3d.js';
import { ACCIONES } from '../game/protocol.js';
import { cartaEspera } from '../game/orden.js';
import { nombreCorto } from '../game/data.js';
import { sonidoDeCarta } from '../game/sonidos3d.js';
import '../styles/ui.css';

import { lecturaMs, MIN_LECTURA_MS as MIN_NORMAL } from '../game/lectura.js';
// Jorge (19 de noviembre): todas las cartas se cierran a los 3 s (antes 4); Traición en Jerusalén, a los 7 s.
export const MIN_LECTURA_MS = (import.meta.env.VITE_DEMO === '1' && Number(new URLSearchParams(location.search).get('minLectura'))) || MIN_NORMAL;
const minLectura = (c) => (MIN_LECTURA_MS !== MIN_NORMAL ? MIN_LECTURA_MS : lecturaMs(c));
const PASO_MS = 1800;            // la ficha camina por la ruta entre 1.3 y 3.6 s (Peon3D.jsx): la carta espera a que casi llegue
const GIRO_MS = 600;             // el dorso se ve y gira; luego entra el anverso (animaciones .carta-dorso / .modal-carta.gira)
const DORSOS = { evento: 'eventos', historico: 'historicos', mensaje: 'mensajes', objeto: 'objetos', item: 'objetos', especial: 'objetos', trivia: 'trivia', mesa: 'trivia', cuento: 'cc', personaje: 'personajes', reto: 'retos', ifrit: 'ifrit', ej: 'cc' };
const sinMovimiento = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Ciclo de vida de una carta (ver plan «Cartas bajo demanda»):
//   1. llega a estado.historial (DATOS) -> entra en la cola de lectura
//   2. espera a que la ficha termine de moverse, muestra el dorso y gira; luego se MONTA un único <Carta completa>;
//      barra descendente de 3 s (7 s Traición en Jerusalén); el botón Cerrar espera a que acabe (los cuentos de ambiente se cierran al instante)
//   3. al cerrar se DESMONTA (se libera el DOM y las imágenes) y solo permanece el dato en el historial
// «Última carta» e historial vuelven a dibujar la carta desde esos datos (modo consulta, sin temporizador).
export default function ModalCarta({ s, consulta, onCerrarConsulta, huellaCiudades }) {
  const vistos = useRef(null);
  const recienEncolada = useRef(false);   // hay cartas nuevas que todavía no llegan a la cola (setCola es asíncrono)
  const botonCerrar = useRef(null), puedeCerrarRef = useRef(false);
  const [cola, setCola] = useState([]);
  const [abierto, setAbierto] = useState(0);
  const [resta, setResta] = useState(0);
  const [fase, setFase] = useState('frente');      // espera | dorso | frente
  const veniaVacia = useRef(true);
  const ifritFuera = useJuego((x) => x.ifritFuera);   // juego 3D: el genio ya salió de la lámpara
  // Jorge (27 nov): en pantallas chicas, durante la primera ronda, un dedo que parpadea fuera de la carta dice «Toca la carta»
  // (tocarla agranda la letra). Dura 3 s o hasta que la toquen.
  const [dedo, setDedo] = useState(false);

  useEffect(() => {
    // Al montar (inicio de partida o recarga) solo se dan por leídas las cartas antiguas; la del arranque (evento de la ronda 1) sí se muestra.
    if (!vistos.current) vistos.current = new Set(s.historial.filter((h) => s.ahora - h.t > 15000).map((h) => h.nro));
    const nuevos = s.historial.filter((h) => !vistos.current.has(h.nro) && (!h.para || h.para.includes(s.yo)));
    if (nuevos.length) { nuevos.forEach((h) => vistos.current.add(h.nro)); recienEncolada.current = true; setCola((c) => [...c, ...nuevos.map((h) => h.nro)]); }
  }, [s.historial, s.yo]);

  // Si alguien se movió, las cartas que se estaban leyendo se cierran (siguen en el Historial); las que hay que responder y las de la llegada, no.
  const ciudades = useRef(huellaCiudades), ultimaNro = useRef(0);
  useEffect(() => {
    if (ciudades.current !== huellaCiudades) {
      ciudades.current = huellaCiudades;
      const lim = ultimaNro.current, porNro = Object.fromEntries(s.historial.map((h) => [h.nro, h]));
      setCola((c) => c.filter((n) => n > lim || porNro[n]?.deck !== 'cuento'));   // Jorge (8 de noviembre): solo se cierran los cuentos de ambiente; las demás cartas esperan a que las cierres
    }
    ultimaNro.current = Math.max(0, ...s.historial.map((h) => h.nro));
  }, [huellaCiudades, s.historial]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Avisa al servidor hasta qué carta cerró este jugador (Yafar NPC espera a que todos cierren sus cartas).
  // Jorge (27 de noviembre): las consecuencias van HASTA que se cierran todas las cartas. Una carta recién llegada ya está en «vistos»
  // pero la cola aún no se actualiza en este mismo render: sin esta espera se avisaba «leída» antes de mostrarla (el posadero que ronca
  // cobraba las 5 noches antes de que saliera su carta).
  const avisado = useRef(0);
  useEffect(() => {
    if (recienEncolada.current) { recienEncolada.current = false; return; }   // la cola cambia en el siguiente render y este efecto vuelve a correr
    if (!vistos.current) return;
    // Jorge (3 de diciembre, R29): «no deja continuar». Con una carta POSTERIOR a los dados esperando en la fila (espera a que cierres los
    // dados), antes no se avisaba nada: el servidor seguía creyendo abiertas las cartas ANTERIORES, ya cerradas, y no dejaba cerrar los
    // dados (cada uno esperaba al otro). Ahora, si la primera de la fila espera a los dados, se avisa hasta la última carta cerrada antes
    // de ella; en cualquier otro caso se sigue avisando solo con la fila vacía (las consecuencias, tras cerrar todas).
    const esperaDados = !!s.dados && cola.length > 0 && s.dados.id < Math.min(...cola);
    if (cola.length && !esperaDados) return;
    const tope = cola.length ? Math.min(...cola) : Infinity;
    const max = Math.max(0, ...[...vistos.current].filter((n) => n < tope));
    if (max > avisado.current) { avisado.current = max; enviar({ t: 'leido', nro: max }); }
  }, [cola, s.historial, s.dados?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const consultaObj = consulta && typeof consulta === 'object' ? consulta : null;
  // Una carta nueva espera a que se cierren los dados en pantalla (p. ej. el Botín tras ganar una pelea no tapa el resultado).
  // Prioridad de ventanas: primero lo que hay que responder (tu decisión, tu voto) y los dados; las cartas nuevas esperan detrás.
  const debesResponder = (s.pend?.mia && !s.pend.respondiste) || (s.votoReinicio?.votas && s.votoReinicio.miVoto == null);
  // Una carta publicada ANTES que los dados se lee primero (da el contexto de la tirada); las posteriores (p. ej. el Botín) esperan a que se cierren.
  // Jorge (19 de noviembre): la carta que provoca una decisión se lee ANTES que sus botones (antes la decisión la tapaba: p. ej. la Leva
  // del sultán mostraba «alistarte / pagar» antes de la carta). Solo esperan detrás de tu decisión las cartas posteriores a ella.
  // Mientras haya dados pendientes la decisión no se ve (Decision.jsx), así que no tapa ninguna carta: así nunca se esperan en círculo.
  // Jorge (19 de noviembre, más tarde): orden general carta → dados → decisión. Ninguna carta espera detrás de una decisión (antes, una
  // carta posterior a la decisión esperaba, la decisión esperaba a los dados y los dados a esa carta: todo se trababa). Solo el voto de
  // reinicio sigue tapando las cartas.
  void debesResponder;
  const tapaDados = consulta == null && cartaEspera({ cola0: cola[0], dados: s.dados, votoPendiente: s.votoReinicio?.votas && s.votoReinicio.miVoto == null });
  const nroActual = consultaObj ? consultaObj.nro : tapaDados ? null : (consulta ?? cola[0] ?? null);
  const modoLectura = consulta == null && cola.length > 0 && !tapaDados;
  useEffect(() => { marcarCartaEnPantalla(modoLectura ? cola[0] : null); }, [modoLectura, cola[0]]);
  useEffect(() => { marcarCartaPorLeer(cola[0] ?? null); }, [cola[0]]);   // eslint-disable-line react-hooks/exhaustive-deps
  const carta = useMemo(() => consultaObj || (nroActual != null ? s.historial.find((h) => h.nro === nroActual) : null), [nroActual, s.historial, consultaObj]);

  useLayoutEffect(() => {
    if (!modoLectura) { veniaVacia.current = true; setFase('frente'); return undefined; }
    if (sinMovimiento()) { veniaVacia.current = false; setFase('frente'); return undefined; }
    const espera = veniaVacia.current ? PASO_MS : 0; veniaVacia.current = false;
    setFase(espera ? 'espera' : 'dorso');
    const t1 = setTimeout(() => setFase('dorso'), espera), t2 = setTimeout(() => setFase('frente'), espera + GIRO_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [modoLectura, nroActual]);

  useEffect(() => {
    if (!modoLectura || fase !== 'frente') return undefined;
    const ms = minLectura(carta);
    const t0 = Date.now(); setAbierto(t0); setResta(Math.ceil(ms / 1000));
    const iv = setInterval(() => { const r = Math.max(0, Math.ceil((ms - (Date.now() - t0)) / 1000)); setResta(r); if (r === 0) clearInterval(iv); }, 200);
    return () => clearInterval(iv);
  }, [modoLectura, nroActual, fase]);

  // Juego 3D: la carta suena al girar el dorso y, si su tema lo pide (tormenta, mar, acero…), al mostrarse el anverso; nunca antes.
  // Mientras la carta está oculta (anima una pelea o el genio aún no sale) no suena: espera a que se vea.
  const esperaGenio = modoLectura && !!carta && s.pend?.tipo === 'ifrit' && !!escenaActual() && !ifritFuera;
  useEffect(() => {
    if (!modoLectura || !carta || esperaGenio || (fase !== 'dorso' && fase !== 'frente')) return undefined;
    const clave = fase === 'dorso' ? 'carta-voltear' : sonidoDeCarta(carta);
    if (!clave) return undefined;
    let reloj = 0;
    const sonar = () => { if (document.body.classList.contains('viendo-pelea')) { reloj = setTimeout(sonar, 200); return; } escenaActual()?.tocar(clave); };
    sonar();
    return () => clearTimeout(reloj);
  }, [modoLectura, nroActual, fase, esperaGenio]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (puedeCerrarRef.current) botonCerrar.current?.focus({ preventScroll: true }); });
  // Jorge (23 de noviembre): toda carta trae el foco en Cerrar y Enter la cierra (cuando ya se puede); el espacio ni cierra ni hace de Enter.
  const hayCarta = !!carta;
  useEffect(() => {
    if (!hayCarta) return undefined;
    const tecla = (ev) => {
      if (ev.key !== 'Enter' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target, b = botonCerrar.current;
      if (t && t !== b && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName || '')) && t.closest?.('.carta, .modal-pie')) return;   // Enter sobre una opción de la carta elige esa opción
      ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.repeat) return;
      const m = document.querySelector('.carta .fila-marcada');   // una opción marcada con Shift + flechas
      if (m && !m.disabled && m.offsetParent) { m.click(); return; }
      if (b && !b.disabled) b.click();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [hayCarta]);
  const chica = typeof document !== 'undefined' && ['xs', 's'].includes(document.querySelector('.lienzo')?.dataset.tam);
  const conDedo = !!carta && modoLectura && fase === 'frente' && s.ronda === 1 && chica && tieneLectura(carta);
  useEffect(() => {
    if (!conDedo) { setDedo(false); return undefined; }
    setDedo(true); const t = setTimeout(() => setDedo(false), 3000); return () => clearTimeout(t);
  }, [conDedo, carta?.nro]);
  if (!carta) return null;
  if (modoLectura && fase === 'espera') return null;
  if (modoLectura && s.pend?.tipo === 'ifrit' && escenaActual() && !ifritFuera) return null;   // primero sale el genio, sin ninguna carta encima (Jorge, 27 de noviembre); luego su carta
  if (modoLectura && fase === 'dorso') {
    return (
      <div className="modal-fondo" role="dialog" aria-modal="true" aria-label={carta.titulo}>
        <div className="modal-carta"><div className="carta-dorso" style={{ animationDuration: GIRO_MS + 'ms' }}><img src={`/cartas/dorsos/${DORSOS[carta.deck] || 'cc'}.webp`} alt="" /></div></div>
      </div>
    );
  }
  const puedeCerrar = !modoLectura || resta === 0 || carta.deck === 'cuento' || (carta.deck === 'trivia' && !!carta.resuelto);   // una trivia ya contestada se cierra sin esperar
  puedeCerrarRef.current = puedeCerrar;
  const cerrar = () => { if (!puedeCerrar) return; if (modoLectura) setCola((c) => c.slice(1)); else onCerrarConsulta(); };
  const quien = carta.quien ? s.jugadores[carta.quien] : null;
  const esTrivia = carta.deck === 'trivia';
  const enCurso = s.turno?.ccActual?.nro === carta.nro;
  const soyYo = s.turno?.pid === s.yo;
  const res = carta.resuelto;

  return (
    <div className="modal-fondo" role="dialog" aria-modal="true" aria-label={carta.titulo} onClick={(e) => e.target === e.currentTarget && cerrar()}>
      <div className={`modal-carta${modoLectura ? ' gira' : ''}`} key={modoLectura ? carta.nro : 'consulta'}>
        <div className="modal-sup">
          <span>{quien ? `${quien.nombre} · ${nombreCorto(quien.pj) || ''}` : 'Para toda la mesa'}{carta.para ? ' · privada' : ''}</span>
          {modoLectura && cola.length > 1 && <span className="chip">{cola.length} por leer</span>}
          {!modoLectura && <span className="chip">Consulta</span>}
        </div>
        {modoLectura && (
          <div className="barra-lectura" role="progressbar" aria-label="Tiempo mínimo de lectura" aria-valuemin="0" aria-valuemax={minLectura(carta) / 1000} aria-valuenow={resta}>
            <i className="barra-i" key={abierto} style={{ animationDuration: minLectura(carta) + 'ms' }} />
          </div>
        )}
        <div className="carta-tocable" onPointerDown={() => setDedo(false)}>
        <Carta datos={carta} key={carta.nro}>
          {esTrivia && (
            <div className="opciones" role="group" aria-label="Opciones">
              {carta.opciones.map((o, i) => (
                <button key={i} hidden={enCurso && s.turno.ccActual.descartada === i && !res} className={`opcion${res ? (i === res.correcta ? ' ok' : i === res.elegida ? ' mal' : '') : ''}${res && i === res.elegida ? ' elegida' : ''}`}
                  disabled={!(enCurso && soyYo && !res)} onClick={() => enviar(ACCIONES.responderCC(i))}>
                  {String.fromCharCode(65 + i)}. {o}
                </button>
              ))}
              {res && <p className="nota-crp">{res.acierto ? '¡Correcto! ' : 'Respuesta correcta: ' + carta.opciones[res.correcta] + '. '}{res.nota}</p>}
              {!res && !(enCurso && soyYo) && <p className="c-nota">Responde {quien?.nombre || 'el jugador en turno'}. La respuesta se revela al contestar.</p>}
            </div>
          )}
        </Carta>
        </div>
        <div className="modal-pie">
          {dedo && <span className="toca-carta" aria-hidden="true"><span className="toca-dedo">👆</span><span>Toca la carta</span></span>}
          {consultaObj?.uid && s.mano.some((c) => c.uid === consultaObj.uid && c.venta != null) && s.turno?.pid === s.yo && <button className="btn sec" onClick={() => { enviar(ACCIONES.vender(consultaObj.uid)); onCerrarConsulta(); }}>Vender</button>}
          <button className="btn modal-cerrar" ref={botonCerrar} disabled={!puedeCerrar} onClick={cerrar} onKeyDown={(e) => { if (e.key === ' ') e.preventDefault(); }} onKeyUp={(e) => { if (e.key === ' ') e.preventDefault(); }}>
            {puedeCerrar ? 'Cerrar' : `Leyendo… ${resta}`}
          </button>
        </div>
      </div>
    </div>
  );
}
