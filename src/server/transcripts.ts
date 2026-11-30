import { type TranscriptSpeech, transcriptSpeech } from "./ringover/schemas";

// Transcripciones de Ringover: las hace Ringover canal por canal (comercial y cliente), con el
// segundo de cada frase. Aquí se decide qué canal es el comercial y se deja un texto legible.

/** Prefijo del modelo de las transcripciones que vienen de Ringover (las demás son de la IA de audio). */
export const RINGOVER_PREFIX = "ringover:";

/** Frases con las que el comercial se presenta («soy Pablo de 4Geeks», «te llamo de 4Geeks…»). */
const INTRO = /4\s?geeks|soy [a-záéíóúñ]+ de\b|te llamo de|academy/i;

/**
 * Canal del comercial. En las salientes Ringover lo pone en el 1 y en las entrantes en el 0
 * (comprobado el 26-nov-2026); si el texto deja claro quién se presenta como de 4Geeks, manda eso.
 */
export function agentChannel(speeches: TranscriptSpeech[], direction: "in" | "out"): number {
  const byDirection = direction === "out" ? 1 : 0;
  const hits = new Map<number, number>();
  for (const s of speeches) if (INTRO.test(s.text)) hits.set(s.channelId, (hits.get(s.channelId) ?? 0) + 1);
  const other = byDirection === 1 ? 0 : 1;
  return (hits.get(other) ?? 0) > (hits.get(byDirection) ?? 0) ? other : byDirection;
}

/** 125,4 s → «2:05». */
const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Texto legible: «[m:ss] Comercial: …» / «[m:ss] Cliente: …», en orden. Sin voz, lo dice. */
export function formatTranscript(raw: unknown[], direction: "in" | "out"): string {
  const speeches = raw.flatMap((s) => {
    const p = transcriptSpeech.safeParse(s);
    return p.success ? [{ ...p.data, text: p.data.text.replace(/\s+/g, " ").trim() }] : [];
  });
  const agent = agentChannel(speeches, direction);
  const lines = speeches
    .filter((s) => s.text)
    .sort((a, b) => a.start - b.start)
    .map((s) => `[${clock(s.start)}] ${s.channelId === agent ? "Comercial" : "Cliente"}: ${s.text}`);
  return lines.length ? lines.join("\n") : "(sin voz: no se oye a nadie hablar)";
}
