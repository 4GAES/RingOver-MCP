import { describe, expect, it } from "vitest";
import { ANALYSIS_VERSION, CallAnalyzer } from "../../src/server/analysis/analyzer";
import { callbackDueMs } from "../../src/server/analysis/callback";
import type { DB } from "../../src/server/db";
import { analysisList, analysisSummary } from "../../src/server/queries/analysis";
import { setCallbackAlertsSince } from "../../src/server/queries/callbacks";
import { alerts, forgottenCallbacks } from "../../src/server/queries/insights";
import { listCalls, overview } from "../../src/server/queries/metrics";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import type { CallbackRequest } from "../../src/shared/analysis";
import { fakeOpenRouter, goodAnalysis } from "./analysis-fixtures";
import { call, memDb } from "./helpers";

// 🚨 «Llámame en otro momento» y nadie volvió a llamar.

const H = 3_600_000;
const ask = (over: Partial<CallbackRequest> = {}): CallbackRequest => ({
  pedida: true,
  cuando: "por la tarde",
  fecha: "",
  hora: "",
  ...over,
});

describe("cuándo vence la rellamada", () => {
  // Lunes 30-nov-2026 a las 10:00 en Madrid (09:00 UTC).
  const start = Date.parse("2026-11-30T09:00:00Z");

  it("con hora: ese día (o el siguiente si la hora ya pasó)", () => {
    expect(callbackDueMs(start, ask({ hora: "17:00" }))).toBe(Date.parse("2026-11-30T16:00:00Z"));
    expect(callbackDueMs(start, ask({ hora: "9:30" }))).toBe(Date.parse("2026-12-01T08:30:00Z"));
  });

  it("con día y hora, con día solo (hasta las 19:00) y sin nada (un día)", () => {
    expect(callbackDueMs(start, ask({ fecha: "2026-12-03", hora: "12:15" }))).toBe(
      Date.parse("2026-12-03T11:15:00Z"),
    );
    expect(callbackDueMs(start, ask({ fecha: "2026-12-03" }))).toBe(Date.parse("2026-12-03T18:00:00Z"));
    expect(callbackDueMs(start, ask())).toBe(start + 24 * H);
  });

  it("si no dijo el día y cae en fin de semana, toca el lunes (si dijo el sábado, el sábado)", () => {
    const friday = Date.parse("2026-11-27T13:30:00Z"); // viernes 14:30
    expect(callbackDueMs(friday, ask({ hora: "14:00" }))).toBe(Date.parse("2026-11-30T13:00:00Z"));
    expect(callbackDueMs(friday, ask())).toBe(Date.parse("2026-11-30T13:30:00Z"));
    expect(callbackDueMs(friday, ask({ fecha: "2026-11-28", hora: "11:00" }))).toBe(
      Date.parse("2026-11-28T10:00:00Z"),
    );
  });

  it("lo que no tiene sentido no rompe nada: fechas raras, pasadas o sin pedir", () => {
    expect(callbackDueMs(start, ask({ fecha: "mañana", hora: "las 5" }))).toBe(start + 24 * H);
    expect(callbackDueMs(start, ask({ fecha: "2026-11-01" }))).toBe(start + 24 * H);
    expect(callbackDueMs(start, ask({ fecha: "2027-02-01" }))).toBe(Date.parse("2027-02-01T18:00:00Z")); // «en febrero»
    expect(callbackDueMs(start, ask({ fecha: "2027-11-01" }))).toBe(start + 183 * 24 * H);
    expect(callbackDueMs(start, ask({ pedida: false, hora: "17:00" }))).toBeNull();
    expect(callbackDueMs(start, undefined)).toBeNull();
  });
});

// Lucía (1) habla el 23-nov a las 10:00 con 600000001, que pide «a las 17:00».
// Marcos (2) habla el 23-nov con 600000002, que no pide nada.
const DAY = { from: "2026-11-23", to: "2026-11-30" };

async function seeded(extraCalls: Parameters<typeof call>[0][] = []) {
  const db = memDb();
  saveCalls(db, [
    call({
      start: "2026-11-23T09:00:00Z",
      talk: 90,
      user: 1,
      contact_number: "34600000001",
      record: "https://cdn.test/a.mp3",
    }),
    call({
      start: "2026-11-23T09:30:00Z",
      talk: 300,
      user: 2,
      contact_number: "34600000002",
      record: "https://cdn.test/b.mp3",
    }),
    ...extraCalls.map((c) => call(c)),
  ]);
  recomputeNewness(db);
  const { client } = fakeOpenRouter((b) =>
    JSON.stringify(b).includes("1 min 30 s")
      ? goodAnalysis({ rellamada: ask({ cuando: "a las cinco de la tarde", hora: "17:00" }) })
      : goodAnalysis(),
  );
  const a = new CallAnalyzer(db, client, {
    minSeconds: 60,
    maxPerDay: 10,
    maxUsdPerDay: 5,
    backfillDays: 30,
    fetchAudio: async () => new Response(new Uint8Array(4000), { headers: { "content-type": "audio/mpeg" } }),
    now: () => Date.parse("2026-11-23T12:00:00Z"),
  });
  await a.runOnce();
  return { db, a };
}

const DUE = Date.parse("2026-11-23T16:00:00Z"); // 17:00 en Madrid
const stateAt = (db: DB, now: number) =>
  listCalls(db, DAY, now).items.find((c) => c.startMs === Date.parse("2026-11-23T09:00:00Z"))?.callback;

describe("rellamadas olvidadas 🚨", () => {
  it("pendiente hasta que vence (más 2 h de margen); después, olvidada", async () => {
    const { db } = await seeded();
    expect(stateAt(db, DUE + H)).toEqual({ state: "pendiente", dueMs: DUE, when: "a las cinco de la tarde" });
    expect(stateAt(db, DUE + 3 * H)?.state).toBe("olvidada");
    // Quien no pidió nada no lleva rellamada.
    const other = listCalls(db, DAY, DUE + 3 * H).items.find((c) => c.number === "34600000002");
    expect(other?.callback).toBeNull();
  });

  it("si alguien le vuelve a llamar (aunque no conteste, y aunque sea otro comercial), está hecha", async () => {
    const { db } = await seeded([
      { start: "2026-11-24T08:00:00Z", talk: 0, user: 2, contact_number: "34600000001" },
    ]);
    expect(stateAt(db, Date.parse("2026-11-28T10:00:00Z"))?.state).toBe("hecha");
  });

  it("una llamada entrante sin contestar no cuenta como haberle llamado", async () => {
    const { db } = await seeded([
      {
        start: "2026-11-24T08:00:00Z",
        talk: 0,
        direction: "in",
        is_answered: false,
        contact_number: "34600000001",
      },
    ]);
    expect(stateAt(db, Date.parse("2026-11-28T10:00:00Z"))?.state).toBe("olvidada");
  });

  it("cuenta en las mediciones: filtro, KPI por comercial, resumen del análisis, alertas y seguimientos", async () => {
    const { db } = await seeded();
    const now = Date.parse("2026-11-28T10:00:00Z");
    expect(listCalls(db, { ...DAY, resultado: "olvidadas" }, now).total).toBe(1);
    expect(listCalls(db, { ...DAY, resultado: "rellamadas" }, now).total).toBe(1);

    const ov = overview(db, "2026-11-23", "2026-11-23", {}, now);
    expect(ov.totals.rellamadas_olvidadas).toBe(1);
    const byAgent = Object.fromEntries(ov.agents.map((r) => [r.agent.id, r.current.rellamadas_olvidadas]));
    expect(byAgent).toMatchObject({ 1: 1, 2: 0 });

    const sum = analysisSummary(db, DAY, now);
    expect(sum.rellamadas).toEqual({ pedidas: 1, olvidadas: 1, pendientes: 0, hechas: 0 });
    expect(sum.por_comercial.find((p) => p.comercial_id === 1)?.rellamadas_olvidadas).toBe(1);

    const st = { enabled: true, minSeconds: 60 } as Parameters<typeof analysisList>[2];
    const one = analysisList(db, DAY, st, now).llamadas.find(
      (x) => x.llamada.contacto_numero === "34600000001",
    );
    expect(one?.rellamada).toMatchObject({
      pedida: true,
      cuando: "a las cinco de la tarde",
      estado: "olvidada",
    });

    const f = forgottenCallbacks(db, {}, now);
    expect(f.total).toBe(1);
    expect(f.rellamadas[0]).toMatchObject({
      comercial: "Nombre1 Apellido",
      pidio: "a las cinco de la tarde",
    });
    expect(f.rellamadas[0]?.retraso_h).toBe(Math.floor((now - DUE) / H));

    const al = alerts(db, "2026-11-27", now).alertas.filter((x) => x.señal.includes("Rellamadas olvidadas"));
    expect(al).toHaveLength(1);
    expect(al[0]).toMatchObject({ comercial: "Nombre1 Apellido", nivel: "alta" });
  });

  it("los avisos solo cuentan desde CALLBACK_ALERTS_SINCE: lo anterior no da 🚨 ni suma", async () => {
    const { db } = await seeded();
    const now = Date.parse("2026-11-28T10:00:00Z");
    try {
      setCallbackAlertsSince(Date.parse("2026-11-23T09:30:00Z")); // después de la llamada en la que lo pidió
      expect(stateAt(db, now)).toBeNull();
      expect(listCalls(db, { ...DAY, resultado: "olvidadas" }, now).total).toBe(0);
      expect(listCalls(db, { ...DAY, resultado: "rellamadas" }, now).total).toBe(1); // lo que pidió se sigue viendo
      expect(overview(db, "2026-11-23", "2026-11-23", {}, now).totals.rellamadas_olvidadas).toBe(0);
      expect(forgottenCallbacks(db, {}, now).total).toBe(0);
      setCallbackAlertsSince(Date.parse("2026-11-23T08:00:00Z"));
      expect(stateAt(db, now)?.state).toBe("olvidada");
    } finally {
      setCallbackAlertsSince(null);
    }
  });

  it("los análisis anteriores (versión 1) se rehacen para sacar la rellamada (las llamadas más recientes primero)", async () => {
    const { db, a } = await seeded();
    db.prepare("UPDATE call_analyses SET schema_v = 1").run();
    expect(a.status().pending).toBe(2);
    await a.runOnce();
    expect(a.status().pending).toBe(0);
    const v = db.prepare("SELECT MIN(schema_v) AS v FROM call_analyses").get() as { v: number };
    expect(v.v).toBe(ANALYSIS_VERSION);
  });
});
