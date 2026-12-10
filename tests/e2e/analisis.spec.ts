import { expect, test } from "@playwright/test";
import { addDays } from "../../src/shared/time";
import { lastWorkday, loggedIn } from "./helpers";

// Análisis de cada llamada con IA (con los análisis de la demo; sin clave de OpenRouter).

test("la página Análisis resume objeciones, temas y notas, y abre el análisis de una llamada", async ({
  page,
}) => {
  await loggedIn(page);
  const day = lastWorkday();
  await page.goto(`/analisis?desde=${day}`);
  await expect(page.getByText("El análisis con IA está desactivado")).toBeVisible();
  await expect(
    page.locator(".stat", { hasText: "Llamadas analizadas" }).locator(".stat-value"),
  ).not.toHaveText("0");
  await expect(page.getByRole("heading", { name: "Objeciones más frecuentes" })).toBeVisible();
  const rows = page.locator("table.ana-table tbody tr");
  await expect(rows.first()).toBeVisible();

  // Filtrar por una objeción desde la lista.
  const first = page.locator(".obj-row").first();
  const name = (await first.locator(".obj-name").textContent()) ?? "";
  await first.click();
  await expect(page).toHaveURL(/objecion=/);
  await expect(rows.first().locator(".chip", { hasText: name })).toBeVisible();

  // El análisis completo en el panel lateral, con su JSON.
  await rows.first().click();
  const drawer = page.getByRole("dialog", { name: "Análisis de la llamada" });
  await expect(drawer.getByRole("heading", { name: /Calificación/ })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: /Objeciones del estudiante/ })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Discurso del comercial" })).toBeVisible();
  await drawer.getByRole("button", { name: "Ver" }).click();
  await expect(drawer.locator(".analysis-json")).toContainText('"objeciones"');
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});

test("«Descargar JSON» baja el análisis del día como fichero", async ({ page }) => {
  await loggedIn(page);
  const day = lastWorkday();
  await page.goto(`/analisis?desde=${day}`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descargar JSON" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`analisis-llamadas-${day}.json`);
  const body = JSON.parse(await (await page.request.get(`/api/analisis?from=${day}&descargar=1`)).text());
  expect(body.llamadas.length).toBeGreaterThan(0);
  expect(body.llamadas[0]).toHaveProperty("calificacion");
  expect(body.llamadas[0]).toHaveProperty("temas");
});

test("en Llamadas, la nota de la IA abre el análisis de esa llamada", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}&resultado=contestadas&duracion=entre5y15`);
  const score = page.locator("table.calls button.score").first();
  await expect(score).toBeVisible();
  await score.click();
  await expect(page.getByRole("dialog", { name: "Análisis de la llamada" })).toContainText(
    "Discurso del comercial",
  );
});

test("la ficha de una llamada enseña su transcripción de Ringover (quién habla y en qué minuto)", async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}&resultado=contestadas&duracion=entre5y15`);
  await page.locator("table.calls button.score").first().click();
  const dialog = page.getByRole("dialog", { name: "Análisis de la llamada" });
  await dialog.getByText("Transcripción", { exact: true }).click();
  const lines = dialog.locator(".transcript-lines li");
  await expect(lines.first()).toContainText("Comercial");
  await expect(lines.first()).toContainText("0:01");
  await expect(dialog.locator(".transcript-lines li.client").first()).toContainText("Cliente");
});

test("la copa marca las llamadas en las que se vendió: en Resultado (Llamadas) y en Interés (Análisis)", async ({
  page,
}) => {
  await loggedIn(page);
  // Dos semanas: en la demo no todos los días hay una venta.
  const range = `desde=${addDays(lastWorkday(), -13)}&hasta=${lastWorkday()}`;
  await page.goto(`/llamadas?${range}`);
  await page.getByLabel("Resultado").selectOption("vendidas");
  await expect(page).toHaveURL(/resultado=vendidas/);
  const cup = page.locator("table.calls .sale-cup").first();
  await expect(cup).toBeVisible();
  await expect(cup).toHaveAttribute("aria-label", /Vendida: compró el/);
  await page.goto(`/analisis?${range}`);
  await expect(page.locator("table.ana-table .sale-cup").first()).toBeVisible();
});

test("nada se sale en portátiles: ni las tarjetas de Análisis (con una cita larga) ni ninguna pantalla", async ({
  page,
}) => {
  await loggedIn(page);
  const day = lastWorkday();
  for (const width of [1000, 1180]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/analisis?desde=${day}`);
    await page.locator(".obj-quote").first().waitFor();
    // Una cita real de varias líneas: se parte en la tarjeta, no la ensancha.
    await page
      .locator(".obj-quote")
      .first()
      .evaluate((el) => {
        el.textContent = `«${"lo que no me has comentado es que el tema de la financiación ".repeat(6)}»`;
      });
    const cards = await page
      .locator(".grid-2 .card")
      .evaluateAll((cs) => cs.map((c) => c.scrollWidth - c.clientWidth));
    expect(cards.every((o) => o <= 0)).toBe(true);
    for (const path of [
      `/?desde=${day}`,
      `/llamadas?desde=${day}`,
      `/analisis?desde=${day}`,
      "/fuentes",
      "/ia",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${path} a ${width} px`).toBeLessThanOrEqual(0);
    }
  }
});

test("el panel lateral del análisis se ve entero: ni el JSON ni la transcripción obligan a desplazarse de lado", async ({
  page,
}) => {
  await loggedIn(page);
  for (const width of [1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/analisis?desde=${lastWorkday()}`);
    await page.locator("table.ana-table tbody tr").first().click();
    const drawer = page.getByRole("dialog", { name: "Análisis de la llamada" });
    await drawer.getByRole("button", { name: "Ver" }).click();
    await drawer.locator("summary", { hasText: "Transcripción" }).click();
    await expect(drawer.locator(".transcript-lines li").first()).toBeVisible();
    const wide = await drawer.evaluate((root) =>
      [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))]
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
        .map((el) => `${el.tagName}.${el.className} ${el.clientWidth}/${el.scrollWidth}`),
    );
    expect(wide, `a ${width} px`).toEqual([]);
    await page.keyboard.press("Escape");
  }
});

test("🚨 quien pidió que le llamaran en otro momento y nadie le llamó: en Análisis, en Llamadas y en Resumen", async ({
  page,
}) => {
  await loggedIn(page);
  const day = lastWorkday();
  await page.goto(`/analisis?desde=${day}`);
  const tile = page.locator(".ana-stats .stat", { hasText: "Rellamadas olvidadas" });
  await expect(tile.locator(".stat-value")).not.toHaveText("0");
  const n = Number(await tile.locator(".stat-value").textContent());

  // En la tabla del análisis lleva el aviso, y su ficha explica qué pidió.
  await page
    .locator("table.ana-table tr", { has: page.locator(".cb-flag.olvidada") })
    .first()
    .click();
  const drawer = page.getByRole("dialog", { name: "Análisis de la llamada" });
  await expect(drawer.locator(".cb-note.olvidada")).toContainText("nadie le ha vuelto a llamar");
  await page.keyboard.press("Escape");

  // La tarjeta lleva a esas llamadas, todas con 🚨.
  await tile.click();
  await expect(page).toHaveURL(/resultado=olvidadas/);
  const rows = page.locator("table.calls tbody tr");
  await expect(rows).toHaveCount(n);
  await expect(rows.filter({ hasNot: page.locator(".cb-flag.olvidada") })).toHaveCount(0);
  await expect(rows.first().locator(".cb-flag")).toHaveAttribute("aria-label", /Pidió que le llamaran/);

  // Y cuenta en las mediciones del Resumen (equipo y por comercial).
  await page.goto(`/?desde=${day}`);
  await expect(page.locator('.kpi[data-metric="rellamadas_olvidadas"] .kpi-value')).toHaveText(String(n));
  await expect(page.locator("table").getByRole("button", { name: /Olvidadas/ })).toBeVisible();
});
