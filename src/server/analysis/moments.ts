import { z } from "zod";

/**
 * Buscar «el momento en que se habla de X» en una llamada, para cortar ese trozo del audio.
 *
 * La IA no da minutos: señala qué líneas de la transcripción numerada hablan del tema, y los
 * segundos salen de los minutos que ya trae cada línea («[m:ss] Comercial: …»). Así el corte
 * cae siempre donde empieza una intervención, y una línea inventada simplemente se descarta.
 */

/** Una intervención de la transcripción con el segundo en que empieza. */
export interface TranscriptLine {
  s: number;
  text: string;
}

/** Un tramo de la llamada, listo para cortar el audio. */
export interface Moment {
  fromS: number;
  toS: number;
  summary: string;
}

/** «[m:ss]», «[mm:ss]» o «[h:mm:ss]» al principio de la línea. */
const STAMP = /^\[(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\]/;
/** Margen antes de la primera línea, para no comerse la primera palabra. */
const LEAD_S = 2;
/** Si el tramo acaba en la última línea de la llamada, cuánto audio se deja detrás. */
const TAIL_S = 20;
/** Tramos que se devuelven como mucho (el primero es el que se corta). */
export const MAX_MOMENTS = 3;

/** Las intervenciones con su segundo; una línea sin minuto se une a la anterior. */
export function transcriptLines(text: string): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = STAMP.exec(line);
    if (m) {
      out.push({ s: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), text: line });
    } else {
      const last = out.at(-1);
      if (last) last.text += ` ${line}`;
    }
  }
  return out;
}

/** La transcripción con cada línea numerada (1, 2, 3…) para que la IA señale líneas. */
export const numberedTranscript = (lines: TranscriptLine[]) =>
  lines.map((l, i) => `${i + 1}. ${l.text}`).join("\n");

/** Lo que contesta la IA: hasta 3 tramos, del más claro al menos, por número de línea. */
export const momentPicksSchema = z.object({
  momentos: z.array(
    z.object({
      primera: z.number().int().describe("Número de la primera línea del tramo"),
      ultima: z.number().int().describe("Número de la última línea del tramo"),
      resumen: z.string().describe("Una frase con lo que se dice en ese tramo"),
    }),
  ),
});
export type MomentPicks = z.infer<typeof momentPicksSchema>;

export const MOMENTS_SYSTEM =
  "Buscas en la transcripción de una llamada de ventas de 4Geeks Academy España («Comercial» / «Cliente») los tramos en los que se habla de un tema. Cada línea lleva delante su número. Devuelve como mucho 3 tramos, del que mejor responde al tema al que menos, sin repetir. Cada tramo va de la primera a la última línea que hace falta para entenderlo solo: la pregunta y la respuesta completas, sin añadir conversación que no trate del tema. En 'resumen', una frase en español de España con lo que se dice, sin teléfonos, emails, DNI ni datos de pago. Si en la llamada no se habla de ese tema, devuelve 'momentos' vacío.";

/** Pasa las líneas que eligió la IA a segundos; descarta las que no existen y las repetidas. */
export function momentsFromPicks(
  lines: TranscriptLine[],
  picks: MomentPicks["momentos"],
  lengthS?: number,
): Moment[] {
  const out: Moment[] = [];
  for (const p of picks) {
    const a = Math.min(p.primera, p.ultima);
    const b = Math.max(p.primera, p.ultima);
    const first = lines[a - 1];
    const last = lines[b - 1];
    if (a < 1 || !first || !last) continue;
    const next = lines.slice(b).find((l) => l.s > last.s);
    const fromS = Math.max(0, first.s - LEAD_S);
    // Hasta que empieza la línea siguiente (con un segundo de margen) o, al final, unos segundos más.
    let toS = next ? next.s + 1 : last.s + TAIL_S;
    if (lengthS && lengthS > 0) toS = Math.min(toS, lengthS);
    if (toS <= fromS || out.some((m) => m.fromS === fromS && m.toS === toS)) continue;
    out.push({ fromS, toS, summary: p.resumen.trim() });
    if (out.length === MAX_MOMENTS) break;
  }
  return out;
}
