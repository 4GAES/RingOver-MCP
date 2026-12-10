import { APPOINTMENT_TYPES, type CallAnalysis } from "../../shared/analysis";
import type { CallItem } from "../../shared/api";
import { fmtDayShort } from "../../shared/format";
import { localDay } from "../../shared/time";

// «Llámame en otro momento»: 🚨 si venció y nadie le ha vuelto a llamar, ⏰ si aún no toca.
// Y la cita agendada (📅): el comercial presentó el programa y quedaron en una próxima conversación con día.

export type Callback = NonNullable<CallItem["callback"]>;

const when = (ms: number) =>
  `${fmtDayShort(localDay(ms))}, ${new Date(ms).toLocaleTimeString("es-ES", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
  })}`;

/** Texto completo de una rellamada (aviso, lector de pantalla y panel del análisis). */
export function callbackText(cb: Callback): string {
  const asked = `Pidió que le llamaran ${cb.when ? `«${cb.when}»` : "en otro momento"}`;
  if (cb.state === "olvidada")
    return `Rellamada olvidada. ${asked}; vencía el ${when(cb.dueMs)} y nadie le ha vuelto a llamar.`;
  if (cb.state === "pendiente") return `${asked}: hay que llamarle antes del ${when(cb.dueMs)}.`;
  return `${asked} y ya se le volvió a llamar.`;
}

/** La rellamada de un análisis con la forma de la de una llamada (para el mismo aviso). */
export const callbackOf = (a: CallAnalysis): Callback | null =>
  a.rellamada?.estado && a.rellamada.vence
    ? { state: a.rellamada.estado, dueMs: Date.parse(a.rellamada.vence), when: a.rellamada.cuando || null }
    : null;

export function CallbackFlag({ callback }: { callback: CallItem["callback"] }) {
  if (!callback || callback.state === "hecha") return null;
  const label = callbackText(callback);
  return (
    <span className={`cb-flag ${callback.state}`} title={label} role="img" aria-label={label}>
      {callback.state === "olvidada" ? "🚨" : "⏰"}
    </span>
  );
}

/** Franja del panel del análisis: qué pidió y cómo va. */
export function CallbackNote({ a }: { a: CallAnalysis }) {
  const cb = callbackOf(a);
  if (!cb) return null;
  return (
    <p className={`cb-note ${cb.state}`}>
      <span aria-hidden="true">{cb.state === "olvidada" ? "🚨" : cb.state === "pendiente" ? "⏰" : "✓"}</span>
      {callbackText(cb)}
    </p>
  );
}

// ── Cita agendada ────────────────────────────────────────────────────────────

export type AppointmentInfo = NonNullable<CallItem["appointment"]>;

/** «jue 22 oct, 18:00», o solo el día si no se dijo hora. */
const whenAppointment = (ap: AppointmentInfo) => (ap.hasTime ? when(ap.ms) : fmtDayShort(localDay(ap.ms)));

export function appointmentText(ap: AppointmentInfo): string {
  const base = `Cita agendada: ${APPOINTMENT_TYPES[ap.type].toLowerCase()} el ${whenAppointment(ap)}`;
  return ap.detail ? `${base}. ${ap.detail}` : `${base}.`;
}

/** La cita de un análisis con la forma de la de una llamada. */
export const appointmentOf = (a: CallAnalysis): AppointmentInfo | null =>
  a.cita?.momento
    ? { ms: Date.parse(a.cita.momento), hasTime: !!a.cita.hora, type: a.cita.tipo, detail: a.cita.detalle }
    : null;

export function AppointmentFlag({ appointment }: { appointment: CallItem["appointment"] }) {
  if (!appointment) return null;
  const label = appointmentText(appointment);
  return (
    <span className="cb-flag cita" title={label} role="img" aria-label={label}>
      📅
    </span>
  );
}

/** Franja del panel del análisis: con quién y cuándo quedaron. */
export function AppointmentNote({ a }: { a: CallAnalysis }) {
  const ap = appointmentOf(a);
  if (!ap) return null;
  return (
    <p className="cb-note cita">
      <span aria-hidden="true">📅</span>
      {appointmentText(ap)}
    </p>
  );
}
