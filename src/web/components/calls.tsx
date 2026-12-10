import { useEffect, useState } from "react";
import type { CallItem, NumberHistory } from "../../shared/api";
import { capitalize, fmtDayShort, fmtDuration, fmtPhone } from "../../shared/format";
import { LARGA_S } from "../../shared/metrics";
import { localDay } from "../../shared/time";
import { useNumber } from "../lib/api";
import { AnalysisDrawer, ScoreChip } from "./analysis";
import { AppointmentFlag, CallbackFlag } from "./callback";
import {
  IconDown,
  IconPhoneIn,
  IconPhoneMissed,
  IconPhoneOut,
  IconSort,
  IconTrophy,
  IconUp,
  IconX,
} from "./icons";
import { PlayButton, type Track, usePlayer } from "./player";
import { Empty, Skeleton } from "./ui";

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });

/** Lo que muestra la barra del reproductor para una llamada. */
export function trackOf(c: CallItem): Track {
  const day = localDay(c.startMs);
  return {
    id: c.id,
    url: c.record as string,
    title: `${c.agent?.name ?? "Sin asignar"} · ${fmtPhone(c.number).pretty}`,
    subtitle: `${capitalize(fmtDayShort(day))} · ${time(c.startMs)} · ${c.answered ? fmtDuration(c.talk) : "sin conversación"}`,
  };
}

const STATES: Record<string, string> = {
  ANSWERED: "Contestada",
  CANCELLED: "Cancelada",
  FAILED: "Fallida",
  MISSED: "Perdida",
  UNANSWERED: "Sin respuesta",
  VOICEMAIL: "Buzón de voz",
  QUEUE_TIMEOUT: "Tiempo de cola agotado",
  BLIND_TRANSFERED: "Transferida",
};

export function DirIcon({ c }: { c: Pick<CallItem, "direction" | "answered"> }) {
  const missed = c.direction === "in" && !c.answered;
  return (
    <span
      className={`dir${missed ? " missed" : ""}`}
      title={missed ? "Entrante perdida" : c.direction === "in" ? "Entrante" : "Saliente"}
    >
      {missed ? <IconPhoneMissed /> : c.direction === "in" ? <IconPhoneIn /> : <IconPhoneOut />}
    </span>
  );
}

export function TypeChip({ isNew }: { isNew: boolean }) {
  return (
    <span className="chip">
      <i style={{ background: isNew ? "var(--nueva)" : "var(--antigua)" }} />
      {isNew ? "Nueva" : "Antigua"}
    </span>
  );
}

export type CallsOrder = "fecha" | "fecha_asc" | "fuente";

/** La fuente del lead (Google Ads, Meta…) con su campaña al pasar el ratón. */
export function SourceChip({ source }: { source: CallItem["source"] }) {
  if (!source)
    return (
      <span className="muted" title="Este número no está en el CRM">
        —
      </span>
    );
  return (
    <span
      className={`chip src src-${source.key}`}
      title={source.campaign ? `Campaña: ${source.campaign}` : undefined}
    >
      {source.label}
    </span>
  );
}

/** La fuente y, debajo, su campaña (o su origen, si no es de pago). */
export function SourceCell({ source }: { source: CallItem["source"] }) {
  return (
    <span className="src-stack">
      <SourceChip source={source} />
      {source?.campaign ? (
        <span className="src-camp" title={source.campaign}>
          {source.campaign}
        </span>
      ) : null}
    </span>
  );
}

/** Copa en las llamadas a quien acabó comprando (deal ganado en el CRM), hasta el día de la venta. */
export function SaleCup({ sale }: { sale: CallItem["sale"] }) {
  if (!sale) return null;
  const day = capitalize(fmtDayShort(localDay(sale.wonMs)));
  const price = sale.price
    ? ` · ${sale.price.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}`
    : "";
  const label = `Vendida: compró el ${day}${price}`;
  return (
    <span className="sale-cup" title={label} role="img" aria-label={label}>
      <IconTrophy />
    </span>
  );
}

export function CallsTable({
  items,
  showAgent = true,
  onNumber,
  orden,
  onOrden,
}: {
  items: CallItem[];
  showAgent?: boolean;
  onNumber: (n: string) => void;
  /** Si se pasa, las columnas Fecha y Fuente se pueden ordenar. */
  orden?: CallsOrder;
  onOrden?: (o: CallsOrder) => void;
}) {
  const [analysis, setAnalysis] = useState<number | null>(null);
  const player = usePlayer();
  if (items.length === 0) return <Empty title="No hay llamadas con estos filtros" />;
  const today = localDay(Date.now());
  const head = (label: string, kind: "fecha" | "fuente") => {
    if (!onOrden) return <th>{label}</th>;
    const active = kind === "fecha" ? orden !== "fuente" : orden === "fuente";
    const asc = kind === "fuente" || orden === "fecha_asc";
    return (
      <th aria-sort={active ? (asc ? "ascending" : "descending") : "none"} className="sortable-left">
        <button
          type="button"
          onClick={() =>
            onOrden(
              kind === "fuente"
                ? orden === "fuente"
                  ? "fecha"
                  : "fuente"
                : orden === "fecha" || !orden
                  ? "fecha_asc"
                  : "fecha",
            )
          }
          title={kind === "fecha" ? "Ordenar por fecha" : "Ordenar por fuente del lead"}
        >
          {label} {active ? asc ? <IconUp /> : <IconDown /> : <IconSort />}
        </button>
      </th>
    );
  };
  return (
    <div className="table-scroll">
      <AnalysisDrawer id={analysis} onClose={() => setAnalysis(null)} />
      <table className="data calls">
        <thead>
          <tr>
            {head("Fecha", "fecha")}
            {showAgent ? <th>Comercial</th> : null}
            <th>Contacto</th>
            {head("Fuente", "fuente")}
            <th>Tipo</th>
            <th>Resultado</th>
            <th className="r">Conversación</th>
            <th className="c" title="Nota del análisis con IA">
              Nota IA
            </th>
            <th className="r" aria-label="Grabación" />
          </tr>
        </thead>
        <tbody>
          {items.map((c) => {
            const ph = fmtPhone(c.number);
            const day = localDay(c.startMs);
            return (
              <tr key={c.id} className={player.track?.id === c.id ? "is-playing" : undefined}>
                <td>
                  <span className="num">{time(c.startMs)}</span>
                  {day !== today ? <span className="muted"> · {fmtDayShort(day)}</span> : null}
                </td>
                {showAgent ? <td>{c.agent?.name ?? "—"}</td> : null}
                <td>
                  <span className="contact">
                    <DirIcon c={c} />
                    <span className="flag" aria-hidden="true">
                      {ph.flag}
                    </span>
                    {c.number ? (
                      <button
                        type="button"
                        onClick={() => onNumber(c.number as string)}
                        aria-label={`${ph.pretty}: ver todas las llamadas con este número`}
                      >
                        {ph.pretty}
                      </button>
                    ) : (
                      <span className="muted">{ph.pretty}</span>
                    )}
                    {c.contactName ? <span className="muted">{c.contactName}</span> : null}
                  </span>
                </td>
                <td>
                  <SourceCell source={c.source} />
                </td>
                <td>
                  <TypeChip isNew={c.isNew} />
                </td>
                <td className={c.answered ? undefined : "muted"}>
                  {STATES[c.state ?? ""] ?? capitalize((c.state ?? "—").toLowerCase())}
                  <SaleCup sale={c.sale} />
                  <CallbackFlag callback={c.callback} />
                  <AppointmentFlag appointment={c.appointment} />
                </td>
                <td className="r num">
                  {c.answered ? (
                    c.talk >= LARGA_S ? (
                      <span className="chip long">{fmtDuration(c.talk)}</span>
                    ) : (
                      fmtDuration(c.talk)
                    )
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td className="c">
                  {c.analysis ? <ScoreChip nota={c.analysis.nota} onClick={() => setAnalysis(c.id)} /> : null}
                </td>
                <td className="r">{c.record ? <PlayButton track={trackOf(c)} /> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const STATUS: Record<string, string> = { won: "Ganado", lost: "Perdido", open: "Abierto" };
const COURSES: Record<string, string> = {
  fs: "Full Stack",
  ai: "IA",
  cs: "Ciberseguridad",
  ds: "Data Science",
};

/** El lead en el CRM: de dónde vino y cómo acabó. */
function LeadCard({ lead }: { lead: NumberHistory["lead"] }) {
  if (!lead) return <p className="lead-card muted">Este número no está en el CRM (hoja S2L).</p>;
  const status = lead.status ? (STATUS[lead.status] ?? lead.status) : null;
  return (
    <section className="lead-card" aria-label="El lead en el CRM">
      <div className="lead-head">
        <SourceChip source={lead.source} />
        {status ? (
          <span className={`chip ${lead.status === "won" ? "ok" : lead.status === "lost" ? "ko" : ""}`}>
            {status}
          </span>
        ) : null}
        {lead.deals > 1 ? <span className="muted small">{lead.deals} deals</span> : null}
      </div>
      <dl>
        {lead.source?.campaign ? (
          <>
            <dt>Campaña</dt>
            <dd>{lead.source.campaign}</dd>
          </>
        ) : null}
        {lead.source?.crm ? (
          <>
            <dt title="utm_source / utm_medium, tal cual en el CRM">En el CRM</dt>
            <dd>{lead.source.crm}</dd>
          </>
        ) : null}
        {lead.course ? (
          <>
            <dt>Curso</dt>
            <dd>{COURSES[lead.course] ?? lead.course}</dd>
          </>
        ) : null}
        {lead.createdMs ? (
          <>
            <dt>Entró</dt>
            <dd>
              {capitalize(fmtDayShort(localDay(lead.createdMs)))} · {time(lead.createdMs)}
            </dd>
          </>
        ) : null}
        {lead.stage ? (
          <>
            <dt>Etapa</dt>
            <dd>{lead.stage}</dd>
          </>
        ) : null}
        {lead.offer || lead.offerMs ? (
          <>
            <dt>Oferta</dt>
            <dd>{lead.offer ? lead.offer.replaceAll("_", " ").toLowerCase() : "sí"}</dd>
          </>
        ) : null}
        {lead.lostReason ? (
          <>
            <dt>Motivo de pérdida</dt>
            <dd>{lead.lostReason}</dd>
          </>
        ) : null}
        {lead.price && lead.status === "won" ? (
          <>
            <dt>Precio</dt>
            <dd>
              {lead.price.toLocaleString("es-ES", {
                style: "currency",
                currency: "EUR",
                maximumFractionDigits: 0,
              })}
            </dd>
          </>
        ) : null}
      </dl>
    </section>
  );
}

/** Panel lateral con todo lo hablado con un número. */
export function NumberDrawer({ number, onClose }: { number: string | null; onClose: () => void }) {
  const q = useNumber(number);
  useEffect(() => {
    if (!number) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [number, onClose]);
  if (!number) return null;
  const ph = fmtPhone(number);
  const h = q.data;
  return (
    <>
      <div className="drawer-back" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`Historial de ${ph.pretty}`}>
        <header>
          <div style={{ flex: 1 }}>
            <h2>
              {ph.flag} {ph.pretty}
            </h2>
            <p>
              {h
                ? `${h.calls.length} llamada${h.calls.length === 1 ? "" : "s"} · ${
                    h.firstTalkMs
                      ? `primera conversación el ${fmtDayShort(localDay(h.firstTalkMs))} a las ${time(h.firstTalkMs)}`
                      : "nunca ha contestado"
                  }`
                : "Cargando…"}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <IconX />
          </button>
        </header>
        <div className="body">
          {h ? <LeadCard lead={h.lead} /> : null}
          {q.isLoading ? (
            <div style={{ padding: 20, display: "grid", gap: 10 }}>
              <Skeleton h={40} />
              <Skeleton h={40} />
              <Skeleton h={40} />
            </div>
          ) : (
            h?.calls.map((c) => (
              <div key={c.id} className="hist-row">
                <DirIcon c={c} />
                <div>
                  <div className="when">
                    {capitalize(fmtDayShort(localDay(c.startMs)))} · {time(c.startMs)}
                  </div>
                  <div className="sub">
                    {c.agent?.name ?? "—"} ·{" "}
                    {c.answered ? fmtDuration(c.talk) : (STATES[c.state ?? ""] ?? "Sin respuesta")}
                  </div>
                </div>
                <span className="hist-tags">
                  <CallbackFlag callback={c.callback} />
                  <AppointmentFlag appointment={c.appointment} />
                  <TypeChip isNew={c.isNew} />
                </span>
                {c.record && c.answered ? <PlayButton track={trackOf(c)} /> : null}
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}
