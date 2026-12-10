import { serve } from "@hono/node-server";
import { CallAnalyzer } from "./analysis/analyzer";
import { OpenRouterClient } from "./analysis/openrouter";
import { createApp } from "./app";
import { CenterAuth } from "./auth/center";
import { GoogleAuth } from "./auth/google";
import { Sessions } from "./auth/sessions";
import { ApiTokens } from "./auth/tokens";
import { Users } from "./auth/users";
import { loadConfig } from "./config";
import { ActiveCampaign } from "./crm/activecampaign";
import { openDb } from "./db";
import { LeadMailer, Leads } from "./leads";
import { errMsg, log } from "./log";
import { McpLog } from "./mcp/log";
import { setCallbackAlertsSince } from "./queries/callbacks";
import { RingoverClient } from "./ringover/client";
import { centerCampaignMap, centerQuery } from "./sync/center-leads";
import { type LeadOrigin, Scheduler } from "./sync/scheduler";

const config = loadConfig();
const db = openDb(config.DB_PATH);
const center = new CenterAuth({ baseUrl: config.CENTER_URL, callsSlug: config.CENTER_CALLS_SLUG });
const users = new Users(db, config.ADMIN_EMAILS);
const sessions = new Sessions(db, center, users);
const tokens = new ApiTokens(db, users, config.MCP_TOKEN);
const mcpLog = new McpLog(db, { perMin: config.MCP_RATE_PER_MIN, perDay: config.MCP_RATE_PER_DAY });
const leads = new Leads(
  db,
  new LeadMailer({
    apiKey: config.BREVO_API_KEY,
    to: config.LEADS_TO,
    from: config.LEADS_FROM,
    fromName: config.LEADS_FROM_NAME,
  }),
);
// Limpieza cada hora: registro de más de 6 meses, códigos y tokens OAuth caducados y
// solicitudes de la landing fuera de plazo (política de privacidad).
setInterval(() => {
  mcpLog.prune();
  tokens.prune();
  leads.prune();
  analyzer.pruneTranscripts();
}, 3600_000).unref();
const google = new GoogleAuth({
  clientId: config.GOOGLE_CLIENT_ID,
  clientSecret: config.GOOGLE_CLIENT_SECRET,
  allowedDomain: config.GOOGLE_ALLOWED_DOMAIN,
  authUrl: config.GOOGLE_AUTH_URL,
  tokenUrl: config.GOOGLE_TOKEN_URL,
});

/** Origen de los leads: el CRM si hay credenciales; si no, la base del Center; si no, la hoja S2L. */
function leadOrigin(): LeadOrigin | undefined {
  const centerDb = config.CENTER_DB_URL ? centerQuery(config.CENTER_DB_URL) : null;
  if (config.AC_API_URL && config.AC_API_KEY)
    return {
      crm: {
        client: new ActiveCampaign({ baseUrl: config.AC_API_URL, apiKey: config.AC_API_KEY }),
        campaigns: centerDb ? () => centerCampaignMap(centerDb) : undefined,
      },
      everyMs: config.CRM_SYNC_MIN * 60_000,
    };
  if (centerDb) return { center: centerDb, everyMs: config.CENTER_SYNC_MIN * 60_000 };
  if (config.S2L_SHEET_ID) return { sheet: { sheetId: config.S2L_SHEET_ID, tab: config.S2L_SHEET_TAB } };
  return undefined;
}

let scheduler: Scheduler | null = null;
if (config.SYNC_ENABLED && config.RINGOVER_API_KEY) {
  const client = new RingoverClient({ apiKey: config.RINGOVER_API_KEY, baseUrl: config.RINGOVER_BASE_URL });
  scheduler = new Scheduler(db, client, leadOrigin(), config.TRANSCRIPTS_BACKFILL_DAYS);
  scheduler.start();
} else {
  log.warn("sincronización con Ringover desactivada");
}

// Análisis de cada llamada con IA: cada 5 minutos, las llamadas que ya terminaron.
setCallbackAlertsSince(config.CALLBACK_ALERTS_SINCE ? Date.parse(config.CALLBACK_ALERTS_SINCE) : null);
const analyzer = new CallAnalyzer(
  db,
  config.OPENROUTER_API_KEY
    ? new OpenRouterClient({
        apiKey: config.OPENROUTER_API_KEY,
        baseUrl: config.OPENROUTER_BASE_URL,
        models: config.ANALYSIS_MODELS.split(",")
          .map((m) => m.trim())
          .filter(Boolean),
        referer: config.PUBLIC_URL,
      })
    : null,
  {
    minSeconds: config.ANALYSIS_MIN_S,
    source: config.ANALYSIS_SOURCE,
    maxPerDay: config.ANALYSIS_MAX_PER_DAY,
    maxUsdPerDay: config.ANALYSIS_MAX_USD_PER_DAY,
    backfillDays: config.ANALYSIS_BACKFILL_DAYS,
  },
);
if (analyzer.enabled) {
  const tick = () =>
    void analyzer.runOnce(config.ANALYSIS_BATCH).then(
      (n) => n && log.info("llamadas analizadas", { n }),
      (e) => log.error("análisis de llamadas falló", { error: errMsg(e) }),
    );
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 5 * 60_000).unref();
} else {
  log.warn("análisis de llamadas desactivado (falta OPENROUTER_API_KEY)");
}

const app = createApp({
  db,
  config,
  sessions,
  center,
  users,
  tokens,
  mcpLog,
  leads,
  google,
  allowedDomain: config.GOOGLE_ALLOWED_DOMAIN,
  status: () => ({
    backfillRunning: scheduler?.status.backfillRunning ?? false,
    lastError: scheduler?.status.lastCallsError ?? null,
  }),
  syncNow: scheduler ? () => (scheduler as Scheduler).calls() : undefined,
  analysis: analyzer,
  // Sin clave de OpenRouter sigue sirviendo la transcripción de Ringover (sin pregunta).
  listen: (id, q) => analyzer.listen(id, q),
  // Buscar un tema sí necesita la IA: sin clave, 'audio_llamada' pide 'desde' y 'hasta'.
  findMoments: analyzer.enabled ? (id, topic) => analyzer.findMoments(id, topic) : undefined,
});

const server = serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST }, (info) =>
  log.info("ringover-analitica escuchando", { port: info.port, host: config.HOST }),
);

function shutdown(signal: string) {
  log.info("parando", { signal });
  scheduler?.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
