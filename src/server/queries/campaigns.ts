// La campaña de un deal, la misma en Llamadas, en la ficha del número, en Análisis y en Fuentes:
// por su nombre (mapa de gasto del Center); si no lo tiene, por su id; y si no viene de una campaña
// de pago, por su origen (bio de Instagram, formulario de la web…). Una sola definición, en SQL.

export const NO_CAMPAIGN = "Sin campaña ni origen";

const trimmed = (a: string, col: string) => `TRIM(COALESCE(${a}.${col}, ''))`;

/** utm_campaign que es un id de campaña (de 9 a 20 cifras). */
const isId = (utm: string) =>
  `(${utm} <> '' AND ${utm} NOT GLOB '*[^0-9]*' AND LENGTH(${utm}) BETWEEN 9 AND 20)`;

/** Clave estable para agrupar y filtrar: n:<nombre>, i:<id>, o:<origen> o «-» si no hay nada. */
export function campaignKeySql(a: string): string {
  const name = trimmed(a, "campaign_name");
  const utm = trimmed(a, "utm_campaign");
  return `(CASE WHEN ${name} <> '' THEN 'n:' || ${name} WHEN ${isId(utm)} THEN 'i:' || ${utm}
    WHEN ${utm} <> '' THEN 'o:' || ${utm} ELSE '-' END)`;
}

/** Lo que se ve: el nombre, «Campaña <id>», el origen o NULL. */
export function campaignLabelSql(a: string): string {
  const name = trimmed(a, "campaign_name");
  const utm = trimmed(a, "utm_campaign");
  return `(CASE WHEN ${name} <> '' THEN ${name} WHEN ${isId(utm)} THEN 'Campaña ' || ${utm}
    WHEN ${utm} <> '' THEN ${utm} ELSE NULL END)`;
}

/** El id de la campaña, si utm_campaign lo es. */
export function campaignIdSql(a: string): string {
  const utm = trimmed(a, "utm_campaign");
  return `(CASE WHEN ${isId(utm)} THEN ${utm} ELSE NULL END)`;
}

export const NO_UTM = "Sin UTM";

/** El origen tal cual lo guarda el CRM: «utm_source / utm_medium» (o «Sin UTM»). Sirve de clave y de nombre. */
export function crmOriginSql(a: string): string {
  const src = trimmed(a, "utm_source");
  const med = trimmed(a, "utm_medium");
  return `(CASE WHEN ${src} = '' AND ${med} = '' THEN '${NO_UTM}'
    ELSE (CASE WHEN ${src} = '' THEN '—' ELSE ${src} END) || ' / ' || (CASE WHEN ${med} = '' THEN '—' ELSE ${med} END) END)`;
}
