<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/web/public/brand/ringover-4geeks-blanco.png">
  <img src="src/web/public/brand/ringover-4geeks-negro.png" alt="Ringover 4Geeks" width="300">
</picture>

# 📞 Ringover 4Geeks · Llamadas + IA

### Cada llamada cuenta. **Ahora, también se entiende.**

*Analítica de llamadas de Ringover por comercial, la jornada en tiempo real, alertas automáticas, el **análisis con IA de cada llamada** (objeciones, discurso, nota y temas) y un servidor **MCP** y una **API** para preguntárselo todo desde Claude, ChatGPT, Cursor o el CRM.*

<br/>

![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite_·_WAL-003B57?logo=sqlite&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?logo=zod&logoColor=white)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-19_herramientas_·_OAuth_2.1-8B5CF6)
![Ringover](https://img.shields.io/badge/Ringover_API-v2-1EC28B)
![Análisis IA](https://img.shields.io/badge/Análisis_IA-OpenRouter_·_Gemini_Flash_Lite-F97316)

![Vitest](https://img.shields.io/badge/Vitest-150_tests-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-63_E2E-2EAD33?logo=playwright&logoColor=white)
![MCP aceptación](https://img.shields.io/badge/Aceptación_MCP-63%2F63-22C55E)
![Biome](https://img.shields.io/badge/Biome-lint_+_format-60A5FA?logo=biome&logoColor=white)

**Solo lectura · Una sola base de datos · Mismas cifras en el panel, la API y la IA**

### 🟢 EN PRODUCCIÓN → **https://ringover.duckdns.org**

<br/>

<img src="src/web/public/og.png" alt="Ringover 4Geeks: analítica de llamadas e IA para Ringover" width="820">

</div>

---

## Índice

1. [Por qué existe](#-por-qué-existe)
2. [Qué hace](#-qué-hace)
3. [Las 9 métricas](#-las-9-métricas)
4. [La IA: servidor MCP](#-la-ia-servidor-mcp)
5. [Selección de comerciales](#-selección-de-comerciales)
6. [Análisis de cada llamada con IA](#️-análisis-de-cada-llamada-con-ia)
7. [API para el CRM](#-api-para-el-crm)
8. [Arquitectura](#️-arquitectura)
9. [Sincronización con Ringover](#-sincronización-con-ringover)
10. [Acceso, seguridad y privacidad](#-acceso-seguridad-y-privacidad)
11. [Landing pública, SEO y AIO](#-landing-pública-seo-y-aio)
12. [Arranque en local](#-arranque-en-local)
13. [Configuración](#️-configuración)
14. [Despliegue](#-despliegue)
15. [Tests](#-tests)
16. [API HTTP](#️-api-http)
17. [Estructura del proyecto](#️-estructura-del-proyecto)

---

## 💥 Por qué existe

Ringover registra cada llamada, pero no responde a lo que un jefe de equipo se pregunta cada mañana:

- ¿**Cuánto ha llamado** hoy cada comercial, y cuánto **ha hablado** de verdad?
- ¿Cuántas llamadas fueron a **leads nuevos** y cuántas a **seguimientos**?
- ¿Quién lleva **45 minutos conectado sin llamar**? ¿Quién está **por debajo de su propia media**?
- ¿Qué **leads calientes** tuvieron una buena primera conversación y **nadie ha vuelto a llamar**?
- ¿A qué **hora contesta** más la gente?

**Ringover 4Geeks** lo responde de un vistazo en el panel, y en una frase a la IA. Todo es de **solo lectura**: no toca nada en Ringover.

> ### 🔥 Lo que ve un jefe de equipo
> *«Hoy, hasta las 12:40, el equipo lleva **142 llamadas** (98 nuevas) y **5 h 54 min** de conversación. **10** pasaron de 15 minutos; 6 de ellas fueron primeras conversaciones.»*
>
> Y debajo: Diego lleva 45 min conectado sin llamar 🟠 · Carla, un 40 % por debajo de su media de los jueves 🔴 · **47 leads calientes** sin seguimiento.
>
> *Las cifras de este ejemplo son de la demo.*

---

## ✨ Qué hace

| | Función | Qué te da |
|---|---|---|
| 📊 | **Resumen** | Las 9 métricas del día o de cualquier rango, comparadas con el mismo tramo anterior (hoy, **hasta la misma hora**), tabla por comercial, evolución, ritmo por hora y duración de las conversaciones |
| 🕒 | **Jornada** | La línea de tiempo del día de cada comercial: cuándo estuvo conectado, en «no molestar» y cada llamada en su hora real |
| 🔎 | **Llamadas** | Listado con filtros (nuevas, contestadas, duración, teléfono, **fuente del lead**), ordenable por fecha o por fuente, y el historial completo de cada número |
| 🎧 | **Escuchar las llamadas** | Reproductor dentro de la app (barra fija, ±10 s, velocidad hasta 2×) que lee el audio directamente de Ringover |
| 🎯 | **Fuente del lead** | Google Ads, Meta, TikTok, SEO… de cada llamada, cruzando el teléfono con los UTM del deal en el CRM; la ficha de cada número muestra su campaña, curso y cómo acabó |
| 📈 | **Calidad por fuente** | De los leads que entraron en el periodo: contactados, conversaciones de 5 min, tiempo hasta la primera llamada, ofertas, ventas, conversión, facturación, datos falsos, «no contesta», motivos de pérdida y nota de la IA |
| 👥 | **Selección de comerciales** | Elige a varios y **todo** el panel pasa a ser solo de ellos. Viaja en la URL y se recuerda |
| 🚨 | **Señales** | Cada comercial comparado con **su propia media**: menos llamadas de lo habitual, poco tiempo hablando, conectado sin llamar, buenas primeras conversaciones |
| 🎙️ | **Análisis con IA de cada llamada** | La IA lee la transcripción que ya hace Ringover (quién habla y en qué minuto) y devuelve un JSON con la duración, las objeciones del estudiante, el discurso del comercial, una nota de 0 a 10 con desglose y los temas normalizados |
| 🏆 | **Copa en las ventas** | La última llamada contestada a quien acabó comprando (deal ganado en el CRM, con fecha de venta) antes de la venta o ese mismo día lleva una copa en «Resultado» (Llamadas) y en «Interés» (Análisis), con la fecha y el importe; el filtro «Con venta» deja solo esas |
| 🧠 | **IA por MCP** | 19 herramientas y 6 informes listos para Claude, ChatGPT y Cursor, con conector OAuth, tokens personales, registro y consumo |
| 🔌 | **API para el CRM** | `GET` con token para que el CRM se traiga el análisis de cada llamada: por día, por contacto o solo lo nuevo |
| 👤 | **Usuarios** | Acceso con Google Workspace o 4Geeks Center y una lista que gestionan los admins |
| 🌐 | **Landing** | Página de producto prerenderizada, con SEO/AIO, formulario de acceso y textos legales |
| 🌓 | **Diseño** | Tema claro y oscuro, responsive de 320 px a escritorio y gráficos propios con paleta validada para daltonismo |

---

## 📊 Las 9 métricas

Las definiciones viven en **un solo sitio**, [`src/shared/metrics.ts`](src/shared/metrics.ts), y las usan igual el panel, la API y el MCP. Los días se cuentan en **hora de Madrid**.

| Grupo | Métrica | Cómo se calcula |
|---|---|---|
| Volumen | **Llamadas** | Todas las del comercial: salientes y entrantes, contestadas o no |
| | **Nuevas** | A un número con el que **el equipo** aún no había hablado: incluye los intentos sin respuesta y la primera conversación |
| | **Antiguas** | A números con los que ya se había hablado (seguimientos) |
| Tiempo | **Tiempo en llamada** | Conversación real (`incall_duration`) de las contestadas |
| | **Tiempo al teléfono** | Duración total: tono, espera y conversación (`total_duration`) |
| | **Tiempo conectado** | Tiempo con Ringover abierto. La API no lo guarda: la app lo mide cada minuto |
| Calidad | **+15 min** | Contestadas con 15 minutos o más de conversación |
| | **−5 min** | Contestadas con menos de 5 minutos (las no contestadas no cuentan) |
| | **Nuevas +15 min** | Primeras conversaciones de 15 minutos o más |

**Reglas que se cumplen siempre**

- Una llamada es «contestada» solo si hubo conversación (más de 0 s).
- Los números se casan por sus **últimos 9 dígitos**, y las llamadas internas (extensiones) no cuentan.
- **Comparaciones justas:** un día se compara con el mismo día de la semana anterior y, si es hoy, **hasta la misma hora**. Un mes en curso, con el mismo tramo del mes anterior. El resto, con el bloque anterior de la misma longitud.
- Filtrar por comerciales **no cambia** qué llamadas son nuevas: eso siempre se decide respecto a todo el equipo.

---

## 🧠 La IA: servidor MCP

Un servidor **MCP** (Streamable HTTP) en `/mcp` para preguntarle a la IA por las llamadas en lenguaje natural. Es de solo lectura, con los permisos de cada persona y cada consulta registrada.

```mermaid
flowchart LR
  U["🧑 Tú<br/>«¿cómo van Lucía, Diego y Carla esta semana?»"] --> IA["🤖 Claude · ChatGPT · Cursor"]
  IA -->|"MCP · OAuth 2.1 o token personal"| M["🧠 /mcp<br/>19 herramientas · 6 prompts"]
  M --> Q["📐 Mismas consultas<br/>que el panel"]
  Q --> DB[("SQLite")]
  M --> L["📒 Registro y consumo<br/>por persona y token"]
  M -->|"cifras, comparaciones<br/>y desglose"| IA
```

### Conectarla

| Cliente | Cómo |
|---|---|
| **claude.ai** (web, escritorio y móvil) | Ajustes → Conectores → *Añadir conector personalizado* → URL `https://<tu-dominio>/mcp` → entras con tu cuenta y pulsas **Permitir**. Sin tokens |
| **ChatGPT** | Ajustes → Conectores → Crear, con la misma URL |
| **Claude Code** | `claude mcp add --transport http --scope user ringover https://<tu-dominio>/mcp` y después `/mcp` para iniciar sesión |
| **Cursor y otros** | Token personal desde el panel (IA → Tokens) en la cabecera `Authorization: Bearer …` |

La pantalla **IA** del panel tiene las cuatro pestañas (Conectar, Tokens, Actividad, Consumo) con los pasos, los comandos listos para copiar y el catálogo en vivo de herramientas.

### Herramientas

| Herramienta | Qué hace | 👥 Grupo |
|---|---|:-:|
| `resumen` | Las 9 métricas de un día o rango, con comparación y desglose por comercial | ✓ |
| `evolucion` | Serie por día, semana o mes (hasta 400 días) | ✓ |
| `comparar` | Dos periodos cualesquiera, frente a frente | ✓ |
| `ranking` | Comerciales ordenados por cualquier métrica | ✓ |
| `llamadas` | Listado con filtros: tipo, resultado, duración y teléfono | ✓ |
| `historial_numero` | Todas las llamadas con un teléfono y su primera conversación | |
| `jornada` | El día de un comercial: tramos conectado y huecos de 30 min sin llamar | |
| `estado_ahora` | Quién está conectado, en llamada o en «no molestar» | ✓ |
| `comerciales` | Lista de comerciales | |
| `definiciones` | Cómo se calcula cada métrica y lo frescos que están los datos | |
| `alertas` | Señales del día: cada comercial frente a su propia media | ✓ |
| `seguimientos_pendientes` | Leads con una buena primera conversación que nadie ha vuelto a llamar | ✓ |
| `mejores_horas` | Tasa de contacto por día de la semana y hora | ✓ |
| `comparar_comerciales` | Varios comerciales lado a lado, con ratios | ✓ |
| `informe` | Informe diario o semanal en Markdown, listo para Slack o un email | ✓ |
| `analisis_llamadas` | 🎙️ El JSON de cada llamada analizada por la IA, con filtros por nota, tema u objeción | ✓ |
| `objeciones_y_temas` | 🎙️ Lo agregado: objeciones más frecuentes con ejemplos, temas, notas por fase y por comercial | ✓ |
| `calidad_por_fuente` | 📈 Calidad de los leads por fuente: contacto, oferta, ventas, conversión, facturación, pérdidas y nota de la IA | ✓ |
| `escuchar_llamada` | 🎧 Responde a una pregunta sobre una llamada («¿le dio el precio?») o da su transcripción de Ringover con quién habla y en qué minuto; con el enlace para oírla en el panel | |

**Prompts** (aparecen como comandos en Claude): `/informe_diario`, `/informe_semanal`, `/revisar_comercial`, `/revisar_grupo`, `/coaching_llamadas` y `/seguimientos`.

**Pensado para que la IA no se equivoque**

- **Atajos de fecha** (`hoy`, `ayer`, `esta_semana`, `semana_pasada`, `este_mes`, `mes_pasado`, `ultimos_7_dias`, `ultimos_30_dias`): la IA no calcula fechas a mano. Además, las instrucciones del servidor le dicen qué día es hoy.
- **Cifras crudas y legibles** a la vez (`tiempo_en_llamada_s` y `"5 h 54 min"`) en JSON compacto, que ahorra en torno a un 30 % de contexto.
- **Errores que se corrigen solos:** fechas imposibles, rangos al revés o un comercial que no existe devuelven un mensaje claro que nombra el problema.

### Seguridad del MCP

- **OAuth 2.1** propio para los conectores (RFC 9728, 8414 y 7591): PKCE S256, consentimiento con la sesión del panel y *refresh tokens* que rotan. Si se reutiliza un refresh token, se revoca toda la conexión.
- **Tokens personales** `rgo_p_…`: se guardan como hash SHA-256, se ven una sola vez y caducan a los 30, 90 o 365 días, o nunca.
- **Límites por token:** 60 consultas por minuto y 2.000 al día (configurables).
- **Registro** de cada llamada (herramienta, argumentos, latencia, tamaño y resultado) durante 180 días, con pantallas de Actividad y Consumo.

---

## 👥 Selección de comerciales

Para mirar a **varios comerciales a la vez**, en el panel y en la IA.

- **En el panel:** el botón **«Todo el equipo»**, junto a las fechas, abre un buscador con casillas (sin tildes: «lucia» encuentra a Lucía). Primero salen los activos y aparte los que no llaman. Cifras, comparación, tabla, gráficos y «Ahora mismo» pasan a ser solo de ellos.
- **En la URL:** `?comerciales=101,103` (el `0` son las llamadas sin asignar). Se comparte con un enlace, se mantiene al cambiar de pantalla y el navegador recuerda la última selección.
- **En la IA:** el parámetro `comerciales` admite nombres, emails o ids en las 13 herramientas marcadas con 👥, y el prompt `/revisar_grupo` analiza un grupo de una vez. Si un nombre no existe, el error dice cuál.

---

## 🎙️ Análisis de cada llamada con IA

**Ringover ya transcribe las llamadas** (canal por canal: comercial y cliente, con el segundo de cada frase). Cada 15 minutos la app trae las transcripciones nuevas (la primera vez, las de 90 días) y **todas las llamadas contestadas que la tienen, también las cortas** (buzón, «ahora no puedo»…), se analizan solas: un modelo de IA **lee el texto** y devuelve un JSON validado con este esquema:

```jsonc
{
  "version": 1,
  "llamada": { "id": 7731, "fecha": "2026-10-20T10:12:05+02:00", "comercial": "Lucía Martín", "comercial_id": 101,
               "contacto": "+34 600 11 12 22", "contacto_numero": "34600111222", "call_id": "…", "sentido": "saliente", "nueva": true },
  "duracion": { "conversacion_s": 512, "conversacion": "8 min 32 s", "total_s": 540 },
  "conversacion_real": true,
  "resumen": "Interesada en el bootcamp de datos; le preocupa el precio.",
  "interes_estudiante": "alto",
  "objeciones": [
    { "categoria": "precio", "detalle": "Le parece caro", "cita": "es mucho dinero para mí ahora",
      "respuesta_vendedor": "Explicó la financiación a 12 meses", "resuelta": true }
  ],
  "discurso_vendedor": {
    "resumen": "Preguntó por su situación y presentó el programa con casos reales.",
    "argumentos": ["empleabilidad", "mentoría 1:1"],
    "fases": ["apertura", "descubrimiento", "presentacion", "cierre"],
    "siguiente_paso": "Enviar el plan de pagos y llamar el jueves",
    "puntos_fuertes": ["Buenas preguntas abiertas"], "a_mejorar": ["Cerrar con fecha concreta"]
  },
  "calificacion": { "nota": 7.5, "apertura": 8, "descubrimiento": 7, "presentacion": 8,
                    "manejo_objeciones": 7, "cierre": 6, "justificacion": "Buena conversación, cierre algo débil." },
  "temas": ["financiación", "salidas profesionales", "horarios del bootcamp"],
  "analisis": { "modelo": "google/gemini-3.5-flash-lite", "fecha": "…", "coste_usd": 0.011 }
}
```

```mermaid
flowchart LR
  RO["☎️ Ringover<br/>transcripción por canal"] -->|"cada 15 min"| T["📝 Comercial / Cliente<br/>con su minuto"]
  T --> AI["🤖 Modelo de texto<br/>vía OpenRouter"]
  AI -->|"JSON estricto + Zod"| N["🏷️ Normalización<br/>temas y objeciones"]
  N --> DB[("SQLite")]
  DB --> P["📊 Panel · Análisis"] & M["🧠 MCP"] & API["🔌 API del CRM"]
```

- **Una sola petición por llamada, con texto:** la transcripción ya la hace Ringover (incluida en su licencia), así que la IA solo lee. El comercial se reconoce por canal (en las salientes va en el 1 y en las entrantes en el 0) y, si el texto deja claro quién se presenta como de 4Geeks, manda eso. Con `ANALYSIS_SOURCE=audio` se vuelve a escuchar la grabación (las de más de ~25 minutos se trocean por fotogramas MP3).
- **Barato:** leyendo texto con Gemini 3.5 Flash Lite sale a décimas de céntimo por llamada (unos pocos dólares al mes para todo el equipo). Hay topes diarios de llamadas y de gasto (`ANALYSIS_MAX_PER_DAY`, `ANALYSIS_MAX_USD_PER_DAY`), y un modelo de reserva si el primero falla.
- **Privado:** solo se usan proveedores que **no conservan los datos ni entrenan con ellos** (`data_collection: deny`); las transcripciones se guardan 90 días y la grabación no se guarda; las citas no llevan teléfonos, emails ni datos de pago.
- **Normalizado para comparar:** las objeciones van en 14 categorías fijas (precio, financiación, falta de tiempo, nivel previo, encontrar trabajo, lo tiene que consultar…) y los temas pasan por un **catálogo que la IA reutiliza** (minúsculas, sin tildes en la clave y singular = plural), así que «Financiaciones» y «financiación» cuentan como el mismo tema.
- **La misma rúbrica para todas:** nota de 0 a 10 por fase (apertura, detección de necesidades, presentación, manejo de objeciones y cierre) y una global. Sin conversación real (buzón, número equivocado), no hay nota.
- **Resiliente:** reintentos con espera, cortacircuitos, corrección automática si el JSON no cumple el esquema y hasta 3 intentos por llamada.

En el panel, **Análisis** reúne la nota media y por fase, las objeciones más frecuentes (y cuántas se resolvieron), los temas, la nota por comercial y la lista de llamadas con su análisis completo y su JSON, que se puede **descargar** por día o periodo. En **Llamadas** y en la ficha de cada comercial, la nota de la IA abre el análisis de esa llamada.

### 🎧 Escuchar las llamadas

- **En la app:** cada llamada con grabación tiene ▶. Suena en una barra fija abajo que sigue mientras cambias de pantalla, con ±10 s, barra para saltar a cualquier minuto y velocidad hasta 2×. El audio va **directo del CDN de Ringover al navegador**: el servidor no lo descarga ni lo guarda. Ringover conserva las grabaciones unos 12 meses.
- **Por MCP:** las llamadas traen un enlace `escuchar` que abre esa llamada en el reproductor del panel, y la herramienta `escuchar_llamada` contesta preguntas leyendo la **transcripción de Ringover** (o la devuelve tal cual, sin coste). Si una llamada no la tiene, la IA escucha la grabación. En la ficha de análisis de cada llamada, el apartado «Transcripción» la enseña con quién habla y en qué minuto.

### 🎯 Fuente del lead

El origen de cada contacto sale **directamente del CRM (ActiveCampaign)**, en solo lectura: la primera vez se bajan los deals del pipeline de España y sus contactos; después, cada 10 minutos, solo lo que cambió (y una vez por semana todo, para limpiar). Los campos se buscan por su nombre (`utm_source`, `utm_medium`…), no por un id fijo, y de la URL de llegada solo se guarda dónde se vio el anuncio. Va despacio a propósito (2,5 peticiones/s como mucho) para no comerse el límite de la cuenta, que comparte el Center. Sin credenciales del CRM, se lee de la base de **4Geeks Center** (cada 15 minutos). Cada llamada se cruza con su deal por los últimos 9 dígitos del teléfono. Los canales son **los mismos que en los paneles del Center** (Google Ads, Meta Ads, TikTok Ads, LinkedIn Ads, Bing Ads, IA · ChatGPT / Perplexity / Gemini / Claude / Copilot…, social orgánico por red, YouTube, Google My Business, eventos, referral y SEO), así que las cifras cuadran con él. Con una excepción a propósito: **YouTube**, que el Center no separa. Un lead de Google Ads va a **YouTube Ads** si el anuncio se mostró en YouTube (la red y el sitio que Google Ads deja en la URL de llegada) o si la campaña es de vídeo; y uno con origen o `utm_source` de YouTube, a **YouTube orgánico**. Lo que el Center cuenta como SEO **sin ninguna pista** (sin origen o con uno que no reconoce) va como **«Probable SEO / GEO»**: el CRM no distingue buscadores, respuestas de IA, tráfico directo ni boca a boca. Se prefiere el deal con origen claro (una importación masiva no tapa la fuente real) y las **importaciones en bloque** van aparte, fuera de los totales: los días con más de 200 deals nuevos para contactos que ya existían (como la reimportación de 13.000 deals del 16-oct-2026; un día normal hay 3) o, en la hoja, con más de 1.000 altas sin origen. Si el Center no responde, se quedan los últimos datos buenos. Sin acceso al Center, se puede usar la hoja S2L del CRM como respaldo.

### 📈 Calidad por fuente

La pantalla **Fuentes** compara las fuentes con los leads que **entraron en el CRM en el periodo** (una cohorte, por defecto 30 días) y lo que pasó con ellos: cuántos se llamaron y se contactaron, cuántos tuvieron una conversación de 5 minutos o más, la mediana de tiempo hasta la primera llamada, cuántos recibieron oferta, ventas, conversión y facturación, cuántos se perdieron por datos falsos o por no contestar, el motivo de pérdida más frecuente y lo que dijo la IA (nota media y objeción principal). Debajo de cada fuente sale su **desglose por campaña** con las mismas columnas (con el nombre de la campaña en el Center o su id) y, en lo que no es de pago, por el origen que trae el Center (bio de Instagram, formulario de la web…), que es lo que deja ver qué hay dentro de «Probable SEO / GEO»; cada campaña enlaza a sus llamadas. La tabla cabe entera en un portátil, sin desplazar a los lados. En **Llamadas** (y en **Análisis**) la campaña sale debajo de la fuente, y al elegir una fuente aparece un segundo filtro con sus campañas. Otro filtro, **«Origen en el CRM»**, filtra por `utm_source / utm_medium` tal cual los guarda ActiveCampaign, y la ficha del número lo enseña. Respeta la selección de comerciales. Avisa si el CRM lleva días sin datos nuevos.

---

## 🔌 API para el CRM

`GET` de solo lectura con un **token personal** (panel → IA → Tokens) en la cabecera `Authorization: Bearer …`. Usa los mismos límites y queda en el mismo registro que el MCP.

| Petición | Devuelve |
|---|---|
| `GET /api/v1/analisis?fecha=2026-10-20` | El JSON de cada llamada analizada del día (o `desde` y `hasta`) y cuántas faltan por analizar |
| `GET /api/v1/analisis?actualizado_desde=2026-10-20T00:00:00Z` | **Solo lo nuevo** desde ese momento, en orden. La respuesta trae `siguiente`: mándalo en la próxima petición |
| `GET /api/v1/analisis/numero/34600111222` | Todas las llamadas analizadas con un contacto (cualquier formato de teléfono) |
| `GET /api/v1/analisis/{id}` | Una llamada |
| `GET /api/v1/analisis/resumen?desde=…&hasta=…` | Objeciones, temas y notas agregados de un periodo |
| `GET /api/v1/fuentes?desde=…&hasta=…` | Calidad de los leads por fuente (cohorte del periodo; por defecto, 30 días) |
| `GET /api/v1/comerciales` | Los comerciales, con id, nombre y si están activos |

Filtros: `comerciales` (nombres, emails o ids separados por comas), `nota_min`, `nota_max`, `tema`, `objecion` y `limite` (hasta 1000).

```bash
curl -H "Authorization: Bearer $TOKEN" "https://ringover.duckdns.org/api/v1/analisis?actualizado_desde=2026-10-20T00:00:00Z"
```

---

## 🏗️ Arquitectura

Una sola aplicación de **TypeScript**: un servidor **Hono** sirve la API, el MCP, el OAuth y el panel **React** compilado, sobre una base **SQLite** en un único fichero.

```mermaid
flowchart LR
  subgraph Fuentes
    RO["☎️ Ringover API v2<br/>llamadas · usuarios · presencia"]
    GG["🔑 Google Workspace<br/>OIDC"]
    CT["🏢 4Geeks Center<br/>login y permisos"]
  end

  subgraph App["Ringover 4Geeks · Node 22"]
    CLI["Cliente Ringover<br/>2 req/s · reintentos · cortacircuitos"]
    SYN["Sincronización<br/>llamadas · presencia · histórico"]
    DB[("SQLite WAL<br/>node:sqlite")]
    QRY["Consultas<br/>métricas · señales · seguimientos"]
    API["API del panel<br/>/api/*"]
    MCP["Servidor MCP<br/>/mcp + OAuth 2.1"]
    WEB["Panel React<br/>+ landing prerenderizada"]
  end

  subgraph Personas
    EQ["🧑‍💼 Equipo<br/>navegador"]
    IA["🤖 Claude · ChatGPT · Cursor"]
  end

  RO --> CLI --> SYN --> DB --> QRY
  QRY --> API & MCP
  GG & CT -.->|sesión| API
  API --> WEB --> EQ
  MCP <--> IA
```

**Decisiones de diseño**

- **Una sola fuente de verdad.** Las definiciones de métricas, días y comparaciones están en `src/shared/` y las usan igual el servidor, el panel y el MCP. La batería de aceptación comprueba que todas las herramientas dan las mismas cifras.
- **SQLite con WAL** (`node:sqlite`, sin dependencias nativas): un fichero, migraciones versionadas y consultas en milisegundos.
- **Un cliente de Ringover resiliente:** cola a 2 peticiones por segundo, timeout, reintentos con espera exponencial y aleatoria, respeto de `Retry-After` y un cortacircuitos que pausa las llamadas a la API si falla varias veces seguidas.
- **«Nueva» se recalcula de forma incremental:** solo para los números que han cambiado, y respetando el histórico anterior importado.
- **Validación en todos los límites** con Zod: variables de entorno, respuestas de Ringover, peticiones de la API y argumentos del MCP.
- **Sin librerías de gráficos ni de rutas:** SVG propios y un router mínimo, para que el panel cargue rápido.

---

## 🔄 Sincronización con Ringover

| Tarea | Frecuencia |
|---|---|
| Llamadas | Cada **3 minutos** de 7 a 22 h (hora de Madrid) y cada 30 minutos fuera de ese horario. También a mano, con el botón ↻ del panel |
| Repaso de los últimos días | Cada noche a las 3 h, porque estados y grabaciones cambian después de la llamada |
| Presencia (conectado, en llamada, «no molestar») | Cada **minuto**. Ringover no guarda el histórico, así que lo mide la app |
| Usuarios | Cada 6 horas |
| Histórico | Al arrancar, hacia atrás en ventanas de 14 días hasta el límite de Ringover (unos 12 meses). Si se corta, retoma donde lo dejó |

Para medir el tiempo conectado, la clave de la API necesita el permiso **Monitoring**. Si falta, el panel lo avisa.

---

## 🔐 Acceso, seguridad y privacidad

| Tema | Cómo |
|---|---|
| **Entrar** | Con **Google Workspace** (OIDC con código, PKCE y nonce; solo el dominio permitido y la lista de acceso) o con la cuenta de **4Geeks Center** (mismos permisos que allí) |
| **Quién entra** | Admins fijos por configuración, más una lista que los admins gestionan en **/usuarios**. Quitar a alguien cierra sus sesiones y revoca sus tokens |
| **Sesiones** | Cookie `HttpOnly` y `Secure`, revisadas cada 5 minutos. La app **no guarda contraseñas** |
| **Escritura** | Ninguna: ni el panel ni la IA pueden cambiar nada en Ringover |
| **Cabeceras** | Cabeceras de seguridad, comprobación de origen en cada `POST`, límite de intentos de login y `noindex` en todo lo privado |
| **Secretos** | Solo en el `.env` del servidor. Ni claves ni emails reales en el repositorio |
| **LOPD y cookies** | Aviso legal, privacidad (RGPD y LOPDGDD) y cookies. Solo hay cookies técnicas, sin analítica ni publicidad. Las solicitudes guardan la versión de la política aceptada y se borran solas a los 2 años |

---

## 🌐 Landing pública, SEO y AIO

Quien entra sin sesión ve una **página de producto** para cualquier equipo que use Ringover. Quien tiene sesión ve su panel en la misma URL.

- **Prerenderizada en el servidor** (`renderToString`): Google y los rastreadores de IA (GPTBot, ClaudeBot, PerplexityBot…) leen el contenido completo sin ejecutar JavaScript.
- **Datos estructurados** JSON-LD (`Organization`, `WebSite`, `SoftwareApplication` y `FAQPage`), Open Graph, `canonical`, `robots.txt` que admite a los bots de IA, `sitemap.xml` y **`llms.txt`**, todo generado desde los mismos textos de la página.
- **Formulario de acceso** con validación, campo trampa y límite por IP. Avisa por email con Brevo, y la solicitud se guarda siempre (los admins la ven en /usuarios).
- **Responsive de verdad:** una prueba E2E falla si algo se sale de la pantalla a 320, 375, 768, 1024 o 1280 px.

---

## ⚡ Arranque en local

Requisitos: **Node 22** (ver `.nvmrc`).

```bash
npm install
```

```bash
node --import tsx scripts/seed-demo.ts
```

```bash
npm run dev
```

`seed-demo.ts` crea `data/demo.db` con un mes de llamadas, presencia y uso del MCP de un equipo ficticio. `npm run dev` arranca tres procesos: un **4Geeks Center y un Google simulados**, la **API** y el **panel** en http://localhost:5173.

Para entrar, usa `demo@4geeks.test` con la contraseña `demo`, o pulsa «Continuar con Google» (el Google simulado entra como el admin de la demo).

---

## ⚙️ Configuración

Todas las variables se validan al arrancar con Zod ([`src/server/config.ts`](src/server/config.ts)). La plantilla está en [`.env.example`](.env.example).

| Grupo | Variables |
|---|---|
| App | `PORT`, `HOST`, `DB_PATH`, `STATIC_DIR`, `PUBLIC_URL`, `COOKIE_SECURE`, `SYNC_ENABLED` |
| Ringover | `RINGOVER_API_KEY`, `RINGOVER_BASE_URL` |
| 4Geeks Center | `CENTER_URL`, `CENTER_PUBLIC_URL`, `CENTER_CALLS_SLUG`, `SSO_CLIENT_ID` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_DOMAIN` |
| Acceso | `ADMIN_EMAILS` |
| MCP | `MCP_TOKEN` (token heredado de configuración), `MCP_RATE_PER_MIN`, `MCP_RATE_PER_DAY` |
| Formulario | `BREVO_API_KEY`, `LEADS_TO`, `LEADS_FROM`, `LEADS_FROM_NAME` |
| Origen del lead | `AC_API_URL`, `AC_API_KEY`, `CRM_SYNC_MIN` (el CRM, solo lectura) · `CENTER_DB_URL` (base del Center, usuario de solo lectura: nombres de campañas, o el origen si no hay CRM), `CENTER_SYNC_MIN` · respaldo: `S2L_SHEET_ID`, `S2L_SHEET_TAB` (todo solo en el `.env` del servidor) |
| Análisis con IA | `OPENROUTER_API_KEY` (sin ella, desactivado), `ANALYSIS_MODELS`, `ANALYSIS_SOURCE` (`transcripcion` o `audio`), `ANALYSIS_MIN_S`, `TRANSCRIPTS_BACKFILL_DAYS`, `ANALYSIS_MAX_PER_DAY`, `ANALYSIS_MAX_USD_PER_DAY`, `ANALYSIS_BACKFILL_DAYS` |

> Los emails reales (admins, destinatario y remitente del formulario) van **solo** en el `.env` del servidor. Sin `LEADS_TO`, las solicitudes se guardan igual, pero no se avisa por email.

---

## 🚀 Despliegue

```mermaid
flowchart LR
  MAC["💻 Mac<br/>deploy/deploy.sh"] -->|"check + build<br/>rsync · ssh"| H
  subgraph H["Servidor Hetzner"]
    NG["nginx<br/>HTTPS · certbot"] --> PM["PM2 · ringover<br/>Node 22 · 127.0.0.1:3020"]
    PM --> DB[("SQLite<br/>/opt/ringover/data")]
  end
  INT["🌍 Internet"] -->|"ringover.duckdns.org"| NG
```

```bash
deploy/deploy.sh
```

El script pasa `npm run check`, compila el panel (con la landing y las páginas legales prerenderizadas) y el servidor (esbuild), sube con `rsync`, instala dependencias, recarga PM2 y comprueba `/healthz`.

| Elemento | En el servidor |
|---|---|
| Código | `/opt/ringover` |
| Proceso | PM2 `ringover`, en `127.0.0.1:3020` (no expuesto) |
| Proxy | nginx con HTTPS |
| Base de datos | SQLite en `/opt/ringover/data` |
| Secretos | `/opt/ringover/.env` (permisos 600, fuera del repositorio) |

El primer despliegue se hace con `deploy/deploy.sh --primera`, que crea el `.env`, nginx y el proceso de PM2. `deploy/importar-clave.sh` trae la clave de Ringover sin que pase por el Mac.

---

## 🧪 Tests

```bash
npm run check
```

```bash
npm run test:e2e
```

| Capa | Qué cubre |
|---|---|
| **Unitarios** (Vitest, 150) | Métricas y reglas de «nueva», periodos y horario de verano, presencia, cliente de Ringover (límite, reintentos, cortacircuitos), señales, selección de comerciales, **análisis con IA** (troceo de MP3, esquema estricto, corrección del JSON, llamadas largas, reintentos, topes de gasto, temas normalizados), **API del CRM**, **origen de los leads** (canales del Center), login con Google y Center, sesiones, tokens, OAuth, formulario y LOPD |
| **Aceptación del MCP** (63 comprobaciones) | Con el cliente MCP oficial contra un servidor real: protocolo, las 19 herramientas, **coherencia entre herramientas** (el equipo es la suma de los comerciales y un grupo, la suma de sus miembros), validación, seguridad (401, CORS, OAuth) y rendimiento |
| **E2E** (Playwright, 63) | Escritorio y móvil: landing, login, panel, selección de comerciales, análisis con IA (página, panel lateral y descarga del JSON), fuente del lead (ordenar, filtrar y desglose por campaña), reproductor de grabaciones y enlaces «escuchar», IA y tokens, usuarios, páginas legales, aviso de cookies y «nada se sale de la pantalla» de 320 a 1280 px |

La batería de aceptación también corre contra producción:

```bash
node --import tsx scripts/mcp-acceptance.ts --url https://ringover.duckdns.org/mcp --token-file .env.mcp
```

Y `scripts/mcp-prueba-ia.sh` pone a **Claude real** a responder preguntas usando solo el MCP y muestra qué herramientas eligió.

`npm run check` pasa **Biome** (lint y formato), **TypeScript** estricto y Vitest. El despliegue no sale si algo falla.

---

## 🛣️ API HTTP

Con sesión del panel (cookie `rg_sid`):

| Área | Endpoints |
|---|---|
| Sesión | `GET /api/auth/options`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `/auth/google`, `/auth/center` |
| Datos | `GET /api/overview`, `GET /api/agents`, `GET /api/agents/:id`, `GET /api/calls`, `GET /api/numbers/:number`, `GET /api/live`, `POST /api/sync` |
| Análisis | `GET /api/analisis` (`&descargar=1` baja el JSON), `GET /api/analisis/resumen`, `GET /api/calls/:id/analisis` |
| CRM (token) | `GET /api/v1/analisis`, `/api/v1/analisis/{id}`, `/api/v1/analisis/numero/{teléfono}`, `/api/v1/analisis/resumen`, `/api/v1/comerciales` |
| IA | `GET /api/mcp/info`, `GET/POST /api/mcp/tokens`, `DELETE /api/mcp/tokens/:id`, `GET /api/mcp/log`, `GET /api/mcp/usage` |
| Admin | `GET/POST /api/users`, `PATCH/DELETE /api/users/:email`, `GET /api/admin/leads` |
| Público | `POST /api/leads`, `GET /healthz`, `/robots.txt`, `/sitemap.xml`, `/llms.txt` |
| MCP y OAuth | `/mcp`, `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `POST /oauth/register`, `/oauth/authorize`, `POST /oauth/token`, `POST /oauth/revoke` |

`/api/overview`, `/api/calls` y la mayoría de las herramientas del MCP aceptan un periodo (`from`/`to`) y una selección (`comerciales=101,103`).

---

## 🗂️ Estructura del proyecto

```text
src/
├── shared/            Métricas, fechas en hora de Madrid, formatos, tipos y datos legales (servidor + panel)
├── server/
│   ├── ringover/      Cliente de la API (límite, reintentos, cortacircuitos) y esquemas Zod
│   ├── sync/          Llamadas, presencia, histórico y programador
│   ├── queries/       Métricas, periodos y comparaciones, señales y seguimientos
│   ├── auth/          Google, 4Geeks Center, sesiones, usuarios y tokens
│   ├── analysis/      Análisis con IA: OpenRouter, troceo de MP3, esquema, instrucciones y temas
│   ├── mcp/           Servidor MCP, OAuth 2.1 y registro de uso
│   ├── leads.ts       Formulario de la landing (Brevo)
│   └── app.ts         Rutas HTTP (Hono)
└── web/
    ├── pages/         Resumen, Llamadas, Comercial, IA, Usuarios, Landing y legales
    ├── components/    Gráficos SVG, jornada, tabla del equipo, selector de comerciales…
    └── styles/        Tokens de diseño, panel y landing
scripts/               Demo, Center y Google simulados, prerender, aceptación del MCP
tests/                 unit · integration · e2e
deploy/                Despliegue, PM2, nginx e importación de la clave
```

---

<div align="center">

Un producto de **4Geeks Academy** · Hecho en Madrid

<sub>Ringover es una marca de su respectivo titular. Ringover 4Geeks es un producto independiente que usa la API pública de Ringover; no está afiliado ni respaldado por Ringover.</sub>

</div>
