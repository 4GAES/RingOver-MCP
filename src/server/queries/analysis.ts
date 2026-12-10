import {
  type AnalysisList,
  type AnalysisStatus,
  type AnalysisSummary,
  APPOINTMENT_TYPES,
  type CallAnalysis,
  type CallbackState,
  INTEREST,
  type Interest,
  OBJECTION_CATEGORIES,
  type ObjectionCategory,
  PHASES,
  type Phase,
  PROGRAMS,
  type Program,
} from "../../shared/analysis";
import { contactKey } from "../../shared/format";
import { normalizeTopic } from "../analysis/store";
import type { DB } from "../db";
import { callbackStateSql } from "./callbacks";
import { campaignLabelSql } from "./campaigns";
import { leadSourceOf, saleSql, userWhere, type Who } from "./metrics";
import { resolvePeriod } from "./period";

// Lectura de los análisis para el panel, la API y el MCP.

/** El JSON guardado + la URL de la grabación (se lee de la llamada: así nunca queda desfasada). */
function withRecording(r: {
  data: string;
  record_url?: string | null;
  lead_source?: string | null;
  lead_campaign?: string | null;
  sale_won_ms?: number | null;
  sale_price?: number | null;
  cb_state?: string | null;
}): CallAnalysis {
  const a = JSON.parse(r.data) as CallAnalysis;
  a.llamada.grabacion = r.record_url || null;
  const src = leadSourceOf(r.lead_source ?? null, r.lead_campaign ?? null, null);
  a.llamada.fuente = src ? { clave: src.key, nombre: src.label, campana: src.campaign } : null;
  a.llamada.venta = r.sale_won_ms
    ? { fecha: new Date(r.sale_won_ms).toISOString(), importe_eur: r.sale_price ?? null }
    : null;
  if (a.rellamada) a.rellamada.estado = (r.cb_state as CallbackState | null) ?? null;
  return a;
}

/** Columnas de la llamada que se añaden al JSON guardado al leerlo. */
const SALE = saleSql("c");
const liveCols = (
  now = Date.now(),
) => `c.record_url, ${callbackStateSql("c", now, "a.callback_due_ms")} AS cb_state, c.lead_source, (SELECT ${campaignLabelSql("ld")} FROM lead_deals ld WHERE ld.deal_id = c.lead_deal_id) AS lead_campaign,
  (SELECT ld.won_ms FROM lead_deals ld WHERE ${SALE} ORDER BY ld.won_ms LIMIT 1) AS sale_won_ms,
  (SELECT ld.price FROM lead_deals ld WHERE ${SALE} ORDER BY ld.won_ms LIMIT 1) AS sale_price`;

export interface AnalysisFilters {
  from: string;
  to: string;
  who?: Who;
  notaMin?: number;
  notaMax?: number;
  tema?: string;
  objecion?: ObjectionCategory;
  /** Solo las que acabaron con cita agendada. */
  cita?: boolean;
  /** Solo las que preguntan por este programa. */
  programa?: Program;
  limit?: number;
}

function where(f: AnalysisFilters, now: number) {
  const p = resolvePeriod(f.from, f.to, now);
  const w = ["c.start_ms >= ?", "c.start_ms < ?"];
  const params: (string | number)[] = [p.startMs, p.endMs];
  const u = userWhere(f.who && (typeof f.who === "number" || f.who.length) ? f.who : undefined, "c.user_id");
  if (u) {
    w.push(u.sql);
    params.push(...u.params);
  }
  return { p, w, params };
}

export function analysisList(
  db: DB,
  f: AnalysisFilters,
  status: AnalysisStatus,
  now = Date.now(),
): AnalysisList {
  const { p, w, params } = where(f, now);
  const eligible = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM calls c WHERE ${w.join(" AND ")} AND c.internal = 0 AND c.is_answered = 1
             AND c.incall_s >= ? AND c.record_url IS NOT NULL AND c.record_url <> ''`,
        )
        .get(...params, status.minSeconds) as { n: number }
    ).n,
  );
  const aw = [...w, "a.status = 'ok'"];
  const ap = [...params];
  if (f.notaMin !== undefined) {
    aw.push("a.nota >= ?");
    ap.push(f.notaMin);
  }
  if (f.notaMax !== undefined) {
    aw.push("a.nota <= ?");
    ap.push(f.notaMax);
  }
  if (f.tema) {
    const n = normalizeTopic(f.tema);
    aw.push("a.cdr_id IN (SELECT cdr_id FROM call_topics WHERE slug = ?)");
    ap.push(n?.slug ?? f.tema);
  }
  if (f.objecion) {
    aw.push("a.cdr_id IN (SELECT cdr_id FROM call_objections WHERE categoria = ?)");
    ap.push(f.objecion);
  }
  if (f.cita) aw.push("a.cita_ms IS NOT NULL");
  if (f.programa) {
    aw.push("EXISTS (SELECT 1 FROM json_each(a.data, '$.programas') p WHERE p.value = ?)");
    ap.push(f.programa);
  }
  const base = `FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id WHERE ${aw.join(" AND ")}`;
  const analyzedAll = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id WHERE ${[...w, "a.status = 'ok'"].join(" AND ")}`,
        )
        .get(...params) as { n: number }
    ).n,
  );
  const rows = db
    .prepare(`SELECT a.data, ${liveCols(now)} ${base} ORDER BY c.start_ms DESC LIMIT ?`)
    .all(...ap, Math.min(Math.max(f.limit ?? 500, 1), 1000)) as { data: string; record_url: string | null }[];
  return {
    periodo: { desde: p.from, hasta: p.to },
    estado: status,
    elegibles: eligible,
    analizadas: analyzedAll,
    pendientes: Math.max(0, eligible - analyzedAll),
    llamadas: rows.map(withRecording),
  };
}

export function analysisFor(db: DB, cdrId: number): CallAnalysis | null {
  const r = db
    .prepare(
      `SELECT a.data, ${liveCols()} FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id WHERE a.cdr_id = ? AND a.status = 'ok'`,
    )
    .get(cdrId) as { data: string; record_url: string | null } | undefined;
  return r ? withRecording(r) : null;
}

/** Nota de cada llamada (para las tablas de llamadas). */
export function notesFor(db: DB, ids: number[]): Map<number, number | null> {
  if (!ids.length) return new Map();
  const rows = db
    .prepare(
      `SELECT cdr_id, nota FROM call_analyses WHERE status = 'ok' AND cdr_id IN (${ids.map(() => "?").join(",")})`,
    )
    .all(...ids) as { cdr_id: number; nota: number | null }[];
  return new Map(rows.map((r) => [r.cdr_id, r.nota]));
}

const PROGRAM_ORDER = Object.keys(PROGRAMS) as Program[];
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** Lo agregado de un periodo: nota media, objeciones, temas y comerciales. */
export function analysisSummary(db: DB, f: AnalysisFilters, now = Date.now()): AnalysisSummary {
  const { p, w, params } = where(f, now);
  const base = `FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id WHERE ${[...w, "a.status = 'ok'"].join(" AND ")}`;
  const rows = db
    .prepare(`SELECT a.data, ${callbackStateSql("c", now, "a.callback_due_ms")} AS cb_state ${base}`)
    .all(...params) as { data: string; cb_state: CallbackState | null }[];
  const all = rows.map((r) => JSON.parse(r.data) as CallAnalysis);
  const states = rows.map((r) => r.cb_state);
  const rellamadas = { pedidas: 0, olvidadas: 0, pendientes: 0, hechas: 0 };
  for (const st of states) {
    if (!st) continue;
    rellamadas.pedidas++;
    if (st === "olvidada") rellamadas.olvidadas++;
    else if (st === "pendiente") rellamadas.pendientes++;
    else rellamadas.hechas++;
  }
  const real = all.filter((a) => a.conversacion_real && a.calificacion);
  const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

  const notas_por_fase = Object.fromEntries(
    (Object.keys(PHASES) as Phase[]).map((k) => [k, avg(real.map((a) => a.calificacion?.[k] ?? 0))]),
  ) as Record<Phase, number | null>;

  const interes = Object.fromEntries((Object.keys(INTEREST) as Interest[]).map((k) => [k, 0])) as Record<
    Interest,
    number
  >;
  for (const a of all) interes[a.interes_estudiante] = (interes[a.interes_estudiante] ?? 0) + 1;

  const byAgent = new Map<
    string,
    { id: number | null; notas: number[]; n: number; olvidadas: number; citas: number }
  >();
  for (const [i, a] of all.entries()) {
    const k = a.llamada.comercial;
    const e = byAgent.get(k) ?? { id: a.llamada.comercial_id, notas: [], n: 0, olvidadas: 0, citas: 0 };
    e.n++;
    if (states[i] === "olvidada") e.olvidadas++;
    if (a.cita) e.citas++;
    if (a.calificacion) e.notas.push(a.calificacion.nota);
    byAgent.set(k, e);
  }

  const objs = new Map<
    ObjectionCategory,
    { veces: number; resueltas: number; calls: Set<number>; ejemplos: string[] }
  >();
  for (const a of all) {
    for (const o of a.objeciones) {
      const e = objs.get(o.categoria) ?? { veces: 0, resueltas: 0, calls: new Set(), ejemplos: [] };
      e.veces++;
      if (o.resuelta) e.resueltas++;
      e.calls.add(a.llamada.id);
      const ex = o.cita || o.detalle;
      if (ex && e.ejemplos.length < 3 && !e.ejemplos.includes(ex)) e.ejemplos.push(ex);
      objs.set(o.categoria, e);
    }
  }

  // Cita y programas: solo existen desde la versión 4 del análisis.
  const v4 = all.filter((a) => a.version >= 4);
  const porTipo = Object.fromEntries(Object.keys(APPOINTMENT_TYPES).map((k) => [k, 0])) as Record<
    keyof typeof APPOINTMENT_TYPES,
    number
  >;
  for (const a of v4) if (a.cita) porTipo[a.cita.tipo] = (porTipo[a.cita.tipo] ?? 0) + 1;
  const progs = new Map<Program, { llamadas: number; principal: number; citas: number }>();
  for (const a of v4) {
    for (const [i, pr] of (a.programas ?? []).entries()) {
      const e = progs.get(pr) ?? { llamadas: 0, principal: 0, citas: 0 };
      e.llamadas++;
      if (i === 0) e.principal++;
      if (a.cita) e.citas++;
      progs.set(pr, e);
    }
  }

  const topics = new Map<string, number>();
  for (const a of all) for (const t of new Set(a.temas)) topics.set(t, (topics.get(t) ?? 0) + 1);

  const dist = Array.from({ length: 11 }, (_, nota) => ({ nota, llamadas: 0 }));
  for (const a of real) {
    const b = dist[Math.min(10, Math.floor(a.calificacion?.nota ?? 0))];
    if (b) b.llamadas++;
  }

  return {
    periodo: { desde: p.from, hasta: p.to },
    analizadas: all.length,
    con_conversacion: real.length,
    nota_media: avg(real.map((a) => a.calificacion?.nota ?? 0)),
    notas_por_fase,
    interes,
    rellamadas,
    citas: { agendadas: v4.filter((a) => a.cita).length, por_tipo: porTipo, con_dato: v4.length },
    programas: [...progs]
      .map(([programa, e]) => ({ programa, nombre: PROGRAMS[programa], ...e }))
      .sort(
        (a, b) =>
          b.llamadas - a.llamadas ||
          b.principal - a.principal ||
          PROGRAM_ORDER.indexOf(a.programa) - PROGRAM_ORDER.indexOf(b.programa),
      ),
    por_comercial: [...byAgent]
      .map(([comercial, e]) => ({
        comercial,
        comercial_id: e.id,
        llamadas: e.n,
        nota_media: avg(e.notas),
        rellamadas_olvidadas: e.olvidadas,
        citas: e.citas,
      }))
      .sort((a, b) => (b.nota_media ?? -1) - (a.nota_media ?? -1) || b.llamadas - a.llamadas),
    objeciones: [...objs]
      .map(([categoria, e]) => ({
        categoria,
        nombre: OBJECTION_CATEGORIES[categoria],
        veces: e.veces,
        resueltas: e.resueltas,
        llamadas: e.calls.size,
        ejemplos: e.ejemplos,
      }))
      .sort((a, b) => b.veces - a.veces),
    temas: [...topics]
      .map(([tema, llamadas]) => ({ tema, llamadas }))
      .sort((a, b) => b.llamadas - a.llamadas || a.tema.localeCompare(b.tema, "es"))
      .slice(0, 40),
    distribucion_notas: dist,
  };
}

/** Todas las llamadas analizadas con un teléfono (para la ficha del contacto en el CRM). */
export function analysesByNumber(db: DB, number: string, limit = 100): CallAnalysis[] | null {
  const key = contactKey(number);
  if (!key) return null;
  const rows = db
    .prepare(
      `SELECT a.data, ${liveCols()} FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id
       WHERE c.contact_key = ? AND a.status = 'ok' ORDER BY c.start_ms DESC LIMIT ?`,
    )
    .all(key, limit) as { data: string; record_url: string | null }[];
  return rows.map(withRecording);
}

/**
 * Lo analizado (o reanalizado) después de un momento, en orden: para que el CRM se lleve solo
 * lo nuevo. `desde` es una fecha ISO, milisegundos o el `siguiente` de la respuesta anterior.
 */
export function analysesUpdatedSince(
  db: DB,
  desde: { ms: number; id?: number },
  who: Who,
  limit = 200,
): { llamadas: CallAnalysis[]; siguiente: string | null; hay_mas: boolean } {
  const w = ["a.status = 'ok'"];
  const params: (string | number)[] = [];
  if (desde.id !== undefined) {
    w.push("(a.updated_ms > ? OR (a.updated_ms = ? AND a.cdr_id > ?))");
    params.push(desde.ms, desde.ms, desde.id);
  } else {
    w.push("a.updated_ms > ?");
    params.push(desde.ms);
  }
  const u = userWhere(who && (typeof who === "number" || who.length) ? who : undefined, "c.user_id");
  if (u) {
    w.push(u.sql);
    params.push(...u.params);
  }
  const rows = db
    .prepare(
      `SELECT a.data, ${liveCols()}, a.updated_ms, a.cdr_id FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id
       WHERE ${w.join(" AND ")} ORDER BY a.updated_ms, a.cdr_id LIMIT ?`,
    )
    .all(...params, limit + 1) as {
    data: string;
    record_url: string | null;
    updated_ms: number;
    cdr_id: number;
  }[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    llamadas: page.map(withRecording),
    siguiente: last ? `${last.updated_ms}-${last.cdr_id}` : null,
    hay_mas: rows.length > limit,
  };
}

/** "2026-10-20", "2026-10-20T08:00:00Z", milisegundos o el cursor "ms-id" de una respuesta. */
export function parseSince(v: string): { ms: number; id?: number } | null {
  const cur = /^(\d{10,15})-(\d+)$/.exec(v);
  if (cur) return { ms: Number(cur[1]), id: Number(cur[2]) };
  if (/^\d{10,15}$/.test(v)) return { ms: Number(v) };
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? { ms } : null;
}
