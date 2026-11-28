import { useState } from "react";
import { type CallAnalysis, INTEREST, OBJECTION_CATEGORIES, PHASES, type Phase } from "../../shared/analysis";
import { fmtDayShort, fmtInt } from "../../shared/format";
import { localDay } from "../../shared/time";
import { AnalysisDrawer, fmtScore, ScoreChip } from "../components/analysis";
import { SaleCup } from "../components/calls";
import { IconAlert, IconDown, IconSort, IconUp, IconX } from "../components/icons";
import { PeriodBar } from "../components/period-bar";
import { PlayButton } from "../components/player";
import { Empty, Skeleton } from "../components/ui";
import { useAnalysisList, useAnalysisSummary } from "../lib/api";
import { usePeriod } from "../lib/period";
import { setParams, useLocation } from "../lib/router";
import { useSelection } from "../lib/selection";

// Análisis de cada llamada con IA: objeciones, discurso, nota y temas, del día o de un periodo.

const NOTA: Record<string, [number, number, string]> = {
  alta: [7.5, 10, "Nota alta (7,5 o más)"],
  media: [5, 7.49, "Nota media (5 a 7,4)"],
  baja: [0, 4.99, "Nota baja (menos de 5)"],
};

export function AnalysisPage() {
  const p = usePeriod();
  const sel = useSelection();
  const { search } = useLocation();
  const nota = NOTA[search.get("nota") ?? ""];
  const tema = search.get("tema");
  const objecion = search.get("objecion");
  const q = {
    from: p.from,
    to: p.to,
    comerciales: sel.key,
    nota_min: nota?.[0] ?? null,
    nota_max: nota?.[1] ?? null,
    tema,
    objecion,
  };
  const list = useAnalysisList(q, p.today);
  const sum = useAnalysisSummary(p.from, p.to, sel.key, p.today);
  const [open, setOpen] = useState<number | null>(null);
  const s = sum.data;
  const st = s?.estado;
  const l = list.data;
  const download = `/api/analisis?${new URLSearchParams(
    Object.entries({ ...q, descargar: "1" }).filter(([, v]) => v !== null && v !== "") as [string, string][],
  )}`;

  return (
    <>
      <PeriodBar picker />

      {st && !st.enabled ? (
        <div className="notice warn">
          <IconAlert />
          El análisis con IA está desactivado: falta la clave de OpenRouter en el servidor. En cuanto esté, se
          analizarán solas todas las llamadas contestadas, leyendo la transcripción que hace Ringover.
        </div>
      ) : l && l.pendientes > 0 ? (
        <div className="notice">
          <IconAlert />
          {fmtInt(l.analizadas)} de {fmtInt(l.elegibles)} llamadas analizadas. Las demás se procesan solas
          unos minutos después de terminar.
        </div>
      ) : null}

      {!s ? (
        <Skeleton h={110} />
      ) : (
        <div className="ana-stats">
          <Stat
            label="Llamadas analizadas"
            value={fmtInt(s.analizadas)}
            sub={`${fmtInt(s.con_conversacion)} con conversación real`}
          />
          <Stat
            label="Nota media"
            value={s.nota_media === null ? "—" : fmtScore(s.nota_media)}
            sub="de 0 a 10, solo con conversación"
          />
          <Stat
            label="Objeción más frecuente"
            value={s.objeciones[0]?.nombre ?? "—"}
            sub={
              s.objeciones[0]
                ? `${fmtInt(s.objeciones[0].veces)} veces · ${fmtInt(s.objeciones[0].resueltas)} resueltas`
                : "ninguna en este periodo"
            }
          />
          <Stat
            label="Interés alto"
            value={
              s.analizadas ? `${Math.round((s.interes.alto / Math.max(1, s.con_conversacion)) * 100)} %` : "—"
            }
            sub={`${fmtInt(s.interes.alto)} alto · ${fmtInt(s.interes.medio)} medio · ${fmtInt(s.interes.bajo)} bajo`}
          />
        </div>
      )}

      {s && s.analizadas > 0 ? (
        <>
          <div className="grid-2">
            <div className="card">
              <div className="card-head">
                <h2>Objeciones más frecuentes</h2>
                <span className="hint">Toca una para ver sus llamadas</span>
              </div>
              <div className="card-body">
                {s.objeciones.length === 0 ? (
                  <p className="muted small">Ningún estudiante planteó objeciones en este periodo.</p>
                ) : (
                  <ul className="bar-list">
                    {s.objeciones.slice(0, 8).map((o) => (
                      <li key={o.categoria}>
                        <button
                          type="button"
                          aria-pressed={objecion === o.categoria}
                          onClick={() =>
                            setParams({ objecion: objecion === o.categoria ? null : o.categoria })
                          }
                        >
                          <span className="bar-label">{o.nombre}</span>
                          <span className="bar-track" aria-hidden="true">
                            <i style={{ width: `${(o.veces / (s.objeciones[0]?.veces ?? 1)) * 100}%` }} />
                            <i
                              className="solved"
                              style={{ width: `${(o.resueltas / (s.objeciones[0]?.veces ?? 1)) * 100}%` }}
                            />
                          </span>
                          <span className="bar-value num">
                            {fmtInt(o.veces)}{" "}
                            <span className="muted">
                              · {Math.round((o.resueltas / o.veces) * 100)} % resueltas
                            </span>
                          </span>
                        </button>
                        {o.ejemplos[0] ? <p className="bar-example">«{o.ejemplos[0]}»</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Temas de los que se habla</h2>
                <span className="hint">Normalizados entre llamadas</span>
              </div>
              <div className="card-body">
                {s.temas.length === 0 ? (
                  <p className="muted small">Sin temas todavía.</p>
                ) : (
                  <div className="topic-cloud">
                    {s.temas.map((t) => (
                      <button
                        key={t.tema}
                        type="button"
                        className="chip topic"
                        aria-pressed={tema === t.tema}
                        onClick={() => setParams({ tema: tema === t.tema ? null : t.tema })}
                      >
                        {t.tema} <span className="num">{t.llamadas}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-head">
                <h2>Nota media por fase</h2>
                <span className="hint">Dónde se gana y dónde se pierde la venta</span>
              </div>
              <div className="card-body">
                <div className="phase-bars">
                  {(Object.keys(PHASES) as Phase[]).map((k) => (
                    <div key={k} className="phase-row">
                      <span>{PHASES[k]}</span>
                      <span className="phase-track" aria-hidden="true">
                        <i style={{ width: `${((s.notas_por_fase[k] ?? 0) / 10) * 100}%` }} />
                      </span>
                      <b className="num">{fmtScore(s.notas_por_fase[k])}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Nota por comercial</h2>
              </div>
              <div className="card-body">
                <div className="phase-bars">
                  {s.por_comercial.map((a) => (
                    <div key={a.comercial} className="phase-row">
                      <span>
                        {a.comercial} <span className="muted">· {fmtInt(a.llamadas)}</span>
                      </span>
                      <span className="phase-track" aria-hidden="true">
                        <i style={{ width: `${((a.nota_media ?? 0) / 10) * 100}%` }} />
                      </span>
                      <b className="num">{fmtScore(a.nota_media)}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}

      <div className="section-title">
        <h2>Llamadas analizadas</h2>
        <span className="hint">Toca una para ver su análisis completo</span>
        <a className="btn" href={download} style={{ marginLeft: "auto" }} download>
          Descargar JSON
        </a>
      </div>
      <div className="card">
        <div className="filters">
          <select
            className="select"
            aria-label="Nota"
            value={search.get("nota") ?? ""}
            onChange={(e) => setParams({ nota: e.target.value || null })}
          >
            <option value="">Cualquier nota</option>
            {Object.entries(NOTA).map(([k, v]) => (
              <option key={k} value={k}>
                {v[2]}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Objeción"
            value={objecion ?? ""}
            onChange={(e) => setParams({ objecion: e.target.value || null })}
          >
            <option value="">Cualquier objeción</option>
            {Object.entries(OBJECTION_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {tema ? (
            <button type="button" className="chip topic active" onClick={() => setParams({ tema: null })}>
              Tema: {tema} <IconX />
            </button>
          ) : null}
          <span className="count num">
            {l ? `${fmtInt(l.llamadas.length)} llamada${l.llamadas.length === 1 ? "" : "s"}` : ""}
          </span>
        </div>
        {!l ? (
          <div style={{ padding: 20, display: "grid", gap: 12 }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h={22} />
            ))}
          </div>
        ) : l.llamadas.length === 0 ? (
          <Empty
            title={
              l.elegibles
                ? "Ninguna llamada analizada con estos filtros"
                : "No hay llamadas contestadas con transcripción en este periodo"
            }
          />
        ) : (
          <div className={`table-scroll loading-frame${list.isPlaceholderData ? " stale" : ""}`}>
            <AnalysisTable rows={l.llamadas} multiDay={p.from !== p.to} onOpen={setOpen} />
          </div>
        )}
      </div>
      <AnalysisDrawer id={open} onClose={() => setOpen(null)} />
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card stat">
      <span className="stat-label">{label}</span>
      <b className="stat-value">{value}</b>
      <span className="stat-sub">{sub}</span>
    </div>
  );
}

type SortKey = "fecha" | "fuente" | "nota" | "duracion";

function AnalysisTable({
  rows,
  multiDay,
  onOpen,
}: {
  rows: CallAnalysis[];
  multiDay: boolean;
  onOpen: (id: number) => void;
}) {
  // Orden en el navegador: la lista del periodo ya está entera aquí.
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "fecha", dir: -1 });
  const value = (a: CallAnalysis): number | string => {
    if (sort.key === "fecha") return a.llamada.fecha;
    if (sort.key === "fuente") return a.llamada.fuente?.nombre ?? "\uffff"; // sin fuente, al final
    if (sort.key === "nota") return a.calificacion?.nota ?? -1;
    return a.duracion.conversacion_s;
  };
  const sorted = [...rows].sort((x, y) => {
    const a = value(x);
    const b = value(y);
    const c =
      typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es");
    return c * sort.dir || y.llamada.fecha.localeCompare(x.llamada.fecha);
  });
  const head = (label: string, key: SortKey, className?: string, firstDir: 1 | -1 = -1) => (
    <th
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        onClick={() =>
          setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: firstDir }))
        }
      >
        {label} {sort.key === key ? sort.dir === 1 ? <IconUp /> : <IconDown /> : <IconSort />}
      </button>
    </th>
  );
  return (
    <table className="data ana-table">
      <thead>
        <tr>
          {head("Fecha", "fecha")}
          <th>Comercial</th>
          {head("Fuente", "fuente", undefined, 1)}
          {head("Conversación", "duracion", "r")}
          {head("Nota", "nota", "c")}
          <th>Interés</th>
          <th>Objeciones</th>
          <th>Temas</th>
          <th className="r" aria-label="Grabación" />
        </tr>
      </thead>
      <tbody>
        {sorted.map((a) => (
          <tr key={a.llamada.id} onClick={() => onOpen(a.llamada.id)} className="clickable">
            <td>
              <button type="button" className="link" onClick={() => onOpen(a.llamada.id)}>
                <span className="num">{a.llamada.fecha.slice(11, 16)}</span>
              </button>
              {multiDay ? (
                <span className="muted"> · {fmtDayShort(localDay(Date.parse(a.llamada.fecha)))}</span>
              ) : null}
            </td>
            <td>{a.llamada.comercial}</td>
            <td>
              {a.llamada.fuente ? (
                <span className="src-stack">
                  <span className={`chip src src-${a.llamada.fuente.clave}`}>{a.llamada.fuente.nombre}</span>
                  {a.llamada.fuente.campana ? (
                    <span className="src-camp" title={a.llamada.fuente.campana}>
                      {a.llamada.fuente.campana}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="muted">—</span>
              )}
            </td>
            <td className="r num">{a.duracion.conversacion}</td>
            <td className="c">
              <ScoreChip nota={a.calificacion?.nota ?? null} />
            </td>
            <td>
              {INTEREST[a.interes_estudiante]}
              <SaleCup
                sale={
                  a.llamada.venta
                    ? { wonMs: Date.parse(a.llamada.venta.fecha), price: a.llamada.venta.importe_eur }
                    : null
                }
              />
            </td>
            <td>
              {a.objeciones.length === 0 ? (
                <span className="muted">—</span>
              ) : (
                <span className="chips">
                  {a.objeciones.slice(0, 2).map((o, i) => (
                    <span key={`${o.categoria}-${i}`} className={`chip ${o.resuelta ? "ok" : "ko"}`}>
                      {OBJECTION_CATEGORIES[o.categoria]}
                    </span>
                  ))}
                  {a.objeciones.length > 2 ? <span className="muted">+{a.objeciones.length - 2}</span> : null}
                </span>
              )}
            </td>
            <td>
              <span className="chips">
                {a.temas.slice(0, 3).map((t) => (
                  <span key={t} className="chip topic">
                    {t}
                  </span>
                ))}
              </span>
            </td>
            <td className="r">
              {a.llamada.grabacion ? (
                <PlayButton
                  track={{
                    id: a.llamada.id,
                    url: a.llamada.grabacion,
                    title: `${a.llamada.comercial} · ${a.llamada.contacto ?? "sin número"}`,
                    subtitle: `${fmtDayShort(a.llamada.fecha.slice(0, 10))} · ${a.llamada.fecha.slice(11, 16)} · ${a.duracion.conversacion}`,
                  }}
                />
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
