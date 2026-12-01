import React, { useState } from 'react';
import Alerta from './Alerta.jsx';

// Anuncio para toda la mesa cuando alguien queda Buscado: por qué, cuánto se gana por él y hasta cuándo.
// Jorge (1 de diciembre): ya no es una ventana con botón (parecía la de sacar a un desconectado): es una alerta gris como las de los
// retos ajenos, que se quita sola o al tocarla. Sale hasta que no haya dados en la mesa (y nunca durante una pelea: viendo-pelea).
export default function AvisoBuscado({ s }) {
  const [vistos, setVistos] = useState(() => new Set());
  const nuevo = Object.values(s.jugadores).find((j) => j.buscadoInfo && j.buscadoClave && !j.eliminado && !vistos.has(j.id + j.buscadoClave));
  if (!nuevo || s.dados) return null;
  const yo = nuevo.id === s.yo;
  return (
    <div className="anuncios-reto anuncio-buscado">
      <Alerta key={nuevo.id + nuevo.buscadoClave} className={`toast-reto gris${yo ? ' propio' : ''}`} role="alert" onCerrar={() => setVistos((v) => new Set(v).add(nuevo.id + nuevo.buscadoClave))}>
        <b>¡{yo ? 'Estás' : `${nuevo.nombre} está`} {nuevo.buscadoInfo.split(':')[0]}!</b> {nuevo.buscadoInfo.slice(nuevo.buscadoInfo.indexOf(':') + 1).trim()}
      </Alerta>
    </div>
  );
}
