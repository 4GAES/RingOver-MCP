import { describe, expect, it } from "vitest";
import { momentsFromPicks, numberedTranscript, transcriptLines } from "../../src/server/analysis/moments";

describe("el momento de una llamada a partir de su transcripción", () => {
  it("lee los minutos m:ss, mm:ss y h:mm:ss y une a la anterior la línea que no lleva minuto", () => {
    const lines = transcriptLines(
      "[0:02] Cliente: Hola\n\n[12:30] Comercial: El programa cuesta\nmil euros\n[1:02:03] Cliente: Vale",
    );
    expect(lines).toEqual([
      { s: 2, text: "[0:02] Cliente: Hola" },
      { s: 750, text: "[12:30] Comercial: El programa cuesta mil euros" },
      { s: 3723, text: "[1:02:03] Cliente: Vale" },
    ]);
    expect(numberedTranscript(lines).split("\n")).toEqual([
      "1. [0:02] Cliente: Hola",
      "2. [12:30] Comercial: El programa cuesta mil euros",
      "3. [1:02:03] Cliente: Vale",
    ]);
  });

  it("corta desde 2 s antes de la primera línea hasta que empieza la siguiente a la última", () => {
    const lines = transcriptLines("[0:01] A\n[0:10] B\n[0:20] C\n[0:30] D\n[0:40] E");
    expect(momentsFromPicks(lines, [{ primera: 2, ultima: 3, resumen: " el precio " }])).toEqual([
      { fromS: 8, toS: 31, summary: "el precio" },
    ]);
  });

  it("descarta lo que la IA se inventa y no repite tramos; al final de la llamada, hasta donde acaba", () => {
    const lines = transcriptLines("[0:01] A\n[0:10] B\n[0:20] C\n[0:30] D\n[0:40] E");
    const picks = [
      { primera: 3, ultima: 2, resumen: "al revés" },
      { primera: 2, ultima: 3, resumen: "repetido" },
      { primera: 0, ultima: 1, resumen: "línea 0" },
      { primera: 6, ultima: 7, resumen: "no existe" },
      { primera: 5, ultima: 5, resumen: "la última" },
    ];
    expect(momentsFromPicks(lines, picks, 50)).toEqual([
      { fromS: 8, toS: 31, summary: "al revés" },
      { fromS: 38, toS: 50, summary: "la última" },
    ]);
  });

  it("devuelve como mucho 3 tramos", () => {
    const lines = transcriptLines("[0:01] A\n[0:10] B\n[0:20] C\n[0:30] D\n[0:40] E");
    const picks = [1, 2, 3, 4].map((n) => ({ primera: n, ultima: n, resumen: `t${n}` }));
    expect(momentsFromPicks(lines, picks).map((m) => m.summary)).toEqual(["t1", "t2", "t3"]);
  });
});
