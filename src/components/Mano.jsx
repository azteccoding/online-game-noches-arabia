import React from 'react';
import Carta from './Carta.jsx';
import { UsarCarta } from './AccionesTurno.jsx';
import { enviar } from '../game/store.js';
import { ACCIONES } from '../game/protocol.js';

// Mano PRIVADA (el servidor solo la envía a su dueño): miniaturas ligeras con el componente Carta (tam="mini"); la carta completa solo se monta al abrirla.
export default function Mano({ s, onAbrir, onCerrar }) {
  const mano = s.mano;
  const msgs = s.mensajes || [];
  const mt = s.turno?.pid === s.yo && s.fase === 'juego' && !s.pend;
  const usos = Object.fromEntries(s.acciones.filter((a) => a.k === 'usar').map((a) => [a.uid, a]));
  return (
    <div className="desplegable panel abajo" role="region" aria-label="Mi mano">
      <div className="desp-cab"><h2>Mi mano</h2><span className="chip">Solo tú la ves</span><button className="btn mini" onClick={onCerrar}>Cerrar</button></div>
      <div className="desp-cuerpo">
        {msgs.map((m) => (
          <div className="mano-msg" key={m.id}>
            <button className="mano-carta" onClick={() => onAbrir(m.carta)} aria-label={`Abrir mensaje: ${m.carta.titulo}`}><Carta datos={m.carta} tam="mini" /></button>
            {m.carta.permiso
              ? <div><p><b>{m.carta.titulo}</b>: {m.carta.efecto}</p><p className="it">No caduca. Cuando viajes en caballo o camello, al llegar te pregunta si la usas.</p></div>
              : <div><p><b>Mensaje en curso</b>: {m.carta.texto}</p><p className="it">Premio {m.carta.premio}. Plazo hasta la ronda {m.turnoLimite}. Se cumple solo cuando haces lo que pide; no hay que marcarlo.</p></div>}
          </div>
        ))}
        {!mano.length && !msgs.length && <p className="it">No tienes cartas. Compra objetos en el Bazar.</p>}
        <div className="mano-fila">
          {mano.map((c) => (
            <div key={c.uid} className="mano-item">
              <button className="mano-carta" onClick={() => onAbrir({ ...c.datos, nro: 'mano-' + c.uid, uid: c.uid })} aria-label={`Abrir ${c.datos?.titulo}`}><Carta datos={c.datos} tam="mini" /></button>
              {c.tipo === 'objeto' && c.ref === 'OB19' && (() => {   // Jorge (11 de noviembre): en cualquier momento, también fuera de tu turno
                const yo = s.jugadores[s.yo], recupera = s.turno?.pid === s.yo && s.turno.heridoAhora && s.turno.principal && !s.turno.fin;
                const motivo = yo?.herido || recupera ? null : 'No estás herido';
                return <button className="btn mini mano-vender" disabled={!!motivo || !!s.dados} title={motivo || 'Te quitan el marcador «herido»'} onClick={() => enviar({ t: 'datiles' })}>{motivo ? 'Comer (no estás herido)' : 'Comer: quitar «herido»'}</button>;
              })()}
              {c.paraEsclavo && <button className="btn mini sec mano-vender" disabled={!!s.dados} title="Tu esclavo de pelea pelea con él y con su destreza en alfanje. Ya no te pesa y nunca regresa a ti; si matan a tu esclavo, se lo lleva quien lo mató." onClick={() => { if (window.confirm('¿Darle este alfanje a tu esclavo de pelea? Ya no regresa a ti.')) enviar({ t: 'alfanjeEsclavo', uid: c.uid }); }}>Dárselo al esclavo</button>}
              {c.conAlfanje && <small className="donde-venta">Lleva su alfanje (con destreza)</small>}
              {c.tipo === 'item' && c.ref === 'jambiya' && <button className="btn mini sec mano-vender" onClick={() => enviar({ t: 'jambiya', uid: c.uid, ocultar: !c.oculta })} title={c.oculta ? 'Escondida: no te la pueden robar, pero no cuenta en las peleas.' : 'Sacada: cuenta en las peleas, pero te la pueden robar.'}>{c.oculta ? 'Sacar esta jambiya' : 'Esconder esta jambiya'}</button>}
              {c.tipo !== 'especial' && <button className="btn mini sec mano-vender" title="Sale del juego y no cobras nada (no gasta tu acción)." onClick={() => { if (window.confirm('¿Tirar esta carta? Sale del juego y no cobras nada.')) enviar(ACCIONES.tirar(c.uid)); }}>Tirar</button>}
              {c.venta != null ? <button className="btn mini sec mano-vender" disabled={!mt} onClick={() => enviar(ACCIONES.vender(c.uid))}>Vender ≈{c.venta}</button>
                : c.donde && <small className="donde-venta" title={c.donde}>{c.donde}</small>}
            </div>
          ))}
        </div>
        {Object.values(usos).length > 0 && (
          <section className="accion-sec"><h3 className="sub-h">Usar</h3>{Object.values(usos).map((a) => <UsarCarta key={a.uid} s={s} a={a} />)}</section>
        )}
      </div>
    </div>
  );
}
