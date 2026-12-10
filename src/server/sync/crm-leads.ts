import { contactKey } from "../../shared/format";
import { centerChannel } from "../../shared/sources";
import type { ActiveCampaign } from "../crm/activecampaign";
import { type DB, getState, setState, tx } from "../db";
import { errMsg, log } from "../log";
import { type CampaignMap, SPAIN_PIPELINES } from "./center-leads";
import { assignLeadSources, type DealRow, replaceDeals } from "./lead-sources";

// Origen de cada lead leído directamente del CRM (ActiveCampaign): los deals del pipeline de
// España y sus contactos. La primera vez se baja todo; después, solo lo que cambió (con dos días
// de margen por la zona horaria de la cuenta), y una vez por semana todo otra vez para limpiar lo
// que salió del pipeline. Los canales, con las mismas reglas que el Center (centerChannel).

const DAY = 86_400_000;
const FULL_EVERY_MS = 7 * DAY;

// ── Campos personalizados: se buscan por su nombre; si no aparece, el id que usa el Center ──────

/** Ids de los campos del CRM que se leen. */
export interface CrmFields {
  contact: {
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    utmContent: string | null;
    utmTerm: string | null;
    utmUrl: string | null;
    course: string | null;
  };
  deal: {
    wonDate: string | null;
    offerDate: string | null;
    finalPrice: string | null;
    offerQuality: string | null;
    utmCourse: string | null;
    lostReason: string[];
  };
}

interface FieldMeta {
  id: string;
  names: string[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** El campo cuyo nombre (título o etiqueta de personalización) encaja; si no, el id conocido. */
function pick(list: FieldMeta[], test: RegExp, known: string | null): string | null {
  const hit = list.find((f) => f.names.some((n) => test.test(norm(n))));
  if (hit) return hit.id;
  if (!known) return null;
  return !list.length || list.some((f) => f.id === known) ? known : null;
}

export async function crmFields(ac: ActiveCampaign): Promise<CrmFields> {
  const contact: FieldMeta[] = [];
  for await (const p of ac.pages<{ fields?: { id: string; title?: string; perstag?: string }[] }>("/fields"))
    for (const f of p.fields ?? [])
      contact.push({ id: String(f.id), names: [f.title ?? "", f.perstag ?? ""] });
  const deal: FieldMeta[] = [];
  for await (const p of ac.pages<{
    dealCustomFieldMeta?: { id: string; fieldLabel?: string; personalization?: string }[];
  }>("/dealCustomFieldMeta"))
    for (const f of p.dealCustomFieldMeta ?? [])
      deal.push({ id: String(f.id), names: [f.fieldLabel ?? "", f.personalization ?? ""] });
  const lost = deal.filter((f) => f.names.some((n) => /lost_?reason|motivo_de_perdida/.test(norm(n))));
  return {
    contact: {
      utmSource: pick(contact, /^utm_?source$/, "59"),
      utmMedium: pick(contact, /^utm_?medium$/, "36"),
      utmCampaign: pick(contact, /^utm_?campaign$/, "33"),
      utmContent: pick(contact, /^utm_?content$/, "35"),
      utmTerm: pick(contact, /^utm_?term$/, "65"),
      utmUrl: pick(contact, /^utm_?url$/, "60"),
      course: pick(contact, /^course$/, "2"),
    },
    deal: {
      wonDate: pick(deal, /^won_?date$/, "74"),
      offerDate: pick(deal, /^offer_?sent(_?date)?$/, "59"),
      finalPrice: pick(deal, /^final_?price$/, "45"),
      offerQuality: pick(deal, /^deal_?had_?offer$/, "37"),
      utmCourse: pick(deal, /^utm_?course$/, "6"),
      lostReason: lost.length ? lost.map((f) => f.id) : ["106", "87", "2"],
    },
  };
}

// ── Curso del deal (mismas reglas que el Center, en códigos de la app) ─────────────────────────

const COURSE_SLUGS: Record<string, string> = {
  "full-stack": "fs",
  "data-science": "ds",
  "datascience-ml": "ds",
  "machine-learning": "ds",
  cybersecurity: "cs",
  "ai-engineering": "ai",
  "ai-flex": "ai",
  "applied-ai": "ai",
};
const TITLE_TOKENS: [RegExp, string][] = [
  [/AI[\s\-_]?ENG\w*|APPLIED[\s\-_]?AI|AI[\s\-_]?FLEX|ARTIFICIAL|MACHINE[\s\-_]?LEARNING/g, "ai"],
  [/FULL[\s\-_]?STACK/g, "fs"],
  [/DATA[\s\-_]?SCIENCE|DATASCIENCE/g, "ds"],
  [/CYBERSECURITY|CYBER\b|SECURITY/g, "cs"],
  [/\bAI\b|\bIA\b|\bAIE\b|\bIAE\b/g, "ai"],
  [/\bFS\b/g, "fs"],
  [/\bDS\b/g, "ds"],
  [/\bCS\b/g, "cs"],
];

/** Etapa si está ganado > utm_course del deal > título (el último curso que nombra) > interés del contacto. */
export function courseOf(d: {
  status: string | null;
  stage: string | null;
  utmCourse: string | null;
  title: string | null;
  contactCourse: string | null;
}): string | null {
  const stage = (d.stage ?? "").toUpperCase();
  if (d.status === "1" && stage.includes("WON")) {
    for (const [re, c] of [
      [/\bAI\b|AI[\s\-_]?ENG/, "ai"],
      [/\bFS\b|FULL/, "fs"],
      [/\bDS\b|DATA/, "ds"],
      [/\bCS\b|CYBER/, "cs"],
    ] as const)
      if (re.test(stage)) return c;
  }
  const slug = COURSE_SLUGS[(d.utmCourse ?? "").trim().toLowerCase()];
  if (slug) return slug;
  const title = (d.title ?? "").toUpperCase();
  let last: { at: number; c: string } | null = null;
  for (const [re, c] of TITLE_TOKENS)
    for (const m of title.matchAll(re)) if (!last || m.index >= last.at) last = { at: m.index, c };
  if (last) return last.c;
  return COURSE_SLUGS[(d.contactCourse ?? "").trim().toLowerCase()] ?? null;
}

// ── Lectura de páginas del CRM ─────────────────────────────────────────────────────────────────

interface AcDeal {
  id: string | number;
  contact?: string | number | null;
  cdate?: string | null;
  mdate?: string | null;
  status?: string | number | null;
  stage?: string | number | null;
  title?: string | null;
  currency?: string | null;
  value?: string | number | null;
}

interface AcDealField {
  deal_id?: string | number;
  custom_field_id?: string | number;
  custom_field_text_value?: string | null;
  custom_field_date_value?: string | null;
  custom_field_number_value?: string | number | null;
  custom_field_currency_value?: string | number | null;
}

export interface CrmDeal {
  dealId: number;
  contactId: number | null;
  createdMs: number | null;
  updatedMs: number | null;
  status: string | null;
  stage: string | null;
  title: string | null;
  currency: string | null;
  price: number | null;
  wonMs: number | null;
  offer: string | null;
  offerMs: number | null;
  lostReason: string | null;
  utmCourse: string | null;
}

const ms = (v: unknown) => {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = Date.parse(v.trim().replace(" ", "T"));
  return Number.isFinite(t) ? t : null;
};
const text = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v).trim();
  return s && s !== "undefined" ? s : null;
};
/** Los desplegables vienen como '["valor"]': el primero. */
const unwrap = (v: string | null) => {
  if (v?.startsWith('["') && v.endsWith('"]')) {
    try {
      const a = JSON.parse(v) as unknown[];
      return text(a[0]);
    } catch {
      return v;
    }
  }
  return v;
};

/** Deals de una página con sus campos personalizados. */
export function parseDeals(
  page: { deals?: AcDeal[]; dealCustomFieldData?: AcDealField[] },
  f: CrmFields,
  stages: Map<string, string>,
): CrmDeal[] {
  const custom = new Map<string, Map<string, string>>();
  for (const c of page.dealCustomFieldData ?? []) {
    const v = unwrap(
      text(c.custom_field_text_value) ??
        text(c.custom_field_date_value) ??
        text(c.custom_field_number_value) ??
        text(c.custom_field_currency_value),
    );
    if (!v) continue;
    const id = String(c.deal_id);
    const m = custom.get(id) ?? new Map<string, string>();
    m.set(String(c.custom_field_id), v);
    custom.set(id, m);
  }
  return (page.deals ?? []).map((d) => {
    const cf = custom.get(String(d.id)) ?? new Map<string, string>();
    const get = (id: string | null) => (id ? (cf.get(id) ?? null) : null);
    const status = text(d.status);
    // Precio real: campo «Final price» en céntimos (el valor del deal no es la matrícula).
    const cents = Number(get(f.deal.finalPrice) ?? d.value ?? Number.NaN);
    const lost = f.deal.lostReason.map(get).find(Boolean) ?? null;
    const stageId = text(d.stage);
    return {
      dealId: Number(d.id),
      contactId: text(d.contact) ? Number(d.contact) : null,
      createdMs: ms(d.cdate),
      updatedMs: ms(d.mdate),
      status,
      stage: stageId ? (stages.get(stageId) ?? stageId) : null,
      title: text(d.title),
      currency: text(d.currency)?.toLowerCase() ?? null,
      price: Number.isFinite(cents) && cents > 0 ? cents / 100 : null,
      wonMs: ms(get(f.deal.wonDate)),
      offer: get(f.deal.offerQuality),
      offerMs: ms(get(f.deal.offerDate)),
      lostReason: status === "2" ? lost : null,
      utmCourse: get(f.deal.utmCourse),
    };
  });
}

export interface CrmContact {
  contactId: number;
  contactKey: string | null;
  createdMs: number | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  adsNetwork: string | null;
  adsPlacement: string | null;
  course: string | null;
}

/** De la URL de llegada, solo dónde se vio el anuncio (cq_net / cq_plac de Google Ads). */
function adsWhere(url: string | null): { network: string | null; placement: string | null } {
  const q = (k: string) => {
    const m = url ? new RegExp(`[?&]${k}=([^&#]*)`).exec(url) : null;
    if (!m) return null;
    try {
      return text(decodeURIComponent((m[1] as string).replace(/\+/g, " ")));
    } catch {
      return text(m[1]);
    }
  };
  return { network: q("cq_net"), placement: q("cq_plac") };
}

export function parseContacts(
  page: {
    contacts?: { id: string | number; phone?: string | null; cdate?: string | null }[];
    fieldValues?: { contact?: string | number; field?: string | number; value?: string | null }[];
  },
  f: CrmFields,
): CrmContact[] {
  const values = new Map<string, Map<string, string>>();
  for (const v of page.fieldValues ?? []) {
    const val = unwrap(text(v.value));
    if (!val) continue;
    const id = String(v.contact);
    const m = values.get(id) ?? new Map<string, string>();
    m.set(String(v.field), val);
    values.set(id, m);
  }
  return (page.contacts ?? []).map((c) => {
    const fv = values.get(String(c.id)) ?? new Map<string, string>();
    const get = (id: string | null) => (id ? (fv.get(id) ?? null) : null);
    const where = adsWhere(get(f.contact.utmUrl));
    return {
      contactId: Number(c.id),
      contactKey: contactKey(c.phone),
      createdMs: ms(c.cdate),
      utmSource: get(f.contact.utmSource),
      utmMedium: get(f.contact.utmMedium),
      utmCampaign: get(f.contact.utmCampaign),
      utmContent: get(f.contact.utmContent),
      utmTerm: get(f.contact.utmTerm),
      adsNetwork: where.network,
      adsPlacement: where.placement,
      course: get(f.contact.course),
    };
  });
}

// ── Guardado y sincronización ──────────────────────────────────────────────────────────────────

function saveDeals(db: DB, deals: CrmDeal[], syncedMs: number) {
  const ins = db.prepare(
    `INSERT OR REPLACE INTO crm_deals (deal_id, contact_id, created_ms, updated_ms, status, stage, title, currency,
       price, won_ms, offer, offer_ms, lost_reason, utm_course, synced_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  tx(db, () => {
    for (const d of deals) {
      if (!Number.isFinite(d.dealId)) continue;
      ins.run(
        d.dealId,
        d.contactId,
        d.createdMs,
        d.updatedMs,
        d.status,
        d.stage,
        d.title,
        d.currency,
        d.price,
        d.wonMs,
        d.offer,
        d.offerMs,
        d.lostReason,
        d.utmCourse,
        syncedMs,
      );
    }
  });
}

function saveContacts(db: DB, contacts: CrmContact[], fetchedMs: number) {
  const ins = db.prepare(
    `INSERT OR REPLACE INTO crm_contacts (contact_id, contact_key, created_ms, utm_source, utm_medium, utm_campaign,
       utm_content, utm_term, ads_network, ads_placement, course, fetched_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  tx(db, () => {
    for (const c of contacts)
      ins.run(
        c.contactId,
        c.contactKey,
        c.createdMs,
        c.utmSource,
        c.utmMedium,
        c.utmCampaign,
        c.utmContent,
        c.utmTerm,
        c.adsNetwork,
        c.adsPlacement,
        c.course,
        fetchedMs,
      );
  });
}

/** Los deals guardados del CRM, ya con su canal, listos para cruzar con las llamadas. */
export function crmDealRows(db: DB, campaigns: CampaignMap = new Map()): DealRow[] {
  const rows = db
    .prepare(
      `SELECT d.*, c.contact_key, c.created_ms AS contact_created_ms, c.utm_source, c.utm_medium, c.utm_campaign,
              c.ads_network, c.ads_placement, c.course AS contact_course
       FROM crm_deals d LEFT JOIN crm_contacts c ON c.contact_id = d.contact_id`,
    )
    .all() as Record<string, string | number | null>[];
  return rows.map((r) => {
    const s = (k: string) => text(r[k]);
    const n = (k: string) => (r[k] === null || r[k] === undefined ? null : Number(r[k]));
    // El origen como lo calcula el Center: utm_campaign, si no utm_source, si no utm_medium.
    const raw = s("utm_campaign") ?? s("utm_source") ?? s("utm_medium");
    const camp = raw ? campaigns.get(raw) : undefined;
    const status = s("status");
    const wonMs = n("won_ms");
    const offer = s("offer");
    return {
      dealId: Number(r.deal_id),
      phone: s("contact_key"),
      createdMs: n("created_ms"),
      contactCreatedMs: n("contact_created_ms"),
      source: centerChannel(raw, camp?.channel ?? null, {
        utmSource: s("utm_source"),
        utmMedium: s("utm_medium"),
        network: s("ads_network"),
        placement: s("ads_placement"),
        campaignName: camp?.name ?? null,
      }),
      utmSource: s("utm_source"),
      utmMedium: s("utm_medium"),
      utmCampaign: raw,
      campaignName: camp?.name ?? null,
      course: courseOf({
        status,
        stage: s("stage"),
        utmCourse: s("utm_course"),
        title: s("title"),
        contactCourse: s("contact_course"),
      }),
      // Venta como en el Center: estado 1 y con fecha de venta.
      status: status === "1" && wonMs ? "won" : status === "2" ? "lost" : "open",
      stage: s("stage"),
      offer: offer && /feedback/i.test(offer) ? offer : null,
      offerMs: n("offer_ms"),
      wonMs,
      lostReason: s("lost_reason"),
      // Solo importes en euros (España); el resto no se suma.
      price: (s("currency") ?? "eur") === "eur" ? n("price") : null,
    };
  });
}

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);

export interface CrmSyncOptions {
  /** Nombres y canal de las campañas de anuncios (del Center), si hay conexión. */
  campaigns?: () => Promise<CampaignMap>;
  now?: () => number;
}

/** Lee del CRM lo que cambió, guarda y vuelve a cruzar todas las llamadas. */
export async function syncCrmLeads(
  db: DB,
  ac: ActiveCampaign,
  o: CrmSyncOptions = {},
): Promise<{ deals: number; read: number; contacts: number; full: boolean }> {
  const now = o.now ?? Date.now;
  const t0 = now();
  const fields = await crmFields(ac);

  // El pipeline de España y los nombres de sus etapas.
  const groups = await ac.get<{ dealGroups?: { id: string; title?: string }[] }>("/dealGroups", {
    limit: 100,
  });
  const group = (groups.dealGroups ?? []).find((g) => SPAIN_PIPELINES.includes((g.title ?? "").trim()));
  if (!group) throw new Error(`El CRM no tiene el pipeline «${SPAIN_PIPELINES[0]}»`);
  const stages = new Map<string, string>();
  for await (const p of ac.pages<{ dealStages?: { id: string; title?: string }[] }>("/dealStages", {
    "filters[d_groupid]": group.id,
  }))
    for (const s of p.dealStages ?? []) stages.set(String(s.id), s.title ?? String(s.id));

  // Deals: todo la primera vez y una vez por semana; si no, lo que cambió.
  const last = Number(getState(db, "crm_synced_ms") ?? 0);
  const lastFull = Number(getState(db, "crm_full_ms") ?? 0);
  const full = !last || t0 - lastFull > FULL_EVERY_MS;
  const params: Record<string, string> = {
    "filters[group]": String(group.id),
    include: "dealCustomFieldData",
    "orders[cdate]": "ASC",
  };
  if (!full) params["filters[updated_after]"] = ymd(last - 2 * DAY);
  const touched = new Set<number>();
  let read = 0;
  for await (const page of ac.pages<{ deals?: AcDeal[]; dealCustomFieldData?: AcDealField[] }>(
    "/deals",
    params,
  )) {
    const deals = parseDeals(page, fields, stages);
    saveDeals(db, deals, t0);
    read += deals.length;
    for (const d of deals) if (d.contactId) touched.add(d.contactId);
  }
  if (full) db.prepare("DELETE FROM crm_deals WHERE synced_ms < ?").run(t0);

  // Contactos: los de los deals que cambiaron y los que aún no tenemos.
  const missing = db
    .prepare(
      `SELECT DISTINCT contact_id FROM crm_deals WHERE contact_id IS NOT NULL
       AND contact_id NOT IN (SELECT contact_id FROM crm_contacts)`,
    )
    .all() as { contact_id: number }[];
  for (const m of missing) touched.add(m.contact_id);
  const ids = [...touched];
  let contacts = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const page = await ac.get<Parameters<typeof parseContacts>[0]>("/contacts", {
      "ids[]": batch,
      include: "fieldValues",
      limit: 100,
    });
    const list = parseContacts(page, fields);
    saveContacts(db, list, now());
    contacts += list.length;
  }

  setState(db, "crm_synced_ms", t0);
  if (full) setState(db, "crm_full_ms", t0);
  const campaigns = o.campaigns
    ? await o.campaigns().catch((e) => {
        log.warn("sin nombres de campañas del Center", { error: errMsg(e) });
        return new Map() as CampaignMap;
      })
    : new Map();
  const n = replaceDeals(db, crmDealRows(db, campaigns));
  assignLeadSources(db);
  setState(db, "lead_sources_synced_ms", now());
  setState(db, "lead_sources_origin", "crm");
  log.info("origen de los leads actualizado desde el CRM", {
    deals: n,
    read,
    contacts,
    full,
    ms: now() - t0,
  });
  return { deals: n, read, contacts, full };
}
