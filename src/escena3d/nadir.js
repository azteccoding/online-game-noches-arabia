// Versión nadir de un personaje: al acercarse a un personaje que tenga pintura propia en contrapicado (public/arte3d/nadir-<id>.webp
// de frente, nadir-<id>-r.webp de espaldas; las dos con fondo transparente), su figura 3D se cambia por esa pintura, parada en su
// sitio sobre la arena del mapa y de cara a la cámara. De frente se ve el anverso; desde atrás, el reverso. Sin pintura, todo sigue igual.
import * as THREE from 'three';
import { altoDe } from './figuras.js';

export const ESCALA_NADIR = 1;       // la versión nadir mide lo mismo que la figura normal: conserva su estatura frente a los demás

// Jorge (30 nov: «se sigue viendo tremendamente brillante y transparente»): la culpa eran las reducciones (mipmaps) que la tarjeta de
// video arma sola con esta pintura: de cerca salían deslavadas, como con un velo blanco encima. Aquí se arman a mano con el lienzo del
// navegador, que respeta la transparencia, y la pintura se ve con sus colores de verdad.
function texturaConMipmaps(img) {
  const niveles = [];
  let w = img.width, h = img.height, fuente = img;
  for (;;) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(fuente, 0, 0, w, h); niveles.push(cv);
    if (w === 1 && h === 1) break;
    fuente = cv; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  const tx = new THREE.Texture(niveles[0]); tx.mipmaps = niveles; tx.generateMipmaps = false; tx.minFilter = THREE.LinearMipmapLinearFilter;
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.needsUpdate = true;
  return tx;
}

export function crearPinturaNadir(escena, dir, alCargar) {
  const cache = new Map();
  function cargar(nombre) {
    let c = cache.get(nombre); if (c) return c;
    c = { estado: 'cargando', tex: null }; cache.set(nombre, c);
    new THREE.ImageLoader().load(`${dir}${nombre}.webp`, (img) => { c.tex = texturaConMipmaps(img); c.estado = 'si'; alCargar?.(); }, undefined, () => { c.estado = 'no'; });
    return c;
  }
  const lado = (id, l) => cargar(l < 0 ? `nadir-${id}-r` : `nadir-${id}`);
  // ¿Qué caras tiene este personaje? { anverso, reverso }
  function caras(ficha) {
    if (!ficha?.pid) return { anverso: false, reverso: false };
    return { anverso: lado(ficha.pid, 1).estado === 'si', reverso: lado(ficha.pid, -1).estado === 'si' };
  }
  const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);      // apoyada por los pies
  // Jorge (30 nov: «la vista nadir reverso está algo más oscura»): la pintura siempre mira a la cámara, así que de espaldas su cara
  // apuntaba al lado contrario que de frente y el sol le llegaba por detrás (a contraluz). El reverso usa la normal volteada: recibe
  // la luz como el anverso.
  const geoR = geo.clone(); { const n = geoR.attributes.normal; for (let i = 0; i < n.count; i++) n.setZ(i, -n.getZ(i)); n.needsUpdate = true; }
  // Jorge (30 nov: «se sigue viendo tremendamente brillante y transparente»): el mismo material que las figuras (recibe la luz del sol, de
  // la hora y del cielo); antes era un MeshBasicMaterial, que no se ilumina y salía a todo brillo. Opaca y con el mismo recorte que ellas.
  const mat = new THREE.MeshStandardMaterial({ alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.86, metalness: 0, envMapIntensity: 0.55 });
  const malla = new THREE.Mesh(geo, mat); malla.visible = false; malla.renderOrder = 6; escena.add(malla);
  let oculta = null;
  function mostrarFigura() { if (oculta) { oculta.cuerpo.visible = true; oculta = null; } }

  function actualizar(cam) {
    const t = cam.userData.nadir || 0, ficha = cam.userData.nadirFicha || null, l = cam.userData.nadirLado || 0;
    const c = ficha?.pid && l ? lado(ficha.pid, l) : null;
    const x = c?.estado === 'si' ? Math.min(1, Math.max(0, (t - 0.25) / 0.4)) : 0, k = x * x * (3 - 2 * x);
    if (oculta && (oculta !== ficha || k < 0.5)) mostrarFigura();
    // sin mezcla: hasta la mitad del acercamiento se ve la figura 3D; de ahí en adelante, solo la pintura, entera (antes, en esa franja
    // se veían las dos a medias y la pintura parecía transparente)
    if (k < 0.5) { malla.visible = false; return; }
    if (oculta !== ficha) { ficha.cuerpo.visible = false; oculta = ficha; }
    if (mat.map !== c.tex) { mat.map = c.tex; mat.needsUpdate = true; }
    malla.visible = true; const g = l < 0 ? geoR : geo; if (malla.geometry !== g) malla.geometry = g;
    const p = ficha.nodo.position, alto = altoDe(ficha.pid) * (ficha.cuerpo.scale.y || 1) * ESCALA_NADIR, img = c.tex.image;
    malla.position.set(p.x, p.y - 0.02 * alto, p.z);      // los pies se hunden un pelo en la arena: siempre la tocan
    malla.rotation.set(0, Math.atan2(cam.position.x - p.x, cam.position.z - p.z), 0);      // siempre de cara a la cámara
    malla.scale.set(alto * img.width / img.height, alto, 1);
  }
  function destruir() { mostrarFigura(); escena.remove(malla); geo.dispose(); geoR.dispose(); mat.dispose(); for (const c of cache.values()) c.tex?.dispose(); }
  return { actualizar, caras, tiene: (f) => { const c = caras(f); return c.anverso || c.reverso; }, destruir };
}
