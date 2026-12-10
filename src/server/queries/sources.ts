import { OBJECTION_CATEGORIES, type ObjectionCategory } from "../../shared/analysis";
import {
  type CampaignQualityRow,
  SOURCES,
  type SourceKey,
  type SourceQuality,
  type SourceQualityRow,
} from "../../shared/sources";
import { type DB, getState } from "../db";
import { campaignIdSql, campaignKeySql, campaignLabelSql, NO_CAMPAIGN } from "./campaigns";
import { userWhere, type Who } from "./metrics";
import { resolvePeriod } from "./period";

const originOf = (v: string | null): SourceQuality["crm_origen"] =>
  v === "crm" || v === "center" || v === "hoja" ? v : null;

// Calidad de los leads por fuente: de los leads que ENTRARON en el periodo (cohorte), cuántos
// se llamaron y se contactaron, cuánto se tardó, cuántos recibieron oferta, cuántos compraron,
// por qué se perdieron y qué dijo de ellos la IA. Así se comparan fuentes con justicia.

interface Deal {
  deal_id: number;
  contact_key: string;
  created_ms: number;
  source: SourceKey | null;
  status: string | null;
  offer: string | null;
  offer_ms: number | null;
  lost_reason: string | null;
  price: number | null;
  campaign_key: string;
  campaign_label: string | null;
  campaign_id: string | null;
}

interface CallRow {
  cdr_id: number;
  contact_key: string;
  start_ms: number;
  is_answered: number;
  incall_s: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

export function sourceQuality(
  db: DB,
  f: { from: string; to: string; who?: Who },
  now = Date.now(),
): SourceQuality {
  const p = resolvePeriod(f.from, f.to, now);
  const deals = db
    .prepare(
      `SELECT deal_id, contact_key, created_ms, source, status, offer, offer_ms, lost_reason, price,
              ${campaignKeySql("ld")} AS campaign_key, ${campaignLabelSql("ld")} AS campaign_label,
              ${campaignIdSql("ld")} AS campaign_id
       FROM lead_deals ld WHERE created_ms >= ? AND created_ms < ? AND source IS NOT NULL`,
    )
    .all(p.startMs, p.endMs) as unknown as Deal[];

  // Llamadas a esos contactos desde un día antes de que entraran (sin límite por arriba).
  const u = userWhere(f.who && (typeof f.who === "number" || f.who.length) ? f.who : undefined, "c.user_id");
  const calls = db
    .prepare(
      `SELECT c.cdr_id, c.contact_key, c.start_ms, c.is_answered, c.incall_s FROM calls c
       WHERE c.internal = 0 AND c.start_ms >= ? AND c.contact_key IN
         (SELECT contact_key FROM lead_deals WHERE created_ms >= ? AND created_ms < ?)
         ${u ? `AND ${u.sql}` : ""}`,
    )
    .all(p.startMs - 86_400_000, p.startMs, p.endMs, ...(u?.params ?? [])) as unknown as CallRow[];
  const byContact = new Map<string, CallRow[]>();
  for (const c of calls) {
    const l = byContact.get(c.contact_key) ?? [];
    l.push(c);
    byContact.set(c.contact_key, l);
  }

  // Lo que dijo la IA de esas llamadas.
  const ai = new Map<number, { nota: number | null; real: boolean; interes: string | null }>();
  const objections = new Map<number, ObjectionCategory[]>();
  if (calls.length) {
    const rows = db
      .prepare(
        `SELECT a.cdr_id, a.nota, a.conversacion_real, json_extract(a.data, '$.interes_estudiante') AS interes
         FROM call_analyses a JOIN calls c ON c.cdr_id = a.cdr_id
         WHERE a.status = 'ok' AND c.start_ms >= ? AND c.contact_key IN
           (SELECT contact_key FROM lead_deals WHERE created_ms >= ? AND created_ms < ?)`,
      )
      .all(p.startMs - 86_400_000, p.startMs, p.endMs) as {
      cdr_id: number;
      nota: number | null;
      conversacion_real: number;
      interes: string | null;
    }[];
    for (const r of rows) ai.set(r.cdr_id, { nota: r.nota, real: !!r.conversacion_real, interes: r.interes });
    const obj = db
      .prepare(
        `SELECT o.cdr_id, o.categoria FROM call_objections o JOIN calls c ON c.cdr_id = o.cdr_id
         WHERE c.start_ms >= ? AND c.contact_key IN (SELECT contact_key FROM lead_deals WHERE created_ms >= ? AND created_ms < ?)`,
      )
      .all(p.startMs - 86_400_000, p.startMs, p.endMs) as { cdr_id: number; categoria: ObjectionCategory }[];
    for (const o of obj) objections.set(o.cdr_id, [...(objections.get(o.cdr_id) ?? []), o.categoria]);
  }

  const selected = Boolean(u);
  const groups = new Map<SourceKey, Deal[]>();
  for (const d of deals) {
    if (!d.source) continue;
    // Con selección de comerciales, solo los leads que llamaron ellos.
    if (selected && !byContact.has(d.contact_key)) continue;
    groups.set(d.source, [...(groups.get(d.source) ?? []), d]);
  }

  const summarize = (key: SourceKey | "todas", list: Deal[], nombre?: string): SourceQualityRow => {
    const firstMins: number[] = [];
    const lost = new Map<string, number>();
    const objCount = new Map<ObjectionCategory, number>();
    const notas: number[] = [];
    const seenCalls = new Set<number>();
    const r: SourceQualityRow = {
      fuente: key,
      nombre: nombre ?? (key === "todas" ? "Todas las fuentes" : SOURCES[key]),
      leads: list.length,
      llamados: 0,
      contactados: 0,
      conversacion5: 0,
      primera_llamada_min: null,
      con_oferta: 0,
      ganados: 0,
      facturacion: 0,
      perdidos: 0,
      datos_falsos: 0,
      no_contesta: 0,
      motivos_perdida: [],
      analizadas: 0,
      nota_ia: null,
      interes_alto: 0,
      objecion_principal: null,
    };
    for (const d of list) {
      const cs = (byContact.get(d.contact_key) ?? []).filter((c) => c.start_ms >= d.created_ms - 86_400_000);
      if (cs.length) {
        r.llamados++;
        firstMins.push(Math.max(0, (Math.min(...cs.map((c) => c.start_ms)) - d.created_ms) / 60_000));
      }
      if (cs.some((c) => c.is_answered)) r.contactados++;
      if (cs.some((c) => c.is_answered && c.incall_s >= 300)) r.conversacion5++;
      if (d.offer_ms || d.offer) r.con_oferta++;
      if (d.status === "won") {
        r.ganados++;
        r.facturacion += d.price ?? 0;
      }
      if (d.status === "lost") {
        r.perdidos++;
        const reason = d.lost_reason || "Sin motivo";
        lost.set(reason, (lost.get(reason) ?? 0) + 1);
        if (/fake/i.test(reason)) r.datos_falsos++;
        if (/doesn.?t answer/i.test(reason)) r.no_contesta++;
      }
      let interested = false;
      for (const c of cs) {
        if (seenCalls.has(c.cdr_id)) continue;
        seenCalls.add(c.cdr_id);
        const a = ai.get(c.cdr_id);
        if (!a) continue;
        r.analizadas++;
        if (a.real && a.nota !== null) notas.push(a.nota);
        if (a.interes === "alto") interested = true;
        for (const o of objections.get(c.cdr_id) ?? []) objCount.set(o, (objCount.get(o) ?? 0) + 1);
      }
      if (interested) r.interes_alto++;
    }
    const m = median(firstMins);
    r.primera_llamada_min = m === null ? null : Math.round(m);
    r.motivos_perdida = [...lost]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([motivo, leads]) => ({ motivo, leads }));
    r.nota_ia = notas.length ? Math.round((notas.reduce((s, x) => s + x, 0) / notas.length) * 10) / 10 : null;
    const top = [...objCount].sort((a, b) => b[1] - a[1])[0];
    r.objecion_principal = top ? OBJECTION_CATEGORIES[top[0]] : null;
    r.facturacion = Math.round(r.facturacion);
    return r;
  };

  const byCampaign = (key: SourceKey, list: Deal[]): CampaignQualityRow[] => {
    const camps = new Map<string, { nombre: string; ids: Set<string>; deals: Deal[] }>();
    for (const d of list) {
      const g = camps.get(d.campaign_key) ?? {
        nombre: d.campaign_label ?? NO_CAMPAIGN,
        ids: new Set<string>(),
        deals: [],
      };
      if (d.campaign_id) g.ids.add(d.campaign_id);
      g.deals.push(d);
      camps.set(d.campaign_key, g);
    }
    return [...camps]
      .map(([clave, g]) => {
        const { campanas: _, ...row } = summarize(key, g.deals, g.nombre);
        return { ...row, clave, campana_id: g.ids.size === 1 ? ([...g.ids][0] as string) : null };
      })
      .sort((a, b) => b.leads - a.leads || a.nombre.localeCompare(b.nombre, "es"));
  };

  const fuentes = [...groups]
    .map(([k, l]) => ({ ...summarize(k, l), ...(k === "importacion" ? {} : { campanas: byCampaign(k, l) }) }))
    .sort((a, b) => b.leads - a.leads);
  const crm = db.prepare("SELECT MAX(created_ms) AS m FROM lead_deals").get() as { m: number | null };
  return {
    periodo: { desde: p.from, hasta: p.to },
    crm_hasta_ms: crm.m,
    crm_origen: originOf(getState(db, "lead_sources_origin")),
    total: summarize(
      "todas",
      [...groups].flatMap(([k, l]) => (k === "importacion" ? [] : l)),
    ),
    fuentes,
  };
}
