import { expect, type Page, test } from "@playwright/test";
import { comExemplos } from "./apoio";

const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("contrato novo: a equipe escolhe os documentos antes de salvar", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  await g.getByLabel(/^Imóvel/).fill("Casa da seleção");
  await g.getByRole("button", { name: "Continuar para inquilino" }).click();
  await g.getByLabel(/^Nome/).first().fill("Lia Teste");
  await g.getByRole("button", { name: "Continuar para valores" }).click();
  await g
    .getByLabel(/^Aluguel/)
    .first()
    .fill("2000");
  await g.getByRole("button", { name: "Continuar para mensagens" }).click();
  await g.getByRole("button", { name: "Continuar para repasse" }).click();
  await g.getByLabel(/^Nome/).first().fill("Dono da casa");
  await g.getByRole("button", { name: "Continuar para documentos" }).click();

  await expect(g.getByText("Etapa 6 de 8")).toBeVisible();
  const inquilino = g.getByRole("group", { name: /^Inquilino/ });
  await expect(inquilino.getByRole("checkbox", { name: /imposto de renda/ })).toBeChecked();
  // "se aplicável" só entra quando alguém marca
  await expect(inquilino.getByRole("checkbox", { name: /estado civil/ })).not.toBeChecked();
  await inquilino.getByRole("checkbox", { name: /imposto de renda/ }).uncheck();
  await inquilino.getByRole("checkbox", { name: /estado civil/ }).check();
  // sem condomínio no cadastro, a guia vem desmarcada; o que a Sarto faz não aparece na escolha
  await expect(g.getByRole("checkbox", { name: "Guia de condomínio, enviada pelo proprietário" })).not.toBeChecked();
  await expect(g.getByRole("checkbox", { name: /Análise de crédito|Resumo da negociação/ })).toHaveCount(0);
  await g.getByRole("button", { name: "Marcar todos: Imóvel", exact: true }).click();
  await g.getByRole("button", { name: "Desmarcar todos: Imóvel" }).click();
  await expect(g.getByRole("group", { name: /^Imóvel/ }).getByRole("checkbox", { checked: true })).toHaveCount(0);
  await g.getByLabel("Documento só deste contrato").fill("Pacto antenupcial");
  await g.getByLabel("Documento só deste contrato").press("Enter");
  await expect(inquilino.getByRole("checkbox", { name: "Pacto antenupcial" })).toBeChecked();
  // certidão tem lugar próprio
  await g.getByLabel("Documento só deste contrato").fill("Certidão negativa federal");
  await g.getByRole("button", { name: "Incluir" }).click();
  await expect(page.getByText("Certidão é escolhida na aba Dossiê, não aqui.")).toBeVisible();
  await semRolagem(page);

  await g.getByRole("button", { name: "Continuar para certidões" }).click();
  await g.getByRole("button", { name: "Continuar para conferir" }).click();
  await expect(g.getByRole("region", { name: "Documentos" })).toContainText("A obter");
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  // a lista do contrato só cobra o escolhido; o resto fica à parte e pode voltar
  await expect(g.getByRole("button", { name: "Mudar a seleção" })).toBeVisible();
  await expect(g.getByText("Pacto antenupcial", { exact: true })).toBeVisible();
  await expect(g.getByText("IPTU", { exact: true })).toHaveCount(0);
  // o que a Sarto faz tem lugar para anexar mesmo sem ter sido escolhido
  await expect(g.getByText("Análise de crédito do inquilino", { exact: true })).toBeVisible();
  await expect(g.getByText("Resumo da negociação", { exact: true })).toBeVisible();
  await g.getByText(/documentos fora da seleção$/).click();
  await g.getByRole("button", { name: "Pedir IPTU (Imóvel)" }).click();
  await expect(g.getByText("IPTU", { exact: true })).toBeVisible();
  await semRolagem(page);
});

test("contrato novo pelo formulário completo também passa pela escolha", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  await g.getByRole("button", { name: "Ver o formulário completo" }).click();
  await g
    .getByLabel(/^Imóvel/)
    .first()
    .fill("Casa inteira");
  await g.getByRole("group", { name: "Inquilino", exact: true }).getByLabel(/^Nome/).first().fill("Lia Teste");
  await g.getByRole("group", { name: "Proprietário", exact: true }).getByLabel(/^Nome/).first().fill("Dono da casa");
  await g
    .getByRole("group", { name: "Aluguel e encargos" })
    .getByLabel(/^Aluguel/)
    .first()
    .fill("2000");
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(g.getByRole("heading", { name: "Quais documentos este contrato precisa?" })).toBeVisible();
  // saiu sem concluir: a lista de contratos lembra
  await g.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Casa inteira" })).toContainText("A escolher");
});

test("contrato que já estava no painel segue com a lista inteira até alguém escolher", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page
    .getByRole("row")
    .filter({ hasText: /Faltam \d+/ })
    .first()
    .getByRole("button", { name: /^Faltam/ })
    .click();
  const g = page.getByRole("dialog");
  await expect(g.getByText("Este contrato é de antes da seleção: pede a lista inteira.")).toBeVisible();
  await g.getByRole("button", { name: "Não se aplica" }).first().click();
  await expect(g.getByRole("button", { name: "Voltar a pedir" })).toBeVisible();
  await g.getByRole("button", { name: "Escolher documentos" }).click();
  await g.getByRole("button", { name: /^Concluir: \d+ a obter$/ }).click();
  await expect(g.getByText(/^Escolhidos por /)).toBeVisible();
});

test("card do funil: o pedido ao cliente sai com o que foi escolhido", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await comExemplos(page, "locacao", (d) => {
    const c = d.contratacoes[0];
    d.contratacoes.push({ ...c, id: "ctl_sel", imovel: "Casa do pedido", operacao: undefined, contratoId: undefined, docsDispensados: undefined, docsSelecao: {} });
  });
  await page.goto("/locacao/contratacao");
  await expect(page.getByRole("button", { name: /Casa do pedido/ })).toContainText("Documentos a escolher");
  await page.getByRole("button", { name: /Casa do pedido/ }).click();
  const g = page.getByRole("dialog");
  await expect(g.getByRole("button", { name: "Copiar pedido ao inquilino" })).toHaveCount(0);
  await g.getByRole("button", { name: "Escolher documentos" }).click();
  await g
    .getByRole("group", { name: /^Inquilino/ })
    .getByRole("checkbox", { name: /comprovantes de renda/ })
    .uncheck();
  await g.getByRole("button", { name: /^Concluir sem certidões: \d+ a obter$/ }).click();
  await g.getByRole("button", { name: "Copiar pedido ao inquilino" }).click();
  await expect(g.getByRole("button", { name: "Copiado" })).toBeVisible();
  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(texto).toContain("Casa do pedido");
  expect(texto).toContain("- Comprovante de residência atualizado");
  expect(texto).not.toContain("- Últimos 3 comprovantes de renda");
});

test("dossiê novo: escolhe as certidões, e a escolha resiste à tela fechada no meio", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao/contratacao");
  await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
  await page.getByRole("tab", { name: "Dossiê" }).click();
  await page.getByRole("button", { name: "Abrir dossiê" }).click();
  const g = page.getByRole("dialog");
  await expect(g.getByRole("heading", { name: "Quais certidões este dossiê precisa?" })).toBeVisible();
  const inquilino = g.getByRole("group", { name: /^Inquilino/ });
  await expect(inquilino.getByRole("checkbox", { name: /criminal/ })).not.toBeChecked();
  await inquilino.getByRole("checkbox", { name: "Consulta de protestos" }).uncheck();
  await inquilino.getByRole("checkbox", { name: /criminal/ }).check();
  await semRolagem(page);
  // a tela sumiu no meio
  await page.reload();
  await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
  await page.getByRole("tab", { name: "Dossiê" }).click();
  await expect(inquilino.getByRole("checkbox", { name: "Consulta de protestos" })).not.toBeChecked();
  await expect(inquilino.getByRole("checkbox", { name: /criminal/ })).toBeChecked();
  await g.getByRole("button", { name: /^Concluir: \d+ a emitir$/ }).click();
  await expect(g.getByRole("button", { name: /^Consulta de protestos/ })).toHaveCount(0);
  await expect(g.getByRole("button", { name: /^Distribuição criminal/ })).toBeVisible();
  await expect(g.getByText("Fora deste dossiê: Consulta de protestos.").first()).toBeVisible();
  await expect(g.getByText(/^Escolhidas por /)).toBeVisible();
  await semRolagem(page);
});
