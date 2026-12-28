import { expect, type Page, test } from "@playwright/test";
import { comissoesLancadas, titulosDaComissao } from "../src/lib/fin/comissao";
import { CONTAS } from "../src/lib/fin/exemplo.fixture";
import { montarMes } from "../src/lib/fin/painel";
import type { Titulo } from "../src/lib/fin/tipos";
import type { Dados } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

// tudo aqui é inventado: empreendimento, pessoas e valores; a rota do financeiro é simulada com as regras de verdade
const AREAS = ["administrativo", "locacao", "vendas"] as Parameters<typeof montarMes>[3]["areas"];
const TUDO = { areas: AREAS, veTudo: true, aprova: AREAS };

/** A reserva da unidade 102 já confirmada, com 3 parcelas na entrada e a corretora escolhida */
function vendida(d: Dados, x: Partial<Dados["reservas"][number]> = {}) {
  Object.assign(d.reservas[1], {
    cliente: "Ana Exemplo Teste",
    confirmada: { em: new Date().toISOString(), por: "Igor" },
    corretorId: "cor_0",
    entradaVezes: 3,
    ...x,
  });
  return d.reservas[1];
}
async function financeiro(page: Page, dados: () => Dados, titulos: Titulo[]) {
  const pedidos: Record<string, unknown>[] = [];
  await page.route("**/api/financeiro**", async (r) => {
    const url = r.request().url();
    if (url.includes("/comissao")) return r.fulfill({ json: { reservas: comissoesLancadas(titulos), podeCancelar: true } });
    if (r.request().method() === "GET") {
      const mes = new URL(url).searchParams.get("mes") ?? new Date().toISOString().slice(0, 7);
      return r.fulfill({ json: montarMes({ contas: CONTAS, titulos, eventos: [], compromissos: [] }, mes, new Date().toISOString().slice(0, 10), TUDO) });
    }
    const p = r.request().postDataJSON() as Record<string, unknown>;
    pedidos.push(p);
    const d = dados();
    const reserva = d.reservas[1];
    if (p.acao === "comissao")
      titulos.push(
        ...titulosDaComissao(
          { reserva, empreendimento: d.empreendimentos[1], corretor: { id: d.corretores[0].id, nome: d.corretores[0].nome } },
          p.vezes as number,
          p.primeiro as string,
          titulos,
        ),
      );
    if (p.acao === "cancelarComissao") for (const t of titulos) if (t.situacao === "aberto") t.situacao = "cancelado";
    return r.fulfill({ json: { ok: true } });
  });
  return pedidos;
}
const ficha = (page: Page) => page.getByRole("dialog").filter({ hasText: "Reserva de Ana Exemplo Teste" });
const comissao = (page: Page) => ficha(page).getByRole("region", { name: "Comissão" });

test("a promessa assinada libera a comissão, que entra parcelada no financeiro uma vez só", async ({ page }) => {
  let d!: Dados;
  const titulos: Titulo[] = [];
  await comExemplos(page, "socios", (x) => {
    vendida(x);
    d = x;
  });
  const pedidos = await financeiro(page, () => d, titulos);
  await page.goto("/lancamentos?r=res_1");

  // antes da promessa: quanto dá e o que falta
  await expect(comissao(page)).toContainText(/5% do preço da unidade: R\$\s[\d.]+,\d{2}/);
  await expect(comissao(page)).toContainText("promessa");
  await expect(comissao(page).getByRole("button", { name: "Lançar no financeiro" })).toHaveCount(0);

  await ficha(page).getByRole("button", { name: "Marcar promessa assinada" }).click();
  await expect(page.getByText("Promessa da unidade 102 assinada.")).toBeVisible();
  await expect(ficha(page).getByText(/^Promessa de compra e venda assinada em/)).toBeVisible();

  // as parcelas da entrada já vêm no campo; mudar o número muda a prévia
  await expect(comissao(page).getByLabel("Em quantas parcelas a Sarto recebe")).toHaveValue("3");
  await expect(comissao(page).getByRole("list", { name: "Parcelas da comissão" }).getByRole("listitem")).toHaveCount(3);
  await comissao(page).getByLabel("Em quantas parcelas a Sarto recebe").fill("0");
  await comissao(page).getByRole("button", { name: "Lançar no financeiro" }).click();
  await expect(page.getByText(/^Falta: em quantas parcelas a Sarto recebe/)).toBeVisible();
  await expect(comissao(page).getByLabel("Em quantas parcelas a Sarto recebe")).toBeFocused();
  expect(pedidos).toEqual([]);
  await comissao(page).getByLabel("Em quantas parcelas a Sarto recebe").fill("2");
  await comissao(page).getByRole("button", { name: "Lançar no financeiro" }).click();
  await expect(page.getByText("Comissão lançada no financeiro.")).toBeVisible();
  expect(pedidos).toEqual([{ acao: "comissao", reservaId: "res_1", vezes: 2, primeiro: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);

  await expect(comissao(page).getByText("No financeiro", { exact: true })).toBeVisible();
  await expect(comissao(page).getByText("A receber", { exact: true })).toHaveCount(2);
  await expect(comissao(page).getByText(/^Corretor, Ana Prado:/)).toHaveCount(2);
  await expect(comissao(page).getByRole("button", { name: "Lançar no financeiro" })).toHaveCount(0);
  // a promessa não se desfaz com a comissão lançada
  await expect(ficha(page).getByRole("button", { name: "Desfazer a promessa" })).toHaveCount(0);

  // a 1ª parcela entrou: ao reabrir, a tela mostra o que o servidor diz
  for (const t of titulos) if (t.lado === "receber" && t.id.endsWith(":1")) t.situacao = "quitado";
  await page.reload();
  await expect(comissao(page).getByText("Recebida", { exact: true })).toHaveCount(1);
  await expect(comissao(page).getByText(", a pagar")).toHaveCount(2);
  await comissao(page).getByRole("button", { name: "Cancelar o que falta receber" }).click();
  await page.getByRole("button", { name: "Cancelar a comissão", exact: true }).click();
  await expect(page.getByText("Comissão a receber cancelada.")).toBeVisible();
  expect(pedidos.at(-1)).toEqual({ acao: "cancelarComissao", reservaId: "res_1" });
});

test("o painel do lançamento mostra situação, comissão por corretor e prazos, e o mês trava o repasse", async ({ page }) => {
  let d!: Dados;
  const titulos: Titulo[] = [];
  await comExemplos(page, "socios", (x) => {
    vendida(x, { promessaEm: new Date().toISOString().slice(0, 10), comissaoEm: new Date().toISOString() });
    d = x;
  });
  await financeiro(page, () => d, titulos);
  titulos.push(
    ...titulosDaComissao(
      { reserva: d.reservas[1], empreendimento: d.empreendimentos[1], corretor: { id: "cor_0", nome: "Ana Prado" } },
      1,
      new Date().toISOString().slice(0, 10),
      [],
    ),
  );
  await page.goto("/lancamentos");
  const cartao = page.locator("section[id^=lancamento-]").filter({ has: page.getByRole("heading", { name: new RegExp(`^${d.empreendimentos[1].nome}`) }) });
  await page.getByRole("button", { name: new RegExp(`^${d.empreendimentos[1].nome}`) }).click();
  await cartao.getByRole("button", { name: "Ver resultado" }).click();
  const painel = page.getByRole("dialog", { name: "Resultado da Sarto" });
  await expect(painel.getByRole("region", { name: "Reservas por situação" })).toContainText("Promessa assinada");
  await expect(painel.getByRole("region", { name: "Comissão do lançamento" })).toContainText("Fica com a Sarto");
  await expect(painel.getByRole("region", { name: "Por corretor" })).toContainText("Ana Prado");
  await expect(painel.getByRole("region", { name: "Por corretor" })).toContainText("Falta pagar");
  // o prazo abre a reserva
  await painel.getByRole("button", { name: /^Comissão a receber: unidade 102/ }).click();
  await expect(ficha(page)).toBeVisible();

  await page.goto("/financeiro");
  await page.getByRole("tab", { name: "Mês (novo)" }).click();
  const linha = page.getByRole("listitem").filter({ hasText: "Repasse ao corretor: unidade 102" }).first();
  await expect(linha).toContainText("Espera a comissão entrar");
  await expect(linha.getByRole("button", { name: "Aprovar" })).toHaveCount(0);
  await expect(linha.getByRole("button", { name: "Pagar" })).toHaveCount(0);
});

test("quem não vê o financeiro acompanha a venda sem os valores da comissão", async ({ page }) => {
  await comExemplos(page, "comercial", (x) => void vendida(x, { promessaEm: new Date().toISOString().slice(0, 10) }));
  let chamou = false;
  await page.route("**/api/financeiro**", (r) => {
    chamou = true;
    return r.fulfill({ status: 403, json: { erro: "Sem permissão" } });
  });
  await page.goto("/lancamentos?r=res_1");
  await expect(ficha(page).getByText("A comissão desta venda é lançada por quem tem o acesso de financeiro.")).toBeVisible();
  await expect(comissao(page)).toHaveCount(0);
  expect(chamou).toBe(false);
});
