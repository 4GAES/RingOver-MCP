import { expect, test } from "@playwright/test";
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
  const first = page.locator(".bar-list button").first();
  const name = (await first.locator(".bar-label").textContent()) ?? "";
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
  await page.goto(`/llamadas?desde=${lastWorkday()}`);
  await page.getByLabel("Resultado").selectOption("vendidas");
  await expect(page).toHaveURL(/resultado=vendidas/);
  const cup = page.locator("table.calls .sale-cup").first();
  await expect(cup).toBeVisible();
  await expect(cup).toHaveAttribute("aria-label", /Vendida: compró el/);
  await page.goto(`/analisis?desde=${lastWorkday()}`);
  await expect(page.locator("table.ana-table .sale-cup").first()).toBeVisible();
});
