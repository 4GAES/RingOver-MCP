import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import { CenterAuth } from "../../src/server/auth/center";
import { Sessions } from "../../src/server/auth/sessions";
import { ApiTokens } from "../../src/server/auth/tokens";
import { Users } from "../../src/server/auth/users";
import { openDb } from "../../src/server/db";
import { McpLog } from "../../src/server/mcp/log";
import { mcpCatalog } from "../../src/server/mcp/server";
import { connectionKey, toolsVersion } from "../../src/server/mcp/tools-sync";
import { memDb } from "./helpers";

const TOKEN = "t".repeat(40);
const SSE = "application/json, text/event-stream";

function setup() {
  const db = memDb();
  const users = new Users(db, "jefa@equipo.test");
  const center = new CenterAuth({
    baseUrl: "http://center.test",
    callsSlug: "admisiones-contactabilidad",
    fetchImpl: async () => new Response("", { status: 404 }),
  });
  const app = createApp({
    db,
    config: {
      COOKIE_SECURE: false,
      MCP_TOKEN: TOKEN,
      STATIC_DIR: "./no-existe",
      NODE_ENV: "test",
      CENTER_PUBLIC_URL: "https://center.test",
      PUBLIC_URL: "https://ringover.test",
      SSO_CLIENT_ID: "ringover",
    },
    sessions: new Sessions(db, center, users),
    center,
    users,
    tokens: new ApiTokens(db, users, TOKEN),
    mcpLog: new McpLog(db, { perMin: 60, perDay: 2000 }),
    status: () => ({}),
  });
  let n = 0;
  const rpc = (method: string, params: unknown, o: { session?: string; accept?: string } = {}) =>
    app.request("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: o.accept ?? SSE,
        authorization: `Bearer ${TOKEN}`,
        ...(o.session ? { "mcp-session-id": o.session } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
    });
  const connect = async () => {
    const res = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "claude-code", version: "9" },
    });
    const session = res.headers.get("mcp-session-id") ?? "";
    await rpc("tools/list", {}, { session });
    return session;
  };
  const ask = (session?: string, accept?: string) =>
    rpc("tools/call", { name: "comerciales", arguments: {} }, { session, accept });
  /** Simula que se desplegó una lista nueva: lo que cada conexión tenía es la versión vieja. */
  const deploy = () => db.prepare("UPDATE mcp_tools_seen SET version = 'vieja'").run();
  return { app, db, rpc, connect, ask, deploy };
}

/** Mensajes de una respuesta del MCP, venga en JSON o en stream (SSE). */
async function messages(res: Response): Promise<{ method?: string; result?: unknown }[]> {
  const text = await res.text();
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    return text
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => JSON.parse(l.slice(6)));
  }
  return [JSON.parse(text)];
}
const notified = (m: { method?: string }[]) => m.some((x) => x.method === "notifications/tools/list_changed");

describe("herramientas nuevas sin reconectar", () => {
  it("cada conexión nueva recibe su sesión y, con la lista al día, nada cambia (JSON de siempre)", async () => {
    const s = setup();
    const session = await s.connect();
    expect(session).toMatch(/^ses_[\w-]{20,}$/);
    const res = await s.ask(session);
    expect(res.headers.get("content-type")).toContain("application/json");
    const m = await messages(res);
    expect(notified(m)).toBe(false);
    expect(m[0]?.result).toBeTruthy();
  });

  it("tras desplegar una lista nueva, la próxima consulta avisa una vez y la respuesta llega igual", async () => {
    const s = setup();
    const session = await s.connect();
    s.deploy();
    const first = await s.ask(session);
    expect(first.headers.get("content-type")).toContain("text/event-stream");
    const m = await messages(first);
    expect(notified(m)).toBe(true);
    expect(m.findIndex((x) => x.method)).toBeLessThan(m.findIndex((x) => x.result)); // el aviso, antes
    expect(m.find((x) => x.result)).toBeTruthy();
    // Una vez por versión: si la app no recarga, no se le repite en cada consulta.
    expect(notified(await messages(await s.ask(session)))).toBe(false);
  });

  it("cada sesión se avisa por separado aunque compartan token", async () => {
    const s = setup();
    const a = await s.connect();
    const b = await s.connect();
    expect(a).not.toBe(b);
    s.deploy();
    expect(notified(await messages(await s.ask(a)))).toBe(true);
    expect(notified(await messages(await s.ask(b)))).toBe(true);
    // Si la app vuelve a pedir la lista (lo normal tras el aviso), ya está al día.
    s.deploy();
    await s.rpc("tools/list", {}, { session: a });
    expect(notified(await messages(await s.ask(a)))).toBe(false);
  });

  it("las conexiones sin sesión se avisan una vez por token; una desconocida, nunca", async () => {
    const s = setup();
    expect(notified(await messages(await s.ask()))).toBe(false); // nunca pidió la lista
    await s.rpc("tools/list", {});
    s.deploy();
    expect(notified(await messages(await s.ask()))).toBe(true);
    expect(notified(await messages(await s.ask()))).toBe(false);
  });

  it("también avisa en herramientas con parámetros", async () => {
    const s = setup();
    const session = await s.connect();
    s.deploy();
    const res = await s.rpc("tools/call", { name: "resumen", arguments: { periodo: "hoy" } }, { session });
    const m = await messages(res);
    expect(notified(m)).toBe(true);
    expect(m.find((x) => x.result)).toBeTruthy();
  });

  it("al desplegar esto, las conexiones que ya consultaban quedan marcadas para el aviso", () => {
    const dir = mkdtempSync(join(tmpdir(), "ringover-"));
    try {
      const file = join(dir, "db.sqlite");
      const old = openDb(file);
      const ins = old.prepare(
        "INSERT INTO mcp_calls (ts_ms, token_id, owner_email, client, method, tool, status) VALUES (1, ?, 'a@b', 'c', ?, 'resumen', 'ok')",
      );
      ins.run("config", "tools/call");
      ins.run("tok_x", "tools/call");
      ins.run("tok_solo_conecto", "initialize");
      // Vuelve a la base de antes de esta migración y la abre otra vez, como al desplegar.
      old.exec("DROP TABLE mcp_tools_seen; UPDATE schema_version SET version = 13");
      old.close();
      const db = openDb(file);
      const rows = db.prepare("SELECT key, version FROM mcp_tools_seen ORDER BY key").all();
      expect(rows).toEqual([
        { key: "config", version: "antes" },
        { key: "tok_x", version: "antes" },
      ]);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una app que solo acepta JSON nunca recibe el stream", async () => {
    const s = setup();
    const res = await s.ask(undefined, "application/json");
    expect(res.headers.get("content-type") ?? "").not.toContain("text/event-stream");
  });

  it("una sesión inventada no se mezcla con otras y cerrar la sesión no falla", async () => {
    expect(connectionKey("tok", "ses_<script>")).toBe("tok");
    expect(connectionKey("tok", "ses_abcdefghijklmnopqrstuv")).toBe("tok:ses_abcdefghijklmnopqrstuv");
    const s = setup();
    const session = await s.connect();
    const del = await s.app.request("/mcp", {
      method: "DELETE",
      headers: { authorization: `Bearer ${TOKEN}`, "mcp-session-id": session },
    });
    expect(del.status).toBeLessThan(500);
  });

  it("la huella cambia al añadir una herramienta o tocar su texto, no por el orden", () => {
    const tools = mcpCatalog(memDb()).tools;
    const v = toolsVersion(tools);
    expect(toolsVersion([...tools].reverse())).toBe(v);
    expect(toolsVersion(tools.slice(1))).not.toBe(v);
    const [first, ...rest] = tools;
    expect(toolsVersion([{ ...(first as (typeof tools)[0]), description: "otra" }, ...rest])).not.toBe(v);
    expect(tools.map((t) => t.name)).toContain("audio_llamada");
  });
});
