# Retoque 3D

Editor de archivos **STL** y **3MF** para el celular. Funciona sin internet y los archivos no salen del teléfono.

- **App para Android:** [descargar el APK](https://github.com/nataliagonzaing/retoque-3d/releases/latest) (Android 10 o más nuevo).

## Qué hace

- Abre STL (binario y de texto) y 3MF, también proyectos de Bambu Studio con varias placas, partes y pintura.
- **Cara:** se toca una cara para extruirla o hundirla, con margen opcional. En una superficie curva el espesor cambia parejo: sirve para agrandar o achicar un agujero.
- **Tamaño:** escala por medida o porcentaje, y pasa de pulgadas a milímetros.
- **Ubicar:** gira, mueve, espeja y apoya la pieza sobre la cara elegida.
- **Formas:** suma o resta agujeros, texto, ojales, cilindros, cubos, esferas, conos y tuercas.
- **Cortar:** divide la pieza y apoya las dos partes en la cama.
- **Piezas:** un filamento por pieza, y pintura por cara para el AMS.
- Exporta 3MF (medidas en mm, piezas y colores) y STL. La cama que se muestra es la de una Bambu Lab A1, de 256 × 256 mm.

El 3MF se lamina en Bambu Studio, donde se elige el perfil de impresión.

## Cómo está hecha

| Archivo | Qué resuelve |
| --- | --- |
| `app/malla.js` | Geometría: elegir caras, extruir, combinar, cortar y reparar mallas |
| `app/formatos.js` | Leer y escribir STL y 3MF |
| `app/escena.js` | Vista 3D y gestos con los dedos |
| `app/principal.js` | Herramientas, deshacer, abrir y exportar |
| `android/` | Lleva esos archivos adentro y los conecta con Descargas y «Abrir con» |
| `pruebas/` | Controles de geometría y recorrido en un emulador |

GitHub Actions corre las pruebas, firma el APK y lo publica.

## Librerías

[three.js](https://github.com/mrdoob/three.js) (MIT), [Manifold](https://github.com/elalish/manifold) (Apache 2.0), [fflate](https://github.com/101arrowz/fflate) (MIT) y [opentype.js](https://github.com/opentypejs/opentype.js) (MIT). Tipografías Instrument Sans, Baloo 2 y Pacifico (SIL OFL). Las licencias están en `licencias/`.

Bambu Lab y Bambu Studio son marcas de sus dueños. Este proyecto es independiente.
