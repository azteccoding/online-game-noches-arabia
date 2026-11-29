# Caras de frente y de atrás de los animales pintados (Jorge, 28 de noviembre de 2026: «tomaste la imagen para el caballo de
# frente y detrás? … parece un sandwich mal hecho»). El modelo de animalPintado.js se levanta solo de la vista de perfil: de frente
# y de atrás se veían las dos cáscaras del perfil juntas, de canto. Este script recorta de la misma hoja la vista de frente (la
# segunda) y la de atrás (la tercera) y animalPintado.js las muestra cuando la cámara mira al animal de frente o de atrás.
# No toca lo que deja preparar-animales.py (animal-<id>.webp y su JSON): solo añade
#   public/arte3d/animal-<id>-frente.webp, animal-<id>-atras.webp y animal-<id>-tres.webp   (recorte con transparencia)
#   src/escena3d/datos/caras-animales.json   {<id>: {frente: {w, h}, atras: {w, h}, tres: {w, h}}} en píxeles de la hoja (la misma escala que el perfil)
# Uso, desde la raíz del repositorio: python3 -I src/escena3d/herramientas/preparar-caras-animales.py <hoja.png> <id> [<hoja> <id> ...]
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
VERDE = {'burro': 14}      # como en preparar-animales.py: el fondo verde grisáceo del burro se parece a su pelo gris
TAPAR = {'burro': 30}
# sombra pintada bajo los cascos (caballo mongol, 29 nov): en esa franja de abajo de la figura, lo gris (poca saturación) no es animal
SOMBRA = {'caballoMongol': 0.12}
MAXH = 700
ruta = os.path.join(R, 'src', 'escena3d', 'datos', 'caras-animales.json')
todo = json.load(open(ruta)) if os.path.exists(ruta) else {}
args = sys.argv[1:]


def guardar(aid, nombre, rgb, m, tapar):
    # recorte de una vista con transparencia, centrado en sus patas; devuelve {w, h} en píxeles
    filas = np.nonzero(m.any(axis=1))[0]; y0, y1 = filas[0], filas[-1] + 1; mm = m[y0:y1].copy()
    hoyos, nh = ndi.label(ndi.binary_fill_holes(mm) & ~mm)
    if nh: mm = mm | np.isin(hoyos, 1 + np.nonzero(ndi.sum(np.ones_like(mm), hoyos, range(1, nh + 1)) < tapar)[0])
    cols = np.nonzero(mm.any(axis=0))[0]; xa, xb = cols[0], cols[-1] + 1
    # que el centro del recorte sea el centro del cuerpo: el ancho se hace simétrico alrededor del centro de las patas
    bajo = mm[int(0.8 * mm.shape[0]):]; cp = np.nonzero(bajo.any(axis=0))[0]; c = (cp[0] + cp[-1] + 1) / 2 if len(cp) else (xa + xb) / 2
    mitad = int(np.ceil(max(c - xa, xb - c))); xa2, xb2 = int(round(c - mitad)), int(round(c + mitad))
    pad_i, pad_d = max(0, -xa2), max(0, xb2 - mm.shape[1])
    mm = np.pad(mm, ((0, 0), (pad_i, pad_d)))[:, xa2 + pad_i:xb2 + pad_i]
    pix = np.pad(rgb[y0:y1], ((0, 0), (pad_i, pad_d), (0, 0)))[:, xa2 + pad_i:xb2 + pad_i]
    h, w = mm.shape; esc = min(1, MAXH / h)
    # el borde se ensancha con el color de dentro para que al reducir no se cuele el gris del fondo
    idx = ndi.distance_transform_edt(~mm, return_distances=False, return_indices=True); pix = pix[idx[0], idx[1]]
    Image.fromarray(np.dstack([pix, (mm * 255).astype(np.uint8)])).resize((round(w * esc), round(h * esc)), Image.LANCZOS).save(f'{R}/public/arte3d/animal-{aid}-{nombre}.webp', quality=88, method=6)
    return dict(w=int(w), h=int(h))


def columnas(m, cuantas):
    # vistas de una hoja: grupos de columnas con figura; si dos se tocan, se parte la más ancha por la columna con menos figura
    W = m.shape[1]; col = m.any(axis=0); grupos, x0 = [], None
    for x in range(W + 1):
        on = x < W and col[x]
        if on and x0 is None: x0 = x
        if not on and x0 is not None: grupos.append([x0, x]); x0 = None
    g2 = []
    for g in grupos:
        if g2 and g[0] - g2[-1][1] < 4: g2[-1][1] = g[1]
        else: g2.append(g)
    grupos = [g for g in g2 if g[1] - g[0] > 40]; cuenta = m.sum(axis=0)
    while 1 <= len(grupos) < cuantas:
        g = max(grupos, key=lambda g: g[1] - g[0]); a_, b_ = g; L = b_ - a_
        x = a_ + int(0.3 * L) + int(np.argmin(cuenta[a_ + int(0.3 * L):b_ - int(0.3 * L)]))
        i = grupos.index(g); grupos[i:i + 1] = [[a_, x], [x + 1, b_]]
    if len(grupos) != cuantas: raise SystemExit(f'esperaba {cuantas} vistas y encontré {len(grupos)} {grupos}')
    return grupos


def mascara(rgb, aid):
    im = rgb.astype(np.float32)
    borde = np.concatenate([im[:6].reshape(-1, 3), im[-6:].reshape(-1, 3), im[:, :6].reshape(-1, 3), im[:, -6:].reshape(-1, 3)])
    fondo_ = np.median(borde, axis=0); dist = np.sqrt(((im - fondo_) ** 2).sum(axis=2)); m = dist > 30
    if aid in VERDE: m |= ((im[..., 1] - (im[..., 0] + im[..., 2]) / 2) < VERDE[aid]) & (dist > 8)
    m = ndi.binary_opening(m, iterations=1); lab, n = ndi.label(m); tam = ndi.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, 1 + np.nonzero(tam > 400)[0])
    if aid in SOMBRA:
        filas = np.nonzero(m.any(axis=1))[0]; y0 = int(filas[-1] - SOMBRA[aid] * (filas[-1] - filas[0]))
        # la sombra es el fondo oscurecido: cada canal entre el del fondo baja en la misma proporción (el pelo café no)
        q = rgb.astype(np.float32) / np.maximum(1, fondo_[None, None, :]); dq = q.max(axis=2) - q.min(axis=2)
        gris = np.zeros_like(m); gris[y0:] = (dq[y0:] < 0.07) & (q[y0:].mean(axis=2) < 0.98)
        m = ndi.binary_opening(m & ~gris, iterations=1)
        lab, n = ndi.label(m); tam = ndi.sum(m, lab, range(1, n + 1)); m = np.isin(lab, 1 + np.nonzero(tam > 400)[0])
    return m


# Pinturas sueltas, una vista por archivo (Jorge, 29 nov: el caballo «ya está completo», en ilustraciones\nuevas\transportes\caballo\v1):
#   --sueltas <id> <clave>=<archivo> ...   con clave: frente, atras, tres (tres cuartos por delante, cabeza a la izquierda),
#   tresDer (tres cuartos por delante, cabeza a la derecha), tresAtras (tres cuartos por detrás, cabeza a la izquierda),
#   tresAtrasDer (por detrás, cabeza a la derecha). Lo que falte de un lado, animalPintado.js lo pone en espejo del otro.
if args and args[0] == '--sueltas':
    aid = args[1]; caras = {}
    for par in args[2:]:
        clave, ruta_ = par.split('=', 1); n_ = None
        tot_ = 4
        if '#' in ruta_:      # archivo#n: la vista n (desde 1) de una hoja de cuatro en fila (camello, 29 nov); archivo#n/3 si la hoja trae tres (burro)
            ruta_, n_ = ruta_.rsplit('#', 1)
            if '/' in n_: n_, tot_ = n_.split('/'); tot_ = int(tot_)
            n_ = int(n_)
        rgb = np.asarray(Image.open(ruta_).convert('RGB')); m_ = mascara(rgb, aid)
        if n_:
            a_, b_ = columnas(m_, tot_)[n_ - 1]; m2 = np.zeros_like(m_); m2[:, a_:b_] = m_[:, a_:b_]; m_ = m2
        caras[clave] = guardar(aid, clave, rgb, m_, TAPAR.get(aid, 150)); print(aid, clave, caras[clave])
    todo[aid] = caras; json.dump(todo, open(ruta, 'w'), indent=1); sys.exit()
for hoja, aid in zip(args[::2], args[1::2]):
    rgb = np.asarray(Image.open(hoja).convert('RGB')); im = rgb.astype(np.float32); H, W, _ = im.shape
    borde = np.concatenate([im[:6].reshape(-1, 3), im[-6:].reshape(-1, 3), im[:, :6].reshape(-1, 3), im[:, -6:].reshape(-1, 3)])
    dist = np.sqrt(((im - np.median(borde, axis=0)) ** 2).sum(axis=2)); m = dist > 30
    if aid in VERDE: m |= ((im[..., 1] - (im[..., 0] + im[..., 2]) / 2) < VERDE[aid]) & (dist > 8)
    m = ndi.binary_opening(m, iterations=1); lab, n = ndi.label(m); tam = ndi.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, 1 + np.nonzero(tam > 400)[0])
    col = m.any(axis=0); grupos, x0 = [], None
    for x in range(W + 1):
        on = x < W and col[x]
        if on and x0 is None: x0 = x
        if not on and x0 is not None: grupos.append([x0, x]); x0 = None
    g2 = []
    for g in grupos:
        if g2 and g[0] - g2[-1][1] < 4: g2[-1][1] = g[1]
        else: g2.append(g)
    grupos = [g for g in g2 if g[1] - g[0] > 40]
    cuenta = m.sum(axis=0)
    while 1 < len(grupos) < 4:      # dos vistas que se tocan (crin, cola o una cuerda): se parte la más ancha por la columna con menos figura, como en preparar-animales.py
        g = max(grupos, key=lambda g: g[1] - g[0]); a_, b_ = g; L = b_ - a_
        x = a_ + int(0.3 * L) + int(np.argmin(cuenta[a_ + int(0.3 * L):b_ - int(0.12 * L)]))
        i = grupos.index(g); grupos[i:i + 1] = [[a_, x], [x + 1, b_]]
    if len(grupos) != 4: raise SystemExit(f'{aid}: esperaba 4 vistas separadas y encontré {len(grupos)} {grupos}')
    caras = {}
    # tres: la cuarta vista, de tres cuartos por delante (Jorge, 28 nov: «salen en tres cuartos frontal del mismo lado (izq)»): en
    # las cuatro hojas mira a la izquierda, como el perfil; animalPintado.js la usa tal cual de un lado y en espejo del otro
    for nombre, (a, b) in (('frente', grupos[1]), ('atras', grupos[2]), ('tres', grupos[3])):
        mm = m[:, a:b].copy(); filas = np.nonzero(mm.any(axis=1))[0]; y0, y1 = filas[0], filas[-1] + 1; mm = mm[y0:y1]
        hoyos, nh = ndi.label(ndi.binary_fill_holes(mm) & ~mm)
        if nh: mm = mm | np.isin(hoyos, 1 + np.nonzero(ndi.sum(np.ones_like(mm), hoyos, range(1, nh + 1)) < TAPAR.get(aid, 150))[0])
        cols = np.nonzero(mm.any(axis=0))[0]; xa, xb = cols[0], cols[-1] + 1
        # que el centro del recorte sea el centro del cuerpo: el ancho se hace simétrico alrededor del centro de las patas
        bajo = mm[int(0.8 * mm.shape[0]):]; cp = np.nonzero(bajo.any(axis=0))[0]; c = (cp[0] + cp[-1] + 1) / 2 if len(cp) else (xa + xb) / 2
        mitad = int(np.ceil(max(c - xa, xb - c))); xa2, xb2 = int(round(c - mitad)), int(round(c + mitad))
        pad_i, pad_d = max(0, -xa2), max(0, xb2 - mm.shape[1])
        mm = np.pad(mm, ((0, 0), (pad_i, pad_d)))[:, xa2 + pad_i:xb2 + pad_i]
        pix = np.pad(rgb[y0:y1, a:b], ((0, 0), (pad_i, pad_d), (0, 0)))[:, xa2 + pad_i:xb2 + pad_i]
        h, w = mm.shape; esc = min(1, MAXH / h)
        # el borde se ensancha con el color de dentro para que al reducir no se cuele el gris del fondo
        idx = ndi.distance_transform_edt(~mm, return_distances=False, return_indices=True); pix = pix[idx[0], idx[1]]
        Image.fromarray(np.dstack([pix, (mm * 255).astype(np.uint8)])).resize((round(w * esc), round(h * esc)), Image.LANCZOS).save(f'{R}/public/arte3d/animal-{aid}-{nombre}.webp', quality=88, method=6)
        caras[nombre] = dict(w=int(w), h=int(h))
    todo[aid] = caras; print(aid, caras)
json.dump(todo, open(ruta, 'w'), indent=1)
