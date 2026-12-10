// Datos de demostración realistas para desarrollar el panel y para los tests E2E.
// Uso: DB_PATH=./data/demo.db node --import tsx scripts/seed-demo.ts [--days=120] [--now=2026-10-02T14:20:00Z]
import { rmSync } from "node:fs";
import { buildAnalysis } from "../src/server/analysis/analyzer";
import { canonicalTopics, saveAnalysis } from "../src/server/analysis/store";
import { ApiTokens } from "../src/server/auth/tokens";
import { Users } from "../src/server/auth/users";
import { openDb, setState, tx } from "../src/server/db";
import { McpLog } from "../src/server/mcp/log";
import type { RingoverCall } from "../src/server/ringover/schemas";
import { recomputeNewness, saveCalls } from "../src/server/sync/calls";
import { assignLeadSources } from "../src/server/sync/lead-sources";
import type { ModelAnalysis, ObjectionCategory } from "../src/shared/analysis";
import { classifySource } from "../src/shared/sources";
import { addDays, DAY_MS, localDay, localToUtc, weekday } from "../src/shared/time";

const noCita = { agendada: false, tipo: "llamada", fecha: "", hora: "", detalle: "" } as const;

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const DB_PATH = process.env.DB_PATH ?? "./data/demo.db";
const DAYS = Number(arg("days") ?? 120);
const NOW = arg("now") ? Date.parse(arg("now") as string) : Date.now();

// PRNG determinista: los tests E2E necesitan los mismos datos en cada ejecución.
let seed = 20261002;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)] as T;
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

const AGENTS = [
  {
    user_id: 101,
    firstname: "Lucía",
    lastname: "Martín",
    email: "lucia@demo.test",
    color: "#2a78d6",
    pace: 1.15,
    depth: 0.9,
  },
  {
    user_id: 102,
    firstname: "Diego",
    lastname: "Romero",
    email: "diego@demo.test",
    color: "#eb6834",
    pace: 1.0,
    depth: 1.0,
  },
  {
    user_id: 103,
    firstname: "Carla",
    lastname: "Vidal",
    email: "carla@demo.test",
    color: "#1baf7a",
    pace: 0.7,
    depth: 1.45,
  },
  {
    user_id: 104,
    firstname: "Marcos",
    lastname: "Pardo",
    email: "marcos@demo.test",
    color: "#4a3aa7",
    pace: 0.85,
    depth: 1.1,
  },
];

const leads: string[] = [];
const newLead = () => {
  const intl = rnd() < 0.18;
  const n = intl
    ? `${pick(["52", "57", "56", "54", "51"])}${String(Math.floor(1e9 + rnd() * 8e9))}`
    : `34${pick(["6", "7"])}${String(Math.floor(1e7 + rnd() * 8.9e7)).padStart(8, "0")}`;
  leads.push(n);
  return n;
};

/** Conversación: mayoría corta, cola larga (como el equipo real). */
const talkSeconds = (depth: number) => {
  const r = rnd();
  if (r < 0.52) return Math.round(15 + rnd() * 120);
  if (r < 0.8) return Math.round(120 + rnd() * 300 * depth);
  if (r < 0.93) return Math.round(300 + rnd() * 600 * depth);
  return Math.round(900 + Math.abs(gauss()) * 700 * depth);
};

rmSync(DB_PATH, { force: true });
rmSync(`${DB_PATH}-wal`, { force: true });
rmSync(`${DB_PATH}-shm`, { force: true });
const db = openDb(DB_PATH);

const calls: RingoverCall[] = [];
let cdr = 9_000_000;
const today = localDay(NOW);
for (let i = DAYS - 1; i >= 0; i--) {
  const day = localDay(NOW - i * DAY_MS);
  const wd = weekday(day);
  if (wd === 6) continue;
  const weekendFactor = wd === 5 ? 0.06 : 1;
  for (const a of AGENTS) {
    if (rnd() < 0.04) continue; // día libre
    let t = localToUtc(day, (9 + rnd() * 0.6) * 3600);
    const end = localToUtc(day, (19 + rnd() * 1.5) * 3600);
    const target = Math.round((34 + gauss() * 6) * a.pace * weekendFactor);
    for (let k = 0; k < target && t < end; k++) {
      if (day === today && t > NOW) break;
      const lunch = localToUtc(day, 14 * 3600);
      if (t > lunch && t < lunch + 3600 && rnd() < 0.85) t = lunch + 3600 + rnd() * 600_000;
      const isFollowUp = leads.length > 30 && rnd() < 0.45;
      const number = isFollowUp ? (pick(leads.slice(-400)) as string) : newLead();
      const inbound = rnd() < 0.05;
      const answered = rnd() < (isFollowUp ? 0.7 : 0.55);
      const ring = 4 + rnd() * 22;
      const talk = answered ? talkSeconds(a.depth) : 0;
      const total = Math.round(ring + talk + (answered ? 2 : 0));
      const start = t;
      const state = answered
        ? "ANSWERED"
        : inbound
          ? "MISSED"
          : pick(["CANCELLED", "CANCELLED", "FAILED", "UNANSWERED"]);
      calls.push({
        cdr_id: cdr++,
        call_id: `demo-${cdr}`,
        type: "PHONE",
        direction: inbound ? "in" : "out",
        is_answered: answered,
        last_state: state,
        start_time: new Date(start).toISOString(),
        answered_time: answered ? new Date(start + ring * 1000).toISOString() : null,
        end_time: new Date(start + total * 1000).toISOString(),
        incall_duration: answered ? talk : null,
        total_duration: total,
        ringing_duration: ring,
        hold_duration: 0,
        queue_duration: 0,
        hangup_by: pick(["CALLER", "CALLEE"]),
        contact_number: number,
        from_number: inbound ? number : "34910000000",
        to_number: inbound ? "34910000000" : number,
        record: null,
        tags: null,
        contact: null,
        user: {
          user_id: a.user_id,
          firstname: a.firstname,
          lastname: a.lastname,
          concat_name: `${a.firstname} ${a.lastname}`,
          email: a.email,
          initial: `${a.firstname[0]}${a.lastname[0]}`,
          color: a.color,
          picture: null,
        },
      });
      t = start + total * 1000 + (40 + rnd() * 420 + (rnd() < 0.08 ? 1800 : 0)) * 1000;
    }
  }
}
saveCalls(db, calls, NOW);
recomputeNewness(db);

// Conexión medida solo los últimos 10 días (como en producción, empieza el día que arranca la app).
const presenceDays = 10;
const presenceSince = localToUtc(localDay(NOW - presenceDays * DAY_MS), 8 * 3600);
tx(db, () => {
  const ins = db.prepare(
    "INSERT INTO presence_segments (user_id, start_ms, end_ms, snoozed, open) VALUES (?, ?, ?, ?, ?)",
  );
  for (let i = presenceDays; i >= 0; i--) {
    const day = localDay(NOW - i * DAY_MS);
    if (weekday(day) >= 5) continue;
    for (const a of AGENTS) {
      let s = localToUtc(day, (8.7 + rnd() * 0.5) * 3600);
      const dayEnd = localToUtc(day, (19.2 + rnd() * 1.2) * 3600);
      while (s < dayEnd && s < NOW) {
        const len = (60 + rnd() * 140) * 60_000;
        const e = Math.min(s + len, dayEnd, NOW);
        const isOpen = e >= NOW - 60_000 ? 1 : 0;
        ins.run(a.user_id, s, e - 60_000, rnd() < 0.08 ? 1 : 0, isOpen);
        s = e + (rnd() < 0.5 ? 45 : 8) * 60_000;
      }
    }
  }
  const nowIns = db.prepare(
    "INSERT INTO presence_now (user_id, connected, in_call, snoozed, devices, seen_ms, state_since_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const states = [
    [1, 1, 0],
    [1, 0, 0],
    [1, 0, 1],
    [0, 0, 0],
  ];
  AGENTS.forEach((a, i) => {
    const [c, inCall, sn] = states[i] as [number, number, number];
    nowIns.run(a.user_id, c, inCall, sn, c, NOW - 20_000, NOW - (3 + i * 11) * 60_000);
  });
});
setState(db, "presence_since_ms", presenceSince);
setState(db, "presence_synced_ms", NOW - 20_000);
setState(db, "presence_status", "ok");
setState(db, "calls_synced_ms", NOW - 90_000);
setState(db, "history_from_ms", Math.min(...calls.map((c) => Date.parse(c.start_time))));
setState(db, "backfill_done", "1");
// Actividad de demo del MCP: un token personal, una conexión de Claude y un mes de uso.
const users = new Users(db, "admin@equipo.test");
users.add("ana@equipo.test", "viewer", "admin@equipo.test", NOW - 20 * DAY_MS);
const tokens = new ApiTokens(db, users, "");
const nacho = { email: "admin@equipo.test", name: "Nacho", provider: "google" as const, role: "admin" };
const ana = { email: "ana@equipo.test", name: "Ana", provider: "google" as const, role: "viewer" };
const t1 = tokens.createPersonal(nacho, "Claude Code del portátil", 90, NOW - 25 * DAY_MS).id;
const t2 = tokens.createGrant(nacho, "mcp_demo", "Claude", NOW - 18 * DAY_MS).grantId;
const t3 = tokens.createGrant(ana, "mcp_demo2", "ChatGPT", NOW - 9 * DAY_MS).grantId;
const mcpLog = new McpLog(db, { perMin: 60, perDay: 2000 });
const TOOLS: [string, number, number][] = [
  ["resumen", 0.3, 2400],
  ["alertas", 0.14, 1800],
  ["seguimientos_pendientes", 0.12, 3200],
  ["informe", 0.08, 4200],
  ["comparar_comerciales", 0.08, 2100],
  ["llamadas", 0.1, 5200],
  ["mejores_horas", 0.06, 2600],
  ["jornada", 0.06, 1500],
  ["estado_ahora", 0.06, 700],
];
const pickTool = () => {
  let r = rnd();
  for (const t of TOOLS) {
    r -= t[1];
    if (r <= 0) return t;
  }
  return TOOLS[0] as [string, number, number];
};
const who = [
  { id: t1, email: nacho.email, client: "claude-code 2.1.0" },
  { id: t2, email: nacho.email, client: "claude-ai 0.1.0" },
  { id: t3, email: ana.email, client: "openai-mcp 1.0.0" },
];
tx(db, () => {
  for (let d = 29; d >= 0; d--) {
    const day = localDay(NOW - d * DAY_MS);
    if (weekday(day) >= 5) continue;
    const n = 4 + Math.floor(rnd() * 14);
    for (let i = 0; i < n; i++) {
      const w = who[d < 9 ? Math.floor(rnd() * 3) : Math.floor(rnd() * 2)] as (typeof who)[number];
      const ts = Math.min(localToUtc(day, (9 + rnd() * 10) * 3600), NOW - 60_000);
      const [tool, , size] = pickTool();
      const err = rnd() < 0.03;
      mcpLog.record({
        tsMs: ts,
        tokenId: w.id,
        ownerEmail: w.email,
        client: w.client,
        method: "tools/call",
        tool,
        args:
          tool === "resumen"
            ? { desde: day }
            : tool === "seguimientos_pendientes"
              ? { dias_sin_llamar: 3 }
              : {},
        status: err ? "error" : "ok",
        error: err
          ? "No encuentro al comercial \"Pablo H\". Usa la herramienta 'comerciales' para ver la lista."
          : null,
        durationMs: 8 + rnd() * 70 + (tool === "informe" ? 120 : 0),
        bytes: Math.round(size * (0.6 + rnd() * 0.9)),
      });
    }
  }
  mcpLog.record({
    tsMs: NOW - 3 * DAY_MS,
    tokenId: t1,
    ownerEmail: nacho.email,
    client: "curl/8.7",
    method: "auth",
    status: "denied",
    error: "Token caducado",
  });
});
tokens.touch(t1, "127.0.0.1", "claude-code 2.1.0", NOW - 3600_000);
tokens.touch(t2, "127.0.0.1", "claude-ai 0.1.0", NOW - 600_000);
tokens.touch(t3, "127.0.0.1", "openai-mcp 1.0.0", NOW - DAY_MS);

// ── Origen de cada lead de demostración (con los canales de 4Geeks Center) ──
{
  let fseed = 4242;
  const fr = () => {
    fseed = (fseed * 16807) % 2147483647;
    return (fseed - 1) / 2147483646;
  };
  // Campañas (con nombre, como en el mapa de gasto del Center) u orígenes sin campaña de pago.
  const MIX: [number, string, string, string[], string[]][] = [
    [
      0.33,
      "meta",
      "cpc",
      [
        "4GA-ES-META-CONVERSION-FS",
        "4GA-ES-META-LEADFORM-AI",
        "4GA-ES-META-RETARGETING",
        "4GA-ES-META-CONVERSION-CS",
        "4GA-ES-META-VIDEO-DS",
        "4GA-ES-META-LOOKALIKE-FS",
        "",
      ],
      [],
    ],
    [0.2, "google", "cpc", ["4GA-ES-SEARCH-AI", "4GA-ES-SEARCH-FS", "4GA-ES-PMAX-CS"], []],
    [0.07, "tiktok", "cpc", ["4GA-ES-TIKTOK-CS"], []],
    [0.03, "google", "organic", [], ["google"]],
    [0.02, "linkedin", "cpc", ["4GA-ES-LINKEDIN-DS"], []],
    [0.02, "youtube", "", [], ["youtube"]],
    [0.02, "instagram", "bio organico", [], ["bioig", "fsd-ig"]],
    [0.02, "chatgpt.com", "", [], ["chatgpt.com"]],
    [0.29, "", "", [], ["", "full-stack", "empresa", "thankyou"]],
  ];
  const keys = db
    .prepare(
      "SELECT contact_key, MIN(start_ms) AS first FROM calls WHERE contact_key IS NOT NULL AND internal = 0 GROUP BY contact_key",
    )
    .all() as { contact_key: string; first: number }[];
  const ins = db.prepare(
    "INSERT INTO lead_deals (deal_id, contact_key, created_ms, source, utm_source, utm_medium, utm_campaign, campaign_name, course, status, stage, offer, offer_ms, lost_reason, price, won_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const LOST = [
    [0.55, "Doesn't answer the phone or email"],
    [0.1, "Fake contact details"],
    [0.1, "Missing after offer"],
    [0.08, "No money"],
    [0.07, "Not Now"],
    [0.05, "Not interested"],
    [0.05, "Schedule not compatible"],
  ] as const;
  let dealId = 9_000_000;
  tx(db, () => {
    for (const k of keys) {
      if (fr() < 0.06) continue; // números que no están en el CRM
      let r = fr();
      const pick = MIX.find(([p]) => (r -= p) < 0) ?? MIX[MIX.length - 1];
      const [, src, med, names, origins] = pick as (typeof MIX)[number];
      // Sin más números aleatorios (los demás datos de demostración no cambian): por el id del deal.
      // Uno de cada siete anuncios de Google se vio en YouTube (red ytis): va a YouTube Ads.
      const youtubeAd = src === "google" && med === "cpc" && dealId % 7 === 0;
      const camp = youtubeAd
        ? "ES-Youtube-Video-FS"
        : names.length
          ? (names[dealId % names.length] as string)
          : "";
      const campId = youtubeAd
        ? "19554854526"
        : camp
          ? `${src === "meta" ? "1202123456" : "2193"}${String(names.indexOf(camp)).padStart(8, "0")}`
          : "";
      const origin = origins.length ? (origins[dealId % origins.length] as string) : "";
      // Resultado: Google y SEO convierten algo mejor; Meta trae más datos falsos.
      const src_ = youtubeAd ? "youtube_ads" : classifySource(src, med);
      const winP =
        src_ === "google_ads"
          ? 0.05
          : src_ === "seo" || src_?.startsWith("ia_")
            ? 0.07
            : src_ === "meta_ads"
              ? 0.025
              : 0.03;
      const roll = fr();
      const status = roll < winP ? "won" : roll < 0.8 ? "lost" : "open";
      const offer =
        status === "won" || fr() < 0.22
          ? (["STRONG_FEEDBACK", "SOFT_FEEDBACK", "SUPER_SOFT_FEEDBACK"][Math.floor(fr() * 3)] as string)
          : null;
      let lr = fr() + (src_ === "meta_ads" ? 0.04 : 0);
      const lost =
        status === "lost" ? (LOST.find(([p_]) => (lr -= p_) < 0)?.[1] ?? "Not a good candidate") : null;
      ins.run(
        dealId++,
        k.contact_key,
        k.first - 3_600_000,
        src_,
        src || null,
        med || null,
        campId || origin || null,
        camp || null,
        apickCourse(fr),
        status,
        status === "won" ? "WON" : "TO CONTACT",
        offer,
        offer ? k.first + 86_400_000 : null,
        lost,
        status === "won" ? 4800 : null,
        // Vendido dos días después de la primera llamada (para la copa de «Interés»).
        status === "won" ? k.first + 2 * 86_400_000 : null,
      );
    }
  });
  assignLeadSources(db);
}
function apickCourse(r: () => number) {
  return ["fs", "ai", "cs", "ds"][Math.floor(r() * 4)] ?? "fs";
}

// ── Análisis con IA de demostración (las llamadas de 1 min o más de los últimos 14 días) ──
// PRNG aparte: no cambia el resto de datos de la demo.
let aseed = 7_777;
const ar = () => {
  aseed = (aseed * 16807) % 2147483647;
  return (aseed - 1) / 2147483646;
};
const apick = <T>(xs: T[]) => xs[Math.floor(ar() * xs.length)] as T;
const OBJ: [ObjectionCategory, string, string, string, number][] = [
  [
    "precio",
    "Le parece caro para su situación actual",
    "es bastante dinero ahora mismo",
    "Explicó la financiación sin intereses a 12 meses",
    0.6,
  ],
  [
    "financiacion",
    "Pregunta si se puede pagar a plazos",
    "¿se puede pagar poco a poco?",
    "Detalló los planes de pago y la beca parcial",
    0.85,
  ],
  [
    "tiempo",
    "Trabaja a jornada completa y duda de llegar",
    "trabajo todo el día, no sé si llegaría",
    "Propuso el formato part-time de tarde",
    0.55,
  ],
  [
    "nivel_previo",
    "Teme no tener base de programación",
    "yo no he programado nunca",
    "Explicó el prework y el acompañamiento desde cero",
    0.75,
  ],
  [
    "empleabilidad",
    "Duda de encontrar trabajo al acabar",
    "¿de verdad se encuentra trabajo después?",
    "Compartió datos de inserción y la bolsa de empleo",
    0.6,
  ],
  [
    "decision_compartida",
    "Lo quiere hablar con su pareja",
    "lo tengo que hablar en casa",
    "Ofreció una llamada conjunta el jueves",
    0.35,
  ],
  [
    "alternativas",
    "Está comparando con otro bootcamp",
    "estoy mirando también otro curso",
    "Comparó la mentoría 1:1 y el proyecto final",
    0.5,
  ],
  [
    "momento",
    "Prefiere esperar a la siguiente convocatoria",
    "igual mejor después del verano",
    "Explicó las plazas y fechas de la próxima edición",
    0.3,
  ],
];
const TOPICS = [
  "financiación",
  "salidas profesionales",
  "horarios del bootcamp",
  "prework",
  "full stack",
  "data science",
  "ciberseguridad",
  "inteligencia artificial",
  "mentoría",
  "bolsa de empleo",
  "modalidad online",
  "fechas de inicio",
  "becas",
  "experiencia previa",
  "cambio de carrera",
  "certificación",
];
const ARGS = [
  "casos de éxito de alumnos",
  "mentoría 1:1",
  "bolsa de empleo",
  "proyecto final real",
  "comunidad de alumni",
  "financiación flexible",
  "clases en directo",
];
const GOOD = [
  "Buenas preguntas abiertas para entender su situación",
  "Conectó el programa con su objetivo profesional",
  "Resumió los siguientes pasos con claridad",
  "Manejó la objeción de precio con datos",
];
const BAD = [
  "Cerrar con fecha y hora concretas",
  "Preguntar más por su motivación antes de presentar",
  "Hablar menos y escuchar más al principio",
  "Confirmar quién decide y cuándo",
];
const QUALITY: Record<number, number> = { 101: 7.8, 102: 6.1, 103: 6.9, 104: 5.2 };
const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));
const since14 = NOW - 14 * DAY_MS;
const analyzable = db
  .prepare(
    "SELECT cdr_id, call_id, start_ms, user_id, direction, incall_s, total_s, contact_number, is_new FROM calls WHERE internal = 0 AND is_answered = 1 AND incall_s >= 60 AND start_ms >= ? ORDER BY start_ms",
  )
  .all(since14) as unknown as Parameters<typeof buildAnalysis>[0][];
let analyzed = 0;
for (const row of analyzable) {
  db.prepare("UPDATE calls SET record_url = ? WHERE cdr_id = ?").run(
    `https://grabaciones.invalid/${row.cdr_id}.mp3`,
    row.cdr_id,
  );
  // Las de las últimas 2 h quedan pendientes, como en la vida real.
  if (row.start_ms > NOW - 2 * 3600_000) continue;
  const real = ar() > 0.08;
  const q = (QUALITY[row.user_id ?? 0] ?? 6) + (ar() - 0.5) * 3 + (row.incall_s > 600 ? 0.6 : 0);
  const objs = real
    ? Array.from({ length: Math.floor(ar() * (row.incall_s > 300 ? 3 : 1.6)) }, () => apick(OBJ))
    : [];
  const m: ModelAnalysis = {
    conversacion_real: real,
    resumen: real
      ? `${row.is_new ? "Primera conversación" : "Seguimiento"} con una persona interesada en ${apick(["full stack", "data science", "ciberseguridad", "inteligencia artificial"])}; ${objs.length ? `plantea dudas sobre ${objs.map((o) => o[1].toLowerCase()).join(" y ")}` : "no plantea grandes objeciones"}.`
      : "Salta el buzón de voz; no hay conversación.",
    interes_estudiante: real ? (q > 7.2 ? "alto" : q > 5.5 ? "medio" : "bajo") : "no_aplica",
    objeciones: [...new Map(objs.map((o) => [o[0], o])).values()].map(
      ([categoria, detalle, cita, respuesta_vendedor, p]) => ({
        categoria,
        detalle,
        cita,
        respuesta_vendedor,
        resuelta: ar() < p,
      }),
    ),
    discurso_vendedor: {
      resumen: real ? "Preguntó por su situación actual y presentó el programa con ejemplos de alumnos." : "",
      argumentos: real ? [apick(ARGS), apick(ARGS)].filter((x, i, a) => a.indexOf(x) === i) : [],
      fases: real
        ? ["apertura", "descubrimiento", "presentacion", ...(q > 6 ? (["cierre"] as const) : [])]
        : [],
      siguiente_paso:
        real && q > 5.5
          ? apick([
              "Enviar el plan de pagos y llamar el jueves",
              "Agendar la entrevista de admisión",
              "Mandar el temario y volver a llamar el lunes",
            ])
          : "",
      puntos_fuertes: real ? [apick(GOOD)] : [],
      a_mejorar: real ? [apick(BAD)] : [],
    },
    calificacion: {
      nota: real ? clamp(q) : 0,
      apertura: real ? clamp(q + 0.8 + (ar() - 0.5)) : 0,
      descubrimiento: real ? clamp(q - 0.4 + (ar() - 0.5) * 2) : 0,
      presentacion: real ? clamp(q + 0.3 + (ar() - 0.5)) : 0,
      manejo_objeciones: real ? clamp(q - 0.6 + (ar() - 0.5) * 2) : 0,
      cierre: real ? clamp(q - 1 + (ar() - 0.5) * 2) : 0,
      justificacion: real
        ? q > 7
          ? "Buena conversación y siguiente paso claro."
          : "Correcta, pero el cierre quedó abierto."
        : "",
    },
    temas: real ? [apick(TOPICS), apick(TOPICS), apick(TOPICS)] : [],
    // «Llámame en otro momento»: sobre todo en conversaciones cortas (la persona no podía hablar).
    // Sale del id de la llamada (no de ar()) para no cambiar el resto de la demo.
    rellamada:
      real && ((row.cdr_id * 2654435761) % 1000) / 1000 < (row.incall_s < 240 ? 0.35 : 0.08)
        ? ([
            { pedida: true, cuando: "por la tarde", fecha: "", hora: "" },
            { pedida: true, cuando: "a las cinco de la tarde", fecha: "", hora: "17:00" },
            { pedida: true, cuando: "mañana a primera hora", fecha: "", hora: "" },
            { pedida: true, cuando: "sobre las dos, que estoy libre", fecha: "", hora: "14:00" },
          ][row.cdr_id % 4] as ModelAnalysis["rellamada"])
        : { pedida: false, cuando: "", fecha: "", hora: "" },
    // Programa por el que pregunta y cita agendada (también del id, para no cambiar el resto).
    programas: real
      ? ([["ai"], ["ai"], ["ai", "fs"], ["fs"], ["ds"], ["ai"], ["cs"], ["ai", "ds"]][
          row.cdr_id % 8
        ] as ModelAnalysis["programas"])
      : [],
    cita: (() => {
      const h = ((row.cdr_id * 40503) % 1000) / 1000;
      if (!real || h >= (q > 6 ? 0.45 : 0.15)) return noCita;
      const day = addDays(localDay(row.start_ms), 1 + (row.cdr_id % 3));
      const [tipo, hora, detalle] = (
        [
          ["llamada", "11:00", "Segunda llamada para resolver dudas del temario"],
          ["videollamada", "18:00", "Videollamada de asesoría con su pareja"],
          ["llamada", "", "Volver a hablar cuando revise el plan de pagos"],
          ["presencial", "17:30", "Visita al campus para conocer al equipo"],
        ] as const
      )[row.cdr_id % 4] as readonly [NonNullable<ModelAnalysis["cita"]>["tipo"], string, string];
      return { agendada: true, tipo, fecha: day, hora, detalle };
    })(),
  };
  const at = row.start_ms + (row.total_s + 300) * 1000;
  const topics = canonicalTopics(db, m.temas, at);
  const agent = AGENTS.find((a) => a.user_id === row.user_id);
  const name = agent ? `${agent.firstname} ${agent.lastname}` : "Sin asignar";
  saveAnalysis(
    db,
    buildAnalysis(row, name, m, topics, {
      model: "google/gemini-3.5-flash-lite",
      costUsd: 0.006 + ar() * 0.01,
      now: at,
    }),
    topics,
    { audioS: row.incall_s, costUsd: 0.008 },
    at,
  );
  // Transcripción de demostración, como la que trae Ringover (sin números aleatorios).
  db.prepare(
    "INSERT OR REPLACE INTO call_transcripts (cdr_id, text, model, cost_usd, created_ms) VALUES (?, ?, 'ringover:babel', 0, ?)",
  ).run(
    row.cdr_id,
    real
      ? [
          `[0:01] Comercial: Hola, buenas, soy ${agent?.firstname ?? "el comercial"} de 4Geeks Academy.`,
          "[0:04] Cliente: Hola, sí, dime.",
          "[0:07] Comercial: Nos pediste información del programa de Ingeniería en IA. ¿Tienes un momento?",
          "[0:12] Cliente: Sí, me interesa saber el precio y si se puede financiar.",
        ].join("\n")
      : "[0:02] Cliente: Ahora no puedo hablar, llámame luego.",
    at,
  );
  analyzed++;
}

db.close();
console.log(
  `Demo: ${calls.length} llamadas, ${AGENTS.length} comerciales, ${analyzed} análisis con IA → ${DB_PATH}`,
);
