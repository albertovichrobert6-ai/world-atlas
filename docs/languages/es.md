# World Atlas

[![Mapa de World Atlas con la ficha de Estados Unidos, estrellas de valoración y países etiquetados](../screenshots/map.png)](../screenshots/map.png)

**Un atlas personal para explorar países, comparar estadísticas publicadas y tomar notas de investigación.** Úsalo como aplicación para Windows o ejecútalo desde el código fuente en un navegador de escritorio.

[English](../../README.md) · [Русский](ru.md) · [Français](fr.md) · **Español** · [Português](pt.md) · [Deutsch](de.md)

[Primeros pasos](#primeros-pasos) · [Funciones](#funciones) · [Capturas de pantalla](#capturas-de-pantalla) · [Datos y almacenamiento](#datos-y-almacenamiento) · [Historial de desarrollo](#historial-de-desarrollo)

## Primeros pasos

### Ejecución desde el código fuente en un navegador de escritorio

1. Descarga el [ZIP con el código fuente de desktop/electron](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) y selecciona **Extraer todo**. La descarga ocupa unos **73 MiB** y el código extraído, unos **92 MiB**.
2. Instala [Node.js 24 LTS](https://nodejs.org/en/download/) con npm.
3. Si Windows ha bloqueado el archivo descargado **Start World Atlas.bat**, haz clic con el botón derecho y abre **Propiedades**. En la pestaña **General**, elige **Desbloquear** si aparece y después selecciona **Aplicar** y **Aceptar**.
4. Haz doble clic en **Start World Atlas.bat**. Mantén abierta la ventana del iniciador mientras uses el atlas.

Si la directiva de Windows impide ejecutar archivos por lotes, abre una terminal en la carpeta que contiene `package.json` y ejecuta `npm.cmd ci` seguido de `npm.cmd start`. El iniciador estándar sirve el [atlas en el navegador](http://127.0.0.1:39173/). El iniciador que incluye Node usa el puerto 5173 para su perfil de navegador existente.

### Aplicación para Windows

Descarga la versión más reciente para Windows x64 desde [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest). Elige **WorldAtlas-Setup.exe** para instalar o **WorldAtlas.exe** para usar la versión portátil.

## Funciones

| Vista | Qué puedes hacer |
| --- | --- |
| **Mapa y globo** | Busca países, ciudades y lugares, vuelve a los países seleccionados recientemente y etiqueta países y territorios. Abre fichas con datos documentados, notas, una valoración personal y un control de comparación independiente. Mide distancias, dibuja en el mapa o superpón contornos de países para comparar sus tamaños. |
| **Vista general** | Explora las conexiones entre los países y territorios etiquetados. Arrastra los nodos y abre las notas de cada país. En los ajustes puedes controlar por separado la animación de inicio y el movimiento de los nodos en reposo. |
| **Gráficos** | Consulta gráficos de tus valoraciones, ordena y filtra los países guardados y explora el historial de altas y bajas por fecha. El contador mundial abarca los 193 Estados miembros de la ONU y los dos Estados observadores. |
| **Comparación** | Compara hasta seis países con 30 criterios en siete secciones. Consulta el valor publicado, la unidad, el año y la cobertura. Alterna entre datos, ponderación equitativa y valoraciones personales. Con cobertura limitada se muestran posiciones provisionales y el formato permite distinguir las puntuaciones cercanas. |
| **Etiquetas, tabla y favoritos** | Usa categorías de colores, consulta la tabla de países guardados y filtra u ordena los favoritos. Los favoritos y la comparación tienen controles separados. |
| **Notas** | Escribe notas sobre países con texto formateado, imágenes, tablas y dibujos. Reproduce el audio guardado en notas existentes o restaurado desde una copia de seguridad. |
| **Espacios de trabajo** | Crea colecciones independientes para mudanzas, viajes o estudios. Exporta una copia completa del atlas con espacios de trabajo, notas de países, audio, comparaciones y ajustes. |

## Capturas de pantalla

### Comparación de países

Estadísticas publicadas, valoraciones personales y clasificación final de seis países.

[![Comparación de Irlanda, Australia, Estados Unidos, Canadá, Japón y Nueva Zelanda](../screenshots/comparison-current.png)](../screenshots/comparison-current.png)

### Vista general del atlas

El grafo agrupa los países y territorios guardados por etiqueta y muestra los favoritos y la valoración media.

[![Grafo de países y territorios etiquetados](../screenshots/overview.png)](../screenshots/overview.png)

### Gráfico de anillo de valoraciones

El gráfico muestra la valoración media en el centro y las valoraciones de cada país al lado. Los colores corresponden a las etiquetas.

[![Gráfico de anillo con la valoración media en el centro y las valoraciones por país al lado](../screenshots/charts-ring.png)](../screenshots/charts-ring.png)

### Más capturas de pantalla

| Historial de altas | Valoraciones por país |
| --- | --- |
| [![Altas y bajas diarias con el total acumulado de cada fecha](../screenshots/charts-addition-timeline.png)](../screenshots/charts-addition-timeline.png) | [![Gráfico de líneas de valoraciones personales y medias móviles de tres y siete países](../screenshots/charts.png)](../screenshots/charts.png) |

| Gráfico 3D de valoraciones | Editor de notas |
| --- | --- |
| [![Gráfico 3D de valoraciones personales con la lista de países](../screenshots/charts-3d.png)](../screenshots/charts-3d.png) | [![Editor de notas de países con herramientas de formato](../screenshots/notes-current.png)](../screenshots/notes-current.png) |

[Galería de capturas anteriores y sus originales](../screenshots/gallery.md)

## Datos y almacenamiento

- **Datos de países.** El catálogo abarca 250 países y territorios e incluye fichas, banderas y fronteras. Los datos de las fichas se revisaron el 4 de diciembre de 2026. [Auditoría de las fichas](../country-facts-audit.md)
- **Datos de comparación.** El corte del 5 de diciembre de 2026 abarca 7500 celdas de país y criterio. Contiene 6182 valores publicados, de los que 5373 pueden usarse en las puntuaciones individuales. De los 30 criterios, 28 puntúan y dos son de referencia. [Auditoría de comparación](../compare-verification/expansion.md) · [Metodología y API](../comparison-api.md)
- **Perfiles locales.** El modo desde el código fuente usa el perfil actual del navegador. Los paquetes de Windows usan `%APPDATA%\WorldAtlas` y conservan hasta tres copias de Local Storage e IndexedDB en `Backups`. Usa los controles de exportación e importación de Espacios de trabajo para transferir el atlas completo entre perfiles. [Guía para Windows](../windows-desktop.md)
- **Red.** Los contornos de países, las banderas, el mapa base de respaldo y el contenido personal guardado están disponibles de forma local. Las teselas detalladas, la geocodificación, algunos datos de países y la actualización de estadísticas externas requieren Internet. Las estadísticas ya descargadas están sujetas a límites de disponibilidad y antigüedad.

### Estructura del proyecto

| Ruta | Contenido |
| --- | --- |
| `src/` | Interfaz en React, mapa MapLibre, visualizaciones con D3 y editor de notas Tiptap |
| `server/` | API en Node.js y Express, fuentes de comparación y datos de países |
| `desktop/` | Aplicación Electron, empaquetado y comprobaciones en Windows |
| `public/` y `country-data/` | Recursos gráficos, banderas, catálogo de países y datos cartográficos incluidos |
| `scripts/` y `tests/` | Herramientas de arranque, auditorías de datos y pruebas automáticas |
| `docs/` | Guía para Windows, capturas, auditorías de fuentes y notas de rendimiento |

El almacenamiento del navegador y el perfil de Electron son los modos predeterminados. La sincronización con PostgreSQL está disponible si se configura expresamente el modo web de un solo usuario. [Guía para Windows](../windows-desktop.md) · [Revisión de la interacción con el mapa](../map-interaction-review.md) · [Notas de rendimiento](../performance-2026-11-26.md)

## Historial de desarrollo

El commit más antiguo que se conserva es del **21 de octubre de 2026**. Hasta el **2 de enero de 2027**, los registros de World Atlas recogen aproximadamente **56 horas y 45 minutos** de actividad de Codex y **2 303 370 688 tokens**, con un coste equivalente de API estimado de **650,71 USD**. Estas cifras corresponden al desarrollo. La aplicación funciona sin una clave de OpenAI ni descargas de modelos.

La estimación actualizada para un proveedor externo, con el alcance actual, es de **565–980 horas**, o **14 125–48 020 USD**. [Desglose por modelo, estimación de esfuerzo y metodología](../development-history.md)

## Compilación y pruebas

En Windows x64 con Node.js 24.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build:desktop
npm.cmd run dist:portable
node desktop/smoke.mjs release/WorldAtlas.exe
npm.cmd run dist:installer
.\desktop\verify-installer.ps1
```

Los archivos de compilación se guardan en `dist/` y `release/`. El flujo de trabajo de Windows en GitHub Actions compila desde `desktop/electron`. Las etiquetas de las versiones empiezan por `desktop-v`. [Guía de compilación y firma](../windows-desktop.md)

Las banderas proceden de Flagpedia / Flagcdn y se basan en ilustraciones de Wikimedia Commons. [Ilustraciones de las banderas y atribución](../flags.md)
