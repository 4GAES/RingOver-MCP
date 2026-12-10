import { contactKey } from "../../shared/format";
import { classifySource, type SourceKey } from "../../shared/sources";
import { localDay, localToUtc } from "../../shared/time";
import { type DB, setState } from "../db";
import { errMsg, log } from "../log";

// Fuente de cada lead: la hoja S2L del CRM (la misma que usa 4Geeks Center para España).
// Una fila por deal, con su teléfono y sus UTM. Se baja entera cada hora (≈13 MB) y cada
// llamada se cruza con su deal por los últimos 9 dígitos del teléfono.

/** CSV (RFC 4180): comillas, comillas dobles escapadas y saltos de línea dentro de un campo. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "2026-10-16 18:31:02" (hora de Madrid) → ms. */
function madridMs(v: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(v.trim());
  if (!m) return null;
  return localToUtc(m[1] as string, Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0));
}

class PrivateSheetError extends Error {
  constructor() {
    super("La hoja S2L ya no es accesible (¿la han hecho privada?)");
  }
}

export interface SheetOptions {
  sheetId: string;
  tab: string;
  fetchImpl?: typeof fetch;
}

export async function downloadSheet(o: SheetOptions): Promise<string> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(o.sheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(o.tab)}`;
  const f = o.fetchImpl ?? fetch;
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await f(url, { signal: AbortSignal.timeout(90_000), redirect: "follow" });
      if (!res.ok) throw new Error(`Hoja S2L ${res.status}`);
      const type = res.headers.get("content-type") ?? "";
      // Si la hoja deja de ser pública, Google devuelve la página de login (HTML): no tiene sentido reintentar.
      if (!type.includes("csv")) throw new PrivateSheetError();
      return await res.text();
    } catch (e) {
      if (e instanceof PrivateSheetError) throw e;
      last = e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt * (0.5 + Math.random())));
    }
  }
  throw last instanceof Error ? last : new Error(errMsg(last));
}

/** Sustituye los deals guardados por los de la hoja. Devuelve cuántos guardó. */
export function importDeals(db: DB, csv: string): number {
  const rows = parseCsv(csv);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = (name: string) => head.indexOf(name);
  const c = {
    id: at("deal_id"),
    phone: at("telephone"),
    created: at("create_date"),
    source: at("mkt_utm_source"),
    medium: at("mkt_utm_medium"),
    campaign: at("mkt_utm_campaign"),
    campaignName: at("mkt_campaign_name"),
    course: at("course"),
    status: at("status"),
    stage: at("deal_stage"),
    offer: at("deal_had_offer"),
    offerDate: at("date_offer"),
    wonDate: at("date_won"),
    lost: at("deal_lost_reason"),
    price: at("final_price"),
  };
  if (c.id < 0 || c.phone < 0 || c.source < 0) throw new Error("La hoja S2L no tiene las columnas esperadas");
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const deals: DealRow[] = [];
  for (const r of rows.slice(1)) {
    const src = get(r, c.source);
    const med = get(r, c.medium);
    const price = Number(get(r, c.price).replace(",", "."));
    deals.push({
      dealId: Number(get(r, c.id)),
      phone: get(r, c.phone),
      createdMs: madridMs(get(r, c.created)),
      source: classifySource(src, med),
      utmSource: src || null,
      utmMedium: med || null,
      utmCampaign: get(r, c.campaign) || null,
      campaignName: get(r, c.campaignName) || null,
      course: get(r, c.course) || null,
      status: get(r, c.status).toLowerCase() || null,
      stage: get(r, c.stage) || null,
      offer: get(r, c.offer) || null,
      offerMs: madridMs(get(r, c.offerDate)),
      wonMs: madridMs(get(r, c.wonDate)),
      lostReason: get(r, c.lost) || null,
      price: Number.isFinite(price) && price > 0 ? price : null,
    });
  }
  return replaceDeals(db, deals);
}

/** Un deal, venga de la hoja S2L o de 4Geeks Center. */
export interface DealRow {
  dealId: number;
  phone: string | null;
  createdMs: number | null;
  /** Alta del contacto (solo desde el Center): sirve para reconocer las reimportaciones. */
  contactCreatedMs?: number | null;
  source: SourceKey | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  campaignName: string | null;
  course: string | null;
  /** won · lost · open */
  status: string | null;
  stage: string | null;
  offer: string | null;
  offerMs: number | null;
  wonMs: number | null;
  lostReason: string | null;
  price: number | null;
}

/** Deal nuevo para un contacto que ya existía (de más de un día antes). */
const isRedeal = (d: DealRow) =>
  d.contactCreatedMs != null && d.createdMs !== null && d.createdMs - d.contactCreatedMs > 86_400_000;

/**
 * Sustituye los deals guardados. Las importaciones en bloque no son leads que llegaran ese día
 * y se marcan aparte: los días con más de 1.000 altas sin fuente clara (hoja S2L) y los días con
 * más de 200 deals nuevos para contactos que ya existían (Center; un día normal hay 3 de media).
 * Así no cuentan como leads ni tapan el deal original del contacto, que es el que tiene su resultado.
 */
export function replaceDeals(db: DB, deals: DealRow[]): number {
  const day = (ms: number | null) => (ms === null ? "" : localDay(ms));
  const perDay = new Map<string, number>();
  const redealsPerDay = new Map<string, number>();
  for (const d of deals) {
    const k = day(d.createdMs);
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
    if (isRedeal(d)) redealsPerDay.set(k, (redealsPerDay.get(k) ?? 0) + 1);
  }
  const ins = db.prepare(
    `INSERT OR REPLACE INTO lead_deals (deal_id, contact_key, created_ms, source, utm_source, utm_medium, utm_campaign,
       campaign_name, course, status, stage, offer, offer_ms, won_ms, lost_reason, price)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let n = 0;
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM lead_deals");
    for (const d of deals) {
      const key = contactKey(d.phone);
      if (!Number.isFinite(d.dealId) || d.dealId <= 0 || !key) continue;
      const k = day(d.createdMs);
      const bulk =
        (d.source === "seo_probable" && (perDay.get(k) ?? 0) > 1000) ||
        (isRedeal(d) && (redealsPerDay.get(k) ?? 0) > 200);
      ins.run(
        d.dealId,
        key,
        d.createdMs,
        bulk ? "importacion" : d.source,
        d.utmSource,
        d.utmMedium,
        d.utmCampaign,
        d.campaignName,
        d.course,
        d.status,
        d.stage,
        d.offer,
        d.offerMs,
        d.wonMs,
        d.lostReason,
        d.price,
      );
      n++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return n;
}

/**
 * Pone a cada llamada su deal y su fuente. Se prefieren los deals con UTM (una importación
 * masiva sin UTM no tapa la fuente real): el último creado antes de la llamada (con un día de
 * margen), si no el primero posterior, y si ninguno tiene UTM, el último deal del contacto.
 */
export function assignLeadSources(db: DB, sinceMs?: number): number {
  const scope = `contact_key IS NOT NULL AND internal = 0${sinceMs !== undefined ? " AND start_ms >= ?" : ""}`;
  const args = sinceMs !== undefined ? [sinceMs] : [];
  const r = db
    .prepare(
      `UPDATE calls SET lead_deal_id = COALESCE(
         (SELECT d.deal_id FROM lead_deals d WHERE d.contact_key = calls.contact_key AND d.source IS NOT NULL
            AND d.source NOT IN ('seo_probable', 'importacion') AND d.created_ms <= calls.start_ms + 86400000 ORDER BY d.created_ms DESC LIMIT 1),
         (SELECT d.deal_id FROM lead_deals d WHERE d.contact_key = calls.contact_key AND d.source IS NOT NULL
            AND d.source NOT IN ('seo_probable', 'importacion') ORDER BY d.created_ms ASC LIMIT 1),
         (SELECT d.deal_id FROM lead_deals d WHERE d.contact_key = calls.contact_key AND d.source IS NOT NULL
            ORDER BY d.created_ms DESC LIMIT 1))
       WHERE ${scope}`,
    )
    .run(...args);
  db.prepare(
    `UPDATE calls SET lead_source = (SELECT source FROM lead_deals WHERE deal_id = calls.lead_deal_id) WHERE ${scope}`,
  ).run(...args);
  return Number(r.changes);
}

/** Baja la hoja, guarda los deals y vuelve a cruzar todas las llamadas. */
export async function syncLeadSources(db: DB, o: SheetOptions): Promise<number> {
  const t0 = Date.now();
  const csv = await downloadSheet(o);
  const n = importDeals(db, csv);
  assignLeadSources(db);
  setState(db, "lead_sources_synced_ms", Date.now());
  setState(db, "lead_sources_origin", "hoja");
  log.info("fuentes de los leads actualizadas", { deals: n, ms: Date.now() - t0 });
  return n;
}
