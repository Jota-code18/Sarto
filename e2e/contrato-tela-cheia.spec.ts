import { expect, type Locator, type Page, test } from "@playwright/test";
import type { ContratacaoLocacao } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

// pessoas e imóveis inventados
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
const png = (name: string) => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
});
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const celular = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
/** Quanto o miolo da gaveta ainda tem para rolar */
const sobra = (g: Locator) =>
  g.evaluate((d) => {
    const miolo = d.querySelector(".overflow-y-auto") as HTMLElement;
    return miolo.scrollHeight - miolo.clientHeight;
  });
/** Um card do funil já salvo, com inquilino e fiador, e os documentos escolhidos */
async function comCard(page: Page, x: Partial<ContratacaoLocacao> = {}, perfil = "locacao") {
  await comExemplos(page, perfil, (d) => {
    const c = d.contratacoes[0];
    d.documentos = [];
    d.contratacoes = [
      {
        ...c,
        id: "ctl_cheia",
        imovel: "Casa da tela cheia",
        coluna: "proposta",
        entrouEm: new Date().toISOString(),
        operacao: undefined,
        contratoId: undefined,
        inquilino: pessoa("Lia Teste"),
        proprietario: { ...c.proprietario, nome: "Dona Teste" },
        // o item do inquilino fica só com o documento com foto
        docsDispensados: { "inquilino:residencia": { por: "Equipe", em: "2026-12-01T10:00:00.000Z" } },
        docsSelecao: { feita: { por: "Equipe", em: "2026-12-01T10:00:00.000Z" } },
        checklist: {},
        ...x,
      },
    ];
  });
  await page.goto("/locacao/contratacao");
  await page.getByRole("button", { name: /Casa da tela cheia/ }).click();
  return page.getByRole("dialog");
}

test("o contrato ocupa a tela ao lado do menu, e Reduzir deixa a lista à vista", async ({ page }) => {
  await comExemplos(page, "locacao");
  if (!celular(page)) await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/locacao");
  const abrir = (i: number) => page.locator("tr.clica").nth(i).getByRole("button").first();
  await abrir(0).click();
  const g = page.getByRole("dialog");
  await expect(g).toBeVisible();
  const caixa = async () => (await g.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  if (celular(page)) {
    // no celular não há o que mostrar ao lado: só tela cheia
    await expect(g.getByRole("button", { name: "Reduzir" })).toHaveCount(0);
    await expect.poll(async () => Math.round((await caixa()).width)).toBe(page.viewportSize()?.width);
    return semRolagem(page);
  }
  const menu = (await page.getByRole("navigation").first().boundingBox()) ?? { x: 0, width: 0 };
  await expect.poll(async () => Math.round((await caixa()).x + (await caixa()).width)).toBe(1366);
  expect((await caixa()).x).toBeGreaterThanOrEqual(menu.x + menu.width - 1);
  expect((await caixa()).x).toBeLessThan(300);

  await g.getByRole("button", { name: "Reduzir" }).click();
  await expect(g.getByRole("button", { name: "Tela cheia" })).toBeVisible();
  await expect.poll(async () => (await caixa()).width).toBeLessThan(800);
  await semRolagem(page);
  // a lista continua viva: outro contrato abre no mesmo lugar
  const antes = await g.getByRole("heading").first().textContent();
  await abrir(1).click();
  await expect(g.getByRole("heading").first()).not.toHaveText(antes ?? "");
  // a escolha vale para a próxima vez
  await page.keyboard.press("Escape");
  await expect(g).toHaveCount(0);
  await page.reload();
  await abrir(0).click();
  await expect(g.getByRole("button", { name: "Tela cheia" })).toBeVisible();
  await g.getByRole("button", { name: "Tela cheia" }).click();
  await expect.poll(async () => (await caixa()).width).toBeGreaterThan(1000);
});

test("contrato novo: documentos e certidões se escolhem sem rolar a tela, e o dossiê nasce com a escolha", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  const etapas = g.getByRole("navigation", { name: "Etapas do contrato" });
  await g.getByLabel(/^Imóvel/).fill("Casa das certidões");
  await etapas.getByRole("button", { name: "Inquilino" }).click();
  await g.getByLabel(/^Nome/).first().fill("Lia Teste");
  await etapas.getByRole("button", { name: "Valores" }).click();
  await g
    .getByLabel(/^Aluguel/)
    .first()
    .fill("2000");
  await etapas.getByRole("button", { name: "Repasse" }).click();
  await g.getByLabel(/^Nome/).first().fill("Dona Teste");

  await etapas.getByRole("button", { name: "Documentos" }).click();
  if (!celular(page)) expect(await sobra(g)).toBeLessThanOrEqual(0);
  await semRolagem(page);
  await g.getByRole("button", { name: "Continuar para certidões" }).click();
  const inquilino = g.getByRole("group", { name: /^Inquilino/ });
  await expect(inquilino.getByRole("checkbox", { name: "Consulta de protestos" })).toBeChecked();
  if (!celular(page)) expect(await sobra(g)).toBeLessThanOrEqual(0);
  await semRolagem(page);
  await inquilino.getByRole("checkbox", { name: "Consulta de protestos" }).uncheck();
  await g.getByRole("button", { name: "Continuar para conferir" }).click();
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(page.getByText(/^Contrato salvo/)).toBeVisible();

  await g.getByRole("tab", { name: "Dossiê" }).click();
  await expect(g.getByRole("button", { name: /^Consulta de protestos/ })).toHaveCount(0);
  await expect(g.getByText("Fora deste dossiê: Consulta de protestos.").first()).toBeVisible();
});

test("vários arquivos de uma vez: o painel sugere o item, a pessoa confere, e cada um vai para o seu", async ({ page }) => {
  const g = await comCard(page);
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  const caixa = g.getByRole("region", { name: "Vários arquivos de uma vez" });
  await caixa.getByLabel("Escolher vários arquivos").setInputFiles([png("cnh lia.png"), pdf("scan0001.pdf"), pdf("matricula.pdf")]);
  await expect(caixa.getByLabel("Item de cnh lia.png").locator("option:checked")).toHaveText(/^Documento com foto/);
  await expect(caixa.getByLabel("Item de matricula.pdf").locator("option:checked")).toHaveText(/^Matrícula/);
  await expect(caixa.getByLabel("Item de scan0001.pdf")).toHaveValue("");
  await semRolagem(page);

  // sem item escolhido não envia: diz qual e leva até ele
  await caixa.getByRole("button", { name: "Enviar 3 arquivos" }).click();
  await expect(page.getByText("Escolha o item de scan0001.pdf")).toBeVisible();
  await expect(caixa.getByLabel("Item de scan0001.pdf")).toBeFocused();

  // no computador o papel abre ao lado, e o Esc fecha só ele
  if (!celular(page)) {
    await caixa.getByRole("button", { name: "Ver cnh lia.png" }).click();
    const papel = g.getByRole("complementary", { name: "Documento: cnh lia.png" });
    await expect(papel.getByRole("img", { name: "cnh lia.png" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(papel).toHaveCount(0);
    await expect(g).toBeVisible();
  }

  // fechar o contrato e voltar não perde a conferência
  await g.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: /Casa da tela cheia/ }).click();
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await caixa.getByRole("button", { name: "Não enviar scan0001.pdf" }).click();
  await caixa.getByRole("button", { name: "Enviar 2 arquivos" }).click();
  await expect(page.getByText("2 arquivos guardados, cada um no seu item")).toBeVisible();
  await expect(g.getByRole("checkbox", { name: /^Inquilino: documento/ })).toBeChecked();
  await expect(caixa.getByLabel("Escolher vários arquivos")).toBeAttached();
});

test("etapa com mais de um responsável e prazo: o card avisa e o Início lembra", async ({ page }) => {
  const g = await comCard(page);
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await g
    .getByRole("button", { name: /^Responsáveis e prazo: / })
    .first()
    .click();
  const quem = g.getByRole("group", { name: /^Quem cuida desta etapa/ });
  await quem.getByRole("checkbox").nth(0).check();
  await quem.getByRole("checkbox").nth(1).check();
  await g.getByLabel("Prazo da etapa").fill("2026-01-05");
  await expect(g.getByText(/^Com .+ e .+, até 05\/01\/2026$/)).toBeVisible();
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("button", { name: /Casa da tela cheia/ })).toContainText("Prazo venceu em 05/01");
  await page.goto("/");
  await expect(page.getByText(/prazo venceu em 05\/01\/2026: Casa da tela cheia/)).toBeVisible();
});

test("documento aceito com ressalva: pede o motivo, conta como entregue e a pendência continua à vista", async ({ page }) => {
  const g = await comCard(page);
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  const linha = g.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: /^Inquilino: documento/ }) });
  await linha.getByLabel(/^Anexar Documento com foto/).setInputFiles(pdf("cnh-vencida.pdf"));
  await linha.getByRole("button", { name: /^Aceitar com ressalva: / }).click();
  const motivo = linha.getByLabel(/^O que ficou pendente/);
  await expect(motivo).toBeFocused();
  await linha.getByRole("button", { name: "Aceitar", exact: true }).click();
  await expect(linha.getByText(/^Escreva o motivo/)).toBeVisible();
  await motivo.fill("CNH vencida em novembro, a nova chega em janeiro");
  await linha.getByRole("button", { name: "Aceitar", exact: true }).click();
  await expect(linha.getByText("Com ressalva", { exact: true })).toBeVisible();
  await expect(linha.getByText(/CNH vencida em novembro/).first()).toBeVisible();
  await expect(linha.getByRole("checkbox", { name: /^Inquilino: documento/ })).toBeChecked();
  await semRolagem(page);
  await linha.getByRole("button", { name: /^Ressalva resolvida: / }).click();
  await expect(linha.getByText("Com ressalva", { exact: true })).toHaveCount(0);
  await expect(linha.getByRole("checkbox", { name: /^Inquilino: documento/ })).toBeChecked();
});

test("o botão diz o que falta e leva ao campo, em vez de ficar travado", async ({ page }) => {
  await comExemplos(page, "socios");
  await page.goto("/pendencias");
  await page.getByRole("button", { name: "Item", exact: true }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(/^Falta: item/)).toBeVisible();
  await expect(g.getByLabel(/^Item/)).toBeFocused();
});
