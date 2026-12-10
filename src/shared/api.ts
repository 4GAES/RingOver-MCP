// Contrato de la API interna: lo comparten el servidor y el panel.
import type { AppointmentType, CallbackState, Program } from "./analysis";
import type { Metrics } from "./metrics";

import type { LeadSource } from "./sources";

export interface AgentRef {
  id: number;
  name: string;
  initials: string;
  color: string | null;
  email: string | null;
}

/** Un comercial en el selector del panel. */
export interface AgentOption extends AgentRef {
  lastCallMs: number | null;
  /** Llamó en los últimos 60 días o está conectado ahora. */
  active: boolean;
}

export interface PeriodInfo {
  from: string;
  to: string;
  days: number;
  partial: boolean;
  startMs: number;
  endMs: number;
}

export interface CompareInfo extends PeriodInfo {
  label: string;
}

export interface SeriesPoint {
  /** Día (o lunes de la semana si la serie es semanal). */
  day: string;
  m: Metrics;
}

export interface LiveState {
  connected: boolean;
  inCall: boolean;
  snoozed: boolean;
  sinceMs: number;
  seenMs: number;
  fresh: boolean;
}

export interface AgentRow {
  agent: AgentRef;
  current: Metrics;
  previous: Metrics;
  live: LiveState | null;
}

export interface HourPoint {
  hour: number;
  nuevas: number;
  antiguas: number;
  contestadas: number;
}

export type Zone = "corta" | "media" | "larga";

export interface DurationBucket {
  /** Minuto inicial del tramo (30 = "30 min o más"). */
  minute: number;
  count: number;
  zone: Zone;
}

export type PresenceStatus = "ok" | "sin_permiso" | "error" | "pendiente";

export interface DataStatus {
  callsSyncedMs: number | null;
  presenceSyncedMs: number | null;
  presenceStatus: PresenceStatus;
  presenceSinceMs: number | null;
  historyFromMs: number | null;
  backfillRunning: boolean;
  lastError: string | null;
}

export interface Overview {
  period: PeriodInfo;
  compare: CompareInfo;
  totals: Metrics;
  previous: Metrics;
  series: { granularity: "day" | "week"; points: SeriesPoint[] };
  agents: AgentRow[];
  hours: HourPoint[];
  durations: DurationBucket[];
  status: DataStatus;
}

export interface TimelineCall {
  id: number;
  startMs: number;
  endMs: number;
  answered: boolean;
  isNew: boolean;
  talk: number;
  direction: "in" | "out";
  number: string | null;
  contactName: string | null;
}

export interface Timeline {
  day: string;
  startMs: number;
  endMs: number;
  segments: { startMs: number; endMs: number; snoozed: boolean }[];
  calls: TimelineCall[];
}

export interface AgentDetail extends Omit<Overview, "agents"> {
  agent: AgentRef;
  live: LiveState | null;
  timeline: Timeline | null;
}

export interface CallItem {
  id: number;
  startMs: number;
  agent: AgentRef | null;
  direction: "in" | "out";
  answered: boolean;
  state: string | null;
  talk: number;
  total: number;
  ring: number;
  number: string | null;
  contactName: string | null;
  isNew: boolean;
  record: string | null;
  tags: string[];
  /** Si la IA ya la analizó: su nota (null si no hubo conversación real). */
  analysis?: { nota: number | null } | null;
  /** De dónde vino el lead (UTM del deal en el CRM); null si el número no está en el CRM. */
  source?: LeadSource | null;
  /** Si ese contacto compró (deal ganado en el CRM) y esta llamada es de antes de la venta o de ese día. */
  sale?: { wonMs: number; price: number | null } | null;
  /**
   * Pidió que le llamaran en otro momento (según el análisis con IA): cuándo vence y cómo va.
   * «olvidada» = venció hace más de 2 h y nadie le ha vuelto a llamar (🚨).
   */
  callback?: { state: CallbackState; dueMs: number; when: string | null } | null;
  /** Si quedaron en una próxima conversación con día (según el análisis con IA). */
  appointment?: { ms: number; hasTime: boolean; type: AppointmentType; detail: string } | null;
  /** Programas por los que preguntó en la llamada (análisis con IA), el principal primero. */
  programs?: Program[];
}

export interface CallsPage {
  items: CallItem[];
  next: string | null;
  total: number;
}

/** El lead en el CRM (su deal principal): de dónde vino y cómo acabó. */
export interface LeadInfo {
  source: LeadSource | null;
  course: string | null;
  status: string | null;
  stage: string | null;
  offer: string | null;
  offerMs: number | null;
  wonMs: number | null;
  lostReason: string | null;
  price: number | null;
  createdMs: number | null;
  deals: number;
}

/** Transcripción de una llamada: «[m:ss] Comercial: …» / «[m:ss] Cliente: …». */
export interface CallTranscript {
  id: number;
  texto: string;
  /** «ringover»: la hace Ringover; «ia»: la hizo la IA de audio bajo demanda. */
  origen: "ringover" | "ia";
  fecha: string;
}

export interface NumberHistory {
  number: string;
  firstTalkMs: number | null;
  calls: CallItem[];
  lead: LeadInfo | null;
}

export interface LiveTeam {
  agents: { agent: AgentRef; live: LiveState; today: { llamadas: number; tiempo_llamada: number } }[];
  status: DataStatus;
}

/** Usuario tal como lo da 4Geeks Center. */
export interface CenterUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface SessionUser extends CenterUser {
  /** Por dónde entró: cuenta de Center o Google (lista de usuarios de esta app). */
  provider: "center" | "google";
  /** Puede gestionar la lista de usuarios. */
  admin: boolean;
}

export interface UserItem {
  email: string;
  name: string | null;
  role: "admin" | "viewer";
  added_by: string | null;
  created_ms: number;
  last_login_ms: number | null;
  fixed: boolean;
}

// ── MCP: tokens, registro y consumo ──────────────────────────────────────────

export interface McpTokenItem {
  id: string;
  kind: "personal" | "oauth" | "config";
  name: string;
  prefix: string | null;
  owner: { email: string; name: string | null; provider: string };
  clientId: string | null;
  createdMs: number;
  expiresMs: number | null;
  lastUsedMs: number | null;
  lastClient: string | null;
  revokedMs: number | null;
  status: "activo" | "caducado" | "revocado";
  calls30d: number;
  callsToday: number;
}

export type McpCallStatus = "ok" | "error" | "denied" | "rate_limited";

export interface McpCallItem {
  id: number;
  tsMs: number;
  tokenId: string | null;
  tokenName: string | null;
  ownerEmail: string | null;
  client: string | null;
  method: string;
  tool: string | null;
  args: string | null;
  status: McpCallStatus;
  error: string | null;
  durationMs: number;
  bytes: number;
}

export interface McpUsage {
  from: string;
  to: string;
  totals: {
    calls: number;
    errors: number;
    blocked: number;
    avgMs: number;
    p95Ms: number;
    bytes: number;
    approxTokens: number;
    people: number;
    connections: number;
  };
  series: { day: string; ok: number; error: number }[];
  byTool: { tool: string; calls: number; errors: number; avgMs: number; approxTokens: number }[];
  byPerson: { email: string; calls: number; errors: number; approxTokens: number; lastMs: number }[];
  byClient: { client: string; calls: number }[];
  limits: { perMin: number; perDay: number };
}

export interface McpInfo {
  url: string;
  tools: { name: string; title: string; description: string; params: string[] }[];
  prompts: { name: string; title: string; description: string; params: string[] }[];
  resources: { uri: string; name: string; description: string }[];
  limits: { perMin: number; perDay: number };
}

export interface LeadItem {
  id: number;
  created_ms: number;
  nombre: string;
  email: string;
  empresa: string;
  comerciales: string;
  telefono: string | null;
  mensaje: string | null;
  email_sent: number;
  email_error: string | null;
}
