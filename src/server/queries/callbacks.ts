import { CALLBACK_GRACE_MS } from "../analysis/callback";

// «Llámame en otro momento»: cómo va cada rellamada pedida (la regla es una sola, en SQL,
// para que la lista, el filtro, el KPI, el análisis y el MCP den siempre lo mismo).

/** Hubo otra llamada al mismo número después: saliente (aunque no conteste) o entrante contestada. */
export function laterCallSql(c: string): string {
  return `EXISTS (SELECT 1 FROM calls n WHERE n.contact_key = ${c}.contact_key AND n.internal = 0
    AND n.start_ms > ${c}.start_ms AND (n.direction = 'out' OR n.is_answered = 1))`;
}

/** Cuándo vence la rellamada pedida en la llamada `c` (NULL si no la pidió o no está analizada). */
export const callbackDueSql = (c: string) =>
  `(SELECT ca.callback_due_ms FROM call_analyses ca WHERE ca.cdr_id = ${c}.cdr_id AND ca.status = 'ok')`;

/**
 * 'hecha' si alguien le volvió a llamar; 'olvidada' (🚨) si venció (con 2 h de margen) y nadie
 * le llamó; 'pendiente' si aún no toca; NULL si no pidió rellamada.
 */
export function callbackStateSql(c: string, now: number, due = callbackDueSql(c)): string {
  return `CASE WHEN ${c}.contact_key IS NULL OR ${due} IS NULL THEN NULL
    WHEN ${laterCallSql(c)} THEN 'hecha'
    WHEN ${due} + ${CALLBACK_GRACE_MS} < ${Math.floor(now)} THEN 'olvidada'
    ELSE 'pendiente' END`;
}
