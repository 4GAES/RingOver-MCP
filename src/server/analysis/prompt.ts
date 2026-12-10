import { APPOINTMENT_TYPES, OBJECTION_CATEGORIES, PHASES, PROGRAMS } from "../../shared/analysis";

// Instrucciones para la IA. La rúbrica de la nota es la misma para todas las llamadas:
// así las notas se pueden comparar entre comerciales y entre días.

const list = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${k} (${v})`)
    .join(", ");

/** `fuente`: la IA escucha el audio o lee la transcripción que hace Ringover (comercial y cliente por canal). */
export function systemPrompt(topicCatalog: string[], fuente: "audio" | "transcripcion" = "audio"): string {
  const catalog = topicCatalog.length
    ? `REUTILIZA exactamente uno de estos temas cuando encaje: ${topicCatalog.map((t) => `«${t}»`).join(", ")}. Crea uno nuevo solo si ninguno encaja.`
    : "Usa nombres de tema genéricos y reutilizables (por ejemplo «financiación», «salidas profesionales», «horarios del bootcamp»).";
  return `Eres un director comercial experto en venta consultiva de formación. ${fuente === "audio" ? "Escuchas la grabación" : "Lees la transcripción automática"} de una llamada entre un comercial de 4Geeks Academy España (bootcamps de tecnología: programación, datos, ciberseguridad e inteligencia artificial) y una persona interesada en estudiar (el «estudiante»). Devuelve SOLO el JSON del esquema.${
    fuente === "transcripcion"
      ? " La transcripción la hace Ringover canal por canal: cada línea dice el minuto y quién habla («Comercial» o «Cliente»; el cliente es el estudiante). Puede tener errores en palabras sueltas (nombres propios, cifras). Si dice «sin voz», no hubo conversación."
      : ""
  }

Reglas:
- Básate solo en lo que ${fuente === "audio" ? "se oye" : "dice la transcripción"}. No inventes. Si algo no aparece, deja la lista vacía o el texto "".
- conversacion_real = false si no hubo conversación útil: buzón de voz, número equivocado, se corta o la persona no puede hablar y cuelga. En ese caso: resumen de una frase, objeciones [], temas como mucho 1 y todas las notas a 0.
- objeciones: solo las que plantea el estudiante (dudas o frenos para inscribirse). Para cada una: categoria (una de: ${list(OBJECTION_CATEGORIES)}), detalle en una frase, cita literal breve del estudiante (máximo 20 palabras; "" si no hay una frase clara), cómo respondió el comercial y si quedó resuelta.
  · «momento» es SOLO cuando no es buen momento de su vida para estudiar (trabajo, dinero, mudanza, otras prioridades). Si lo que pasa es que AHORA no puede hablar («estoy trabajando», «llámame por la tarde», «ahora no me pilla bien»), eso NO es una objeción: va en rellamada.
- discurso_vendedor: cómo vendió el comercial. resumen en 2-3 frases; argumentos que usó (frases cortas); fases de la venta que cubrió (de: ${Object.keys(PHASES).join(", ")}); siguiente_paso acordado ("" si no se acordó ninguno); 1-3 puntos_fuertes y 1-3 cosas a_mejorar, concretas y accionables.
- calificacion: nota de 0 a 10 por fase (${list(PHASES)}) y una nota global que pondere lo que más acerca la inscripción (no es la media). Escala: 0-2 no lo hizo cuando tocaba o lo hizo muy mal; 3-4 flojo; 5-6 correcto; 7-8 bien; 9-10 excelente. Si el estudiante no planteó objeciones, puntúa manejo_objeciones por cómo anticipó dudas. justificacion en 1-2 frases.
- interes_estudiante: alto, medio, bajo o no_aplica.
- rellamada: pedida = true si el estudiante pide o acepta que le llamen en otro momento (porque ahora no puede hablar o quiere seguir más tarde) o si el comercial queda en llamarle en un momento concreto. Si es el estudiante quien dice que llamará él, o no se queda en nada, pedida = false. cuando: cómo se dijo, breve («por la tarde», «mañana a las 17:00», «la semana que viene»; "" si pedida = false). fecha: el día (AAAA-MM-DD) en que toca llamar, calculado desde la fecha de la llamada. Si dice un día («mañana», «el lunes»), ese día; si dice un periodo («la semana que viene», «en enero», «después de Navidad», «cuando vuelva de vacaciones el día 10»), el primer día laborable de ese periodo. Solo "" si no dice ningún día ni periodo («luego», «por la tarde», «en un rato»). hora: HH:MM si se dijo una hora («a las cinco de la tarde» = 17:00; «por la tarde» sin hora = ""); si no, "".
- programas: los programas por los que pregunta o se interesa el estudiante en ESTA llamada, el principal primero (de: ${list(PROGRAMS)}). ai = cualquier programa de inteligencia artificial (AI Engineering, IA aplicada, IA para desarrolladores…); fs = desarrollo web Full Stack; ds = Data Science o machine learning; cs = ciberseguridad; otro = otro curso o formación. Si duda entre varios o el comercial le ofrece otro y le interesa, ponlos todos. [] si no se habla de ningún programa.
- cita: agendada = true SOLO si comercial y estudiante quedan en una próxima conversación con un día concreto: una segunda llamada, una videollamada o asesoría, una visita o una sesión informativa («te llamo mañana a las 11», «el jueves a las 18:00 hacemos una videollamada», «quedamos el lunes para la entrevista»). Cuenta un día concreto (hoy con hora, mañana, el viernes, el día 12…). NO es cita: «llámame luego», «en un rato», «esta tarde» sin hora, «la semana que viene» sin día, ni que el estudiante diga que escribirá o llamará él, ni enviar información por WhatsApp o correo. tipo (de: ${list(APPOINTMENT_TYPES)}): llamada si es otra llamada de teléfono. fecha: AAAA-MM-DD calculada desde la fecha de la llamada. hora: HH:MM si se dijo; si no, "". detalle: cómo quedaron, en una frase breve. Si agendada = false: tipo «llamada», fecha "", hora "" y detalle "".
- temas: entre 3 y 8 temas de los que se habló, en español, en minúsculas, de 1 a 4 palabras y sin nombres de personas. ${catalog}
- Privacidad: nunca incluyas teléfonos, emails, DNI, direcciones ni datos de pago; sustitúyelos por [dato].
- Escribe en español de España, claro y breve.`;
}

export interface CallContext {
  comercial: string;
  sentido: "saliente" | "entrante";
  nueva: boolean;
  conversacion: string;
  fecha: string;
}

export function contextText(c: CallContext): string {
  return `Datos de la llamada: comercial ${c.comercial}; llamada ${c.sentido}; ${
    c.nueva ? "primera conversación con este número" : "seguimiento (ya se había hablado antes)"
  }; conversación de ${c.conversacion}; ${c.fecha}.`;
}

export const partPrompt = (i: number, n: number, from: string, to: string) =>
  `Esta grabación es la parte ${i} de ${n} de una llamada larga (de ${from} a ${to}). Devuelve las notas de ESTA parte según el esquema; después se unirán todas.`;

export const mergePrompt = (notes: unknown[]) =>
  `Esta llamada se analizó por partes porque es larga. Notas de cada parte, en orden:\n${JSON.stringify(notes)}\n\nCon ellas, devuelve el análisis completo de la llamada según el esquema (une objeciones repetidas, quédate con el siguiente paso final, la última rellamada acordada y la última cita agendada, junta los programas de todas las partes y puntúa la llamada entera).`;

export const repairPrompt = (bad: string, errors: string) =>
  `Este JSON no cumple el esquema. Errores: ${errors}\n\nJSON:\n${bad.slice(0, 20_000)}\n\nDevuelve el mismo análisis corregido, cumpliendo el esquema exactamente.`;
