// Los Asesinos (Jorge, 28 de noviembre de 2026: «haz una animación donde los asesinos sean solo sombras que golpean y slash con
// cimitarras al jugador afectado y se cae al piso y muere. fin»). SOLO animación: el motor ya decidió que la víctima muere.
// Tres sombras salen del suelo alrededor de la víctima (delante de su ciudad), la acuchillan por turnos con sus cimitarras y al
// final las tres a la vez; la víctima cae al suelo, las sombras se deshacen en humo y el cuerpo se desvanece. Al terminar avisa
// (alTerminar) y quien llamó retira la ficha del tablero.
// Las sombras son el monito del esclavo de pelea (EP) teñido de negro; las cimitarras son las de siempre y brillan.
import * as THREE from 'three';
import { crearFigura, altoDe } from './figuras.js';
import { crearArma } from './armas.js';
import { ALTO } from './medidas.js';

const paso = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const kf = (p, cl) => {
  if (p <= cl[0][0]) return cl[0][1];
  for (let i = 1; i < cl.length; i++) if (p <= cl[i][0]) return mix(cl[i - 1][1], cl[i][1], paso(cl[i - 1][0], cl[i][0], p));
  return cl[cl.length - 1][1];
};
const FIGURA = 'EP', Y_PIE = 0.004, NEGRO = 0x050304, HUMO = 0x16100e;
// dónde salen las tres sombras, alrededor de la víctima (la cámara mira desde +z): a su izquierda, a su derecha y detrás
const PUESTOS = [[-0.6, 0.1], [0.6, 0.1], [0.05, -0.58]];
// tajos: [inicio, quién] (quien = -1: los tres a la vez). Cada tajo dura TAJO s y llega a la víctima en IMPACTO de su recorrido.
const TAJOS = [[1.45, 0], [1.95, 1], [2.45, 2], [2.95, 0], [3.45, 1], [4.05, -1]];
const TAJO = 0.64, IMPACTO = 0.53, ENTRA = 1.0;
const T_CAE = 4.45, T_SUELO = 5.0, T_HUMO = 5.15, T_DESVANECE = 6.5, T_FIN = 7.4;
const GB = -0.75, GF = 0.5;      // guardia de la cimitarra (brazo y muñeca), como en las peleas

export function crearAsesinos({ escena, tablero, fichas, camara, efectos, sonido, mats, recursos, cargarTextura }) {
  let A = null;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  let textura = null;
  const listaTextura = () => (textura ||= cargarTextura(FIGURA));

  // Una sombra: la figura teñida de negro, con su cimitarra en la mano y su estela.
  function sombraNueva(t) {
    const nodo = new THREE.Group(), cuerpo = new THREE.Group(); nodo.add(cuerpo); escena.add(nodo);
    const fig = crearFigura(recursos.figuras[FIGURA].datos, t, { alto: altoDe(FIGURA) * 1.04 }); fig.grupo.position.y = Y_PIE; cuerpo.add(fig.grupo);
    const arma = crearArma('cimitarra', mats), porta = new THREE.Group(); porta.scale.setScalar(1.22); porta.add(arma.grupo); fig.mano.add(porta); arma.grupo.visible = true; arma.grupo.traverse((o) => { o.userData.arma = true; });      // la cimitarra no se tiñe: brilla
    const estela = efectos.crearEstela(0xf4fbff, 18, 0.2);
    return { nodo, cuerpo, fig, arma, estela, giro: 0, base: new THREE.Vector3() };
  }
  // El monito de ocho vistas cambia de material al girar: se tiñe cada vez que aparece uno nuevo.
  function tenir(S, pres) {
    S.fig.grupo.traverse((o) => {
      if (!o.isMesh || !o.material?.color || o.userData.arma) return;
      const m = o.material;
      if (!m.userData.sombra) { m.userData.sombra = true; m.color.setHex(NEGRO); m.emissiveIntensity = 0; m.envMapIntensity = 0; m.roughness = 1; m.transparent = true; m.depthWrite = true; }
      m.opacity = 0.92 * pres;
    });
  }

  // f: la ficha de la víctima (quieta en su ciudad). Devuelve false si no se puede (de viaje, en otra animación, sin figura).
  function atacar(f, alTerminar) {
    if (A || !f || !f.fig || f.viaje || f.control || !f.ciudad) return false;
    const c = tablero.ciudades.get(f.ciudad), k = c.capital ? 1.2 : 1, cz = Math.min(c.pos.z + 1.3 * k, ALTO / 2 - 0.7);
    const puesto = new THREE.Vector3(c.pos.x, 0, cz), casa = f.nodo.position.clone();
    const puntos = [[-0.9, 0], [0.9, 0], [-0.9, 1.25], [0.9, 1.25]].map(([x, y]) => new THREE.Vector3(puesto.x + x, y, puesto.z));
    const vista = camara.encuadre(puntos, { x: puesto.x, z: puesto.z - 0.6, pol: 1.12, az: 0 }, 0.85); vista.d = Math.min(vista.d, 4.4);      // de cerca: que se vean las cimitarras
    A = { f, t: 0, puesto, casa, giro0: f.giro, sombras: [], golpes: TAJOS.flatMap(([t0, q]) => (q < 0 ? [0, 1, 2] : [q]).map((qq) => ({ q: qq, t0: t0 + (q < 0 ? qq * 0.05 : 0), silbo: false, hecho: false }))),
      cayo: false, humo: false, sono: false, alTerminar, previa: camara.leer(), lado: 1, listo: false, pausa: 0 };
    const yo = A;
    listaTextura().then((t) => {
      if (A !== yo) return;
      for (const [dx, dz] of PUESTOS) { const S = sombraNueva(t); S.base.set(puesto.x + dx, 0, puesto.z + dz); S.giro = Math.atan2(puesto.x - S.base.x, puesto.z - S.base.z); A.sombras.push(S); }
      A.listo = true;
    }, () => { if (A === yo) A.listo = true; });
    f.control = () => {}; f.elegida = false; if (f.accesorio) f.accesorio.visible = false;
    camara.tocado = false; camara.volar(vista, 0.8);
    sonido?.tocar('pelea-inicio');
    return true;
  }

  // La víctima: va delante de su ciudad, encaja los tajos (se dobla y retrocede) y cae de lado; tendida, se desvanece.
  function colocarVictima(t, s) {
    const f = A.f, entra = paso(0, ENTRA, t), x = mix(A.casa.x, A.puesto.x, entra), z = mix(A.casa.z, A.puesto.z, entra);
    let empX = 0, empZ = 0, cab = 0, lad = 0, ey = 1;
    for (const g of A.golpes) {
      const tau = t - (g.t0 + TAJO * IMPACTO); if (tau < 0 || tau > 0.8) continue;
      const S = A.sombras[g.q]; if (!S) continue;
      const gol = Math.exp(-tau * 6) * Math.min(1, tau * 30), dx = A.puesto.x - S.base.x, dz = A.puesto.z - S.base.z, n = Math.hypot(dx, dz) || 1;
      empX += (dx / n) * 0.13 * gol; empZ += (dz / n) * 0.13 * gol; cab += 0.22 * gol; lad += -(dx / n) * 0.3 * gol; ey -= 0.08 * gol;
    }
    // la caída: de lado, alejándose de la sombra de su derecha; rebota un poco al dar en el suelo
    const u = t < T_CAE ? 0 : Math.min(1, ((t - T_CAE) / (T_SUELO - T_CAE)) ** 2), reb = t > T_SUELO ? 0.06 * Math.sin(Math.min(1, (t - T_SUELO) / 0.3) * Math.PI) * Math.exp(-(t - T_SUELO) * 4) : 0;
    const caido = Math.min(1, u) * (Math.PI / 2 - 0.06) - reb;
    const tendido = Math.sin(caido);
    const hundir = t > T_DESVANECE ? paso(T_DESVANECE, T_FIN - 0.1, t) : 0;
    f.nodo.position.set(x + empX * (1 - u), tablero.altura(x, z), z + empZ * (1 - u));
    f.cuerpo.position.y = (0.32 * Math.sin(Math.PI * entra) + 0.05 * tendido - 0.25 * hundir) * s;
    let dg = 0 - A.giro0; dg = Math.atan2(Math.sin(dg), Math.cos(dg)); f.giro = A.giro0 + dg * entra;
    f.cuerpo.rotation.set(cab * (1 - u) + 0.15 * u, f.giro, lad * (1 - u) + A.lado * caido, 'YXZ');
    const e = (1 - hundir) * s; f.cuerpo.scale.set(e, ey * e, e);
    f.fig.ponerPresencia?.(1 - hundir);
    f.sombra.visible = hundir < 0.5;
  }

  function colocarSombra(S, q, t, s) {
    const sale = paso(0.45 + q * 0.12, 1.3 + q * 0.12, t), va = t < T_HUMO ? 1 : 1 - paso(T_HUMO + q * 0.1, T_HUMO + 0.85 + q * 0.1, t), pres = sale * va;
    let av = 0, giro = 0, cab = 0, lad = 0, y = 0.012 * Math.sin(t * 8 + q * 2), bx = GB, fil = GF, est = false;
    for (const g of A.golpes) {
      if (g.q !== q) continue;
      const p = (t - g.t0) / TAJO; if (p < 0 || p > 1) continue;
      const ld = g.t0 > 4 ? 1 : (q % 2 ? -1 : 1);
      giro += ld * kf(p, [[0, 0], [0.4, -1.25], [0.62, 1.55], [1, 0]]); av += kf(p, [[0, 0], [0.4, -0.1], [0.6, 0.42], [1, 0]]);
      cab += kf(p, [[0, 0], [0.4, -0.08], [0.6, 0.22], [1, 0]]); y += kf(p, [[0, 0], [0.45, 0.1], [0.62, 0], [1, 0]]); lad += -ld * kf(p, [[0, 0], [0.5, 0.16], [1, 0]]);
      bx = kf(p, [[0, GB], [0.35, -1.5], [0.7, -1.4], [1, GB]]); fil = kf(p, [[0, GF], [0.35, 1.3], [0.7, 1.6], [1, GF]]); est = p > 0.38 && p < 0.7;
    }
    const sx = Math.sin(S.giro), cz = Math.cos(S.giro), x = S.base.x + sx * av, z = S.base.z + cz * av;
    S.nodo.position.set(x, tablero.altura(x, z), z);
    S.cuerpo.position.y = (y - 0.35 * (1 - sale) - 0.2 * (1 - va)) * s;
    S.cuerpo.rotation.set(cab, S.giro + giro, lad, 'YXZ');
    S.cuerpo.scale.setScalar(s * (0.6 + 0.4 * sale));
    S.fig.brazo.rotation.x = bx; S.fig.mano.rotation.x = fil - bx; S.fig.alzar(Math.min(1, Math.max(0, -bx / 2.4)));
    S.fig.animar(t, { fase: t * 9, andar: 0.2, vuelo: 1, empuje: 0.3 * Math.sin(t * 5 + q) });
    const ojo = camara.cam.position;
    S.fig.ponerElevacion?.(Math.atan2(ojo.y - S.nodo.position.y, Math.hypot(ojo.x - x, ojo.z - z)));
    if (S.fig.ponerAzimut) S.fig.ponerAzimut(Math.atan2(ojo.x - x, ojo.z - z) - (S.giro + giro)); else S.fig.ponerLado?.(0);
    S.fig.ponerPresencia?.(pres);
    tenir(S, pres);
    S.nodo.visible = pres > 0.01;
    S.arma.grupo.scale.setScalar(Math.max(0.001, Math.min(sale, va)));
    if (est) { S.nodo.updateMatrixWorld(true); S.estela.muestra(S.arma.grupo.localToWorld(v1.copy(S.arma.base).lerp(S.arma.punta, 0.5)), S.arma.grupo.localToWorld(v2.copy(S.arma.punta)), 0); }
  }

  function impacto(g) {
    const S = A.sombras[g.q], p = A.f.nodo.position; if (!S) return;
    const dx = p.x - S.base.x, dz = p.z - S.base.z, n = Math.hypot(dx, dz) || 1;
    v3.set(p.x - (dx / n) * 0.12, p.y + 0.6, p.z - (dz / n) * 0.12);
    efectos.destello(v3, 0.55, 0xff5a3c); efectos.chispas(v3, 10, 0.7, 0x9a1010, v1.set(dx / n, 0, dz / n));
    camara.temblor(g.t0 > 4 ? 0.09 : 0.05); sonido?.tocar('pelea-punos', 0.8);
    if (g.t0 > 4) A.pausa = 0.05;
  }

  function actualizar(dt, s = 1) {
    if (!A) return;
    if (!A.listo) return;      // la textura de las sombras todavía no llega
    if (A.pausa > 0) { A.pausa -= dt; return; }
    A.t += dt; const t = A.t;
    if (!A.humo && t > 0.45) { A.humo = true; for (const S of A.sombras) efectos.polvo(v1.set(S.base.x, tablero.altura(S.base.x, S.base.z) + 0.1, S.base.z), 7, 0.6, HUMO); }
    colocarVictima(t, s);
    A.sombras.forEach((S, q) => colocarSombra(S, q, t, s));
    for (const g of A.golpes) {
      const p = (t - g.t0) / TAJO;
      if (!g.silbo && p >= 0.38) { g.silbo = true; sonido?.tocar('pelea-cimitarra', 0.9); }
      if (!g.hecho && p >= IMPACTO) { g.hecho = true; impacto(g); }
    }
    if (!A.cayo && t >= T_SUELO) {
      A.cayo = true; const p = A.f.nodo.position;
      efectos.polvo(v1.set(p.x + A.lado * -0.4, p.y + 0.05, p.z), 9, 0.9); efectos.onda(v1.set(p.x, p.y, p.z), 1.6); camara.temblor(0.12); sonido?.tocar('golpe-suelo', 1);
    }
    if (A.cayo && !A.esfuma && t >= T_HUMO) { A.esfuma = true; for (const S of A.sombras) efectos.polvo(v1.set(S.nodo.position.x, S.nodo.position.y + 0.4, S.nodo.position.z), 8, 0.7, HUMO); }
    if (t >= T_FIN) terminar();
  }

  function terminar() {
    const a = A; A = null;
    for (const S of a.sombras) { S.estela.cortar(); escena.remove(S.nodo); S.fig.destruir(); S.arma.grupo.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
    const f = a.f; f.cuerpo.rotation.set(0, f.giro, 0); f.cuerpo.scale.setScalar(0.001); f.nodo.visible = false;      // ya muerto: la ficha se retira enseguida
    if (!camara.tocado) camara.volar(a.previa, 1.0);
    a.alTerminar?.();
  }

  return { atacar, actualizar, get activo() { return !!A; } };
}
