import { describe, expect, it } from "vitest";
import { CallAnalyzer } from "../../src/server/analysis/analyzer";
import { analysisList } from "../../src/server/queries/analysis";
import { listCalls } from "../../src/server/queries/metrics";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import { fakeOpenRouter, goodAnalysis } from "./analysis-fixtures";
import { call, memDb } from "./helpers";

// La copa: llamadas a quien acabó comprando (deal ganado en el CRM), hasta el día de la venta.

const NOW = Date.parse("2026-11-28T18:00:00Z");
const day = { from: "2026-11-20", to: "2026-11-28" };

function seeded() {
  const db = memDb();
  saveCalls(db, [
    call({
      start: "2026-11-20T09:00:00Z",
      talk: 300,
      contact_number: "34600000001",
      record: "https://cdn.test/a.mp3",
    }),
    call({
      start: "2026-11-25T09:00:00Z",
      talk: 200,
      contact_number: "34600000001",
      record: "https://cdn.test/b.mp3",
    }),
    call({ start: "2026-11-27T09:00:00Z", talk: 120, contact_number: "34600000001" }), // después de vender
    call({ start: "2026-11-21T09:00:00Z", talk: 300, contact_number: "34600000002" }), // no compró
  ]);
  recomputeNewness(db);
  const ins = db.prepare(
    "INSERT INTO lead_deals (deal_id, contact_key, created_ms, source, status, won_ms, price) VALUES (?, ?, ?, 'google_ads', ?, ?, ?)",
  );
  ins.run(
    1,
    "600000001",
    Date.parse("2026-11-19T10:00:00Z"),
    "won",
    Date.parse("2026-11-25T15:00:00Z"),
    4500,
  );
  ins.run(2, "600000002", Date.parse("2026-11-19T10:00:00Z"), "lost", null, null);
  // Estado ganado sin fecha de venta (como el «vertedero de alumni» del CRM): no cuenta.
  ins.run(3, "600000002", Date.parse("2025-01-01T10:00:00Z"), "won", null, 4000);
  return db;
}

describe("copa en las llamadas en las que se vendió", () => {
  it("solo la lleva la última llamada contestada antes de la venta, con fecha e importe", () => {
    const items = listCalls(seeded(), day, NOW).items;
    const by = (d: string) => items.find((c) => new Date(c.startMs).toISOString().startsWith(d))?.sale;
    expect(by("2026-11-20")).toBeNull(); // habló más veces: la venta va en la última
    expect(by("2026-11-25")).toEqual({ wonMs: Date.parse("2026-11-25T15:00:00Z"), price: 4500 });
    expect(by("2026-11-27")).toBeNull(); // ya era alumno
    expect(by("2026-11-21")).toBeNull(); // no compró (y el ganado sin fecha no cuenta)
  });

  it("el filtro «vendidas» deja solo esas", () => {
    const r = listCalls(seeded(), { ...day, resultado: "vendidas" }, NOW);
    expect(r.total).toBe(1);
  });

  it("el análisis de la llamada también lo dice (para la copa de «Interés»)", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis());
    const a = new CallAnalyzer(db, client, {
      minSeconds: 60,
      maxPerDay: 10,
      maxUsdPerDay: 5,
      backfillDays: 30,
      fetchAudio: async () =>
        new Response(new Uint8Array(4000), { headers: { "content-type": "audio/mpeg" } }),
      now: () => NOW,
    });
    await a.runOnce();
    const list = analysisList(db, day, a.status(), NOW).llamadas;
    const sold = list.filter((x) => x.llamada.venta);
    // De las dos analizadas (20 y 25-nov), solo la última antes de vender.
    expect(sold.map((x) => x.llamada.venta)).toEqual([
      { fecha: "2026-11-25T15:00:00.000Z", importe_eur: 4500 },
    ]);
    expect(sold[0]?.duracion.conversacion_s).toBe(200);
  });
});
