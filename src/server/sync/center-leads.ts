import pg from "pg";
import { centerChannel } from "../../shared/sources";
import { type DB, setState } from "../db";
import { errMsg, log } from "../log";
import { assignLeadSources, type DealRow, replaceDeals } from "./lead-sources";

// Origen de cada lead desde 4Geeks Center (su base de datos, espejo de ActiveCampaign).
// Solo lectura: una consulta en una transacción READ ONLY con tiempo máximo. Los canales se
// calculan con las mismas reglas que los paneles del Center (centerChannel).

/** Pipeline de ventas de España en el Center (el único que cuenta, decisión del 8-jul). */
export const SPAIN_PIPELINES = ["4Geeks Madrid PT"];

export type CenterQuery = (sql: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

const SQL = `
  SELECT d.ac_id AS deal_id,
         c.phone,
         c.source,
         c.custom_fields->>'utm_source' AS utm_source,
         c.custom_fields->>'utm_medium' AS utm_medium,
         c.custom_fields->>'utm_campaign' AS utm_campaign,
         substring(c.custom_fields->>'utm_url' from '[?&]cq_net=([^&#]*)') AS ads_network,
         substring(c.custom_fields->>'utm_url' from '[?&]cq_plac=([^&#]*)') AS ads_placement,
         cs.source AS campaign_channel,
         cs.campaign_name,
         (EXTRACT(EPOCH FROM d.ac_created_at) * 1000)::bigint AS created_ms,
         (EXTRACT(EPOCH FROM c.ac_created_at) * 1000)::bigint AS contact_created_ms,
         d.status,
         d.stage,
         d.course,
         d.lost_reason,
         d.offer_quality,
         (EXTRACT(EPOCH FROM d.offer_sent_at) * 1000)::bigint AS offer_ms,
         (EXTRACT(EPOCH FROM d.won_at) * 1000)::bigint AS won_ms,
         d.value,
         d.currency
  FROM ac_deals d
  JOIN ac_contacts c ON c.ac_id = d.contact_ac_id
  LEFT JOIN LATERAL (
    SELECT s.source, s.campaign_name FROM sheet_campaign_spend s
    WHERE s.campaign_id = trim(c.source) ORDER BY s.date_new DESC LIMIT 1
  ) cs ON true
  WHERE d.pipeline = ANY($1) AND c.phone IS NOT NULL AND c.phone <> ''`;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v);
  return s ? s : null;
};

/** Cursos del Center a los códigos de la app. */
const COURSE_CODES: Record<string, string> = {
  "full stack": "fs",
  "full-stack": "fs",
  "artificial intelligence": "ai",
  "ai engineering": "ai",
  "ai-engineering": "ai",
  cybersecurity: "cs",
  "data science": "ds",
  "data-science": "ds",
};

/** De una fila del Center a un deal. Venta como en el Center: estado 1 y con fecha de venta. */
export function dealFromCenter(r: Record<string, unknown>): DealRow {
  const status = str(r.status);
  const wonMs = num(r.won_ms);
  const currency = (str(r.currency) ?? "eur").toLowerCase();
  const course = str(r.course)?.toLowerCase() ?? null;
  // Calidad de la oferta (STRONG/SOFT/SUPER_SOFT_FEEDBACK); una cita agendada no es una oferta.
  const offer = str(r.offer_quality);
  return {
    dealId: num(r.deal_id) ?? 0,
    phone: str(r.phone),
    createdMs: num(r.created_ms),
    contactCreatedMs: num(r.contact_created_ms),
    source: centerChannel(str(r.source), str(r.campaign_channel), {
      utmSource: str(r.utm_source),
      utmMedium: str(r.utm_medium),
      network: str(r.ads_network),
      placement: str(r.ads_placement),
      campaignName: str(r.campaign_name),
    }),
    utmSource: str(r.utm_source),
    utmMedium: str(r.utm_medium),
    utmCampaign: str(r.utm_campaign) ?? str(r.source),
    campaignName: str(r.campaign_name),
    course: course ? (COURSE_CODES[course] ?? course) : null,
    status:
      (status === "1" || status === "won") && wonMs
        ? "won"
        : status === "2" || status === "lost"
          ? "lost"
          : "open",
    stage: str(r.stage),
    offer: offer && /feedback/i.test(offer) ? offer : null,
    offerMs: num(r.offer_ms),
    wonMs,
    lostReason: str(r.lost_reason),
    // Solo importes en euros (España); el resto no se suma.
    price: currency === "eur" ? num(r.value) : null,
  };
}

/** Lee los deals de España del Center, sustituye los guardados y vuelve a cruzar las llamadas. */
export async function syncCenterLeads(db: DB, query: CenterQuery): Promise<number> {
  const t0 = Date.now();
  const { rows } = await query(SQL, [SPAIN_PIPELINES]);
  const n = replaceDeals(db, rows.map(dealFromCenter));
  assignLeadSources(db);
  setState(db, "lead_sources_synced_ms", Date.now());
  setState(db, "lead_sources_origin", "center");
  log.info("origen de los leads actualizado desde Center", { deals: n, ms: Date.now() - t0 });
  return n;
}

/** Campaña de anuncios → canal (Meta, Google, TikTok…) y nombre, del mapa de gasto del Center. */
export type CampaignMap = Map<string, { channel: string | null; name: string | null }>;

/** El mapa de gasto del Center (lo usa el lector del CRM: ActiveCampaign no sabe nombres de campañas). */
export async function centerCampaignMap(query: CenterQuery): Promise<CampaignMap> {
  const { rows } = await query(
    `SELECT DISTINCT ON (trim(campaign_id)) trim(campaign_id) AS id, source, campaign_name
     FROM sheet_campaign_spend WHERE campaign_id IS NOT NULL
     ORDER BY trim(campaign_id), date_new DESC`,
    [],
  );
  const map: CampaignMap = new Map();
  for (const r of rows) {
    const id = str(r.id);
    if (id) map.set(id, { channel: str(r.source), name: str(r.campaign_name) });
  }
  return map;
}

/** Conexión de solo lectura a la base del Center: transacción READ ONLY y 60 s como máximo. */
export function centerQuery(url: string): CenterQuery {
  const pool = new pg.Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 60_000,
    application_name: "ringover-4geeks",
  });
  pool.on("error", (e) => log.warn("conexión con Center caída", { error: errMsg(e) }));
  return async (sql, params) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN READ ONLY");
      const res = await client.query(sql, params);
      await client.query("COMMIT");
      return { rows: res.rows };
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  };
}
