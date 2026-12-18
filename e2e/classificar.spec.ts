import { expect, test } from "@playwright/test";
import { CONTAS } from "../src/lib/fin/exemplo.fixture";
import { classificar, estornar } from "../src/lib/fin/lancamentos";
import { montarMes } from "../src/lib/fin/painel";
import type { Evento } from "../src/lib/fin/tipos";
import { comExemplos } from "./apoio";

/** movimentos inventados do extrato, ainda sem categoria; a rota do financeiro é simulada com as regras de verdade */
const movimento = (id: string, descricao: string, valor: number): Evento => ({
  id,
  tipo: "ajuste",
  data: "2026-12-05",
  competencia: "2026-12",
  descricao,
  area: "administrativo",
  partidas: [
    { contaId: "banco:a", valor: -valor },
    { contaId: "a-classificar", valor },
  ],
  por: "Painel",
});

test("classificar movimentos do extrato, os iguais juntos, e desfazer", async ({ page }) => {
  const eventos: Evento[] = [
    movimento("00000000-0000-4000-8000-000000000001", "Tarifa Pix", 150),
    movimento("00000000-0000-4000-8000-000000000002", "Tarifa Pix", 150),
    movimento("00000000-0000-4000-8000-000000000003", "Pix recebido", -90000),
  ];
  const pedidos: Record<string, unknown>[] = [];
  const TUDO = { areas: ["administrativo", "locacao", "vendas"], veTudo: true, aprova: ["administrativo", "locacao", "vendas"] } as Parameters<typeof montarMes>[3];
  await comExemplos(page);
  await page.route("**/api/financeiro**", async (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: montarMes({ contas: CONTAS, titulos: [], eventos, compromissos: [] }, "2026-12", "2026-12-18", TUDO) });
    const p = r.request().postDataJSON() as Record<string, unknown>;
    pedidos.push(p);
    if (p.acao === "classificar")
      for (const id of p.eventos as string[]) {
        const e = eventos.find((x) => x.id === id) as Evento;
        eventos.push(classificar(e, { contaId: p.contaId as string, area: p.area as "administrativo" }, { data: "2026-12-18", por: "Teste", pedido: p.pedido as string }, CONTAS));
      }
    if (p.acao === "estornar") eventos.push(estornar(eventos.find((x) => x.id === p.eventoId) as Evento, { data: "2026-12-18", por: "Teste" }, CONTAS));
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/financeiro");
  await page.getByRole("tab", { name: "Mês (novo)" }).click();

  const caixa = page.locator("section").filter({ has: page.getByText("Entrou e saiu dos bancos", { exact: true }) });
  await expect(caixa).toContainText("3 movimentos do banco estão sem categoria");

  // a tarifa: saída, então só categorias de saída; o outro "Tarifa Pix" vai junto
  await caixa.getByRole("button", { name: "Classificar Tarifa Pix" }).first().click();
  const gaveta = page.getByRole("dialog", { name: "Classificar movimento" });
  const categoria = gaveta.getByLabel("Para onde foi o dinheiro");
  await expect(categoria.locator("option", { hasText: "Taxa de administração" })).toHaveCount(0);
  await categoria.selectOption({ label: "Tarifas bancárias" });
  await expect(gaveta.getByLabel(/Classificar junto o outro movimento/)).toBeChecked();
  await gaveta.getByRole("button", { name: "Classificar 2 movimentos" }).click();
  await expect(page.getByText("2 movimentos classificados")).toBeVisible();
  expect(pedidos.at(-1)).toMatchObject({ acao: "classificar", contaId: "tarifas-bancarias", area: "administrativo" });
  expect(pedidos.at(-1)?.eventos).toHaveLength(2);
  await expect(caixa).toContainText("1 movimento do banco está sem categoria");
  await expect(caixa.getByText("em Tarifas bancárias")).toHaveCount(2);

  // a entrada: só categorias de entrada
  await caixa.getByRole("button", { name: "Classificar Pix recebido" }).click();
  const origem = gaveta.getByLabel("De onde veio o dinheiro");
  await expect(origem.locator("option", { hasText: "Tarifas bancárias" })).toHaveCount(0);
  await origem.selectOption({ label: "Comissão de venda: lote" });
  await gaveta.getByLabel("Área").selectOption({ label: "Vendas" });
  await gaveta.getByRole("button", { name: "Classificar", exact: true }).click();
  await expect(page.getByText("Movimento classificado")).toBeVisible();
  await expect(caixa).not.toContainText("sem categoria");
  expect(pedidos.at(-1)).toMatchObject({ contaId: "comissao-venda-lote", area: "vendas" });

  // desfazer (segurar) devolve o movimento para sem categoria
  const desfazer = caixa.getByRole("button", { name: "Desfazer a categoria de Pix recebido" });
  const caixaDesfazer = await desfazer.boundingBox();
  if (!caixaDesfazer) throw new Error("botão sem posição");
  await page.mouse.move(caixaDesfazer.x + caixaDesfazer.width / 2, caixaDesfazer.y + caixaDesfazer.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1300);
  await page.mouse.up();
  await expect(caixa).toContainText("1 movimento do banco está sem categoria");
});
