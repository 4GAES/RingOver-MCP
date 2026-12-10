import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { type DB, getState, setState } from "../db";

// Enlaces para oír o descargar la grabación de una llamada sin iniciar sesión.
// Los pide la herramienta 'audio_llamada' del MCP con el acceso de siempre (no hace falta
// ningún token nuevo): van firmados, caducan y dejan de valer si se revoca ese acceso.

/** Cuánto vale un enlace desde que se pide. */
export const AUDIO_LINK_TTL_MS = 2 * 3600_000;
/** Trozo más largo que se puede pedir (y tope de una llamada entera dentro de la respuesta). */
export const MAX_CLIP_S = 4 * 3600;
const SECRET_KEY = "audio_link_secret";

export interface AudioLink {
  id: number;
  expMs: number;
  /** Acceso (token u OAuth) que pidió el enlace: si se revoca, el enlace deja de valer. */
  tokenId: string;
  /** Trozo en segundos; sin ellos, la llamada entera. */
  fromS?: number;
  toS?: number;
}

/** Clave de firma: se crea sola la primera vez y se guarda en la base (no va en el .env). */
function secret(db: DB): string {
  let s = getState(db, SECRET_KEY);
  if (!s) {
    s = randomBytes(32).toString("base64url");
    setState(db, SECRET_KEY, s);
  }
  return s;
}

const payload = (l: AudioLink) =>
  [l.id, Math.floor(l.expMs / 1000), l.tokenId, l.fromS ?? "", l.toS ?? ""].join(".");

const sign = (db: DB, l: AudioLink) =>
  createHmac("sha256", secret(db)).update(payload(l)).digest("base64url");

export function audioLinkUrl(db: DB, base: string, l: AudioLink): string {
  const q = new URLSearchParams({ e: String(Math.floor(l.expMs / 1000)), t: l.tokenId });
  if (l.fromS !== undefined) q.set("d", String(l.fromS));
  if (l.toS !== undefined) q.set("h", String(l.toS));
  q.set("s", sign(db, l));
  return `${base.replace(/\/$/, "")}/audio/${l.id}.mp3?${q}`;
}

export type LinkCheck = { ok: true; link: AudioLink } | { ok: false; status: 403 | 410; reason: string };

/** Comprueba un enlace: firma, caducidad y que el trozo tenga sentido. */
export function readAudioLink(
  db: DB,
  id: number,
  q: Record<string, string | undefined>,
  now = Date.now(),
): LinkCheck {
  const bad = { ok: false, status: 403, reason: "Enlace no válido" } as const;
  const int = (v: string | undefined) => (v !== undefined && /^\d{1,10}$/.test(v) ? Number(v) : null);
  const exp = int(q.e);
  if (exp === null || !q.t || !/^[\w-]{1,64}$/.test(q.t) || !q.s) return bad;
  const fromS = q.d === undefined ? undefined : int(q.d);
  const toS = q.h === undefined ? undefined : int(q.h);
  if (fromS === null || toS === null) return bad;
  const link: AudioLink = { id, expMs: exp * 1000, tokenId: q.t, fromS, toS };
  const want = Buffer.from(sign(db, link));
  const got = Buffer.from(q.s);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return bad;
  if (link.expMs < now)
    return { ok: false, status: 410, reason: "El enlace ha caducado: pide otro con 'audio_llamada'." };
  return { ok: true, link };
}
