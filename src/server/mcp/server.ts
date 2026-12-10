import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  type AnalysisStatus,
  APPOINTMENT_TYPES,
  type AppointmentType,
  type CallAnalysis,
  OBJECTION_CATEGORIES,
  PROGRAMS,
  type Program,
} from "../../shared/analysis";
import { fmtDuration, fmtPhone } from "../../shared/format";
import { CORTA_S, delta, LARGA_S, METRICS, type MetricKey, type Metrics } from "../../shared/metrics";
import { SOURCES } from "../../shared/sources";
import {
  addDays,
  addMonths,
  isDay,
  localDay,
  startOfMonth,
  startOfWeek,
  TZ,
  weekday,
} from "../../shared/time";
import { cutMp3 } from "../analysis/mp3";
import { clock, parseClock, RecordingGone } from "../audio/recordings";
import type { DB } from "../db";
import { analysisList, analysisSummary } from "../queries/analysis";
import { alerts, bestHours, compareAgents, forgottenCallbacks, pendingFollowUps } from "../queries/insights";
import {
  agentDetail,
  agentRefs,
  callById,
  dataStatus,
  findAgent,
  listCalls,
  liveTeam,
  metricsBetween,
  metricsFor,
  numberHistory,
  overview,
  type StatusExtra,
  timeline,
  UNASSIGNED,
} from "../queries/metrics";
import { comparePeriod, PeriodError, resolvePeriod } from "../queries/period";
import { sourceQuality } from "../queries/sources";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato AAAA-MM-DD")
  .refine(isDay, "Fecha inexistente (AAAA-MM-DD con un día real)")
  .describe("Fecha en formato AAAA-MM-DD (hora de Madrid)");
const metricKeys = METRICS.map((m) => m.key) as [MetricKey, ...MetricKey[]];
const comercialArg = z.string().optional().describe("Un comercial (nombre, email o id): solo sus datos");
const comercialesArg = z
  .array(z.string().min(1))
  .min(1)
  .max(50)
  .optional()
  .describe("Varios comerciales (nombres, emails o ids): todas las cifras pasan a ser solo de ese grupo");

// Atajos de fechas: la IA no tiene que calcular "esta semana" o "el mes pasado" (y no se equivoca).
const PERIODOS = [
  "hoy",
  "ayer",
  "esta_semana",
  "semana_pasada",
  "este_mes",
  "mes_pasado",
  "ultimos_7_dias",
  "ultimos_30_dias",
] as const;
type Periodo = (typeof PERIODOS)[number];
const periodo = z
  .enum(PERIODOS)
  .optional()
  .describe(`Atajo de fechas, mejor que calcular desde/hasta: ${PERIODOS.join(", ")}`);

export function periodRange(p: Periodo, now = Date.now()): [string, string] {
  const t = localDay(now);
  switch (p) {
    case "hoy":
      return [t, t];
    case "ayer":
      return [addDays(t, -1), addDays(t, -1)];
    case "esta_semana":
      return [startOfWeek(t), t];
    case "semana_pasada":
      return [addDays(startOfWeek(t), -7), addDays(startOfWeek(t), -1)];
    case "este_mes":
      return [startOfMonth(t), t];
    case "mes_pasado":
      return [startOfMonth(addMonths(startOfMonth(t), -1)), addDays(startOfMonth(t), -1)];
    case "ultimos_7_dias":
      return [addDays(t, -6), t];
    case "ultimos_30_dias":
      return [addDays(t, -29), t];
  }
}

/** Rango pedido: atajo de periodo, o desde/hasta, o el valor por defecto de la herramienta. */
function pickRange(
  a: { periodo?: Periodo; desde?: string; hasta?: string },
  def: [string, string],
): [string, string] {
  if (a.periodo) return periodRange(a.periodo);
  if (a.desde || a.hasta) return [(a.desde ?? a.hasta) as string, (a.hasta ?? a.desde) as string];
  return def;
}

const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Métricas con números crudos y su versión legible, para que la IA no tenga que convertir segundos. */
function readable(m: Metrics) {
  return {
    llamadas: m.llamadas,
    contestadas: m.contestadas,
    nuevas: m.nuevas,
    antiguas: m.antiguas,
    tiempo_en_llamada: fmtDuration(m.tiempo_llamada),
    tiempo_en_llamada_s: m.tiempo_llamada,
    tiempo_al_telefono: fmtDuration(m.tiempo_telefono),
    tiempo_al_telefono_s: m.tiempo_telefono,
    tiempo_conectado:
      m.tiempo_conectado === null ? "sin medición en este periodo" : fmtDuration(m.tiempo_conectado),
    tiempo_conectado_s: m.tiempo_conectado,
    tiempo_disponible_s: m.tiempo_disponible,
    llamadas_mas_15_min: m.mas15,
    llamadas_menos_5_min: m.menos5,
    nuevas_mas_15_min: m.nuevas_mas15,
    salientes: m.salientes,
    entrantes: m.entrantes,
    entrantes_perdidas: m.perdidas,
  };
}

function changes(cur: Metrics, prev: Metrics) {
  const out: Record<string, string | null> = {};
  for (const def of METRICS) {
    const d = delta(cur[def.key], prev[def.key]);
    out[def.key] = d === null ? null : `${d >= 0 ? "+" : ""}${Math.round(d * 100)}%`;
  }
  return out;
}

// JSON compacto: los modelos lo leen igual de bien y ocupa ~30 % menos de contexto.
const json = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

export interface ToolCallEvent {
  tool: string;
  args: unknown;
  ms: number;
  ok: boolean;
  error?: string;
  bytes: number;
}

export interface McpContext {
  /** Se llama tras cada herramienta (para el registro de actividad y consumo). */
  onToolCall?: (e: ToolCallEvent) => void;
  /** Estado del análisis de llamadas con IA (para avisar si está desactivado o pendiente). */
  analysisStatus?: () => AnalysisStatus;
  /** URL pública del panel (para los enlaces «escuchar»). */
  publicUrl?: string;
  /** La IA escucha la grabación y responde (o transcribe). */
  listen?: (
    id: number,
    question?: string,
  ) => Promise<{ text: string; transcript: boolean; model: string; costUsd: number | null }>;
  /**
   * Enlace firmado al MP3 de una llamada (entera o un trozo), ligado al acceso de quien lo pide:
   * caduca y deja de valer si se revoca ese acceso. Sin él, 'audio_llamada' no está disponible.
   */
  audioLink?: (id: number, clip?: { fromS?: number; toS?: number }) => { url: string; expMs: number };
  /** Descarga la grabación (para meter el audio dentro de la respuesta). */
  recording?: (url: string) => Promise<Uint8Array>;
  /** La IA busca en la transcripción el momento en que se habla de un tema (sin clave, no está). */
  findMoments?: (
    id: number,
    topic: string,
  ) => Promise<{ moments: { fromS: number; toS: number; summary: string }[]; model: string }>;
  /**
   * La app que pregunta tiene una lista de herramientas vieja: antes del resultado se le manda
   * `notifications/tools/list_changed` para que la vuelva a pedir sola (sin reconectar).
   */
  notifyToolsChanged?: boolean;
}

/**
 * Audio que cabe dentro de una respuesta del MCP; si piden más, va la primera parte y se dice
 * desde dónde pedir la siguiente. Claude Code no lee respuestas de más de 16 MB y el audio va en
 * base64 (+33 %): probado el 10-dic, 20 min (9,2 MB) entran y 29 min (14 MB) no.
 */
export const MAX_INLINE_AUDIO_S = 20 * 60;
/** Ringover graba a 64 kbit/s (20 min ≈ 9,4 MB); 11 MB en base64 son ~15 MB, bajo el tope de 16. */
const MAX_INLINE_AUDIO_BYTES = 11 * 1024 * 1024;
const MAX_INLINE_LABEL = `${MAX_INLINE_AUDIO_S / 60} min`;

export interface CatalogEntry {
  name: string;
  title: string;
  description: string;
  /** Parámetros que acepta (para enseñarlos en el panel). */
  params: string[];
}

// Cita agendada y programa consultado (análisis con IA, desde la versión 4).
const programKeys = Object.keys(PROGRAMS) as [Program, ...Program[]];
const programNames = (ps: readonly Program[] | undefined) => (ps ?? []).map((p) => PROGRAMS[p]);
/** «jueves, 11 dic, 18:00» (sin hora si no se dijo). */
const whenText = (ms: number, withTime: boolean) =>
  new Date(ms).toLocaleString("es-ES", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
const citaOut = (tipo: AppointmentType, ms: number, withTime: boolean, detalle: string) => ({
  tipo: APPOINTMENT_TYPES[tipo],
  cuando: whenText(ms, withTime),
  detalle: detalle || null,
});

const BASE_INSTRUCTIONS = `Datos de llamadas de Ringover del equipo comercial de 4Geeks Academy España (solo lectura).
- Fechas en hora de Madrid (${TZ}); "hoy" es el día en curso y se compara hasta la misma hora.
- Una llamada "nueva" va a un número con el que el equipo aún no había hablado; "antigua" es un seguimiento.
- El tiempo conectado solo existe desde que la app empezó a medirlo.
- Para una visión rápida usa 'resumen'; para "qué está pasando" usa 'alertas'; para accionables usa 'seguimientos_pendientes'; para un informe listo para compartir usa 'informe'.
- Para fechas relativas ("esta semana", "el mes pasado"…) usa el parámetro 'periodo' en vez de calcular fechas.
- Para un grupo de comerciales ("Ana, Luis y Marta", "el equipo de Ana") pasa 'comerciales' con sus nombres: todas las cifras pasan a ser solo de ese grupo. Para uno solo, 'comercial'.
- 🚨 Rellamada olvidada: la persona pidió que se le llamara en otro momento (o el comercial quedó en llamarle), ya pasó y nadie le ha llamado. Salen en 'alertas', 'seguimientos_pendientes', 'llamadas' (resultado=olvidadas) y en la métrica rellamadas_olvidadas.
- Para saber qué se dijo en las llamadas (objeciones, discurso del comercial, nota y temas) usa 'analisis_llamadas' (cada llamada) y 'objeciones_y_temas' (lo agregado).
- 🔊 Para oír o descargar la grabación de una llamada (entera, un trozo con 'desde'/'hasta' o el momento en que se habla de algo con 'tema', p. ej. «la objeción del precio») usa 'audio_llamada': da un enlace al MP3 que vale 2 horas y se abre sin iniciar sesión. Tú no oyes el audio; dale el enlace a la persona. Si puedes ejecutar comandos, puedes descargarlo con ese enlace.
- 📅 Cita agendada: el comercial llegó a presentar el programa y quedaron en una próxima conversación con día (otra llamada, videollamada, visita…). «Ahora no puedo, llámame mañana a las 12» no es cita: es una rellamada. Filtra con 'llamadas' (resultado=citas) o 'analisis_llamadas' (cita=true); las cuentas por comercial y por programa están en 'objeciones_y_temas'.
- Programa: «programa consultado» es por el que pregunta la persona en la llamada (lo saca la IA); «curso» del CRM es el del formulario por el que entró. Pueden no coincidir.
- Si dudas de una definición, usa 'definiciones' o el recurso ringover://definiciones.`;

function instructions(now = Date.now()) {
  const t = localDay(now);
  return `Hoy es ${WEEKDAY_NAMES[weekday(t)]} ${t} (hora de Madrid).\n${BASE_INSTRUCTIONS}`;
}

let catalogCache: {
  tools: CatalogEntry[];
  prompts: CatalogEntry[];
  resources: { uri: string; name: string; description: string }[];
} | null = null;

/** Catálogo de herramientas, prompts y recursos (para la pantalla "Conectar" del panel). */
export function mcpCatalog(db: DB) {
  if (!catalogCache) createMcpServer(db, () => ({}));
  return catalogCache as NonNullable<typeof catalogCache>;
}

export function createMcpServer(db: DB, extra: () => StatusExtra, ctx: McpContext = {}): McpServer {
  const server = new McpServer(
    { name: "ringover-4geeks", title: "Ringover 4Geeks · Llamadas España", version: "2.0.0" },
    { instructions: instructions() },
  );

  // Cada herramienta pasa por aquí: se mide, se registra y se cuenta su tamaño (≈ contexto consumido).
  const tools: CatalogEntry[] = [];
  const prompts: CatalogEntry[] = [];
  const resources: { uri: string; name: string; description: string }[] = [];
  const originalRegister = server.registerTool.bind(server) as unknown as (
    name: string,
    config: { title?: string; description?: string; inputSchema?: Record<string, unknown> },
    cb: (
      args: unknown,
      extra: unknown,
    ) => Promise<{ content: { text?: string; data?: string }[]; isError?: boolean }>,
  ) => unknown;
  (server as unknown as { registerTool: typeof originalRegister }).registerTool = (name, config, cb) => {
    tools.push({
      name,
      title: config.title ?? name,
      description: config.description ?? "",
      params: Object.keys(config.inputSchema ?? {}),
    });
    return originalRegister(name, config, async (args, reqExtra) => {
      const t0 = performance.now();
      if (ctx.notifyToolsChanged) {
        // Sin parámetros, el SDK pasa los datos de la petición como primer argumento.
        const extra = config.inputSchema ? reqExtra : args;
        const send = (extra as { sendNotification?: (n: { method: string }) => Promise<void> } | undefined)
          ?.sendNotification;
        await send?.({ method: "notifications/tools/list_changed" }).catch(() => undefined);
      }
      try {
        const res = await cb(args, reqExtra);
        const text = res.content.map((p) => p.text ?? "").join("");
        ctx.onToolCall?.({
          tool: name,
          args,
          ms: performance.now() - t0,
          ok: !res.isError,
          error: res.isError ? text.slice(0, 300) : undefined,
          // El audio que va dentro de la respuesta también cuenta (en base64).
          bytes: Buffer.byteLength(text) + res.content.reduce((n, p) => n + (p.data?.length ?? 0), 0),
        });
        return res;
      } catch (e) {
        ctx.onToolCall?.({
          tool: name,
          args,
          ms: performance.now() - t0,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
          bytes: 0,
        });
        throw e;
      }
    });
  };

  const today = () => localDay(Date.now());
  const base = (ctx.publicUrl ?? "").replace(/\/$/, "");
  /** Enlace que abre la llamada en el reproductor del panel. */
  const listenUrl = (id: number, startMs: number) =>
    `${base}/llamadas?desde=${localDay(startMs)}&escuchar=${id}`;
  const resolveAgent = (q?: string) => {
    if (!q) return { id: undefined as number | undefined, name: "Todo el equipo" };
    const a = findAgent(db, q);
    if (!a)
      throw new PeriodError(
        `No encuentro al comercial "${q}". Usa la herramienta 'comerciales' para ver la lista.`,
      );
    return { id: a.id, name: a.name };
  };
  /**
   * Uno ('comercial'), varios ('comerciales') o, sin ninguno, todo el equipo (ids undefined).
   * Si falta alguien, dice exactamente quién para que la IA lo corrija de una vez.
   */
  const resolveWho = (comercial?: string, comerciales?: string[]) => {
    const queries = [...(comercial ? [comercial] : []), ...(comerciales ?? [])];
    if (!queries.length) return { ids: undefined as number[] | undefined, name: "Todo el equipo", names: [] };
    const found = new Map<number, string>();
    const missing: string[] = [];
    for (const q of queries) {
      const a = findAgent(db, q);
      if (a) found.set(a.id, a.name);
      else missing.push(`"${q}"`);
    }
    if (missing.length)
      throw new PeriodError(
        `No encuentro ${missing.length === 1 ? "al comercial" : "a los comerciales"} ${missing.join(", ")}. Usa la herramienta 'comerciales' para ver la lista.`,
      );
    const names = [...found.values()];
    return {
      ids: [...found.keys()],
      name: names.length === 1 ? (names[0] as string) : `Grupo: ${names.join(", ")}`,
      names,
    };
  };
  const guard = async <T>(fn: () => T | Promise<T>) => {
    try {
      return json(await fn());
    } catch (e) {
      if (e instanceof PeriodError) return fail(e.message);
      throw e;
    }
  };

  server.registerTool(
    "resumen",
    {
      title: "Resumen de llamadas",
      description:
        "Métricas de llamadas de un día o un rango: totales del equipo (o de un comercial, o de un grupo de comerciales), comparación con el periodo anterior equivalente y desglose por comercial. Sin fechas, devuelve hoy.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true },
    },
    ({ periodo: per, desde, hasta, comercial, comerciales }) =>
      guard(() => {
        const [from, to] = pickRange({ periodo: per, desde, hasta }, [today(), today()]);
        const who = resolveWho(comercial, comerciales);
        if (who.ids?.length === 1) {
          const d = agentDetail(db, who.ids[0] as number, from, to, extra());
          if (!d) throw new PeriodError("Comercial sin datos");
          return {
            comercial: d.agent.name,
            periodo: d.period,
            comparado_con: { ...d.compare, explicacion: d.compare.label },
            metricas: readable(d.totals),
            periodo_anterior: readable(d.previous),
            variacion: changes(d.totals, d.previous),
          };
        }
        const o = overview(db, from, to, extra(), Date.now(), who.ids);
        return {
          periodo: o.period,
          comparado_con: { ...o.compare, explicacion: o.compare.label },
          ...(who.ids
            ? {
                grupo: who.names,
                grupo_total: readable(o.totals),
                grupo_periodo_anterior: readable(o.previous),
              }
            : { equipo: readable(o.totals), equipo_periodo_anterior: readable(o.previous) }),
          variacion: changes(o.totals, o.previous),
          por_comercial: o.agents.map((a) => ({
            comercial: a.agent.name,
            email: a.agent.email,
            id: a.agent.id,
            metricas: readable(a.current),
            variacion: changes(a.current, a.previous),
          })),
          datos_actualizados: o.status.callsSyncedMs ? new Date(o.status.callsSyncedMs).toISOString() : null,
        };
      }),
  );

  server.registerTool(
    "evolucion",
    {
      title: "Evolución en el tiempo",
      description:
        "Serie de métricas por día, semana o mes en un rango (máximo 400 días), del equipo, de un comercial o de un grupo. Sin fechas, los últimos 30 días.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        agrupar: z.enum(["dia", "semana", "mes"]).default("dia"),
        comercial: comercialArg,
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true },
    },
    ({ periodo: per, desde, hasta, agrupar, comercial, comerciales }) =>
      guard(() => {
        const who = resolveWho(comercial, comerciales);
        const [from0, to0] = pickRange({ periodo: per, desde, hasta }, periodRange("ultimos_30_dias"));
        const p = resolvePeriod(from0, to0);
        const buckets: { desde: string; hasta: string }[] = [];
        let cur = p.from;
        while (cur <= p.to) {
          let end = cur;
          if (agrupar === "semana")
            end = addDays(cur, 6 - ((new Date(`${cur}T12:00:00Z`).getUTCDay() + 6) % 7));
          if (agrupar === "mes") {
            const [y, m] = cur.split("-").map(Number) as [number, number];
            end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
          }
          if (end > p.to) end = p.to;
          buckets.push({ desde: cur, hasta: end });
          cur = addDays(end, 1);
        }
        return {
          comercial: who.name,
          agrupado_por: agrupar,
          serie: buckets.map((b) => ({
            ...b,
            ...readable(metricsFor(db, b.desde, b.hasta, who.ids).metrics),
          })),
        };
      }),
  );

  server.registerTool(
    "comparar",
    {
      title: "Comparar dos periodos",
      description:
        "Compara las métricas de dos periodos cualquiera (por ejemplo, esta semana contra la misma semana del mes pasado), del equipo, de un comercial o de un grupo. Si solo das el periodo A, se compara con el periodo anterior equivalente.",
      inputSchema: {
        periodo_a: periodo,
        a_desde: day.optional(),
        a_hasta: day.optional(),
        periodo_b: periodo,
        b_desde: day.optional(),
        b_hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true },
    },
    ({ periodo_a, a_desde, a_hasta, periodo_b, b_desde, b_hasta, comercial, comerciales }) =>
      guard(() => {
        const who = resolveWho(comercial, comerciales);
        const [af, at] = pickRange({ periodo: periodo_a, desde: a_desde, hasta: a_hasta }, [
          today(),
          today(),
        ]);
        const a = metricsFor(db, af, at, who.ids);
        let b: { from: string; to: string; metrics: Metrics; label: string };
        if (periodo_b || b_desde || b_hasta) {
          const [bf, bt] = pickRange({ periodo: periodo_b, desde: b_desde, hasta: b_hasta }, [af, at]);
          const r = metricsFor(db, bf, bt, who.ids);
          b = { from: r.period.from, to: r.period.to, metrics: r.metrics, label: "periodo indicado" };
        } else {
          // Mismo criterio que el panel: si A está en curso, B se corta a la misma hora.
          const c = comparePeriod(a.period);
          b = {
            from: c.from,
            to: c.to,
            metrics: metricsBetween(db, c.startMs, c.endMs, who.ids),
            label: c.label,
          };
        }
        return {
          comercial: who.name,
          periodo_a: {
            desde: a.period.from,
            hasta: a.period.to,
            en_curso: a.period.partial,
            ...readable(a.metrics),
          },
          periodo_b: { desde: b.from, hasta: b.to, explicacion: b.label, ...readable(b.metrics) },
          variacion_a_frente_a_b: changes(a.metrics, b.metrics),
        };
      }),
  );

  server.registerTool(
    "ranking",
    {
      title: "Ranking de comerciales",
      description:
        "Ordena a los comerciales por una métrica en un periodo (a todo el equipo o solo a un grupo). Sin fechas, usa hoy.",
      inputSchema: {
        metrica: z.enum(metricKeys).describe(METRICS.map((m) => `${m.key}: ${m.label}`).join(" · ")),
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        orden: z.enum(["desc", "asc"]).default("desc"),
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true },
    },
    ({ metrica, periodo: per, desde, hasta, orden, comerciales }) =>
      guard(() => {
        const [from, to] = pickRange({ periodo: per, desde, hasta }, [today(), today()]);
        const who = resolveWho(undefined, comerciales);
        const o = overview(db, from, to, extra(), Date.now(), who.ids);
        const rows = o.agents
          .filter((a) => a.agent.id !== UNASSIGNED)
          .map((a) => ({ comercial: a.agent.name, valor: a.current[metrica], anterior: a.previous[metrica] }))
          .sort((x, y) => ((y.valor ?? -1) - (x.valor ?? -1)) * (orden === "desc" ? 1 : -1));
        const def = METRICS.find((m) => m.key === metrica);
        return {
          metrica: def?.label,
          periodo: o.period,
          ranking: rows.map((r, i) => ({
            puesto: i + 1,
            ...r,
            valor_legible: def?.kind === "duration" ? fmtDuration(r.valor) : r.valor,
          })),
        };
      }),
  );

  server.registerTool(
    "llamadas",
    {
      title: "Listado de llamadas",
      description:
        "Lista llamadas individuales con filtros (tipo, resultado —también las que acabaron con cita agendada—, programa por el que preguntó, duración, teléfono, fuente del lead —Google Ads, Meta, TikTok…— , su campaña y el origen tal cual en el CRM, un comercial o un grupo), ordenadas por fecha o por fuente. Devuelve como mucho 200.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
        tipo: z.enum(["nuevas", "antiguas"]).optional(),
        resultado: z
          .enum(["contestadas", "no_contestadas", "vendidas", "olvidadas", "rellamadas", "citas"])
          .optional()
          .describe(
            "«vendidas»: llamadas a quien acabó comprando (deal ganado en el CRM), hasta el día de la venta. «rellamadas»: la persona pidió que se le llamara en otro momento (o el comercial quedó en llamarle). «olvidadas» (🚨): de esas, las que vencieron hace más de 2 h sin que nadie le volviera a llamar. «citas» (📅): acabaron con cita agendada, una próxima conversación con día después de presentar el programa (no «ahora no puedo, llámame mañana»)",
          ),
        programa: z
          .enum(programKeys)
          .optional()
          .describe(
            `Solo llamadas en las que preguntó por este programa (según la IA): ${programKeys.map((k) => `${k} = ${PROGRAMS[k]}`).join(", ")}`,
          ),
        duracion: z.enum(["mas15", "menos5", "entre5y15"]).optional(),
        numero: z.string().optional().describe("Teléfono del contacto (cualquier formato)"),
        fuente: z
          .enum([...(Object.keys(SOURCES) as [keyof typeof SOURCES]), "ninguna"])
          .optional()
          .describe(
            `De dónde vino el lead (canal de 4Geeks Center; seo_probable = «Probable SEO / GEO», lo que el Center cuenta como SEO sin ninguna pista): ${Object.keys(SOURCES).join(", ")}; "ninguna" = número sin deal en el CRM`,
          ),
        campana: z
          .string()
          .min(2)
          .max(200)
          .optional()
          .describe(
            "Campaña del lead: su nombre o un trozo (p. ej. «Branded» o «PMax»), o el origen si no es de pago",
          ),
        origen_crm: z
          .string()
          .min(2)
          .max(200)
          .optional()
          .describe(
            "El origen tal cual en el CRM, «utm_source / utm_medium» (p. ej. «google / cpc», «ig / bio») o un trozo",
          ),
        orden: z.enum(["fecha", "fecha_asc", "fuente"]).default("fecha"),
        limite: z.number().int().min(1).max(200).default(50),
      },
      annotations: { readOnlyHint: true },
    },
    (a) =>
      guard(() => {
        const who = resolveWho(a.comercial, a.comerciales);
        const [from, to] = pickRange(a, [today(), today()]);
        const page = listCalls(db, {
          from,
          to,
          agents: who.ids,
          tipo: a.tipo,
          resultado: a.resultado,
          programa: a.programa,
          duracion: a.duracion,
          numero: a.numero,
          fuente: a.fuente,
          campanaContiene: a.campana,
          origenContiene: a.origen_crm,
          orden: a.orden,
          limit: a.limite,
        });
        return {
          total_que_cumplen: page.total,
          mostradas: page.items.length,
          llamadas: page.items.map((c) => ({
            hora: new Date(c.startMs).toLocaleString("es-ES", { timeZone: TZ }),
            comercial: c.agent?.name ?? null,
            sentido: c.direction === "out" ? "saliente" : "entrante",
            contacto: fmtPhone(c.number).pretty,
            nombre_contacto: c.contactName,
            fuente: c.source ? c.source.label : null,
            campana: c.source?.campaign ?? null,
            origen_crm: c.source?.crm ?? null,
            venta: c.sale
              ? {
                  fecha: new Date(c.sale.wonMs).toLocaleDateString("es-ES", { timeZone: TZ }),
                  importe_eur: c.sale.price,
                }
              : null,
            rellamada: c.callback
              ? {
                  estado: c.callback.state,
                  alerta: c.callback.state === "olvidada" ? "🚨 nadie le ha vuelto a llamar" : null,
                  pidio: c.callback.when,
                  vence: new Date(c.callback.dueMs).toLocaleString("es-ES", { timeZone: TZ }),
                }
              : null,
            cita: c.appointment
              ? citaOut(c.appointment.type, c.appointment.ms, c.appointment.hasTime, c.appointment.detail)
              : null,
            programas_consultados: c.programs?.length ? programNames(c.programs) : null,
            contestada: c.answered,
            estado: c.state,
            conversacion: fmtDuration(c.talk),
            conversacion_s: c.talk,
            nueva: c.isNew,
            id: c.id,
            escuchar: c.record ? listenUrl(c.id, c.startMs) : null,
          })),
        };
      }),
  );

  server.registerTool(
    "historial_numero",
    {
      title: "Historial de un número",
      description: "Todas las llamadas con un teléfono concreto y cuándo fue la primera conversación.",
      inputSchema: { numero: z.string().min(6) },
      annotations: { readOnlyHint: true },
    },
    ({ numero }) =>
      guard(() => {
        const h = numberHistory(db, numero);
        if (!h || h.calls.length === 0)
          return { numero, llamadas: 0, mensaje: "No hay llamadas con ese número" };
        const lead = h.lead;
        return {
          numero: fmtPhone(h.number).pretty,
          lead: lead
            ? {
                fuente: lead.source?.label ?? null,
                campana: lead.source?.campaign ?? null,
                origen_crm: lead.source?.crm ?? null,
                curso: lead.course,
                estado: lead.status,
                etapa: lead.stage,
                oferta: lead.offer || (lead.offerMs ? "sí" : null),
                motivo_perdida: lead.lostReason,
                precio: lead.price,
                alta_en_crm: lead.createdMs
                  ? new Date(lead.createdMs).toLocaleString("es-ES", { timeZone: TZ })
                  : null,
                deals: lead.deals,
              }
            : "no está en el CRM",
          primera_conversacion: h.firstTalkMs
            ? new Date(h.firstTalkMs).toLocaleString("es-ES", { timeZone: TZ })
            : null,
          total_llamadas: h.calls.length,
          llamadas: h.calls.map((c) => ({
            id: c.id,
            hora: new Date(c.startMs).toLocaleString("es-ES", { timeZone: TZ }),
            comercial: c.agent?.name ?? null,
            contestada: c.answered,
            conversacion: fmtDuration(c.talk),
            nueva: c.isNew,
            escuchar: c.record && c.answered ? listenUrl(c.id, c.startMs) : null,
          })),
        };
      }),
  );

  server.registerTool(
    "jornada",
    {
      title: "Jornada de un comercial",
      description:
        "Cómo fue el día de un comercial: primera y última llamada, tramos conectado a Ringover, huecos largos sin llamar y métricas del día.",
      inputSchema: { comercial: z.string(), fecha: day.optional() },
      annotations: { readOnlyHint: true },
    },
    ({ comercial, fecha }) =>
      guard(() => {
        const who = resolveAgent(comercial);
        if (who.id === undefined) throw new PeriodError("Indica un comercial");
        const d = fecha ?? today();
        resolvePeriod(d, d);
        const t = timeline(db, who.id, d);
        const hhmm = (ms: number) =>
          new Date(ms).toLocaleTimeString("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
        const gaps: { desde: string; hasta: string; minutos: number }[] = [];
        for (let i = 1; i < t.calls.length; i++) {
          const prev = t.calls[i - 1];
          const cur = t.calls[i];
          if (!prev || !cur) continue;
          const gap = (cur.startMs - prev.endMs) / 60_000;
          if (gap >= 30)
            gaps.push({ desde: hhmm(prev.endMs), hasta: hhmm(cur.startMs), minutos: Math.round(gap) });
        }
        return {
          comercial: who.name,
          fecha: d,
          primera_llamada: t.calls[0] ? hhmm(t.calls[0].startMs) : null,
          ultima_llamada: t.calls.at(-1) ? hhmm((t.calls.at(-1) as { startMs: number }).startMs) : null,
          tramos_conectado: t.segments.map((s) => ({
            desde: hhmm(s.startMs),
            hasta: hhmm(s.endMs),
            no_molestar: s.snoozed,
          })),
          huecos_de_30_min_o_mas_sin_llamar: gaps,
          metricas: readable(metricsFor(db, d, d, who.id).metrics),
        };
      }),
  );

  server.registerTool(
    "estado_ahora",
    {
      title: "Quién está conectado ahora",
      description:
        "Estado en vivo del equipo (o de un grupo de comerciales): conectado, en llamada o en no molestar, y sus llamadas de hoy.",
      inputSchema: { comerciales: comercialesArg },
      annotations: { readOnlyHint: true },
    },
    ({ comerciales }) =>
      guard(() => {
        const live = liveTeam(db, extra());
        const who = resolveWho(undefined, comerciales);
        const keep = who.ids ? new Set(who.ids) : null;
        return {
          estado_presencia: live.status.presenceStatus,
          ...(who.ids ? { grupo: who.names } : {}),
          comerciales: live.agents
            .filter((a) => !keep || keep.has(a.agent.id))
            .map((a) => ({
              comercial: a.agent.name,
              estado: !a.live.connected
                ? "desconectado"
                : a.live.inCall
                  ? "en llamada"
                  : a.live.snoozed
                    ? "no molestar"
                    : "disponible",
              desde: new Date(a.live.sinceMs).toLocaleTimeString("es-ES", {
                timeZone: TZ,
                hour: "2-digit",
                minute: "2-digit",
              }),
              llamadas_hoy: a.today.llamadas,
              tiempo_en_llamada_hoy: fmtDuration(a.today.tiempo_llamada),
            })),
        };
      }),
  );

  server.registerTool(
    "comerciales",
    {
      title: "Lista de comerciales",
      description: "Comerciales con llamadas registradas (id, nombre y email).",
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(() => ({
        comerciales: [...agentRefs(db).values()]
          .filter((a) => a.id !== UNASSIGNED)
          .map((a) => ({ id: a.id, nombre: a.name, email: a.email })),
      })),
  );

  server.registerTool(
    "definiciones",
    {
      title: "Cómo se calcula cada métrica",
      description: "Definición exacta de cada métrica y frescura de los datos.",
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(() => {
        const s = dataStatus(db, extra());
        return {
          zona_horaria: TZ,
          umbrales: { conversacion_larga_s: LARGA_S, conversacion_corta_s: CORTA_S },
          metricas: METRICS.map((m) => ({ clave: m.key, nombre: m.label, definicion: m.definition })),
          notas: [
            "Una llamada contestada exige conversación real (más de 0 s hablados).",
            "Las llamadas sin número externo (internas) no cuentan.",
            "Los números se casan por sus últimos 9 dígitos.",
            "Cita agendada (📅): según la IA, comercial y estudiante quedaron en una próxima conversación con un día concreto (otra llamada para resolver dudas o ver la propuesta, videollamada, entrevista, visita…) y en la llamada el comercial llegó a presentar el programa. «Ahora no puedo, llámame mañana a las 12» (no hubo presentación), «llámame luego» o «esta tarde» sin hora no cuentan: eso es una rellamada.",
            "Programa consultado: por el que pregunta la persona en la llamada, según la IA (ia, fs, ds, cs u otro). El «curso» del CRM es el del formulario por el que entró.",
            "Cita y programa existen desde el 9-dic-2026 (versión 4 del análisis); 'con_dato' dice cuántas llamadas del periodo los tienen.",
          ],
          datos: {
            llamadas_actualizadas: s.callsSyncedMs ? new Date(s.callsSyncedMs).toISOString() : null,
            historico_desde: s.historyFromMs ? new Date(s.historyFromMs).toISOString().slice(0, 10) : null,
            conexion_medida_desde: s.presenceSinceMs ? new Date(s.presenceSinceMs).toISOString() : null,
            estado_medicion_conexion: s.presenceStatus,
          },
        };
      }),
  );

  // ── Herramientas de análisis ───────────────────────────────────────────────

  server.registerTool(
    "alertas",
    {
      title: "Señales del día",
      description:
        "Qué está pasando hoy (o un día concreto): comerciales por debajo o por encima de SU PROPIA media, sin llamadas, conectados sin llamar, demasiadas conversaciones cortas o buenas primeras conversaciones. Se puede limitar a un grupo.",
      inputSchema: { fecha: day.optional(), comerciales: comercialesArg },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ fecha, comerciales }) =>
      guard(() => {
        const d = fecha ?? today();
        resolvePeriod(d, d);
        const who = resolveWho(undefined, comerciales);
        const a = alerts(db, d, Date.now(), who.ids);
        return {
          fecha: d,
          ...(who.ids ? { grupo: who.names } : {}),
          comparado_con: a.referencia,
          total: a.alertas.length,
          alertas: a.alertas,
        };
      }),
  );

  server.registerTool(
    "seguimientos_pendientes",
    {
      title: "Seguimientos pendientes",
      description:
        "Lo que hay que llamar hoy, del equipo, de un comercial o de un grupo: primero las 🚨 rellamadas olvidadas (la persona pidió que se le llamara en otro momento, ya pasó y nadie le ha llamado; las más retrasadas primero) y después los leads con una primera conversación buena a los que nadie ha vuelto a llamar desde hace días (los más calientes primero).",
      inputSchema: {
        minutos_minimos: z
          .number()
          .min(1)
          .max(60)
          .default(5)
          .describe("Duración mínima de la primera conversación"),
        dias_sin_llamar: z.number().int().min(1).max(30).default(3),
        ultimos_dias: z.number().int().min(3).max(120).default(30).describe("Hasta cuántos días atrás mirar"),
        comercial: comercialArg,
        comerciales: comercialesArg,
        limite: z.number().int().min(1).max(100).default(25),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const who = resolveWho(a.comercial, a.comerciales);
        const r = pendingFollowUps(db, {
          minSeconds: a.minutos_minimos * 60,
          daysWithout: a.dias_sin_llamar,
          lookbackDays: a.ultimos_dias,
          who: who.ids,
          limit: a.limite,
        });
        const olvidadas = forgottenCallbacks(db, {
          lookbackDays: a.ultimos_dias,
          who: who.ids,
          limit: a.limite,
        });
        return {
          comercial: who.name,
          rellamadas_olvidadas: {
            criterio:
              "🚨 Pidió que se le llamara en otro momento (según el análisis con IA), ya pasó hace más de 2 h y nadie le ha vuelto a llamar",
            total: olvidadas.total,
            rellamadas: olvidadas.rellamadas,
          },
          criterio: `Primera conversación de ${a.minutos_minimos}+ min en los últimos ${a.ultimos_dias} días y sin ninguna llamada después durante ${a.dias_sin_llamar}+ días`,
          total: r.total,
          mostrados: r.seguimientos.length,
          seguimientos: r.seguimientos,
        };
      }),
  );

  server.registerTool(
    "mejores_horas",
    {
      title: "Mejores horas para llamar",
      description:
        "Tasa de contacto (qué porcentaje contesta) por día de la semana y hora, para saber cuándo llamar, del equipo, de un comercial o de un grupo. Por defecto, las últimas 4 semanas.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const [from, to] = pickRange(a, [addDays(today(), -27), today()]);
        resolvePeriod(from, to);
        const who = resolveWho(a.comercial, a.comerciales);
        return {
          comercial: who.name,
          periodo: { desde: from, hasta: to },
          ...bestHours(db, from, to, who.ids),
        };
      }),
  );

  server.registerTool(
    "comparar_comerciales",
    {
      title: "Comparar comerciales",
      description:
        "Comparativa lado a lado de varios comerciales en un periodo, con ratios (tasa de contacto, media por conversación, % de +15 min) para comparar a gente con distinto volumen. Sin nombres, compara a todo el equipo.",
      inputSchema: {
        comerciales: z.array(z.string()).max(20).optional(),
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const [from, to] = pickRange(a, [today(), today()]);
        resolvePeriod(from, to);
        let ids: number[];
        if (a.comerciales?.length) ids = resolveWho(undefined, a.comerciales).ids as number[];
        else
          ids = overview(db, from, to, extra())
            .agents.map((r) => r.agent.id)
            .filter((id) => id !== UNASSIGNED);
        return compareAgents(db, ids, from, to);
      }),
  );

  // ── Análisis de cada llamada con IA ────────────────────────────────────────
  const analysisState = (): AnalysisStatus =>
    ctx.analysisStatus?.() ?? {
      enabled: false,
      model: null,
      minSeconds: 60,
      source: "transcripcion",
      pending: 0,
      errors: 0,
      analyzedToday: 0,
      costTodayUsd: 0,
      lastError: null,
    };
  const stateText = (st: AnalysisStatus) =>
    st.enabled
      ? st.source === "transcripcion"
        ? `activo (${st.model}); se analizan todas las contestadas en cuanto Ringover tiene su transcripción (la IA lee el texto)`
        : `activo (${st.model}); se analizan las contestadas de ${st.minSeconds} s o más, unos minutos después de terminar`
      : "desactivado: falta la clave de OpenRouter en el servidor";
  const brief = (a: CallAnalysis) => ({
    id: a.llamada.id,
    fecha: a.llamada.fecha,
    comercial: a.llamada.comercial,
    fuente: a.llamada.fuente?.nombre ?? null,
    duracion: a.duracion.conversacion,
    nota: a.calificacion?.nota ?? null,
    interes_estudiante: a.interes_estudiante,
    resumen: a.resumen,
    objeciones: a.objeciones.map((o) => `${o.categoria}${o.resuelta ? " (resuelta)" : ""}: ${o.detalle}`),
    siguiente_paso: a.discurso_vendedor.siguiente_paso,
    programas_consultados: a.version >= 4 ? programNames(a.programas) : "sin dato (análisis anterior)",
    cita: a.cita?.momento
      ? citaOut(a.cita.tipo, Date.parse(a.cita.momento), !!a.cita.hora, a.cita.detalle)
      : a.version >= 4
        ? null
        : "sin dato (análisis anterior)",
    rellamada: a.rellamada
      ? {
          pidio: a.rellamada.cuando,
          vence: a.rellamada.vence,
          estado: a.rellamada.estado,
          alerta: a.rellamada.estado === "olvidada" ? "🚨 nadie le ha vuelto a llamar" : null,
        }
      : null,
    temas: a.temas,
    escuchar: a.llamada.grabacion ? listenUrl(a.llamada.id, Date.parse(a.llamada.fecha)) : null,
  });
  const objectionKeys = Object.keys(OBJECTION_CATEGORIES) as [
    keyof typeof OBJECTION_CATEGORIES,
    ...(keyof typeof OBJECTION_CATEGORIES)[],
  ];

  server.registerTool(
    "analisis_llamadas",
    {
      title: "Análisis de cada llamada (IA)",
      description:
        "El JSON de cada llamada que la IA ha escuchado: duración, objeciones del estudiante (categoría, frase literal y si se resolvió), discurso del comercial (argumentos, fases, siguiente paso, puntos fuertes y a mejorar), nota de 0 a 10 con desglose por fase, temas normalizados, programas por los que pregunta y si quedaron en una cita (próxima conversación con día). Del equipo, de un comercial o de un grupo, con filtros por nota, tema, objeción, cita o programa. Sin fechas, hoy.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
        nota_min: z.number().min(0).max(10).optional(),
        nota_max: z.number().min(0).max(10).optional(),
        tema: z.string().optional().describe("Solo llamadas en las que se habló de este tema"),
        objecion: z
          .enum(objectionKeys)
          .optional()
          .describe(`Solo llamadas con esta objeción: ${objectionKeys.join(", ")}`),
        // Algunos clientes (o una lista de herramientas guardada de antes) lo mandan como texto.
        cita: z
          .union([z.boolean(), z.enum(["true", "false", "sí", "si", "no"])])
          .optional()
          .describe("true = solo las que acabaron con cita agendada"),
        programa: z
          .enum(programKeys)
          .optional()
          .describe(`Solo las que preguntan por este programa: ${programKeys.join(", ")}`),
        detalle: z
          .enum(["resumido", "completo"])
          .default("resumido")
          .describe("'completo' devuelve el JSON entero de cada llamada (ocupa más contexto)"),
        limite: z.number().int().min(1).max(100).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const [from, to] = pickRange(a, [today(), today()]);
        const who = resolveWho(a.comercial, a.comerciales);
        const st = analysisState();
        const l = analysisList(
          db,
          {
            from,
            to,
            who: who.ids,
            notaMin: a.nota_min,
            notaMax: a.nota_max,
            tema: a.tema,
            objecion: a.objecion,
            cita: a.cita === true || a.cita === "true" || a.cita === "sí" || a.cita === "si" || undefined,
            programa: a.programa,
            limit: a.limite,
          },
          st,
        );
        return {
          periodo: l.periodo,
          ambito: who.name,
          estado: stateText(st),
          llamadas_analizables: l.elegibles,
          analizadas: l.analizadas,
          pendientes: l.pendientes,
          mostradas: l.llamadas.length,
          llamadas: a.detalle === "completo" ? l.llamadas : l.llamadas.map(brief),
        };
      }),
  );

  server.registerTool(
    "objeciones_y_temas",
    {
      title: "Objeciones, temas y notas (IA)",
      description:
        "Lo agregado de las llamadas analizadas por la IA en un periodo: objeciones más frecuentes (con ejemplos reales y cuántas se resolvieron), temas más hablados, nota media global y por fase, nota media y citas agendadas por comercial, citas agendadas por tipo, programas por los que preguntan (y cuántas citas salen de cada uno) e interés de los estudiantes. Del equipo, de un comercial o de un grupo. Por defecto, los últimos 7 días.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comercial: comercialArg,
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const [from, to] = pickRange(a, periodRange("ultimos_7_dias"));
        const who = resolveWho(a.comercial, a.comerciales);
        return {
          ambito: who.name,
          estado: stateText(analysisState()),
          ...analysisSummary(db, { from, to, who: who.ids }),
        };
      }),
  );

  server.registerTool(
    "calidad_por_fuente",
    {
      title: "Calidad de los leads por fuente",
      description:
        "Compara la calidad de los leads según de dónde vinieron (Google Ads, Meta, TikTok, SEO…): de los que entraron en el periodo, cuántos se llamaron y se contactaron, conversaciones de 5 min o más, minutos hasta la primera llamada, ofertas, ventas, facturación, datos falsos, «no contesta», motivos de pérdida y lo que dijo la IA (nota e interés). Cada fuente trae debajo su desglose por campaña (o por origen, si no es de pago): las 10 con más leads, o todas si se pide una sola 'fuente'. Por defecto, los últimos 30 días.",
      inputSchema: {
        periodo,
        desde: day.optional(),
        hasta: day.optional(),
        comerciales: comercialesArg,
        fuente: z
          .enum(Object.keys(SOURCES) as [keyof typeof SOURCES])
          .optional()
          .describe(
            "Solo esta fuente, con todas sus campañas (p. ej. meta_ads para ver qué campaña de Meta funciona)",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) =>
      guard(() => {
        const [from, to] = pickRange(a, periodRange("ultimos_30_dias"));
        const who = resolveWho(undefined, a.comerciales);
        const q = sourceQuality(db, { from, to, who: who.ids });
        const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : null);
        const metrics = (r: Omit<(typeof q.fuentes)[number], "campanas">) => ({
          leads: r.leads,
          contactados: pct(r.contactados, r.leads),
          conversacion_5min: pct(r.conversacion5, r.leads),
          primera_llamada_min: r.primera_llamada_min,
          con_oferta: pct(r.con_oferta, r.leads),
          ventas: r.ganados,
          conversion: r.leads ? `${Math.round((r.ganados / r.leads) * 1000) / 10}%` : null,
          facturacion_eur: r.facturacion,
          datos_falsos: pct(r.datos_falsos, r.leads),
          no_contesta: pct(r.no_contesta, r.leads),
          motivos_perdida: r.motivos_perdida,
          nota_ia: r.nota_ia,
          interes_alto: pct(r.interes_alto, r.leads),
          objecion_principal: r.objecion_principal,
        });
        const maxCampaigns = a.fuente ? Number.POSITIVE_INFINITY : 10;
        const row = (r: (typeof q.fuentes)[number]) => ({
          fuente: r.nombre,
          ...metrics(r),
          ...(r.campanas
            ? {
                campanas: r.campanas.slice(0, maxCampaigns).map((c) => ({
                  campana: c.nombre,
                  id: c.campana_id,
                  ...metrics(c),
                  motivos_perdida: c.motivos_perdida.slice(0, 1),
                })),
                ...(r.campanas.length > maxCampaigns
                  ? { campanas_no_mostradas: r.campanas.length - maxCampaigns }
                  : {}),
              }
            : {}),
        });
        return {
          periodo: q.periodo,
          ambito: who.name,
          nota: "Cohorte: leads que entraron en el CRM en el periodo. La importación en bloque va aparte y no cuenta en el total.",
          crm_actualizado_hasta: q.crm_hasta_ms ? new Date(q.crm_hasta_ms).toISOString().slice(0, 10) : null,
          origen_datos:
            q.crm_origen === "crm"
              ? "ActiveCampaign (el CRM)"
              : q.crm_origen === "center"
                ? "4Geeks Center"
                : q.crm_origen === "hoja"
                  ? "hoja S2L del CRM"
                  : null,
          total: row(q.total),
          por_fuente: q.fuentes.filter((r) => !a.fuente || r.fuente === a.fuente).map(row),
        };
      }),
  );

  server.registerTool(
    "escuchar_llamada",
    {
      title: "Escuchar una llamada (IA)",
      description:
        "Responde a una pregunta sobre lo que se dijo en una llamada (por ejemplo «¿qué objeción puso?» o «¿le dio el precio?») o, sin pregunta, devuelve su transcripción con quién habla (Comercial / Cliente) y en qué minuto. Usa la transcripción que ya hace Ringover; si una llamada no la tiene, la IA escucha la grabación. Devuelve también el enlace para escucharla en el panel. La llamada se indica por su id (de 'llamadas', 'historial_numero' o 'analisis_llamadas') o por teléfono (la última contestada con ese número).",
      inputSchema: {
        id: z.number().int().positive().optional().describe("Id de la llamada"),
        numero: z.string().optional().describe("Teléfono: se usa su última llamada contestada con grabación"),
        pregunta: z
          .string()
          .max(500)
          .optional()
          .describe("Qué quieres saber; sin pregunta, la transcripción"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (a) =>
      guard(async () => {
        let id = a.id;
        if (!id && a.numero) {
          const h = numberHistory(db, a.numero);
          id = h?.calls.find((c) => c.answered && c.record)?.id;
          if (!id) throw new PeriodError("Ese teléfono no tiene llamadas contestadas con grabación");
        }
        if (!id) throw new PeriodError("Indica el id de la llamada o un teléfono");
        const c = callById(db, id);
        if (!c) throw new PeriodError("No encuentro esa llamada");
        if (!c.record) throw new PeriodError("Esa llamada no tiene grabación");
        const llamada = {
          id: c.id,
          hora: new Date(c.startMs).toLocaleString("es-ES", { timeZone: TZ }),
          comercial: c.agent?.name ?? null,
          contacto: fmtPhone(c.number).pretty,
          conversacion: fmtDuration(c.talk),
          fuente: c.source?.label ?? null,
          escuchar: listenUrl(c.id, c.startMs),
          audio: ctx.audioLink?.(c.id).url ?? null,
        };
        if (!ctx.listen)
          return {
            llamada,
            aviso:
              "La IA de audio está desactivada (falta la clave de OpenRouter). Usa el enlace 'escuchar' para oírla en el panel.",
          };
        const r = await ctx.listen(c.id, a.pregunta);
        return r.transcript
          ? { llamada, transcripcion: r.text, modelo: r.model }
          : { llamada, pregunta: a.pregunta, respuesta: r.text, modelo: r.model };
      }),
  );

  /** La llamada de 'id' o, si no, la última contestada con grabación de 'numero'. */
  const recordedCall = (id?: number, numero?: string) => {
    let cid = id;
    if (!cid && numero) {
      const h = numberHistory(db, numero);
      cid = h?.calls.find((c) => c.answered && c.record)?.id;
      if (!cid) throw new PeriodError("Ese teléfono no tiene llamadas contestadas con grabación");
    }
    if (!cid) throw new PeriodError("Indica el id de la llamada o un teléfono");
    const c = callById(db, cid);
    if (!c) throw new PeriodError("No encuentro esa llamada");
    if (!c.record) throw new PeriodError("Esa llamada no tiene grabación");
    return c;
  };
  const clockArg = (what: string) =>
    z
      .union([z.number().int().min(0), z.string().max(10)])
      .optional()
      .describe(`${what}: segundos (95) o minuto:segundo ("1:35"), como los marca la transcripción`);

  server.registerTool(
    "audio_llamada",
    {
      title: "Audio de una llamada (MP3)",
      description: `Da la grabación de una llamada para oírla o descargarla: un enlace al MP3 que se abre en el navegador sin iniciar sesión y otro que lo descarga. Valen 2 horas y dejan de valer si se revoca tu acceso. Puede ser la llamada entera, un trozo ('desde' y 'hasta', por ejemplo el minuto que marca la transcripción de 'escuchar_llamada') o el momento en que se habla de algo ('tema', por ejemplo «la objeción del precio»: la IA lo busca en la transcripción y corta ese trozo, y dice si se habla de ello en otros momentos). Con incluir_audio=true el audio va también dentro de la respuesta (Claude Code lo guarda como un archivo MP3), hasta ${MAX_INLINE_LABEL} por respuesta: si es más largo, va la primera parte y 'siguiente_parte' dice desde dónde pedir la siguiente. Claude no oye el audio: para saber qué se dijo usa 'escuchar_llamada'. La llamada se indica por su id o por teléfono (la última contestada con grabación).`,
      inputSchema: {
        id: z.number().int().positive().optional().describe("Id de la llamada"),
        numero: z.string().optional().describe("Teléfono: se usa su última llamada contestada con grabación"),
        desde: clockArg("Desde qué momento"),
        hasta: clockArg("Hasta qué momento"),
        tema: z
          .string()
          .min(2)
          .max(200)
          .optional()
          .describe(
            "En vez de 'desde'/'hasta': de qué se habla en el trozo que quieres (p. ej. «la objeción del precio», «cuando agendan la cita»); la IA lo busca en la transcripción",
          ),
        // Algunos clientes (o una lista de herramientas guardada de antes) lo mandan como texto.
        incluir_audio: z
          .union([z.boolean(), z.enum(["true", "false", "sí", "si", "no"])])
          .optional()
          .describe(
            `true = mete también el audio en la respuesta (hasta ${MAX_INLINE_LABEL}; si es más largo, en partes)`,
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (a) => {
      try {
        // Fuera de /mcp (p. ej. el catálogo del panel) no hay acceso al que ligar el enlace.
        if (!ctx.audioLink)
          throw new PeriodError("El audio solo se puede pedir por el MCP con un acceso válido");
        const audioLink = ctx.audioLink;
        const topic = a.tema?.trim();
        if (topic && (a.desde !== undefined || a.hasta !== undefined))
          throw new PeriodError("Usa 'tema' o 'desde'/'hasta', no los dos a la vez");
        const c = recordedCall(a.id, a.numero);
        let fromS = parseClock(a.desde);
        let toS = parseClock(a.hasta);
        if (fromS === null) throw new PeriodError(`No entiendo 'desde' (${a.desde}): usa segundos o "m:ss"`);
        if (toS === null) throw new PeriodError(`No entiendo 'hasta' (${a.hasta}): usa segundos o "m:ss"`);
        if (fromS !== undefined && toS !== undefined && toS <= fromS)
          throw new PeriodError("'hasta' tiene que ser después de 'desde'");
        // La grabación empieza al descolgar: dura lo que la conversación.
        const length = c.talk || c.total;
        if (fromS !== undefined && length && fromS >= length)
          throw new PeriodError(`La llamada dura ${clock(length)}: 'desde' se pasa del final`);
        let tema: Record<string, unknown> | undefined;
        if (topic) {
          if (!ctx.findMoments)
            throw new PeriodError(
              "Buscar por tema necesita la IA, que no está activada en este servidor: usa 'desde' y 'hasta' (los minutos salen en la transcripción de 'escuchar_llamada')",
            );
          let found: Awaited<ReturnType<NonNullable<McpContext["findMoments"]>>>;
          try {
            found = await ctx.findMoments(c.id, topic);
          } catch (e) {
            throw new PeriodError(
              `No he podido buscar «${topic}» en la llamada (${e instanceof Error ? e.message : String(e)}). Prueba otra vez o usa 'desde' y 'hasta'.`,
            );
          }
          const [best, ...others] = found.moments;
          if (!best)
            throw new PeriodError(
              `En la transcripción de esta llamada no encuentro que se hable de «${topic}». Pide la transcripción con 'escuchar_llamada' o usa 'desde' y 'hasta'.`,
            );
          fromS = best.fromS;
          toS = best.toS;
          tema = {
            buscado: topic,
            encontrado: best.summary,
            ...(others.length
              ? {
                  otros_momentos: others.map((m) => ({
                    desde: clock(m.fromS),
                    hasta: clock(m.toS),
                    que: m.summary,
                  })),
                }
              : {}),
            modelo: found.model,
          };
        }
        const clipped = fromS !== undefined || toS !== undefined;
        const clip = clipped ? { fromS: fromS ?? 0, toS } : undefined;
        const link = audioLink(c.id, clip);
        const want =
          a.incluir_audio === true ||
          a.incluir_audio === "true" ||
          a.incluir_audio === "sí" ||
          a.incluir_audio === "si";
        const out: Record<string, unknown> = {
          llamada: {
            id: c.id,
            hora: new Date(c.startMs).toLocaleString("es-ES", { timeZone: TZ }),
            comercial: c.agent?.name ?? null,
            contacto: fmtPhone(c.number).pretty,
            conversacion: fmtDuration(c.talk),
            fuente: c.source?.label ?? null,
          },
          trozo: clipped
            ? { desde: clock(fromS ?? 0), hasta: toS !== undefined ? clock(toS) : "final" }
            : "entera",
          ...(tema ? { tema } : {}),
          oir: link.url,
          descargar: `${link.url}&dl=1`,
          caduca: new Date(link.expMs).toLocaleString("es-ES", { timeZone: TZ }),
          panel: listenUrl(c.id, c.startMs),
          nota: "Quien tenga el enlace puede oír la llamada hasta que caduque: compártelo solo con quien deba oírla.",
        };
        const content: (
          | { type: "text"; text: string }
          | { type: "audio"; data: string; mimeType: string }
        )[] = [];
        if (want) {
          if (!ctx.recording) {
            out.audio_en_la_respuesta = "No disponible en este servidor; usa el enlace.";
          } else {
            // Como mucho MAX_INLINE_AUDIO_S por respuesta: lo que pase va en la parte siguiente.
            const start = fromS ?? 0;
            const end = Math.min(toS ?? Number.POSITIVE_INFINITY, start + MAX_INLINE_AUDIO_S);
            const buf = await ctx.recording(c.record as string);
            const part = cutMp3(buf, start, end);
            if (!part) throw new PeriodError("Ese trozo queda fuera de la grabación");
            const kb = Math.round(part.data.length / 1024);
            const more = (toS ?? part.totalS) - part.endS > 1;
            if (part.data.length > MAX_INLINE_AUDIO_BYTES) {
              out.audio_en_la_respuesta = "No: el trozo pesa demasiado. Pide uno más corto o usa el enlace.";
            } else {
              out.audio_en_la_respuesta = more
                ? `Sí, la primera parte: ${clock(part.startS)}-${clock(part.endS)} (${kb} KB). Dentro de una respuesta van como mucho ${MAX_INLINE_LABEL}: para seguir, pide desde "${clock(part.endS)}".`
                : `Sí: ${clock(part.startS)}-${clock(part.endS)} (${kb} KB)`;
              if (more)
                out.siguiente_parte = {
                  desde: clock(part.endS),
                  ...(toS !== undefined ? { hasta: clock(toS) } : {}),
                };
              content.push({
                type: "audio",
                data: Buffer.from(part.data).toString("base64"),
                mimeType: "audio/mpeg",
              });
            }
          }
        }
        return { content: [{ type: "text" as const, text: JSON.stringify(out) }, ...content] };
      } catch (e) {
        if (e instanceof PeriodError) return fail(e.message);
        if (e instanceof RecordingGone) return fail(e.message);
        throw e;
      }
    },
  );

  server.registerTool(
    "informe",
    {
      title: "Informe listo para compartir",
      description:
        "Genera un informe en Markdown (diario o semanal) del equipo o de un grupo de comerciales: resumen, métricas con su variación, tabla por comercial, señales del día, seguimientos pendientes y mejores horas. Pensado para pegar en Slack o en un email.",
      inputSchema: {
        tipo: z.enum(["diario", "semanal"]).default("diario"),
        fecha: day.optional(),
        comerciales: comercialesArg,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ tipo, fecha, comerciales }) => {
      try {
        const who = resolveWho(undefined, comerciales);
        const md = buildReport(db, tipo, fecha ?? today(), extra(), who.ids ? who : undefined);
        return Promise.resolve({ content: [{ type: "text" as const, text: md }] });
      } catch (e) {
        if (e instanceof PeriodError) return Promise.resolve(fail(e.message));
        throw e;
      }
    },
  );

  // ── Recursos ───────────────────────────────────────────────────────────────
  server.registerResource(
    "definiciones",
    "ringover://definiciones",
    {
      title: "Cómo se calcula cada métrica",
      description: "Definiciones exactas y umbrales",
      mimeType: "text/markdown",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: [
            "# Métricas de llamadas · Ringover 4Geeks",
            "",
            ...METRICS.map((m) => `- **${m.label}**: ${m.definition}`),
            "",
            `Umbrales: conversación larga ≥ ${LARGA_S / 60} min; corta < ${CORTA_S / 60} min (solo contestadas). Zona horaria: ${TZ}.`,
          ].join("\n"),
        },
      ],
    }),
  );
  resources.push({
    uri: "ringover://definiciones",
    name: "Definiciones",
    description: "Cómo se calcula cada métrica",
  });

  server.registerResource(
    "comerciales",
    "ringover://comerciales",
    {
      title: "Comerciales",
      description: "Lista de comerciales con id y email",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            [...agentRefs(db).values()]
              .filter((a) => a.id !== UNASSIGNED)
              .map((a) => ({ id: a.id, nombre: a.name, email: a.email })),
            null,
            2,
          ),
        },
      ],
    }),
  );
  resources.push({ uri: "ringover://comerciales", name: "Comerciales", description: "Lista de comerciales" });

  // ── Prompts (aparecen como comandos en Claude) ───────────────────────────
  const prompt = (
    name: string,
    title: string,
    description: string,
    argsSchema: Record<string, z.ZodType<string | undefined>>,
    text: (a: Record<string, string | undefined>) => string,
  ) => {
    prompts.push({ name, title, description, params: Object.keys(argsSchema) });
    const cb = (a: Record<string, string | undefined>) => ({
      messages: [{ role: "user" as const, content: { type: "text" as const, text: text(a) } }],
    });
    server.registerPrompt(name, { title, description, argsSchema: argsSchema as never }, cb as never);
  };
  prompt(
    "informe_diario",
    "Informe diario",
    "Resumen del día con conclusiones y acciones",
    { fecha: z.string().optional().describe("AAAA-MM-DD; por defecto hoy") },
    (a) =>
      `Usa la herramienta 'informe' (tipo diario${a.fecha ? `, fecha ${a.fecha}` : ""}) y también 'alertas'. Preséntame el informe y termina con: 3 conclusiones clave y 3 acciones concretas para mañana, nombrando a las personas.`,
  );
  prompt(
    "informe_semanal",
    "Informe semanal",
    "La semana del equipo, tendencias y prioridades",
    { fecha: z.string().optional().describe("Un día de la semana a analizar (AAAA-MM-DD)") },
    (a) =>
      `Usa 'informe' (tipo semanal${a.fecha ? `, fecha ${a.fecha}` : ""}), 'comparar_comerciales' para esa semana y 'mejores_horas'. Resume la semana, quién mejora y quién necesita apoyo (comparando a cada uno con su propia media), y propón prioridades para la semana que viene.`,
  );
  prompt(
    "revisar_comercial",
    "Revisar a un comercial",
    "Cómo le va a una persona, con datos y recomendaciones",
    { comercial: z.string().describe("Nombre o email del comercial") },
    (a) =>
      `Analiza a ${a.comercial}: usa 'resumen' de esta semana y de la anterior, 'jornada' de hoy, 'mejores_horas' y 'seguimientos_pendientes' filtrando por esa persona. Dame fortalezas, puntos de mejora y 3 recomendaciones concretas. Compárale con su propia media, no con los demás.`,
  );
  prompt(
    "revisar_grupo",
    "Revisar a un grupo",
    "Cómo le va a un grupo de comerciales, juntos y por separado",
    { comerciales: z.string().describe("Nombres o emails separados por comas") },
    (a) =>
      `Analiza al grupo formado por ${a.comerciales}: usa 'resumen' con comerciales=[${a.comerciales}] para esta semana, 'comparar' del grupo con la semana pasada, 'comparar_comerciales' entre ellos y 'seguimientos_pendientes' del grupo. Dime cómo va el grupo, quién tira y quién necesita apoyo (comparando a cada uno con su propia media) y 3 acciones concretas.`,
  );
  prompt(
    "coaching_llamadas",
    "Coaching de llamadas",
    "Qué frena las ventas y cómo mejorar el discurso, con ejemplos reales",
    { comercial: z.string().optional().describe("Opcional: solo esta persona") },
    (a) =>
      `Usa 'objeciones_y_temas' de los últimos 7 días${a.comercial ? ` para ${a.comercial}` : ""} y 'analisis_llamadas' de ayer${a.comercial ? ` de ${a.comercial}` : ""} con detalle completo para las 3 notas más bajas y las 3 más altas. Dime: las objeciones que más frenan y cómo responderlas mejor (con citas reales), qué hace distinto quien saca mejor nota, y 3 acciones de coaching concretas${a.comercial ? "" : " por comercial"}.`,
  );
  prompt(
    "seguimientos",
    "Seguimientos de hoy",
    "Leads calientes que nadie ha vuelto a llamar",
    { comercial: z.string().optional().describe("Opcional: solo los de esta persona") },
    (a) =>
      `Usa 'seguimientos_pendientes'${a.comercial ? ` para ${a.comercial}` : ""} y prepara la lista de llamadas prioritarias de hoy, agrupada por comercial, con el número, cuándo fue la primera conversación y cuánto duró.`,
  );

  catalogCache ??= { tools, prompts, resources };
  return server;
}

/** Informe en Markdown (diario o semanal) listo para compartir. */
function buildReport(
  db: DB,
  tipo: "diario" | "semanal",
  fecha: string,
  extra: StatusExtra,
  group?: { ids?: number[]; names: string[] },
): string {
  const from =
    tipo === "diario" ? fecha : addDays(fecha, -((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7));
  const to = tipo === "diario" ? fecha : addDays(from, 6);
  const ids = group?.ids;
  const o = overview(db, from, to, extra, Date.now(), ids);
  const m = o.totals;
  const p = o.previous;
  const pct = (a: number | null, b: number | null) => {
    const d = delta(a, b);
    return d === null ? "—" : `${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}%`;
  };
  const when =
    tipo === "diario"
      ? `${o.period.from}${o.period.partial ? " (en curso)" : ""}`
      : `${o.period.from} → ${o.period.to}${o.period.partial ? " (en curso)" : ""}`;
  const lines: string[] = [
    `# Llamadas España · informe ${tipo} · ${when}`,
    ...(group ? ["", `**Grupo:** ${group.names.join(", ")}`] : []),
    "",
    `**${m.llamadas} llamadas** (${m.nuevas} nuevas, ${m.antiguas} antiguas) · **${fmtDuration(m.tiempo_llamada)}** de conversación · **${m.mas15}** de +15 min (${m.nuevas_mas15} primeras conversaciones).`,
    `_Comparado con ${o.compare.from}${o.compare.from !== o.compare.to ? ` → ${o.compare.to}` : ""} (${o.compare.label})._`,
    "",
    "| Métrica | Valor | Variación |",
    "|---|---:|---:|",
    ...METRICS.map((def) => {
      const v = m[def.key];
      const shown = v === null ? "sin medición" : def.kind === "duration" ? fmtDuration(v) : String(v);
      return `| ${def.label} | ${shown} | ${pct(v, p[def.key])} |`;
    }),
    "",
    "## Por comercial",
    "",
    "| Comercial | Llamadas | Nuevas | En llamada | +15 min | −5 min | Nuevas +15 |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...o.agents
      .filter((a) => a.current.llamadas > 0)
      .map(
        (a) =>
          `| ${a.agent.name} | ${a.current.llamadas} (${pct(a.current.llamadas, a.previous.llamadas)}) | ${a.current.nuevas} | ${fmtDuration(a.current.tiempo_llamada)} | ${a.current.mas15} | ${a.current.menos5} | ${a.current.nuevas_mas15} |`,
      ),
  ];
  const al = alerts(db, to > localDay(Date.now()) ? localDay(Date.now()) : to, Date.now(), ids);
  if (al.alertas.length) {
    const icon = { alta: "🔴", media: "🟠", positiva: "🟢" } as const;
    lines.push(
      "",
      `## Señales (${al.referencia})`,
      "",
      ...al.alertas.map((a) => `- ${icon[a.nivel]} **${a.comercial}** · ${a.señal}: ${a.detalle}`),
    );
  }
  const fc = forgottenCallbacks(db, { lookbackDays: 14, limit: 5, who: ids });
  if (fc.total) {
    lines.push(
      "",
      `## 🚨 Rellamadas olvidadas (${fc.total})`,
      "",
      ...fc.rellamadas.map(
        (r) =>
          `- ${r.numero}${r.contacto ? ` (${r.contacto})` : ""} · ${r.comercial} · pidió «${r.pidio || "más tarde"}» el ${r.llamada} · vencía el ${r.vence}`,
      ),
    );
  }
  const f = pendingFollowUps(db, { limit: 5, who: ids });
  if (f.total) {
    lines.push(
      "",
      `## Seguimientos pendientes (${f.total})`,
      "",
      ...f.seguimientos.map(
        (s) =>
          `- ${s.numero}${s.contacto ? ` (${s.contacto})` : ""} · ${s.comercial} · ${s.duracion} el ${s.primera_conversacion} · ${s.dias_sin_llamar} días sin llamar`,
      ),
    );
  }
  const bh = bestHours(db, addDays(to, -27), to, ids);
  if (bh.mejores_franjas.length) {
    lines.push(
      "",
      "## Mejores franjas para llamar (últimas 4 semanas)",
      "",
      ...bh.mejores_franjas
        .slice(0, 3)
        .map((h) => `- ${h.dia} ${h.hora}: ${h.tasa_contacto} contesta (${h.llamadas} llamadas)`),
    );
  }
  return lines.join("\n");
}
