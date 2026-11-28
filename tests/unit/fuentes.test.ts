import { describe, expect, it } from "vitest";
import { callCampaigns, listCalls, numberHistory } from "../../src/server/queries/metrics";
import { sourceQuality } from "../../src/server/queries/sources";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import { dealFromCenter, syncCenterLeads } from "../../src/server/sync/center-leads";
import {
  assignLeadSources,
  downloadSheet,
  importDeals,
  parseCsv,
  replaceDeals,
} from "../../src/server/sync/lead-sources";
import { centerChannel, classifySource, SOURCES } from "../../src/shared/sources";
import { call, memDb } from "./helpers";

// Origen de cada lead (Google Ads, Meta, SEO, IAs…) desde 4Geeks Center o la hoja S2L del CRM.

const NOW = Date.parse("2026-10-20T18:00:00Z");
const DAY = "2026-10-20";

const HEAD =
  "deal_id,contact,title,create_date,mkt_campaign_name,mkt_utm_campaign,mkt_utm_source,mkt_utm_medium,course,status,telephone,email";
const sheet = (rows: string[]) => [HEAD, ...rows].join("\n");

describe("clasificación de la fuente", () => {
  it("con las reglas del Center: campañas por id, IAs, social orgánico y el resto «Probable SEO / GEO»", () => {
    expect(centerChannel("120212345678901234")).toBe("meta_ads"); // id de campaña de Meta (15-20 cifras)
    expect(centerChannel("21934567890")).toBe("google_ads"); // id de campaña de Google (10-14 cifras)
    expect(centerChannel("4GA-ES-TT-FS", "TikTok")).toBe("tiktok_ads"); // por el mapa de campañas
    expect(centerChannel("chatgpt.com")).toBe("ia_chatgpt");
    expect(centerChannel("perplexity")).toBe("ia_perplexity");
    expect(centerChannel("bioig")).toBe("social_instagram");
    expect(centerChannel("biotiktok")).toBe("social_tiktok");
    expect(centerChannel("mybusiness")).toBe("gmb");
    expect(centerChannel("eventbrite")).toBe("eventos");
    expect(centerChannel("coursereport")).toBe("referral");
    expect(centerChannel("google")).toBe("seo");
    // Lo que el Center cuenta como SEO sin ninguna pista.
    expect(centerChannel(null)).toBe("seo_probable");
    expect(centerChannel("  ")).toBe("seo_probable");
    expect(centerChannel("formulario-web")).toBe("seo_probable");
    expect(SOURCES.seo_probable).toBe("Probable SEO / GEO");
  });

  it("YouTube, que el Center no separa: anuncios que se vieron en YouTube y orgánico", () => {
    // Anuncio de Google mostrado en YouTube (red ytis/yts/ytif, sitio youtube.com).
    expect(centerChannel("24301824448", "Google", { network: "ytis", placement: "youtube.com" })).toBe(
      "youtube_ads",
    );
    expect(centerChannel("24301824448", null, { network: "yts" })).toBe("youtube_ads");
    // La misma campaña Demand Gen mostrada en Gmail o Discover sigue siendo Google Ads.
    expect(centerChannel("24301824448", "Google", { network: "d", placement: "mail.google.com" })).toBe(
      "google_ads",
    );
    // Campañas de vídeo o de YouTube por su nombre.
    expect(centerChannel("19554854526", null, { campaignName: "ES-Youtube" })).toBe("youtube_ads");
    expect(
      centerChannel("22274285684", null, { campaignName: "ES-Conversiones de video del 2025-02-22" }),
    ).toBe("youtube_ads");
    expect(centerChannel("24277958845", null, { campaignName: "ES-Noskip_PMax_AIEngineer_2026-09" })).toBe(
      "google_ads",
    );
    // Orgánico: el origen o el utm_source dicen YouTube (el Center lo contaría como SEO).
    expect(centerChannel("guia_evento_marco", null, { utmSource: "youtube" })).toBe("youtube");
    expect(centerChannel("youtube-marco")).toBe("youtube");
    // «ORGig» del CRM es Instagram orgánico (sin otra pista, el Center lo contaría como SEO).
    expect(centerChannel("ORGig", null, { utmSource: "ORGig" })).toBe("social_instagram");
    expect(centerChannel("120212345678901234", null, { utmSource: "ORGig" })).toBe("meta_ads");
    // Sin pista para la regla del Center (un nombre de campaña), pero el CRM dice utm_source / utm_medium.
    expect(centerChannel("ES-Brand-Bing", null, { utmSource: "bing", utmMedium: "cpc" })).toBe("bing_ads");
    expect(centerChannel("retargeting-otoño", null, { utmSource: "fb", utmMedium: "paid_social" })).toBe(
      "meta_ads",
    );
    expect(centerChannel("ES-Search-FS", null, { utmSource: "google", utmMedium: "cpc" })).toBe("google_ads");
    // Un canal de pago solo si el medio lo dice.
    expect(centerChannel("formulario-web", null, { utmSource: "google" })).toBe("seo_probable");
    expect(classifySource("fb", "paid_social")).toBe("meta_ads");
    // Un anuncio de Meta no pasa a YouTube aunque traiga utm_source=youtube.
    expect(centerChannel("120212345678901234", null, { utmSource: "youtube" })).toBe("meta_ads");
    expect(SOURCES.youtube).toBe("YouTube orgánico");
    expect(SOURCES.youtube_ads).toBe("YouTube Ads");
    // Desde el Center: la red y el sitio salen de la URL de llegada.
    expect(
      dealFromCenter({
        deal_id: "1",
        phone: "600000001",
        source: "24301824448",
        ads_network: "ytis",
        ads_placement: "youtube.com",
      }).source,
    ).toBe("youtube_ads");
  });

  it("de utm_source + utm_medium (hoja S2L) a los mismos canales", () => {
    expect(classifySource("google", "cpc")).toBe("google_ads");
    expect(classifySource("google", "organic")).toBe("seo");
    expect(classifySource("meta", "cpc")).toBe("meta_ads");
    expect(classifySource("meta", "bio")).toBe("social_otros");
    expect(classifySource("instagram", "bio organico")).toBe("social_instagram");
    expect(classifySource("tiktok", "cpc")).toBe("tiktok_ads");
    expect(classifySource("tiktok", "bio")).toBe("social_tiktok");
    expect(classifySource("youtube", "")).toBe("youtube");
    expect(classifySource("youtube", "cpc")).toBe("youtube_ads");
    expect(classifySource("chatgpt.com", "")).toBe("ia_chatgpt");
    expect(classifySource("verticales", "referral")).toBe("referral");
    expect(classifySource("", "")).toBe("seo_probable");
    expect(classifySource("qa-dup-test", "")).toBeNull();
    expect(classifySource("algo-raro", "x")).toBe("seo_probable");
  });

  it("lee CSV con comillas, comas y saltos de línea dentro de un campo", () => {
    expect(parseCsv('a,b\n"1, uno","dice ""hola""\ny adiós"\n')).toEqual([
      ["a", "b"],
      ["1, uno", 'dice "hola"\ny adiós'],
    ]);
  });
});

describe("fuente de cada llamada", () => {
  function seeded() {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-10-20T08:00:00Z", talk: 300, contact_number: "34600000001" }),
      call({ start: "2026-10-20T09:00:00Z", talk: 60, contact_number: "34600000002" }),
      call({ start: "2026-10-20T10:00:00Z", talk: 60, contact_number: "34600000003" }),
      call({ start: "2026-10-20T11:00:00Z", talk: 60, contact_number: "34699999999" }), // no está en el CRM
    ]);
    recomputeNewness(db);
    importDeals(
      db,
      sheet([
        // 1: deal de Google Ads y, después, la importación masiva sin UTM: gana el que tiene UTM.
        '101,1,A,2026-09-01 10:00:00,"4GA-ES-SEARCH-FS",123,google,cpc,fs,open,34600000001,a@x.test',
        "102,1,A,2026-10-16 18:00:00,,,,,fs,open,34600000001,a@x.test",
        // 2: Meta con campaña.
        "201,2,B,2026-10-10 09:00:00,4GA-ES-META-AI,456,meta,cpc,ai,open,600000002,b@x.test",
        // 3: solo sin UTM.
        "301,3,C,2026-10-01 09:00:00,,,,,cs,open,+34 600 000 003,c@x.test",
        // Prueba: no cuenta.
        "401,4,D,2026-10-01 09:00:00,,,qa-dup-test,,cs,open,34600000004,d@x.test",
      ]),
    );
    assignLeadSources(db);
    return db;
  }

  it("cruza por teléfono y prefiere el deal con UTM frente a una importación sin ella", () => {
    const items = listCalls(seeded(), { from: DAY, to: DAY }, NOW).items;
    const by = Object.fromEntries(items.map((c) => [c.number, c.source]));
    expect(by["34600000001"]).toMatchObject({
      key: "google_ads",
      label: "Google Ads",
      campaign: "4GA-ES-SEARCH-FS",
    });
    expect(by["34600000002"]).toMatchObject({ key: "meta_ads", campaign: "4GA-ES-META-AI" });
    expect(by["34600000003"]?.key).toBe("seo_probable");
    expect(by["34699999999"]).toBeNull();
  });

  it("filtra por fuente y ordena por fuente o por fecha (también al revés)", () => {
    const db = seeded();
    expect(listCalls(db, { from: DAY, to: DAY, fuente: "meta_ads" }, NOW).total).toBe(1);
    expect(listCalls(db, { from: DAY, to: DAY, fuente: "ninguna" }, NOW).items[0]?.number).toBe(
      "34699999999",
    );
    const bySource = listCalls(db, { from: DAY, to: DAY, orden: "fuente" }, NOW).items.map(
      (c) => c.source?.label ?? "—",
    );
    expect(bySource).toEqual(["Google Ads", "Meta Ads (FB/IG)", "Probable SEO / GEO", "—"]);
    const asc = listCalls(db, { from: DAY, to: DAY, orden: "fecha_asc" }, NOW).items.map((c) => c.number);
    expect(asc[0]).toBe("34600000001");
    // Paginación: por fecha con cursor, por fuente por posición.
    const p1 = listCalls(db, { from: DAY, to: DAY, orden: "fuente", limit: 2 }, NOW);
    expect(p1.next).toBe("o:2");
    const p2 = listCalls(db, { from: DAY, to: DAY, orden: "fuente", limit: 2, cursor: p1.next }, NOW);
    expect(p2.items.map((c) => c.source?.label ?? "—")).toEqual(["Probable SEO / GEO", "—"]);
    const a1 = listCalls(db, { from: DAY, to: DAY, orden: "fecha_asc", limit: 3 }, NOW);
    const a2 = listCalls(db, { from: DAY, to: DAY, orden: "fecha_asc", limit: 3, cursor: a1.next }, NOW);
    expect(a2.items.map((c) => c.number)).toEqual(["34699999999"]);
  });

  it("si la hoja deja de ser pública, lo dice claro en vez de guardar basura", async () => {
    const html: typeof fetch = async () =>
      new Response("<html>login</html>", { headers: { "content-type": "text/html" } });
    await expect(downloadSheet({ sheetId: "x", tab: "spain", fetchImpl: html })).rejects.toThrow(/privada/);
  });
});

describe("calidad por fuente", () => {
  const H =
    "deal_id,create_date,mkt_utm_source,mkt_utm_medium,mkt_campaign_name,course,status,deal_stage,deal_had_offer,date_offer,date_won,deal_lost_reason,final_price,telephone";
  function seeded() {
    const db = memDb();
    saveCalls(db, [
      // Lead 1 (Google): llamado a los 30 min, contestó 6 min, compró.
      call({ start: "2026-10-05T08:30:00Z", talk: 360, contact_number: "34600000001" }),
      // Lead 2 (Google): llamado a las 2 h, no contestó, perdido por no contestar.
      call({ start: "2026-10-05T10:00:00Z", talk: 0, contact_number: "34600000002" }),
      // Lead 3 (Meta): contestó 1 min, datos falsos.
      call({ start: "2026-10-06T09:10:00Z", talk: 60, contact_number: "34600000003", user: 2 }),
    ]);
    recomputeNewness(db);
    importDeals(
      db,
      [
        H,
        "1,2026-10-05 10:00:00,google,cpc,ES-SEARCH,fs,Won,WON,STRONG_FEEDBACK,2026-10-05 12:00:00,2026-10-06 10:00:00,,4800,34600000001",
        "2,2026-10-05 10:00:00,google,cpc,ES-SEARCH,ai,Lost,LOST,,,,Doesn't answer the phone or email,,34600000002",
        "3,2026-10-06 11:00:00,meta,cpc,ES-META,cs,Lost,LOST,,,,Fake contact details,,34600000003",
        "4,2026-10-06 11:00:00,meta,cpc,ES-META,cs,Open,TO CONTACT,,,,,,34600000004", // sin llamar
        "5,2026-09-01 11:00:00,google,cpc,ES-SEARCH,fs,Won,WON,,,,,4900,34600000005", // fuera del periodo
      ].join("\n"),
    );
    assignLeadSources(db);
    return db;
  }

  it("cuenta contacto, conversación, primera llamada, oferta, ventas y pérdidas por fuente", () => {
    const q = sourceQuality(seeded(), { from: "2026-10-01", to: "2026-10-10" }, NOW);
    const g = q.fuentes.find((f) => f.fuente === "google_ads");
    const m = q.fuentes.find((f) => f.fuente === "meta_ads");
    expect(g).toMatchObject({
      leads: 2,
      llamados: 2,
      contactados: 1,
      conversacion5: 1,
      con_oferta: 1,
      ganados: 1,
      facturacion: 4800,
      perdidos: 1,
      no_contesta: 1,
      primera_llamada_min: 75, // entró a las 10:00 de Madrid (08:00 UTC): llamadas a los 30 y a los 120 min
    });
    expect(m).toMatchObject({ leads: 2, llamados: 1, contactados: 1, datos_falsos: 1 });
    expect(m?.motivos_perdida[0]).toEqual({ motivo: "Fake contact details", leads: 1 });
    expect(q.total).toMatchObject({ leads: 4, ganados: 1 });
  });

  it("con selección de comerciales, solo los leads que llamaron ellos", () => {
    const q = sourceQuality(seeded(), { from: "2026-10-01", to: "2026-10-10", who: [2] }, NOW);
    expect(q.fuentes.map((f) => [f.fuente, f.leads])).toEqual([["meta_ads", 1]]);
  });

  it("un día con más de 1.000 altas sin UTM es una importación en bloque y no cuenta en el total", () => {
    const db = memDb();
    const rows = [H];
    for (let i = 0; i < 1001; i++)
      rows.push(
        `${100 + i},2026-10-16 18:00:00,,,,fs,Open,TO CONTACT,,,,,,346${String(10000000 + i).padStart(8, "0")}`,
      );
    rows.push("9,2026-10-16 18:00:00,google,cpc,X,fs,Open,TO CONTACT,,,,,,34600000009");
    importDeals(db, rows.join("\n"));
    const q = sourceQuality(db, { from: "2026-10-16", to: "2026-10-16" }, NOW);
    expect(q.fuentes.find((f) => f.fuente === "importacion")?.leads).toBe(1001);
    expect(q.total.leads).toBe(1);
  });

  it("la ficha del número trae su lead: fuente, campaña, curso y cómo acabó", () => {
    const h = numberHistory(seeded(), "+34 600 000 001");
    expect(h?.lead).toMatchObject({
      source: { key: "google_ads", campaign: "ES-SEARCH" },
      course: "fs",
      status: "won",
      offer: "STRONG_FEEDBACK",
      price: 4800,
      deals: 1,
    });
    expect(numberHistory(seeded(), "34699999999")?.lead).toBeNull();
  });
});

describe("origen desde 4Geeks Center", () => {
  const ms = (iso: string) => Date.parse(iso);
  // Filas como las devuelve la consulta al Center (pg: bigint y numeric llegan como texto).
  const ROWS: Record<string, unknown>[] = [
    {
      deal_id: "501",
      phone: "+34 600 000 001",
      source: "120212345678901234",
      campaign_channel: null,
      campaign_name: null,
      created_ms: String(ms("2026-10-05T08:00:00Z")),
      status: "1",
      stage: "WON",
      course: "Full Stack",
      offer_quality: "STRONG_FEEDBACK",
      offer_ms: String(ms("2026-10-05T12:00:00Z")),
      won_ms: String(ms("2026-10-06T10:00:00Z")),
      lost_reason: null,
      value: "4800.00",
      currency: "EUR",
    },
    {
      deal_id: "502",
      phone: "34600000002",
      source: "chatgpt.com",
      created_ms: String(ms("2026-10-05T09:00:00Z")),
      status: "2",
      lost_reason: "Not Now",
      value: "0",
      currency: "eur",
    },
    {
      deal_id: "503",
      phone: "600000003",
      source: "",
      created_ms: String(ms("2026-10-06T09:00:00Z")),
      status: "0",
    },
    // Estado 1 sin fecha de venta: el Center no la cuenta como venta.
    {
      deal_id: "504",
      phone: "600000004",
      source: "google",
      created_ms: String(ms("2026-10-06T09:00:00Z")),
      status: "1",
    },
    {
      deal_id: "505",
      phone: "",
      source: "google",
      created_ms: String(ms("2026-10-06T09:00:00Z")),
      status: "0",
    },
  ];

  it("traduce cada fila con los canales y el criterio de venta del Center", () => {
    expect(dealFromCenter(ROWS[0] as Record<string, unknown>)).toMatchObject({
      dealId: 501,
      source: "meta_ads",
      course: "fs",
      status: "won",
      offer: "STRONG_FEEDBACK",
      price: 4800,
    });
    expect(dealFromCenter(ROWS[1] as Record<string, unknown>)).toMatchObject({
      source: "ia_chatgpt",
      status: "lost",
    });
    expect(dealFromCenter(ROWS[2] as Record<string, unknown>)).toMatchObject({
      source: "seo_probable",
      status: "open",
    });
    expect(dealFromCenter(ROWS[3] as Record<string, unknown>).status).toBe("open");
  });

  it("guarda los deals con teléfono, cruza las llamadas y lo anota como origen", async () => {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-10-05T08:30:00Z", talk: 360, contact_number: "34600000001" }),
      call({ start: "2026-10-05T10:00:00Z", talk: 90, contact_number: "34600000002" }),
      call({ start: "2026-10-06T10:00:00Z", talk: 0, contact_number: "34600000003" }),
    ]);
    recomputeNewness(db);
    const seen: unknown[] = [];
    const n = await syncCenterLeads(db, async (_sql, params) => {
      seen.push(params);
      return { rows: ROWS };
    });
    expect(n).toBe(4); // el que no tiene teléfono no se guarda
    expect(seen).toEqual([[["4Geeks Madrid PT"]]]);
    const q = sourceQuality(db, { from: "2026-10-01", to: "2026-10-10" }, NOW);
    expect(q.crm_origen).toBe("center");
    expect(q.fuentes.find((f) => f.fuente === "meta_ads")).toMatchObject({
      leads: 1,
      ganados: 1,
      facturacion: 4800,
    });
    expect(q.fuentes.find((f) => f.fuente === "ia_chatgpt")).toMatchObject({ leads: 1, contactados: 1 });
    expect(q.fuentes.find((f) => f.fuente === "seo_probable")?.nombre).toBe("Probable SEO / GEO");
    const by = Object.fromEntries(
      listCalls(db, { from: "2026-10-05", to: "2026-10-06" }, NOW).items.map((c) => [
        c.number,
        c.source?.key,
      ]),
    );
    expect(by).toMatchObject({
      "34600000001": "meta_ads",
      "34600000002": "ia_chatgpt",
      "34600000003": "seo_probable",
    });
  });

  it("una cita agendada no es una oferta; los cursos van con el código de la app", () => {
    const d = dealFromCenter({
      deal_id: "1",
      phone: "600000009",
      offer_quality: "Appointment_setter_agendada",
      course: "Artificial Intelligence",
    });
    expect(d).toMatchObject({ offer: null, course: "ai" });
  });

  it("una reimportación (cientos de deals nuevos para contactos antiguos) va aparte y no tapa el deal original", () => {
    const db = memDb();
    saveCalls(db, [call({ start: "2026-10-20T09:00:00Z", talk: 120, contact_number: "34600000000" })]);
    recomputeNewness(db);
    const old = ms("2026-03-01T10:00:00Z");
    const bulkDay = ms("2026-10-16T16:00:00Z");
    const rows: Record<string, unknown>[] = [
      // El deal original del contacto 0: Google Ads, perdido.
      {
        deal_id: "10",
        phone: "34600000000",
        source: "21934567890",
        created_ms: String(old),
        contact_created_ms: String(old),
        status: "2",
        lost_reason: "Not Now",
      },
      // Un lead de verdad que entró ese mismo día: cuenta.
      {
        deal_id: "11",
        phone: "34600000001",
        source: "chatgpt.com",
        created_ms: String(bulkDay),
        contact_created_ms: String(bulkDay),
        status: "0",
      },
    ];
    for (let i = 0; i < 201; i++)
      rows.push({
        deal_id: String(1000 + i),
        phone: `346${String(10000000 + i).padStart(8, "0")}`.replace("34610000000", "34600000000"),
        source: "120212345678901234",
        created_ms: String(bulkDay),
        contact_created_ms: String(old),
        status: "0",
      });
    replaceDeals(db, rows.map(dealFromCenter));
    assignLeadSources(db);
    const q = sourceQuality(db, { from: "2026-10-16", to: "2026-10-16" }, NOW);
    expect(q.fuentes.find((f) => f.fuente === "importacion")?.leads).toBe(201);
    expect(q.total.leads).toBe(1);
    expect(q.fuentes.find((f) => f.fuente === "ia_chatgpt")?.leads).toBe(1);
    // La llamada del 20-oct al contacto 0 sigue con su deal original (Google Ads), no con el reimportado.
    expect(listCalls(db, { from: "2026-10-20", to: "2026-10-20" }, NOW).items[0]?.source?.key).toBe(
      "google_ads",
    );
    // Con pocos deals de contactos antiguos (lo normal), no es una importación.
    const db2 = memDb();
    replaceDeals(db2, rows.slice(0, 50).map(dealFromCenter));
    expect(
      sourceQuality(db2, { from: "2026-10-16", to: "2026-10-16" }, NOW).fuentes.map((f) => f.fuente),
    ).not.toContain("importacion");
  });

  it("debajo de cada fuente, el desglose por campaña (o por origen, si no es de pago)", () => {
    const db = memDb();
    const at = String(ms("2026-10-05T09:00:00Z"));
    const deal = (id: number, over: Record<string, unknown>) => ({
      deal_id: String(id),
      phone: `34600000${String(id).padStart(3, "0")}`,
      created_ms: at,
      status: "0",
      ...over,
    });
    replaceDeals(
      db,
      [
        // Meta: una campaña con nombre (2 leads, 1 venta), otra que solo tiene id.
        deal(1, {
          source: "120212345678900001",
          campaign_name: "ES-META-FS",
          status: "1",
          won_ms: at,
          value: "4800",
          currency: "EUR",
        }),
        deal(2, { source: "120212345678900001", campaign_name: "ES-META-FS" }),
        deal(3, { source: "120212345678900002" }),
        // Probable SEO / GEO: un formulario de la web y un lead sin nada.
        deal(4, { source: "full-stack" }),
        deal(5, { source: "" }),
      ].map(dealFromCenter),
    );
    const q = sourceQuality(db, { from: "2026-10-01", to: "2026-10-10" }, NOW);
    const meta = q.fuentes.find((f) => f.fuente === "meta_ads");
    expect(meta?.campanas?.map((c) => [c.nombre, c.campana_id, c.leads, c.ganados, c.facturacion])).toEqual([
      ["ES-META-FS", "120212345678900001", 2, 1, 4800],
      ["Campaña 120212345678900002", "120212345678900002", 1, 0, 0],
    ]);
    expect(meta?.campanas?.[0]?.fuente).toBe("meta_ads");
    const seo = q.fuentes.find((f) => f.fuente === "seo_probable");
    expect(seo?.campanas?.map((c) => c.nombre).sort()).toEqual(["Sin campaña ni origen", "full-stack"]);
    expect(q.total.campanas).toBeUndefined();
  });

  it("en Llamadas: la campaña debajo de la fuente, la lista para el filtro y el filtro (también por texto)", () => {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-10-06T09:00:00Z", talk: 60, contact_number: "34600000001" }),
      call({ start: "2026-10-06T10:00:00Z", talk: 60, contact_number: "34600000001" }),
      call({ start: "2026-10-06T11:00:00Z", talk: 60, contact_number: "34600000002" }),
      call({ start: "2026-10-06T12:00:00Z", talk: 60, contact_number: "34600000003" }),
    ]);
    recomputeNewness(db);
    const at = String(ms("2026-10-05T09:00:00Z"));
    replaceDeals(
      db,
      [
        {
          deal_id: "1",
          phone: "34600000001",
          source: "120212345678900001",
          campaign_name: "ES-META-FS",
          created_ms: at,
        },
        { deal_id: "2", phone: "34600000002", source: "120212345678900002", created_ms: at },
        { deal_id: "3", phone: "34600000003", source: "bioig", created_ms: at },
      ].map(dealFromCenter),
    );
    assignLeadSources(db);
    const day = { from: "2026-10-06", to: "2026-10-06" };
    const items = listCalls(db, day, NOW).items;
    expect(Object.fromEntries(items.map((c) => [c.number, c.source?.campaign]))).toEqual({
      "34600000001": "ES-META-FS",
      "34600000002": "Campaña 120212345678900002",
      "34600000003": "bioig",
    });
    const camps = callCampaigns(db, { ...day, fuente: "meta_ads" }, NOW);
    expect(camps).toEqual([
      { clave: "n:ES-META-FS", nombre: "ES-META-FS", llamadas: 2 },
      { clave: "i:120212345678900002", nombre: "Campaña 120212345678900002", llamadas: 1 },
    ]);
    expect(listCalls(db, { ...day, fuente: "meta_ads", campana: "n:ES-META-FS" }, NOW).total).toBe(2);
    expect(listCalls(db, { ...day, campana: "i:120212345678900002" }, NOW).total).toBe(1);
    expect(listCalls(db, { ...day, campanaContiene: "meta-fs" }, NOW).total).toBe(2);
    // La clave de Fuentes es la misma que la del filtro de Llamadas (Fuentes ordena por leads; aquí, por llamadas).
    const q = sourceQuality(db, { from: "2026-10-01", to: "2026-10-10" }, NOW);
    const keys = q.fuentes.find((f) => f.fuente === "meta_ads")?.campanas?.map((c) => c.clave);
    expect(keys?.sort()).toEqual(camps.map((c) => c.clave).sort());
  });

  it("si el Center falla no borra lo que había", async () => {
    const db = memDb();
    await syncCenterLeads(db, async () => ({ rows: ROWS }));
    await expect(
      syncCenterLeads(db, async () => {
        throw new Error("connection refused");
      }),
    ).rejects.toThrow(/refused/);
    expect((db.prepare("SELECT COUNT(*) AS n FROM lead_deals").get() as { n: number }).n).toBe(4);
  });
});
