import React, { useState } from 'react';
import { enviar } from '../game/store.js';
import { ACCIONES } from '../game/protocol.js';
import { AvisoTrato, LadoTrato, esCostoso, ConfirmaTrato } from './AlertaTrato.jsx';

// Mercado de la ciudad (comprar / vender, R 15 y 8.5) y Tratos entre jugadores de la misma ciudad (R 8.6: propuesta + aceptación).
function Producto({ it, puedeActuar, s }) {
  const [n, setN] = useState(1);
  const total = it.precio * n;
  const mi = s.jugadores[s.yo];
  // Jorge (10 de noviembre): siempre se dice por qué no puedes comprar
  const motivo = !it.puede ? it.motivo : mi.dinares < total ? (n > 1 ? `No te alcanza para ${n}: cuestan ${total} dinares` : 'No te alcanza') : null;
  return (
    <li>
      <div className="prod"><b>{it.nombre}</b> <span className="chip">{it.tipo}</span><br /><small>{it.texto}</small>{it.donde && <><br /><small className="donde"><b>Se vende en:</b> {it.donde}.</small></>}</div>
      <div className="der">
        <span className="chip">{it.precio} din.</span>
        {it.stock != null && <span className="chip">quedan {it.stock}</span>}
        {it.cantidad && <span className="cant"><button className="btn mini sec" onClick={() => setN((x) => Math.max(1, x - 1))} aria-label="Menos">−</button><b>{n}</b><button className="btn mini sec" onClick={() => setN((x) => Math.min(it.max ?? 10, x + 1))} aria-label="Más">+</button></span>}
        <button className="btn mini" disabled={!puedeActuar || !it.puede || mi.dinares < total} title={motivo || undefined} onClick={() => enviar(ACCIONES.comprar(it.id ? { id: it.id } : { ref: it.ref, n }))}>Comprar{n > 1 ? ` (${total})` : ''}</button>
        {puedeActuar && motivo && <small className="motivo-no">{motivo}</small>}
      </div>
    </li>
  );
}

export default function Intercambio({ s, onCerrar, inicial = 'comprar', contraDe = null }) {
  const [tab, setTab] = useState(inicial);
  const yo = s.jugadores[s.yo];
  const miTurno = s.turno?.pid === s.yo && s.fase === 'juego' && s.turno.fase !== 'ingreso' && !yo.transito && !yo.perdido && !s.turno.fin && !s.pend;
  const vendibles = s.mano.filter((c) => c.tipo !== 'especial');
  const esMiTurno = s.turno?.pid === s.yo;
  const solo = Object.values(s.jugadores).filter((j) => j.pj && !j.npc && !j.eliminado && !j.sacado).length <= 1;   // en solitario también se compra en el propio turno (el sacado no cuenta)
  // Jorge (28 de noviembre, BUG3): la decisión pendiente de OTRO jugador ya no te cierra el mercado; solo la tuya sin responder
  const pendMia = !!s.pend && s.pend.mia && !s.pend.respondiste;
  const puedeComprar = s.fase === 'juego' && !!s.turno && (!esMiTurno || solo) && !yo.transito && !yo.perdido && !yo.eliminado && !yo.sacado && !pendMia;   // regla de la casa: fuera de tu turno
  // por qué no se puede comprar ahora (Jorge, 10 de noviembre)
  const noCompra = s.fase !== 'juego' || !s.turno ? 'Ahora no puedes comprar: la partida no está en juego.' : yo.eliminado ? 'Ya no estás en la partida.' : yo.sacado ? 'El banco te sacó de la partida.' : yo.transito ? 'Vas de camino: podrás comprar cuando llegues a la ciudad.' : yo.perdido ? 'Estás perdido en el Jorasán: no hay bazar.' : pendMia ? 'Primero responde la decisión que tienes pendiente; después puedes comprar.' : esMiTurno && !solo ? 'Compra mientras juegan los demás: en tu turno el bazar no te vende (el Firmán, sí).' : 'Ahora no puedes comprar.';
  const companeros = Object.values(s.jugadores).filter((j) => j.id !== s.yo && j.ciudad === yo.ciudad && j.pj && !j.eliminado && !j.npc);
  const [con, setCon] = useState('');
  // Jorge (23 de noviembre): en un trato solo se anotan dinares del 0 al 500 y noches del 0 al 900, nunca negativos
  const tope = (max) => (v) => (v === '' ? '' : Math.max(0, Math.min(max, Math.floor(Number(v)) || 0)));
  const soloDinares = tope(500), soloNoches = tope(900);
  const [dinOfrece, setDinOfrece] = useState(0);
  const [dinPide, setDinPide] = useState(0);
  const [objs, setObjs] = useState([]);
  const [nchOfrece, setNchOfrece] = useState(0);
  const [nchPide, setNchPide] = useState(0);
  const [confirma, setConfirma] = useState(null);   // trato costoso esperando el «Sí, acepto»
  const [pideObjs, setPideObjs] = useState([]);
  const [esContra, setEsContra] = useState(false);
  const suyas = (con && s.comerciables?.[con]) || [];
  // Contraoferta: rechaza la propuesta y abre el formulario con los lados invertidos para ajustarlo
  const contraofertar = (t) => {
    enviar(ACCIONES.responderTrato(t.id, false, true)); setEsContra(true);
    setCon(t.de); setDinOfrece(t.pide.dinares); setNchOfrece(t.pide.noches || 0); setObjs(t.pide.objetos || []);
    setDinPide(t.ofrece.dinares); setNchPide(t.ofrece.noches || 0); setPideObjs(t.ofrece.idx || []);
  };
  const lado = (x) => [x.dinares ? `${x.dinares} dinares` : '', x.noches ? `${x.noches} noches` : '', ...(x.nombres || [])].filter(Boolean).join(', ') || 'nada';
  const entrantes = s.tratos.filter((t) => t.con === s.yo);
  const contraHecha = React.useRef(false);
  // Al resolverse un trato en el que participo (aceptado, rechazado o cancelado) se limpia el formulario y se cierra la ventana,
  // para que nadie mande otra vez la misma propuesta por error.
  const limpiar = () => { setCon(''); setDinOfrece(0); setNchOfrece(0); setObjs([]); setDinPide(0); setNchPide(0); setPideObjs([]); setEsContra(false); };
  const mios = React.useRef(null);
  React.useEffect(() => {
    const ahora = new Set(s.tratos.filter((t) => t.de === s.yo || t.con === s.yo).map((t) => t.id));
    if (mios.current && [...mios.current].some((id) => !ahora.has(id)) && !esContra) { limpiar(); onCerrar(); }
    mios.current = ahora;
  }, [s.tratos]);   // eslint-disable-line react-hooks/exhaustive-deps
  const responder = (t, okv, seguro = false) => { if (okv && !seguro && esCostoso(t)) { setConfirma(t.id); return; } setConfirma(null); enviar(ACCIONES.responderTrato(t.id, okv)); limpiar(); onCerrar(); };
  React.useEffect(() => { if (contraDe && !contraHecha.current) { const t = entrantes.find((x) => x.id === contraDe); if (t) { contraHecha.current = true; contraofertar(t); } } });   // desde la alerta de trato
  // Jorge (23 de noviembre): en el Jorasán no hay mercado; solo se avisa, sin desplegar nada.
  if (yo.perdido) return (
    <div className="hoja-modal panel" role="dialog" aria-label="Bazar">
      <div className="desp-cab"><h2>Bazar</h2><button className="btn mini" onClick={onCerrar}>Cerrar</button></div>
      <div className="desp-cuerpo"><p>Estás en el Jorasán: no hay nada que comprar ni vender.</p></div>
    </div>
  );
  return (
    <div className="hoja-modal panel" role="dialog" aria-label="Bazar">
      <div className="desp-cab">
        <h2>Bazar de {yo.ciudad}</h2>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'comprar'} className={tab === 'comprar' ? 'on' : ''} onClick={() => setTab('comprar')}>Comprar</button>
          <button role="tab" aria-selected={tab === 'vender'} className={tab === 'vender' ? 'on' : ''} onClick={() => setTab('vender')}>Vender</button>
          <button role="tab" aria-selected={tab === 'tratos'} className={tab === 'tratos' ? 'on' : ''} onClick={() => setTab('tratos')}>Tratos{s.tratos.length ? ` (${s.tratos.length})` : ''}</button>
        </div>
        <button className="btn mini" onClick={onCerrar}>Cerrar</button>
      </div>
      <div className="desp-cuerpo">
        <p className="it">Tienes {yo.dinares} dinares. {tab === 'comprar' ? (puedeComprar ? 'El bazar te vende mientras juegan los demás.' : noCompra) : miTurno ? 'Vendes en tu turno.' : 'Podrás vender en tu turno.'}{s.mods?.feria ? ' Hoy hay feria: sin impuesto.' : ''}</p>
        {tab === 'comprar' && (
          <ul className="lista-merc">
            {s.tienda.map((it) => <Producto key={it.id || it.ref} it={it} puedeActuar={it.ref === 'firman' ? miTurno : puedeComprar} s={s} />)}
            {!s.tienda.length && <li>Aquí no se vende nada.</li>}
          </ul>
        )}
        {tab === 'vender' && (
          <>
            {!vendibles.length && <p className="it">No tienes nada que vender.</p>}
            <ul className="lista-merc">
              {vendibles.map((c) => (
                <li key={c.uid}><div className="prod"><b>{c.datos?.titulo}</b> <small>{c.datos?.sub}</small>{c.donde && <small className="donde-venta">{c.donde}</small>}</div>
                  <div className="der">{c.venta === 0 ? <span className="chip">sin precio: se regala al bazar</span> : c.venta != null ? <span className="chip">≈ {c.venta} din. netos</span> : <span className="chip mal">no se vende aquí</span>}
                    <button className="btn mini sec" disabled={!miTurno || c.venta == null} onClick={() => enviar(ACCIONES.vender(c.uid))}>{c.venta === 0 ? 'Regalar' : 'Vender'}</button></div></li>
              ))}
            </ul>
            <p className="it nota">El vendedor paga al banco el impuesto de la ciudad (Bagdad 0 %, Samarcanda 50 %). Las ventas de varias cartas iguales (cálamo de Kufa) se resuelven con dados.</p>
          </>
        )}
        {tab === 'tratos' && (
          <>
            {entrantes.map((t) => (
              <div key={t.id} className="trato entrante">
                <p><b>{s.jugadores[t.de].nombre}</b> {t.contra ? 'te hace una contraoferta' : 'te propone un trato'}:</p>
                <div className="trato-bloques">
                  <div className="trato-bloque recibes"><b>Recibes</b><LadoTrato x={t.ofrece} /></div>
                  <div className="trato-bloque entregas"><b>Entregas</b><LadoTrato x={t.pide} /></div>
                </div>
                <AvisoTrato ofrece={t.ofrece} pide={t.pide} />
                {confirma === t.id ? <ConfirmaTrato t={t} onSi={() => responder(t, true, true)} onNo={() => setConfirma(null)} />
                  : <div className="fila-btn"><button className="btn mini" onClick={() => responder(t, true)}>Aceptar</button><button className="btn mini sec" onClick={() => contraofertar(t)}>Contraofertar</button><button className="btn mini sec" onClick={() => responder(t, false)}>Rechazar</button></div>}
              </div>
            ))}
            {s.tratos.filter((t) => t.de === s.yo).map((t) => (
              <div key={t.id} className="trato"><p>Ofreces {lado(t.ofrece)} por {lado(t.pide)}. Esperando a {s.jugadores[t.con].nombre}… <button className="btn mini sec" onClick={() => enviar(ACCIONES.cancelarTrato(t.id))}>Cancelar</button></p><AvisoTrato ofrece={t.ofrece} pide={t.pide} /></div>
            ))}
            <h3 className="sub-h">Proponer un trato (misma ciudad)</h3>
            {!companeros.length ? <p className="it">Nadie más está en {yo.ciudad}.</p> : (
              <form className="form-trato" onSubmit={(e) => { e.preventDefault(); if (con) { enviar(ACCIONES.proponerTrato(con, { dinares: Number(dinOfrece), noches: Number(nchOfrece), objetos: objs }, { dinares: Number(dinPide), noches: Number(nchPide), idx: pideObjs }, esContra)); limpiar(); } }}>
                <label>Con <select value={con} onChange={(e) => { setCon(e.target.value); setPideObjs([]); }}><option value="">— elige —</option>{companeros.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}</select></label>
                <fieldset className="lado-trato"><legend>Yo doy</legend>
                  <label>Dinares <input type="number" min="0" max="500" step="1" value={dinOfrece} onChange={(e) => setDinOfrece(soloDinares(e.target.value))} /></label>
                  <label>Noches <input type="number" min="0" max="900" step="1" value={nchOfrece} onChange={(e) => setNchOfrece(soloNoches(e.target.value))} /></label>
                  {vendibles.map((c) => <label key={c.uid} className="chk"><input type="checkbox" checked={objs.includes(c.uid)} onChange={(e) => setObjs((o) => (e.target.checked ? [...o, c.uid] : o.filter((x) => x !== c.uid)))} /> {c.datos?.titulo}</label>)}
                </fieldset>
                <fieldset className="lado-trato"><legend>Pido a cambio</legend>
                  <label>Dinares <input type="number" min="0" max="500" step="1" value={dinPide} onChange={(e) => setDinPide(soloDinares(e.target.value))} /></label>
                  <label>Noches <input type="number" min="0" max="900" step="1" value={nchPide} onChange={(e) => setNchPide(soloNoches(e.target.value))} /></label>
                  {!con && <p className="it">Elige con quién para ver sus cartas.</p>}
                  {con && !suyas.length && <p className="it">{s.jugadores[con]?.nombre} no tiene cartas que se puedan intercambiar.</p>}
                  {suyas.map((c) => <label key={c.i} className="chk"><input type="checkbox" checked={pideObjs.includes(c.i)} onChange={(e) => setPideObjs((o) => (e.target.checked ? [...o, c.i] : o.filter((x) => x !== c.i)))} /> {c.titulo}</label>)}
                </fieldset>
                <AvisoTrato ofrece={{ dinares: dinOfrece, noches: nchOfrece, nombres: vendibles.filter((c) => objs.includes(c.uid)).map((c) => c.datos?.titulo) }} pide={{ dinares: dinPide, noches: nchPide, nombres: suyas.filter((c) => pideObjs.includes(c.i)).map((c) => c.titulo) }} />
                <button className="btn" type="submit" disabled={!con || (Number(dinOfrece) > 0 && Number(dinOfrece) > yo.dinares) || (Number(nchOfrece) > 0 && Number(nchOfrece) > yo.noches)}>Enviar propuesta</button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
