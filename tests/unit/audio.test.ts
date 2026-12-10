import { describe, expect, it } from "vitest";
import { cutMp3 } from "../../src/server/analysis/mp3";
import { createApp } from "../../src/server/app";
import { AUDIO_LINK_TTL_MS, audioLinkUrl, readAudioLink } from "../../src/server/audio/links";
import { clock, parseClock, Recordings, rangeResponse } from "../../src/server/audio/recordings";
import { CenterAuth } from "../../src/server/auth/center";
import { Sessions } from "../../src/server/auth/sessions";
import { ApiTokens } from "../../src/server/auth/tokens";
import { Users } from "../../src/server/auth/users";
import { McpLog } from "../../src/server/mcp/log";
import type { McpContext } from "../../src/server/mcp/server";
import { recomputeNewness, saveCalls } from "../../src/server/sync/calls";
import { mp3 } from "./analysis-fixtures";
import { call, memDb } from "./helpers";

const TOKEN = "t".repeat(40);
const REC = "https://cdn.ringover.com/records/prueba.mp3";
/** 1.000 fotogramas de 0,036 s = 36 s de audio. */
const AUDIO = mp3(1000);
const FRAME_S = 0.036;

/** CDN de Ringover falso: sirve el MP3 con rangos, o un 404 si la grabación ya no está. */
function fakeCdn(state: { gone?: boolean; hits: number }, AUDIO: Uint8Array): typeof fetch {
  return async (input, init) => {
    state.hits++;
    if (String(input) !== REC || state.gone) return new Response("", { status: 404 });
    const range = new Headers(init?.headers).get("range");
    const m = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null;
    if (!m) {
      return new Response(AUDIO.slice(), {
        headers: { "content-type": "application/octet-stream", "content-length": String(AUDIO.length) },
      });
    }
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : AUDIO.length - 1;
    return new Response(AUDIO.slice(start, end + 1), {
      status: 206,
      headers: {
        "content-length": String(end - start + 1),
        "content-range": `bytes ${start}-${end}/${AUDIO.length}`,
      },
    });
  };
}

function setup(talk = 36, opts: { findMoments?: McpContext["findMoments"]; audio?: Uint8Array } = {}) {
  const db = memDb();
  const c = call({ start: new Date(Date.now() - 3600_000).toISOString(), talk, record: REC });
  saveCalls(db, [c]);
  recomputeNewness(db);
  const users = new Users(db, "jefa@equipo.test");
  const center = new CenterAuth({
    baseUrl: "http://center.test",
    callsSlug: "admisiones-contactabilidad",
    fetchImpl: async () => new Response("", { status: 404 }),
  });
  const tokens = new ApiTokens(db, users, TOKEN);
  const cdn = { hits: 0, gone: false };
  let t = Date.now();
  const app = createApp({
    db,
    config: {
      COOKIE_SECURE: false,
      MCP_TOKEN: TOKEN,
      STATIC_DIR: "./no-existe",
      NODE_ENV: "test",
      CENTER_PUBLIC_URL: "https://center.test",
      PUBLIC_URL: "https://ringover.test",
      SSO_CLIENT_ID: "ringover",
    },
    sessions: new Sessions(db, center, users),
    center,
    users,
    tokens,
    mcpLog: new McpLog(db, { perMin: 60, perDay: 2000 }),
    status: () => ({}),
    recordings: new Recordings(fakeCdn(cdn, opts.audio ?? AUDIO)),
    findMoments: opts.findMoments,
    now: () => t,
  });
  const tool = async (args: Record<string, unknown>, token = TOKEN) => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "audio_llamada", arguments: args },
      }),
    });
    const r = (await res.json()).result as {
      isError?: boolean;
      content: { type: string; text?: string; data?: string; mimeType?: string }[];
    };
    return { ...r, out: r.isError ? null : JSON.parse(r.content[0]?.text ?? "{}") };
  };
  /** Ruta relativa del enlace (la app de prueba no sale a internet). */
  const path = (url: string) => url.replace("https://ringover.test", "");
  return { app, db, tokens, cdn, id: c.cdr_id, tool, path, advance: (ms: number) => (t += ms) };
}

const audioLog = (db: ReturnType<typeof memDb>) =>
  db.prepare("SELECT method, tool, owner_email, args FROM mcp_calls WHERE method = 'audio'").all() as {
    method: string;
    tool: string;
    owner_email: string;
    args: string;
  }[];

describe("audio de una llamada por MCP (enlace firmado, sin tokens nuevos)", () => {
  it("con el acceso de siempre da un enlace que suena en el navegador sin iniciar sesión", async () => {
    const s = setup();
    const r = await s.tool({ id: s.id });
    expect(r.isError).toBeFalsy();
    expect(r.out.oir).toMatch(new RegExp(`^https://ringover\\.test/audio/${s.id}\\.mp3\\?`));
    expect(r.out.descargar).toBe(`${r.out.oir}&dl=1`);
    expect(r.out.trozo).toBe("entera");
    expect(r.content).toHaveLength(1); // sin incluir_audio, solo el texto

    const res = await s.app.request(s.path(r.out.oir));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="llamada-.*\.mp3"$/);
    expect(res.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(AUDIO);

    const dl = await s.app.request(s.path(r.out.descargar));
    expect(dl.headers.get("content-disposition")).toMatch(/^attachment;/);

    // El reproductor pide trozos (rangos): se pasan tal cual a Ringover.
    const part = await s.app.request(s.path(r.out.oir), { headers: { range: "bytes=100-199" } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 100-199/${AUDIO.length}`);
    expect((await part.arrayBuffer()).byteLength).toBe(100);

    // Queda en el registro de actividad con su dueño; los saltos del reproductor no cuentan.
    const logged = audioLog(s.db);
    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatchObject({ tool: "audio_llamada", owner_email: "sistema" });
  });

  it("también se pide por teléfono (su última llamada con grabación)", async () => {
    const s = setup();
    const r = await s.tool({ numero: "+34 600 00 00 01" });
    expect(r.out.llamada.id).toBe(s.id);
  });

  it("la firma no se puede tocar ni servir para otra llamada, y caduca a las 2 horas", async () => {
    const s = setup();
    const url = s.path((await s.tool({ id: s.id, desde: 5, hasta: 10 })).out.oir);
    expect((await s.app.request(url)).status).toBe(200);
    const tamper = (from: string, to: string) => s.app.request(url.replace(from, to));
    expect((await tamper(`/audio/${s.id}.mp3`, `/audio/${s.id + 1}.mp3`)).status).toBe(403);
    expect((await tamper("d=5", "d=0")).status).toBe(403);
    expect((await tamper("h=10", "h=36")).status).toBe(403);
    expect((await tamper("s=", "s=x")).status).toBe(403);
    expect((await s.app.request(`/audio/${s.id}.mp3`)).status).toBe(403);
    s.advance(AUDIO_LINK_TTL_MS + 1000);
    const late = await s.app.request(url);
    expect(late.status).toBe(410);
    expect(await late.text()).toMatch(/caducado/);
  });

  it("si se revoca el token que lo pidió, sus enlaces dejan de valer al momento", async () => {
    const s = setup();
    const owner = { email: "ana@equipo.test", name: "Ana", provider: "center" as const, role: "admin" };
    const { token, id } = s.tokens.createPersonal(owner, "Claude de Ana", 30);
    const r = await s.tool({ id: s.id }, token);
    expect((await s.app.request(s.path(r.out.oir))).status).toBe(200);
    expect(audioLog(s.db)[0]?.owner_email).toBe("ana@equipo.test");
    s.tokens.revoke(id, "jefa@equipo.test");
    const res = await s.app.request(s.path(r.out.oir));
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(/revocado/);
  });

  it("un trozo («desde» y «hasta», como en la transcripción) se recorta y responde por rangos", async () => {
    const s = setup();
    const r = await s.tool({ id: s.id, desde: "0:10", hasta: 20 });
    expect(r.out.trozo).toEqual({ desde: "0:10", hasta: "0:20" });
    const url = s.path(r.out.oir);
    const res = await s.app.request(url);
    expect(res.status).toBe(200);
    const bytes = (await res.arrayBuffer()).byteLength;
    expect(Math.abs(bytes / 288 - 10 / FRAME_S)).toBeLessThanOrEqual(1);
    // Safari pide primero 2 bytes: 206 con el tamaño total.
    const probe = await s.app.request(url, { headers: { range: "bytes=0-1" } });
    expect(probe.status).toBe(206);
    expect(probe.headers.get("content-range")).toBe(`bytes 0-1/${bytes}`);
    expect(s.cdn.hits).toBe(1); // el trozo se queda unos minutos en memoria
  });

  it("incluir_audio mete el audio en la respuesta: más de un minuto y la llamada entera si cabe", async () => {
    const s = setup(90);
    const short = await s.tool({ id: s.id, desde: 0, hasta: 5, incluir_audio: "true" });
    expect(short.content[1]).toMatchObject({ type: "audio", mimeType: "audio/mpeg" });
    const raw = Buffer.from(short.content[1]?.data ?? "", "base64");
    expect(Math.abs(raw.length / 288 - 5 / FRAME_S)).toBeLessThanOrEqual(1);
    expect(short.out.audio_en_la_respuesta).toMatch(/^Sí: 0:00-0:05/);

    // Antes el tope era 60 s; ahora va la grabación entera (36 s) sin partes.
    const whole = await s.tool({ id: s.id, incluir_audio: true });
    expect(whole.content[1]).toMatchObject({ type: "audio", mimeType: "audio/mpeg" });
    expect(whole.out.audio_en_la_respuesta).toMatch(/^Sí: 0:00-0:36/);
    expect(whole.out.siguiente_parte).toBeUndefined();
  });

  it("si pasa de 20 min, mete la primera parte y dice desde dónde pedir la siguiente", async () => {
    const s = setup(21 * 60, { audio: mp3(Math.ceil((21 * 60) / FRAME_S)) });
    const first = await s.tool({ id: s.id, incluir_audio: true });
    expect(first.content[1]).toMatchObject({ type: "audio", mimeType: "audio/mpeg" });
    expect(first.out.audio_en_la_respuesta).toMatch(/^Sí, la primera parte: 0:00-20:00 \(\d+ KB\)/);
    expect(first.out.siguiente_parte).toEqual({ desde: "20:00" });
    // Una respuesta de 20 min cabe en el tope de 16 MB de Claude Code.
    expect(JSON.stringify(first).length).toBeLessThan(16_000_000);

    const rest = await s.tool({ id: s.id, desde: first.out.siguiente_parte.desde, incluir_audio: true });
    expect(rest.out.audio_en_la_respuesta).toMatch(/^Sí: 20:00-21:00/);
    expect(rest.out.siguiente_parte).toBeUndefined();

    // Con 'hasta', la parte siguiente lo conserva.
    const range = await s.tool({ id: s.id, desde: "0:30", hasta: "20:45", incluir_audio: true });
    expect(range.out.siguiente_parte).toEqual({ desde: "20:30", hasta: "20:45" });
  });

  it("con 'tema' busca el momento en la transcripción y corta ese trozo", async () => {
    const asked: [number, string][] = [];
    const s = setup(36, {
      findMoments: async (id, topic) => {
        asked.push([id, topic]);
        return {
          model: "google/gemini-3.5-flash-lite",
          moments: [
            { fromS: 10, toS: 20, summary: "Pregunta cuánto cuesta y el comercial le da el precio" },
            { fromS: 28, toS: 33, summary: "Vuelve a salir el precio al despedirse" },
          ],
        };
      },
    });
    const r = await s.tool({ id: s.id, tema: " la objeción del precio ", incluir_audio: true });
    expect(r.isError).toBeFalsy();
    expect(asked).toEqual([[s.id, "la objeción del precio"]]);
    expect(r.out.trozo).toEqual({ desde: "0:10", hasta: "0:20" });
    expect(r.out.tema).toEqual({
      buscado: "la objeción del precio",
      encontrado: "Pregunta cuánto cuesta y el comercial le da el precio",
      otros_momentos: [{ desde: "0:28", hasta: "0:33", que: "Vuelve a salir el precio al despedirse" }],
      modelo: "google/gemini-3.5-flash-lite",
    });
    expect(r.out.oir).toMatch(/[?&]d=10&h=20&/);
    const raw = Buffer.from(r.content[1]?.data ?? "", "base64");
    expect(Math.abs(raw.length / 288 - 10 / FRAME_S)).toBeLessThanOrEqual(1);
    // El enlace suena y es solo ese trozo.
    const res = await s.app.request(s.path(r.out.oir));
    expect(res.status).toBe(200);
    expect(Math.abs((await res.arrayBuffer()).byteLength / 288 - 10 / FRAME_S)).toBeLessThanOrEqual(1);
  });

  it("'tema' explica cuándo no puede: con desde/hasta, sin IA, si no se habla de eso o si la IA falla", async () => {
    const none = setup();
    expect((await none.tool({ tema: "precio", desde: 5 })).content[0]?.text).toMatch(
      /'tema' o 'desde'\/'hasta'/,
    );
    expect((await none.tool({ id: none.id, tema: "precio" })).content[0]?.text).toMatch(/necesita la IA/);
    const empty = setup(36, { findMoments: async () => ({ moments: [], model: "m" }) });
    expect((await empty.tool({ id: empty.id, tema: "la beca" })).content[0]?.text).toMatch(
      /no encuentro que se hable de «la beca»/,
    );
    const broken = setup(36, {
      findMoments: async () => {
        throw new Error("OpenRouter en pausa");
      },
    });
    const r = await broken.tool({ id: broken.id, tema: "precio" });
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/No he podido buscar «precio».*OpenRouter en pausa/);
  });

  it("explica lo que no puede hacer: sin llamada, tiempos mal puestos o grabación borrada", async () => {
    const s = setup();
    expect((await s.tool({})).content[0]?.text).toMatch(/id de la llamada o un teléfono/);
    expect((await s.tool({ id: s.id, desde: "1:xx" })).content[0]?.text).toMatch(/No entiendo 'desde'/);
    expect((await s.tool({ id: s.id, desde: 20, hasta: 10 })).content[0]?.text).toMatch(/después de 'desde'/);
    expect((await s.tool({ id: s.id, desde: "5:00" })).content[0]?.text).toMatch(/se pasa del final/);
    const r = await s.tool({ id: s.id });
    s.cdn.gone = true;
    const res = await s.app.request(s.path(r.out.oir));
    expect(res.status).toBe(410);
    expect(await res.text()).toMatch(/ya no existe en Ringover/);
    const inline = await s.tool({ id: s.id, desde: 0, hasta: 5, incluir_audio: true });
    expect(inline.isError).toBe(true);
    expect(inline.content[0]?.text).toMatch(/ya no existe en Ringover/);
  });

  it("'escuchar_llamada' también trae el enlace directo al audio", async () => {
    const s = setup();
    const res = await s.app.request("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "escuchar_llamada", arguments: { id: s.id } },
      }),
    });
    const out = JSON.parse((await res.json()).result.content[0].text);
    expect(out.llamada.audio).toMatch(new RegExp(`/audio/${s.id}\\.mp3\\?`));
  });
});

describe("piezas del audio", () => {
  it("lee minutos y segundos como los escribe la transcripción", () => {
    expect(parseClock("1:35")).toBe(95);
    expect(parseClock("95")).toBe(95);
    expect(parseClock(95)).toBe(95);
    expect(parseClock("1:02:03")).toBe(3723);
    expect(parseClock(undefined)).toBeUndefined();
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
    expect(parseClock(-3)).toBeNull();
    expect(clock(95)).toBe("1:35");
    expect(clock(3723)).toBe("1:02:03");
  });

  it("recorta el MP3 entre fotogramas y sin la etiqueta ID3", () => {
    const part = cutMp3(AUDIO, 10, 20);
    expect(part?.data[0]).toBe(0xff);
    expect(part?.startS).toBeCloseTo(10, 1);
    expect(part?.endS).toBeCloseTo(20, 1);
    expect(part?.totalS).toBeCloseTo(36, 1);
    expect(cutMp3(AUDIO, 30)?.endS).toBeCloseTo(36, 1); // sin final, hasta el final
    expect(cutMp3(AUDIO, 40)).toBeNull(); // empieza después del final
    expect(cutMp3(new Uint8Array(5000), 0, 5)).toBeNull(); // no es MP3
  });

  it("responde rangos de bytes como los piden los navegadores", async () => {
    const buf = new Uint8Array(1000).map((_, i) => i % 256);
    const h = { "Content-Type": "audio/mpeg" };
    expect(rangeResponse(buf, undefined, h).status).toBe(200);
    const tail = rangeResponse(buf, "bytes=-10", h);
    expect(tail.status).toBe(206);
    expect(tail.headers.get("content-range")).toBe("bytes 990-999/1000");
    expect(rangeResponse(buf, "bytes=500-", h).headers.get("content-length")).toBe("500");
    expect(rangeResponse(buf, "bytes=2000-", h).status).toBe(416);
  });

  it("la firma depende de cada dato del enlace y la clave se crea una vez", () => {
    const db = memDb();
    const link = { id: 7, expMs: Date.now() + 60_000, tokenId: "tok_a" };
    const q = Object.fromEntries(new URL(audioLinkUrl(db, "https://x.test", link)).searchParams);
    expect(readAudioLink(db, 7, q).ok).toBe(true);
    expect(readAudioLink(db, 7, { ...q, t: "tok_b" }).ok).toBe(false);
    expect(readAudioLink(db, 7, { ...q, e: String(Number(q.e) + 60) }).ok).toBe(false);
    expect(readAudioLink(db, 7, { ...q, d: "3" }).ok).toBe(false);
    // Otra base, otra clave: el mismo enlace no vale.
    expect(readAudioLink(memDb(), 7, q).ok).toBe(false);
  });

  it("solo descarga grabaciones del CDN de Ringover", async () => {
    let asked = false;
    const r = new Recordings(async () => {
      asked = true;
      return new Response("x");
    });
    await expect(r.get("http://169.254.169.254/latest")).rejects.toThrow(/CDN de Ringover/);
    expect(asked).toBe(false);
  });
});
