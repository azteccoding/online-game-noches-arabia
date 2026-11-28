// Polvareda de la tormenta de arena (evento E3). Jorge (28 de noviembre): «cuando sea tormenta de arena, levanta un poquito de
// polvo en Bagdad». Unas cuantas nubecillas de arena que salen del suelo alrededor de la ciudad, se las lleva el viento y se
// deshacen. Es discreta a propósito: solo un poco de polvo, sin tapar la ciudad ni los monitos.
import * as THREE from 'three';

const al = (a, b) => a + Math.random() * (b - a);
const COLORES = [0x8c6a44, 0x7d5e3c, 0x9b7850, 0x6f5436];      // más oscuras que el mapa, para que se noten sobre el pergamino

export function crearPolvareda(tex, { n = 28, radio = 0.95, suelo = 0.05 } = {}) {
  const grupo = new THREE.Group();
  const viento = new THREE.Vector2(1, 0.35).normalize();
  const nubes = Array.from({ length: n }, (_, i) => {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: COLORES[i % COLORES.length], transparent: true, opacity: 0, depthWrite: false, fog: true }));
    o.renderOrder = 8; grupo.add(o);
    return { o, t: 0, dur: 1, vx: 0, vy: 0, vz: 0, t0: 0.2, t1: 0.6, retraso: (i / n) * 3.4 };   // escalonadas: no salen todas juntas
  });
  function nacer(p) {
    const a = al(0, Math.PI * 2), r = radio * Math.sqrt(al(0.05, 1));
    p.o.position.set(Math.cos(a) * r, suelo + al(0, 0.08), Math.sin(a) * r);
    const v = al(0.25, 0.55); p.vx = viento.x * v; p.vz = viento.y * v; p.vy = al(0.04, 0.16);
    p.t = 0; p.dur = al(2.6, 4.2); p.t0 = al(0.18, 0.3); p.t1 = al(0.8, 1.3); p.o.material.rotation = al(0, Math.PI * 2);
  }
  // nivel: de 0 (sin tormenta) a 1. Con 0, las nubes que ya salieron terminan su vida y no nacen más.
  function actualizar(dt, nivel) {
    let vivas = 0;
    for (const p of nubes) {
      if (p.retraso > 0) { p.retraso -= dt; continue; }
      if (p.t >= p.dur) { if (nivel < 0.02) { p.o.visible = false; continue; } nacer(p); }
      p.t += dt; vivas++; p.o.visible = true;
      const u = Math.min(1, p.t / p.dur);
      p.o.position.x += p.vx * dt; p.o.position.y += p.vy * dt * (1 - u * 0.6); p.o.position.z += p.vz * dt;
      const s = p.t0 + (p.t1 - p.t0) * (1 - (1 - u) ** 2); p.o.scale.set(s * 1.35, s, 1);
      p.o.material.opacity = 0.5 * Math.sin(Math.PI * u) * Math.max(nivel, 0.15);
    }
    return vivas;
  }
  function destruir() { for (const p of nubes) p.o.material.dispose(); grupo.removeFromParent(); }
  return { grupo, actualizar, destruir };
}
