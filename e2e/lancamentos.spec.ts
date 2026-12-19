import { expect, test } from "@playwright/test";
import { comExemplos, xlsx } from "./apoio";

// tudo aqui é inventado: empreendimento, unidades e preços
test.describe("lançamentos", () => {
  test("espelho por andar, filtros, detalhe da unidade e marcação à mão", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/lancamentos");
    await expect(page.getByRole("heading", { name: /Residencial Exemplo/ })).toBeVisible();
    await expect(page.getByText("Tabela V2, importada em")).toBeVisible();
    await expect(page.getByText("de 12 unidades")).toBeVisible();

    // 101 vendida, 203 reservada, 304 indisponível; o resto livre
    await expect(page.getByRole("button", { name: "Unidade 101, Studio, vendida" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Unidade 203, Studio amplo, reservada" })).toBeVisible();

    await page.getByLabel("Só livres").check();
    await expect(page.getByText("9 de 12 unidades com esses filtros.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unidade 101,/ })).toHaveCount(0);
    await page.getByLabel("Tipologia", { exact: true }).selectOption("Sala");
    await expect(page.getByText("2 de 12 unidades com esses filtros.")).toBeVisible();
    await page.getByRole("button", { name: "Limpar" }).click();
    await expect(page.getByText("12 unidades em 3 andares.")).toBeVisible();

    await page.getByRole("button", { name: /^Unidade 102,/ }).click();
    const gaveta = page.getByRole("dialog");
    await expect(gaveta.getByText("Unidade 102")).toBeVisible();
    await expect(gaveta.getByText("Com vaga (+ R$ 20.000)")).toBeVisible();
    await expect(gaveta.getByText(/R\$\s225\.000/).first()).toBeVisible();
    await gaveta.getByLabel("Situação da unidade").selectOption("reservada");
    await expect(page.getByText("Unidade 102: reservada.")).toBeVisible();
    await gaveta.getByRole("button", { name: "Fechar" }).first().click();
    await expect(page.getByRole("button", { name: "Unidade 102, Studio, reservada" })).toBeVisible();
  });

  test("cadastra o lançamento e sobe a tabela de vendas em Excel", async ({ page }) => {
    await page.goto("/lancamentos");
    await expect(page.getByText("Nenhum lançamento cadastrado.")).toBeVisible();
    await page.getByRole("button", { name: "Cadastrar o primeiro" }).click();
    const gaveta = page.getByRole("dialog");
    await gaveta.getByLabel("Nome").fill("Torre de Teste");
    await gaveta.getByLabel("Endereço da situação no site").fill("http://inseguro.example.com/s");
    await gaveta.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("O endereço da situação precisa começar com https://")).toBeVisible();
    await gaveta.getByLabel("Endereço da situação no site").fill("");
    await gaveta.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Lançamento cadastrado. Agora suba a tabela de vendas.")).toBeVisible();

    await page.getByLabel("Subir a tabela (Excel)").setInputFiles({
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
    await expect(page.getByRole("button", { name: "Unidade 301, Studio, vendida" })).toBeVisible();
    // com o site valendo, a marcação à mão não conta
    await expect(page.getByRole("button", { name: "Unidade 101, Studio, livre" })).toBeVisible();
    await expect(page.getByText("Situação do site lida em")).toBeVisible();
    await expect(page.getByText("de 8").first()).toBeVisible();
    expect(pedidos).toBeGreaterThan(0);

    await page.getByRole("button", { name: /^Unidade 302,/ }).click();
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
    await expect(page.getByRole("button", { name: "Unidade 101, Studio, sem leitura" })).toBeVisible();
  });

  test("a busca geral leva ao lançamento, e a busca da tela fica para as unidades", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/");
    const abrir = page.getByRole("button", { name: "Buscar em todo o painel" });
    await expect(abrir).toBeVisible({ timeout: 15_000 });
    await abrir.click();
    await page.getByRole("searchbox", { name: "O que procurar" }).fill("residencial exemplo");
    // os resultados vêm agrupados por tela; outras telas também citam o exemplo
    await page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: /^Lançamentos/ }) })
      .getByRole("button", { name: /Residencial Exemplo/ })
      .click();
    await expect(page).toHaveURL(/\/lancamentos$/);
    await expect(page.getByRole("heading", { name: /Residencial Exemplo/ })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Buscar unidade, tipologia ou vista" })).toHaveValue("");
    await expect(page.getByText("12 unidades em 3 andares.")).toBeVisible();
  });

  test("perfil sem permissão não vê a tela no menu", async ({ page }) => {
    await comExemplos(page, "locacao");
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Lançamentos" })).toHaveCount(0);
  });
});
