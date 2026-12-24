# Retoque 3D

Editor de archivos **STL** y **3MF** para el celular, con un armador de **llaveros desde una imagen**. Funciona sin internet y los archivos no salen del teléfono.

- **App para Android:** [descargar el APK](https://github.com/nataliagonzaing/retoque-3d/releases/latest) (Android 10 o más nuevo).

## Qué hace

- **Llavero:** abre un dibujo, un logo o una foto en JPG, PNG o WebP, le saca el fondo, lo separa en 1 a 4 colores y arma la base, el relieve y el ojal. El ojal se arrastra por el borde. La base sigue el contorno o es redonda o rectangular, y une las partes sueltas. Lee los medios tonos del borde para ubicarlo con menos de un píxel de error, busca las esquinas y ajusta curvas entre ellas, así no se ve el escalonado de los píxeles; el 3MF pide paredes Arachne para que las letras chicas no se pierdan. «En escalones» pone cada color a su altura: la impresora cambia de filamento una vez por color.
- Abre STL (binario y de texto) y 3MF, también proyectos de Bambu Studio con varias placas, partes y pintura.
- **Cara:** se toca una cara para extruirla o hundirla, con margen opcional. En una superficie curva el espesor cambia parejo: sirve para agrandar o achicar un agujero.
- **Pintar:** pincel con el dedo, cara completa, franja por altura o la pieza entera, con los 4 filamentos del AMS lite. El pincel parte los triángulos como Bambu Studio, así que la pintura llega igual al laminar.
- **Tamaño:** escala por medida o porcentaje, y pasa de pulgadas a milímetros.
- **Ubicar:** gira, mueve, espeja y apoya la pieza sobre la cara elegida.
- **Formas:** suma o resta agujeros, texto, ojales, cilindros, cubos, esferas, conos y tuercas.
- **Cortar:** divide la pieza y apoya las dos partes en la cama.
- **Piezas:** duplicar, separar, unir y elegir el filamento de cada una.
- Exporta 3MF (medidas en mm, piezas, filamentos y pintura) y STL. La cama que se muestra es la de una Bambu Lab A1, de 256 × 256 mm.

Una pieza con más de un color se guarda como proyecto para la Bambu Lab A1: lleva los filamentos con sus colores y nombra los perfiles oficiales (PLA Basic, 0,20 mm, placa PEI texturada), que se pueden cambiar en Bambu Studio. La etiqueta `Application` dice `BambuStudio-…` porque es la marca del formato: sin ella, Bambu Studio 2.8 y anteriores ignoran la lista de filamentos y descartan la pintura.

## Cómo está hecha

| Archivo | Qué resuelve |
| --- | --- |
| `app/malla.js` | Geometría: elegir caras, extruir, combinar, cortar y reparar mallas |
| `app/llavero.js` | De una imagen a zonas de color con bordes que encajan entre sí |
| `app/pintura.js` | Pintura fina: árbol de triángulos y formato `paint_color` |
| `app/formatos.js` | Leer y escribir STL y 3MF |
| `app/escena.js` | Vista 3D y gestos con los dedos |
| `app/principal.js` | Herramientas, deshacer, abrir y exportar |
| `android/` | Lleva esos archivos adentro y los conecta con Descargas y «Abrir con» |
| `pruebas/` | Controles de geometría y recorrido en un emulador |

GitHub Actions corre las pruebas, firma el APK y lo publica.

## Librerías

[three.js](https://github.com/mrdoob/three.js) (MIT), [Manifold](https://github.com/elalish/manifold) (Apache 2.0), [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (MIT), [fflate](https://github.com/101arrowz/fflate) (MIT) y [opentype.js](https://github.com/opentypejs/opentype.js) (MIT). Tipografías Instrument Sans, Baloo 2 y Pacifico (SIL OFL). Las licencias están en `licencias/`.

Bambu Lab y Bambu Studio son marcas de sus dueños. Este proyecto es independiente.
