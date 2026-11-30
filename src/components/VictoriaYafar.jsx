import React, { useState } from 'react';
import { enviar } from '../game/store.js';
import { ACCIONES } from '../game/protocol.js';

// Solitario: al derrotar a Yafar NPC se anuncia la victoria. Jorge (30 nov): «debe darte ambas: continuar o ganar ya; si eliges la
// segunda se abre la tabla y finaliza el juego». Si continúas, el botón «Ganar ya» de la barra sigue ahí mientras estés con vida.
export default function VictoriaYafar({ s }) {
  const clave = `mun.victoriaYafar.${s.codigo}.${s.victoriaYafar?.ronda}`;
  const [visto, setVisto] = useState(() => { try { return !!localStorage.getItem(clave); } catch { return false; } });
  if (!s.victoriaYafar || s.victoriaYafar.pid !== s.yo || visto || s.dados) return null;
  const seguir = () => { try { localStorage.setItem(clave, '1'); } catch { /* sin almacenamiento */ } setVisto(true); };
  return (
    <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="¡Ganaste!">
      <div className="panel decision">
        <h2>¡Ganaste! Derrotaste a Yafar</h2>
        <p className="decision-texto">Yafar el Bermekí ha caído y la victoria queda registrada. Puedes ganar ya (se abre la tabla final y el juego termina) o continuar tu camino hasta las 1,001 noches; mientras sigas con vida tendrás el botón «Ganar ya» en la barra.</p>
        <div className="decision-botones"><button className="btn" onClick={() => { seguir(); enviar(ACCIONES.ganarYa()); }}>Ganar ya</button><button className="btn" onClick={seguir}>Continuar</button></div>
      </div>
    </div>
  );
}
