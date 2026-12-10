<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/web/public/brand/ringover-4geeks-blanco.png">
  <img src="src/web/public/brand/ringover-4geeks-negro.png" alt="Ringover 4Geeks" width="300">
</picture>

# 📞 Ringover 4Geeks · Llamadas + IA

### Cada llamada cuenta. **Ahora, también se entiende.**

*El panel que le faltaba a Ringover: cuánto llama y habla cada comercial, quién se ha quedado sin seguimiento, **qué se dijo en cada llamada** (objeciones, discurso, nota y temas, con la transcripción), **de dónde vino cada lead** y **en qué llamada se cerró la venta**. Y todo, también, preguntándoselo a Claude, ChatGPT o Cursor, o desde el CRM.*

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

![Ringover](https://img.shields.io/badge/Ringover_API-v2_·_transcripciones-1EC28B)
![ActiveCampaign](https://img.shields.io/badge/CRM-ActiveCampaign-356AE6)
![Análisis IA](https://img.shields.io/badge/Análisis_IA-OpenRouter_·_Gemini_Flash_Lite-F97316)

![Vitest](https://img.shields.io/badge/Vitest-150_tests-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-63_E2E-2EAD33?logo=playwright&logoColor=white)
![MCP aceptación](https://img.shields.io/badge/Aceptación_MCP-63%2F63-22C55E)
![Biome](https://img.shields.io/badge/Biome-lint_+_format-60A5FA?logo=biome&logoColor=white)

**Solo lectura · Una sola base de datos · Las mismas cifras en el panel, la IA y el CRM**

### 🟢 EN PRODUCCIÓN → **https://ringover.duckdns.org**

<br/>

<img src="docs/capturas/resumen.png" alt="El resumen del día: llamadas, tiempo en llamada, calidad y comparación con la semana pasada" width="880">

<sub>Capturas con los datos ficticios de la demo.</sub>

</div>

---

## ⚡ En 30 segundos

1. **Lee** las llamadas, grabaciones, transcripciones y presencia de **Ringover**, y los deals de **ActiveCampaign** (el CRM): de dónde vino cada lead y quién compró.
2. **Entiende** cada llamada: una IA lee la transcripción y devuelve objeciones, discurso del comercial, nota de 0 a 10 y temas, por décimas de céntimo.
3. **Lo cuenta** donde haga falta: en el **panel**, a la **IA** (MCP para Claude, ChatGPT y Cursor) y al **CRM** (API con token).

```mermaid
flowchart LR
  subgraph Entra["Lo que ya tenéis"]
    RO["☎️ Ringover<br/>llamadas · grabaciones<br/>transcripciones · presencia"]
    AC["🗂️ ActiveCampaign<br/>deals · UTM · ventas"]
    CT["🏢 4Geeks Center<br/>nombres de campañas · login"]
  end
  subgraph App["Ringover 4Geeks"]
    DB[("SQLite<br/>una sola verdad")]
    AI["🤖 IA que lee<br/>cada transcripción"]
  end
  subgraph Sale["Lo que obtenéis"]
    P["📊 Panel"]
    M["🧠 IA por MCP"]
    API["🔌 API para el CRM"]
  end
  RO & AC & CT --> DB
  DB <--> AI
  DB --> P & M & API
```

---

## Índice

1. [Galería](#️-galería)
2. [Por qué existe](#-por-qué-existe)
3. [Qué hace](#-qué-hace)
4. [Pregúntale a la IA](#-pregúntale-a-la-ia)
5. [Las 10 métricas](#-las-10-métricas)
6. [Transcripción y análisis de cada llamada](#️-transcripción-y-análisis-de-cada-llamada)
7. [La copa: en qué llamada se vendió](#-la-copa-en-qué-llamada-se-vendió)
8. [🚨 Rellamadas olvidadas](#-rellamadas-olvidadas) · [📅 Citas agendadas y programa](#-citas-agendadas-y-programa-consultado)
9. [Origen del lead y calidad por fuente](#-origen-del-lead-y-calidad-por-fuente)
10. [El servidor MCP](#-el-servidor-mcp)
11. [API para el CRM](#-api-para-el-crm)
12. [Cuánto cuesta](#-cuánto-cuesta)
13. [De dónde sale cada dato](#-de-dónde-sale-cada-dato)
14. [Arquitectura](#️-arquitectura)
15. [Sincronización](#-sincronización)
16. [Acceso, seguridad y privacidad](#-acceso-seguridad-y-privacidad)
17. [Landing pública, SEO y AIO](#-landing-pública-seo-y-aio)
18. [Arranque en local](#-arranque-en-local)
19. [Configuración](#️-configuración)
20. [Despliegue](#-despliegue)
21. [Tests](#-tests)
22. [API HTTP](#️-api-http)
23. [Estructura del proyecto](#️-estructura-del-proyecto)

---

## 🖼️ Galería

<table>
  <tr>
    <td width="50%"><img src="docs/capturas/llamadas.png" alt="Llamadas con su fuente y campaña"><br/><b>Llamadas</b> · cada una con su fuente, su campaña, su nota de la IA y ▶ para escucharla</td>
    <td width="50%"><img src="docs/capturas/ficha-analisis.png" alt="Ficha de análisis con objeciones, discurso y transcripción"><br/><b>Ficha de la llamada</b> · objeciones con cita, discurso del comercial y la transcripción con quién habla</td>
  </tr>
  <tr>
    <td><img src="docs/capturas/analisis.png" alt="Análisis agregado: objeciones y temas"><br/><b>Análisis</b> · las objeciones más frecuentes (y cuántas se resolvieron) y los temas de los que se habla</td>
    <td><img src="docs/capturas/ventas.png" alt="Llamadas con venta marcadas con una copa"><br/><b>Ventas 🏆</b> · la llamada en la que se cerró cada venta, con fecha e importe</td>
  </tr>
  <tr>
    <td><img src="docs/capturas/fuentes.png" alt="Calidad por fuente y campaña"><br/><b>Fuentes</b> · calidad de los leads por fuente y por campaña: contacto, oferta, ventas, pérdidas</td>
    <td><img src="docs/capturas/ia.png" alt="Pantalla IA con conectores y tokens"><br/><b>IA</b> · conectar Claude o ChatGPT, tokens, actividad y consumo</td>
  </tr>
  <tr>
    <td><img src="docs/capturas/resumen-oscuro.png" alt="Resumen en tema oscuro"><br/><b>Tema oscuro</b> · todo el panel, con su paleta propia</td>
    <td align="center"><img src="docs/capturas/movil.png" alt="Resumen en el móvil" width="230"><br/><b>Móvil</b> · de 320 px a escritorio, sin desplazar a los lados</td>
  </tr>
</table>

---

## 💥 Por qué existe

Ringover registra cada llamada, pero no responde a lo que un jefe de equipo se pregunta cada mañana:

- ¿**Cuánto ha llamado** hoy cada comercial, y cuánto **ha hablado** de verdad?
- ¿Cuántas llamadas fueron a **leads nuevos** y cuántas a **seguimientos**?
- ¿Quién lleva **45 minutos conectado sin llamar**? ¿Quién está **por debajo de su propia media**?
- ¿Qué **leads calientes** tuvieron una buena primera conversación y **nadie ha vuelto a llamar**?
- ¿**Qué objeción** frena a los leads de Meta? ¿**Quién cierra** mejor? ¿**En qué llamada** se vendió?
- ¿Qué **campaña** trae leads que acaban comprando, y cuál solo trae «no contesta»?

**Ringover 4Geeks** lo responde de un vistazo en el panel, y en una frase a la IA. Todo es de **solo lectura**: no toca nada en Ringover ni en el CRM.

> ### 🔥 Lo que ve un jefe de equipo
> *«Hoy, hasta las 12:40, el equipo lleva **142 llamadas** (98 nuevas) y **5 h 54 min** de conversación. **10** pasaron de 15 minutos; 6 de ellas fueron primeras conversaciones.»*
>
> Y debajo: Diego lleva 45 min conectado sin llamar 🟠 · Carla, un 40 % por debajo de su media de los jueves 🔴 · **47 leads calientes** sin seguimiento · la objeción de la semana es **el precio** (8 de cada 10, resueltas) 🎙️
>
> *Las cifras de este ejemplo son de la demo.*

---

## ✨ Qué hace

| | Función | Qué te da |
|---|---|---|
| 📊 | **Resumen** | Las 10 métricas del día o de cualquier rango, comparadas con el mismo tramo anterior (hoy, **hasta la misma hora**), tabla por comercial, evolución, ritmo por hora y duración de las conversaciones |
| 🕒 | **Jornada** | La línea de tiempo del día de cada comercial: cuándo estuvo conectado, en «no molestar» y cada llamada en su hora real |
| 🔎 | **Llamadas** | Listado con filtros (nuevas, resultado, **con venta**, duración, teléfono, **fuente**, **campaña** y **origen en el CRM**), ordenable por fecha o por fuente, y el historial completo de cada número |
| 📝 | **Transcripciones** | La transcripción que ya hace Ringover, con quién habla (Comercial / Cliente) y en qué minuto, dentro de la ficha de cada llamada |
| 🎙️ | **Análisis con IA** | Cada llamada contestada, también las cortas: objeciones del estudiante, discurso del comercial, nota de 0 a 10 por fase y temas normalizados, en un JSON |
| 🏆 | **Copa en las ventas** | La última llamada contestada antes de cada venta (deal ganado en el CRM) lleva una copa, con fecha e importe |
| 🚨 | **Rellamadas olvidadas** | Quien pidió que le llamaran en otro momento y nadie lo hizo: aviso en la llamada, filtro, métrica por comercial, alerta y lista para el MCP |
| 📅 | **Citas y programa** | Si la llamada acabó con una cita agendada (otra llamada, videollamada o visita, con día) y por qué programa pregunta la persona: aviso, filtros, citas por comercial y por programa, y en el MCP |
| 🎧 | **Escuchar** | Reproductor dentro de la app (barra fija, ±10 s, hasta 2×) que lee el audio directamente de Ringover |
| 🎯 | **Origen del lead** | Google Ads, Meta, TikTok, YouTube, SEO, IAs… con los mismos canales que 4Geeks Center, campaña incluida |
| 📈 | **Calidad por fuente** | Por fuente y por campaña: contactados, conversaciones de 5 min, primera llamada, ofertas, ventas, facturación, datos falsos, «no contesta» y nota de la IA |
| 👥 | **Selección de comerciales** | Elige a varios y **todo** el panel pasa a ser solo de ellos. Viaja en la URL y se recuerda |
| 🚨 | **Señales** | Cada comercial frente a **su propia media**: menos llamadas, poco tiempo hablando, conectado sin llamar, buenas primeras conversaciones |
| 🧠 | **IA por MCP** | 20 herramientas y 6 informes listos para Claude, ChatGPT y Cursor, con conector OAuth, tokens personales, registro y consumo |
| 🔌 | **API para el CRM** | `GET` con token: el análisis y la transcripción de cada llamada, por día, por contacto o solo lo nuevo |
| 👤 | **Usuarios** | Acceso con Google Workspace o 4Geeks Center y una lista que gestionan los admins |
| 🌐 | **Landing** | Página de producto prerenderizada, con SEO/AIO, formulario de acceso y textos legales (RGPD) |
| 🌓 | **Diseño** | Tema claro y oscuro, responsive de 320 px a escritorio y gráficos propios con paleta validada para daltonismo |

---

## 💬 Pregúntale a la IA

Conecta el MCP a Claude o ChatGPT y pregunta en lenguaje natural. Debajo, la herramienta que elige la IA.

| Preguntas | Herramienta |
|---|---|
| «¿Cómo va el equipo hoy frente al martes pasado?» | `resumen` |
| «¿Quién está conectado ahora y quién lleva un rato sin llamar?» | `estado_ahora` · `alertas` |
| «Dame los leads con buena primera llamada que nadie ha vuelto a llamar» | `seguimientos_pendientes` |
| «¿Qué objeciones ponen más los leads de Meta este mes, con ejemplos?» | `objeciones_y_temas` |
| «¿En qué llamadas se vendió esta semana y qué dijo el comercial?» | `llamadas` (resultado `vendidas`) · `analisis_llamadas` |
| «¿Cuántas citas agendó cada comercial esta semana y de qué programa?» | `objeciones_y_temas` · `llamadas` (resultado `citas`) |
| «En la llamada de Lucía de las 13:30, ¿le dio el precio? ¿En qué minuto?» | `escuchar_llamada` |
| «¿Qué campaña de Google trae leads que de verdad compran?» | `calidad_por_fuente` (fuente `google_ads`) |
| «Compara a Lucía, Diego y Carla este mes, con ratios» | `comparar_comerciales` |
| «Hazme el informe semanal para Slack» | `informe` · `/informe_semanal` |

---

## 📊 Las 10 métricas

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
| | **Rellamadas olvidadas 🚨** | La persona pidió que se le llamara en otro momento (o el comercial quedó en llamarle), ese momento pasó hace más de 2 h y nadie le ha vuelto a llamar. Cuenta para quien hizo esa llamada, el día de esa llamada. Sale del análisis con IA |

**Reglas que se cumplen siempre**

- Una llamada es «contestada» solo si hubo conversación (más de 0 s).
- Los números se casan por sus **últimos 9 dígitos**, y las llamadas internas (extensiones) no cuentan.
- **Comparaciones justas:** un día se compara con el mismo día de la semana anterior y, si es hoy, **hasta la misma hora**. Un mes en curso, con el mismo tramo del mes anterior. El resto, con el bloque anterior de la misma longitud.
- Filtrar por comerciales **no cambia** qué llamadas son nuevas: eso siempre se decide respecto a todo el equipo.

---

## 🎙️ Transcripción y análisis de cada llamada

```mermaid
flowchart LR
  RO["☎️ Ringover<br/>transcripción por canal"] -->|"cada 15 min"| T["📝 Comercial / Cliente<br/>con su minuto"]
  T --> AI["🤖 Modelo de texto<br/>vía OpenRouter"]
  AI -->|"JSON estricto + Zod"| N["🏷️ Normalización<br/>temas y objeciones"]
  N --> DB[("SQLite")]
  DB --> P["📊 Panel"] & M["🧠 MCP"] & API["🔌 API del CRM"]
```

### 📝 La transcripción ya la hace Ringover

Ringover transcribe las llamadas canal por canal, con el segundo de cada frase. Cada 15 minutos la app trae las nuevas (la primera vez, las de 90 días) y las deja así:

```text
[0:01] Comercial: Hola, buenas, soy Marcos de 4Geeks Academy.
[0:04] Cliente: Hola, sí, dime.
[0:07] Comercial: Nos pediste información del programa de Ingeniería en IA. ¿Tienes un momento?
[0:12] Cliente: Sí, me interesa saber el precio y si se puede financiar.
```

**Quién habla:** en las salientes el comercial va en el canal 1 y en las entrantes en el 0. Si el texto deja claro quién se presenta como de 4Geeks («soy Marcos de 4Geeks»), manda eso.

### 🎙️ El análisis

**Todas las llamadas contestadas con transcripción se analizan solas, también las cortas** (buzón, «ahora no puedo», cuelgan). Así también se sabe qué pasa en ellas. Un modelo de IA **lee el texto** y devuelve un JSON validado con este esquema:

```jsonc
{
  "version": 1,
  "llamada": { "id": 7731, "fecha": "2026-10-20T10:12:05+02:00", "comercial": "Lucía Martín", "comercial_id": 101,
               "contacto": "+34 600 11 12 22", "contacto_numero": "34600111222", "call_id": "…", "sentido": "saliente", "nueva": true,
               "fuente": { "clave": "meta_ads", "nombre": "Meta Ads (FB/IG)", "campana": "4GA-ES-META-CONVERSION-FS" },
               "venta": { "fecha": "2026-10-22T10:00:00.000Z", "importe_eur": 4500 } },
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
  "programas": ["ds", "ai"],
  "cita": { "agendada": true, "tipo": "videollamada", "fecha": "2026-10-22", "hora": "18:00",
            "detalle": "Videollamada el jueves con su pareja", "momento": "2026-10-22T18:00:00+02:00" },
  "analisis": { "modelo": "google/gemini-3.5-flash-lite", "fecha": "…", "coste_usd": 0.002 }
}
```

- **Normalizado para comparar.** Las objeciones van en 14 categorías fijas: precio, financiación, falta de tiempo, nivel previo, encontrar trabajo, lo tiene que consultar… Los temas pasan por un **catálogo que la IA reutiliza** (minúsculas, sin tildes en la clave y singular = plural), así que «Financiaciones» y «financiación» cuentan como el mismo tema.
- **La misma rúbrica para todas.** Nota de 0 a 10 por fase (apertura, detección de necesidades, presentación, manejo de objeciones y cierre) y una global. Sin conversación real (buzón, número equivocado), no hay nota.
- **Privado.**
  - Solo proveedores que **no conservan los datos ni entrenan con ellos** (`data_collection: deny`).
  - Las transcripciones se guardan 90 días y las grabaciones no se guardan.
  - Las citas no llevan teléfonos, emails ni datos de pago.
- **Resiliente.**
  - Reintentos con espera y cortacircuitos.
  - Si el JSON no cumple el esquema, se pide una corrección.
  - Hasta 3 intentos por llamada.
  - Modelo de reserva si el primero falla.
  - Topes diarios de llamadas y de gasto.
- **Sin transcripción, con audio.** Con `ANALYSIS_SOURCE=audio`, la IA escucha la grabación. Las llamadas de más de ~25 minutos se trocean por fotogramas MP3, sin recodificar.

En el panel, **Análisis** reúne la nota media y por fase, las objeciones más frecuentes (y cuántas se resolvieron), los temas, la nota por comercial y la lista de llamadas con su análisis completo y su JSON. El JSON se puede **descargar** por día o periodo. En **Llamadas**, la nota de la IA abre la ficha de esa llamada, con su **transcripción**.

### 🎧 Escuchar las llamadas

- **En la app:**
  - Cada llamada con grabación tiene ▶.
  - Suena en una barra fija abajo, que sigue mientras cambias de pantalla, con ±10 s, salto a cualquier minuto y velocidad hasta 2×.
  - El audio va **directo del CDN de Ringover al navegador**: el servidor no lo descarga ni lo guarda.
- **Por MCP:**
  - Las llamadas traen un enlace `escuchar` que la abre en el reproductor del panel.
  - `escuchar_llamada` contesta preguntas **leyendo la transcripción**, con el minuto exacto, o la devuelve tal cual, sin coste.
  - 🔊 `audio_llamada` da el **MP3** de la llamada: entera, un trozo (`desde`/`hasta`, en segundos o `m:ss`, como los minutos de la transcripción) o **el momento en que se habla de algo** (`tema`):
    - Devuelve un enlace para **oírla** en el navegador y otro para **descargarla**, sin iniciar sesión.
    - **No hace falta ningún token nuevo.** El enlace se firma con el mismo acceso que hace la pregunta (OAuth de claude.ai o ChatGPT, token personal o el de configuración). Caduca a las **2 horas** y deja de valer en cuanto se revoca ese acceso o la persona pierde el permiso en /usuarios.
    - Con `tema` («la objeción del precio», «cuando agendan la cita»…) la IA busca ese momento en la transcripción y corta ese trozo; dice en una frase qué se dice y si el tema sale en otros momentos (hasta 3). La IA solo señala **líneas** de la transcripción numerada: los segundos salen de los minutos de esas líneas (2 s antes de la primera, hasta que empieza la siguiente a la última), así que el corte cae donde empieza una intervención y una línea inventada se descarta. Si la llamada no tiene transcripción, la IA la hace una vez y queda guardada. Sin clave de OpenRouter, pide `desde`/`hasta`.
    - Con `incluir_audio=true` el audio va también dentro de la respuesta (contenido `audio` de MCP, ~0,5 MB por minuto), **hasta 20 min por respuesta**. Claude Code lo guarda como un archivo MP3. Si lo pedido es más largo, va la primera parte y `siguiente_parte` dice desde dónde pedir la siguiente. El tope sale de Claude Code, que no lee respuestas de más de 16 MB, y el audio en base64 ocupa un 33 % más: probado el 10-dic, 20 min (9,2 MB) entran y 29 min (14 MB) no. El enlace no tiene tope. La IA no oye el audio; para saber qué se dijo está `escuchar_llamada`.
    - En Claude Code, Claude puede descargarlo con el enlace (`curl -o llamada.mp3 "<enlace>"`) y abrirlo o recortarlo en tu ordenador.
    - Por dentro, `/audio/<id>.mp3` comprueba la firma (HMAC con una clave que se crea sola y se guarda en la base) y lee el audio del CDN de Ringover. La llamada entera **pasa en streaming** sin guardarse, respetando los rangos de bytes del reproductor. Un trozo se recorta por fotogramas MP3 y se queda **5 minutos en memoria**. Cada escucha queda en el registro de actividad de /ia con su dueño.
    - Ojo: quien tenga el enlace puede oír la llamada hasta que caduque. Compártelo solo con quien deba oírla.

---

## 🏆 La copa: en qué llamada se vendió

La app ya lee los deals de **ActiveCampaign**. Cuando un contacto **compró**, la **última llamada contestada** con él antes de la venta (o ese mismo día) lleva una 🏆. Cuenta como venta un deal ganado con fecha de venta, el mismo criterio que 4Geeks Center.

- **Dónde:** en «Resultado» (Llamadas) y en «Interés» (Análisis). Al pasar el ratón: *«Vendida: compró el 27-nov · 4.500 €»*.
- **Si habló varias veces**, solo la última lleva la copa. Las llamadas de después de vender ya son de alumno y no la llevan.
- **Filtro «Con venta 🏆»** en Llamadas, y `resultado: "vendidas"` en el MCP. Cada llamada trae su `venta` (fecha e importe) en el MCP y en el JSON del análisis.

---

## 🚨 Rellamadas olvidadas

«Ahora no puedo, ¿me llamas por la tarde?» es un compromiso, no una objeción. La IA lo saca de cada llamada (`rellamada`: si lo pidió, cómo lo dijo y, si se puede, el día y la hora) y la app vigila que se cumpla.

- **Cuándo vence.** A la hora que dijo; si solo dijo el día, a las 19:00 de ese día; si no dijo nada, al día siguiente. Si no dijo el día y cae en fin de semana, el lunes.
- **Desde cuándo.** Solo cuentan las rellamadas pedidas desde el 28-nov-2026 a las 16:45 (`CALLBACK_ALERTS_SINCE`): las anteriores se ven en el análisis, pero no dan 🚨 ni suman en la métrica.
- **Cuándo es 🚨.** Pasaron **2 horas** desde que venció y nadie le ha vuelto a llamar. Cuenta cualquier llamada saliente al número (aunque no conteste y aunque sea de otro comercial) o una entrante contestada. Antes de vencer sale ⏰.
- **Dónde se ve.** 🚨 en la columna Resultado de Llamadas, en el historial del número y en la tabla de Análisis, con el texto completo al pasar el ratón; una franja roja en la ficha del análisis; filtros «Rellamada olvidada 🚨» y «Pidió que le llamaran».
- **Cuenta en las mediciones.** Es la métrica **Rellamadas olvidadas** (sube = malo) del Resumen, de la tabla por comercial y del MCP; en Análisis hay una tarjeta que lleva a esas llamadas y el número de cada comercial.
- **En el MCP.** `alertas` avisa por comercial (nivel alto); `seguimientos_pendientes` las pone las primeras, las más retrasadas arriba; `llamadas` filtra con `resultado: "olvidadas"`; el `informe` tiene su sección.
- **«No es buen momento»** queda solo para el momento vital (trabajo, dinero, prioridades). «Ahora no puedo hablar» ya no cuenta como objeción. Los análisis anteriores se rehacen solos con la regla nueva.

---

## 📅 Citas agendadas y programa consultado

Desde el 9-dic-2026 (versión 4 del análisis; la regla de la cita se endureció el 10-dic, versión 6), la IA saca de cada llamada dos cosas más:

- **`cita`**: si comercial y estudiante quedaron en una **próxima conversación con día** (otra llamada para resolver dudas o ver la propuesta, videollamada o asesoría, entrevista de admisión, visita…), de qué tipo, el día, la hora si se dijo y cómo quedaron. Solo cuenta si **el comercial llegó a presentar el programa** en esa llamada (fase «Presentación del programa»): así «ahora no puedo, llámame mañana a las 12» **no** es cita aunque diga día y hora, es solo una rellamada. Esa condición la pone el código, no la IA, porque la IA sola no lo distinguía bien. Tampoco cuentan «llámame luego», «esta tarde» sin hora o que el estudiante diga que escribirá él.
- **`programas`**: por qué programa pregunta la persona **en la llamada** (IA, Full Stack, Data Science, Ciberseguridad u otro), el principal primero. No es lo mismo que el «curso» del CRM, que es el del formulario por el que entró.

- **Dónde se ve.** 📅 en la columna Resultado de Llamadas, en el historial del número y en la tabla de Análisis; una franja en la ficha del análisis con el día y el detalle; el programa como etiqueta en la ficha y en la tabla.
- **Filtros.** «Con cita agendada 📅» y «Pregunta por…» en Llamadas; «Solo con cita» y programa en Análisis.
- **Cuentas.** En Análisis: tarjeta **Citas agendadas** (cuántas, % de las analizadas y por tipo), **Programas por los que preguntan** (llamadas y citas de cada uno; toca uno para filtrar) y 📅 por comercial.
- **En el MCP y la API.** `llamadas` con `resultado: "citas"` y `programa`; `analisis_llamadas` con `cita` y `programa`; `objeciones_y_temas` trae `citas` (con `con_dato`: cuántas llamadas del periodo ya tienen el dato) y `programas`. La API acepta `cita=1` y `programa=` en `/api/analisis` y `/api/v1/analisis`.
- **Reanálisis.** Las llamadas analizadas antes se rehacen solas (las más recientes primero). Con la versión 6 solo se rehacen las que tenían cita, porque la regla nueva solo puede quitarla. Si el reanálisis de una falla, se conserva el análisis anterior y se reintenta pasada media hora, como mucho 3 veces.

---

## 🎯 Origen del lead y calidad por fuente

### De dónde sale

- **ActiveCampaign, en solo lectura.**
  - La primera vez se bajan los deals del pipeline de España y sus contactos.
  - Después, cada 10 minutos, solo lo que cambió, y una vez por semana todo, para limpiar.
  - Va despacio a propósito (2,5 peticiones/s como mucho) para no comerse el límite de la cuenta.
- **Campos por nombre, no por id.** `utm_source`, `utm_medium`, `utm_campaign`… se buscan por su nombre. De la URL de llegada solo se guarda dónde se vio el anuncio, nunca la URL entera ni el `gclid`.
- **El cruce con las llamadas** se hace por los últimos 9 dígitos del teléfono.
- **Respaldo:** sin credenciales del CRM, se lee de la base de **4Geeks Center** (usuario de solo lectura) y, si tampoco hay, de la hoja S2L del CRM. Si la fuente falla, se quedan los últimos datos buenos.

### Los canales

Son **los mismos que en los paneles de 4Geeks Center**, así que las cifras cuadran con él:

| De pago | IAs | Social orgánico | Otros |
|---|---|---|---|
| Google Ads · Meta Ads · TikTok Ads · LinkedIn Ads · Bing Ads · **YouTube Ads** | ChatGPT · Perplexity · Gemini · Claude · Copilot · Grok · DeepSeek | TikTok · Instagram · Facebook · LinkedIn · Otros · **YouTube orgánico** | Google My Business · Eventos · Referral · SEO · **Probable SEO / GEO** |

- **YouTube, aparte a propósito.** El Center no lo separa.
  - Un lead de Google Ads es de **YouTube Ads** si el anuncio se mostró en YouTube (la red y el sitio que Google Ads deja en la URL de llegada) o si la campaña es de vídeo.
  - Uno con origen o `utm_source` de YouTube es de **YouTube orgánico**.
- **«Probable SEO / GEO».** Es lo que el Center contaría como SEO **sin ninguna pista**: el CRM no distingue buscadores, respuestas de IA, tráfico directo ni boca a boca. Si la regla del Center no reconoce el `utm_campaign` pero `utm_source / utm_medium` sí dicen algo (`bing / cpc`, `fb / paid_social`, `ORGig / bio`), manda eso.
- **Las importaciones en bloque** van aparte, fuera de los totales. Son los días con cientos de deals nuevos para contactos que ya existían, que no son leads de ese día. Se prefiere siempre el deal con origen claro.

### En el panel

- **Llamadas:**
  - la campaña sale debajo de la fuente;
  - al elegir una fuente, un segundo filtro con sus campañas;
  - **«Origen en el CRM»** filtra por `utm_source / utm_medium` tal cual los guarda ActiveCampaign.
- **Fuentes:** la calidad de los leads que **entraron en el periodo** (una cohorte, por defecto 30 días), por fuente y, debajo, **por campaña**:

  | Contacto | Resultado | Por qué se pierden |
  |---|---|---|
  | Contactados · conversaciones ≥ 5 min · mediana hasta la 1.ª llamada | Ofertas · ventas · conversión · facturación | Datos falsos · «no contesta» · motivo principal · objeción de la IA |

  Cada campaña enlaza a sus llamadas. La tabla cabe entera en un portátil, sin desplazar a los lados, y respeta la selección de comerciales.

---

## 🧠 El servidor MCP

Un servidor **MCP** (Streamable HTTP) en `/mcp` para preguntarle a la IA por las llamadas en lenguaje natural. Es de solo lectura, con los permisos de cada persona y cada consulta registrada.

```mermaid
flowchart LR
  U["🧑 Tú<br/>«¿cómo van Lucía, Diego y Carla esta semana?»"] --> IA["🤖 Claude · ChatGPT · Cursor"]
  IA -->|"MCP · OAuth 2.1 o token personal"| M["🧠 /mcp<br/>20 herramientas · 6 prompts"]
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

La pantalla **IA** del panel tiene cuatro pestañas (Conectar, Tokens, Actividad, Consumo), con los pasos, los comandos listos para copiar y el catálogo en vivo de herramientas.

### Herramientas

| Herramienta | Qué hace | 👥 Grupo |
|---|---|:-:|
| `resumen` | Las 10 métricas de un día o rango, con comparación y desglose por comercial | ✓ |
| `evolucion` | Serie por día, semana o mes (hasta 400 días) | ✓ |
| `comparar` | Dos periodos cualesquiera, frente a frente | ✓ |
| `ranking` | Comerciales ordenados por cualquier métrica | ✓ |
| `llamadas` | Listado con filtros: tipo, resultado (también `vendidas`), duración, teléfono, fuente, campaña y origen en el CRM; cada llamada con su fuente, campaña y venta | ✓ |
| `historial_numero` | Todas las llamadas con un teléfono, su primera conversación y su lead en el CRM | |
| `jornada` | El día de un comercial: tramos conectado y huecos de 30 min sin llamar | |
| `estado_ahora` | Quién está conectado, en llamada o en «no molestar» | ✓ |
| `comerciales` | Lista de comerciales | |
| `definiciones` | Cómo se calcula cada métrica y lo frescos que están los datos | |
| `alertas` | Señales del día: cada comercial frente a su propia media | ✓ |
| `seguimientos_pendientes` | Leads con una buena primera conversación que nadie ha vuelto a llamar | ✓ |
| `mejores_horas` | Tasa de contacto por día de la semana y hora | ✓ |
| `comparar_comerciales` | Varios comerciales lado a lado, con ratios | ✓ |
| `informe` | Informe diario o semanal en Markdown, listo para Slack o un email | ✓ |
| `analisis_llamadas` | 🎙️ El JSON de cada llamada analizada, con filtros por nota, tema, objeción, cita o programa | ✓ |
| `objeciones_y_temas` | 🎙️ Lo agregado: objeciones más frecuentes con ejemplos, temas, notas por fase y por comercial, citas agendadas y programas por los que preguntan | ✓ |
| `calidad_por_fuente` | 📈 Calidad de los leads por fuente y por campaña: contacto, oferta, ventas, conversión, facturación, pérdidas y nota de la IA | ✓ |
| `escuchar_llamada` | 🎧 Responde a una pregunta sobre una llamada («¿le dio el precio?») leyendo su transcripción, o la devuelve con quién habla y en qué minuto; con el enlace para oírla | |
| `audio_llamada` | 🔊 El MP3 de una llamada, entera, un trozo o el momento en que se habla de algo (`tema`): enlace para oírla o descargarla sin iniciar sesión (2 h, ligado a tu acceso) y el audio dentro de la respuesta (hasta 20 min por respuesta; si es más largo, en partes) | |

**Prompts** (aparecen como comandos en Claude): `/informe_diario`, `/informe_semanal`, `/revisar_comercial`, `/revisar_grupo`, `/coaching_llamadas` y `/seguimientos`.

**Herramientas nuevas sin reconectar**

- Las apps guardan la lista de herramientas al conectarse. Cuando se despliega una herramienta nueva, la **próxima consulta** de cada conexión con la lista vieja lleva el aviso estándar de MCP `notifications/tools/list_changed`, y la app vuelve a pedir la lista ella sola. No hay que reconectar ni hacer nada.
- Cada conexión nueva recibe su sesión (cabecera `Mcp-Session-Id`), así cada chat o sesión de Claude Code se avisa por separado. Las conexiones sin sesión se avisan una vez por token.
- El aviso va una sola vez por versión de la lista (una huella de nombres, textos y parámetros). Una conexión que nunca pidió la lista recibe la respuesta de siempre, en JSON.

**Pensado para que la IA no se equivoque**

- **Atajos de fecha** (`hoy`, `ayer`, `esta_semana`, `semana_pasada`, `este_mes`, `mes_pasado`, `ultimos_7_dias`, `ultimos_30_dias`): la IA no calcula fechas a mano. Además, las instrucciones del servidor le dicen qué día es hoy.
- **Cifras crudas y legibles** a la vez (`tiempo_en_llamada_s` y `"5 h 54 min"`), en JSON compacto que ahorra en torno a un 30 % de contexto.
- **Errores que se corrigen solos:** fechas imposibles, rangos al revés o un comercial que no existe devuelven un mensaje claro que nombra el problema.

### Seguridad del MCP

- **OAuth 2.1** propio para los conectores (RFC 9728, 8414 y 7591): PKCE S256, consentimiento con la sesión del panel y *refresh tokens* que rotan. Si se reutiliza un refresh token, se revoca toda la conexión.
- **Tokens personales** `rgo_p_…`: se guardan como hash SHA-256, se ven una sola vez y caducan a los 30, 90 o 365 días, o nunca.
- **Límites por token:** 60 consultas por minuto y 2.000 al día (configurables).
- **Registro** de cada llamada (herramienta, argumentos, latencia, tamaño y resultado) durante 180 días, con pantallas de Actividad y Consumo.

### 👥 Selección de comerciales

- **En el panel:**
  - El botón **«Todo el equipo»**, junto a las fechas, abre un buscador con casillas (sin tildes: «lucia» encuentra a Lucía).
  - Cifras, comparación, tabla, gráficos y «Ahora mismo» pasan a ser solo de ellos.
- **En la URL:** `?comerciales=101,103` (el `0` son las llamadas sin asignar). Se comparte con un enlace y el navegador recuerda la última selección.
- **En la IA:**
  - Las herramientas marcadas con 👥 aceptan un grupo de comerciales (nombres, emails o ids).
  - `/revisar_grupo` analiza un grupo de una vez.

---

## 🔌 API para el CRM

`GET` de solo lectura con un **token personal** (panel → IA → Tokens) en la cabecera `Authorization: Bearer …`. Usa los mismos límites y queda en el mismo registro que el MCP.

| Petición | Devuelve |
|---|---|
| `GET /api/v1/analisis?fecha=2026-10-20` | El JSON de cada llamada analizada del día (o `desde` y `hasta`) y cuántas faltan por analizar |
| `GET /api/v1/analisis?actualizado_desde=2026-10-20T00:00:00Z` | **Solo lo nuevo** desde ese momento, en orden. La respuesta trae `siguiente`: mándalo en la próxima petición |
| `GET /api/v1/analisis/numero/34600111222` | Todas las llamadas analizadas con un contacto (cualquier formato de teléfono) |
| `GET /api/v1/analisis/{id}` | Una llamada |
| `GET /api/v1/transcripcion/{id}` | La transcripción de una llamada: `[m:ss] Comercial/Cliente: …` |
| `GET /api/v1/analisis/resumen?desde=…&hasta=…` | Objeciones, temas y notas agregados de un periodo |
| `GET /api/v1/fuentes?desde=…&hasta=…` | Calidad de los leads por fuente y campaña (cohorte del periodo; por defecto, 30 días) |
| `GET /api/v1/comerciales` | Los comerciales, con id, nombre y si están activos |

Filtros: `comerciales` (nombres, emails o ids separados por comas), `nota_min`, `nota_max`, `tema`, `objecion` y `limite` (hasta 1000).

```bash
curl -H "Authorization: Bearer $TOKEN" "https://ringover.duckdns.org/api/v1/analisis?actualizado_desde=2026-10-20T00:00:00Z"
```

---

## 💶 Cuánto cuesta

| Pieza | Coste |
|---|---|
| Transcripciones | **0 €**: las hace Ringover y van incluidas en su licencia |
| Análisis con IA | Décimas de céntimo por llamada: de ~0,1 céntimos (una de 20 s) a ~0,4 céntimos (más de 5 min). Para un equipo de ventas, **unos pocos dólares al mes** |
| Preguntas por MCP sobre una llamada | Céntimos de céntimo: se lee el texto, no se escucha el audio |
| Servidor | Un proceso de Node con SQLite: cabe en cualquier VPS pequeño |

Los topes diarios de llamadas y de gasto (`ANALYSIS_MAX_PER_DAY`, `ANALYSIS_MAX_USD_PER_DAY`) impiden sustos: al llegar, el análisis espera al día siguiente. Las llamadas nuevas van siempre primero; los reanálisis por un cambio de versión van detrás y tienen su propio tope de `ANALYSIS_MAX_PER_DAY`, así que nunca dejan sin analizar las llamadas del día. El gasto se apunta por día con lo que costó cada pasada (tabla `analysis_spend`).

---

## 🧭 De dónde sale cada dato

| Dato | Fuente | Cada cuánto |
|---|---|---|
| Llamadas, grabaciones y usuarios | Ringover API v2 | 3 min en horario de oficina |
| Presencia (conectado, en llamada…) | Ringover API v2 (la mide la app) | Cada minuto |
| Transcripciones | Ringover API v2 (`/transcriptions`) | Cada 15 min |
| Origen del lead, curso, oferta, venta y motivo de pérdida | ActiveCampaign API v3 | Cada 10 min (solo lo que cambia) |
| Nombre y canal de cada campaña de anuncios | 4Geeks Center (mapa de gasto) | Con cada lectura del CRM |
| Análisis (objeciones, nota, temas) | IA vía OpenRouter, leyendo la transcripción | Cada 5 min |
| Inicio de sesión y permisos | Google Workspace · 4Geeks Center | Al entrar |

---

## 🏗️ Arquitectura

Una sola aplicación de **TypeScript**: un servidor **Hono** sirve la API, el MCP, el OAuth y el panel **React** compilado, sobre una base **SQLite** en un único fichero.

```mermaid
flowchart LR
  subgraph Fuentes
    RO["☎️ Ringover API v2<br/>llamadas · usuarios · presencia<br/>transcripciones"]
    AC["🗂️ ActiveCampaign<br/>deals · contactos · UTM"]
    CT["🏢 4Geeks Center<br/>campañas · login · permisos"]
    GG["🔑 Google Workspace<br/>OIDC"]
    OR["🤖 OpenRouter<br/>Gemini Flash-Lite"]
  end

  subgraph App["Ringover 4Geeks · Node 22"]
    CLI["Clientes con cola<br/>y reintentos"]
    SYN["Sincronización<br/>llamadas · presencia · histórico<br/>transcripciones · CRM"]
    DB[("SQLite WAL<br/>node:sqlite")]
    ANA["Analizador<br/>JSON estricto + Zod"]
    QRY["Consultas<br/>métricas · señales · fuentes · ventas"]
    API["API del panel y del CRM"]
    MCP["Servidor MCP<br/>/mcp + OAuth 2.1"]
    WEB["Panel React<br/>+ landing prerenderizada"]
  end

  subgraph Personas
    EQ["🧑‍💼 Equipo<br/>navegador"]
    IA["🤖 Claude · ChatGPT · Cursor"]
    CRM["🗂️ CRM"]
  end

  RO & AC & CT --> CLI --> SYN --> DB
  DB <--> ANA <--> OR
  DB --> QRY --> API & MCP
  GG & CT -.->|sesión| API
  API --> WEB --> EQ
  API --> CRM
  MCP <--> IA
```

**Decisiones de diseño**

- **Una sola fuente de verdad.** Las definiciones de métricas, días, canales, campañas y ventas están en un solo sitio (`src/shared/` y una función SQL cada una) y las usan igual el servidor, el panel, la API y el MCP. La batería de aceptación comprueba que todas las herramientas dan las mismas cifras.
- **SQLite con WAL** (`node:sqlite`, sin dependencias nativas): un fichero, migraciones versionadas y consultas en milisegundos.
- **Clientes resilientes** para Ringover, ActiveCampaign y OpenRouter:
  - cola con ritmo fijo y timeout;
  - reintentos con espera exponencial y aleatoria (respetando `Retry-After` en Ringover);
  - en Ringover y OpenRouter, un cortacircuitos que pausa las llamadas si la API falla varias veces seguidas.
- **«Nueva» se recalcula de forma incremental:** solo para los números que han cambiado, y respetando el histórico anterior importado.
- **Validación en todos los límites** con Zod: variables de entorno, respuestas de Ringover y del CRM, JSON de la IA, peticiones de la API y argumentos del MCP.
- **Sin librerías de gráficos ni de rutas:** SVG propios y un router mínimo, para que el panel cargue rápido.

---

## 🔄 Sincronización

| Tarea | Frecuencia |
|---|---|
| Llamadas | Cada **3 minutos** de 7 a 22 h (hora de Madrid) y cada 30 minutos fuera de ese horario. También a mano, con el botón ↻ del panel |
| Repaso de los últimos días | Cada noche a las 3 h, porque estados y grabaciones cambian después de la llamada |
| Presencia (conectado, en llamada, «no molestar») | Cada **minuto**. Ringover no guarda el histórico, así que lo mide la app |
| Transcripciones | Cada **15 minutos**, de la más reciente hacia atrás hasta lo ya visto. La primera vez, 90 días |
| Origen del lead (CRM) | Cada **10 minutos**, solo lo que cambió; todo, una vez por semana |
| Análisis con IA | Cada **5 minutos**, las llamadas con transcripción nueva |
| Usuarios | Cada 6 horas |
| Histórico | Al arrancar, hacia atrás en ventanas de 14 días hasta el límite de Ringover (unos 12 meses). Si se corta, retoma donde lo dejó |

Para medir el tiempo conectado, la clave de Ringover necesita el permiso **Monitoring**. Si falta, el panel lo avisa.

---

## 🔐 Acceso, seguridad y privacidad

| Tema | Cómo |
|---|---|
| **Entrar** | Con **Google Workspace** (OIDC con código, PKCE y nonce; solo el dominio permitido y la lista de acceso) o con la cuenta de **4Geeks Center** (mismos permisos que allí) |
| **Quién entra** | Admins fijos por configuración, más una lista que los admins gestionan en **/usuarios**. Quitar a alguien cierra sus sesiones y revoca sus tokens |
| **Sesiones** | Cookie `HttpOnly` y `Secure`, revisadas cada 5 minutos. La app **no guarda contraseñas** |
| **Escritura** | Ninguna: ni el panel ni la IA pueden cambiar nada en Ringover ni en el CRM |
| **Datos de llamadas** | Las transcripciones se guardan 90 días; las grabaciones, nunca (el audio va del CDN de Ringover al navegador). A la IA solo llega texto, y solo a proveedores que no lo conservan |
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

## 🚀 Arranque en local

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

`seed-demo.ts` crea `data/demo.db` con un equipo ficticio:
- un mes de llamadas, presencia y uso del MCP;
- leads con su fuente y campaña, y ventas;
- análisis con IA y transcripciones.

`npm run dev` arranca tres procesos: un **4Geeks Center y un Google simulados**, la **API** y el **panel** en http://localhost:5173.

Para entrar, usa `demo@4geeks.test` con la contraseña `demo`, o pulsa «Continuar con Google» (el Google simulado entra como el admin de la demo).

---

## ⚙️ Configuración

Todas las variables se validan al arrancar con Zod ([`src/server/config.ts`](src/server/config.ts)). La plantilla está en [`.env.example`](.env.example).

| Grupo | Variables |
|---|---|
| App | `PORT`, `HOST`, `DB_PATH`, `STATIC_DIR`, `PUBLIC_URL`, `COOKIE_SECURE`, `SYNC_ENABLED` |
| Ringover | `RINGOVER_API_KEY`, `RINGOVER_BASE_URL`, `TRANSCRIPTS_BACKFILL_DAYS` |
| 4Geeks Center | `CENTER_URL`, `CENTER_PUBLIC_URL`, `CENTER_CALLS_SLUG`, `SSO_CLIENT_ID` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_DOMAIN` |
| Acceso | `ADMIN_EMAILS` |
| MCP | `MCP_TOKEN` (token heredado de configuración), `MCP_RATE_PER_MIN`, `MCP_RATE_PER_DAY` |
| Formulario | `BREVO_API_KEY`, `LEADS_TO`, `LEADS_FROM`, `LEADS_FROM_NAME` |
| Origen del lead | **CRM:** `AC_API_URL`, `AC_API_KEY`, `CRM_SYNC_MIN` (solo lectura) · **Center:** `CENTER_DB_URL` (usuario de solo lectura; nombres de campañas, o el origen si no hay CRM), `CENTER_SYNC_MIN` · **respaldo:** `S2L_SHEET_ID`, `S2L_SHEET_TAB` |
| Análisis con IA | `OPENROUTER_API_KEY` (sin ella, desactivado), `ANALYSIS_MODELS`, `ANALYSIS_SOURCE` (`transcripcion` o `audio`), `ANALYSIS_MIN_S`, `ANALYSIS_MAX_PER_DAY`, `ANALYSIS_MAX_USD_PER_DAY`, `ANALYSIS_BACKFILL_DAYS`, `ANALYSIS_BATCH` (llamadas por pasada de 5 min; 10), `CALLBACK_ALERTS_SINCE` (desde cuándo cuentan los avisos 🚨 de rellamada; en producción, 28-nov-2026 16:45) |

> Los secretos y los emails reales (admins, destinatario y remitente del formulario) van **solo** en el `.env` del servidor. Sin `LEADS_TO`, las solicitudes se guardan igual, pero no se avisa por email.

---

## 🚢 Despliegue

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

El script hace esto:
1. pasa `npm run check`;
2. compila el panel (con la landing y las páginas legales prerenderizadas) y el servidor (esbuild);
3. sube con `rsync` e instala dependencias;
4. recarga PM2 y comprueba `/healthz`.

| Elemento | En el servidor |
|---|---|
| Código | `/opt/ringover` |
| Proceso | PM2 `ringover`, en `127.0.0.1:3020` (no expuesto) |
| Proxy | nginx con HTTPS |
| Base de datos | SQLite en `/opt/ringover/data` |
| Secretos | `/opt/ringover/.env` (permisos 600, fuera del repositorio) |

El primer despliegue se hace con `deploy/deploy.sh --primera`, que crea el `.env`, nginx y el proceso de PM2. `deploy/importar-clave.sh` (Ringover) y `deploy/importar-clave-ac.sh` (ActiveCampaign) copian las claves guardadas en 4Geeks Center al `.env`, sin que pasen por el Mac ni se muestren.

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
| **Unitarios** (Vitest, 202) | Métricas y reglas de «nueva», periodos y horario de verano, presencia, clientes de Ringover y ActiveCampaign (límite, reintentos, cortacircuitos), señales, selección de comerciales, **transcripciones** (quién habla, importación incremental), **análisis con IA** (esquema estricto, corrección del JSON, llamadas largas, topes de gasto, temas normalizados, análisis desde el texto), **origen de los leads** (canales del Center, YouTube, importaciones en bloque, campañas), **ventas** (la copa en la última llamada), **rellamadas** (cuándo vence, fin de semana, 🚨 y su métrica), **citas y programa** (cuándo es la cita, sin presentación no hay cita, filtros, cuentas por comercial y programa, reanálisis que no borra lo anterior y va detrás de las llamadas nuevas, con su propio tope), **mensaje para pegar en un chat** (sin token), **audio por MCP** (enlace firmado que caduca y muere al revocar el acceso, trozos por minuto o por tema, rangos de bytes, audio dentro de la respuesta en partes de 20 min), **herramientas nuevas sin reconectar** (aviso una vez por sesión y versión, migración), API del CRM, login con Google y Center, sesiones, tokens, OAuth, formulario y LOPD |
| **Aceptación del MCP** (65 comprobaciones) | Con el cliente MCP oficial contra un servidor real: protocolo, las 20 herramientas, **coherencia entre herramientas** (el equipo es la suma de los comerciales y un grupo, la suma de sus miembros), validación, seguridad (401, CORS, OAuth) y rendimiento |
| **E2E** (Playwright, 66) | Escritorio y móvil: landing, login, panel, selección de comerciales, análisis con IA (página, ficha, transcripción y descarga del JSON), copa y filtro «Con venta», 🚨 rellamadas olvidadas (Análisis, Llamadas y Resumen), fuentes (ordenar, filtrar, campañas y origen en el CRM), reproductor y enlaces «escuchar», IA y tokens, usuarios, páginas legales, aviso de cookies y «nada se sale de la pantalla» de 320 a 1280 px |

La batería de aceptación también corre contra producción:

```bash
node --import tsx scripts/mcp-acceptance.ts --url https://ringover.duckdns.org/mcp --token-file .env.mcp
```

`scripts/mcp-prueba-ia.sh` pone a **Claude real** a responder preguntas usando solo el MCP y muestra qué herramientas eligió.

`npm run check` pasa **Biome** (lint y formato), **TypeScript** estricto y Vitest. El despliegue no sale si algo falla.

---

## 🛣️ API HTTP

Con sesión del panel (cookie `rg_sid`):

| Área | Endpoints |
|---|---|
| Sesión | `GET /api/auth/options`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `/auth/google`, `/auth/center` |
| Datos | `GET /api/overview`, `GET /api/agents`, `GET /api/agents/:id`, `GET /api/calls`, `GET /api/calls/:id`, `GET /api/calls/campanas`, `GET /api/calls/origenes`, `GET /api/numbers/:number`, `GET /api/live`, `POST /api/sync` |
| Análisis | `GET /api/analisis` (`&descargar=1` baja el JSON), `GET /api/analisis/resumen`, `GET /api/calls/:id/analisis`, `GET /api/calls/:id/transcripcion` |
| Fuentes | `GET /api/fuentes` |
| CRM (token) | `GET /api/v1/analisis`, `/api/v1/analisis/{id}`, `/api/v1/analisis/numero/{teléfono}`, `/api/v1/analisis/resumen`, `/api/v1/transcripcion/{id}`, `/api/v1/fuentes`, `/api/v1/comerciales` |
| IA | `GET /api/mcp/info`, `GET/POST /api/mcp/tokens`, `DELETE /api/mcp/tokens/:id`, `GET /api/mcp/log`, `GET /api/mcp/usage` |
| Admin | `GET/POST /api/users`, `PATCH/DELETE /api/users/:email`, `GET /api/admin/leads` |
| Público | `POST /api/leads`, `GET /healthz`, `/robots.txt`, `/sitemap.xml`, `/llms.txt` |
| MCP y OAuth | `/mcp`, `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `POST /oauth/register`, `/oauth/authorize`, `POST /oauth/token`, `POST /oauth/revoke` |

`/api/overview`, `/api/calls` y la mayoría de las herramientas del MCP aceptan un periodo (`from`/`to`) y una selección (`comerciales=101,103`). `/api/calls` acepta además `fuente`, `campana`, `origen`, `resultado` (`contestadas`, `no_contestadas`, `vendidas`) y `orden`.

---

## 🗂️ Estructura del proyecto

```text
src/
├── shared/            Métricas, fechas en hora de Madrid, formatos, canales del lead, tipos y datos legales
├── server/
│   ├── ringover/      Cliente de la API de Ringover (límite, reintentos, cortacircuitos) y esquemas Zod
│   ├── crm/           Cliente de solo lectura de ActiveCampaign
│   ├── sync/          Llamadas, presencia, histórico, transcripciones, origen del lead (CRM, Center, hoja) y programador
│   ├── queries/       Métricas, periodos, señales, análisis, fuentes, campañas, transcripciones y ventas
│   ├── analysis/      Análisis con IA: OpenRouter, esquema, instrucciones, temas y troceo de MP3
│   ├── auth/          Google, 4Geeks Center, sesiones, usuarios y tokens
│   ├── mcp/           Servidor MCP, OAuth 2.1 y registro de uso
│   ├── transcripts.ts Quién habla en cada transcripción y su formato
│   ├── leads.ts       Formulario de la landing (Brevo)
│   └── app.ts         Rutas HTTP (Hono)
└── web/
    ├── pages/         Resumen, Llamadas, Análisis, Fuentes, Comercial, IA, Usuarios, Landing y legales
    ├── components/    Gráficos SVG, jornada, tablas, reproductor, ficha de análisis, selector de comerciales…
    └── styles/        Tokens de diseño, panel y landing
docs/capturas/         Las capturas de este README (datos de la demo)
scripts/               Demo, Center y Google simulados, prerender, aceptación del MCP
tests/                 unit · integration · e2e
deploy/                Despliegue, PM2, nginx e importación de claves
```

---

<div align="center">

Un producto de **4Geeks Academy** · Hecho en Madrid

<sub>Ringover es una marca de su respectivo titular. Ringover 4Geeks es un producto independiente que usa la API pública de Ringover; no está afiliado ni respaldado por Ringover.</sub>

</div>
