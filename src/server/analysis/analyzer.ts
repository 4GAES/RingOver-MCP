import type { AnalysisStatus, CallAnalysis, ModelAnalysis, Program } from "../../shared/analysis";
import { fmtDuration, fmtPhone } from "../../shared/format";
import { localDay, localIso, TZ } from "../../shared/time";
import type { DB } from "../db";
import { errMsg, log } from "../log";
import { agentRefs, UNASSIGNED } from "../queries/metrics";
import { appointmentMs, callbackDueMs } from "./callback";
import {
  MOMENTS_SYSTEM,
  type Moment,
  momentPicksSchema,
  momentsFromPicks,
  numberedTranscript,
  transcriptLines,
} from "./moments";
import { splitMp3 } from "./mp3";
import { type ContentPart, type OpenRouterClient, parseModelJson } from "./openrouter";
import { contextText, mergePrompt, partPrompt, repairPrompt, systemPrompt } from "./prompt";
import { jsonSchemaOf, modelAnalysisSchema, partialNotesSchema } from "./schema";
import { canonicalTopics, saveAnalysis, saveFailure, topicCatalog } from "./store";

// Análisis de cada llamada: descarga la grabación de Ringover, la IA la escucha y devuelve
// el JSON (objeciones, discurso, nota y temas). Corre solo, poco después de cada llamada.

export interface AnalyzerOptions {
  /** Solo contestadas con al menos estos segundos de conversación. */
  minSeconds: number;
  maxPerDay: number;
  maxUsdPerDay: number;
  /** Hasta cuántos días atrás analiza al arrancar. */
  backfillDays: number;
  /** Tamaño máximo de audio por petición; las llamadas más largas se trocean. */
  maxChunkBytes?: number;
  concurrency?: number;
  /**
   * De dónde sale lo que lee la IA: «transcripcion» = el texto que ya hace Ringover (más barato
   * y con quién habla en cada frase; solo llamadas que lo tienen); «audio» = escucha la grabación.
   */
  source?: "audio" | "transcripcion";
  fetchAudio?: typeof fetch;
  now?: () => number;
}

interface CallRow {
  cdr_id: number;
  call_id: string | null;
  start_ms: number;
  user_id: number | null;
  direction: "in" | "out";
  incall_s: number;
  total_s: number;
  contact_number: string | null;
  is_new: number;
  record_url: string;
  /** Estado del análisis que ya tenía ('ok' = es un reanálisis), o null si es la primera vez. */
  prev_status?: string | null;
}

const MAX_ATTEMPTS = 3;
/** En el registro de gasto: primera vez (o reintento de un fallo) o reanálisis de una ya analizada. */
type SpendKind = "nueva" | "reanalisis";
/** Versión actual del análisis: los de versiones anteriores se rehacen (las llamadas más recientes, antes). */
export const ANALYSIS_VERSION = 6;
/**
 * Qué análisis correctos hay que rehacer. La versión 6 solo endurece la cita (hace falta que el
 * comercial llegara a presentar el programa: «ahora no puedo, llámame mañana a las 12» se queda en
 * rellamada): solo puede quitar citas, así que los análisis sin cita de la 4 en adelante siguen
 * valiendo y solo se rehacen los que la tenían. Los de la 5 (publicada una hora el 10-dic, con una
 * regla de cita que se pasaba de estricta) se rehacen todos.
 * Al subir de versión otra vez, revisar esta condición.
 */
const OUTDATED_SQL = `(a.schema_v < 4 OR a.schema_v = 5 OR (a.schema_v < ${ANALYSIS_VERSION} AND a.cita_ms IS NOT NULL))`;
export const MODEL_SCHEMA = jsonSchemaOf(modelAnalysisSchema);
const PARTIAL_SCHEMA = jsonSchemaOf(partialNotesSchema);
const MOMENTS_SCHEMA = jsonSchemaOf(momentPicksSchema);

class NoAudioError extends Error {}

export class CallAnalyzer {
  private lastError: string | null = null;
  private running = false;
  private readonly o: Required<AnalyzerOptions>;

  constructor(
    private readonly db: DB,
    private readonly client: OpenRouterClient | null,
    opts: AnalyzerOptions,
  ) {
    this.o = {
      maxChunkBytes: 12 * 1024 * 1024,
      concurrency: 2,
      source: "audio",
      fetchAudio: fetch,
      now: Date.now,
      ...opts,
    };
  }

  get enabled() {
    return this.client !== null;
  }

  /** Con «transcripcion», solo las llamadas que ya tienen la transcripción de Ringover. */
  private get transcriptSql() {
    return this.o.source === "transcripcion"
      ? "AND EXISTS (SELECT 1 FROM call_transcripts t WHERE t.cdr_id = c.cdr_id AND t.model LIKE 'ringover:%')"
      : "";
  }

  /** Condición SQL de "llamada analizable" (también la usan las consultas del panel). */
  static eligibleSql =
    "c.internal = 0 AND c.is_answered = 1 AND c.incall_s >= ? AND c.record_url IS NOT NULL AND c.record_url <> ''";

  status(): AnalysisStatus {
    const now = this.o.now();
    const since = now - this.o.backfillDays * 86400_000;
    const pending = Number(
      (
        this.db
          .prepare(
            `SELECT COUNT(*) AS n FROM calls c LEFT JOIN call_analyses a ON a.cdr_id = c.cdr_id
             WHERE ${CallAnalyzer.eligibleSql} AND c.start_ms >= ? ${this.transcriptSql}
               AND (a.cdr_id IS NULL OR (a.status = 'error' AND a.attempts < ${MAX_ATTEMPTS})
                    OR (a.status = 'ok' AND ${OUTDATED_SQL} AND a.retry_fails < ${MAX_ATTEMPTS}))`,
          )
          .get(this.o.minSeconds, since) as { n: number }
      ).n,
    );
    const today = this.todayUsage();
    const errors = Number(
      (
        this.db
          .prepare(
            `SELECT COUNT(*) AS n FROM call_analyses WHERE status = 'error' AND attempts >= ${MAX_ATTEMPTS}`,
          )
          .get() as { n: number }
      ).n,
    );
    return {
      enabled: this.enabled,
      model: this.client?.model ?? null,
      minSeconds: this.o.minSeconds,
      source: this.o.source,
      pending,
      errors,
      analyzedToday: today.n,
      costTodayUsd: Math.round(today.usd * 10_000) / 10_000,
      lastError: this.lastError,
    };
  }

  /**
   * Lo hecho hoy (día de Madrid), del registro de gasto: llamadas nuevas y reanálisis por separado,
   * con lo que costó cada pasada (no el coste acumulado de la llamada, que suma los reanálisis).
   */
  private todayUsage() {
    const rows = this.db
      .prepare("SELECT kind, n, usd FROM analysis_spend WHERE day = ?")
      .all(localDay(this.o.now())) as { kind: SpendKind; n: number; usd: number }[];
    const get = (k: SpendKind) => rows.find((r) => r.kind === k) ?? { n: 0, usd: 0 };
    const fresh = get("nueva");
    const re = get("reanalisis");
    return {
      nuevas: Number(fresh.n),
      reanalisis: Number(re.n),
      n: Number(fresh.n) + Number(re.n),
      usd: Number(fresh.usd) + Number(re.usd),
    };
  }

  /** Apunta una pasada en el registro del día: cuenta si salió bien y suma siempre lo que costó. */
  private spend(kind: SpendKind, ok: boolean, usd: number) {
    this.db
      .prepare(
        `INSERT INTO analysis_spend (day, kind, n, usd) VALUES (?, ?, ?, ?)
         ON CONFLICT (day, kind) DO UPDATE SET n = n + excluded.n, usd = usd + excluded.usd`,
      )
      .run(localDay(this.o.now()), kind, ok ? 1 : 0, usd);
  }

  /**
   * Llamadas por analizar, las más recientes primero: antes las que aún no tienen análisis (o
   * reintentan un fallo, pasada media hora) y después las de versiones anteriores, para que un
   * reanálisis nunca retrase las llamadas del día. `reLimit` limita los reanálisis.
   */
  pending(limit: number, reLimit = limit): CallRow[] {
    const now = this.o.now();
    const query = (which: string, n: number) =>
      n <= 0
        ? []
        : (this.db
            .prepare(
              `SELECT c.cdr_id, c.call_id, c.start_ms, c.user_id, c.direction, c.incall_s, c.total_s, c.contact_number, c.is_new, c.record_url,
                      a.status AS prev_status
               FROM calls c LEFT JOIN call_analyses a ON a.cdr_id = c.cdr_id
               WHERE ${CallAnalyzer.eligibleSql} AND c.start_ms >= ?
                 AND c.start_ms + (c.total_s + 180) * 1000 < ?
                 AND ${which}
                 ${this.transcriptSql}
               ORDER BY c.start_ms DESC LIMIT ?`,
            )
            .all(
              this.o.minSeconds,
              now - this.o.backfillDays * 86400_000,
              now,
              now - 30 * 60_000,
              n,
            ) as unknown as CallRow[]);
    return [
      ...query(
        `(a.cdr_id IS NULL OR (a.status = 'error' AND a.attempts < ${MAX_ATTEMPTS} AND a.updated_ms < ?))`,
        limit,
      ),
      ...query(
        `a.status = 'ok' AND ${OUTDATED_SQL} AND a.retry_fails < ${MAX_ATTEMPTS} AND (a.retry_ms IS NULL OR a.retry_ms < ?)`,
        reLimit,
      ),
    ];
  }

  /** Una pasada: analiza lo pendiente respetando los topes diarios. Devuelve cuántas analizó. */
  async runOnce(batch = 10): Promise<number> {
    if (!this.client || this.client.circuitOpen || this.running) return 0;
    this.running = true;
    try {
      return await this.runBatch(batch);
    } finally {
      this.running = false;
    }
  }

  /**
   * Topes del día: `maxPerDay` llamadas nuevas y, aparte, otras tantas reanalizadas (así un cambio
   * de versión no deja sin analizar las llamadas de hoy); `maxUsdPerDay` cuenta todo el gasto.
   */
  private async runBatch(batch: number): Promise<number> {
    const usage = this.todayUsage();
    if (usage.usd >= this.o.maxUsdPerDay) return 0;
    const rows = this.pending(
      Math.min(batch, this.o.maxPerDay - usage.nuevas),
      Math.min(batch, this.o.maxPerDay - usage.reanalisis),
    ).slice(0, batch);
    let done = 0;
    for (let i = 0; i < rows.length; i += this.o.concurrency) {
      const results = await Promise.all(rows.slice(i, i + this.o.concurrency).map((r) => this.analyze(r)));
      done += results.filter(Boolean).length;
      if (this.todayUsage().usd >= this.o.maxUsdPerDay) {
        log.warn("análisis: tope de gasto diario alcanzado", { usd: this.o.maxUsdPerDay });
        break;
      }
    }
    return done;
  }

  /** Analiza una llamada y guarda el resultado (o el fallo). */
  async analyze(row: CallRow): Promise<boolean> {
    if (!this.client) return false;
    let cost = 0;
    try {
      const transcript = this.o.source === "transcripcion" ? this.transcriptText(row.cdr_id) : null;
      if (this.o.source === "transcripcion" && !transcript)
        throw new Error("Aún no hay transcripción de Ringover");
      const audio = transcript ? null : await this.download(row.record_url);
      const { parts, seconds } = audio
        ? splitMp3(audio, this.o.maxChunkBytes)
        : { parts: [], seconds: row.incall_s };
      const refs = agentRefs(this.db);
      const agent = refs.get(row.user_id ?? UNASSIGNED);
      const ctx = contextText({
        comercial: agent?.name ?? "desconocido",
        sentido: row.direction === "out" ? "saliente" : "entrante",
        nueva: !!row.is_new,
        conversacion: fmtDuration(row.incall_s),
        fecha: new Date(row.start_ms).toLocaleString("es-ES", {
          timeZone: TZ,
          dateStyle: "full",
          timeStyle: "short",
        }),
      });
      const system = systemPrompt(topicCatalog(this.db), transcript ? "transcripcion" : "audio");
      const ask = async (
        parts: ContentPart[],
        schema: Record<string, unknown>,
        name: string,
        maxTokens: number,
      ) => {
        const r = await (this.client as OpenRouterClient).json({
          system,
          parts,
          schema,
          schemaName: name,
          maxTokens,
        });
        cost += r.costUsd ?? 0;
        return r;
      };
      const audioPart = (d: Uint8Array): ContentPart => ({
        type: "input_audio",
        input_audio: { data: Buffer.from(d).toString("base64"), format: "mp3" },
      });

      let first: { text: string; model: string };
      if (transcript) {
        first = await ask(
          [{ type: "text", text: `${ctx}\n\nTranscripción de la llamada:\n${transcript}` }],
          MODEL_SCHEMA,
          "analisis_llamada",
          4000,
        );
      } else if (parts.length === 1) {
        first = await ask(
          [{ type: "text", text: ctx }, audioPart((parts[0] as { data: Uint8Array }).data)],
          MODEL_SCHEMA,
          "analisis_llamada",
          4000,
        );
      } else {
        // Llamada larga: notas por trozo y después un análisis final con todas.
        const notes: unknown[] = [];
        for (const [i, p] of parts.entries()) {
          const r = await ask(
            [
              {
                type: "text",
                text: `${ctx} ${partPrompt(i + 1, parts.length, fmtDuration(p.startS), fmtDuration(p.endS))}`,
              },
              audioPart(p.data),
            ],
            PARTIAL_SCHEMA,
            "notas_parte",
            3000,
          );
          notes.push(partialNotesSchema.parse(parseModelJson(r.text)));
        }
        first = await ask(
          [{ type: "text", text: `${ctx}\n\n${mergePrompt(notes)}` }],
          MODEL_SCHEMA,
          "analisis_llamada",
          4000,
        );
      }

      let parsed = modelAnalysisSchema.safeParse(safeJson(first.text));
      if (!parsed.success) {
        // Una corrección barata (solo texto) antes de darlo por fallido.
        const fixed = await ask(
          [
            {
              type: "text",
              text: repairPrompt(
                first.text,
                parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
              ),
            },
          ],
          MODEL_SCHEMA,
          "analisis_llamada",
          4000,
        );
        parsed = modelAnalysisSchema.safeParse(safeJson(fixed.text));
        if (!parsed.success)
          throw new Error(`La IA no devolvió un JSON válido: ${parsed.error.issues[0]?.message ?? ""}`);
      }

      const now = this.o.now();
      const topics = canonicalTopics(this.db, parsed.data.temas, now);
      const analysis = buildAnalysis(
        row,
        agent?.name ?? "Sin asignar",
        parsed.data as ModelAnalysis,
        topics,
        {
          model: first.model,
          costUsd: cost || null,
          now,
        },
      );
      saveAnalysis(this.db, analysis, topics, { audioS: seconds, costUsd: cost || null }, now);
      this.spend(kindOf(row), true, cost);
      this.lastError = null;
      return true;
    } catch (e) {
      const msg = errMsg(e);
      this.lastError = msg;
      saveFailure(
        this.db,
        row.cdr_id,
        e instanceof NoAudioError ? "sin_audio" : "error",
        msg,
        cost || null,
        this.o.now(),
      );
      this.spend(kindOf(row), false, cost);
      log.warn("análisis de llamada falló", { cdr: row.cdr_id, error: msg });
      return false;
    }
  }

  /**
   * «Escuchar» una llamada bajo demanda (MCP): la IA oye la grabación y responde a una pregunta,
   * o devuelve la transcripción. Las transcripciones se guardan 90 días para no pagarlas dos veces.
   */
  async listen(
    cdrId: number,
    question?: string,
  ): Promise<{ text: string; transcript: boolean; model: string; costUsd: number | null }> {
    const stored = this.db.prepare("SELECT text FROM call_transcripts WHERE cdr_id = ?").get(cdrId) as
      | { text: string }
      | undefined;
    // La transcripción guardada (normalmente la de Ringover) no necesita IA.
    if (stored && !question)
      return { text: stored.text, transcript: true, model: "transcripción", costUsd: null };
    if (!this.client) throw new Error("La IA de audio está desactivada: falta la clave de OpenRouter");
    const row = this.db
      .prepare(
        `SELECT c.cdr_id, c.call_id, c.start_ms, c.user_id, c.direction, c.incall_s, c.total_s, c.contact_number, c.is_new, c.record_url
         FROM calls c WHERE c.cdr_id = ? AND c.record_url IS NOT NULL AND c.record_url <> ''`,
      )
      .get(cdrId) as CallRow | undefined;
    if (!row) throw new Error("Esa llamada no tiene grabación");
    const client = this.client;
    let cost = 0;
    let model = client.model;
    const agent = agentRefs(this.db).get(row.user_id ?? UNASSIGNED)?.name ?? "el comercial";
    const system = `Analizas una llamada de ventas entre ${agent} (comercial de 4Geeks Academy España) y un posible estudiante, escuchando su grabación o leyendo su transcripción («Comercial» / «Cliente»). Responde en español de España, solo con lo que se dice; si algo no se oye o no se dice, dilo. No incluyas teléfonos, emails, DNI ni datos de pago: sustitúyelos por [dato].`;
    const run = async (parts: ContentPart[], maxTokens: number) => {
      const r = await client.text({ system, parts, maxTokens });
      cost += r.costUsd ?? 0;
      model = r.model;
      return r.text.trim();
    };

    const cached = this.db.prepare("SELECT text FROM call_transcripts WHERE cdr_id = ?").get(cdrId) as
      | { text: string }
      | undefined;
    const transcribe = async (): Promise<string> => {
      if (cached) return cached.text;
      const audio = await this.download(row.record_url);
      const { parts } = splitMp3(audio, this.o.maxChunkBytes);
      const chunks: string[] = [];
      for (const p of parts) {
        chunks.push(
          await run(
            [
              {
                type: "text",
                text: `Transcribe literalmente esta grabación${parts.length > 1 ? ` (es el tramo de ${fmtDuration(p.startS)} a ${fmtDuration(p.endS)} de una llamada más larga; los minutos empiezan en ${fmtDuration(p.startS)})` : ""}. Formato: una línea por intervención, «[mm:ss] Comercial: …» o «[mm:ss] Estudiante: …». Sin comentarios añadidos.`,
              },
              {
                type: "input_audio",
                input_audio: { data: Buffer.from(p.data).toString("base64"), format: "mp3" },
              },
            ],
            16_000,
          ),
        );
      }
      const text = chunks.join("\n");
      this.db
        .prepare(
          "INSERT OR REPLACE INTO call_transcripts (cdr_id, text, model, cost_usd, created_ms) VALUES (?, ?, ?, ?, ?)",
        )
        .run(cdrId, text, model, cost || null, this.o.now());
      return text;
    };

    if (!question) return { text: await transcribe(), transcript: true, model, costUsd: cost || null };

    // Con transcripción guardada o llamada larga, se pregunta sobre el texto; si no, se le da el audio.
    if (cached || row.total_s > 25 * 60) {
      const t = await transcribe();
      const answer = await run(
        [{ type: "text", text: `Transcripción de la llamada:\n${t}\n\nPregunta: ${question}` }],
        2000,
      );
      return { text: answer, transcript: false, model, costUsd: cost || null };
    }
    const audio = await this.download(row.record_url);
    const answer = await run(
      [
        {
          type: "text",
          text: `Pregunta sobre esta llamada: ${question}\nSi citas algo, indica el minuto aproximado.`,
        },
        { type: "input_audio", input_audio: { data: Buffer.from(audio).toString("base64"), format: "mp3" } },
      ],
      2000,
    );
    return { text: answer, transcript: false, model, costUsd: cost || null };
  }

  /**
   * El momento de la llamada en que se habla de `topic` (para cortar ese trozo del audio).
   * La IA señala líneas de la transcripción; los segundos salen de sus minutos (ver moments.ts).
   */
  async findMoments(
    cdrId: number,
    topic: string,
  ): Promise<{ moments: Moment[]; model: string; costUsd: number | null }> {
    if (!this.client) throw new Error("La IA está desactivada: falta la clave de OpenRouter");
    // La transcripción guardada o, si no hay, la que hace la IA (y queda guardada).
    const t = await this.listen(cdrId);
    const lines = transcriptLines(t.text);
    if (!lines.length) return { moments: [], model: t.model, costUsd: t.costUsd };
    const length = (
      this.db.prepare("SELECT incall_s FROM calls WHERE cdr_id = ?").get(cdrId) as
        | { incall_s: number }
        | undefined
    )?.incall_s;
    const r = await this.client.json({
      system: MOMENTS_SYSTEM,
      parts: [
        {
          type: "text",
          text: `Tema: «${topic}»\n\nTranscripción numerada:\n${numberedTranscript(lines)}`,
        },
      ],
      schemaName: "momentos",
      schema: MOMENTS_SCHEMA,
      maxTokens: 800,
    });
    const picks = momentPicksSchema.parse(parseModelJson(r.text)).momentos;
    const cost = (t.costUsd ?? 0) + (r.costUsd ?? 0);
    return { moments: momentsFromPicks(lines, picks, length), model: r.model, costUsd: cost || null };
  }

  /** La transcripción de Ringover de una llamada, si ya está. */
  private transcriptText(cdrId: number): string | null {
    const r = this.db
      .prepare("SELECT text FROM call_transcripts WHERE cdr_id = ? AND model LIKE 'ringover:%'")
      .get(cdrId) as { text: string } | undefined;
    return r?.text ?? null;
  }

  /** Borra las transcripciones de más de 90 días. */
  pruneTranscripts(now = this.o.now()) {
    this.db.prepare("DELETE FROM call_transcripts WHERE created_ms < ?").run(now - 90 * 86400_000);
  }

  private async download(url: string): Promise<Uint8Array> {
    let res: Response;
    try {
      res = await this.o.fetchAudio(url, { signal: AbortSignal.timeout(90_000) });
    } catch (e) {
      throw new Error(`No se pudo descargar la grabación: ${errMsg(e)}`);
    }
    if (res.status === 404 || res.status === 410) throw new NoAudioError("La grabación ya no existe");
    if (!res.ok) throw new Error(`Grabación ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (type && !/audio|octet-stream|mpeg/i.test(type))
      throw new NoAudioError(`La grabación no es audio (${type})`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 1000) throw new NoAudioError("Grabación vacía");
    if (buf.length > 120 * 1024 * 1024) throw new NoAudioError("Grabación demasiado grande");
    return buf;
  }
}

function kindOf(row: CallRow): SpendKind {
  return row.prev_status === "ok" ? "reanalisis" : "nueva";
}

function safeJson(text: string): unknown {
  try {
    return parseModelJson(text);
  } catch {
    return null;
  }
}

const round1 = (n: number) => Math.round(Math.min(10, Math.max(0, n)) * 10) / 10;

/** Une los datos de la llamada (de nuestra base) con lo que dijo la IA. */
export function buildAnalysis(
  row: CallRow,
  agentName: string,
  m: ModelAnalysis,
  topics: { label: string }[],
  meta: { model: string; costUsd: number | null; now: number },
): CallAnalysis {
  const c = m.calificacion;
  const r = m.rellamada;
  const due = callbackDueMs(row.start_ms, r);
  const cita = m.cita;
  // Cita = quedaron en otra conversación con día Y el comercial llegó a presentar el programa.
  // Si la persona no podía hablar («voy conduciendo, llámame mañana a las 12») no hubo
  // presentación: eso es una rellamada, no una cita. (Regla fija: la IA sola no lo distingue bien.)
  const presented = m.discurso_vendedor.fases.includes("presentacion");
  const citaMs = m.conversacion_real && presented ? appointmentMs(row.start_ms, cita) : null;
  return {
    version: ANALYSIS_VERSION,
    llamada: {
      id: row.cdr_id,
      fecha: localIso(row.start_ms),
      comercial: agentName,
      comercial_id: row.user_id,
      contacto: row.contact_number ? fmtPhone(row.contact_number).pretty : null,
      contacto_numero: row.contact_number ? row.contact_number.replace(/\D/g, "") : null,
      call_id: row.call_id ?? null,
      sentido: row.direction === "out" ? "saliente" : "entrante",
      nueva: !!row.is_new,
    },
    duracion: { conversacion_s: row.incall_s, conversacion: fmtDuration(row.incall_s), total_s: row.total_s },
    conversacion_real: m.conversacion_real,
    resumen: m.resumen,
    interes_estudiante: m.conversacion_real ? m.interes_estudiante : "no_aplica",
    objeciones: m.objeciones,
    discurso_vendedor: m.discurso_vendedor,
    calificacion: m.conversacion_real
      ? {
          nota: round1(c.nota),
          apertura: round1(c.apertura),
          descubrimiento: round1(c.descubrimiento),
          presentacion: round1(c.presentacion),
          manejo_objeciones: round1(c.manejo_objeciones),
          cierre: round1(c.cierre),
          justificacion: c.justificacion,
        }
      : null,
    temas: topics.map((t) => t.label),
    programas: [...new Set(m.programas ?? [])] as Program[],
    cita:
      cita && citaMs !== null
        ? {
            agendada: true,
            tipo: cita.tipo,
            fecha: cita.fecha,
            hora: cita.hora.trim(),
            detalle: cita.detalle,
            momento: localIso(citaMs),
          }
        : null,
    rellamada:
      r?.pedida && due !== null
        ? {
            pedida: true,
            cuando: r.cuando,
            fecha: r.fecha,
            hora: r.hora,
            vence: new Date(due).toISOString(),
            estado: null,
          }
        : null,
    analisis: { modelo: meta.model, fecha: new Date(meta.now).toISOString(), coste_usd: meta.costUsd },
  };
}

export type { CallRow };
