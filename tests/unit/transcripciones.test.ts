import { describe, expect, it } from "vitest";
import { CallAnalyzer } from "../../src/server/analysis/analyzer";
import { transcriptOf } from "../../src/server/queries/transcripts";
import type { RingoverTranscription } from "../../src/server/ringover/schemas";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import { syncTranscripts } from "../../src/server/sync/transcripts";
import { agentChannel, formatTranscript } from "../../src/server/transcripts";
import { fakeOpenRouter, goodAnalysis } from "./analysis-fixtures";
import { call, memDb } from "./helpers";

// Transcripciones que ya hace Ringover: se traen, se les pone quién habla y la IA las lee.

const NOW = Date.parse("2026-11-26T12:00:00Z");
const DAY = 86_400_000;

const sp = (channelId: number, start: number, text: string) => ({ channelId, start, end: start + 1, text });

describe("quién habla", () => {
  it("en las salientes el comercial va en el canal 1 y en las entrantes en el 0", () => {
    const s = [sp(0, 1, "¿Sí?"), sp(1, 2, "Hola, ¿qué tal?")];
    expect(agentChannel(s, "out")).toBe(1);
    expect(agentChannel(s, "in")).toBe(0);
  });

  it("si el texto dice quién se presenta como de 4Geeks, manda eso", () => {
    const s = [sp(0, 1, "Hola, soy Pablo de 4Geeks Academy"), sp(1, 3, "Ah, sí, dime")];
    expect(agentChannel(s, "out")).toBe(0);
  });

  it("deja un texto «[m:ss] Comercial/Cliente: …» en orden, y avisa si no hay voz", () => {
    const text = formatTranscript(
      [
        sp(1, 65.4, "Te explico el programa."),
        sp(0, 2, "  ¿Diga?  "),
        sp(1, 0.5, "Hola, soy Ana de 4Geeks"),
        { roto: true },
      ],
      "out",
    );
    expect(text).toBe(
      "[0:00] Comercial: Hola, soy Ana de 4Geeks\n[0:02] Cliente: ¿Diga?\n[1:05] Comercial: Te explico el programa.",
    );
    expect(formatTranscript([], "out")).toMatch(/sin voz/);
  });
});

/** Ringover falso: `items` de la más reciente a la más antigua, en páginas de 100. */
function fakeRingover(items: RingoverTranscription[]) {
  const offsets: number[] = [];
  return {
    offsets,
    client: {
      transcriptionsPage: async (offset: number) => {
        offsets.push(offset);
        return items.slice(offset, offset + 100);
      },
    },
  };
}

const tr = (
  callId: string,
  created: number,
  speeches = [sp(1, 1, "Hola, soy Ana de 4Geeks")],
): RingoverTranscription => ({
  id: Number(callId.replace(/\D/g, "")) || 1,
  call_id: callId,
  provider: "BABEL",
  transcription_status: "DONE",
  creation_date: new Date(created).toISOString(),
  transcription_data: { duration: 60, speeches },
});

describe("traer las transcripciones de Ringover", () => {
  function seeded() {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-11-26T09:00:00Z", talk: 300, call_id: "A" }),
      call({ start: "2026-11-26T10:00:00Z", talk: 20, call_id: "B" }),
    ]);
    recomputeNewness(db);
    return db;
  }

  it("guarda las de las llamadas que tenemos, con su texto, y salta las desconocidas", async () => {
    const db = seeded();
    const { client } = fakeRingover([
      tr("B", NOW - 1000),
      tr("X-no-existe", NOW - 2000),
      tr("A", NOW - 3000),
    ]);
    expect(await syncTranscripts(db, client, { backfillDays: 90, now: () => NOW })).toMatchObject({
      saved: 2,
    });
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE call_id = 'A'").get() as { cdr_id: number })
      .cdr_id;
    expect(transcriptOf(db, id)).toMatchObject({
      origen: "ringover",
      texto: "[0:01] Comercial: Hola, soy Ana de 4Geeks",
    });
  });

  it("la primera vez llega hasta los días pedidos; después, solo lo nuevo (con 2 días de margen)", async () => {
    const db = seeded();
    const many = Array.from({ length: 250 }, (_, i) => tr(`old${i}`, NOW - (i + 1) * 3 * 60 * 60_000));
    const { client, offsets } = fakeRingover(many);
    // Una cada 3 h: la página 1 cubre 12 días, la 2 llega a 25 y la 3 a 37.
    await syncTranscripts(db, client, { backfillDays: 20, now: () => NOW });
    expect(offsets).toEqual([0, 100, 200]); // hasta encontrar una página entera de más de 20 días
    offsets.length = 0;
    await syncTranscripts(db, client, { backfillDays: 20, now: () => NOW + DAY });
    expect(offsets).toEqual([0, 100]); // después, hasta una página entera anterior a la última vez − 2 días
  });
});

describe("la IA lee la transcripción en vez de escuchar", () => {
  function seeded() {
    const db = memDb();
    saveCalls(db, [
      call({ start: "2026-11-26T09:00:00Z", talk: 300, record: "https://cdn.test/a.mp3", call_id: "A" }),
      call({ start: "2026-11-26T10:00:00Z", talk: 15, record: "https://cdn.test/b.mp3", call_id: "B" }), // corta: también
      call({ start: "2026-11-26T10:30:00Z", talk: 200, record: "https://cdn.test/c.mp3", call_id: "C" }), // sin transcripción aún
    ]);
    recomputeNewness(db);
    const save = db.prepare(
      "INSERT INTO call_transcripts (cdr_id, text, model, cost_usd, created_ms) SELECT cdr_id, ?, 'ringover:babel', 0, ? FROM calls WHERE call_id = ?",
    );
    save.run("[0:01] Comercial: Hola, soy Ana de 4Geeks\n[0:05] Cliente: ¿Cuánto cuesta?", NOW, "A");
    save.run("[0:02] Cliente: Ahora no puedo", NOW, "B");
    return db;
  }
  const analyzer = (
    db: ReturnType<typeof memDb>,
    client: ReturnType<typeof fakeOpenRouter>["client"] | null,
  ) =>
    new CallAnalyzer(db, client, {
      minSeconds: 1,
      source: "transcripcion",
      maxPerDay: 100,
      maxUsdPerDay: 5,
      backfillDays: 7,
      fetchAudio: async () => {
        throw new Error("no debería bajar audio");
      },
      now: () => NOW,
    });

  it("analiza todas las que tienen transcripción (también las cortas) y no manda audio", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter(() => goodAnalysis());
    const a = analyzer(db, client);
    expect(a.pending(10).map((r) => r.incall_s)).toEqual([15, 300]);
    expect(await a.runOnce()).toBe(2);
    const body = JSON.stringify(calls[0]);
    expect(body).not.toContain("input_audio");
    expect(body).toContain("Lees la transcripción");
    expect(body).toContain("Ahora no puedo");
    expect(a.status()).toMatchObject({ source: "transcripcion", pending: 0, analyzedToday: 2 });
  });

  it("sin clave, «escuchar» devuelve la transcripción guardada; para preguntar, sí hace falta la IA", async () => {
    const db = seeded();
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE call_id = 'A'").get() as { cdr_id: number })
      .cdr_id;
    const a = analyzer(db, null);
    expect(await a.listen(id)).toMatchObject({
      transcript: true,
      text: expect.stringContaining("¿Cuánto cuesta?"),
    });
    await expect(a.listen(id, "¿Le dio el precio?")).rejects.toThrow(/desactivada/);
  });

  it("busca un tema: la IA señala líneas numeradas y los segundos salen de sus minutos", async () => {
    const db = seeded();
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE call_id = 'A'").get() as { cdr_id: number })
      .cdr_id;
    const { client, calls } = fakeOpenRouter(() => ({
      momentos: [
        { primera: 2, ultima: 2, resumen: "Pregunta cuánto cuesta" },
        { primera: 9, ultima: 12, resumen: "una línea que no existe" },
      ],
    }));
    const r = await analyzer(db, client).findMoments(id, "el precio");
    // Línea 2 = [0:05], 2 s antes; es la última, así que se dejan 20 s detrás.
    expect(r.moments).toEqual([{ fromS: 3, toS: 25, summary: "Pregunta cuánto cuesta" }]);
    const body = JSON.stringify(calls[0]);
    expect(body).toContain("2. [0:05] Cliente: ¿Cuánto cuesta?");
    expect(body).toContain("Tema: «el precio»");
    expect(body).toContain('"name":"momentos"');
    expect(body).not.toContain("input_audio");
    await expect(analyzer(db, null).findMoments(id, "el precio")).rejects.toThrow(/desactivada/);
  });
});
