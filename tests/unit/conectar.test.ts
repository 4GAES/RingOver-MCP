import { describe, expect, it } from "vitest";
import { chatPrompt, claudeConnectorLink } from "../../src/web/lib/connect";

const URL_MCP = "https://ringover.duckdns.org/mcp";

describe("Mensaje para pegar en un chat de Claude", () => {
  const msg = chatPrompt(URL_MCP);

  it("no lleva ningún token: se puede pegar en cualquier chat", () => {
    expect(msg).not.toMatch(/rgo_[a-z]_/);
    expect(msg).not.toMatch(/Bearer/i);
    expect(msg).not.toMatch(/--header/);
  });

  it("da a claude.ai el enlace que abre el conector ya relleno", () => {
    const link = claudeConnectorLink(URL_MCP);
    expect(msg).toContain(link);
    const u = new URL(link);
    expect(u.origin).toBe("https://claude.ai");
    expect(u.searchParams.get("modal")).toBe("add-custom-connector");
    expect(u.searchParams.get("connectorName")).toBe("Ringover 4Geeks");
    expect(u.searchParams.get("connectorUrl")).toBe(URL_MCP);
  });

  it("da a Claude Code el comando sin token, para entrar con OAuth", () => {
    expect(msg).toContain(`claude mcp add --transport http --scope user ringover ${URL_MCP}`);
  });
});
