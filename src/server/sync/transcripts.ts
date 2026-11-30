import { type DB, getState, setState, tx } from "../db";
import { log } from "../log";
import type { RingoverClient } from "../ringover/client";
import { formatTranscript, RINGOVER_PREFIX } from "../transcripts";

// Trae las transcripciones que ya hace Ringover y las guarda junto a su llamada. Lee de la más
// reciente hacia atrás y para al llegar a lo ya visto (con 2 días de margen, por si una llamada
// tardó en sincronizarse). La primera vez llega hasta `backfillDays` atrás.

const DAY = 86_400_000;
const MAX_PAGES = 200;

export async function syncTranscripts(
  db: DB,
  client: Pick<RingoverClient, "transcriptionsPage">,
  o: { backfillDays: number; now?: () => number },
): Promise<{ saved: number; pages: number }> {
  const now = o.now ?? Date.now;
  const t0 = now();
  const last = Number(getState(db, "transcripts_synced_ms") ?? 0);
  const cutoff = last ? last - 2 * DAY : t0 - o.backfillDays * DAY;
  const findCall = db.prepare("SELECT cdr_id, direction FROM calls WHERE call_id = ?");
  const known = db.prepare("SELECT 1 FROM call_transcripts WHERE cdr_id = ? AND model LIKE 'ringover:%'");
  const save = db.prepare(
    "INSERT OR REPLACE INTO call_transcripts (cdr_id, text, model, cost_usd, created_ms) VALUES (?, ?, ?, 0, ?)",
  );
  let saved = 0;
  let pages = 0;
  for (let offset = 0; pages < MAX_PAGES; offset += 100) {
    const page = await client.transcriptionsPage(offset);
    pages++;
    let older = 0;
    tx(db, () => {
      for (const t of page) {
        const created = Date.parse(t.creation_date);
        if (created < cutoff) older++;
        if (t.transcription_status && t.transcription_status !== "DONE") continue;
        const call = findCall.get(t.call_id) as { cdr_id: number; direction: "in" | "out" } | undefined;
        if (!call || known.get(call.cdr_id)) continue;
        const text = formatTranscript(t.transcription_data?.speeches ?? [], call.direction);
        save.run(
          call.cdr_id,
          text,
          `${RINGOVER_PREFIX}${(t.provider ?? "ringover").toLowerCase()}`,
          created || t0,
        );
        saved++;
      }
    });
    if (page.length < 100 || older === page.length) break;
  }
  setState(db, "transcripts_synced_ms", t0);
  if (saved) log.info("transcripciones de Ringover guardadas", { saved, pages });
  return { saved, pages };
}
