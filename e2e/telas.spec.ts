import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { MENU } from "../src/lib/telas";
import { comExemplos } from "./apoio";

const TELAS = MENU.flatMap((g) => g.itens);

/** Sem rolagem lateral, nada cortado nem pequeno no celular, e acessível */
async function conferir(page: Page, isMobile: boolean) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, "rolagem lateral").toBeLessThanOrEqual(0);
  if (isMobile) {
    const cortados = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("main *")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !e.closest("[role=tablist]") && !e.closest(".sr-only, thead");
        })
        .slice(0, 5)
        .map((e) => `${e.tagName}.${e.className}`),
    );
    expect(cortados, "conteúdo fora da tela").toEqual([]);
    const pequenos = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("main button, main select, main summary, main input:not([type=checkbox]):not([type=radio]):not([type=file])")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height < 40 && getComputedStyle(e).display !== "inline" && !e.closest(".sr-only, thead");
        })
        .slice(0, 5)
        .map((e) => `${e.tagName} ${e.textContent?.slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}px`),
    );
    expect.soft(pequenos, "alvo de toque pequeno").toEqual([]);
  }
  // a cor se mede com a tela parada: o marcador das abas passa por cima das outras enquanto desliza
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().flatMap((a) => (a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY ? [] : [a.finished]))),
  );
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect
    .soft(
      axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 160)} | ${v.nodes[0]?.failureSummary?.slice(0, 200)}`),
      "acessibilidade",
    )
    .toEqual([]);
}

/** Abas que não abrem sozinhas e precisam passar pelas mesmas regras */
const ABAS = [
  { href: "/locacao/encargos", aba: "Em atraso" },
  { href: "/locacao/encargos", aba: "A Sarto paga" },
  { href: "/financeiro", aba: "Caixa" },
  { href: "/financeiro", aba: "Resultado" },
  { href: "/financeiro", aba: "DRE" },
  { href: "/financeiro", aba: "Plano de contas" },
];

test.describe("todas as telas", () => {
  for (const cheio of [false, true])
    for (const tela of TELAS)
      test(`${tela.href} ${cheio ? "com dados" : "vazia"}`, async ({ page, isMobile }) => {
        const erros: string[] = [];
        page.on("pageerror", (e) => erros.push(e.message));
        page.on("console", (m) => /Content Security Policy|hydrat/i.test(m.text()) && erros.push(m.text()));
        if (cheio) await comExemplos(page);
        await page.goto(tela.href);
        await expect(page.locator("h1").first()).toBeVisible();

        await conferir(page, isMobile);
        expect(erros).toEqual([]);
      });
});

test("aviso da tela Início abre o contrato de que fala, não só a tela", async ({ page }) => {
  await comExemplos(page);
  await page.goto("/");
  await page.locator('a[href^="/locacao?c="]').first().click();
  await expect(page).toHaveURL(/\/locacao\?c=/);
  await expect(page.locator("dialog[open]")).toBeVisible();
});

test.describe("abas das telas", () => {
  for (const { href, aba } of ABAS)
    test(`${href} aba ${aba}`, async ({ page, isMobile }) => {
      const erros: string[] = [];
      page.on("pageerror", (e) => erros.push(e.message));
      await comExemplos(page);
      await page.goto(href);
      await page.getByRole("tab", { name: new RegExp(`^${aba}`) }).click();
      await expect(page.getByRole("tab", { name: new RegExp(`^${aba}`) })).toHaveAttribute("aria-selected", "true");
      await conferir(page, isMobile);
      expect(erros).toEqual([]);
    });
});
