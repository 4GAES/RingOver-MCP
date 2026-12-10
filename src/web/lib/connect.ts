// Enlace que abre en claude.ai «Añadir conector personalizado» con el nombre y la URL ya rellenos.
const CONNECTOR_NAME = "Ringover 4Geeks";
export const claudeConnectorLink = (url: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(
    CONNECTOR_NAME,
  )}&connectorUrl=${encodeURIComponent(url)}`;

// Mensaje para pegar en cualquier chat de Claude. No lleva token: se entra por OAuth,
// así que se puede pegar sin riesgo. Cada Claude sigue la rama que le toca.
export const chatPrompt = (
  url: string,
) => `Conéctame a ${CONNECTOR_NAME}, el MCP de solo lectura con las llamadas del equipo comercial de España.

Servidor: ${url}
Acceso: con mi cuenta (Google o Center), por OAuth. No hace falta token.

· Si estás en claude.ai o en la app de Claude (web, escritorio o móvil), no ejecutes nada ni uses el contenedor. Dame como enlace pulsable esta dirección, que abre «Añadir conector personalizado» ya relleno:
${claudeConnectorLink(url)}
Después pulso Añadir → Conectar, entro con mi cuenta y pulso Permitir acceso. Si el formulario sale vacío, el nombre es «${CONNECTOR_NAME}» y la URL ${url}. Recuérdame activarlo en el chat con «+» → Conectores.

· Si eres Claude Code y puedes ejecutar comandos en mi ordenador, ejecuta:
claude mcp add --transport http --scope user ringover ${url}
Si ya hay un servidor llamado «ringover», pregúntame antes de cambiarlo. Luego dime que escriba /mcp, elija ringover e inicie sesión.

Cuando esté conectado, pregúntame qué quiero saber de las llamadas.`;
