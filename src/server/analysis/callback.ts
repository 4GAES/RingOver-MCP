import type { Appointment, CallbackRequest } from "../../shared/analysis";
import { addDays, localDay, localSecondOfDay, localToUtc, weekday } from "../../shared/time";

// «Llámame en otro momento»: cuándo vence la rellamada que pidió el estudiante.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Sin día ni hora concretos, se espera que se le llame en un día. */
export const CALLBACK_DEFAULT_MS = DAY;
/** Margen tras el momento pedido antes de dar la rellamada por olvidada. */
export const CALLBACK_GRACE_MS = 2 * HOUR;
/** Si solo dijo el día, se le puede llamar hasta las 19:00 de ese día. */
const END_OF_DAY_H = 19;
/** Tope por si la IA da una fecha absurda («en febrero» sí cabe; el año que viene, no). */
const MAX_DAYS = 183;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Momento (ms) en que vence la rellamada; null si no la pidió. */
export function callbackDueMs(startMs: number, r: CallbackRequest | undefined | null): number | null {
  if (!r?.pedida) return null;
  const fecha = DATE_RE.test(r.fecha) ? r.fecha : null;
  const t = TIME_RE.exec(r.hora.trim());
  const at = (day: string, h: number, m: number) => localToUtc(day, h * 3600 + m * 60);
  let due: number;
  if (fecha && t) due = at(fecha, Number(t[1]), Number(t[2]));
  else if (fecha) due = at(fecha, END_OF_DAY_H, 0);
  else if (t) {
    const day = localDay(startMs);
    due = at(day, Number(t[1]), Number(t[2]));
    if (due <= startMs) due += DAY;
  } else due = startMs + CALLBACK_DEFAULT_MS;
  // Fechas imposibles (antes de la llamada o a meses vista): se usa el plazo por defecto o un tope.
  if (!Number.isFinite(due) || due <= startMs) due = startMs + CALLBACK_DEFAULT_MS;
  // Si no dijo el día y cae en fin de semana, toca el lunes a la misma hora.
  if (!fecha) due = skipWeekend(due);
  return Math.min(due, startMs + MAX_DAYS * DAY);
}

function skipWeekend(ms: number): number {
  const day = localDay(ms);
  const wd = weekday(day); // 0 = lunes … 5 = sábado, 6 = domingo
  if (wd < 5) return ms;
  return localToUtc(addDays(day, 7 - wd), localSecondOfDay(ms));
}

/**
 * Momento (ms) de la cita agendada: el día a la hora acordada, o a las 00:00 de ese día si no se
 * dijo hora. null si no hay cita o si el día no cuadra (antes de la llamada o a más de 6 meses).
 */
export function appointmentMs(startMs: number, c: Appointment | undefined | null): number | null {
  if (!c?.agendada || !DATE_RE.test(c.fecha)) return null;
  const t = TIME_RE.exec(c.hora.trim());
  const ms = localToUtc(c.fecha, t ? Number(t[1]) * 3600 + Number(t[2]) * 60 : 0);
  if (!Number.isFinite(ms) || c.fecha < localDay(startMs) || ms > startMs + MAX_DAYS * DAY) return null;
  if (t && ms <= startMs) return null;
  return ms;
}
