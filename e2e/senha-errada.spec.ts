import { expect, test } from "@playwright/test";

/** O painel com a senha única ligada (PAINEL_SENHA de teste) */
const PAINEL = "http://localhost:3458";

test.describe("senha errada", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "computador", "uma rodada basta"));

  test("errar várias vezes não faz esperar 15 minutos: com a senha certa, entra na hora", async ({ page }) => {
    test.setTimeout(60_000);
    const senha = page.getByLabel("Senha do painel");
    // antes, o oitavo erro travava a entrada de todo o escritório por 15 minutos
    for (let i = 0; i < 9; i++) {
      await page.goto(`${PAINEL}/entrar`);
      await senha.fill(`errada ${i}`);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page.getByText("Senha incorreta.")).toBeVisible();
    }
    await expect(page.getByText(/Espere 15 minutos/)).toHaveCount(0);
    await senha.fill("senha-de-teste");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(`${PAINEL}/`);
  });
});
