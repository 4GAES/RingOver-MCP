import { localHour } from "../../shared/time";
import type { ActiveCampaign } from "../crm/activecampaign";
import { type DB, setState } from "../db";
import { errMsg, log } from "../log";
import { type RingoverClient, RingoverError } from "../ringover/client";
import { backfill, reconcile, syncIncremental, upsertAgent } from "./calls";
import { type CampaignMap, type CenterQuery, syncCenterLeads } from "./center-leads";
import { syncCrmLeads } from "./crm-leads";
import { assignLeadSources, type SheetOptions, syncLeadSources } from "./lead-sources";
import { recordPresence, SAMPLE_MS } from "./presence";
import { syncTranscripts } from "./transcripts";

/** De dónde sale el origen de cada lead: el CRM (preferido), 4Geeks Center o la hoja S2L. */
export interface LeadOrigin {
  /** ActiveCampaign y, opcional, los nombres de campañas del Center. */
  crm?: { client: ActiveCampaign; campaigns?: () => Promise<CampaignMap> };
  center?: CenterQuery;
  sheet?: SheetOptions;
  /** Cada cuánto se actualiza (por defecto, 1 h). */
  everyMs?: number;
}

export type PresenceStatus = "ok" | "sin_permiso" | "error" | "pendiente";

export interface SyncStatus {
  running: boolean;
  lastCallsSyncMs: number | null;
  lastCallsError: string | null;
  presence: PresenceStatus;
  presenceError: string | null;
  backfillRunning: boolean;
}

/** Orquesta las tareas periódicas. Cada tarea tiene su propio cerrojo: nunca se solapan. */
export class Scheduler {
  readonly status: SyncStatus = {
    running: false,
    lastCallsSyncMs: null,
    lastCallsError: null,
    presence: "pendiente",
    presenceError: null,
    backfillRunning: false,
  };
  private timers: NodeJS.Timeout[] = [];
  private locks = new Set<string>();
  private lastReconcileDay = "";

  constructor(
    private readonly db: DB,
    private readonly client: RingoverClient,
    /** Origen de cada lead (opcional). */
    private readonly leadOrigin?: LeadOrigin,
    /** Transcripciones de Ringover: cuántos días atrás se traen la primera vez. */
    private readonly transcriptsBackfillDays = 90,
  ) {}

  start() {
    this.status.running = true;
    void this.users();
    void this.calls();
    void this.presence();
    void this.history();
    void this.transcripts();
    this.every(SAMPLE_MS, () => this.presence());
    this.every(15 * 60_000, () => this.transcripts());
    // Cada 3 min en horario de oficina (7-22 h Madrid), cada 30 min fuera.
    this.every(60_000, () => {
      const h = localHour(Date.now());
      const minute = new Date().getMinutes();
      const office = h >= 7 && h < 22;
      if ((office && minute % 3 === 0) || minute % 30 === 0) return this.calls();
    });
    this.every(6 * 3600_000, () => this.users());
    if (this.leadOrigin) {
      void this.leadSources();
      this.every(this.leadOrigin.everyMs ?? 3600_000, () => this.leadSources());
    }
    // Repaso nocturno de los últimos días a las 3 h.
    this.every(10 * 60_000, () => {
      const now = Date.now();
      const day = new Date(now).toISOString().slice(0, 10);
      if (localHour(now) === 3 && this.lastReconcileDay !== day) {
        this.lastReconcileDay = day;
        return this.locked("reconcile", () => reconcile(this.db, this.client));
      }
    });
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.status.running = false;
  }

  private every(ms: number, fn: () => unknown) {
    this.timers.push(setInterval(() => void fn(), ms));
  }

  private async locked<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
    if (this.locks.has(name)) return undefined;
    this.locks.add(name);
    try {
      return await fn();
    } catch (e) {
      log.error(`tarea ${name} falló`, { error: errMsg(e) });
      return undefined;
    } finally {
      this.locks.delete(name);
    }
  }

  /** Sincronización incremental de llamadas (también se lanza a mano desde el panel). */
  calls(): Promise<number | undefined> {
    return this.locked("calls", async () => {
      try {
        const n = await syncIncremental(this.db, this.client);
        // Las llamadas nuevas heredan la fuente de su lead (el cruce completo va con cada actualización).
        assignLeadSources(this.db, Date.now() - 3 * 86400_000);
        this.status.lastCallsSyncMs = Date.now();
        this.status.lastCallsError = null;
        if (n) log.info("llamadas sincronizadas", { n });
        return n;
      } catch (e) {
        this.status.lastCallsError = errMsg(e);
        throw e;
      }
    });
  }

  private presence() {
    return this.locked("presence", async () => {
      try {
        const list = await this.client.presences();
        recordPresence(this.db, list);
        this.status.presence = "ok";
        this.status.presenceError = null;
      } catch (e) {
        const status = e instanceof RingoverError ? e.status : null;
        this.status.presence = status === 401 || status === 403 ? "sin_permiso" : "error";
        this.status.presenceError = errMsg(e);
        setState(this.db, "presence_status", this.status.presence);
        if (this.status.presence !== "sin_permiso") throw e;
      }
    });
  }

  /**
   * Origen de cada lead. Si la fuente falla se quedan los últimos datos buenos: no se cambia a
   * otra (el Center o la hoja van con retraso y taparían datos más recientes).
   */
  private leadSources() {
    return this.locked("lead-sources", async () => {
      const o = this.leadOrigin;
      if (o?.crm) await syncCrmLeads(this.db, o.crm.client, { campaigns: o.crm.campaigns });
      else if (o?.center) await syncCenterLeads(this.db, o.center);
      else if (o?.sheet) await syncLeadSources(this.db, o.sheet);
    });
  }

  /** Transcripciones que ya hace Ringover (las de pago con IA ya no hacen falta para transcribir). */
  private transcripts() {
    return this.locked("transcripts", () =>
      syncTranscripts(this.db, this.client, { backfillDays: this.transcriptsBackfillDays }),
    );
  }

  private users() {
    return this.locked("users", async () => {
      try {
        const users = await this.client.users();
        for (const u of users) upsertAgent(this.db, u);
      } catch (e) {
        // Sin permiso de Monitoring solo vemos nuestro usuario: los nombres salen de las llamadas.
        log.warn("no se pudo leer la lista de usuarios", { error: errMsg(e) });
      }
    });
  }

  private history() {
    return this.locked("backfill", async () => {
      this.status.backfillRunning = true;
      try {
        await backfill(this.db, this.client);
      } finally {
        this.status.backfillRunning = false;
      }
    });
  }
}
