# World Atlas

[Русский](README.md) · [English](README.en.md) · [Français](README.fr.md) · **Español** · [Português](README.pt.md) · [Deutsch](README.de.md)

**Un atlas personal para explorar países, comparar condiciones de vida y tomar apuntes.** La aplicación funciona en un navegador de escritorio y su interfaz está disponible en ruso e inglés.

[Capturas](#capturas-de-pantalla) · [Desarrollo](#desarrollo) · [Inicio rápido](#inicio-rápido)

[![Mapa del mundo y ficha de Estados Unidos](docs/screenshots/map.png)](docs/screenshots/map.png)

## Funciones

| Vista | Qué puedes hacer |
| --- | --- |
| **Mapa y globo** | Buscar lugares, guardarlos por categoría, consultar sus fichas, medir distancias, dibujar y superponer contornos de países. |
| **Overview** | Explorar el grafo de países y territorios guardados, arrastrar sus nodos y abrir las notas asociadas. |
| **Charts** | Ordenar y filtrar las puntuaciones, consultar el gráfico de anillo y filtrar el historial de incorporaciones por fechas. |
| **Compare** | Comparar hasta seis países. Consultar valores, fuentes y cobertura de los datos. Elegir una clasificación según los datos, las valoraciones personales o una media al 50 %. |
| **Notes** | Escribir notas con imágenes, tablas, dibujos y archivos de audio. La barra lateral se puede reducir a una columna de banderas. El dictado requiere instalar el modelo local. |
| **Tags, Table y Favorites** | Organizar los lugares por colores, consultarlos en una tabla y acceder a los favoritos. |
| **Workspaces** | Mantener conjuntos independientes de lugares, notas y comparaciones para cada tema de investigación. |

La copia JSON de datos de países incluye lugares, favoritos, notas, audio y todas las categorías con sus colores y su orden. La copia de ajustes transfiere las preferencias y las categorías y conserva los países guardados. Cada importación se aplica al espacio de trabajo seleccionado.

## Capturas de pantalla

Selecciona una imagen para verla a tamaño completo.

| Comparación de países | Gráfico de anillo |
| --- | --- |
| [![Comparación de países](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png) | [![Gráfico de anillo](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png) |

| Editor de notas | Historial de incorporaciones |
| --- | --- |
| [![Editor de notas](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) | [![Historial de incorporaciones](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) |

| Grafo de lugares | Puntuaciones por país |
| --- | --- |
| [![Grafo de lugares](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Puntuaciones por país](docs/screenshots/charts.png)](docs/screenshots/charts.png) |


## Arquitectura

La interfaz utiliza React, TypeScript y Vite. El mapa y los gráficos usan MapLibre GL JS, OpenFreeMap, D3, Recharts y Canvas. Si falla el mapa base principal, la aplicación puede recurrir a un proveedor alternativo y luego a los contornos incluidos. Al cambiar el tamaño del panel inferior se ajusta la parte visible del mapa. El grafo utiliza una cuadrícula espacial y una caché para las etiquetas. [Mediciones](docs/performance-2026-11-14.md) · [Interacción con el mapa](docs/map-interaction-review.md)

El índice Atlos utiliza indicadores comunes a los países comparados y asigna el mismo peso a cada apartado. Los indicadores de referencia se muestran junto a los puntuables. Las fuentes principales son WDI y WGI del Banco Mundial y HDR del PNUD. [Metodología y API](docs/comparison-api.md) · [Fuentes](docs/comparison-source-review-2026-11-05.md)

El editor usa Tiptap y ProseMirror. El servidor utiliza Node.js y Express, con PostgreSQL opcional y almacenamiento en el navegador. Cada espacio de trabajo tiene sus propias claves de almacenamiento. El dictado local utiliza whisper.cpp y Whisper Small.

## Desarrollo

El primer commit conservado es del **21 de octubre de 2026**. El **22 de noviembre de 2026**, la rama `main` tenía **73 commits** antes de esta actualización.

Los registros del **4 al 21 de noviembre** recogen alrededor de **19 h 48 min de actividad de Codex**, incluidas las 14 h 35 min del cálculo anterior y unas 5 h 13 min adicionales. Los intervalos superpuestos se cuentan una sola vez y se excluyen las pausas de más de 15 minutos. El trabajo manual y las conversaciones no disponibles quedan fuera del cálculo.

## Modelos y tokens

Los registros conservados confirman **al menos 924 771 545 tokens** en siete modelos, de los cuales **321 460 031** corresponden al 18–21 de noviembre. Los tokens de caché forman parte de la entrada y los de razonamiento, de la salida. El nuevo cálculo usa la diferencia entre contadores acumulados y descarta registros repetidos.

| Modelo | Entrada | En caché | Salida | Razonamiento | Total | Estimación API, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 381 986 992 | 376 881 792 | 685 976 | 169 821 | 382 672 968 | 88,64 |
| `gpt-6.1-sol` | 345 613 374 | 338 555 008 | 1 286 244 | 571 626 | 346 899 618 | 89,93 |
| `gpt-6.1-terra` | 154 409 180 | 151 439 232 | 140 612 | 22 127 | 154 549 792 | 17,84 |
| `gpt-6-astra` | 25 560 153 | 23 577 344 | 40 538 | 5 183 | 25 600 691 | 45,43 |
| `gpt-6-sol` | 7 578 422 | 7 296 768 | 19 886 | 7 881 | 7 598 308 | 2,22 |
| `gpt-6-luna` | 7 028 788 | 6 619 648 | 10 173 | 3 504 | 7 038 961 | 0,07 |
| `gpt-6.2-astra` | 410 246 | 320 384 | 961 | 94 | 411 207 | 0,89 |
| **Total registrado** | **922 587 155** | **904 690 176** | **2 184 390** | **780 236** | **924 771 545** | **245,01** |

El equivalente estimado con tarifas Standard de la API es de **245,01 USD**, compuesto por 163,44 USD del cálculo anterior y 81,57 USD del 18 al 21 de noviembre. La estimación aplica tarifas de entrada, caché, salida y contexto largo. Se desconocen los cargos reales de Codex y la suscripción. [Precios de la API de OpenAI](https://developers.openai.com/api/docs/pricing)

## Coste de desarrollo

Crear una aplicación comparable llevaría **entre 500 y 900 horas**, con un coste estimado de **12 500 a 44 100 USD** a una tarifa de 25–49 USD por hora. La estimación incluye el mapa, las comparaciones estadísticas, las visualizaciones, las notas y el dictado, los espacios de trabajo, el diseño y las comprobaciones. Al sumar el equivalente de la API, la estimación queda entre **12 750 y 44 350 USD**. El alojamiento y el mantenimiento se presupuestan aparte. [Precios orientativos de Clutch](https://clutch.co/developers/pricing)

## Inicio rápido

Si Windows permite ejecutar `Start World Atlas.bat`, ábrelo después de instalar Node.js. Instala las dependencias la primera vez y abre el atlas en el navegador. Si Smart App Control bloquea el archivo descargado, usa los comandos de abajo.

1. Descarga y extrae por completo el [ZIP de GitHub](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/main.zip) o clona el repositorio.
2. Instala [Node.js 24 LTS](https://nodejs.org/en/download/) con npm mediante el instalador oficial de Windows (.msi).
3. En el Explorador, abre la carpeta que contiene `package.json`, escribe `cmd` en la barra de direcciones y pulsa Intro.

```bat
npm.cmd ci
npm.cmd start
```

Abre [el atlas en el navegador](http://127.0.0.1:39173/) y deja abierta la terminal. Para iniciarlo de nuevo basta con `npm.cmd start`. La carpeta extraída incluye también [Start Here.html](Start%20Here.html).

La versión descargada se abre en una dirección distinta del servidor de desarrollo del puerto 5173. Su API usa el puerto 39174. Los lugares, las notas y los ajustes se guardan en el perfil del navegador. Un perfil nuevo empieza con un atlas vacío. Para trasladar los datos, exporta e importa una copia de seguridad. La sincronización de PostgreSQL para un solo usuario requiere `ATLAS_SINGLE_USER_SYNC=1` y `DATABASE_URL`. Para ese modo, ejecuta `npm.cmd run dev`. El mapa detallado y la actualización de fuentes requieren conexión a Internet. En Windows x64 puedes instalar el dictado local con `npm.cmd run setup:speech`. Para compilar el proyecto, ejecuta `npm.cmd run build`.
