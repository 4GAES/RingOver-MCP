// Fuente del lead (de dónde vino). Mismos canales que 4Geeks Center (su `_channel_case`,
// la definición única de los paneles del Center), para que las cifras cuadren con él.
// Lo que el Center cuenta como SEO sin ninguna pista (sin origen o con uno no reconocido) va
// como «Probable SEO / GEO»: el CRM no distingue buscadores, IAs, tráfico directo ni referidos.
// Una excepción a propósito: YouTube, que el Center no separa (sus anuncios caen en Google Ads y lo
// orgánico en SEO). Aquí va aparte con las pistas del lead (dónde se mostró el anuncio, utm_source).

export const SOURCES = {
  google_ads: "Google Ads",
  meta_ads: "Meta Ads (FB/IG)",
  tiktok_ads: "TikTok Ads",
  linkedin_ads: "LinkedIn Ads",
  bing_ads: "Bing Ads",
  youtube_ads: "YouTube Ads",
  ia_chatgpt: "IA · ChatGPT",
  ia_perplexity: "IA · Perplexity",
  ia_gemini: "IA · Gemini",
  ia_claude: "IA · Claude",
  ia_copilot: "IA · Copilot",
  ia_grok: "IA · Grok",
  ia_deepseek: "IA · DeepSeek",
  social_tiktok: "Social orgánico · TikTok",
  social_instagram: "Social orgánico · Instagram",
  social_facebook: "Social orgánico · Facebook",
  social_linkedin: "Social orgánico · LinkedIn",
  social_otros: "Social orgánico · Otros",
  youtube: "YouTube orgánico",
  gmb: "Google My Business",
  eventos: "Eventos & Partners",
  referral: "Referral / Partners",
  seo: "SEO",
  seo_probable: "Probable SEO / GEO",
  importacion: "Importación en bloque",
} as const;

/** Fuentes que no dicen de dónde vino el lead: un deal con fuente clara tiene prioridad sobre ellas. */
export const WEAK_SOURCES = ["seo_probable", "importacion"] as const;
export type SourceKey = keyof typeof SOURCES;

/** Fuentes de pago: su desglose son campañas (en las demás, el origen que trae el Center). */
export const PAID_SOURCES: readonly SourceKey[] = [
  "google_ads",
  "meta_ads",
  "tiktok_ads",
  "linkedin_ads",
  "bing_ads",
  "youtube_ads",
];
export const isPaid = (k: string | null | undefined) => PAID_SOURCES.includes(k as SourceKey);

const PARTNERS =
  /ebootcamp|avanzaentucarrera|coursereport|boca-code|financialmagazine|tecnosaber|antevenio|proinnovate|leadsforma|nanutria|bcas|^cyp$/;

/** El canal de pago según el mapa de campañas del Center (sheet_campaign_spend.source). */
function campaignChannel(campaignSource: string | null): SourceKey | null {
  const c = (campaignSource ?? "").trim().toLowerCase();
  if (!c) return null;
  if (c.startsWith("meta") || c === "facebook") return "meta_ads";
  if (c.startsWith("google")) return "google_ads";
  if (c.startsWith("tiktok")) return "tiktok_ads";
  if (c.startsWith("linkedin")) return "linkedin_ads";
  if (c.startsWith("bing") || c.startsWith("microsoft")) return "bing_ads";
  return null;
}

/** Pistas del lead: YouTube (que el Center no separa) y el utm_source / utm_medium del CRM. */
export interface ChannelHints {
  utmSource?: string | null;
  utmMedium?: string | null;
  /** Red y sitio donde Google Ads mostró el anuncio (cq_net y cq_plac de la URL de llegada). */
  network?: string | null;
  placement?: string | null;
  campaignName?: string | null;
}

/**
 * Canal del contacto: las reglas del Center y, encima, YouTube. Un lead de Google Ads es de
 * YouTube Ads si el anuncio se mostró en YouTube (red yt…, sitio youtube.com) o la campaña es de
 * vídeo; los de Demand Gen mostrados en Discover o Gmail siguen siendo de Google Ads.
 */
export function centerChannel(
  source: string | null,
  campaignSource: string | null = null,
  hints: ChannelHints = {},
): SourceKey {
  const base = centerRule(source, campaignSource);
  if (
    base === "google_ads" &&
    (/^yt/i.test(hints.network?.trim() ?? "") ||
      /youtube/i.test(hints.placement ?? "") ||
      /youtube|\bv[ií]deos?\b/i.test(hints.campaignName ?? ""))
  )
    return "youtube_ads";
  if (!isPaid(base) && (/youtu/i.test(source ?? "") || /^(youtube|yt)$/i.test(hints.utmSource?.trim() ?? "")))
    return "youtube";
  // Sin pista para el Center (su regla solo mira el utm_campaign, y un nombre de campaña no lo
  // reconoce), pero el CRM dice utm_source / utm_medium: «bing / cpc», «fb / paid_social», «ORGig / bio»…
  // Un canal de pago solo si el medio lo dice; así «Probable SEO / GEO» es solo lo que no tiene pista.
  if (base === "seo_probable" && hints.utmSource?.trim()) {
    const medium = hints.utmMedium?.trim() ?? "";
    const alt = classifySource(hints.utmSource, medium);
    if (alt && alt !== "seo_probable" && (!isPaid(alt) || PAID_MEDIUM.test(medium))) return alt;
  }
  return base;
}

/**
 * Canal con las reglas del Center: `source` es su utm_campaign (o, si no hay, utm_source o
 * utm_medium). Mismo orden que el CASE del Center: lo más específico primero.
 */
function centerRule(source: string | null, campaignSource: string | null): SourceKey {
  const byMap = campaignChannel(campaignSource);
  if (byMap) return byMap;
  const raw = (source ?? "").trim();
  const c = raw.toLowerCase();
  if (/^[0-9]{15,20}$/.test(raw)) return "meta_ads";
  if (/^[0-9]{10,14}$/.test(raw)) return "google_ads";
  if (!c) return "seo_probable";
  if (c.includes("mybusiness")) return "gmb";
  if (c.includes("eventbrite") || c.includes("utec")) return "eventos";
  if (c.includes("chatgpt") || c.includes("openai")) return "ia_chatgpt";
  if (c.includes("perplexity")) return "ia_perplexity";
  if (c.includes("gemini") || c.includes("bard")) return "ia_gemini";
  if (c.includes("claude") || c.includes("anthropic")) return "ia_claude";
  if (c.includes("copilot") || c.includes("bingchat")) return "ia_copilot";
  if (c.includes("grok")) return "ia_grok";
  if (c.includes("deepseek")) return "ia_deepseek";
  if (c.includes("biotiktok") || c === "tiktok" || c === "tt") return "social_tiktok";
  if (c.includes("bioig") || c.endsWith("-ig") || c.includes("instagram") || c === "ig" || c === "fsd-ig")
    return "social_instagram";
  if (c.startsWith("fbpage") || c === "fb" || c === "facebook") return "social_facebook";
  if (c.includes("linkedin")) return "social_linkedin";
  if (c.includes("linktree") || c === "social") return "social_otros";
  if (["google", "organico", "orgánico", "seo", "bing", "organic"].includes(c)) return "seo";
  if (PARTNERS.test(c)) return "referral";
  // Formularios propios y orígenes no reconocidos: el Center los cuenta como SEO.
  return "seo_probable";
}

/** Medios de pago en utm_medium («paid_social» es de pago aunque diga «social»). */
const PAID_MEDIUM = /cpc|ppc|paid|ads|display|video/i;

/** De utm_source + utm_medium a un canal (la hoja S2L y lo que la regla del Center no reconoce). */
export function classifySource(source: string, medium: string): SourceKey | null {
  const s = source.trim().toLowerCase();
  const m = medium.trim().toLowerCase();
  if (s === "qa-dup-test") return null; // pruebas
  const organic = !PAID_MEDIUM.test(m) && /bio|organic|organico|rrss|social|dm/.test(m);
  if (/^org_?(ig|instagram)$/.test(s)) return "social_instagram"; // «ORGig» del CRM
  if (!s) return m === "rrss" || m === "social" ? "social_otros" : "seo_probable";
  if (s === "google" || s === "adwords") return m === "organic" ? "seo" : "google_ads";
  if (s === "meta" || s === "facebook" || s === "fb") return organic ? "social_otros" : "meta_ads";
  if (s === "instagram" || s === "ig") return organic ? "social_instagram" : "meta_ads";
  if (s === "tiktok") return organic ? "social_tiktok" : "tiktok_ads";
  if (s === "linkedin") return organic ? "social_linkedin" : "linkedin_ads";
  if (s === "bing" || s === "microsoft") return m === "organic" ? "seo" : "bing_ads";
  if (s === "youtube" || s === "yt") return /cpc|ppc|paid|ads/.test(m) ? "youtube_ads" : "youtube";
  if (s === "verticales" || s.startsWith("influ") || s.startsWith("referid") || s === "referral")
    return "referral";
  if (s === "eventbrite" || s.includes("evento")) return "eventos";
  if (s === "organico" || s === "organic") return "seo";
  // IAs, partners y el resto como el Center (lo no reconocido, «Probable SEO / GEO»).
  return centerChannel(s);
}

export interface LeadSource {
  key: SourceKey;
  label: string;
  /** Nombre de la campaña (si lo hay) y la fecha de alta del deal. */
  campaign: string | null;
  dealCreatedMs: number | null;
  /** El origen tal cual lo guarda el CRM: «utm_source / utm_medium» (o «Sin UTM»). */
  crm: string | null;
}

/** Un valor de un filtro de Llamadas (campaña u origen en el CRM) con sus llamadas en el periodo. */
export interface CallCampaign {
  /** Para el parámetro `campana` de Llamadas. */
  clave: string;
  nombre: string;
  llamadas: number;
}

/** Calidad de los leads de una fuente (los creados en el periodo). Cuentas, no porcentajes. */
export interface SourceQualityRow {
  fuente: SourceKey | "todas";
  nombre: string;
  leads: number;
  /** Leads con alguna llamada, con alguna contestada y con una conversación de 5 min o más. */
  llamados: number;
  contactados: number;
  conversacion5: number;
  /** Mediana de minutos desde que entra el lead hasta la primera llamada. */
  primera_llamada_min: number | null;
  con_oferta: number;
  ganados: number;
  facturacion: number;
  perdidos: number;
  datos_falsos: number;
  no_contesta: number;
  motivos_perdida: { motivo: string; leads: number }[];
  /** Del análisis con IA de sus llamadas. */
  analizadas: number;
  nota_ia: number | null;
  interes_alto: number;
  objecion_principal: string | null;
  /** Desglose por campaña (o por origen, si no es de pago), de más a menos leads. */
  campanas?: CampaignQualityRow[];
}

/** Una campaña dentro de su fuente: `fuente` es la de la fila madre y `nombre`, la campaña. */
export interface CampaignQualityRow extends Omit<SourceQualityRow, "campanas"> {
  /** Para filtrar sus llamadas (parámetro `campana` de Llamadas). */
  clave: string;
  /** Id de la campaña en Meta, Google o TikTok, si lo hay (y es uno solo). */
  campana_id: string | null;
}

export interface SourceQuality {
  periodo: { desde: string; hasta: string };
  /** Hasta cuándo llegan los datos del CRM (última alta) y de dónde salen. */
  crm_hasta_ms: number | null;
  crm_origen: "crm" | "center" | "hoja" | null;
  total: SourceQualityRow;
  fuentes: SourceQualityRow[];
}
