import { OpenRouterClient } from "../../src/server/analysis/openrouter";
import type { ModelAnalysis } from "../../src/shared/analysis";

// Datos de prueba del análisis con IA: un MP3 sintético, una respuesta válida de la IA
// y un OpenRouter de mentira que apunta lo que se le pide.

/** MP3 sintético: fotogramas MPEG-2 Layer III a 64 kbps y 16 kHz (288 bytes, 36 ms cada uno). */
export function mp3(frames: number, id3 = true): Uint8Array {
  const frame = new Uint8Array(288);
  frame.set([0xff, 0xf3, 0x88, 0x04]);
  const tag = id3 ? [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5] : [];
  const out = new Uint8Array(tag.length + frames * 288);
  out.set(tag);
  for (let i = 0; i < frames; i++) out.set(frame, tag.length + i * 288);
  return out;
}

/** Sin cita agendada (lo que devuelve la IA cuando no quedan en nada). */
export const noAppointment = { agendada: false, tipo: "llamada", fecha: "", hora: "", detalle: "" } as const;

export const goodAnalysis = (over: Partial<ModelAnalysis> = {}): ModelAnalysis => ({
  conversacion_real: true,
  resumen: "Interesada en el bootcamp de datos; le preocupa el precio.",
  interes_estudiante: "alto",
  objeciones: [
    {
      categoria: "precio",
      detalle: "Le parece caro",
      cita: "es mucho dinero para mí ahora",
      respuesta_vendedor: "Explicó la financiación a 12 meses",
      resuelta: true,
    },
  ],
  discurso_vendedor: {
    resumen: "Preguntó por su situación y presentó el programa con casos reales.",
    argumentos: ["empleabilidad", "mentoría 1:1"],
    fases: ["apertura", "descubrimiento", "presentacion", "cierre"],
    siguiente_paso: "Enviar el plan de pagos y llamar el jueves",
    puntos_fuertes: ["Buenas preguntas abiertas"],
    a_mejorar: ["Cerrar con fecha concreta"],
  },
  calificacion: {
    nota: 7.46,
    apertura: 8,
    descubrimiento: 7,
    presentacion: 8,
    manejo_objeciones: 7,
    cierre: 6,
    justificacion: "Buena conversación, cierre algo débil.",
  },
  temas: ["Financiación", "salidas profesionales", "  Horarios del bootcamp."],
  rellamada: { pedida: false, cuando: "", fecha: "", hora: "" },
  programas: ["ds"],
  cita: noAppointment,
  ...over,
});

/** OpenRouter falso: responde con lo que diga `reply` y apunta cada petición. */
export function fakeOpenRouter(reply: (body: Record<string, unknown>, n: number) => unknown) {
  const calls: Record<string, unknown>[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    const out = reply(body, calls.length);
    if (out instanceof Response) return out;
    return Response.json({
      model: "google/gemini-3.5-flash-lite",
      choices: [{ message: { content: typeof out === "string" ? out : JSON.stringify(out) } }],
      usage: { prompt_tokens: 20000, completion_tokens: 900, cost: 0.01 },
    });
  };
  const client = new OpenRouterClient({
    apiKey: "clave",
    models: ["google/gemini-3.5-flash-lite", "google/gemini-2.5-flash-lite"],
    fetchImpl,
    sleep: async () => {},
  });
  return { client, calls };
}
