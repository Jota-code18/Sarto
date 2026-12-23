import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { competencia, hoje, maisDias } from "../src/lib/datas";
import type { Dados } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

const h = hoje();
/** Um contrato só, com uma fatura vencida há 20 dias e uma conta de luz atrasada */
const comAtraso = (page: Page, perfil = "juridico", ajuste?: (d: Dados) => void) =>
  comExemplos(page, perfil, (d) => {
    const venceu = maisDias(h, -20);
    d.contratos = [
      {
        ...d.contratos[1],
        id: "k1",
        codigo: "L1",
        imovel: "Casa de teste",
        status: "ativo",
        garantia: "Sem garantia",
        multaPct: 10,
        jurosMes: 1,
        inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "" },
      },
    ];
    d.cobrancas = [{ id: "c1", contratoId: "k1", comp: competencia(venceu), vencimento: venceu, aluguel: 3000, encargos: 0, extra: 0, extraMotivo: "", avisos: [] }];
    d.contasInquilino = [
      {
        id: "ci1",
        contratoId: "k1",
        comp: competencia(venceu),
        itens: {},
        detalhes: { energia: { valor: 150, vencimento: venceu } },
      } as unknown as Dados["contasInquilino"][number],
    ];
    d.despejos = [];
    ajuste?.(d);
  });
const semSobra = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "rolagem lateral").toBeLessThanOrEqual(0);
  const miolo = await page.locator("dialog[open] .overflow-y-auto").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(miolo, "rolagem lateral na gaveta").toBeLessThanOrEqual(1);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => (a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY ? null : a.finished))));
  const axe = await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
};

test("do atraso à notificação: abre o caso, e o aviso some quando a data entra", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await expect(page.getByRole("heading", { name: "Para notificar" })).toBeVisible();
  await expect(page.getByText("20 dias de atraso")).toBeVisible();
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await expect(g.getByLabel("Contrato *")).toHaveValue("k1");
  await expect(g.getByLabel("Advogado")).toHaveValue("Gabi");
  await expect(g.getByText("Liminar possível.")).toBeVisible();
  await g.getByRole("button", { name: "Salvar caso" }).click();

  // aberto e ainda sem notificação: continua na lista, agora levando ao caso
  await page.getByRole("button", { name: "Ver caso de Lia Teste" }).click();
  await g.getByRole("tab", { name: "Dados" }).click();
  await g.getByLabel("Inquilino notificado em").fill(maisDias(h, -1));
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("heading", { name: "Para notificar" })).toBeHidden();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Notificado");
});

test("dívida: multa e juros do contrato, contas do imóvel se marcadas, e o cálculo em PDF", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Custas até agora").fill("200");
  await g.getByRole("tab", { name: "Dívida" }).click();
  const linha = (nome: string) => g.locator("dt", { hasText: nome }).locator("xpath=following-sibling::dd[1]");
  // 3.000 + 300 de multa + 20 de juros
  await expect(linha("Dívida até hoje")).toHaveText(/3\.320,00/);
  await g.getByLabel("Somar estas contas à dívida").check();
  await expect(linha("Dívida até hoje")).toHaveText(/3\.470,00/);
  await expect(linha("Honorários de 10%")).toHaveText(/347,00/);
  await expect(linha("Para quitar dentro da ação")).toHaveText(/4\.017,00/);
  await expect(g.getByText("Salve o caso para gerar o PDF.")).toBeVisible();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();

  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("tab", { name: "Dívida" }).click();
  const destino = await g.getByRole("link", { name: "PDF para a ação" }).getAttribute("href");
  await page.goto(destino ?? "");
  await expect(page.getByRole("heading", { name: "Cálculo discriminado do débito" })).toBeVisible();
  await expect(page.getByText("Total do débito").locator("xpath=following-sibling::td")).toHaveText(/3\.470,00/);
});

test("ação: a citação cria o prazo de 15 dias, que avisa no Início e some ao cumprir", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Inquilino citado em").fill(maisDias(h, -14));
  await expect(g.getByText("Falta a data em que a ação foi proposta.")).toBeVisible();
  await g.getByLabel("Ação proposta em").fill(maisDias(h, -18));
  await g.getByLabel("Número do processo").fill("0000001-34.2026.8.09.0006");
  await expect(g.getByText(/O número do processo não confere/)).toBeVisible();
  await g.getByLabel("Número do processo").fill("00000013320268090006");
  await expect(g.getByText(/O número do processo não confere/)).toBeHidden();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Citado");
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("amanhã");

  await page.goto("/");
  await page
    .getByRole("link", { name: /Inquilino pode quitar a dívida até: amanhã/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/despejos\?caso=/);
  await g.getByRole("button", { name: "Anotar andamento" }).click();
  await g.getByLabel("Texto: anotação 1").fill("Mandado cumprido");
  await g.getByRole("button", { name: "Anotar prazo" }).click();
  await g.getByLabel("Data: prazo anotado 1").fill(maisDias(h, 30));
  await g.getByLabel("Nome: prazo anotado 1").fill("Audiência");
  await semSobra(page);
  await g.getByRole("button", { name: /^Marcar como cumprido: Inquilino pode quitar/ }).click();
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Audiência");
  // o número foi gravado no padrão, e a busca acha pelo processo e pela anotação
  for (const termo of ["0000001-33.2026", "mandado"]) {
    await page.getByRole("searchbox", { name: "Imóvel, inquilino ou processo" }).fill(termo);
    await expect(page.getByRole("button", { name: "Casa de teste" })).toBeVisible();
  }
});

test("a tela fechou no meio: o que foi digitado volta; apagar tem desfazer", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Vara").fill("1ª Vara Cível");
  await page.reload();
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  await g.getByRole("button", { name: "Recuperar" }).click();
  await expect(g.getByLabel("Vara")).toHaveValue("1ª Vara Cível");
  await g.getByRole("button", { name: "Salvar caso" }).click();

  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("button", { name: "Apagar caso" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeHidden();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeVisible();
});

test("encerrar pagando na ação avisa no próximo caso do mesmo inquilino; o comercial não vê a tela", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Como terminou").selectOption({ label: "Dívida quitada dentro da ação" });
  await expect(g.getByLabel("Encerrado em")).toHaveValue(h);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await page.getByRole("tab", { name: /^Encerrados/ }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Encerrado");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  await expect(g.getByText(/já encerrou uma ação pagando/)).toBeVisible();
});

test("quem é do comercial não entra em Ações de despejo", async ({ page }) => {
  await comAtraso(page, "comercial");
  await page.goto("/despejos");
  await expect(page.getByText(/não faz parte do perfil/)).toBeVisible();
});
