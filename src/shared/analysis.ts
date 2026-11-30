// Análisis de cada llamada con IA: el JSON que ven el panel, la API y el MCP.
// Tipos y etiquetas compartidos (sin dependencias: también va al navegador).

/** Categorías fijas de objeción: lo que permite contar y comparar objeciones entre llamadas. */
export const OBJECTION_CATEGORIES = {
  precio: "Precio",
  financiacion: "Financiación",
  tiempo: "Falta de tiempo",
  horario: "Horario",
  modalidad: "Online o presencial",
  nivel_previo: "Nivel previo",
  empleabilidad: "Encontrar trabajo",
  confianza: "Confianza en la academia",
  alternativas: "Compara con otras opciones",
  decision_compartida: "Lo tiene que consultar",
  momento: "No es buen momento para estudiar",
  contenido: "Contenido del programa",
  idioma: "Idioma",
  otra: "Otra",
} as const;
export type ObjectionCategory = keyof typeof OBJECTION_CATEGORIES;

export const PHASES = {
  apertura: "Apertura",
  descubrimiento: "Detección de necesidades",
  presentacion: "Presentación del programa",
  manejo_objeciones: "Manejo de objeciones",
  cierre: "Cierre y siguiente paso",
} as const;
export type Phase = keyof typeof PHASES;

export const INTEREST = { alto: "Alto", medio: "Medio", bajo: "Bajo", no_aplica: "No aplica" } as const;
export type Interest = keyof typeof INTEREST;

export interface Objection {
  categoria: ObjectionCategory;
  detalle: string;
  /** Frase literal breve del estudiante ("" si no la hay). */
  cita: string;
  respuesta_vendedor: string;
  resuelta: boolean;
}

/**
 * «Llámame en otro momento»: el estudiante pidió (o aceptó) que le llamaran más tarde, o el
 * comercial quedó en llamarle en un momento concreto. No es una objeción: es un compromiso.
 */
export interface CallbackRequest {
  pedida: boolean;
  /** Cómo lo dijo, breve: «por la tarde», «mañana a las 17:00», «la semana que viene». */
  cuando: string;
  /** Día pedido (AAAA-MM-DD) si se puede deducir; "" si no. */
  fecha: string;
  /** Hora pedida (HH:MM) si la dijo; "" si no. */
  hora: string;
}

/** Cómo va una rellamada: aún no toca, ya se le llamó o venció sin que nadie le llamara (🚨). */
export type CallbackState = "pendiente" | "hecha" | "olvidada";

export const CALLBACK_STATES: Record<CallbackState, string> = {
  pendiente: "Pendiente de llamar",
  hecha: "Se le volvió a llamar",
  olvidada: "Nadie le volvió a llamar",
};

/** Lo que devuelve la IA al escuchar la llamada. */
export interface ModelAnalysis {
  conversacion_real: boolean;
  resumen: string;
  interes_estudiante: Interest;
  objeciones: Objection[];
  discurso_vendedor: {
    resumen: string;
    argumentos: string[];
    fases: Phase[];
    siguiente_paso: string;
    puntos_fuertes: string[];
    a_mejorar: string[];
  };
  calificacion: Record<Phase, number> & { nota: number; justificacion: string };
  temas: string[];
  /** Falta en los análisis anteriores al 30-nov-2026 (versión 1). */
  rellamada?: CallbackRequest;
}

/** El JSON de una llamada analizada (versión 1): datos de la llamada + análisis. */
export interface CallAnalysis extends Omit<ModelAnalysis, "calificacion" | "rellamada"> {
  /**
   * 2: con «rellamada» y «No es buen momento» solo para el momento vital. 3: la fecha de la
   * rellamada también cuando dice un periodo («la semana que viene», «después de Navidad»).
   */
  version: 1 | 2 | 3;
  /** Si pidió que le llamaran en otro momento, cuándo vence y cómo va (se calcula al leer). */
  rellamada?: (CallbackRequest & { vence: string | null; estado: CallbackState | null }) | null;
  llamada: {
    id: number;
    fecha: string;
    comercial: string;
    comercial_id: number | null;
    contacto: string | null;
    /** Teléfono en dígitos (con prefijo de país), para cruzarlo con el CRM. */
    contacto_numero: string | null;
    /** Identificador de la llamada en Ringover. */
    call_id: string | null;
    /** URL de la grabación en Ringover (se conserva unos 12 meses). */
    grabacion?: string | null;
    /** De dónde vino el lead (UTM del deal en el CRM). */
    fuente?: { clave: string; nombre: string; campana: string | null } | null;
    /** Si el contacto acabó comprando (deal ganado en el CRM) y la llamada es de hasta el día de la venta. */
    venta?: { fecha: string; importe_eur: number | null } | null;
    sentido: "saliente" | "entrante";
    nueva: boolean;
  };
  duracion: { conversacion_s: number; conversacion: string; total_s: number };
  /** Sin conversación real (buzón, número equivocado…) la nota es null. */
  calificacion: (Record<Phase, number> & { nota: number; justificacion: string }) | null;
  analisis: { modelo: string; fecha: string; coste_usd: number | null };
}

export interface AnalysisStatus {
  enabled: boolean;
  model: string | null;
  minSeconds: number;
  /** Lo que lee la IA: la transcripción de Ringover o el audio de la grabación. */
  source: "audio" | "transcripcion";
  pending: number;
  errors: number;
  analyzedToday: number;
  costTodayUsd: number;
  lastError: string | null;
}

export interface AnalysisList {
  periodo: { desde: string; hasta: string };
  estado: AnalysisStatus;
  /** Llamadas que cumplen el criterio (contestadas ≥ minSeconds con grabación). */
  elegibles: number;
  analizadas: number;
  pendientes: number;
  llamadas: CallAnalysis[];
}

export interface AnalysisSummary {
  periodo: { desde: string; hasta: string };
  analizadas: number;
  con_conversacion: number;
  nota_media: number | null;
  notas_por_fase: Record<Phase, number | null>;
  interes: Record<Interest, number>;
  /** Llamadas en las que pidió que le llamaran en otro momento, y cómo van. */
  rellamadas: { pedidas: number; olvidadas: number; pendientes: number; hechas: number };
  por_comercial: {
    comercial: string;
    comercial_id: number | null;
    llamadas: number;
    nota_media: number | null;
    /** 🚨 Le pidieron que llamara en otro momento, ya pasó y nadie llamó. */
    rellamadas_olvidadas: number;
  }[];
  objeciones: {
    categoria: ObjectionCategory;
    nombre: string;
    veces: number;
    resueltas: number;
    llamadas: number;
    ejemplos: string[];
  }[];
  temas: { tema: string; llamadas: number }[];
  distribucion_notas: { nota: number; llamadas: number }[];
}
