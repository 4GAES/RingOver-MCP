import { createHash, randomBytes } from "node:crypto";
import type { DB } from "../db";
import type { CatalogEntry } from "./server";

// Herramientas nuevas sin reconectar. Las apps (Claude Code, claude.ai…) guardan la lista de
// herramientas al conectarse. Cuando cambia (al desplegar una herramienta nueva), la próxima
// consulta de cada conexión con la lista vieja lleva el aviso estándar de MCP
// `notifications/tools/list_changed`, y la app vuelve a pedir la lista ella sola.

/** Cuánto se recuerda una conexión que ya no pregunta nada. */
const KEEP_MS = 30 * 86400_000;
const SESSION_RE = /^ses_[\w-]{16,64}$/;

/** Huella de la lista de herramientas: cambia si cambia un nombre, un texto o un parámetro. */
export function toolsVersion(tools: CatalogEntry[]): string {
  const canon = tools
    .map((t) => [t.name, t.title, t.description, [...t.params].sort()])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return createHash("sha256").update(JSON.stringify(canon)).digest("base64url").slice(0, 16);
}

/** Id de sesión que se da a cada conexión nueva (cabecera Mcp-Session-Id del estándar). */
export const newSessionId = () => `ses_${randomBytes(18).toString("base64url")}`;

/** Clave de una conexión: su sesión si la manda (válida), si no, el token. */
export function connectionKey(tokenId: string, sessionHeader: string | undefined): string {
  return sessionHeader && SESSION_RE.test(sessionHeader) ? `${tokenId}:${sessionHeader}` : tokenId;
}

export class ToolsSync {
  private pruned = 0;

  constructor(
    private readonly db: DB,
    readonly version: string,
  ) {}

  /** Esta conexión ya tiene la lista de ahora (la acaba de pedir, o se le acaba de avisar). */
  seen(key: string, now = Date.now()) {
    this.db
      .prepare(
        `INSERT INTO mcp_tools_seen (key, version, seen_ms) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET version = excluded.version, seen_ms = excluded.seen_ms`,
      )
      .run(key, this.version, now);
    if (now - this.pruned > 86400_000) {
      this.pruned = now;
      this.db.prepare("DELETE FROM mcp_tools_seen WHERE seen_ms < ?").run(now - KEEP_MS);
    }
  }

  /**
   * ¿Hay que avisar a esta conexión de que la lista cambió? Solo si se sabe que tiene una vieja
   * (una conexión desconocida recibe la respuesta de siempre). Una vez por versión: si la app no
   * hace caso del aviso, no se le repite en cada consulta.
   */
  outdated(key: string): boolean {
    const r = this.db.prepare("SELECT version FROM mcp_tools_seen WHERE key = ?").get(key) as
      | { version: string }
      | undefined;
    return r !== undefined && r.version !== this.version;
  }
}
