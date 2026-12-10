import { errMsg, log } from "../log";

// Cliente de solo lectura de la API v3 de ActiveCampaign (el CRM). Solo hace GET.
// La cuenta la comparte 4Geeks Center (límite de 5 peticiones/s por cuenta): aquí vamos a 2,5/s
// como mucho para dejarle margen, con reintentos y espera si la API pide calma (429).

export class CrmError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

export interface CrmOptions {
  /** URL de la cuenta (https://xxx.api-us1.com, con o sin /api/3). */
  baseUrl: string;
  apiKey: string;
  minIntervalMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

type Params = Record<string, string | number | readonly (string | number)[]>;

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);

export class ActiveCampaign {
  private readonly o: Required<CrmOptions>;
  private readonly base: string;
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(opts: CrmOptions) {
    this.o = {
      minIntervalMs: 400,
      timeoutMs: 60_000,
      maxRetries: 5,
      fetchImpl: fetch,
      sleep: realSleep,
      now: Date.now,
      ...opts,
    };
    const b = opts.baseUrl.trim().replace(/\/+$/, "");
    this.base = /\/api\/3$/.test(b) ? b : `${b}/api/3`;
  }

  /** GET serializado en la cola (nunca dos a la vez). */
  get<T = Record<string, unknown>>(path: string, params: Params = {}): Promise<T> {
    const run = () => this.withRetry(path, params) as Promise<T>;
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Todas las páginas de un listado (offset de 100 en 100). */
  async *pages<T = Record<string, unknown>>(
    path: string,
    params: Params = {},
  ): AsyncGenerator<T & { meta?: { total?: string | number } }> {
    for (let offset = 0; ; offset += 100) {
      const page = await this.get<T & { meta?: { total?: string | number } }>(path, {
        ...params,
        limit: 100,
        offset,
      });
      yield page;
      const total = Number(page.meta?.total ?? 0);
      if (offset + 100 >= total) return;
    }
  }

  private async withRetry(path: string, params: Params): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastRequestAt + this.o.minIntervalMs - this.o.now();
      if (wait > 0) await this.o.sleep(wait);
      this.lastRequestAt = this.o.now();
      try {
        return await this.once(path, params);
      } catch (e) {
        const err = e instanceof CrmError ? e : new CrmError(errMsg(e), null);
        const retryable = err.status === null || RETRYABLE.has(err.status);
        if (!retryable || attempt >= this.o.maxRetries) throw err;
        const backoff = Math.min(30_000, 1000 * 2 ** attempt);
        const delay = Math.round(backoff / 2 + Math.random() * (backoff / 2));
        log.warn("CRM reintento", { path, status: err.status, attempt: attempt + 1, delay });
        await this.o.sleep(delay);
      }
    }
  }

  private async once(path: string, params: Params): Promise<unknown> {
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(params)) {
      if (Array.isArray(v)) for (const x of v) url.searchParams.append(k, String(x));
      else url.searchParams.set(k, String(v));
    }
    const res = await this.o.fetchImpl(url, {
      headers: { "Api-Token": this.o.apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(this.o.timeoutMs),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
      throw new CrmError(`CRM ${res.status} en ${path}${detail ? `: ${detail}` : ""}`, res.status);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }
}
