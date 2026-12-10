import { z } from "zod";
import { errMsg, log } from "../log";

// Cliente mínimo de OpenRouter (API compatible con OpenAI) para pedir JSON estructurado.
// Resiliente como el de Ringover: timeout, reintentos con espera exponencial y aleatoria,
// y un cortacircuitos que deja de llamar un rato si falla varias veces seguidas.

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "input_audio"; input_audio: { data: string; format: "mp3" | "wav" } };

export interface OpenRouterOptions {
  apiKey: string;
  baseUrl?: string;
  /** Modelos por orden de preferencia (OpenRouter salta al siguiente si uno falla). */
  models: string[];
  referer?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface JsonResult {
  text: string;
  model: string;
  costUsd: number | null;
  tokensIn: number;
  tokensOut: number;
}

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

const responseSchema = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      cost: z.number().optional(),
    })
    .optional(),
});

export class OpenRouterClient {
  private failures = 0;
  private openUntil = 0;
  private readonly o: Required<Omit<OpenRouterOptions, "referer">> & { referer?: string };

  constructor(opts: OpenRouterOptions) {
    this.o = {
      baseUrl: "https://openrouter.ai/api/v1",
      fetchImpl: fetch,
      timeoutMs: 180_000,
      maxRetries: 2,
      now: Date.now,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      ...opts,
    };
  }

  get model(): string {
    return this.o.models[0] ?? "";
  }

  get circuitOpen(): boolean {
    return this.o.now() < this.openUntil;
  }

  /** Pide una respuesta que cumpla `schema` (JSON Schema estricto). */
  json(req: {
    system: string;
    parts: ContentPart[];
    schemaName: string;
    schema: Record<string, unknown>;
    maxTokens: number;
  }): Promise<JsonResult> {
    return this.ask(req.system, req.parts, req.maxTokens, {
      type: "json_schema",
      json_schema: { name: req.schemaName, strict: true, schema: req.schema },
    });
  }

  /** Respuesta en texto libre (transcripciones y preguntas sobre una grabación). */
  text(req: { system: string; parts: ContentPart[]; maxTokens: number }): Promise<JsonResult> {
    return this.ask(req.system, req.parts, req.maxTokens, null);
  }

  private async ask(
    system: string,
    parts: ContentPart[],
    maxTokens: number,
    responseFormat: Record<string, unknown> | null,
  ): Promise<JsonResult> {
    if (this.circuitOpen) throw new OpenRouterError("OpenRouter en pausa tras varios fallos seguidos", null);
    const body = JSON.stringify({
      model: this.o.models[0],
      ...(this.o.models.length > 1 ? { models: this.o.models } : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: parts },
      ],
      ...(responseFormat ? { response_format: responseFormat } : {}),
      temperature: 0.2,
      max_tokens: maxTokens,
      // Solo proveedores que no guardan ni entrenan con los datos (y que respetan el formato pedido).
      provider: { data_collection: "deny", require_parameters: true },
      usage: { include: true },
    });

    let last: unknown;
    for (let attempt = 0; attempt <= this.o.maxRetries; attempt++) {
      try {
        const out = await this.once(body);
        this.failures = 0;
        return out;
      } catch (e) {
        last = e;
        const status = e instanceof OpenRouterError ? e.status : null;
        const retryable = status === null || status === 408 || status === 429 || status >= 500;
        if (!retryable || attempt === this.o.maxRetries) break;
        const wait = 1500 * 2 ** attempt * (0.5 + Math.random());
        log.warn("openrouter reintento", { attempt: attempt + 1, status, wait: Math.round(wait) });
        await this.o.sleep(wait);
      }
    }
    if (++this.failures >= 5) {
      this.openUntil = this.o.now() + 10 * 60_000;
      this.failures = 0;
      log.error("openrouter: cortacircuitos abierto 10 min");
    }
    throw last instanceof Error ? last : new OpenRouterError(errMsg(last), null);
  }

  private async once(body: string): Promise<JsonResult> {
    let res: Response;
    try {
      res = await this.o.fetchImpl(`${this.o.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.o.apiKey}`,
          "Content-Type": "application/json",
          ...(this.o.referer ? { "HTTP-Referer": this.o.referer } : {}),
          "X-Title": "Ringover 4Geeks",
        },
        body,
        signal: AbortSignal.timeout(this.o.timeoutMs),
      });
    } catch (e) {
      throw new OpenRouterError(`Sin respuesta de OpenRouter: ${errMsg(e)}`, null);
    }
    const raw = await res.text();
    if (!res.ok) throw new OpenRouterError(`OpenRouter ${res.status}: ${raw.slice(0, 300)}`, res.status);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new OpenRouterError("OpenRouter devolvió algo que no es JSON", res.status);
    }
    // OpenRouter puede devolver 200 con un error dentro (el proveedor falló a mitad).
    const err = (json as { error?: { message?: string; code?: number } }).error;
    if (err) throw new OpenRouterError(`OpenRouter: ${err.message ?? "error"}`, err.code ?? 502);
    const r = responseSchema.parse(json);
    const text = r.choices[0]?.message.content ?? "";
    if (!text) throw new OpenRouterError("OpenRouter devolvió una respuesta vacía", 502);
    return {
      text,
      model: r.model ?? this.model,
      costUsd: r.usage?.cost ?? null,
      tokensIn: r.usage?.prompt_tokens ?? 0,
      tokensOut: r.usage?.completion_tokens ?? 0,
    };
  }
}

/** Extrae el JSON de la respuesta (algunos modelos lo envuelven en ```json … ```). */
export function parseModelJson(text: string): unknown {
  const t = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t);
  const body = fenced ? (fenced[1] as string) : t;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return JSON.parse(start >= 0 && end > start ? body.slice(start, end + 1) : body);
}
