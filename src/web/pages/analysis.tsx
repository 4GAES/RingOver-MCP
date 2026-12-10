import { useState } from "react";
import {
  APPOINTMENT_TYPES,
  type CallAnalysis,
  INTEREST,
  OBJECTION_CATEGORIES,
  PHASES,
  type Phase,
  PROGRAMS,
} from "../../shared/analysis";
import { fmtDayShort, fmtInt } from "../../shared/format";
import { localDay } from "../../shared/time";
import { AnalysisDrawer, fmtScore, ScoreChip } from "../components/analysis";
import { AppointmentFlag, appointmentOf, CallbackFlag, callbackOf } from "../components/callback";
import { SaleCup } from "../components/calls";
import { IconAlert, IconDown, IconSort, IconUp, IconX } from "../components/icons";
import { PeriodBar } from "../components/period-bar";
import { PlayButton } from "../components/player";
import { Empty, Skeleton } from "../components/ui";
import { useAnalysisList, useAnalysisSummary } from "../lib/api";
import { usePeriod } from "../lib/period";
import { Link, setParams, useLocation } from "../lib/router";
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
  const cita = search.get("cita") === "1" ? "1" : null;
  const programa = search.get("programa");
  const q = {
    from: p.from,
    to: p.to,
    comerciales: sel.key,
    nota_min: nota?.[0] ?? null,
    nota_max: nota?.[1] ?? null,
    tema,
    objecion,
    cita,
    programa,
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
          <Stat
            label="Rellamadas olvidadas 🚨"
            value={fmtInt(s.rellamadas.olvidadas)}
            alert={s.rellamadas.olvidadas > 0}
            href={
              s.rellamadas.olvidadas > 0
                ? `/llamadas?${new URLSearchParams({ desde: p.from, hasta: p.to, resultado: "olvidadas", ...(sel.key ? { comerciales: sel.key } : {}) })}`
                : undefined
            }
            sub={
              s.rellamadas.pedidas
                ? `de ${fmtInt(s.rellamadas.pedidas)} que pidieron que les llamaran luego${s.rellamadas.pendientes ? ` · ${fmtInt(s.rellamadas.pendientes)} aún a tiempo` : ""}`
                : "nadie pidió que le llamaran luego"
            }
          />
          <Stat
            label="Citas agendadas 📅"
            value={s.citas.con_dato ? fmtInt(s.citas.agendadas) : "—"}
            href={s.citas.agendadas > 0 ? `${location.pathname}?${citaLink(search)}` : undefined}
            sub={
              !s.citas.con_dato
                ? "se calcula al analizar de nuevo las llamadas"
                : s.citas.agendadas
                  ? `${Math.round((s.citas.agendadas / s.citas.con_dato) * 100)} % de las analizadas · ${appointmentMix(s.citas.por_tipo)}`
                  : "ninguna llamada acabó con cita"
            }
          />
        </div>
      )}

      {s && s.analizadas > 0 ? (
        <>
          <div className="grid-2">
            <div className="card">
              <div className="card-head">
                <h2>Objeciones más frecuentes</h2>
                <span className="obj-legend" aria-hidden="true">
                  <span>
                    <i className="ok" /> Resuelta
                  </span>
                  <span>
                    <i className="ko" /> Sin resolver
                  </span>
                </span>
              </div>
              <div className="card-body">
                {s.objeciones.length === 0 ? (
                  <p className="muted small">Ningún estudiante planteó objeciones en este periodo.</p>
                ) : (
                  <>
                    <p className="card-note">Toca una para ver solo sus llamadas.</p>
                    <ObjectionList
                      items={s.objeciones.slice(0, 8)}
                      active={objecion}
                      onPick={(k) => setParams({ objecion: objecion === k ? null : k })}
                    />
                  </>
                )}
              </div>
            </div>

            <div className="ana-side">
              <div className="card">
                <div className="card-head">
                  <h2>Temas de los que se habla</h2>
                </div>
                <div className="card-body">
                  {s.temas.length === 0 ? (
                    <p className="muted small">Sin temas todavía.</p>
                  ) : (
                    <>
                      <p className="card-note">Normalizados entre llamadas. Toca uno para filtrar.</p>
                      <TopicCloud
                        items={s.temas}
                        active={tema}
                        onPick={(t) => setParams({ tema: tema === t ? null : t })}
                      />
                    </>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h2>Programas por los que preguntan</h2>
                </div>
                <div className="card-body">
                  {s.programas.length === 0 ? (
                    <p className="muted small">
                      {s.citas.con_dato
                        ? "En estas llamadas no se habló de ningún programa."
                        : "Se calcula al analizar de nuevo las llamadas."}
                    </p>
                  ) : (
                    <>
                      <p className="card-note">
                        Lo que pregunta la persona en la llamada (📅 = citas que salen). Toca uno para
                        filtrar.
                      </p>
                      <div className="phase-bars">
                        {s.programas.map((pr) => (
                          <button
                            key={pr.programa}
                            type="button"
                            className="phase-row prog-row"
                            aria-pressed={programa === pr.programa}
                            onClick={() =>
                              setParams({ programa: programa === pr.programa ? null : pr.programa })
                            }
                            title={`${pr.nombre}: ${pr.llamadas} llamadas (${pr.principal} como programa principal) · ${pr.citas} con cita`}
                          >
                            <span>
                              {pr.nombre}
                              {pr.citas ? <span className="muted"> · 📅 {fmtInt(pr.citas)}</span> : null}
                            </span>
                            <span className="phase-track" aria-hidden="true">
                              <i
                                style={{
                                  width: `${(pr.llamadas / Math.max(1, s.programas[0]?.llamadas ?? 1)) * 100}%`,
                                }}
                              />
                            </span>
                            <b className="num">{fmtInt(pr.llamadas)}</b>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h2>Nota media por fase</h2>
                </div>
                <div className="card-body">
                  <p className="card-note">Dónde se gana y dónde se pierde la venta.</p>
                  <div className="phase-bars">
                    {(Object.keys(PHASES) as Phase[]).map((k) => (
                      <div key={k} className="phase-row">
                        <span title={PHASES[k]}>{PHASES[k]}</span>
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
                        <span
                          title={`${a.comercial} · ${a.llamadas} llamadas analizadas${a.citas ? ` · ${a.citas} citas agendadas` : ""}${a.rellamadas_olvidadas ? ` · ${a.rellamadas_olvidadas} rellamadas olvidadas` : ""}`}
                        >
                          {a.comercial} <span className="muted">· {fmtInt(a.llamadas)}</span>
                          {a.citas ? (
                            <span className="agent-cita" aria-label={`${a.citas} citas agendadas`}>
                              {" "}
                              📅 {fmtInt(a.citas)}
                            </span>
                          ) : null}
                          {a.rellamadas_olvidadas ? (
                            <span
                              className="agent-cb"
                              aria-label={`${a.rellamadas_olvidadas} rellamadas olvidadas`}
                            >
                              {" "}
                              🚨 {fmtInt(a.rellamadas_olvidadas)}
                            </span>
                          ) : null}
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
          <select
            className="select"
            aria-label="Programa"
            value={programa ?? ""}
            onChange={(e) => setParams({ programa: e.target.value || null })}
          >
            <option value="">Cualquier programa</option>
            {Object.entries(PROGRAMS).map(([k, v]) => (
              <option key={k} value={k}>
                Pregunta por {v}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={cita === "1"}
              onChange={(e) => setParams({ cita: e.target.checked ? "1" : null })}
            />
            Solo con cita 📅
          </label>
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

/** «2 videollamadas · 5 llamadas» (solo los tipos que hay). */
function appointmentMix(t: Record<keyof typeof APPOINTMENT_TYPES, number>): string {
  const parts = (Object.keys(APPOINTMENT_TYPES) as (keyof typeof APPOINTMENT_TYPES)[])
    .filter((k) => t[k] > 0)
    .map((k) => `${fmtInt(t[k])} ${APPOINTMENT_TYPES[k].toLowerCase()}${t[k] === 1 ? "" : "s"}`);
  return parts.join(" · ") || "—";
}

/** La misma página con el filtro «Solo con cita» puesto. */
function citaLink(search: URLSearchParams): string {
  const q = new URLSearchParams(search);
  q.set("cita", "1");
  return q.toString();
}

type Objection = { categoria: string; nombre: string; veces: number; resueltas: number; ejemplos: string[] };

/**
 * Cada objeción en dos líneas: nombre y veces arriba; debajo, una barra a lo ancho (lo resuelto en
 * verde, lo que no en rojo, con su %), y una cita que se parte en dos líneas como mucho.
 */
function ObjectionList({
  items,
  active,
  onPick,
}: {
  items: Objection[];
  active: string | null;
  onPick: (categoria: string) => void;
}) {
  const max = Math.max(1, ...items.map((o) => o.veces));
  return (
    <ul className="obj-list">
      {items.map((o) => {
        const pct = Math.round((o.resueltas / Math.max(1, o.veces)) * 100);
        const quote = o.ejemplos[0];
        return (
          <li key={o.categoria}>
            <button
              type="button"
              className="obj-row"
              aria-pressed={active === o.categoria}
              aria-label={`${o.nombre}: ${o.veces} veces, ${pct} % resueltas. ${active === o.categoria ? "Quitar el filtro" : "Ver sus llamadas"}`}
              onClick={() => onPick(o.categoria)}
            >
              <span className="obj-top">
                <span className="obj-name" title={o.nombre}>
                  {o.nombre}
                </span>
                <span className="obj-count num">{fmtInt(o.veces)}</span>
              </span>
              <span className="obj-bar-line">
                <span className="obj-bar" aria-hidden="true">
                  <span className="obj-bar-fill" style={{ width: `${(o.veces / max) * 100}%` }}>
                    {o.resueltas > 0 ? <i className="ok" style={{ flexGrow: o.resueltas }} /> : null}
                    {o.veces - o.resueltas > 0 ? (
                      <i className="ko" style={{ flexGrow: o.veces - o.resueltas }} />
                    ) : null}
                  </span>
                </span>
                <span className="obj-pct num">{pct} % resueltas</span>
              </span>
              {quote ? (
                <span className="obj-quote" title={quote}>
                  «{quote}»
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Los temas, de más a menos llamadas: los primeros a la vista y el resto con «Ver todos». */
function TopicCloud({
  items,
  active,
  onPick,
}: {
  items: { tema: string; llamadas: number }[];
  active: string | null;
  onPick: (tema: string) => void;
}) {
  const FIRST = 18;
  const [all, setAll] = useState(false);
  const sorted = [...items].sort((a, b) => b.llamadas - a.llamadas || a.tema.localeCompare(b.tema, "es"));
  const shown = all ? sorted : sorted.slice(0, FIRST);
  return (
    <>
      <div className="topic-cloud">
        {shown.map((t) => (
          <button
            key={t.tema}
            type="button"
            className="chip topic"
            aria-pressed={active === t.tema}
            title={`${t.tema}: ${t.llamadas} llamadas`}
            onClick={() => onPick(t.tema)}
          >
            <span className="topic-name">{t.tema}</span> <span className="num">{t.llamadas}</span>
          </button>
        ))}
      </div>
      {sorted.length > FIRST ? (
        <button type="button" className="link-btn topic-more" onClick={() => setAll((v) => !v)}>
          {all ? "Ver solo los más frecuentes" : `Ver los ${fmtInt(sorted.length)} temas`}
        </button>
      ) : null}
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  alert = false,
  href,
}: {
  label: string;
  value: string;
  sub: string;
  alert?: boolean;
  /** Si se pasa, la tarjeta lleva a esas llamadas. */
  href?: string;
}) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <b className="stat-value" title={value}>
        {value}
      </b>
      <span className="stat-sub">{sub}</span>
    </>
  );
  const cls = `card stat${alert ? " alert" : ""}`;
  return href ? (
    <Link
      className={`${cls} stat-link`}
      href={href}
      aria-label={`${label}: ${value}. ${sub}. Ver esas llamadas`}
    >
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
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
          <th>Programa y temas</th>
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
              <CallbackFlag callback={callbackOf(a)} />
              <AppointmentFlag appointment={appointmentOf(a)} />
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
                {(a.programas ?? []).slice(0, 2).map((x) => (
                  <span key={x} className="chip prog" title="Programa por el que pregunta">
                    {PROGRAMS[x]}
                  </span>
                ))}
                {a.temas.slice(0, a.programas?.length ? 2 : 3).map((t) => (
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
