import { describe, expect, it } from "vitest";
import { ActiveCampaign } from "../../src/server/crm/activecampaign";
import { getState } from "../../src/server/db";
import { callOrigins, listCalls, numberHistory } from "../../src/server/queries/metrics";
import { sourceQuality } from "../../src/server/queries/sources";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import { courseOf, syncCrmLeads } from "../../src/server/sync/crm-leads";
import { call, memDb } from "./helpers";

// Origen de cada lead leído directamente del CRM (ActiveCampaign), contra una API falsa.

const NOW = Date.parse("2026-10-20T18:00:00Z");

interface FakeDeal {
  id: string;
  contact: string;
  cdate: string;
  mdate: string;
  status: string;
  stage: string;
  title: string;
  currency: string;
  value: string;
  custom?: Record<string, string>;
}
interface FakeContact {
  id: string;
  phone: string;
  cdate: string;
  fields: Record<string, string>;
}

/** ActiveCampaign falso: guarda las peticiones y responde como la API v3. */
function fakeCrm(deals: FakeDeal[], contacts: FakeContact[]) {
  const seen: URL[] = [];
  const page = <T>(list: T[], url: URL) => {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 100);
    return { items: list.slice(offset, offset + limit), meta: { total: String(list.length) } };
  };
  const fetchImpl = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    seen.push(url);
    const path = url.pathname.replace(/^\/api\/3/, "");
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    if (path === "/fields") {
      // Los ids NO son los que usa el Center (utm_source no es el 59): se encuentran por el nombre.
      const all = [
        { id: "159", title: "UTM Source", perstag: "UTM_SOURCE" },
        { id: "136", title: "UTM Medium", perstag: "UTM_MEDIUM" },
        { id: "133", title: "UTM Campaign", perstag: "UTM_CAMPAIGN" },
        { id: "160", title: "utm_url", perstag: "UTM_URL" },
        { id: "59", title: "fbc cookie", perstag: "FBC" },
        { id: "2", title: "Course", perstag: "COURSE" },
      ];
      const p = page(all, url);
      return json({ fields: p.items, meta: p.meta });
    }
    if (path === "/dealCustomFieldMeta") {
      const all = [
        { id: "74", fieldLabel: "won_date", personalization: "WON_DATE" },
        { id: "45", fieldLabel: "Final price", personalization: "FINAL_PRICE" },
        { id: "37", fieldLabel: "deal_had_offer", personalization: "DEAL_HAD_OFFER" },
        { id: "59", fieldLabel: "offer_sent_date", personalization: "OFFER_SENT_DATE" },
        { id: "106", fieldLabel: "Lost reason ES", personalization: "LOST_REASON_ES" },
      ];
      const p = page(all, url);
      return json({ dealCustomFieldMeta: p.items, meta: p.meta });
    }
    if (path === "/dealGroups")
      return json({
        dealGroups: [
          { id: "9", title: "4Geeks LATAM" },
          { id: "4", title: "4Geeks Madrid PT" },
        ],
      });
    if (path === "/dealStages")
      return json({
        dealStages: [
          { id: "41", title: "To Contact" },
          { id: "42", title: "Won FS" },
        ],
        meta: { total: "2" },
      });
    if (path === "/deals") {
      const after = url.searchParams.get("filters[updated_after]");
      const list = deals.filter((d) => !after || d.mdate.slice(0, 10) >= after);
      const p = page(list, url);
      return json({
        deals: p.items.map(({ custom, ...d }) => d),
        dealCustomFieldData: p.items.flatMap((d) =>
          Object.entries(d.custom ?? {}).map(([fid, v]) => ({
            deal_id: d.id,
            custom_field_id: fid,
            custom_field_text_value: fid === "45" ? null : v,
            custom_field_currency_value: fid === "45" ? v : null,
          })),
        ),
        meta: p.meta,
      });
    }
    if (path === "/contacts") {
      const ids = url.searchParams.getAll("ids[]");
      const list = contacts.filter((c) => ids.includes(c.id));
      return json({
        contacts: list.map(({ fields, ...c }) => c),
        fieldValues: list.flatMap((c) =>
          Object.entries(c.fields).map(([field, value]) => ({ contact: c.id, field, value })),
        ),
        meta: { total: String(list.length) },
      });
    }
    return new Response("no", { status: 404 });
  }) as typeof fetch;
  const ac = new ActiveCampaign({
    baseUrl: "https://cuenta.api-us1.com",
    apiKey: "k",
    minIntervalMs: 0,
    fetchImpl,
    sleep: async () => {},
  });
  return { ac, seen };
}

const deal = (id: number, contact: number, over: Partial<FakeDeal> = {}): FakeDeal => ({
  id: String(id),
  contact: String(contact),
  cdate: "2026-10-05T04:00:00-05:00",
  mdate: "2026-10-05T04:00:00-05:00",
  status: "0",
  stage: "41",
  title: "Lead - FS",
  currency: "eur",
  value: "0",
  ...over,
});

describe("origen desde el CRM (ActiveCampaign)", () => {
  function setup() {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-10-05T10:00:00Z", talk: 300, contact_number: "34600000001" }),
      call({ start: "2026-10-05T11:00:00Z", talk: 60, contact_number: "34600000002" }),
      call({ start: "2026-10-05T12:00:00Z", talk: 60, contact_number: "34600000003" }),
    ]);
    recomputeNewness(db);
    const deals = [
      // Meta con su campaña; vendido (estado 1 + fecha de venta), precio en céntimos.
      deal(1, 11, {
        status: "1",
        stage: "42",
        custom: { "74": "2026-10-06", "45": "480000", "37": '["STRONG_FEEDBACK"]', "59": "2026-10-05" },
      }),
      // Google Ads mostrado en YouTube; perdido.
      deal(2, 12, { status: "2", custom: { "106": "Not Now" } }),
      // Sin UTM: «Probable SEO / GEO».
      deal(3, 13),
    ];
    const contacts: FakeContact[] = [
      {
        id: "11",
        phone: "+34 600 000 001",
        cdate: "2026-10-05T04:00:00-05:00",
        fields: {
          "159": "ig",
          "136": "ppc",
          "133": "120212345678900001",
          "59": "PR+q3Czf(p$285",
          "2": "full-stack",
        },
      },
      {
        id: "12",
        phone: "600000002",
        cdate: "2026-10-05T04:00:00-05:00",
        fields: {
          "159": "google",
          "136": "cpc",
          "133": "24301824448",
          "160":
            "https://4geeks.com/es/landing?utm_source=google&gclid=SECRETO123&cq_net=ytis&cq_plac=youtube.com",
        },
      },
      { id: "13", phone: "34600000003", cdate: "2026-10-05T04:00:00-05:00", fields: {} },
    ];
    return { db, deals, contacts, ...fakeCrm(deals, contacts) };
  }

  it("lee el pipeline de España con sus contactos y clasifica como el Center (y YouTube aparte)", async () => {
    const { db, ac, seen } = setup();
    const campaigns = async () =>
      new Map([["120212345678900001", { channel: "Meta", name: "4GA-ES-META-FS" }]]);
    const r = await syncCrmLeads(db, ac, { campaigns, now: () => NOW });
    expect(r).toMatchObject({ deals: 3, read: 3, contacts: 3, full: true });
    // Solo el pipeline de España.
    expect(seen.find((u) => u.pathname.endsWith("/deals"))?.searchParams.get("filters[group]")).toBe("4");
    expect(getState(db, "lead_sources_origin")).toBe("crm");

    const q = sourceQuality(db, { from: "2026-10-01", to: "2026-10-10" }, NOW);
    expect(q.crm_origen).toBe("crm");
    expect(q.fuentes.find((f) => f.fuente === "meta_ads")).toMatchObject({
      leads: 1,
      ganados: 1,
      facturacion: 4800,
      con_oferta: 1,
    });
    expect(q.fuentes.find((f) => f.fuente === "meta_ads")?.campanas?.[0]?.nombre).toBe("4GA-ES-META-FS");
    expect(q.fuentes.find((f) => f.fuente === "youtube_ads")).toMatchObject({ leads: 1, perdidos: 1 });
    expect(q.fuentes.find((f) => f.fuente === "seo_probable")?.leads).toBe(1);

    // El origen tal cual en el CRM, en cada llamada y en la ficha (utm_source por su nombre, no el id 59).
    const items = listCalls(db, { from: "2026-10-05", to: "2026-10-05" }, NOW).items;
    expect(Object.fromEntries(items.map((c) => [c.number, c.source?.crm]))).toEqual({
      "34600000001": "ig / ppc",
      "34600000002": "google / cpc",
      "34600000003": "Sin UTM",
    });
    expect(numberHistory(db, "600000001")?.lead).toMatchObject({
      course: "fs",
      status: "won",
      stage: "Won FS",
    });

    // De la URL de llegada solo se guardan la red y el sitio del anuncio.
    const stored = JSON.stringify(db.prepare("SELECT * FROM crm_contacts").all());
    expect(stored).toContain("ytis");
    expect(stored).not.toContain("SECRETO123");
    expect(stored).not.toContain("+34 600");
  });

  it("después, solo lo que cambió (y los contactos de esos deals)", async () => {
    const { db, ac, seen, deals } = setup();
    await syncCrmLeads(db, ac, { now: () => NOW });
    seen.length = 0;
    deals.push(deal(4, 11, { cdate: "2026-10-20T04:00:00-05:00", mdate: "2026-10-20T04:00:00-05:00" }));
    const r = await syncCrmLeads(db, ac, { now: () => NOW + 600_000 });
    expect(r).toMatchObject({ full: false, read: 1, contacts: 1, deals: 4 });
    const dealsReq = seen.find((u) => u.pathname.endsWith("/deals"));
    expect(dealsReq?.searchParams.get("filters[updated_after]")).toBe("2026-10-18");
    expect(seen.find((u) => u.pathname.endsWith("/contacts"))?.searchParams.getAll("ids[]")).toEqual(["11"]);
  });

  it("filtra las llamadas por el origen tal cual en el CRM", async () => {
    const { db, ac } = setup();
    await syncCrmLeads(db, ac, { now: () => NOW });
    const day = { from: "2026-10-05", to: "2026-10-05" };
    expect(
      callOrigins(db, day, NOW)
        .map((o) => o.clave)
        .sort(),
    ).toEqual(["Sin UTM", "google / cpc", "ig / ppc"]);
    expect(callOrigins(db, { ...day, fuente: "meta_ads" }, NOW)).toEqual([
      { clave: "ig / ppc", nombre: "ig / ppc", llamadas: 1 },
    ]);
    expect(listCalls(db, { ...day, origen: "google / cpc" }, NOW).items.map((c) => c.number)).toEqual([
      "34600000002",
    ]);
    expect(listCalls(db, { ...day, origenContiene: "ppc" }, NOW).total).toBe(1);
  });

  it("si el CRM no tiene el pipeline de España, lo dice y no borra nada", async () => {
    const db = memDb();
    const ac = new ActiveCampaign({
      baseUrl: "https://x.api-us1.com/api/3",
      apiKey: "k",
      minIntervalMs: 0,
      sleep: async () => {},
      fetchImpl: (async (u: URL | RequestInfo) =>
        new Response(
          JSON.stringify(String(u).includes("dealGroups") ? { dealGroups: [] } : { meta: { total: "0" } }),
        )) as typeof fetch,
    });
    await expect(syncCrmLeads(db, ac)).rejects.toThrow(/4Geeks Madrid PT/);
  });
});

describe("curso del deal", () => {
  it("etapa si está ganado > utm_course > título (el último curso) > interés del contacto", () => {
    const base = { status: "0", stage: null, utmCourse: null, title: null, contactCourse: null };
    expect(courseOf({ ...base, status: "1", stage: "Won AI ENG", title: "Ana - FS" })).toBe("ai");
    expect(courseOf({ ...base, utmCourse: "cybersecurity", title: "Ana - FS" })).toBe("cs");
    expect(courseOf({ ...base, title: "Ana - FS - vendido DS" })).toBe("ds");
    expect(courseOf({ ...base, title: "SPAIN lead", contactCourse: "ai-engineering" })).toBe("ai");
    expect(courseOf(base)).toBeNull();
  });
});
