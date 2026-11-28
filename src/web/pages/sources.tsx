import { useEffect, useState } from "react";
import { fmtDayShort, fmtInt } from "../../shared/format";
import { type CampaignQualityRow, isPaid, type SourceKey, type SourceQualityRow } from "../../shared/sources";
import { localDay } from "../../shared/time";
import { IconAlert, IconChevronDown, IconDown, IconSort, IconUp } from "../components/icons";
import { PeriodBar } from "../components/period-bar";
import { Empty, Skeleton } from "../components/ui";
import { useSourceQuality } from "../lib/api";
import { presetRange, usePeriod } from "../lib/period";
import { Link, setParams, useLocation } from "../lib/router";
import { useSelection } from "../lib/selection";

// Calidad de los leads por fuente (Google Ads, Meta, TikTok, SEO…). Cohorte: los leads que
// ENTRARON en el CRM en el periodo, y qué pasó con ellos (llamadas, oferta, venta, pérdida, IA).

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const fmtPct = (n: number, d: number) => {
  const v = pct(n, d);
  return v === null ? "—" : `${v} %`;
};
/** Conversión con un decimal: con tasas del 2 al 5 %, redondear a entero esconde diferencias. */
const fmtRate = (n: number, d: number) =>
  d
    ? `${((n / d) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`
    : "—";
const eur = (n: number) =>
  n ? n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }) : "—";
/** Motivos de pérdida del CRM (en inglés) en corto y en castellano; si no está, el original. */
const LOST_ES: Record<string, string> = {
  "Missing after offer": "Desaparece tras la oferta",
  "No money": "Sin dinero",
  "Not Now": "Ahora no",
  "Duplicated deal": "Deal duplicado",
  "Not interested": "No le interesa",
  "Schedule not compatible": "Horario incompatible",
  "Not a good candidate": "No es buen candidato",
  "Curious (Not Ready Yet)": "Curiosea (aún no)",
  "Hangs up when we introduce 4Geeks": "Cuelga al presentarnos",
  "Asking for something free": "Busca algo gratis",
  "Doesn't speak spanish": "No habla español",
  "Not spainsh number": "Número no español",
  "Not spanish number": "Número no español",
  "Did not like the program (syllabus, team, location)": "No le encaja el programa",
  "Looking something different (No coding)": "Busca otra cosa (sin código)",
  "Sin motivo": "Sin motivo",
};
/** «No contesta» y «datos falsos» ya tienen columna: aquí, el motivo más frecuente aparte de esos. */
const isCounted = (m: string) => /fake|doesn.?t answer/i.test(m);

/** Corta para que la tabla quepa: «42 min», «5,2 h», «12 h», «3 d». */
const mins = (m: number | null) => {
  if (m === null) return "—";
  if (m < 60) return `${m} min`;
  if (m < 10 * 60) return `${(m / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} d`;
};

/** Campañas que se ven de cada fuente antes de «Ver más». */
const PREVIEW = 5;
/** En las fuentes de pago el desglose son campañas; en las demás, el origen que trae el Center. */
const unit = (fuente: string, n: number) =>
  isPaid(fuente) ? (n === 1 ? "campaña" : "campañas") : n === 1 ? "origen" : "orígenes";
/** «la campaña», «las 7 campañas», «el origen», «los 3 orígenes». */
const theUnit = (fuente: string, n: number) =>
  isPaid(fuente)
    ? n === 1
      ? "la campaña"
      : `las ${n} campañas`
    : n === 1
      ? "el origen"
      : `los ${n} orígenes`;

const flip = (set: ReadonlySet<string>, k: string) => {
  const next = new Set(set);
  if (next.has(k)) next.delete(k);
  else next.add(k);
  return next;
};

type Key =
  | "nombre"
  | "leads"
  | "contactados"
  | "conversacion5"
  | "primera"
  | "oferta"
  | "ganados"
  | "conversion"
  | "facturacion"
  | "falsos"
  | "no_contesta"
  | "nota";

const value = (r: SourceQualityRow, k: Key): number | string => {
  switch (k) {
    case "nombre":
      return r.nombre;
    case "leads":
      return r.leads;
    case "contactados":
      return pct(r.contactados, r.leads) ?? -1;
    case "conversacion5":
      return pct(r.conversacion5, r.leads) ?? -1;
    case "primera":
      return r.primera_llamada_min ?? Number.MAX_SAFE_INTEGER;
    case "oferta":
      return pct(r.con_oferta, r.leads) ?? -1;
    case "ganados":
      return r.ganados;
    case "conversion":
      return r.leads ? r.ganados / r.leads : -1;
    case "facturacion":
      return r.facturacion;
    case "falsos":
      return pct(r.datos_falsos, r.leads) ?? -1;
    case "no_contesta":
      return pct(r.no_contesta, r.leads) ?? -1;
    case "nota":
      return r.nota_ia ?? -1;
  }
};

export function SourcesPage() {
  const p = usePeriod();
  const sel = useSelection();
  const { search } = useLocation();
  // Para calidad de leads tiene sentido un mes, no un día: si no se pidió periodo, 30 días.
  useEffect(() => {
    if (!search.has("desde") && !search.has("hasta")) {
      const [f, t] = presetRange("30d", p.today);
      setParams({ desde: f, hasta: t }, { replace: true });
    }
  }, [search, p.today]);
  const q = useSourceQuality(p.from, p.to, sel.key, p.today);
  const d = q.data;
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "leads", dir: -1 });
  const stale = d?.crm_hasta_ms && Date.now() - d.crm_hasta_ms > 2 * 86_400_000 ? d.crm_hasta_ms : null;
  const order = (a: SourceQualityRow, b: SourceQualityRow) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    const c =
      typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es");
    return c * sort.dir || b.leads - a.leads;
  };
  const rows = [...(d?.fuentes ?? [])].sort(order);
  // Desglose por campaña: abierto por defecto; se pliega por fuente o todo a la vez.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const withCampaigns = rows.filter((r) => r.campanas?.length);
  const allClosed = withCampaigns.length > 0 && withCampaigns.every((r) => closed.has(r.fuente));
  // La columna de la nota de la IA solo si hay llamadas analizadas en el periodo.
  const ai = (d?.total.analizadas ?? 0) > 0;
  const t = d?.total;
  const head = (label: string, key: Key, title?: string, className = "r") => (
    <th
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        title={title}
        onClick={() =>
          setSort((s) =>
            s.key === key
              ? { key, dir: s.dir === 1 ? -1 : 1 }
              : { key, dir: key === "nombre" || key === "primera" ? 1 : -1 },
          )
        }
      >
        {label} {sort.key === key ? sort.dir === 1 ? <IconUp /> : <IconDown /> : <IconSort />}
      </button>
    </th>
  );
  const range = `desde=${p.from}${p.to !== p.from ? `&hasta=${p.to}` : ""}`;

  return (
    <>
      <PeriodBar picker />
      {stale ? (
        <div className="notice warn">
          <IconAlert />
          Los datos del CRM llegan hasta el {fmtDayShort(localDay(stale))}:{" "}
          {d?.crm_origen === "crm"
            ? "el CRM no tiene altas posteriores"
            : d?.crm_origen === "center"
              ? "4Geeks Center no tiene altas posteriores"
              : "la hoja S2L no tiene altas posteriores"}
          , así que los leads más recientes todavía no salen aquí.
        </div>
      ) : null}

      {!d || !t ? (
        <Skeleton h={110} />
      ) : (
        <div className="ana-stats">
          <div className="card stat">
            <span className="stat-label">Leads que entraron</span>
            <b className="stat-value">{fmtInt(t.leads)}</b>
            <span className="stat-sub">sin contar la importación en bloque</span>
          </div>
          <div className="card stat">
            <span className="stat-label">Contactados</span>
            <b className="stat-value">{fmtPct(t.contactados, t.leads)}</b>
            <span className="stat-sub">
              {fmtInt(t.contactados)} · 1.ª llamada en {mins(t.primera_llamada_min)} (mediana)
            </span>
          </div>
          <div className="card stat">
            <span className="stat-label">Con oferta</span>
            <b className="stat-value">{fmtPct(t.con_oferta, t.leads)}</b>
            <span className="stat-sub">{fmtInt(t.con_oferta)} leads</span>
          </div>
          <div className="card stat">
            <span className="stat-label">Ventas</span>
            <b className="stat-value">{fmtInt(t.ganados)}</b>
            <span className="stat-sub">
              {fmtRate(t.ganados, t.leads)} de conversión · {eur(t.facturacion)}
            </span>
          </div>
        </div>
      )}

      <div className="section-title">
        <h2>Calidad por fuente y campaña</h2>
        <span className="hint">Leads que entraron en el CRM en el periodo y qué pasó con ellos</span>
        {withCampaigns.length ? (
          <button
            type="button"
            className="btn src-fold"
            onClick={() => setClosed(allClosed ? new Set() : new Set(withCampaigns.map((r) => r.fuente)))}
          >
            {allClosed ? "Desplegar campañas" : "Plegar campañas"}
          </button>
        ) : null}
      </div>
      <div className="card">
        {!d ? (
          <div style={{ padding: 20 }}>
            <Skeleton h={160} />
          </div>
        ) : rows.length === 0 ? (
          <Empty title="No entraron leads en este periodo" />
        ) : (
          <div className={`table-scroll loading-frame${q.isPlaceholderData ? " stale" : ""}`}>
            <table className="data src-table">
              <thead>
                <tr>
                  {head("Fuente · campaña", "nombre", undefined, "")}
                  {head("Leads", "leads")}
                  {head("Contac\u00adtados", "contactados", "Leads con al menos una llamada contestada")}
                  {head(
                    "Conv. ≥5\u00a0min",
                    "conversacion5",
                    "Leads con una conversación de 5 minutos o más",
                  )}
                  {head(
                    "1.ª llamada",
                    "primera",
                    "Mediana del tiempo desde que entra el lead hasta la primera llamada",
                  )}
                  {head("Oferta", "oferta", "Leads a los que se les hizo oferta")}
                  {head("Ventas", "ganados")}
                  {head("Conver\u00adsión", "conversion", "Ventas / leads")}
                  {head("Factu\u00adración", "facturacion")}
                  {head("Datos falsos", "falsos", "Perdidos por datos de contacto falsos")}
                  {head(
                    "No con\u00adtesta",
                    "no_contesta",
                    "Perdidos porque no contestan al teléfono ni al email",
                  )}
                  {ai ? head("Nota\u00a0IA", "nota", "Nota media del análisis con IA de sus llamadas") : null}
                  <th
                    className="why"
                    title="El motivo de pérdida más frecuente en el CRM (aparte de «no contesta» y «datos falsos», que tienen su columna) y, si hay análisis con IA, la objeción que más pone el estudiante"
                  >
                    Por qué se pierden
                  </th>
                </tr>
              </thead>
              {rows.map((r) => {
                const camps = r.campanas ?? [];
                const open = camps.length > 0 && !closed.has(r.fuente);
                const all = expanded.has(r.fuente);
                const shown = open ? [...camps].sort(order).slice(0, all ? undefined : PREVIEW) : [];
                return (
                  <tbody key={r.fuente} className="src-group">
                    <SourceRow
                      r={r}
                      range={range}
                      campaigns={camps.length}
                      open={open}
                      ai={ai}
                      onToggle={camps.length ? () => setClosed((s) => flip(s, r.fuente)) : undefined}
                    />
                    {shown.map((c) => (
                      <SourceRow key={c.clave} r={c} range={range} ai={ai} campaign />
                    ))}
                    {open && camps.length > PREVIEW ? (
                      <tr className="src-more">
                        <td colSpan={ai ? 13 : 12}>
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => setExpanded((s) => flip(s, r.fuente))}
                          >
                            {all
                              ? `Ver solo ${PREVIEW} ${unit(r.fuente, PREVIEW)}`
                              : `Ver ${camps.length - PREVIEW} ${unit(r.fuente, camps.length - PREVIEW)} más`}
                          </button>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                );
              })}
              {t ? (
                <tfoot>
                  <SourceRow r={t} range={range} ai={ai} total />
                </tfoot>
              ) : null}
            </table>
          </div>
        )}
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>
        Los canales son los de 4Geeks Center. «Probable SEO / GEO» es lo que el Center cuenta como SEO sin
        ninguna pista (sin origen o con uno que no reconoce): puede ser búsqueda en Google, una IA, tráfico
        directo o un referido. La importación en bloque son leads cargados de golpe (no llegaron ese día) y no
        cuentan en el total. Debajo de cada fuente, sus campañas (con el nombre del Center o, si no lo tiene,
        su id) y, en las fuentes que no son de pago, el origen que trae el Center (bio de Instagram,
        formulario de la web…).
      </p>
    </>
  );
}

function SourceRow({
  r,
  range,
  total = false,
  campaign = false,
  campaigns = 0,
  open = false,
  onToggle,
  ai,
}: {
  r: SourceQualityRow | CampaignQualityRow;
  range: string;
  total?: boolean;
  /** Fila de una campaña, debajo de su fuente. */
  campaign?: boolean;
  /** En la fila de una fuente: cuántas campañas tiene, si están a la vista y cómo plegarlas. */
  campaigns?: number;
  open?: boolean;
  onToggle?: () => void;
  /** Si se ve la columna de la nota de la IA. */
  ai: boolean;
}) {
  const id = "campana_id" in r ? r.campana_id : null;
  const why = r.motivos_perdida.find((m) => !isCounted(m.motivo));
  const cls = [r.fuente === "importacion" ? "muted-row" : "", campaign ? "camp-row" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <tr className={cls || undefined}>
      <td>
        {total ? (
          <b>{r.nombre}</b>
        ) : campaign && "clave" in r ? (
          <Link
            href={`/llamadas?${range}&fuente=${r.fuente}&campana=${encodeURIComponent(r.clave)}`}
            className="camp-name"
            title={`${id && !r.nombre.includes(id) ? `${r.nombre} · id ${id}` : r.nombre} — ver sus llamadas`}
          >
            {r.nombre}
          </Link>
        ) : (
          <span className="src-cell">
            {onToggle ? (
              <button
                type="button"
                className="src-toggle"
                aria-expanded={open}
                aria-label={`${open ? "Plegar" : "Desplegar"} ${theUnit(r.fuente, campaigns)} de ${r.nombre}`}
                onClick={onToggle}
              >
                <IconChevronDown />
              </button>
            ) : (
              <span className="src-toggle" aria-hidden="true" />
            )}
            <Link
              href={`/llamadas?${range}&fuente=${r.fuente}`}
              className={`chip src src-${r.fuente}`}
              title="Ver sus llamadas"
            >
              {r.nombre}
            </Link>
            {campaigns ? (
              <span className="src-count">
                {fmtInt(campaigns)} {unit(r.fuente as SourceKey, campaigns)}
              </span>
            ) : null}
          </span>
        )}
      </td>
      <td className="r num">{fmtInt(r.leads)}</td>
      <td className="r num">{fmtPct(r.contactados, r.leads)}</td>
      <td className="r num">{fmtPct(r.conversacion5, r.leads)}</td>
      <td className="r num">{mins(r.primera_llamada_min)}</td>
      <td className="r num">{fmtPct(r.con_oferta, r.leads)}</td>
      <td className="r num">{fmtInt(r.ganados)}</td>
      <td className="r num">
        <b>{fmtRate(r.ganados, r.leads)}</b>
      </td>
      <td className="r num">{eur(r.facturacion)}</td>
      <td className="r num">{fmtPct(r.datos_falsos, r.leads)}</td>
      <td className="r num">{fmtPct(r.no_contesta, r.leads)}</td>
      {ai ? <td className="r num">{r.nota_ia === null ? "—" : r.nota_ia.toLocaleString("es-ES")}</td> : null}
      <td className="small why" title={why && LOST_ES[why.motivo] ? why.motivo : undefined}>
        {why ? `${LOST_ES[why.motivo] ?? why.motivo} (${fmtInt(why.leads)})` : "—"}
        {r.objecion_principal ? <span className="why-ai">IA: {r.objecion_principal}</span> : null}
      </td>
    </tr>
  );
}
