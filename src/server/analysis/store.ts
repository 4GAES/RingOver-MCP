import type { CallAnalysis } from "../../shared/analysis";
import type { DB } from "../db";

// Guardado de los análisis y del catálogo de temas normalizados.

/** «  Financiaciones.» → { label: "financiaciones", slug: "financiacion" } */
export function normalizeTopic(raw: string): { slug: string; label: string } | null {
  const label = raw
    .trim()
    .replace(/^[\s"'“”«»\-–—•·.,;:¿?¡!()]+|[\s"'“”«»\-–—•·.,;:¿?¡!()]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .slice(0, 60);
  if (label.length < 2) return null;
  const slug = label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9ñ ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    // Singular y plural cuentan como el mismo tema.
    .map((w) =>
      w.length > 4 && /[^aeiou]es$/.test(w)
        ? w.slice(0, -2)
        : w.length > 3 && w.endsWith("s")
          ? w.slice(0, -1)
          : w,
    )
    .join(" ");
  return slug ? { slug, label } : null;
}

/** Los temas más usados, para pedirle a la IA que los reutilice. */
export function topicCatalog(db: DB, limit = 60): string[] {
  return (
    db.prepare("SELECT label FROM topics ORDER BY uses DESC, label LIMIT ?").all(limit) as { label: string }[]
  ).map((r) => r.label);
}

/** Pasa los temas de la IA al catálogo: reutiliza la etiqueta existente si es el mismo tema. */
export function canonicalTopics(db: DB, raw: string[], now: number): { slug: string; label: string }[] {
  const out = new Map<string, string>();
  for (const t of raw) {
    const n = normalizeTopic(t);
    if (!n || out.has(n.slug)) continue;
    const known = db.prepare("SELECT label FROM topics WHERE slug = ?").get(n.slug) as
      | { label: string }
      | undefined;
    if (!known)
      db.prepare("INSERT INTO topics (slug, label, uses, created_ms) VALUES (?, ?, 0, ?)").run(
        n.slug,
        n.label,
        now,
      );
    out.set(n.slug, known?.label ?? n.label);
  }
  return [...out].map(([slug, label]) => ({ slug, label }));
}

export function saveAnalysis(
  db: DB,
  a: CallAnalysis,
  topics: { slug: string }[],
  meta: { audioS: number | null; costUsd: number | null },
  now: number,
) {
  const id = a.llamada.id;
  db.exec("BEGIN");
  try {
    // Si se reanaliza, los temas anteriores dejan de contar.
    db.prepare(
      "UPDATE topics SET uses = uses - 1 WHERE slug IN (SELECT slug FROM call_topics WHERE cdr_id = ?)",
    ).run(id);
    db.prepare("DELETE FROM call_topics WHERE cdr_id = ?").run(id);
    db.prepare("DELETE FROM call_objections WHERE cdr_id = ?").run(id);
    for (const t of topics) {
      db.prepare("INSERT OR IGNORE INTO call_topics (cdr_id, slug) VALUES (?, ?)").run(id, t.slug);
      db.prepare("UPDATE topics SET uses = uses + 1 WHERE slug = ?").run(t.slug);
    }
    a.objeciones.forEach((o, i) => {
      db.prepare(
        "INSERT INTO call_objections (cdr_id, idx, categoria, resuelta, cita) VALUES (?, ?, ?, ?, ?)",
      ).run(id, i, o.categoria, o.resuelta ? 1 : 0, o.cita || o.detalle || null);
    });
    db.prepare(
      `INSERT INTO call_analyses (cdr_id, status, attempts, data, nota, conversacion_real, model, cost_usd, audio_s, error, created_ms, updated_ms, callback_due_ms, schema_v, cita_ms, retry_fails, retry_ms)
       VALUES (?, 'ok', COALESCE((SELECT attempts FROM call_analyses WHERE cdr_id = ?), 0) + 1, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, NULL)
       ON CONFLICT(cdr_id) DO UPDATE SET status = 'ok', attempts = excluded.attempts, data = excluded.data,
         nota = excluded.nota, conversacion_real = excluded.conversacion_real, model = excluded.model,
         cost_usd = COALESCE(call_analyses.cost_usd, 0) + COALESCE(excluded.cost_usd, 0),
         audio_s = excluded.audio_s, error = NULL, updated_ms = excluded.updated_ms,
         callback_due_ms = excluded.callback_due_ms, schema_v = excluded.schema_v,
         cita_ms = excluded.cita_ms, retry_fails = 0, retry_ms = NULL`,
    ).run(
      id,
      id,
      JSON.stringify(a),
      a.calificacion?.nota ?? null,
      a.conversacion_real ? 1 : 0,
      a.analisis.modelo,
      meta.costUsd,
      meta.audioS,
      now,
      now,
      a.rellamada?.pedida && a.rellamada.vence ? Date.parse(a.rellamada.vence) : null,
      a.version,
      a.cita?.momento ? Date.parse(a.cita.momento) : null,
    );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/**
 * Fallo de una llamada: se reintenta más tarde (hasta 3 veces) salvo que no haya audio.
 * Si ya tenía un análisis bueno (se estaba reanalizando), se conserva tal cual: solo se apunta el
 * fallo para reintentarlo pasada media hora, como mucho 3 veces.
 */
export function saveFailure(
  db: DB,
  id: number,
  status: "error" | "sin_audio",
  error: string,
  costUsd: number | null,
  now: number,
) {
  db.prepare(
    `INSERT INTO call_analyses (cdr_id, status, attempts, error, cost_usd, created_ms, updated_ms)
     VALUES (?, ?, 1, ?, ?, ?, ?)
     ON CONFLICT(cdr_id) DO UPDATE SET
       status = CASE WHEN call_analyses.status = 'ok' THEN 'ok' ELSE excluded.status END,
       attempts = CASE WHEN call_analyses.status = 'ok' THEN call_analyses.attempts ELSE call_analyses.attempts + 1 END,
       retry_fails = CASE WHEN call_analyses.status = 'ok' THEN call_analyses.retry_fails + 1 ELSE call_analyses.retry_fails END,
       retry_ms = CASE WHEN call_analyses.status = 'ok' THEN excluded.updated_ms ELSE call_analyses.retry_ms END,
       error = excluded.error, cost_usd = COALESCE(call_analyses.cost_usd, 0) + COALESCE(excluded.cost_usd, 0),
       updated_ms = CASE WHEN call_analyses.status = 'ok' THEN call_analyses.updated_ms ELSE excluded.updated_ms END`,
  ).run(id, status, error.slice(0, 500), costUsd, now, now);
}
