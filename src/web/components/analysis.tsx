import { useEffect, useState } from "react";
import {
  type CallAnalysis,
  INTEREST,
  OBJECTION_CATEGORIES,
  PHASES,
  type Phase,
  PROGRAMS,
} from "../../shared/analysis";
import { capitalize, fmtDayShort } from "../../shared/format";
import { localDay } from "../../shared/time";
import { useCallAnalysis, useCallTranscript } from "../lib/api";
import { AppointmentNote, CallbackNote } from "./callback";
import { IconX } from "./icons";
import { PlayButton } from "./player";
import { Skeleton } from "./ui";

// Piezas del análisis de cada llamada con IA: la nota y el panel lateral con el detalle.

export const fmtScore = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/** Nota de 0 a 10. El color acompaña (bien ≥ 7,5 · flojo < 5), pero la cifra siempre se lee. */
export function ScoreChip({ nota, onClick }: { nota: number | null; onClick?: () => void }) {
  const level = nota === null ? "none" : nota >= 7.5 ? "good" : nota < 5 ? "low" : "mid";
  const label = nota === null ? "Sin conversación" : `Nota ${fmtScore(nota)} de 10`;
  const content = nota === null ? "—" : fmtScore(nota);
  return onClick ? (
    <button
      type="button"
      className={`score ${level}`}
      onClick={onClick}
      title={label}
      aria-label={`${label}: ver el análisis`}
    >
      {content}
    </button>
  ) : (
    <span className={`score ${level}`} title={label} role="img" aria-label={label}>
      {content}
    </span>
  );
}

function PhaseBars({ c }: { c: NonNullable<CallAnalysis["calificacion"]> }) {
  return (
    <div className="phase-bars">
      {(Object.keys(PHASES) as Phase[]).map((k) => (
        <div key={k} className="phase-row">
          <span>{PHASES[k]}</span>
          <span className="phase-track" aria-hidden="true">
            <i style={{ width: `${(c[k] / 10) * 100}%` }} />
          </span>
          <b className="num">{fmtScore(c[k])}</b>
        </div>
      ))}
    </div>
  );
}

const time = (iso: string) => iso.slice(11, 16);

/** El análisis completo de una llamada (lo que se ve en el panel lateral). */
export function AnalysisDetail({ a }: { a: CallAnalysis }) {
  const [raw, setRaw] = useState(false);
  const d = a.discurso_vendedor;
  return (
    <div className="analysis">
      <section>
        <AppointmentNote a={a} />
        <CallbackNote a={a} />
        <p className="analysis-summary">{a.resumen}</p>
        <div className="analysis-meta">
          <span className="chip">Interés: {INTEREST[a.interes_estudiante]}</span>
          {a.programas?.length ? (
            <span className="chip prog" title="Programas por los que pregunta en la llamada">
              Programa: {a.programas.map((x) => PROGRAMS[x]).join(", ")}
            </span>
          ) : null}
          {a.temas.map((t) => (
            <span key={t} className="chip topic">
              {t}
            </span>
          ))}
        </div>
      </section>

      {a.calificacion ? (
        <section>
          <h3>
            Calificación <ScoreChip nota={a.calificacion.nota} />
          </h3>
          <PhaseBars c={a.calificacion} />
          <p className="muted small">{a.calificacion.justificacion}</p>
        </section>
      ) : (
        <section>
          <h3>Calificación</h3>
          <p className="muted small">
            Sin conversación real (buzón, número equivocado o llamada cortada): no se puntúa.
          </p>
        </section>
      )}

      <section>
        <h3>Objeciones del estudiante · {a.objeciones.length}</h3>
        {a.objeciones.length === 0 ? (
          <p className="muted small">No planteó objeciones.</p>
        ) : (
          <ul className="objections">
            {a.objeciones.map((o, i) => (
              <li key={`${o.categoria}-${i}`}>
                <div className="objection-head">
                  <b>{OBJECTION_CATEGORIES[o.categoria]}</b>
                  <span className={`chip ${o.resuelta ? "ok" : "ko"}`}>
                    {o.resuelta ? "Resuelta" : "Sin resolver"}
                  </span>
                </div>
                <p>{o.detalle}</p>
                {o.cita ? <blockquote>«{o.cita}»</blockquote> : null}
                {o.respuesta_vendedor ? (
                  <p className="muted small">
                    <b>Respuesta:</b> {o.respuesta_vendedor}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3>Discurso del comercial</h3>
        <p>{d.resumen}</p>
        {d.argumentos.length ? (
          <div className="analysis-meta">
            {d.argumentos.map((x) => (
              <span key={x} className="chip">
                {x}
              </span>
            ))}
          </div>
        ) : null}
        <dl className="analysis-dl">
          <dt>Fases cubiertas</dt>
          <dd>{d.fases.length ? d.fases.map((f) => PHASES[f]).join(" · ") : "—"}</dd>
          <dt>Siguiente paso</dt>
          <dd>{d.siguiente_paso || "No se acordó ninguno"}</dd>
          {d.puntos_fuertes.length ? (
            <>
              <dt>Puntos fuertes</dt>
              <dd>
                <ul>
                  {d.puntos_fuertes.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </dd>
            </>
          ) : null}
          {d.a_mejorar.length ? (
            <>
              <dt>A mejorar</dt>
              <dd>
                <ul>
                  {d.a_mejorar.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </dd>
            </>
          ) : null}
        </dl>
      </section>

      <section>
        <div className="analysis-json-head">
          <h3>JSON</h3>
          <button type="button" className="btn" onClick={() => setRaw((r) => !r)} aria-expanded={raw}>
            {raw ? "Ocultar" : "Ver"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void navigator.clipboard?.writeText(JSON.stringify(a, null, 2))}
          >
            Copiar
          </button>
        </div>
        {raw ? <pre className="analysis-json">{JSON.stringify(a, null, 2)}</pre> : null}
        <p className="muted small">
          Analizada por {a.analisis.modelo} el {fmtDayShort(localDay(Date.parse(a.analisis.fecha)))}.
        </p>
      </section>
    </div>
  );
}

/** Panel lateral con el análisis de una llamada (se abre desde las tablas de llamadas). */
export function AnalysisDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const q = useCallAnalysis(id);
  useEffect(() => {
    if (id === null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [id, onClose]);
  if (id === null) return null;
  const a = q.data;
  return (
    <>
      <div className="drawer-back" onClick={onClose} aria-hidden="true" />
      <aside className="drawer wide" role="dialog" aria-modal="true" aria-label="Análisis de la llamada">
        <header>
          <div style={{ flex: 1 }}>
            <h2>{a ? `${a.llamada.comercial} · ${a.duracion.conversacion}` : "Análisis de la llamada"}</h2>
            <p>
              {a
                ? `${capitalize(fmtDayShort(a.llamada.fecha.slice(0, 10)))} · ${time(a.llamada.fecha)} · ${a.llamada.contacto ?? "sin número"} · ${a.llamada.nueva ? "nueva" : "seguimiento"}`
                : q.isError
                  ? "Esta llamada no tiene análisis"
                  : "Cargando…"}
            </p>
          </div>
          {a?.llamada.grabacion ? (
            <PlayButton
              track={{
                id: a.llamada.id,
                url: a.llamada.grabacion,
                title: `${a.llamada.comercial} · ${a.llamada.contacto ?? "sin número"}`,
                subtitle: `${capitalize(fmtDayShort(a.llamada.fecha.slice(0, 10)))} · ${time(a.llamada.fecha)} · ${a.duracion.conversacion}`,
              }}
              label="Escuchar la llamada"
            />
          ) : null}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <IconX />
          </button>
        </header>
        <div className="body">
          {a ? (
            <AnalysisDetail a={a} />
          ) : q.isError ? null : (
            <div style={{ padding: 20, display: "grid", gap: 10 }}>
              <Skeleton h={60} />
              <Skeleton h={120} />
              <Skeleton h={120} />
            </div>
          )}
          <TranscriptSection id={id} />
        </div>
      </aside>
    </>
  );
}

/** «[1:05] Comercial: hola» → partes. */
const LINE = /^\[(\d+:\d{2})\] (Comercial|Cliente): (.*)$/;

/** La transcripción que hace Ringover, plegada: se descarga al abrirla. */
function TranscriptSection({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const t = useCallTranscript(id, open);
  return (
    <details className="transcript" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Transcripción</summary>
      {!open ? null : t.isError ? (
        <p className="muted small">Esta llamada aún no tiene transcripción de Ringover.</p>
      ) : !t.data ? (
        <Skeleton h={80} />
      ) : (
        <ol className="transcript-lines">
          {t.data.texto.split("\n").map((line, i) => {
            const m = LINE.exec(line);
            if (!m) return <li key={i}>{line}</li>;
            return (
              <li key={i} className={m[2] === "Comercial" ? "agent" : "client"}>
                <span className="t num">{m[1]}</span>
                <b>{m[2]}</b>
                <span>{m[3]}</span>
              </li>
            );
          })}
        </ol>
      )}
    </details>
  );
}
