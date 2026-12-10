import { expect, test } from "@playwright/test";
import { lastWorkday, loggedIn } from "./helpers";

// Fuente del lead (ordenar y filtrar) y reproductor de grabaciones.

test("en Llamadas se ordena por fuente o por fecha y se filtra por fuente", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}`);
  const rows = page.locator("table.calls tbody tr");
  await expect(rows.first()).toBeVisible();

  await page
    .locator("table.calls")
    .getByRole("button", { name: /^Fuente/ })
    .click();
  await expect(page).toHaveURL(/orden=fuente/);
  await expect(rows.first().locator(".chip.src")).toHaveText("Google Ads");

  await page
    .locator("table.calls")
    .getByRole("button", { name: /^Fecha/ })
    .click();
  await expect(page).not.toHaveURL(/orden=fuente/);
  await page
    .locator("table.calls")
    .getByRole("button", { name: /^Fecha/ })
    .click();
  await expect(page).toHaveURL(/orden=fecha_asc/);

  await page.getByLabel("Fuente").selectOption("tiktok_ads");
  await expect(page).toHaveURL(/fuente=tiktok_ads/);
  const chips = rows.locator(".chip.src");
  await expect(chips.first()).toHaveText("TikTok Ads");
  await expect(chips.filter({ hasNotText: "TikTok Ads" })).toHaveCount(0);
});

test("en Análisis se ordena por fuente y por nota", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/analisis?desde=${lastWorkday()}`);
  const table = page.locator("table.ana-table");
  await table.getByRole("button", { name: /^Fuente/ }).click();
  await expect(table.locator("tbody tr").first().locator(".chip.src")).toHaveText("Google Ads");
  await table.getByRole("button", { name: /^Nota/ }).click();
  const first = Number(
    (await table.locator("tbody tr").first().locator(".score").textContent())?.replace(",", "."),
  );
  const second = Number(
    (await table.locator("tbody tr").nth(1).locator(".score").textContent())?.replace(",", "."),
  );
  expect(first).toBeGreaterThanOrEqual(second);
});

test("▶ abre el reproductor abajo y sigue ahí al cambiar de pantalla", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}&resultado=contestadas&duracion=entre5y15`);
  await page.locator("table.calls").getByRole("button", { name: "Escuchar la grabación" }).first().click();
  const player = page.getByRole("region", { name: "Reproductor de la grabación" });
  await expect(player).toBeVisible();
  await expect(player.getByRole("slider", { name: "Posición en la grabación" })).toBeAttached();
  await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Análisis" }).click();
  await expect(player).toBeVisible();
  await player.getByRole("button", { name: "Cerrar el reproductor" }).click();
  await expect(player).toHaveCount(0);
});

test("el enlace «escuchar» de la IA abre esa llamada en el reproductor", async ({ page }) => {
  await loggedIn(page);
  const day = lastWorkday();
  const list = await (await page.request.get(`/api/analisis?from=${day}`)).json();
  const a = list.llamadas.find((x: { llamada: { grabacion: string | null } }) => x.llamada.grabacion);
  await page.goto(`/llamadas?desde=${day}&escuchar=${a.llamada.id}`);
  const player = page.getByRole("region", { name: "Reproductor de la grabación" });
  await expect(player).toContainText(a.llamada.comercial);
  await expect(page).not.toHaveURL(/escuchar=/);
});

test("Fuentes compara la calidad de los leads por fuente y lleva a sus llamadas", async ({ page }) => {
  await loggedIn(page);
  await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Fuentes" }).click();
  await expect(page).toHaveURL(/\/fuentes\?.*desde=/); // por defecto, 30 días
  const table = page.locator("table.src-table");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  await expect(table.locator("tfoot")).toContainText("Todas las fuentes");
  await table.getByRole("button", { name: /^Conversión/ }).click();
  await expect(table.getByRole("columnheader", { name: /Conversión/ })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await table.getByRole("link", { name: "Google Ads" }).click();
  await expect(page).toHaveURL(/\/llamadas\?.*fuente=google_ads/);
});

test("debajo de cada fuente salen sus campañas; se pliegan y se ven todas", async ({ page }) => {
  await loggedIn(page);
  await page.goto("/fuentes");
  const table = page.locator("table.src-table");
  const meta = table
    .locator("tbody.src-group")
    .filter({ has: page.getByRole("link", { name: "Meta Ads (FB/IG)" }) });
  // Abierto por defecto: las 5 campañas con más leads y «Ver 2 campañas más».
  await expect(meta.locator("tr.camp-row")).toHaveCount(5);
  await expect(meta).toContainText("4GA-ES-META-");
  await meta.getByRole("button", { name: "Ver 2 campañas más" }).click();
  await expect(meta.locator("tr.camp-row")).toHaveCount(7);
  await expect(meta).toContainText("Sin campaña ni origen");
  // Las campañas se ordenan como las fuentes (por leads, de más a menos).
  const leads = await meta.locator("tr.camp-row td:nth-child(2)").allTextContents();
  const n = leads.map((x) => Number(x.replace(/\D/g, "")));
  expect(n).toEqual([...n].sort((a, b) => b - a));
  // En lo que no es de pago, el desglose es por origen.
  const seo = table
    .locator("tbody.src-group")
    .filter({ has: page.getByRole("link", { name: "Probable SEO / GEO" }) });
  await expect(seo).toContainText("orígenes");
  await expect(seo).toContainText("full-stack");
  // Plegar una fuente y luego todas.
  await meta.getByRole("button", { name: /^Plegar las 7 campañas de Meta/ }).click();
  await expect(meta.locator("tr.camp-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Plegar campañas" }).click();
  await expect(table.locator("tr.camp-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Desplegar campañas" }).click();
  await expect(meta.locator("tr.camp-row")).toHaveCount(7);
});

test("en Fuentes se ve toda la tabla sin desplazar a los lados (portátil de 1280 px)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loggedIn(page);
  await page.goto("/fuentes");
  await page.locator("tr.camp-row").first().waitFor();
  const m = await page
    .locator(".table-scroll")
    .evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(m.scroll).toBeLessThanOrEqual(m.client);
});

test("en Llamadas, la campaña sale debajo de la fuente y se filtra por ella", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}`);
  await page.getByLabel("Fuente").selectOption("meta_ads");
  const camp = page.getByLabel("Campaña");
  await expect(camp).toBeVisible();
  // La primera campaña con nombre («Sin campaña ni origen» no lleva texto debajo de la fuente).
  const labels = await camp.locator("option").allTextContents();
  const index = labels.findIndex((l, i) => i > 0 && !l.startsWith("Sin campaña"));
  const name = (labels[index] ?? "").replace(/ \([\d.]+\)$/, "");
  await camp.selectOption({ index });
  await expect(page).toHaveURL(/campana=/);
  const rows = page.locator("table.calls tbody tr");
  await expect(rows.first().locator(".src-camp")).toHaveText(name);
  await expect(rows.locator(".src-camp").filter({ hasNotText: name })).toHaveCount(0);
  // Al cambiar de fuente, la campaña se olvida.
  await page.getByLabel("Fuente").selectOption("google_ads");
  await expect(page).not.toHaveURL(/campana=/);
  await expect(page.getByLabel("Campaña")).toHaveValue("");
});

test("una campaña de Fuentes lleva a sus llamadas", async ({ page }) => {
  await loggedIn(page);
  await page.goto("/fuentes");
  const link = page.locator("tr.camp-row a.camp-name").first();
  const name = (await link.textContent()) ?? "";
  await link.click();
  await expect(page).toHaveURL(/\/llamadas\?.*campana=/);
  await expect(page.getByLabel(/^(Campaña|Origen)$/)).toBeVisible();
  const camps = page.locator("table.calls tbody tr .src-camp");
  if (await camps.count()) await expect(camps.first()).toHaveText(name);
});

test("YouTube sale aparte: anuncios (con su campaña) y orgánico", async ({ page }) => {
  await loggedIn(page);
  await page.goto("/fuentes");
  const table = page.locator("table.src-table");
  const ads = table
    .locator("tbody.src-group")
    .filter({ has: page.getByRole("link", { name: "YouTube Ads" }) });
  await expect(ads).toContainText("ES-Youtube-Video-FS");
  await expect(table.getByRole("link", { name: "YouTube orgánico" })).toBeVisible();
  await page.goto(`/llamadas?desde=${lastWorkday()}`);
  await page.getByLabel("Fuente").selectOption("youtube_ads");
  await expect(page.getByLabel("Campaña")).toContainText("ES-Youtube-Video-FS");
  await expect(page.locator("table.calls tbody tr .chip.src").first()).toHaveText("YouTube Ads");
});

test("en Llamadas se filtra por el origen tal cual en el CRM, y la ficha lo enseña", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}`);
  const origin = page.getByLabel("Origen en el CRM");
  const label = (await origin.locator("option", { hasText: "google / cpc" }).first().textContent()) ?? "";
  await origin.selectOption({ label });
  await expect(page).toHaveURL(/origen=google/);
  const chips = page.locator("table.calls tbody tr .chip.src");
  await expect(chips.first()).toBeVisible();
  // google / cpc son anuncios de Google (algunos vistos en YouTube).
  // Espera a que llegue la lista filtrada (sin contar la de antes de filtrar).
  await expect(chips.filter({ hasNotText: /^(Google Ads|YouTube Ads)$/ })).toHaveCount(0);
  await page.locator(".contact button").first().click();
  const lead = page.getByRole("dialog").getByRole("region", { name: "El lead en el CRM" });
  await expect(lead).toContainText("google / cpc");
});

test("la ficha de un número dice de dónde vino el lead y cómo acabó", async ({ page }) => {
  await loggedIn(page);
  await page.goto(`/llamadas?desde=${lastWorkday()}&fuente=google_ads`);
  await page.locator(".contact button").first().click();
  const lead = page.getByRole("dialog").getByRole("region", { name: "El lead en el CRM" });
  await expect(lead.locator(".chip.src")).toHaveText("Google Ads");
  await expect(lead).toContainText("Curso");
});
