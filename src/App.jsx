import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useJuego, iniciarJuego, leer, avisar, avisarPerdida, enviar, cerrarAviso } from './game/store.js';
import { ACCIONES } from './game/protocol.js';
import { alertaVisible } from './game/orden.js';
import { cartaSinCerrar } from './game/lectura.js';
import { DATA } from './game/data.js';
import { useLienzo, LienzoCtx } from './hooks/useLienzo.js';
import Entrada from './components/Entrada.jsx';
import Lobby from './components/Lobby.jsx';
import Tablero3D from './components/Tablero3D.jsx';
import { turnoVisible } from './game/escena3d.js';
import { useTrasViajes } from './hooks/useTrasViajes.js';
import { BurbujasReacciones, BotonReacciones } from './components/Reacciones.jsx';
import { filasDeMenu, paresDeNumero, esTeclaMas, esTeclaMenos } from './hooks/filasMenu.js';
import { mostrarInicio, quitarInicioCarga } from './inicio.js';
import BarraEstado from './components/BarraEstado.jsx';
import PanelAcciones from './components/PanelAcciones.jsx';
import AccionesTurno from './components/AccionesTurno.jsx';
import ModalCarta from './components/ModalCarta.jsx';
import Dados from './components/Dados.jsx';
import Decision from './components/Decision.jsx';
import MenuPersonajes from './components/MenuPersonajes.jsx';
import Mano from './components/Mano.jsx';
import Misiones from './components/Misiones.jsx';
import HojaCiudad from './components/HojaCiudad.jsx';
import Intercambio from './components/Intercambio.jsx';
import { PanelChat, AvisoChat } from './components/Chat.jsx';
import AlertaTrato, { AvisosTrato } from './components/AlertaTrato.jsx';
import VictoriaYafar from './components/VictoriaYafar.jsx';
import PanelAnfitrion from './components/PanelAnfitrion.jsx';
import { Historial, Registro } from './components/Registro.jsx';
import AcercaDe from './components/AcercaDe.jsx';
import Fin from './components/Fin.jsx';
import AlarmaDesconexion from './components/AlarmaDesconexion.jsx';
import AvisoEspera from './components/AvisoEspera.jsx';
import AvisoBuscado from './components/AvisoBuscado.jsx';
import VotoReinicio from './components/VotoReinicio.jsx';
import CallarJamil from './components/CallarJamil.jsx';
import Alerta from './components/Alerta.jsx';
import './styles/ui.css';

const params = new URLSearchParams(location.search);
const DEMO = import.meta.env.VITE_DEMO === '1';
const Galeria = DEMO ? React.lazy(() => import('./components/Galeria.jsx')) : null;

function Juego({ lienzo }) {
  const sVivo = useJuego((x) => x.estado);
  const [s, enViaje] = useTrasViajes(sVivo);   // cartas y consecuencias esperan a que la ficha llegue a su ciudad
  const conexion = useJuego((x) => x.conexion);
  const error = useJuego((x) => x.error);
  const aviso = useJuego((x) => x.aviso);
  const demo = useJuego((x) => x.demo);
  const pids = useJuego((x) => x.pids);
  const [verTablero, setVerTablero] = useState(false);   // sin personaje en la primera ronda: mirar la partida en vez de la sala
  const [panel, setPanel] = useState(null);
  const panelRef = useRef(null); panelRef.current = panel;   // para las teclas «.» y «,» (qué ciudad está abierta)       // personajes | mano | mercado | acciones | misiones | historial | registro | anfitrion | acerca | ciudad:X
  const [consulta, setConsulta] = useState(null);
  const [verFin, setVerFin] = useState(true);
  useEffect(() => { if (s?.fase === 'fin') setVerFin(true); }, [s?.fase]);   // cada vez que la partida termina (también tras «Volver a la partida») sale el resultado
  // Pantalla de inicio (Jorge, 25 de noviembre; inicio.js). Al cargar la página no tiene duración mínima: se quita en cuanto el juego
  // carga. Al comenzar la partida vuelve a salir 1.5 segundos, a todos, en cuanto la sala pasa a la partida (sea por el clic en
  // «Comenzar partida» o por la cuenta regresiva).
  useEffect(() => { quitarInicioCarga(); }, []);
  const faseAntes = useRef(null);
  useEffect(() => { if (faseAntes.current === 'lobby' && s?.fase === 'juego') mostrarInicio(); faseAntes.current = s?.fase ?? null; }, [s?.fase]);
  const leyendo = useJuego((x) => x.cartaEnPantalla), porLeer = useJuego((x) => x.cartaPorLeer);
  // Avisos verdes: premios propios (dinares o noches que suben) y comienzo de cada ronda.
  const prev = useRef(null);
  useEffect(() => {
    const mi = s?.jugadores?.[s.yo];
    if (!s || !mi || s.fase !== 'juego') { prev.current = null; return; }
    const propia = Math.max(0, ...(s.anuncios || []).filter((a) => a.propio).map((a) => a.id));   // última alerta con el desenlace de un reto propio
    const p = prev.current;
    // Jorge (30 nov): «las alertas en rojo que dicen que perdiste ocurren al mismo tiempo que la animación de pérdida de dinares o
    // noches, es decir hasta haber cerrado TODAS las cartas en fila». Mientras quede una carta por cerrar, el aviso espera (la cuenta
    // se hace contra lo último que se vio sin cartas) y sale junto con el «−N» de la barra.
    if (p && (cartaSinCerrar(s) || leyendo != null || porLeer != null)) {
      if (s.ronda > p.ronda) { avisar(`Comienza la ronda ${s.ronda}`); p.ronda = s.ronda; }
      return;
    }
    prev.current = { din: mi.dinares, noc: mi.noches, ronda: s.ronda, logN: s.log.length ? s.log[s.log.length - 1].n || 0 : 0, propia };
    if (!p) return;
    if (s.ronda > p.ronda) avisar(`Comienza la ronda ${s.ronda}`);
    if (propia > p.propia) return;   // el desenlace del reto ya dice qué ganaste y qué perdiste: no se repite en otro aviso
    const dd = mi.dinares - p.din, dn = mi.noches - p.noc;
    if (dd < 0) {                                                       // pagos y pérdidas: aviso rojo con el motivo (alojamiento, robo, multa…)
      const motivo = s.log.filter((l) => (l.n || 0) > p.logN && !l.saldo && (l.pid === s.yo || l.texto.includes(mi.nombre))).pop()?.texto;
      avisarPerdida(`Pierdes ${-dd} dinares${motivo ? ': ' + motivo : ''}`);
    }
    if (dd > 0 || dn > 0) {
      const motivo = s.log.filter((l) => (l.n || 0) > p.logN && !l.saldo && (l.pid === s.yo || l.texto.includes(mi.nombre))).pop()?.texto;
      avisar(`Ganaste ${[dd > 0 && `${dd} dinares`, dn > 0 && `${dn} noches`].filter(Boolean).join(' y ')}${motivo ? ': ' + motivo : ''}`);
    }
  }, [s, leyendo, porLeer]);   // eslint-disable-line react-hooks/exhaustive-deps

  // El panel de Acciones se cierra solo al viajar, al usar la acción principal o al comprar/vender; se vuelve a abrir a mano.
  const huellaAcc = s?.jugadores?.[s.yo] ? `${s.jugadores[s.yo].ciudad}|${s.turno?.principal}|${s.jugadores[s.yo].dinares}|${s.mano?.length}` : '';
  const huellaPrev = useRef(huellaAcc);
  // Cuando salen dados se cierran los paneles abiertos (Acciones, Mercado, Mano…) para que se vea la tirada.
  // Jorge (19 de noviembre): los dados de un reto ajeno no se le muestran a los demás, así que tampoco les cierran el mercado ni otro panel.
  // Igual con el dado de ingreso de otro jugador: queda en el registro y, solo si lo acierta, sale un anuncio gris.
  const dadosAjenos = !!s?.dados && s.dados.por !== s.yo && (String(s.dados.motivo || '').startsWith('reto:') || (s.dados.motivo === 'ingreso' || s.dados.motivo === 'tumba'));
  const idDados = dadosAjenos ? null : s?.dados?.id;
  useEffect(() => { if (idDados) setPanel(null); }, [idDados]);
  // Resultado de los retos ajenos: alerta verde (lo logró) o gris (no lo logró / en curso). Y el desenlace de tus propios retos (Jorge,
  // 21 de noviembre): verde si lo lograste, roja si no, gris si sigue en curso. Todas duran 3 s (23 de noviembre) y se cierran al tocarlas o deslizarlas.
  const [anunciosVistos, setAnunciosVistos] = useState(null);
  useEffect(() => {
    if (!s?.anuncios || anunciosVistos) return;
    setAnunciosVistos(new Set(s.anuncios.filter((a) => s.ahora - a.t > 20000).map((a) => a.id)));   // al entrar o recargar, los viejos ya no salen
  }, [s?.anuncios]);   // eslint-disable-line react-hooks/exhaustive-deps
  const anuncios = !anunciosVistos || s?.dados ? [] : (s?.anuncios || []).filter((a) => !anunciosVistos.has(a.id) && (!a.propio || alertaVisible({ leyendo, porLeer, id: a.id }))).slice(-3);
  // Cuando alguien se mueve de ciudad se cierran las ventanas abiertas en todas las pantallas; los dados y las decisiones siguen.
  const huellaCiudades = s ? Object.values(s.jugadores).map((j) => j.id + j.ciudad).join() : '';
  const ciudadesPrev = useRef(huellaCiudades);
  useEffect(() => {
    if (ciudadesPrev.current && ciudadesPrev.current !== huellaCiudades && s?.fase === 'juego') { setPanel(null); setConsulta(null); }
    ciudadesPrev.current = huellaCiudades;
  }, [huellaCiudades]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (huellaPrev.current !== huellaAcc && panel === 'acciones') setPanel(null);
    huellaPrev.current = huellaAcc;
  }, [huellaAcc]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (DEMO && params.get('demo')) iniciarJuego({ demo: true, nombre: params.get('nombre') || 'Dulce' });
  }, []);

  const abrir = useCallback((p) => {
    if (p && typeof p === 'object') { setConsulta(p); return; }   // una carta: las fichas de la barra de arriba (Jorge, 28 de noviembre: BUG1)
    if (p === 'ultima') { const u = leer().estado?.ultimaCarta; if (u != null) setConsulta(u); return; }
    if (p === 'mercado-tratos' || p.startsWith('mercado-contra:')) { setPanel(p); return; }   // desde la alerta de trato
    if (p.startsWith('carta:')) { setPanel(null); setConsulta(Number(p.slice(6))); return; }   // la carta que falta responder
    if (p === 'evento') { const h = leer().estado?.historial.slice().reverse().find((x) => x.deck === 'evento'); if (h) setConsulta(h.nro); return; }
    setPanel((a) => (a === p ? null : p));
  }, []);
  const cerrar = useCallback(() => setPanel(null), []);
  // Atajos de teclado (Jorge, 23 de noviembre; desde el 28 de noviembre b es el Bazar, m la mano, x cierra, p personajes y z el historial de cartas): m mercado, a acciones (en tu turno), n mensajes, c última carta, v la Carta de Trivias por
  // responder, x + espacio termina el turno (Alt + espacio abría el menú de la ventana en Windows), z cierra la carta abierta (si ya se puede cerrar) o la ventana abierta, f pantalla completa, Shift + flecha arriba o abajo recorre el menú de acciones o de mercado y Enter elige. Las flechas y + / − mueven y acercan la cámara (escena3d/camara.js). No actúan al escribir.
  // Jorge (24 de noviembre): e abre las reacciones rápidas (los emojis; Shift + flechas elige y Enter envía), r la ventana de retos, x sola la mano
  // (al soltarla, para no chocar con x + espacio) y Shift + 1 a 6 las cartas de la barra de arriba, entre «Ronda» y «Pantalla completa», en su orden; z las cierra.
  // Sin menú abierto, Shift + flechas mueve la cámara tres veces más rápido (escena3d/camara.js). | + flecha izquierda o derecha gira
  // la cámara, como las flechas circulares de la esquina (| es la tecla a la izquierda del 1 en el teclado latinoamericano).
  useEffect(() => {
    const esBarra = (ev) => ev.key === '|' || ev.code === 'Backquote'; let barraAbajo = false;      // la | sostenida, para | + flecha
    let xAbajo = false, xUsada = false;      // la x sostenida, para x + espacio; si se suelta sin haber usado el espacio, cierra
    // Cierra las reacciones rápidas si están abiertas; si no, la carta abierta (cuando ya se puede cerrar); si no, la ventana abierta.
    const cerrarAbierto = () => {
      const b = document.querySelector('.modal-cerrar:not([disabled])'), r = document.querySelector('.reacciones-lista') && document.querySelector('.reacciones-btn');
      if (r) r.click(); else if (b) b.click(); else setPanel(null);
    };
    // Shift + flecha arriba o abajo recorre las filas del menú abierto (acciones o mercado) y Enter elige la marcada (Jorge, 23 de noviembre).
    const marcarFila = (paso) => {
      const filas = filasDeMenu();
      if (!filas.length) return;
      const ant = document.querySelector('.fila-marcada'), i = filas.indexOf(ant);
      const sig = filas[i < 0 ? (paso > 0 ? 0 : filas.length - 1) : (i + paso + filas.length) % filas.length];
      if (ant) ant.classList.remove('fila-marcada');
      sig.classList.add('fila-marcada'); sig.scrollIntoView({ block: 'nearest' });
    };
    const soltar = (ev) => {
      if (ev) sinEspacio(ev);
      if (!ev || esBarra(ev)) barraAbajo = false;
      if (ev && !(ev.code === 'KeyX' || String(ev.key || '').toLowerCase() === 'x')) return;
      const sola = !!ev && xAbajo && !xUsada; xAbajo = false; xUsada = false;
      if (!sola || ev.ctrlKey || ev.metaKey || ev.altKey || document.body.classList.contains('viendo-pelea')) return;
      cerrarAbierto();   // x sola: cierra (Jorge, 28 de noviembre; antes abría la mano)
    };
    // Jorge (23 de noviembre): el espacio solo tira el dado de ingreso (y x + espacio termina el turno) y, desde el 24, los dados de los retos. Nunca aprieta el botón enfocado,
    // ni cierra cartas, ni hace de Enter: se le quita su efecto de siempre fuera de los campos de texto.
    const sinEspacio = (ev) => { if (ev.key !== ' ' && ev.code !== 'Space') return false; const t = ev.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return false; ev.preventDefault(); return true; };
    const tecla = (ev) => {
      const espacio = sinEspacio(ev);
      // Jorge (28 de noviembre): en Acciones, Ctrl + Shift + Enter abre (o cierra) los detalles de la fila marcada con Shift + flechas.
      if (ev.ctrlKey && ev.shiftKey && ev.key === 'Enter' && !ev.metaKey && !ev.altKey) {
        const f = document.querySelector('.fila-marcada'), t = ev.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
        const d = f && f.isConnected && f.offsetParent && [...f.querySelectorAll('button')].find((x) => /^(Detalles|Menos)$/.test(x.textContent.trim()));
        if (d) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!ev.repeat) d.click(); }
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      // Jorge (3 de diciembre): «cuando aparezcan ventanas para elegir número, con las teclas + y − debes poder subir los números (y
      // aquí no acercan la cámara)». En un campo de número con el foco (cantidad, dinares o noches de un trato…), + y − lo suben o
      // bajan de uno en uno en lugar de escribir el signo; sostenidas, siguen subiendo.
      if ((esTeclaMas(ev) || esTeclaMenos(ev)) && t && t.tagName === 'INPUT' && t.type === 'number') {
        ev.preventDefault(); ev.stopImmediatePropagation();
        const b = t.parentElement && t.parentElement.querySelector(`button[aria-label="${esTeclaMas(ev) ? 'Más' : 'Menos'}"]`);
        if (b) { if (!b.disabled) b.click(); return; }
        const antes = t.value;
        try { if (esTeclaMas(ev)) t.stepUp(); else t.stepDown(); } catch { return; }
        if (t.value !== antes) t.dispatchEvent(new Event('input', { bubbles: true }));   // para que React vea el cambio (onChange)
        return;
      }
      // Jorge (3 de diciembre): en la pelea de categoría A («Di tu número» o «Di tus dos números», con escudo), las teclas 1 a 6 (también
      // las del teclado numérico) marcan ese número, uno a la vez como al tocarlo (con dos, el nuevo quita el primero que elegiste), y
      // Enter acepta («Confirmar»). Funciona aunque el foco haya quedado en una de las casillas.
      const numeros = document.querySelector('.decision .decision-numeros');
      if (numeros && numeros.offsetParent && !(t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName || '') || (t.tagName === 'INPUT' && !/^(checkbox|radio)$/.test(t.type))))) {
        const d = !ev.shiftKey && /^(?:Digit|Numpad)([1-6])$/.exec(ev.code || '');
        if (d) {
          ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.repeat) return;
          const lis = [...numeros.children], li = lis.find((x) => x.textContent.trim() === d[1]) || lis[Number(d[1]) - 1];
          const c = li && li.querySelector('input[type="checkbox"]');
          if (c && !c.disabled && !c.checked) c.click();
          return;
        }
        if (ev.key === 'Enter' && !ev.shiftKey) {
          const b = numeros.closest('.decision')?.querySelector(':scope > button.btn');
          if (b && !b.disabled) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!ev.repeat) b.click(); return; }
        }
      }
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      const e = leer().estado; if (!e || e.fase === 'lobby') return;
      // Jorge (24 de noviembre): «en retos de tirar dados la tecla espacio siempre los tira»: si está a la vista el botón de lanzar los
      // dados (reto, pelea, flecha, dado extra…), espacio lo oprime aunque el foco esté en otra parte.
      if (espacio) {
        const b = document.querySelector('.dados-modal .dados-resultado button.btn.grande');
        if (b && !b.disabled && b.offsetParent && getComputedStyle(b).visibility !== 'hidden') { ev.preventDefault(); ev.stopImmediatePropagation(); if (!ev.repeat) b.click(); return; }
      }
      if (document.body.classList.contains('viendo-pelea')) return;   // durante la pelea no se abre nada
      // + y − en una ventana para elegir un número (Jorge, 3 de diciembre): suben o bajan el de la decisión (como los sirvientes del
      // reto R1) o la cantidad del producto del Bazar marcado con Shift + flechas (o bajo el mouse; si no, el primero). Sostenidas,
      // siguen subiendo. Mientras haya uno a la vista, la cámara no se acerca ni se aleja (escena3d/camara.js).
      if (esTeclaMas(ev) || esTeclaMenos(ev)) {
        const par = paresDeNumero()[0];
        if (par) { ev.preventDefault(); ev.stopImmediatePropagation(); const b = esTeclaMas(ev) ? par.mas : par.menos; if (!b.disabled) b.click(); return; }
      }
      if (esBarra(ev)) { barraAbajo = true; ev.preventDefault(); return; }
      if (barraAbajo && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {   // | + flecha: girar la cámara, como su botón (y que la flecha no la desplace)
        ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.repeat) return;
        const b = document.querySelector(`.tablero3d button[aria-label="Girar a la ${ev.key === 'ArrowLeft' ? 'izquierda' : 'derecha'}"]`); if (b) b.click();
        return;
      }
      // Jorge (28 de noviembre): en el Bazar, Shift + flecha derecha pasa a la pestaña de la derecha (Comprar → Vender → Tratos) y
      // Shift + flecha izquierda a la de la izquierda, si la hay. La cámara no se mueve.
      if (ev.shiftKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
        const tabs = [...document.querySelectorAll('.hoja-modal[aria-label="Bazar"] [role="tablist"] [role="tab"]')].filter((x) => x.offsetParent);
        if (tabs.length) {
          ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.repeat) return;
          const i = tabs.findIndex((x) => x.getAttribute('aria-selected') === 'true'), sig = tabs[i + (ev.key === 'ArrowRight' ? 1 : -1)];
          if (sig) { document.querySelectorAll('.fila-marcada').forEach((x) => x.classList.remove('fila-marcada')); sig.click(); }
          return;
        }
      }
      if (ev.code === 'KeyX' || String(ev.key || '').toLowerCase() === 'x') { if (!ev.repeat) { xAbajo = true; xUsada = false; } return; }
      if (ev.repeat) return;
      if (xAbajo && (ev.code === 'Space' || ev.key === ' ')) {   // x + espacio: terminar el turno (como el botón, con sus mismos avisos si todavía no se puede)
        ev.preventDefault(); xUsada = true;
        const b = [...document.querySelectorAll('.acc-botones button')].find((x) => x.textContent.trim() === 'Terminar turno');
        if (b) b.click();
        return;
      }
      if (ev.shiftKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); marcarFila(ev.key === 'ArrowDown' ? 1 : -1); return; }
      if (ev.shiftKey && /^Digit[1-6]$/.test(ev.code || '')) {   // Shift + 1 a 6: las cartas de la barra de arriba, en su orden
        const b = [...document.querySelectorAll('.barra-izq button.chip')].filter((x) => x.offsetParent)[Number(ev.code.slice(5)) - 1];
        if (b) { ev.preventDefault(); b.click(); }
        return;
      }
      if (ev.key === 'Enter') {   // Enter elige la fila marcada con Shift + flechas
        const f = document.querySelector('.fila-marcada');
        if (!f || !f.isConnected || !f.offsetParent) return;
        if (f.tagName === 'BUTTON') { ev.preventDefault(); if (f.closest('.reacciones-lista')) ev.stopImmediatePropagation(); if (!f.disabled) f.click(); return; }   // una reacción: que el Enter no cierre además la carta abierta
        const caja = f.querySelector('input[type="checkbox"], input[type="radio"]'); if (caja) { ev.preventDefault(); if (!caja.disabled) caja.click(); return; }
        const bs = [...f.querySelectorAll('button')].filter((x) => !x.disabled && !x.getAttribute('aria-label') && !/^(Detalles|Menos)$/.test(x.textContent.trim()));
        const b = bs.find((x) => !x.classList.contains('sec')) || bs[0];
        ev.preventDefault(); if (b) b.click();
        return;
      }
      if (espacio) {   // espacio solo: tirar el dado de ingreso, si es lo que toca
        const b = [...document.querySelectorAll('.acciones button')].find((x) => x.textContent.trim() === 'Tirar dado de ingreso');
        if (b && !b.disabled && b.offsetParent) b.click();
        return;
      }
      const k = String(ev.key || '').toLowerCase();
      if (k === 'v') { if (e.turno?.pid === e.yo && e.turno.ccActual) abrir('carta:' + e.turno.ccActual.nro); else return; }   // la Carta de Trivias que falta responder
      // Jorge (28 de noviembre): b el Bazar (o los tratos, si te ofrecieron uno), m la mano, n los mensajes, x cierra, p los personajes y z el historial de cartas.
      else if (k === 'b') abrir(e.tratos?.some((x) => x.con === e.yo) ? 'mercado-tratos' : 'mercado');
      else if (k === 'm') { if (e.fase === 'juego' && e.jugadores?.[e.yo]) abrir('mano'); else return; }
      else if (k === 'p') abrir('personajes');
      else if (k === 'a') { if (e.turno?.pid === e.yo && e.turno.fase !== 'ingreso') abrir('acciones'); else return; }
      else if (k === 'n') { if (e.fase === 'juego') abrir('chat'); else return; }
      else if (k === 'c') abrir('ultima');
      else if (k === 'e') { const b = document.querySelector('.reacciones-btn'); if (b) b.click(); else return; }   // las reacciones rápidas, como su botón
      else if (k === 'r') { if (e.fase === 'juego') abrir('misiones'); else return; }
      else if (k === 'f') { const b = document.querySelector('.btn-pantalla'); if (b) b.click(); else return; }   // pantalla completa, como su botón
      // Jorge (27 de noviembre): l agranda la letra de la carta abierta, como tocarla o darle clic, y otra l la regresa a su tamaño.
      else if (k === 'l') { if (!document.querySelector('.carta.tam-completa')) return; window.dispatchEvent(new Event('carta-lectura')); }
      // Jorge (27 de noviembre): «.» abre la ventana de la siguiente ciudad a la que puedes viajar y «,» la de la siguiente de todas,
      // en orden alfabético descendente (de la Z a la A); la ventana queda con el foco y Shift + flecha abajo marca «Viajar».
      else if (ev.key === '.' || ev.key === ',') {
        const todas = ev.key === ',';
        const lista = (todas ? DATA.ciudades.ciudades.map((c) => c.id) : [...new Set((e.acciones || []).filter((a) => a.k === 'viajar').map((a) => a.destino))])
          .sort((x, y) => y.localeCompare(x, 'es'));
        if (!lista.length) { avisar('Ahora no puedes viajar a ninguna ciudad.'); ev.preventDefault(); return; }
        const p = panelRef.current, actual = p?.startsWith('ciudad:') ? p.slice(7) : null;
        setPanel('ciudad:' + lista[(lista.indexOf(actual) + 1) % lista.length]);
        setTimeout(() => document.querySelector('.hoja-ciudad')?.focus({ preventScroll: true }), 0);
      }
      else if (k === 'z') { if (e.fase === 'juego') abrir('historial'); else return; }
      else return;
      ev.preventDefault();
    };
    const perder = () => soltar();
    window.addEventListener('keydown', tecla, true); window.addEventListener('keyup', soltar, true); window.addEventListener('blur', perder);
    return () => { window.removeEventListener('keydown', tecla, true); window.removeEventListener('keyup', soltar, true); window.removeEventListener('blur', perder); };
  }, [abrir]);
  const onCiudad = useCallback((id) => setPanel('ciudad:' + id), []);

  const mi = s?.jugadores[s.yo];
  const viajes = s?.acciones;
  const { vivas, alcance } = useMemo(() => {
    const v = (viajes || []).filter((a) => a.k === 'viajar');
    if (!v.length || !mi) return { vivas: null, alcance: null };
    const ok = v.filter((a) => a.precio <= mi.dinares);
    return { vivas: new Set(ok.map((a) => mi.ciudad + '>' + a.destino)), alcance: new Set(ok.map((a) => a.destino)) };
  }, [viajes, mi?.ciudad, mi?.dinares]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (DEMO && params.get('galeria')) return <React.Suspense fallback={null}><Galeria mazo={params.get('galeria')} ancho={Number(params.get('ancho')) || 360} /></React.Suspense>;
  if (!s) return conexion === 'inicio' ? <div className="app"><Entrada demoDisponible={DEMO} /></div> : <div className="app"><div className="pantalla"><p className="it">Conectando con el servidor…</p></div></div>;
  // Sin personaje en la primera ronda se ve la sala para entrar tarde; con «Ver el tablero» se mira la partida (y se puede ser el banco).
  const sinEntrar = s.fase === 'juego' && s.puedeUnirse && (s.jugadores[s.yo]?.tarde || !s.jugadores[s.yo]?.pj);
  if (s.fase === 'lobby' || (sinEntrar && !verTablero)) return <div className="app"><Lobby s={s} onVerTablero={s.fase === 'juego' ? () => setVerTablero(true) : null} />{error && <div className="toast" role="alert">{error}</div>}</div>;

  const ciudadPanel = panel?.startsWith('ciudad:') ? panel.slice(7) : null;
  return (
    <div className={enViaje ? 'app en-viaje' : 'app'}>
      <BarraEstado s={s} demo={demo} pids={pids} panel={panel} abrir={abrir} />
      <main className="mesa">
        <Tablero3D quemadas={s.quemadas} tormenta={s.evento?.actual === 'E3'} jugadores={(sVivo || s).jugadores} e3d={(sVivo || s).e3d} turnoPid={turnoVisible(s)} miId={s.yo} ciudadesAlcance={alcance} ciudadActiva={ciudadPanel} onCiudad={onCiudad} ronda={s.ronda} orden={(sVivo || s).orden} pend={s.pend} dados={s.dados} misDinares={s.jugadores?.[s.yo]?.dinares} />
        <Dados s={s} />
        {panel === 'personajes' && <MenuPersonajes s={s} onCerrar={cerrar} />}
        {panel === 'mano' && <Mano s={s} onCerrar={cerrar} onAbrir={(d) => setConsulta(d)} />}
        {ciudadPanel && <HojaCiudad s={s} id={ciudadPanel} onCerrar={cerrar} />}
        {panel === 'mercado' && <Intercambio s={s} onCerrar={cerrar} />}
        {panel?.startsWith('mercado-') && <Intercambio key={panel} s={s} onCerrar={cerrar} inicial="tratos" contraDe={panel.startsWith('mercado-contra:') ? panel.slice(15) : null} />}
        {s.fase === 'juego' && !panel?.startsWith('mercado') && <AlertaTrato s={s} abrir={abrir} />}
        {s.fase === 'juego' && <AvisosTrato s={s} />}
        {s.fase === 'juego' && <VictoriaYafar s={s} />}
        {panel === 'acciones' && <AccionesTurno s={s} onCerrar={cerrar} />}
        {panel === 'misiones' && <Misiones s={s} onCerrar={cerrar} onAbrir={(d) => setConsulta(d)} />}
        {panel === 'historial' && <Historial s={s} onCerrar={cerrar} onAbrir={(n) => { setConsulta(n); }} />}
        {panel === 'registro' && <Registro s={s} onCerrar={cerrar} />}
        {panel === 'anfitrion' && <PanelAnfitrion s={s} onCerrar={cerrar} />}
        {panel === 'acerca' && <AcercaDe onCerrar={cerrar} />}
        {panel === 'chat' && <PanelChat s={s} onCerrar={cerrar} abrir={abrir} />}
        {s.fase === 'juego' && panel !== 'chat' && <AvisoChat s={s} abrir={abrir} />}
        {s.fase !== 'fin' && <Decision s={s} />}
        {s.fase === 'juego' && <VotoReinicio s={s} />}
        {s.fase === 'juego' && s.noSalir && !panel && <div className="alerta-roja" role="alert">⛔ No puedes salir de {s.jugadores[s.yo]?.ciudad}: {s.noSalir}</div>}   {/* dentro del mapa, arriba de su barra: no tapa los botones de abajo (Jorge, 23 de noviembre) */}
      </main>
      <PanelAcciones s={s} abrir={abrir} panel={panel} />
      <ModalCarta s={s} consulta={consulta} onCerrarConsulta={() => setConsulta(null)} huellaCiudades={huellaCiudades} />
      {s.fase === 'fin' && verFin && <Fin s={s} onCerrar={() => setVerFin(false)} />}
      {sinEntrar && <button className="btn entrar-tarde" onClick={() => setVerTablero(false)}>Elegir personaje y entrar</button>}
      {s.fase === 'fin' && !verFin && <button className="btn volver-fin" onClick={() => setVerFin(true)}>Volver al resultado{s.soyHost ? ' · Nueva partida' : ''}</button>}
      {conexion !== 'ok' && <div className="aviso-red" role="status">Reconectando…</div>}
      {s.fase === 'juego' && <AlarmaDesconexion s={s} />}
      <CallarJamil s={sVivo || s} />
      {s.fase === 'juego' && <AvisoEspera s={s} />}
      {s.fase === 'juego' && <AvisoBuscado s={s} />}
      <BurbujasReacciones yo={s.yo} />
      <BotonReacciones s={s} />
      {anuncios.length > 0 && <div className="anuncios-reto">{anuncios.map((a) => <Alerta key={a.id} className={`toast-reto ${a.tono}${a.propio ? ' propio' : ''}`} onCerrar={() => setAnunciosVistos((v) => new Set([...v, a.id]))}>{a.tono === 'ok' ? '✓ ' : ''}{a.texto}</Alerta>)}</div>}
      {error && <Alerta key={'e:' + error} className="toast" role="alert" onCerrar={() => cerrarAviso('error')}>{error}</Alerta>}
      {aviso && !error && <Alerta key={'a:' + aviso} className="toast ok" onCerrar={() => cerrarAviso('aviso')}>{/^(⚠|❌|🤝|🔄|🪔)/u.test(aviso) ? '' : '✓ '}{aviso}</Alerta>}
    </div>
  );
}

export default function App() {
  const lienzo = useLienzo();
  return (
    <LienzoCtx.Provider value={lienzo}>
      <div className="lienzo-raiz">
        <div className="lienzo" style={lienzo.estilo} data-modo={lienzo.modo} data-tam={lienzo.tam} data-forma={lienzo.lw >= lienzo.lh ? 'ancha' : 'alta'} data-rotado={lienzo.rotar ? '1' : '0'}>
          <Juego lienzo={lienzo} />
        </div>
      </div>
    </LienzoCtx.Provider>
  );
}
