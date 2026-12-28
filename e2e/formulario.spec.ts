import { expect, test } from "@playwright/test";
import { comExemplos } from "./apoio";

test("no funil, a explicação da seção fica no ícone de informação", async ({ page }) => {
  await comExemplos(page, "socios");
  await page.goto("/locacao/contratacao");
  await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados", exact: true }).click();
  const dica = g.getByRole("tooltip").filter({ hasText: "Quem vai alugar e quem vai morar." });
  await expect(g.getByText("Quem vai alugar e quem vai morar.", { exact: false })).toBeHidden();
  const botao = g.getByRole("button", { name: "Sobre Inquilino" });
  await botao.click();
  await expect(dica).toBeVisible();
  // o Esc fecha só o balão, mesmo com o mouse em cima; o card continua aberto
  await page.keyboard.press("Escape");
  await expect(dica).toBeHidden();
  await expect(botao).toBeVisible();
});
