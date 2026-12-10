// Troceo de MP3 por fotogramas, sin decodificar ni recodificar (el servidor no tiene ffmpeg).
// Las grabaciones de Ringover son MP3; las llamadas largas pesan demasiado para enviarlas
// en una sola petición, así que se parten en trozos válidos que la IA analiza por separado.

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

interface Frame {
  length: number;
  seconds: number;
}

/** Cabecera de un fotograma MPEG Layer III en `pos`, o null si no lo es. */
export function frameAt(buf: Uint8Array, pos: number): Frame | null {
  if (pos + 4 > buf.length) return null;
  const b1 = buf[pos + 1] as number;
  const b2 = buf[pos + 2] as number;
  if (buf[pos] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 0x3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
  const layer = (b1 >> 1) & 0x3; // 1 = Layer III
  if (version === 1 || layer !== 1) return null;
  const kbps = (version === 3 ? BITRATES_V1 : BITRATES_V2)[(b2 >> 4) & 0xf];
  const rate = RATES[version]?.[(b2 >> 2) & 0x3];
  if (!kbps || !rate) return null;
  const padding = (b2 >> 1) & 0x1;
  const samples = version === 3 ? 1152 : 576;
  const length = Math.floor(((samples / 8) * kbps * 1000) / rate) + padding;
  return length > 4 ? { length, seconds: samples / rate } : null;
}

/** Salta la etiqueta ID3v2 del principio, si la hay. */
function audioStart(buf: Uint8Array): number {
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return 0;
  const size =
    (((buf[6] as number) & 0x7f) << 21) |
    (((buf[7] as number) & 0x7f) << 14) |
    (((buf[8] as number) & 0x7f) << 7) |
    ((buf[9] as number) & 0x7f);
  const footer = ((buf[5] as number) & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footer;
}

export interface Mp3Part {
  data: Uint8Array;
  startS: number;
  endS: number;
}

/**
 * Parte el MP3 en trozos de como mucho `maxBytes`, cortando siempre entre fotogramas.
 * Si no reconoce fotogramas (no es MP3), devuelve el fichero entero en un solo trozo.
 */
export function splitMp3(buf: Uint8Array, maxBytes: number): { parts: Mp3Part[]; seconds: number | null } {
  const parts: Mp3Part[] = [];
  let pos = audioStart(buf);
  let chunkStart = pos;
  let chunkStartS = 0;
  let t = 0;
  let frames = 0;
  while (pos < buf.length) {
    const f = frameAt(buf, pos);
    if (!f) {
      pos++; // basura o etiqueta: busca el siguiente fotograma
      continue;
    }
    if (pos + f.length - chunkStart > maxBytes && pos > chunkStart) {
      parts.push({ data: buf.subarray(chunkStart, pos), startS: chunkStartS, endS: t });
      chunkStart = pos;
      chunkStartS = t;
    }
    pos += f.length;
    t += f.seconds;
    frames++;
  }
  if (!frames) return { parts: [{ data: buf, startS: 0, endS: 0 }], seconds: null };
  if (chunkStart < buf.length) parts.push({ data: buf.subarray(chunkStart), startS: chunkStartS, endS: t });
  return { parts, seconds: Math.round(t) };
}

/**
 * Trozo del MP3 entre `fromS` y `toS` segundos (sin `toS`, hasta el final), cortando entre
 * fotogramas y sin la etiqueta ID3. null si no reconoce fotogramas (no es MP3) o si el trozo
 * queda vacío (empieza después del final).
 */
export function cutMp3(
  buf: Uint8Array,
  fromS: number,
  toS?: number,
): { data: Uint8Array; startS: number; endS: number; totalS: number } | null {
  let pos = audioStart(buf);
  let t = 0;
  let frames = 0;
  let start = -1;
  let startS = 0;
  let end = -1;
  let endS = 0;
  while (pos < buf.length) {
    const f = frameAt(buf, pos);
    if (!f) {
      pos++;
      continue;
    }
    frames++;
    if (start < 0 && t + f.seconds / 2 >= fromS) {
      start = pos;
      startS = t;
    }
    if (start >= 0 && end < 0 && toS !== undefined && t + f.seconds / 2 >= toS) {
      end = pos;
      endS = t;
    }
    pos += f.length;
    t += f.seconds;
  }
  if (!frames || start < 0) return null;
  if (end < 0) {
    end = buf.length;
    endS = t;
  }
  if (end <= start) return null;
  return { data: buf.subarray(start, end), startS, endS, totalS: t };
}
