import { expect, type Locator, type Page, test } from "@playwright/test";
import { comExemplos } from "./apoio";
import { dadosVazios } from "../src/lib/base";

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
  // o painel é quem marca: o clique só diz de onde veio a marca
  await item.click();
  await expect(item).toBeChecked();
  await expect(page.locator("[popover][aria-live]").getByText(/^Marcado pelos documentos: /)).toBeVisible();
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
  await expect(g.getByRole("checkbox", { name: "Chaves entregues" })).toHaveAttribute("aria-readonly", "true");
  await g.getByRole("region", { name: "Vistoria de entrada" }).locator('input[type="file"]').setInputFiles(pdf("laudo.pdf"));
  await expect(g.getByRole("checkbox", { name: "Vistoria de entrada com laudo" })).toBeChecked();
  await expect(g.getByRole("checkbox", { name: "Chaves entregues" })).not.toHaveAttribute("aria-readonly");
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

test("funil: item do painel diz o que falta ao clicar e leva até o documento", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    const c = d.contratacoes[0];
    d.contratacoes.push({
      ...c,
      id: "ctl_falta",
      imovel: "Casa do clique",
      operacao: undefined,
      contratoId: undefined,
      drive: "",
      driveEm: undefined,
      pareceres: [],
      checklist: {},
      ficha: undefined,
      inquilino: pessoa("Lia Teste"),
      docsSelecao: { feita: { por: "Verônica", em: "2026-12-01T10:00:00.000Z" } },
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_falta");
  const g = page.getByRole("dialog");
  const aviso = page.locator("[popover][aria-live]");

  // cada documento é um item, com o arquivo dele embaixo
  for (const nome of ["declaração de imposto de renda", "últimos 3 comprovantes de renda", "comprovante de atividade profissional"])
    await expect(g.getByRole("checkbox", { name: `Inquilino: ${nome}` })).toBeVisible();
  for (const nome of ["matrícula atualizada", "IPTU", "comprovante de endereço", "talão de água", "talão de energia"])
    await expect(g.getByRole("checkbox", { name: `Imóvel: ${nome}` })).toBeVisible();
  const iptu = g.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: "Imóvel: IPTU" }) });
  await iptu.getByLabel("Anexar IPTU").setInputFiles(pdf("iptu.pdf"));
  await expect(g.getByRole("checkbox", { name: "Imóvel: IPTU" })).toBeChecked();
  await expect(g.getByRole("checkbox", { name: "Imóvel: matrícula atualizada" })).not.toBeChecked();

  // documentação: o clique diz o que falta pelo nome e leva ao primeiro
  const docs = g.getByRole("checkbox", { name: /no painel \(ou pasta do Drive\)/ });
  await docs.click();
  await expect(docs).not.toBeChecked();
  await expect(aviso.getByText(/^Falta: .+\(.+\)/)).toBeVisible();
  await expect(g.locator("[data-doc]:focus")).toBeInViewport();
  await docs.scrollIntoViewIfNeeded();
  await g.getByRole("button", { name: "Ir para o que falta" }).click();
  await expect(g.locator("[data-doc]:focus")).toBeInViewport();

  // parecer: o clique diz o que falta; sem conta do jurídico, quem cuida do card registra o que recebeu dele
  const parecer = g.getByRole("checkbox", { name: "Documentação aceita pelo jurídico" });
  await parecer.click();
  await expect(parecer).not.toBeChecked();
  await expect(aviso.getByText(/^Falta o parecer\. Registre logo abaixo/)).toBeVisible();
  await expect(g.getByText(/^Quem decide é o jurídico .*Registre aqui o parecer recebido/)).toBeVisible();
  await g.getByRole("button", { name: "Aceitar documentação" }).click();
  await expect(parecer).toBeChecked();
  await parecer.click();
  await expect(aviso.getByText(/^Aceita, parecer registrado por /)).toBeVisible();
  await semRolagem(page);
});

test("funil: mobília e regras do proprietário são escritas embaixo do item delas", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    const c = d.contratacoes[0];
    d.contratacoes.push({
      ...c,
      id: "ctl_regras",
      imovel: "Casa das regras",
      operacao: undefined,
      contratoId: undefined,
      checklist: {},
      aluguel: 2000,
      ficha: undefined,
      inquilino: pessoa("Lia Teste"),
      docsSelecao: { feita: { por: "Verônica", em: "2026-12-01T10:00:00.000Z" } },
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_regras");
  const g = page.getByRole("dialog");
  const item = g.getByRole("checkbox", { name: "Imóvel: valores, mobília e regras do proprietário" });
  await expect(item).not.toBeChecked();
  await expect(g.getByText("Falta escrever: mobília, regras do proprietário")).toBeVisible();
  await g.getByLabel("Mobília", { exact: true }).selectOption({ label: "100% mobiliado" });
  await expect(g.getByText("Falta escrever: relação de móveis, regras do proprietário")).toBeVisible();
  // os móveis escritos dispensam o arquivo com a mesma lista
  await expect(g.getByLabel("Anexar Relação de móveis")).toBeAttached();
  await g.getByRole("textbox", { name: "Relação de móveis" }).fill("Sofá e geladeira");
  await expect(g.getByLabel("Anexar Relação de móveis")).toHaveCount(0);
  await expect(item).not.toBeChecked();
  await g.getByRole("textbox", { name: "Regras do proprietário" }).fill("Não aceita animais.");
  // completo, o item se marca e o campo continua aberto para quem ainda escreve
  await expect(item).toBeChecked();
  await expect(g.getByRole("textbox", { name: "Regras do proprietário" })).toBeFocused();
  await semRolagem(page);

  // é o mesmo campo da aba Dados
  await g.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.goto("/locacao/contratacao?c=ctl_regras");
  await g.getByRole("tab", { name: "Dados", exact: true }).click();
  await expect(g.getByRole("textbox", { name: "Regras do proprietário" })).toHaveValue("Não aceita animais.");
});

test("funil: sem conta do jurídico, a locação registra o parecer do dossiê, com o texto exigido", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    d.contratacoes.push({ ...d.contratacoes[0], id: "ctl_dossie", imovel: "Casa do dossiê", pareceres: [] });
    d.dossies.push({
      id: "ds_parecer",
      titulo: "Locação: Casa do dossiê",
      origem: "locacao",
      origemId: "ctl_dossie",
      partes: [{ id: "pt_1", papel: "Inquilino", tipo: "PF", nome: "Lia Teste", doc: "", nascimento: "", mae: "", matricula: "", inscricao: "" }],
      certidoes: [{ id: "ce_1", parteId: "pt_1", tipo: "cndt", status: "pendente" }],
      parecer: "",
      risco: "a_analisar",
      criadoEm: "2026-12-20",
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_dossie");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dossiê" }).click();
  await expect(g.getByText(/Registre aqui o parecer recebido dela/)).toBeVisible();
  // liberar continua exigindo tudo em dia, e a ressalva, o texto
  await g.getByRole("button", { name: "Liberado", exact: true }).click();
  await expect(page.getByText("Há certidão pendente, vencida ou sem conferência.")).toBeVisible();
  await g.getByRole("textbox", { name: "Parecer" }).fill("Falta uma certidão, aceita com ressalva");
  await g.getByRole("button", { name: "Com ressalva", exact: true }).click();
  await expect(g.getByText(/^Com ressalva por /)).toBeVisible();
  await semRolagem(page);
});

test("funil: card na coluna de cancelados não conta dias parado, no quadro nem no Início", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    const c = {
      ...d.contratacoes[0],
      checklist: {},
      pareceres: [],
      etapas: undefined,
      drive: "",
      driveEm: undefined,
      criadoEm: "2026-01-05",
      entrouEm: "2026-01-05T12:00:00.000Z",
    };
    // só estes dois cards: o Início mostra os 14 primeiros lembretes
    Object.assign(d, dadosVazios());
    d.contratacoes = [
      { ...c, id: "ctl_vivo", imovel: "Casa que segue", coluna: "proposta" },
      { ...c, id: "ctl_cancelado", imovel: "Casa que parou", coluna: "col_fim" },
    ];
    d.quadros = [
      {
        id: "contratoLocacao",
        colunas: [
          { id: "proposta", nome: "Proposta fechada" },
          { id: "col_fim", nome: "Contrato Cancelado" },
        ],
      },
    ];
  });
  await page.goto("/locacao/contratacao");
  await expect(page.getByRole("button", { name: /Casa que segue/ })).toContainText(/Parado há \d+ dias/);
  await expect(page.getByRole("button", { name: /Casa que parou/ })).not.toContainText("Parado");
  await page.goto("/");
  await expect(page.getByText(/^Parado há .*Casa que segue/).first()).toBeVisible();
  await expect(page.getByText(/^Parado há .*Casa que parou/)).toHaveCount(0);
});
