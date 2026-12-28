import { expect, type Page, test } from "@playwright/test";
import { comExemplos, xlsx } from "./apoio";

// tudo aqui é inventado: empreendimentos, unidades e preços
const cartao = (page: Page, nome: string) => page.locator("section[id^=lancamento-]").filter({ has: page.getByRole("heading", { name: new RegExp(`^${nome}`) }) });
const setinha = (page: Page, nome: string) => page.getByRole("button", { name: new RegExp(`^${nome}`) });

/** um PDF mínimo, só para o painel conferir o tipo pelo conteúdo */
const arquivo = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });

test.describe("lançamentos", () => {
  test("cada lançamento é um card; a setinha mostra e esconde o espelho e fica lembrada", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await expect(page.getByText("2 lançamentos.")).toBeVisible();
    const exemplo = cartao(page, "Residencial Exemplo");
    // com mais de um lançamento, os cards começam fechados, só com o resumo
    await expect(exemplo.getByText("de 12 unidades")).toBeVisible();
    await expect(setinha(page, "Residencial Exemplo")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: /^Unidade 101,/ })).toHaveCount(0);

    await setinha(page, "Residencial Exemplo").click();
    await expect(setinha(page, "Residencial Exemplo")).toHaveAttribute("aria-expanded", "true");
    await expect(exemplo.getByRole("button", { name: "Unidade 101, Studio, vendida" })).toBeVisible();
    await page.reload();
    await expect(cartao(page, "Residencial Exemplo").getByRole("button", { name: "Unidade 101, Studio, vendida" })).toBeVisible();

    await setinha(page, "Residencial Exemplo").click();
    await expect(page.getByRole("button", { name: /^Unidade 101,/ })).toHaveCount(0);
    await page.reload();
    await expect(cartao(page, "Residencial Exemplo").getByText("de 12 unidades")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unidade 101,/ })).toHaveCount(0);
  });

  test("espelho por andar, filtros, detalhe da unidade e marcação à mão", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Residencial Exemplo").click();
    const exemplo = cartao(page, "Residencial Exemplo");
    await expect(exemplo.locator("[role=tooltip]").getByText("Tabela V2, importada em")).toBeAttached();
    await expect(exemplo.getByRole("button", { name: "Unidade 203, Studio amplo, reservada" })).toBeVisible();

    await exemplo.getByLabel("Só livres").check();
    await expect(exemplo.getByText("9 de 12 unidades com esses filtros.")).toBeVisible();
    await expect(exemplo.getByRole("button", { name: /^Unidade 101,/ })).toHaveCount(0);
    await exemplo.getByLabel("Tipologia", { exact: true }).selectOption("Sala");
    await expect(exemplo.getByText("2 de 12 unidades com esses filtros.")).toBeVisible();
    await exemplo.getByRole("button", { name: "Limpar" }).click();
    await expect(exemplo.getByText("12 unidades em 3 andares.")).toBeVisible();

    // metragem à vista: áreas de 34, 38, 42 e 46 m² por andar
    await exemplo.getByLabel("Metragem de").fill("40");
    await expect(exemplo.getByText("6 de 12 unidades com esses filtros.")).toBeVisible();
    await exemplo.getByLabel("Metragem até").fill("42,5");
    await expect(exemplo.getByText(/^3 de 12 unidades com esses filtros\. Valor final a partir de R\$\s235\.000\.$/)).toBeVisible();
    // o resto fica em "Mais filtros", que conta quantos estão em uso
    await exemplo.getByRole("button", { name: "Mais filtros" }).click();
    await exemplo.getByLabel("Andar de").selectOption("2º");
    await exemplo.getByLabel("Vaga no preço").selectOption("Com vaga (+ R$ 20.000)");
    await exemplo.getByLabel("Filtrar o valor por").selectOption("Entrada 10%");
    await expect(exemplo.getByText(/^2 de 12 unidades com esses filtros\. Entrada 10% a partir de R\$\s26\.000\.$/)).toBeVisible();
    await expect(exemplo.getByRole("button", { name: "Mais filtros (2)" })).toBeVisible();
    await exemplo.getByLabel("Entrada 10% até").fill("26000");
    await expect(exemplo.getByText("1 de 12 unidades com esses filtros.")).toBeVisible();
    await expect(exemplo.getByRole("button", { name: /^Unidade 203,/ })).toBeVisible();
    await exemplo.getByRole("button", { name: "Limpar" }).click();
    await expect(exemplo.getByLabel("Metragem de")).toHaveValue("");
    await expect(exemplo.getByText("12 unidades em 3 andares.")).toBeVisible();

    await exemplo.getByRole("button", { name: /^Unidade 102,/ }).click();
    const gaveta = page.getByRole("dialog");
    await expect(gaveta.getByRole("heading", { name: "Unidade 102" })).toBeVisible();
    await expect(gaveta.getByText("Com vaga (+ R$ 20.000)")).toBeVisible();
    await expect(gaveta.getByText(/R\$\s225\.000/).first()).toBeVisible();
    // tabela vinda de planilha: o preço não muda por aqui
    await expect(gaveta.getByText("Preço desta unidade")).toHaveCount(0);
    await gaveta.getByLabel("Situação da unidade").selectOption("reservada");
    await expect(page.getByText("Unidade 102: reservada.")).toBeVisible();
    await gaveta.getByRole("button", { name: "Fechar" }).first().click();
    await expect(exemplo.getByRole("button", { name: "Unidade 102, Studio, reservada" })).toBeVisible();
  });

  test("monta a tabela na tela, sem planilha, e muda o preço de uma unidade", async ({ page }) => {
    await page.goto("/lancamentos");
    await page.getByRole("button", { name: "Cadastrar o primeiro" }).click();
    await page.getByRole("group", { name: "Empreendimento" }).getByLabel("Nome").fill("Torre Montada");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Lançamento cadastrado. Agora monte a tabela ou suba a planilha.")).toBeVisible();

    await page.getByRole("button", { name: "Montar a tabela" }).click();
    const g = page.getByRole("dialog");
    await expect(g.getByText("Diga quantas unidades tem cada andar.")).toBeVisible();
    await g.getByLabel("Até o andar").fill("3");
    await g.getByLabel("Versão da tabela").fill("V1");
    await g.getByLabel("Unidades por andar").fill("2");
    await g.getByLabel("Tipologia do final 01").fill("Studio");
    await g.getByLabel("Área (m²) do final 01").fill("30");
    await g.getByLabel("Varanda (m²) do final 01").fill("8");
    await g.getByLabel("Vista do final 01").fill("Rua");
    await g.getByLabel("Tipologia do final 02").fill("Loft");
    await g.getByLabel("Área (m²) do final 02").fill("40");
    await g.getByLabel("Vista do final 02").fill("Interna");
    await g.getByLabel("Preço do m² (no primeiro andar)").fill("8000");
    await g.getByLabel("Parte da varanda que entra no preço (%)").fill("25");
    await g.getByLabel("Cada andar acima soma ao m² (%)").fill("1");
    await g.getByLabel("Valor da vaga (vazio se não vende vaga)").fill("30000");
    await g.getByRole("button", { name: "Mais uma condição" }).click();
    await expect(g.getByText(/Gera 6 unidades em 3 andares\. Unidade 101: R\$\s256\.000 sem vaga, R\$\s286\.000 com vaga\./)).toBeVisible();
    await g.getByRole("button", { name: "Salvar a tabela" }).click();
    await expect(page.getByText("Tabela montada: 6 unidades.")).toBeVisible();

    const torre = cartao(page, "Torre Montada");
    await expect(torre.locator("[role=tooltip]").getByText("Tabela V1, montada no painel em")).toBeAttached();
    await expect(torre.getByText("6 unidades em 3 andares.")).toBeVisible();
    await torre.getByRole("button", { name: "Unidade 301, Studio, livre" }).click();
    const gaveta = page.getByRole("dialog");
    await expect(gaveta.getByText(/R\$\s261\.120/).first()).toBeVisible();
    await expect(gaveta.getByText("Opção 1 · 48x").first()).toBeVisible();
    await gaveta.getByLabel("Valor final, sem vaga").fill("300000");
    await gaveta.getByRole("button", { name: "Salvar preço" }).click();
    await expect(page.getByText("Unidade 301: preço salvo.")).toBeVisible();
    await expect(gaveta.getByText(/R\$\s300\.000/).first()).toBeVisible();
    await expect(gaveta.getByText(/R\$\s330\.000/).first()).toBeVisible();
    await gaveta.getByRole("button", { name: "Voltar ao preço do m²" }).click();
    await expect(gaveta.getByText(/R\$\s261\.120/).first()).toBeVisible();
  });

  test("o que foi digitado na tabela fica guardado, separado por lançamento", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Residencial Exemplo").click();
    await cartao(page, "Residencial Exemplo").getByRole("button", { name: "Montar a tabela" }).click();
    await page.getByRole("dialog").getByLabel("Até o andar").fill("9");
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).first().click();

    // outro lançamento sem tabela montada não recebe o rascunho deste
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    await page.getByRole("group", { name: "Empreendimento" }).getByLabel("Nome").fill("Torre Sem Tabela");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await cartao(page, "Torre Sem Tabela").getByRole("button", { name: "Montar a tabela" }).click();
    await expect(page.getByRole("dialog").getByLabel("Até o andar")).toHaveValue("1");
    await expect(page.getByRole("button", { name: "Recuperar" })).toHaveCount(0);
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).first().click();

    await page.reload();
    // o card continua aberto: a setinha fica lembrada no aparelho
    await expect(setinha(page, "Residencial Exemplo")).toHaveAttribute("aria-expanded", "true");
    await cartao(page, "Residencial Exemplo").getByRole("button", { name: "Montar a tabela" }).click();
    await page.getByRole("button", { name: "Recuperar" }).click();
    await expect(page.getByRole("dialog").getByLabel("Até o andar")).toHaveValue("9");
  });

  test("cadastra o lançamento e sobe a tabela de vendas em Excel", async ({ page }) => {
    await page.goto("/lancamentos");
    await expect(page.getByText("Nenhum lançamento cadastrado.")).toBeVisible();
    await page.getByRole("button", { name: "Cadastrar o primeiro" }).click();
    const gaveta = page.getByRole("dialog");
    await gaveta.getByRole("group", { name: "Empreendimento" }).getByLabel("Nome").fill("Torre de Teste");
    await gaveta.getByLabel("Endereço da situação no site").fill("http://inseguro.example.com/s");
    await gaveta.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("O endereço da situação precisa começar com https://")).toBeVisible();
    await gaveta.getByLabel("Endereço da situação no site").fill("");
    await gaveta.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Lançamento cadastrado. Agora monte a tabela ou suba a planilha.")).toBeVisible();

    await page.getByLabel("Subir planilha (Excel)").setInputFiles({
      name: "tabela-teste.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: xlsx([
        ["Torre de Teste - Tabela V7"],
        ["", "", "", "SEM VAGA", "", "COM VAGA"],
        ["Nº", "Tipologia", "Área privativa", "Valor final", "Entrada", "Valor final", "Entrada"],
        ["101", "Studio", "30.5", "250000", "25000", "280000", "28000"],
        ["102", "Studio", "30.5", "260000", "26000", "290000", "29000"],
        ["201", "Loft", "45", "390000", "39000", "420000", "42000"],
      ]),
    });
    await expect(page.getByText("Tabela V7 com 3 unidades.")).toBeVisible();
    await expect(page.getByText("3 unidades em 2 andares.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Unidade 201, Loft, livre" })).toBeVisible();
    await expect(page.getByText(/R\$\s900\.000/).first()).toBeVisible();
  });

  test("com endereço da situação, o espelho mostra o que o site informa", async ({ page }) => {
    await comExemplos(page, "socios", (d) => {
      d.empreendimentos[0].fonteSituacao = "https://incorporadora.example.com/situacao";
    });
    let pedidos = 0;
    await page.route("**/api/dados/situacao**", (r) => {
      pedidos++;
      return r.fulfill({ json: { unidades: { "301": "vendida", "302": "reservada" }, vagasOcupadas: ["001", "002", "003"], em: "2026-12-19T13:00:00.000Z" } });
    });
    await page.goto("/lancamentos");
    const exemplo = cartao(page, "Residencial Exemplo");
    await expect(exemplo.locator("[role=tooltip]").getByText("Situação do site lida em")).toBeAttached();
    await expect(exemplo.getByText("de 8").first()).toBeVisible();
    await setinha(page, "Residencial Exemplo").click();
    await expect(exemplo.getByRole("button", { name: "Unidade 301, Studio, vendida" })).toBeVisible();
    // com o site valendo, a marcação à mão não conta
    await expect(exemplo.getByRole("button", { name: "Unidade 101, Studio, livre" })).toBeVisible();
    expect(pedidos).toBeGreaterThan(0);

    await exemplo.getByRole("button", { name: /^Unidade 302,/ }).click();
    await expect(page.getByRole("dialog").getByText("A situação vem do site da incorporadora")).toBeVisible();
    await expect(page.getByRole("dialog").getByLabel("Situação da unidade")).toHaveCount(0);
  });

  test("site fora do ar: avisa e não mostra unidade como livre", async ({ page }) => {
    await comExemplos(page, "socios", (d) => {
      d.empreendimentos[0].fonteSituacao = "https://incorporadora.example.com/situacao";
    });
    await page.route("**/api/dados/situacao**", (r) => r.fulfill({ status: 502, json: { erro: "O site da incorporadora não respondeu. Tento de novo em alguns minutos." } }));
    await page.goto("/lancamentos");
    await expect(page.getByText("O site da incorporadora não respondeu.")).toBeVisible();
    await setinha(page, "Residencial Exemplo").click();
    await expect(page.getByRole("button", { name: "Unidade 101, Studio, sem leitura" })).toBeVisible();
  });

  test("logo depois do cadastro, a leitura tenta de novo sozinha", async ({ page }) => {
    await comExemplos(page, "socios", (d) => {
      d.empreendimentos[0].fonteSituacao = "https://incorporadora.example.com/situacao";
    });
    let vezes = 0;
    await page.route("**/api/dados/situacao**", (r) =>
      ++vezes === 1
        ? r.fulfill({ status: 404, json: { erro: "O empreendimento ainda não chegou ao banco. Tente de novo em alguns segundos." } })
        : r.fulfill({ json: { unidades: {}, vagasOcupadas: [], em: "2026-12-19T13:00:00.000Z" } }),
    );
    await page.goto("/lancamentos");
    await expect(cartao(page, "Residencial Exemplo").locator("[role=tooltip]").getByText("Situação do site lida em")).toBeAttached({ timeout: 15_000 });
    await expect(page.getByText("ainda não chegou ao banco")).toHaveCount(0);
  });

  test("a busca geral abre o card do lançamento", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/");
    const abrir = page.getByRole("button", { name: "Buscar em todo o painel" });
    await expect(abrir).toBeVisible({ timeout: 15_000 });
    await abrir.click();
    await page.getByRole("searchbox", { name: "O que procurar" }).fill("edificio modelo");
    // os resultados vêm agrupados por tela; outras telas também podem citar o exemplo
    await page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: /^Lançamentos/ }) })
      .getByRole("button", { name: /Edifício Modelo Sul/ })
      .click();
    await expect(page).toHaveURL(/\/lancamentos$/);
    await expect(setinha(page, "Edifício Modelo Sul")).toHaveAttribute("aria-expanded", "true");
    await expect(cartao(page, "Edifício Modelo Sul").getByText("6 unidades em 2 andares.")).toBeVisible();
    await expect(setinha(page, "Residencial Exemplo")).toHaveAttribute("aria-expanded", "false");
  });

  test("reserva da Sarto: dados do cliente, vaga e opção, com os valores da tabela, como na planilha", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Edifício Modelo Sul").click();
    const modelo = cartao(page, "Edifício Modelo Sul");
    const lista = modelo.getByRole("region", { name: "Reservas da Sarto" });
    await expect(lista.getByText("1 reserva · VGV")).toBeVisible();
    await expect(lista.getByRole("button", { name: /^Reserva 1: Cliente Exemplo Dois, unidade 102, sem vaga/ })).toBeVisible();

    await modelo.getByRole("button", { name: /^Unidade 201,/ }).click();
    await page.getByRole("button", { name: "Reservar esta unidade" }).click();
    const g = page.getByRole("dialog").filter({ hasText: "Nova reserva" });
    await expect(g.getByLabel("Unidade")).toHaveValue("201");
    await g.getByLabel("Nome").fill("Cliente Exemplo Três");
    await g.getByLabel("CPF").fill("123.456.789-00");
    await g.getByRole("button", { name: "Salvar reserva" }).click();
    await expect(page.getByText("Confira o CPF do cliente.")).toBeVisible();

    await g.getByLabel("CPF").fill("529.982.247-25");
    await g.getByLabel("Telefone").fill("62988887777");
    await g.getByLabel("Vaga nº").fill("4");
    await g.getByLabel("Opção escolhida").selectOption("Opção 2");
    // com vaga, os valores são os do bloco com vaga: (28 + metade de 5) × R$ 7.000, +1% no 2º andar, + R$ 25.000
    await expect(g.getByText("Valores · Com vaga (+ R$ 25.000)")).toBeVisible();
    await expect(g.getByText(/R\$\s240\.635/).first()).toBeVisible();
    await expect(g.getByText("Unidade 201")).toBeVisible();
    await g.getByRole("button", { name: "Salvar reserva" }).click();
    await expect(page.getByText("Reserva da unidade 201 salva.")).toBeVisible();

    // a tela continua aberta, já nos documentos do cliente
    const salva = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Três" });
    await expect(salva.getByRole("heading", { name: "Documentos do cliente" })).toBeFocused();
    await expect(salva.getByRole("heading", { name: "Documentos do cliente" })).toBeInViewport();
    await salva.getByLabel("Anexar Documento com foto e CPF").setInputFiles(arquivo("identidade.pdf"));
    await expect(salva.getByRole("button", { name: "identidade.pdf" })).toBeVisible();
    await salva.getByLabel("Anexar Outros documentos").setInputFiles([arquivo("conjuge.pdf"), arquivo("procuracao.pdf")]);
    await expect(salva.getByRole("button", { name: "procuracao.pdf", exact: true })).toBeVisible();
    await salva.getByRole("button", { name: "Fechar" }).click();

    await expect(lista.getByText("2 reservas · VGV")).toBeVisible();
    await expect(lista.getByRole("button", { name: /^Reserva 2: Cliente Exemplo Três, unidade 201, vaga 4/ })).toBeVisible();
    // sem o site, a unidade reservada pela Sarto passa a aparecer reservada
    await expect(modelo.getByRole("button", { name: "Unidade 201, Studio, reservada, reserva da Sarto" })).toBeVisible();
    // salvou: não sobra rascunho para recuperar, e os documentos ficaram na reserva
    await page.reload();
    await lista.getByRole("button", { name: /^Reserva 2: Cliente Exemplo Três/ }).click();
    await expect(salva.getByRole("button", { name: "conjuge.pdf", exact: true })).toBeVisible();
    await expect(salva.getByText("Há alterações não salvas")).toHaveCount(0);
  });

  test("fila: outro cliente espera a unidade e assume quando a reserva é encerrada", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Edifício Modelo Sul").click();
    const modelo = cartao(page, "Edifício Modelo Sul");
    const lista = modelo.getByRole("region", { name: "Reservas da Sarto" });
    await lista.getByRole("button", { name: "Nova reserva" }).click();
    const nova = page.getByRole("dialog").filter({ hasText: "Nova reserva" });
    await nova.getByLabel("Nome").fill("Cliente Exemplo Quatro");
    await nova.getByLabel("CPF").fill("529.982.247-25");
    await nova.getByLabel("Unidade").fill("102");
    // a unidade já é de outro cliente da Sarto: só dá para entrar na fila
    await expect(nova.getByText("Este cliente entra na fila, em 1º.")).toBeVisible();
    await expect(nova.getByRole("button", { name: "Salvar reserva" })).toHaveCount(0);
    await nova.getByRole("button", { name: "Pôr na fila" }).click();
    await expect(page.getByText("Cliente Exemplo Quatro entrou na fila da unidade 102.")).toBeVisible();
    // a fila não conta no topo
    await expect(lista.getByText("1 reserva · VGV")).toBeVisible();

    await lista.getByRole("button", { name: /^Reserva 1: Cliente Exemplo Dois/ }).click();
    const dona = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Dois" });
    await dona.getByRole("button", { name: "Encerrar" }).click();
    await expect(page.getByText("Cliente Exemplo Quatro passa a ser o próximo")).toBeVisible();
    await page.getByLabel("Motivo").selectOption("Sem pagamento");
    await page.getByRole("button", { name: "Encerrar", exact: true }).last().click();
    await expect(dona.getByText(/^Sem pagamento, em /)).toBeVisible();
    await dona.getByRole("button", { name: "Fechar" }).click();

    await expect(lista.getByText("A unidade 102 está livre. Cliente Exemplo Quatro é o 1º da fila.")).toBeVisible();
    await expect(modelo.getByRole("button", { name: "Unidade 102, Studio, livre" })).toBeVisible();
    await lista.getByRole("button", { name: "Abrir", exact: true }).click();
    const vez = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Quatro" });
    await vez.getByRole("button", { name: "Passar para a reserva" }).click();
    await expect(vez.getByText(/^Unidade bloqueada até /)).toBeVisible();
    await vez.getByRole("button", { name: "Fechar" }).click();
    await expect(modelo.getByRole("button", { name: "Unidade 102, Studio, reservada, reserva da Sarto" })).toBeVisible();
    // a encerrada fica no histórico
    await lista.getByText("1 encerrada").click();
    await expect(lista.getByRole("button", { name: /Cliente Exemplo Dois, unidade 102, sem vaga, encerrada/ })).toBeVisible();
  });

  test("confirmação da incorporadora e comprovante mudam a situação, e o que foi digitado continua", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Edifício Modelo Sul").click();
    await cartao(page, "Edifício Modelo Sul")
      .getByRole("button", { name: /^Reserva 1: Cliente Exemplo Dois/ })
      .click();
    const g = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Dois" });
    await g.getByLabel("Profissão").fill("Professora");
    await g.getByRole("button", { name: "Confirmada pela incorporadora" }).click();
    await expect(g.getByText(/Falta o comprovante do pagamento\.$/)).toBeVisible();
    await g.getByLabel("Anexar Comprovante do pagamento da reserva").setInputFiles(arquivo("comprovante.pdf"));
    await expect(g.getByText(/Comprovante anexado\.$/)).toBeVisible();
    await expect(g.getByLabel("Profissão")).toHaveValue("Professora");
    await g.getByRole("button", { name: "Salvar reserva" }).click();
    // gravou a ficha sem perder a confirmação nem o documento
    await page.reload();
    await cartao(page, "Edifício Modelo Sul")
      .getByRole("button", { name: /^Reserva 1: Cliente Exemplo Dois, unidade 102, sem vaga, paga/ })
      .click();
    await expect(g.getByLabel("Profissão")).toHaveValue("Professora");
    await expect(g.getByRole("button", { name: "comprovante.pdf" })).toBeVisible();
  });

  test("bloqueio vencido aparece no Início e abre a reserva, que pode ser renovada", async ({ page }) => {
    await page.clock.install({ time: Date.now() + 25 * 3_600_000 });
    await comExemplos(page);
    await page.goto("/");
    await page.getByRole("link", { name: /Bloqueio vencido: unidade 102, Cliente Exemplo Dois/ }).click();
    const g = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Dois" });
    await expect(g.getByText(/^O bloqueio venceu em /)).toBeVisible();
    await g.getByRole("button", { name: "Bloquear por mais 24 h" }).click();
    await expect(g.getByText(/^Unidade bloqueada até /)).toBeVisible();
  });

  test("prazo do registro no card, e excluir o lançamento leva as reservas junto", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Edifício Modelo Sul").click();
    const modelo = cartao(page, "Edifício Modelo Sul");
    await modelo.getByRole("button", { name: "Editar cadastro" }).click();
    const g = page.getByRole("dialog").filter({ hasText: "Edifício Modelo Sul" });
    await g.getByLabel("Prazo do registro").fill("2020-01-10");
    await g.getByRole("button", { name: "Salvar" }).click();
    await expect(modelo.getByText(/^Registro da incorporação até 10\/01\/2020 \(há \d+ dias\)\.$/)).toBeVisible();

    await modelo.getByRole("button", { name: "Editar cadastro" }).click();
    await g.getByRole("button", { name: "Excluir" }).click();
    await expect(page.getByText("A reserva da Sarto sai junto, com os dados e os documentos dos clientes.")).toBeVisible();
    await page.getByRole("button", { name: "Excluir", exact: true }).last().click();
    await expect(page.getByText("1 lançamento.")).toBeVisible();
    // o cliente some também da busca geral
    await page.getByRole("button", { name: "Buscar em todo o painel" }).click();
    await page.getByRole("searchbox", { name: "O que procurar" }).fill("cliente exemplo");
    await expect(page.getByRole("button", { name: /^Cliente Exemplo Um/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Cliente Exemplo Dois/ })).toHaveCount(0);
  });

  test("excluir a reserva solta a unidade", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await setinha(page, "Edifício Modelo Sul").click();
    const modelo = cartao(page, "Edifício Modelo Sul");
    await expect(modelo.getByRole("button", { name: "Unidade 102, Studio, reservada, reserva da Sarto" })).toBeVisible();
    await modelo.getByRole("button", { name: /^Reserva 1: Cliente Exemplo Dois/ }).click();
    const g = page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Dois" });
    await expect(g.getByLabel("Opção escolhida")).toHaveValue("Opção 1");
    await g.getByRole("button", { name: "Excluir" }).click();
    await expect(page.getByText("A unidade 102 volta a aparecer livre.")).toBeVisible();
    await page.getByRole("button", { name: "Excluir", exact: true }).last().click();
    await expect(page.getByText("Reserva da unidade 102 excluída.")).toBeVisible();
    await expect(modelo.getByRole("button", { name: "Unidade 102, Studio, livre" })).toBeVisible();
    await expect(modelo.getByText("Nenhuma reserva da Sarto ainda.")).toBeVisible();
  });

  test("a busca geral acha a reserva pelo nome do cliente", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/");
    const abrir = page.getByRole("button", { name: "Buscar em todo o painel" });
    await expect(abrir).toBeVisible({ timeout: 15_000 });
    await abrir.click();
    await page.getByRole("searchbox", { name: "O que procurar" }).fill("exemplo um");
    await page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: /^Reservas dos lançamentos/ }) })
      .getByRole("button", { name: /Cliente Exemplo Um/ })
      .click();
    await expect(page).toHaveURL(/\/lancamentos$/);
    await expect(page.getByRole("dialog").filter({ hasText: "Reserva de Cliente Exemplo Um" })).toBeVisible();
    await expect(setinha(page, "Residencial Exemplo")).toHaveAttribute("aria-expanded", "true");
  });

  test("perfil sem permissão não vê a tela no menu", async ({ page }) => {
    await comExemplos(page, "locacao");
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Lançamentos" })).toHaveCount(0);
  });
});
