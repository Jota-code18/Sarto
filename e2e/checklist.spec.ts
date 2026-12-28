import { expect, type Locator, type Page, test } from "@playwright/test";
import { comExemplos } from "./apoio";

// pessoas e imóveis inventados
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const FOTO = "Anexar Documento com foto (CNH, ou RG e CPF)";
/** Rola a gaveta até o fim, como quem desce a página */
const descer = (g: Locator) =>
  g
    .getByRole("region", { name: "Outros documentos" })
    .last()
    .evaluate((e) => e.scrollIntoView({ block: "end" }));

test("contrato novo: as etapas são livres e só o salvar cobra o que falta", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  const etapas = g.getByRole("navigation", { name: "Etapas do contrato" });

  // sem preencher nada, vai direto para a etapa que quiser
  await etapas.getByRole("button", { name: "Repasse" }).click();
  await g.getByLabel(/^Nome/).first().fill("Dono da casa");
  await etapas.getByRole("button", { name: "Valores" }).click();
  await g
    .getByLabel(/^Aluguel/)
    .first()
    .fill("2000");
  await expect(etapas.getByRole("button", { name: /^Valores/ }).getByRole("img", { name: "completa" })).toBeVisible();
  await expect(etapas.getByRole("button", { name: /^Imóvel/ }).getByRole("img", { name: "a preencher" })).toBeVisible();

  // o salvar não deixa passar, diz o que falta e leva até lá
  await etapas.getByRole("button", { name: "Conferir" }).click();
  const falta = g.getByRole("region", { name: "Falta para salvar" });
  await expect(falta.getByRole("listitem")).toHaveCount(2);
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(falta).toBeFocused();
  await semRolagem(page);
  await falta.getByRole("button", { name: /^Imóvel:/ }).click();
  await g.getByLabel(/^Imóvel/).fill("Casa livre");
  await etapas.getByRole("button", { name: "Inquilino" }).click();
  await g.getByLabel(/^Nome/).first().fill("Lia Teste");
  await etapas.getByRole("button", { name: "Conferir" }).click();
  await expect(falta).toHaveCount(0);
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  // a escolha dos documentos não segura o salvar: ela espera na aba
  await expect(page.getByText("Contrato salvo. Agora escolha os documentos.")).toBeVisible();
  await expect(g.getByRole("heading", { name: "Quais documentos este contrato precisa?" })).toBeVisible();
});

test("funil: card novo escolhe os documentos, e o arquivo marca o item do checklist", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao/contratacao");
  await page.getByRole("button", { name: "Nova proposta" }).click();
  const g = page.getByRole("dialog");
  // o Salvar diz o que falta e leva ao campo, de qualquer aba
  await g.getByRole("tab", { name: "Dossiê" }).click();
  await expect(g.getByRole("button", { name: "Falta para salvar: imóvel" })).toBeVisible();
  await g.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Falta: imóvel.", { exact: true })).toBeVisible();
  await expect(g.getByRole("textbox", { name: /^Imóvel/ })).toBeFocused();
  await page.keyboard.type("Casa do checklist");
  await g.getByRole("group", { name: "Inquilino", exact: true }).getByLabel(/^Nome/).first().fill("Lia Teste");

  // antes de salvar já dá para escolher
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await g.getByRole("button", { name: "Escolher documentos" }).click();
  const inquilino = g.getByRole("group", { name: /^Inquilino/ });
  await inquilino.getByRole("checkbox", { name: /residência/ }).uncheck();
  await g.getByRole("button", { name: /^Concluir sem certidões: \d+ a obter$/ }).click();
  await expect(g.getByText(/^Escolhidos por /)).toBeVisible();
  await expect(g.getByLabel(FOTO)).toHaveCount(0);
  await g.getByRole("button", { name: "Salvar e continuar" }).click();
  await expect(page.getByText("Card salvo", { exact: true })).toBeVisible();

  // o documento fica embaixo do item dele, e anexar marca o item
  const item = g.getByRole("checkbox", { name: /^Inquilino: documento/ });
  await expect(item).not.toBeChecked();
  const linha = g.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: /^Inquilino: documento/ }) });
  await linha.getByLabel(FOTO).setInputFiles(pdf("rg-lia.pdf"));
  await expect(item).toBeChecked();
  await expect(item).toBeDisabled();
  await expect(linha.getByText(/^Marcado pelos documentos: /)).toBeVisible();
  await semRolagem(page);

  // tirar o arquivo tira a marca
  await linha.getByRole("button", { name: /^Tirar o anexo de Documento com foto/ }).click();
  await expect(item).not.toBeChecked();
});

test("o índice do checklist fica à vista ao descer e leva a cada parte", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    const c = d.contratacoes[0];
    d.contratacoes.push({ ...c, id: "ctl_ix", imovel: "Casa do índice", operacao: undefined, contratoId: undefined, inquilino: pessoa("Lia Teste"), docsSelecao: undefined });
  });
  for (const [endereco, rotulo, parte] of [
    ["/locacao/contratacao?c=ctl_ix", "Etapas do checklist", "Garantia formalizada"],
    ["/locacao", "Partes do checklist", "Garantia"],
  ] as const) {
    await page.goto(endereco);
    if (endereco === "/locacao")
      await page
        .getByRole("row")
        .filter({ hasText: /Faltam \d+/ })
        .first()
        .getByRole("button", { name: /^Faltam/ })
        .click();
    const g = page.getByRole("dialog");
    const indice = g.getByRole("navigation", { name: rotulo });
    await expect(indice).toBeInViewport();
    await descer(g);
    await expect(indice).toBeInViewport({ ratio: 0.9 });
    await semRolagem(page);
    await indice.getByRole("button", { name: new RegExp(`^${parte}`) }).click();
    const secao = g.getByRole("region", { name: parte });
    await expect(secao).toBeFocused();
    await expect(secao.getByRole("heading", { name: parte })).toBeInViewport({ ratio: 1 });
    await expect(indice.locator('[aria-current="true"]')).toHaveText(new RegExp(parte));
    // no fim só o que não é de nenhum item
    await expect(g.getByRole("region", { name: "Outros documentos" }).getByLabel("Qual documento")).toBeVisible();
    await expect(g.getByRole("region").last()).toHaveAccessibleName("Outros documentos");
  }
});

test("contrato: anexar o seguro marca o item, e a lista de contratos conta", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    const k = d.contratos[0];
    d.contratos = [{ ...k, id: "k_seg", codigo: "L900", imovel: "Casa do seguro", status: "ativo", checklist: {}, anexos: undefined, docsSelecao: undefined }];
    d.documentos = [];
  });
  await page.goto("/locacao?c=k_seg&aba=documentos");
  const g = page.getByRole("dialog");
  const seguro = g.getByRole("checkbox", { name: "Seguro incêndio contratado" });
  await expect(seguro).not.toBeChecked();
  await g.getByRole("region", { name: "Seguro incêndio" }).locator('input[type="file"]').setInputFiles(pdf("apolice.pdf"));
  await expect(seguro).toBeChecked();
  await expect(g.getByRole("button", { name: "apolice.pdf" })).toBeVisible();
  // as chaves esperam o laudo, que mora no item da vistoria
  await expect(g.getByRole("checkbox", { name: "Chaves entregues" })).toBeDisabled();
  await g.getByRole("region", { name: "Vistoria de entrada" }).locator('input[type="file"]').setInputFiles(pdf("laudo.pdf"));
  await expect(g.getByRole("checkbox", { name: "Vistoria de entrada com laudo" })).toBeChecked();
  await expect(g.getByRole("checkbox", { name: "Chaves entregues" })).toBeEnabled();
  await semRolagem(page);

  // a visão geral diz o que falta e leva ao checklist
  await g.getByRole("tab", { name: "Visão geral" }).click();
  const resumo = g.getByRole("region", { name: "Checklist e documentos" });
  await expect(resumo).toContainText("Falta: docs, garantia, energia, água, chaves.");
  await resumo.getByRole("button", { name: "Abrir" }).click();
  await expect(seguro).toBeChecked();
  await g.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Casa do seguro" })).toContainText("2 de 7");
});
