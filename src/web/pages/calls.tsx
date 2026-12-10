import { useEffect, useState } from "react";
import { PROGRAMS } from "../../shared/analysis";
import { isPaid, SOURCES } from "../../shared/sources";
import { type CallsOrder, CallsTable, NumberDrawer } from "../components/calls";
import { IconSearch } from "../components/icons";
import { PeriodBar } from "../components/period-bar";
import { Skeleton } from "../components/ui";
import { useCallCampaigns, useCallOrigins, useCalls } from "../lib/api";
import { usePeriod } from "../lib/period";
import { setParams, useLocation } from "../lib/router";
import { useSelection } from "../lib/selection";

export function CallsPage() {
  const p = usePeriod();
  const { search } = useLocation();
  const sel = useSelection();
  const filters = {
    comerciales: sel.key,
    fuente: search.get("fuente"),
    campana: search.get("campana"),
    origen: search.get("origen"),
    orden: search.get("orden"),
    tipo: search.get("tipo"),
    resultado: search.get("resultado"),
    programa: search.get("programa"),
    duracion: search.get("duracion"),
    numero: search.get("numero"),
  };
  const [text, setText] = useState(filters.numero ?? "");
  const [number, setNumber] = useState<string | null>(null);
  const q = useCalls({ from: p.from, to: p.to, ...filters });
  // Con una fuente elegida, el segundo desplegable deja elegir una de sus campañas.
  const campaigns = useCallCampaigns(p.from, p.to, filters.fuente, sel.key);
  const paid = isPaid(filters.fuente);
  // El origen tal cual lo guarda el CRM (utm_source / utm_medium), dentro de la fuente si hay una.
  const origins = useCallOrigins(p.from, p.to, filters.fuente, sel.key);

  // Enlaces antiguos con un solo comercial (?comercial=101) pasan a la selección.
  const legacy = search.get("comercial");
  useEffect(() => {
    if (legacy && /^\d+$/.test(legacy))
      setParams({ comercial: null, comerciales: legacy }, { replace: true });
  }, [legacy]);
  const items = q.data?.pages.flatMap((pg) => pg.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;

  // Búsqueda por número con una pequeña espera para no lanzar una consulta por tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.numero ?? "") !== text) setParams({ numero: text || null });
    }, 300);
    return () => clearTimeout(t);
  }, [text, filters.numero]);

  const select = (
    key: string,
    value: string | null,
    options: [string, string][],
    label: string,
    also: Record<string, null> = {},
  ) => (
    <select
      className="select"
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => setParams({ [key]: e.target.value || null, ...also })}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PeriodBar picker />
      <div className="card">
        <div className="filters">
          {select(
            "fuente",
            filters.fuente,
            [
              ["", "Cualquier fuente"],
              ...(Object.entries(SOURCES) as [string, string][]).sort((a, b) =>
                a[1].localeCompare(b[1], "es"),
              ),
              ["ninguna", "Sin deal en el CRM"],
            ],
            "Fuente",
            { campana: null, origen: null },
          )}
          {filters.fuente && filters.fuente !== "ninguna"
            ? select(
                "campana",
                filters.campana,
                [
                  ["", paid ? "Todas las campañas" : "Todos los orígenes"],
                  ...(campaigns.data ?? []).map((c): [string, string] => [
                    c.clave,
                    `${c.nombre} (${c.llamadas.toLocaleString("es-ES")})`,
                  ]),
                  // Mientras carga (o si ya no tiene llamadas en el periodo), que no quede en blanco.
                  ...(filters.campana && !campaigns.data?.some((c) => c.clave === filters.campana)
                    ? ([[filters.campana, filters.campana.replace(/^[nio]:/, "")]] as [string, string][])
                    : []),
                ],
                paid ? "Campaña" : "Origen",
              )
            : null}
          {filters.fuente !== "ninguna"
            ? select(
                "origen",
                filters.origen,
                [
                  ["", "Cualquier origen del CRM"],
                  ...(origins.data ?? []).map((o): [string, string] => [
                    o.clave,
                    `${o.nombre} (${o.llamadas.toLocaleString("es-ES")})`,
                  ]),
                  ...(filters.origen && !origins.data?.some((o) => o.clave === filters.origen)
                    ? ([[filters.origen, filters.origen]] as [string, string][])
                    : []),
                ],
                "Origen en el CRM",
              )
            : null}
          {select(
            "tipo",
            filters.tipo,
            [
              ["", "Nuevas y antiguas"],
              ["nuevas", "Solo nuevas"],
              ["antiguas", "Solo antiguas"],
            ],
            "Tipo",
          )}
          {select(
            "resultado",
            filters.resultado,
            [
              ["", "Cualquier resultado"],
              ["contestadas", "Contestadas"],
              ["no_contestadas", "No contestadas"],
              ["vendidas", "Con venta 🏆"],
              ["olvidadas", "Rellamada olvidada 🚨"],
              ["rellamadas", "Pidió que le llamaran"],
              ["citas", "Con cita agendada 📅"],
            ],
            "Resultado",
          )}
          {select(
            "programa",
            filters.programa,
            [
              ["", "Cualquier programa"],
              ...(Object.entries(PROGRAMS).map(([k, v]) => [k, `Pregunta por ${v}`]) as [string, string][]),
            ],
            "Programa por el que pregunta",
          )}
          {select(
            "duracion",
            filters.duracion,
            [
              ["", "Cualquier duración"],
              ["menos5", "Menos de 5 min"],
              ["entre5y15", "De 5 a 15 min"],
              ["mas15", "15 min o más"],
            ],
            "Duración",
          )}
          <label className="search">
            <IconSearch />
            <input
              className="input"
              type="search"
              inputMode="tel"
              placeholder="Buscar teléfono"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Buscar por teléfono"
            />
          </label>
          <span className="count num">
            {q.data ? `${total.toLocaleString("es-ES")} llamada${total === 1 ? "" : "s"}` : ""}
          </span>
        </div>
        {!q.data ? (
          <div style={{ padding: 20, display: "grid", gap: 12 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} h={22} />
            ))}
          </div>
        ) : (
          <div className={`loading-frame${q.isPlaceholderData ? " stale" : ""}`}>
            <CallsTable
              items={items}
              onNumber={setNumber}
              orden={(filters.orden as CallsOrder | null) ?? "fecha"}
              onOrden={(o) => setParams({ orden: o === "fecha" ? null : o })}
            />
            {q.hasNextPage ? (
              <div className="load-more">
                <button
                  type="button"
                  className="btn"
                  onClick={() => q.fetchNextPage()}
                  disabled={q.isFetchingNextPage}
                >
                  {q.isFetchingNextPage ? "Cargando…" : "Ver más"}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
      <NumberDrawer number={number} onClose={() => setNumber(null)} />
    </>
  );
}
