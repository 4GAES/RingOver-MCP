import { describe, expect, it } from "vitest";
import { ANALYSIS_VERSION, CallAnalyzer } from "../../src/server/analysis/analyzer";
import { appointmentMs } from "../../src/server/analysis/callback";
import { frameAt, splitMp3 } from "../../src/server/analysis/mp3";
import { OpenRouterClient, parseModelJson } from "../../src/server/analysis/openrouter";
import { normalizeTopic } from "../../src/server/analysis/store";
import { analysisFor, analysisList, analysisSummary } from "../../src/server/queries/analysis";
import { listCalls } from "../../src/server/queries/metrics";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import type { ModelAnalysis } from "../../src/shared/analysis";
import { fakeOpenRouter, goodAnalysis, mp3, noAppointment } from "./analysis-fixtures";
import { call, memDb } from "./helpers";

// Análisis de cada llamada con IA, con un OpenRouter y unas grabaciones de mentira.

const NOW = Date.parse("2026-10-20T18:00:00Z");
const DAY = "2026-10-20";

function seeded() {
  const db = memDb();
  saveCalls(db, [
    call({
      start: "2026-10-20T08:00:00Z",
      talk: 420,
      user: 1,
      record: "https://cdn.test/a.mp3",
      contact_number: "34600000001",
    }),
    call({ start: "2026-10-20T09:00:00Z", talk: 30, user: 1, record: "https://cdn.test/corta.mp3" }), // < 1 min
    call({
      start: "2026-10-20T10:00:00Z",
      talk: 900,
      user: 2,
      record: "https://cdn.test/b.mp3",
      contact_number: "34600000002",
    }),
    call({ start: "2026-10-20T11:00:00Z", talk: 0, user: 2, record: null }), // sin contestar
  ]);
  recomputeNewness(db);
  return db;
}

const audioFetch =
  (frames = 50): typeof fetch =>
  async () =>
    new Response(mp3(frames).slice().buffer, { headers: { "content-type": "audio/mpeg" } });

const analyzer = (db: ReturnType<typeof memDb>, client: OpenRouterClient | null, extra = {}) =>
  new CallAnalyzer(db, client, {
    minSeconds: 60,
    maxPerDay: 100,
    maxUsdPerDay: 5,
    backfillDays: 7,
    fetchAudio: audioFetch(),
    now: () => NOW,
    ...extra,
  });

describe("troceo de MP3", () => {
  it("reconoce fotogramas Layer III y calcula su duración", () => {
    const f = frameAt(mp3(1, false), 0);
    expect(f).toEqual({ length: 288, seconds: 0.036 });
    expect(frameAt(new Uint8Array([0x49, 0x44, 0x33, 0]), 0)).toBeNull();
  });

  it("parte entre fotogramas, salta la etiqueta ID3 y no pierde audio", () => {
    const { parts, seconds } = splitMp3(mp3(100), 1000);
    expect(parts.length).toBe(34); // 3 fotogramas (864 bytes) por trozo
    expect(parts.reduce((s, p) => s + p.data.length, 0)).toBe(100 * 288);
    for (const p of parts) expect(frameAt(p.data, 0)).not.toBeNull();
    expect(seconds).toBe(4); // 100 × 36 ms
    expect(parts.at(-1)?.endS).toBeCloseTo(3.6);
  });

  it("si no es MP3, lo deja entero", () => {
    const junk = new Uint8Array(5000).fill(7);
    expect(splitMp3(junk, 1000).parts).toHaveLength(1);
  });
});

describe("temas normalizados", () => {
  it("minúsculas, sin puntuación, y singular = plural sin tildes en la clave", () => {
    expect(normalizeTopic("  Financiaciones.")).toEqual({ slug: "financiacion", label: "financiaciones" });
    expect(normalizeTopic("financiación")?.slug).toBe("financiacion");
    expect(normalizeTopic("Horarios del Bootcamp")?.slug).toBe("horario del bootcamp");
    expect(normalizeTopic("—")).toBeNull();
  });

  it("extrae el JSON aunque venga envuelto en ```json", () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseModelJson('Aquí tienes: {"a":2}')).toEqual({ a: 2 });
  });
});

describe("análisis de llamadas", () => {
  it("analiza las contestadas de 1 min o más con grabación y guarda el JSON completo", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter(() => goodAnalysis());
    const a = analyzer(db, client);
    expect(a.pending(10).map((r) => r.incall_s)).toEqual([900, 420]);
    expect(await a.runOnce()).toBe(2);

    // Lo que se le manda a OpenRouter: el audio, el esquema estricto y sin proveedores que guarden datos.
    const body = calls[0] as {
      messages: { content: unknown }[];
      response_format: { json_schema: { strict: boolean } };
      provider: unknown;
      models: string[];
    };
    expect(JSON.stringify(body.messages[1]?.content)).toContain('"type":"input_audio"');
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.provider).toEqual({ data_collection: "deny", require_parameters: true });
    expect(body.models).toEqual(["google/gemini-3.5-flash-lite", "google/gemini-2.5-flash-lite"]);

    const list = analysisList(db, { from: DAY, to: DAY }, a.status(), NOW);
    expect(list).toMatchObject({ elegibles: 2, analizadas: 2, pendientes: 0 });
    const one = list.llamadas.find((x) => x.duracion.conversacion_s === 420);
    expect(one).toMatchObject({
      version: ANALYSIS_VERSION,
      llamada: { comercial: "Nombre1 Apellido", sentido: "saliente", nueva: true },
      duracion: { conversacion: "7 min" },
      calificacion: { nota: 7.5, cierre: 6 },
      temas: ["financiación", "salidas profesionales", "horarios del bootcamp"],
      analisis: { modelo: "google/gemini-3.5-flash-lite", coste_usd: 0.01 },
    });
    expect(one?.llamada.fecha).toBe("2026-10-20T10:00:00+02:00");
    expect(one?.objeciones[0]?.categoria).toBe("precio");
    expect(analysisFor(db, one?.llamada.id ?? 0)?.resumen).toContain("bootcamp");
    expect(a.status()).toMatchObject({ enabled: true, pending: 0, analyzedToday: 2, costTodayUsd: 0.02 });
  });

  it("reutiliza los temas del catálogo y se los ofrece a la IA", async () => {
    const db = seeded();
    let n = 0;
    const { client, calls } = fakeOpenRouter(() =>
      goodAnalysis({ temas: n++ === 0 ? ["Financiación"] : ["financiacion", "becas"] }),
    );
    await analyzer(db, client).runOnce();
    const sys = String((calls[1] as { messages: { content: string }[] }).messages[0]?.content);
    expect(sys).toContain("«financiación»");
    const temas = analysisList(db, { from: DAY, to: DAY }, analyzer(db, client).status(), NOW).llamadas.map(
      (l) => l.temas,
    );
    expect(temas).toContainEqual(["financiación", "becas"]);
    expect(db.prepare("SELECT label, uses FROM topics WHERE slug = 'financiacion'").get()).toEqual({
      label: "financiación",
      uses: 2,
    });
  });

  it("si la IA devuelve un JSON que no cumple, pide una corrección (solo texto)", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter((_b, i) =>
      i % 2 === 1 ? { resumen: "incompleto" } : goodAnalysis(),
    );
    expect(await analyzer(db, client).runOnce(1)).toBe(1);
    expect(calls).toHaveLength(2);
    expect(JSON.stringify((calls[1] as { messages: unknown[] }).messages[1])).not.toContain("input_audio");
  });

  it("sin conversación real (buzón), no hay nota", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis({ conversacion_real: false, objeciones: [] }));
    await analyzer(db, client).runOnce(1);
    const l = analysisList(db, { from: DAY, to: DAY }, analyzer(db, client).status(), NOW).llamadas[0];
    expect(l?.calificacion).toBeNull();
    expect(l?.interes_estudiante).toBe("no_aplica");
  });

  it("las llamadas largas se analizan por partes y luego se unen", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter((b) => {
      const name = (b.response_format as { json_schema: { name: string } }).json_schema.name;
      if (name === "notas_parte")
        return {
          conversacion_real: true,
          resumen_parte: "parte",
          interes_estudiante: "medio",
          objeciones: [],
          argumentos: [],
          fases: [],
          siguiente_paso: "",
          puntos_fuertes: [],
          a_mejorar: [],
          temas: ["becas"],
          rellamada: { pedida: false, cuando: "", fecha: "", hora: "" },
          programas: [],
          cita: noAppointment,
        };
      return goodAnalysis();
    });
    const a = analyzer(db, client, { maxChunkBytes: 4000 }); // 50 fotogramas → 4 trozos
    expect(await a.runOnce(1)).toBe(1);
    const names = calls.map((c) => (c.response_format as { json_schema: { name: string } }).json_schema.name);
    expect(names).toEqual(["notas_parte", "notas_parte", "notas_parte", "notas_parte", "analisis_llamada"]);
    expect(JSON.stringify(calls.at(-1))).not.toContain("input_audio");
  });

  it("un fallo se apunta y se reintenta más tarde; sin grabación no se reintenta", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => new Response("caído", { status: 400 }));
    const a = analyzer(db, client);
    expect(await a.runOnce()).toBe(0);
    expect(a.status().lastError).toMatch(/OpenRouter 400/);
    expect(a.pending(10)).toHaveLength(0); // espera media hora antes de reintentar
    const later = analyzer(db, client, { now: () => NOW + 31 * 60_000 });
    expect(later.pending(10)).toHaveLength(2);

    const gone = analyzer(seeded(), client, { fetchAudio: async () => new Response("", { status: 404 }) });
    await gone.runOnce();
    expect(gone.pending(10)).toHaveLength(0);
  });

  it("respeta el tope de gasto diario", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis());
    expect(await analyzer(db, client, { maxUsdPerDay: 0.005, concurrency: 1 }).runOnce()).toBe(1);
  });

  it("sin clave de OpenRouter está desactivado y no hace nada", async () => {
    const a = analyzer(seeded(), null);
    expect(a.enabled).toBe(false);
    expect(await a.runOnce()).toBe(0);
  });
});

describe("lo agregado y los filtros", () => {
  it("resume objeciones, temas y notas, y filtra por comercial, nota, tema u objeción", async () => {
    const db = seeded();
    let i = 0;
    const { client } = fakeOpenRouter(() =>
      i++ === 0
        ? goodAnalysis()
        : goodAnalysis({
            objeciones: [],
            temas: ["becas"],
            calificacion: { ...goodAnalysis().calificacion, nota: 4 },
          }),
    );
    const a = analyzer(db, client, { concurrency: 1 });
    await a.runOnce();
    const s = analysisSummary(db, { from: DAY, to: DAY }, NOW);
    expect(s).toMatchObject({ analizadas: 2, con_conversacion: 2, nota_media: 5.8 });
    expect(s.objeciones[0]).toMatchObject({ categoria: "precio", nombre: "Precio", veces: 1, resueltas: 1 });
    expect(s.temas.map((t) => t.tema)).toContain("becas");
    expect(s.distribucion_notas[4]?.llamadas).toBe(1);

    const st = a.status();
    expect(analysisList(db, { from: DAY, to: DAY, notaMin: 6 }, st, NOW).llamadas).toHaveLength(1);
    expect(analysisList(db, { from: DAY, to: DAY, tema: "Becas" }, st, NOW).llamadas).toHaveLength(1);
    expect(analysisList(db, { from: DAY, to: DAY, objecion: "precio" }, st, NOW).llamadas).toHaveLength(1);
    expect(analysisList(db, { from: DAY, to: DAY, who: [1] }, st, NOW).llamadas).toHaveLength(1);

    // El listado de llamadas lleva la nota de las analizadas.
    const items = listCalls(db, { from: DAY, to: DAY }, NOW).items;
    expect(
      items
        .filter((x) => x.analysis)
        .map((x) => x.analysis?.nota)
        .sort(),
    ).toEqual([4, 7.5]);
  });
});

describe("escuchar una llamada (MCP)", () => {
  it("sin pregunta transcribe y lo guarda; la segunda vez no vuelve a pagar", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter(
      () => "[00:01] Comercial: Hola, soy Lucía.\n[00:03] Estudiante: Hola.",
    );
    const a = analyzer(db, client);
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE incall_s = 420").get() as { cdr_id: number })
      .cdr_id;
    const r = await a.listen(id);
    expect(r).toMatchObject({ transcript: true });
    expect(r.text).toContain("Estudiante: Hola.");
    expect(JSON.stringify(calls[0])).toContain("input_audio");
    expect(JSON.stringify(calls[0])).not.toContain("response_format");
    await a.listen(id);
    expect(calls).toHaveLength(1); // la segunda vez sale de la caché
  });

  it("con pregunta: llamada corta → le da el audio; con transcripción guardada → pregunta sobre el texto", async () => {
    const db = seeded();
    const { client, calls } = fakeOpenRouter((_b, n) =>
      n === 1 ? "Sí, le dio el precio en el minuto 3." : "transcripción",
    );
    const a = analyzer(db, client);
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE incall_s = 420").get() as { cdr_id: number })
      .cdr_id;
    const r = await a.listen(id, "¿Le dio el precio?");
    expect(r).toMatchObject({ transcript: false, text: "Sí, le dio el precio en el minuto 3." });
    expect(JSON.stringify(calls[0])).toContain("input_audio");
    db.prepare("INSERT INTO call_transcripts (cdr_id, text, created_ms) VALUES (?, 'texto guardado', ?)").run(
      id,
      NOW,
    );
    await a.listen(id, "¿Y la fecha de inicio?");
    expect(JSON.stringify(calls[1])).not.toContain("input_audio");
    expect(JSON.stringify(calls[1])).toContain("texto guardado");
  });

  it("sin grabación o sin clave lo dice claro", async () => {
    const db = seeded();
    const id = (db.prepare("SELECT cdr_id FROM calls WHERE record_url IS NULL").get() as { cdr_id: number })
      .cdr_id;
    const { client } = fakeOpenRouter(() => "x");
    await expect(analyzer(db, client).listen(id)).rejects.toThrow(/no tiene grabación/);
    await expect(analyzer(db, null).listen(id)).rejects.toThrow(/desactivada/);
  });

  it("las transcripciones se borran a los 90 días", () => {
    const db = seeded();
    db.prepare(
      "INSERT INTO call_transcripts (cdr_id, text, created_ms) VALUES (1, 'viejo', ?), (2, 'nuevo', ?)",
    ).run(NOW - 91 * 86400_000, NOW);
    analyzer(db, null).pruneTranscripts(NOW);
    expect(db.prepare("SELECT cdr_id FROM call_transcripts").all()).toEqual([{ cdr_id: 2 }]);
  });
});

describe("cita agendada y programa consultado", () => {
  const cita = (over: Partial<ModelAnalysis["cita"] & object> = {}) => ({
    agendada: true,
    tipo: "videollamada" as const,
    fecha: "2026-10-22",
    hora: "18:00",
    detalle: "Videollamada el jueves a las 18:00 con su pareja",
    ...over,
  });

  it("cuándo es la cita: a su hora, o el día entero si no dijo hora; las fechas imposibles no cuentan", () => {
    const start = Date.parse("2026-10-20T10:00:00Z"); // martes, 12:00 en Madrid
    expect(appointmentMs(start, cita())).toBe(Date.parse("2026-10-22T16:00:00Z"));
    expect(appointmentMs(start, cita({ hora: "" }))).toBe(Date.parse("2026-10-21T22:00:00Z"));
    expect(appointmentMs(start, cita({ fecha: "2026-10-20", hora: "17:30" }))).toBe(
      Date.parse("2026-10-20T15:30:00Z"),
    );
    expect(appointmentMs(start, { ...noAppointment })).toBeNull();
    expect(appointmentMs(start, cita({ fecha: "" }))).toBeNull(); // sin día no es cita
    expect(appointmentMs(start, cita({ fecha: "2026-10-19" }))).toBeNull(); // antes de la llamada
    expect(appointmentMs(start, cita({ fecha: "2026-10-20", hora: "09:00" }))).toBeNull(); // ya pasó
    expect(appointmentMs(start, cita({ fecha: "2027-09-01" }))).toBeNull(); // a más de 6 meses
  });

  it("se guarda con el análisis y se puede filtrar y contar por comercial, tipo y programa", async () => {
    const db = seeded();
    let i = 0;
    // La primera que se analiza es la más reciente (la de 15 min, del comercial 2).
    const { client } = fakeOpenRouter(() =>
      i++ === 0
        ? goodAnalysis({ programas: ["ai", "fs"], cita: cita() })
        : goodAnalysis({ programas: ["ds"] }),
    );
    const a = analyzer(db, client, { concurrency: 1 });
    expect(await a.runOnce()).toBe(2);
    const st = a.status();

    const conCita = analysisList(db, { from: DAY, to: DAY, cita: true }, st, NOW).llamadas;
    expect(conCita).toHaveLength(1);
    expect(conCita[0]).toMatchObject({
      llamada: { comercial_id: 2 },
      programas: ["ai", "fs"],
      cita: { agendada: true, tipo: "videollamada", hora: "18:00", momento: "2026-10-22T18:00:00+02:00" },
    });
    expect(analysisList(db, { from: DAY, to: DAY, programa: "fs" }, st, NOW).llamadas).toHaveLength(1);
    expect(analysisList(db, { from: DAY, to: DAY, programa: "ds" }, st, NOW).llamadas).toHaveLength(1);
    expect(analysisList(db, { from: DAY, to: DAY, programa: "cs" }, st, NOW).llamadas).toHaveLength(0);

    const s = analysisSummary(db, { from: DAY, to: DAY }, NOW);
    expect(s.citas).toMatchObject({ agendadas: 1, con_dato: 2, por_tipo: { videollamada: 1, llamada: 0 } });
    expect(s.programas).toEqual([
      { programa: "ai", nombre: "IA", llamadas: 1, principal: 1, citas: 1 },
      { programa: "ds", nombre: "Data Science", llamadas: 1, principal: 1, citas: 0 },
      { programa: "fs", nombre: "Full Stack", llamadas: 1, principal: 0, citas: 1 },
    ]);
    expect(Object.fromEntries(s.por_comercial.map((p) => [p.comercial_id, p.citas]))).toEqual({ 1: 0, 2: 1 });

    // En el listado de llamadas: filtro «citas», filtro por programa y la cita en cada fila.
    expect(listCalls(db, { from: DAY, to: DAY, resultado: "citas" }, NOW).total).toBe(1);
    expect(listCalls(db, { from: DAY, to: DAY, programa: "ai" }, NOW).total).toBe(1);
    const row = listCalls(db, { from: DAY, to: DAY, resultado: "citas" }, NOW).items[0];
    expect(row?.appointment).toEqual({
      ms: Date.parse("2026-10-22T16:00:00Z"),
      hasTime: true,
      type: "videollamada",
      detail: "Videollamada el jueves a las 18:00 con su pareja",
    });
    expect(row?.programs).toEqual(["ai", "fs"]);
  });

  it("sin conversación real no hay cita aunque la IA la marque", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis({ conversacion_real: false, cita: cita() }));
    await analyzer(db, client).runOnce();
    expect(
      analysisList(db, { from: DAY, to: DAY, cita: true }, analyzer(db, client).status(), NOW).llamadas,
    ).toHaveLength(0);
  });

  it("si falla el reanálisis, se conserva el análisis anterior y se reintenta como mucho 3 veces", async () => {
    const db = seeded();
    const ok = fakeOpenRouter(() => goodAnalysis());
    await analyzer(db, ok.client).runOnce();
    db.prepare("UPDATE call_analyses SET schema_v = 3").run();
    const before = analysisList(db, { from: DAY, to: DAY }, analyzer(db, null).status(), NOW).llamadas;
    const updatedBefore = db.prepare("SELECT updated_ms FROM call_analyses ORDER BY cdr_id").all();

    const down = fakeOpenRouter(() => new Response("caído", { status: 400 }));
    let t = NOW;
    const a = analyzer(db, down.client, { now: () => t });
    expect(await a.runOnce()).toBe(0);
    // Siguen ahí, sin cambios (y sin tocar updated_ms: el CRM no se las vuelve a llevar).
    expect(analysisList(db, { from: DAY, to: DAY }, a.status(), t).llamadas).toEqual(before);
    expect(db.prepare("SELECT updated_ms FROM call_analyses ORDER BY cdr_id").all()).toEqual(updatedBefore);
    expect(a.pending(10)).toHaveLength(0); // espera media hora
    for (let k = 0; k < 2; k++) {
      t += 31 * 60_000;
      expect(a.pending(10)).toHaveLength(2);
      await a.runOnce();
    }
    t += 31 * 60_000;
    expect(a.pending(10)).toHaveLength(0); // tres fallos: se deja el análisis anterior
    const r = db.prepare("SELECT status, retry_fails, schema_v FROM call_analyses").all();
    expect(r).toEqual([
      { status: "ok", retry_fails: 3, schema_v: 3 },
      { status: "ok", retry_fails: 3, schema_v: 3 },
    ]);

    // Si vuelve a funcionar y se reanaliza, el contador se pone a cero.
    db.prepare("UPDATE call_analyses SET retry_fails = 0, retry_ms = NULL").run();
    expect(await analyzer(db, ok.client).runOnce()).toBe(2);
    expect(db.prepare("SELECT DISTINCT schema_v, retry_fails FROM call_analyses").all()).toEqual([
      { schema_v: ANALYSIS_VERSION, retry_fails: 0 },
    ]);
  });

  it("si el comercial no llegó a presentar el programa no es cita, solo rellamada", async () => {
    const db = seeded();
    const base = goodAnalysis();
    // «Voy conduciendo, llámame mañana a las 11»: queda con día, pero no hubo presentación.
    const { client } = fakeOpenRouter(() =>
      goodAnalysis({
        cita: cita({ tipo: "llamada", hora: "11:00" }),
        discurso_vendedor: { ...base.discurso_vendedor, fases: ["apertura", "cierre"] },
      }),
    );
    await analyzer(db, client).runOnce();
    const st = analyzer(db, client).status();
    expect(analysisList(db, { from: DAY, to: DAY, cita: true }, st, NOW).llamadas).toHaveLength(0);
    expect(db.prepare("SELECT COUNT(*) AS n FROM call_analyses WHERE cita_ms IS NOT NULL").get()).toEqual({
      n: 0,
    });
  });

  it("las versiones nuevas solo rehacen los análisis de la 4 en adelante que tenían cita", async () => {
    const db = seeded();
    let i = 0;
    // La primera que se analiza es la más reciente (cdr de la de 15 min): esa lleva cita.
    const { client } = fakeOpenRouter(() => (i++ === 0 ? goodAnalysis({ cita: cita() }) : goodAnalysis()));
    await analyzer(db, client, { concurrency: 1 }).runOnce();
    db.prepare("UPDATE call_analyses SET schema_v = 4").run();
    const a = analyzer(db, client);
    const withCita = db.prepare("SELECT cdr_id FROM call_analyses WHERE cita_ms IS NOT NULL").all();
    expect(withCita).toHaveLength(1);
    expect(a.pending(10).map((r) => ({ cdr_id: r.cdr_id }))).toEqual(withCita);
    expect(a.status().pending).toBe(1);
    // Las de la 3 o anteriores, y las de la 5 (regla demasiado estricta), sí se rehacen todas.
    db.prepare("UPDATE call_analyses SET schema_v = 3").run();
    expect(a.pending(10)).toHaveLength(2);
    db.prepare("UPDATE call_analyses SET schema_v = 5").run();
    expect(a.pending(10)).toHaveLength(2);
  });

  it("los reanálisis van detrás de las llamadas nuevas y tienen su propio tope diario", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis());
    await analyzer(db, client).runOnce();
    // Una vuelve a ser nueva (sin análisis) y la otra queda de una versión anterior.
    const [older, newer] = db.prepare("SELECT cdr_id FROM call_analyses ORDER BY cdr_id").all() as {
      cdr_id: number;
    }[];
    db.prepare("DELETE FROM call_analyses WHERE cdr_id = ?").run(older?.cdr_id ?? 0);
    db.prepare("UPDATE call_analyses SET schema_v = 3 WHERE cdr_id = ?").run(newer?.cdr_id ?? 0);
    db.prepare("DELETE FROM analysis_spend").run();

    const a = analyzer(db, client, { maxPerDay: 1, concurrency: 1 });
    // Primero la nueva aunque sea más antigua.
    expect(a.pending(10).map((r) => r.cdr_id)).toEqual([older?.cdr_id, newer?.cdr_id]);
    expect(await a.runOnce()).toBe(2); // 1 nueva + 1 reanálisis: cada una con su tope de 1
    expect(db.prepare("SELECT kind, n FROM analysis_spend ORDER BY kind").all()).toEqual([
      { kind: "nueva", n: 1 },
      { kind: "reanalisis", n: 1 },
    ]);
    // Con el tope de reanálisis lleno, otra de versión anterior espera a mañana.
    db.prepare("UPDATE call_analyses SET schema_v = 3").run();
    expect(await a.runOnce()).toBe(0);
    expect(await analyzer(db, client, { maxPerDay: 1, now: () => NOW + 86400_000 }).runOnce()).toBe(1);
  });

  it("el gasto del día cuenta lo que costó cada pasada, no lo acumulado de días anteriores", async () => {
    const db = seeded();
    const { client } = fakeOpenRouter(() => goodAnalysis());
    await analyzer(db, client).runOnce();
    expect(analyzer(db, client).status().costTodayUsd).toBe(0.02);
    db.prepare("UPDATE call_analyses SET schema_v = 3").run();
    const tomorrow = analyzer(db, client, { now: () => NOW + 86400_000 });
    expect(tomorrow.status()).toMatchObject({ analyzedToday: 0, costTodayUsd: 0 });
    expect(await tomorrow.runOnce()).toBe(2);
    // Hoy solo las dos pasadas de hoy (0,01 $ cada una), aunque cada llamada ya lleve 0,02 $ en total.
    expect(tomorrow.status()).toMatchObject({ analyzedToday: 2, costTodayUsd: 0.02 });
  });
});
