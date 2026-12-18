import { expect, test } from "@playwright/test";
import { comExemplos } from "./apoio";

test.describe("busca em todo o painel", () => {
  test("acha sem acento, leva para a tela certa e a tela já abre filtrada", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/");
    const abrir = page.getByRole("button", { name: "Buscar em todo o painel" });
    // o botão só aparece depois que o painel abre, que pode demorar com os testes em paralelo
    await expect(abrir).toBeVisible({ timeout: 15_000 });
    await abrir.click();
    const campo = page.getByRole("searchbox", { name: "O que procurar" });
    await expect(campo).toBeFocused();
    // "araujo" acha "Nelson Araújo", o proprietário do card do funil de contrato
    await campo.fill("araujo horizonte");
    const secao = page.getByRole("heading", { name: /Funil de contrato/ });
    await expect(secao).toBeVisible();
    await page
      .getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/locacao\/contratacao$/);
    // o termo vai pela memória da página, não pelo endereço: nome não fica no histórico
    await expect(page.getByRole("searchbox", { name: "Imóvel, código, inquilino ou proprietário" })).toHaveValue("araujo horizonte");
    await expect(page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ })).toBeVisible();
  });

  test("Ctrl+K abre de qualquer tela e diz quando não acha nada", async ({ page, isMobile }) => {
    test.skip(isMobile, "atalho de teclado é do computador");
    await comExemplos(page);
    await page.goto("/certidoes");
    await expect(page.getByRole("heading", { name: "Certidões", level: 1 })).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press("Control+k");
    const campo = page.getByRole("searchbox", { name: "O que procurar" });
    await expect(campo).toBeFocused();
    await campo.fill("zzqx inexistente");
    await expect(page.getByText("Nada encontrado com “zzqx inexistente” nas telas que você pode abrir.")).toBeVisible();
  });

  test("tela sem busca antes agora filtra: aprovações", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/aprovacoes");
    const busca = page.getByRole("searchbox", { name: "Imóvel, pessoa ou fornecedor" });
    await expect(busca).toBeVisible({ timeout: 15_000 });
    await busca.fill("zzqx inexistente");
    await expect(page.getByText("Nada para aprovar com “zzqx inexistente”.")).toBeVisible();
  });
});
