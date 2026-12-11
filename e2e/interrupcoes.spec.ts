import { expect, test } from "@playwright/test";
import { comExemplos } from "./apoio";
import { dadosDemo } from "../src/lib/exemplo.fixture";

// a tela pode sumir a qualquer momento: ligação, bateria, aba fechada em segundo plano
test.describe("interrupções", () => {
  test("cadastro começado volta depois de a aba fechar, e sai ao salvar", async ({ page }) => {
    await comExemplos(page, "socios");
    await page.goto("/pessoas");
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Nome ou razão social/).fill("Pessoa interrompida");
    await page.waitForTimeout(200);
    await page.reload();

    await page.getByRole("button", { name: "Nova pessoa" }).click();
    await expect(g.getByText(/Há alterações não salvas de/)).toBeVisible();
    await expect(g.getByLabel(/^Nome ou razão social/)).toHaveValue("");
    await g.getByRole("button", { name: "Recuperar" }).click();
    await expect(g.getByLabel(/^Nome ou razão social/)).toHaveValue("Pessoa interrompida");
    await g.getByRole("button", { name: "Salvar" }).click();

    await page.reload();
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    await expect(g.getByText(/Há alterações não salvas de/)).toHaveCount(0);
  });

  test("contrato editado e não salvo: descartar volta ao que estava gravado", async ({ page }) => {
    await comExemplos(page, "socios");
    const k = dadosDemo().contratos[0];
    await page.goto(`/locacao?c=${k.id}`);
    const g = page.getByRole("dialog");
    await g.getByRole("tab", { name: "Dados do contrato" }).click();
    await g.getByLabel(/^Bairro/).fill("Bairro digitado e não salvo");
    await page.waitForTimeout(200);
    await page.reload();

    await g.getByRole("tab", { name: "Dados do contrato" }).click();
    await expect(g.getByText(/Há alterações não salvas de/)).toBeVisible();
    await g.getByRole("button", { name: "Descartar" }).click();
    await expect(g.getByText(/Há alterações não salvas de/)).toHaveCount(0);
    await expect(g.getByLabel(/^Bairro/)).toHaveValue(k.bairro);
    await page.reload();
    await expect(g.getByText(/Há alterações não salvas de/)).toHaveCount(0);
  });
});
