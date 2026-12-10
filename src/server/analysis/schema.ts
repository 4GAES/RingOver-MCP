import { z } from "zod";
import { APPOINTMENT_TYPES, INTEREST, OBJECTION_CATEGORIES, PHASES, PROGRAMS } from "../../shared/analysis";

// Lo que tiene que devolver la IA, validado con Zod. El mismo esquema se le pasa a la IA
// como JSON Schema estricto (structured outputs): no hay que adivinar el formato.

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const score = z.number().min(0).max(10);
const text = (max: number) => z.string().max(max);

export const objectionSchema = z.object({
  categoria: z.enum(keys(OBJECTION_CATEGORIES)),
  detalle: text(400),
  cita: text(300),
  respuesta_vendedor: text(500),
  resuelta: z.boolean(),
});

/** «Llámame en otro momento» (o el comercial quedó en llamarle): no es una objeción. */
export const callbackSchema = z.object({
  pedida: z.boolean(),
  cuando: text(120),
  fecha: text(10),
  hora: text(5),
});

/** Cita agendada: próxima conversación con día concreto. */
export const appointmentSchema = z.object({
  agendada: z.boolean(),
  tipo: z.enum(keys(APPOINTMENT_TYPES)),
  fecha: text(10),
  hora: text(5),
  detalle: text(160),
});

/** Programas por los que pregunta (el principal primero). */
const programsSchema = z.array(z.enum(keys(PROGRAMS))).max(5);

export const modelAnalysisSchema = z.object({
  conversacion_real: z.boolean(),
  resumen: text(1200),
  interes_estudiante: z.enum(keys(INTEREST)),
  objeciones: z.array(objectionSchema).max(12),
  discurso_vendedor: z.object({
    resumen: text(1200),
    argumentos: z.array(text(200)).max(12),
    fases: z.array(z.enum(keys(PHASES))).max(5),
    siguiente_paso: text(400),
    puntos_fuertes: z.array(text(300)).max(5),
    a_mejorar: z.array(text(300)).max(5),
  }),
  calificacion: z.object({
    nota: score,
    apertura: score,
    descubrimiento: score,
    presentacion: score,
    manejo_objeciones: score,
    cierre: score,
    justificacion: text(800),
  }),
  temas: z.array(text(80)).max(10),
  rellamada: callbackSchema,
  programas: programsSchema,
  cita: appointmentSchema,
});

/** Notas de un trozo de una llamada larga (se unen después en el análisis final). */
export const partialNotesSchema = z.object({
  conversacion_real: z.boolean(),
  resumen_parte: text(1200),
  interes_estudiante: z.enum(keys(INTEREST)),
  objeciones: z.array(objectionSchema).max(12),
  argumentos: z.array(text(200)).max(12),
  fases: z.array(z.enum(keys(PHASES))).max(5),
  siguiente_paso: text(400),
  puntos_fuertes: z.array(text(300)).max(5),
  a_mejorar: z.array(text(300)).max(5),
  temas: z.array(text(80)).max(10),
  rellamada: callbackSchema,
  programas: programsSchema,
  cita: appointmentSchema,
});

/** JSON Schema para `response_format` (sin `$schema`, que algunos proveedores rechazan). */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  return rest;
}
