import type { CallTranscript } from "../../shared/api";
import type { DB } from "../db";

/** La transcripción guardada de una llamada (de Ringover o, si no la hay, de la IA de audio). */
export function transcriptOf(db: DB, cdrId: number): CallTranscript | null {
  const r = db.prepare("SELECT text, model, created_ms FROM call_transcripts WHERE cdr_id = ?").get(cdrId) as
    | { text: string; model: string | null; created_ms: number }
    | undefined;
  if (!r) return null;
  return {
    id: cdrId,
    texto: r.text,
    origen: r.model?.startsWith("ringover:") ? "ringover" : "ia",
    fecha: new Date(r.created_ms).toISOString(),
  };
}
