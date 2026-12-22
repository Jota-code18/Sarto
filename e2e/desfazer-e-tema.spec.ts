import { expect, type Page, test } from "@playwright/test";
import { comExemplos } from "./apoio";

const coluna = (page: Page, nome: string) => page.getByRole("region", { name: nome, exact: true });
/** o card como ficou guardado neste navegador: a cópia mora no IndexedDB (copiaLocal.ts); o localStorage é só o de antes da mudança */
const guardado = (page: Page) =>
  page.evaluate(async () => {
    type Estado = { state?: { dados?: { contratacoes?: { id: string; coluna: string; entrouEm: string }[] } } };
    const doIdb = await new Promise<Estado | undefined>((ok) => {
      const pedido = indexedDB.open("sarto-copia");
      // chegou antes do painel: não cria o banco vazio, senão o painel não grava e avisa "Sem espaço" no lugar do Desfazer
      pedido.onupgradeneeded = () => pedido.transaction?.abort();
      pedido.onerror = () => ok(undefined);
      pedido.onsuccess = () => {
        const db = pedido.result;
        if (!db.objectStoreNames.contains("copia")) return ok(undefined);
        const ler = db.transaction("copia").objectStore("copia").get("sarto-painel");
        ler.onerror = () => ok(undefined);
        ler.onsuccess = () => ok((ler.result as { valor?: Estado } | undefined)?.valor);
      };
    });
    const e = doIdb ?? (JSON.parse(localStorage.getItem("sarto-painel") ?? "{}") as Estado);
    return e.state?.dados?.contratacoes?.find((c) => c.id === "ctl_0");
  });

test.describe("desfazer a mudança de coluna", () => {
  test("o aviso traz Desfazer e o card volta como estava, com a data de entrada na coluna", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/locacao/contratacao");
    const antes = await guardado(page);
    expect(antes?.coluna).toBe("analise");
    const card = coluna(page, "Análise jurídica (24h)").getByRole("button", { name: /Ap\. 703/ });
    await card.focus();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(coluna(page, "Contrato em confecção jurídica (24h)").getByRole("button", { name: /Ap\. 703/ })).toBeVisible();
    await expect(page.getByText("Ap. 703 Ed. Horizonte foi para Contrato em confecção jurídica (24h).")).toBeVisible();
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByText("Desfeito.")).toBeVisible();
    await expect(coluna(page, "Análise jurídica (24h)").getByRole("button", { name: /Ap\. 703/ })).toBeVisible();
    // o card volta inteiro: a hora em que tinha entrado na análise não vira "agora"
    await expect.poll(async () => (await guardado(page))?.entrouEm).toBe(antes?.entrouEm);
    await expect.poll(async () => (await guardado(page))?.coluna).toBe("analise");
  });

  test("Ctrl+Z desfaz enquanto o aviso está na tela", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/locacao/contratacao");
    await coluna(page, "Análise jurídica (24h)")
      .getByRole("button", { name: /Ap\. 703/ })
      .focus();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(coluna(page, "Contrato em confecção jurídica (24h)").getByRole("button", { name: /Ap\. 703/ })).toBeFocused();
    await page.keyboard.press("Control+z");
    // o foco volta para o card, na coluna de antes
    await expect(coluna(page, "Análise jurídica (24h)").getByRole("button", { name: /Ap\. 703/ })).toBeFocused();
  });
});

test.describe("modo escuro", () => {
  test("liga no menu, fica guardado neste aparelho e a impressão não muda", async ({ page, isMobile }) => {
    await comExemplos(page);
    await page.goto("/");
    const fundo = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(await fundo()).toBe("rgb(245, 245, 244)");
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    const chave = page.getByRole("switch", { name: "Modo escuro" });
    // o menu só aparece depois que o painel abre, que pode demorar com os testes em paralelo
    await expect(chave).toBeVisible({ timeout: 15_000 });
    await expect(chave).toHaveAttribute("aria-checked", "false");
    await chave.click();
    await expect(chave).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveAttribute("data-tema", "escuro");
    await expect.poll(fundo).toBe("rgb(22, 22, 21)");
    // depois de recarregar, a página já vem escura do servidor
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-tema", "escuro");
    expect(await fundo()).toBe("rgb(22, 22, 21)");
    // o menu lateral segue escuro e o texto do painel fica claro
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe("rgb(236, 236, 234)");
    // na impressão, as cores voltam às de papel: fundo branco e texto carvão
    await page.emulateMedia({ media: "print" });
    expect(await fundo()).toBe("rgb(255, 255, 255)");
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe("rgb(38, 38, 38)");
    await page.emulateMedia({ media: "screen" });
    // sem rolagem lateral em 360 px
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // desliga
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("switch", { name: "Modo escuro" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-tema", "escuro");
    await page.reload();
    await expect(page.locator("html")).not.toHaveAttribute("data-tema", "escuro");
  });
});
