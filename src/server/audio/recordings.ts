// Grabaciones de Ringover leídas al vuelo desde su CDN: no se guardan en disco. Un trozo
// recortado se queda unos minutos en memoria porque el reproductor del navegador pide el
// mismo audio varias veces seguidas (por rangos de bytes).

const ALLOWED = /^https:\/\/cdn\.ringover\.com\//;
const CACHE_MS = 5 * 60_000;
const CACHE_MAX = 3;
/** Tope de una grabación descargada entera (las de 4 h rondan los 110 MB a 64 kbps). */
const MAX_BYTES = 150 * 1024 * 1024;

/** La grabación ya no está en Ringover (o no es audio). */
export class RecordingGone extends Error {}

export class Recordings {
  private cache = new Map<string, { buf: Uint8Array; at: number }>();

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  private check(url: string) {
    if (!ALLOWED.test(url)) throw new RecordingGone("La grabación no está en el CDN de Ringover");
  }

  private async open(url: string, range?: string): Promise<Response> {
    this.check(url);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        headers: range ? { range } : {},
        signal: AbortSignal.timeout(90_000),
      });
    } catch (e) {
      throw new Error(`No se pudo leer la grabación: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (res.status === 404 || res.status === 410)
      throw new RecordingGone("La grabación ya no existe en Ringover");
    if (res.status === 416) return res;
    if (!res.ok) throw new Error(`Ringover respondió ${res.status} al pedir la grabación`);
    return res;
  }

  /** Grabación entera en memoria (para recortarla o meter un trozo en la respuesta). */
  async get(url: string): Promise<Uint8Array> {
    const hit = this.cache.get(url);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.buf;
    const res = await this.open(url);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) throw new RecordingGone("La grabación es demasiado grande");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 1000) throw new RecordingGone("La grabación está vacía");
    for (const [k, v] of this.cache) if (this.now() - v.at >= CACHE_MS) this.cache.delete(k);
    while (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(url, { buf, at: this.now() });
    return buf;
  }

  /** Grabación entera sin pasar por memoria, respetando el rango que pide el reproductor. */
  stream(url: string, range?: string): Promise<Response> {
    return this.open(url, range);
  }
}

/**
 * Respuesta de un audio que ya está en memoria, con soporte de rangos (Safari no reproduce
 * sin ellos). Solo un rango por petición, que es lo que piden los navegadores.
 */
export function rangeResponse(buf: Uint8Array, range: string | undefined, headers: Record<string, string>) {
  // Siempre viene de un ArrayBuffer (fetch → arrayBuffer), nunca de un SharedArrayBuffer.
  const body = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;
  const total = buf.length;
  const base = { ...headers, "Accept-Ranges": "bytes" };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "")) {
    return new Response(body(buf), { status: 200, headers: { ...base, "Content-Length": String(total) } });
  }
  let start: number;
  let end: number;
  if (m[1] === "") {
    start = Math.max(0, total - Number(m[2]));
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
  }
  if (start >= total || start > end) {
    return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${total}` } });
  }
  return new Response(body(buf.subarray(start, end + 1)), {
    status: 206,
    headers: {
      ...base,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${total}`,
    },
  });
}

/** "75", 75, "1:15" o "1:02:03" → segundos. null si no se entiende. */
export function parseClock(v: string | number | undefined): number | null | undefined {
  if (v === undefined || v === "") return undefined;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  const t = v.trim();
  if (!/^\d{1,5}(:\d{1,2}){0,2}$/.test(t)) return null;
  const parts = t.split(":").map(Number);
  if (parts.slice(1).some((p) => p > 59)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** Segundos → "m:ss" (o "h:mm:ss"). */
export function clock(s: number): string {
  const total = Math.max(0, Math.round(s));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
