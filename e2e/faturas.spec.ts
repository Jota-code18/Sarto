import { expect, type Page, test } from "@playwright/test";
import { brCompLongo, competencia, diaNoMes, hoje, maisComp, maisDias, maisMeses } from "../src/lib/datas";
import type { Cobranca, Contrato, Dados, Repasse } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

const comp = competencia(hoje());
const contrato = (d: Dados, id: string, p: Partial<Contrato> = {}) =>
  d.contratos.push({
    ...d.contratos[0],
    id,
    codigo: id,
    imovel: `Imóvel ${id}`,
    inquilino: { nome: `Inquilino ${id}`, doc: "", tel: "62999990000", email: "" },
    proprietario: { nome: `Dono ${id}`, doc: "", tel: "", email: "", pix: `${id.toLowerCase()}@pix` },
    inicio: maisMeses(hoje(), -8),
    fim: maisMeses(hoje(), 22),
    status: "ativo",
    encargosNoBoleto: false,
    condominio: 0,
    iptuMensal: 0,
    aluguel: 2000,
    imoveisDoDono: 1,
    ...p,
  });
const fatura = (d: Dados, id: string, p: Partial<Cobranca> = {}) =>
  d.cobrancas.push({
    id: `cob_${id}`,
    contratoId: id,
    comp,
    vencimento: maisDias(hoje(), 5),
    aluguel: 2000,
    encargos: 0,
    extra: 0,
    extraMotivo: "",
    avisos: [],
    ...p,
  });
const repasse = (d: Dados, id: string, p: Partial<Repasse> = {}) =>
  d.repasses.push({
    id: `rep_${id}`,
    contratoId: id,
    comp,
    bruto: 2000,
    taxa: 200,
    taxaPct: 10,
    descontos: 0,
    descontoMotivo: "",
    liquido: 1800,
    previsto: diaNoMes(comp, 28),
    status: "calculado",
    ...p,
  });
/** Só os contratos do teste: números previsíveis */
const soCom = (page: Page, montar: (d: Dados) => void, perfil = "socios") =>
  comExemplos(page, perfil, (d) => {
    const modelo = d.contratos[0];
    d.contratos = [modelo];
    d.contasInquilino = [];
    d.cobrancas = [];
    d.repasses = [];
    montar(d);
    d.contratos = d.contratos.slice(1);
  });
const linha = (page: Page, texto: string) => page.getByRole("row").filter({ hasText: texto });
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("fatura em três partes, com lançamento novo e cancelamento", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "A");
    fatura(d, "A");
  });
  await page.goto("/locacao/cobrancas");
  await page.getByRole("button", { name: /^Inquilino A/ }).click();
  const g = page.getByRole("dialog");
  const parte = (nome: RegExp) => g.getByRole("region", { name: nome });
  await expect(parte(/^Locatário/)).toContainText(/R\$\s2\.000,00/);
  await expect(parte(/^Locador/)).toContainText(/R\$\s1\.800,00/);
  await expect(parte(/^Sarto/)).toContainText(/R\$\s200,00/);

  // desconto de 100: sai do dono, e a taxa cai junto
  await g.getByRole("button", { name: "Novo lançamento" }).click();
  await g.getByLabel(/^Valor/).fill("100");
  await g.getByRole("button", { name: "Salvar lançamento" }).click();
  await expect(parte(/^Locatário/)).toContainText(/R\$\s1\.900,00/);
  await expect(parte(/^Locador/)).toContainText(/R\$\s1\.710,00/);
  await expect(parte(/^Sarto/)).toContainText(/R\$\s190,00/);
  await semRolagem(page);

  // cancelada sai da conta, fica no filtro e volta
  await g.getByRole("button", { name: "Cancelar fatura" }).click();
  await page.getByLabel("Motivo").fill("duplicada");
  await page.getByRole("button", { name: "Cancelar fatura" }).last().click();
  await page.goto("/locacao/cobrancas");
  await expect(page.getByText("Nenhuma cobrança neste mês.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Gerar .* do mês/ })).toHaveCount(0);
  await page.getByLabel("Situação da fatura").selectOption("cancelada");
  await expect(linha(page, "Inquilino A")).toContainText("Cancelada");
});

test("lançamento recorrente do contrato entra na próxima fatura", async ({ page }) => {
  await soCom(page, (d) => contrato(d, "B"));
  await page.goto("/locacao?c=B");
  await page.getByRole("tab", { name: "Faturas" }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("button", { name: "Novo lançamento" }).click();
  await g.getByLabel("Categoria").selectOption("Garagem");
  await g.getByLabel("Quando").selectOption("recorrente");
  await g.getByLabel(/^Valor/).fill("150");
  await g.getByRole("button", { name: "Salvar lançamento" }).click();
  await expect(g.getByRole("listitem", { name: "Garagem" })).toContainText(/Todo mês desde/);

  await page.goto(`/locacao/cobrancas?aba=agendadas&mes=${maisComp(comp, 1)}`);
  await expect(page.getByText(brCompLongo(maisComp(comp, 1)), { exact: true })).toBeVisible();
  await expect(linha(page, "Inquilino B")).toContainText(/R\$\s2\.150,00/);
  await linha(page, "Inquilino B").getByRole("button", { name: "Gerar agora" }).click();
  await page.getByRole("tab", { name: /^Cobranças do mês/ }).click();
  await expect(linha(page, "Inquilino B")).toContainText(/R\$\s2\.150,00/);
});

test("baixa em lote, aprovação e repasse programado e dividido", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "C", { coproprietarios: [{ id: "c2", nome: "Beto Teste", doc: "", tel: "", email: "", pix: "beto@pix", parte: 40 }] as Contrato["coproprietarios"] });
    contrato(d, "D");
    fatura(d, "C");
    fatura(d, "D");
  });
  await page.goto("/locacao/cobrancas");
  await page.getByRole("checkbox", { name: /^Marcar todos/ }).check();
  await expect(page.getByText(/2 faturas, R\$\s4\.000,00/)).toBeVisible();
  await semRolagem(page);
  await page.getByRole("button", { name: "Dar baixa em 2" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Dar baixa/ })
    .click();
  await expect(page.getByText(/2 baixas feitas/)).toBeVisible();

  await page.getByRole("tab", { name: /^Repasses do mês/ }).click();
  // 1.800 divididos: 60% e 40%
  await expect(linha(page, "Dono C")).toContainText(/Beto: R\$\s720,00/);
  await page.getByRole("checkbox", { name: /^Marcar todos/ }).check();
  await page.getByRole("button", { name: "Aprovar 2" }).click();
  await page.getByRole("checkbox", { name: /^Marcar todos/ }).check();
  await page.getByRole("button", { name: "Programar 2" }).click();
  await page.getByLabel("Dia da transferência").fill(maisDias(hoje(), 2));
  await page.getByRole("dialog").getByRole("button", { name: "Programar", exact: true }).click();
  await expect(linha(page, "Dono C")).toContainText("Programado");
  await expect(linha(page, "Dono C").getByRole("button", { name: "Copiar Pix de Beto" })).toBeVisible();
});

test("Pix trocado depois da aprovação volta para aprovar", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "E", { pixMudou: { em: new Date().toISOString(), por: "Fulano Teste" } });
    fatura(d, "E", { pagoEm: hoje(), valorPago: 2000 });
    repasse(d, "E", { status: "aprovado", aprovado: { em: "2026-01-02T10:00:00.000Z", por: "Sócio" } });
  });
  await page.goto("/locacao/cobrancas?aba=repasses");
  await expect(linha(page, "Dono E")).toContainText("Confirme com o proprietário por telefone");
  await expect(linha(page, "Dono E").getByRole("button", { name: "Marcar pago" })).toHaveCount(0);
  await linha(page, "Dono E").getByRole("button", { name: "Aprovar de novo" }).click();
  await expect(linha(page, "Dono E").getByRole("button", { name: "Marcar pago" })).toBeVisible();
});

test("mapa por categoria fecha a conta do mês", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "F");
    fatura(d, "F", { encargos: 300 });
  });
  await page.goto("/locacao/cobrancas?aba=mapa");
  await expect(linha(page, "Aluguel").first()).toContainText(/2\.000,00/);
  await expect(linha(page, "Taxa de administração")).toContainText(/200,00/);
  await expect(page.getByRole("row").last()).toContainText(/2\.300,00/);
  await semRolagem(page);
});

test("filtro salvo fica no aparelho e se aplica de novo", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "G");
    fatura(d, "G", { pagoEm: hoje(), valorPago: 2000 });
  });
  await page.goto("/locacao/cobrancas");
  await page.getByLabel("Situação da fatura").selectOption("paga");
  await page.getByRole("button", { name: "Salvar este filtro" }).click();
  await page.getByLabel("Nome do filtro").fill("Pagas do mês");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Situação da fatura")).toHaveValue("ativas");
  await page.getByRole("button", { name: "Pagas do mês", exact: true }).click();
  await expect(page.getByLabel("Situação da fatura")).toHaveValue("paga");
});

test("boleto com Pix e e-mail com a situação de lido, quando ligados", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "H", {
      // o banco exige documento e endereço de quem paga
      inquilino: { nome: "Inquilino H", doc: "52998224725", tel: "", email: "h@exemplo.com" },
      endereco: "Rua de Teste, 1",
      bairro: "Centro",
      cidade: "Anápolis",
      uf: "GO",
      cep: "75000000",
    });
    fatura(d, "H");
    d.emails = [
      {
        id: "em1",
        tipo: "aviso",
        passo: 5,
        contratoId: "H",
        cobrancaId: "cob_H",
        para: ["h@exemplo.com"],
        assunto: "Aluguel",
        situacao: "lido",
        em: new Date().toISOString(),
        por: "Rotina diária",
        eventos: [
          { situacao: "enviado", em: new Date().toISOString() },
          { situacao: "lido", em: new Date().toISOString() },
        ],
      },
    ];
  });
  // servidor de mentira: nenhum boleto nem e-mail sai daqui
  const pedidos: string[] = [];
  await page.route("**/api/emails", (r) => r.fulfill({ json: { ligado: true, confirma: true } }));
  await page.route("**/api/boletos", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { ligado: true, ambiente: "producao" } });
    const c = r.request().postDataJSON();
    pedidos.push(`${c.acao} ${c.id}`);
    return r.fulfill({
      json: {
        boleto: {
          id: "bol1",
          cobrancaId: "cob_H",
          contratoId: "H",
          comp,
          ambiente: "producao",
          situacao: "aberto",
          valor: 2000,
          valorFatura: 2000,
          vencimento: maisDias(hoje(), 5),
          multaPct: 10,
          jurosMes: 1,
          nossoNumero: "123",
          linha: "75691234560000000000000000000000000000000000000",
          pix: "pix-copia-e-cola-de-teste",
          em: new Date().toISOString(),
          por: "V",
          historico: [{ em: new Date().toISOString(), texto: "Emitido por V" }],
        },
      },
    });
  });
  await page.goto("/locacao/cobrancas");
  await expect(linha(page, "Inquilino H")).toContainText("E-mail: lido");
  await page.getByRole("button", { name: /^Inquilino H/ }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("button", { name: /^Emitir boleto/ }).click();
  // na vida real o boleto chega pelo banco; aqui a resposta do servidor basta
  await expect(page.getByText(/^Boleto de R\$\s2\.000,00 emitido/)).toBeVisible();
  expect(pedidos).toEqual(["emitir cob_H"]);
  await semRolagem(page);
});

test("contrato novo em etapas: volta para a etapa em que parou", async ({ page }) => {
  await soCom(page, () => undefined);
  await page.route("https://viacep.com.br/**", (r) => r.fulfill({ json: { logradouro: "Rua de Teste", bairro: "Centro", localidade: "Anápolis", uf: "GO" } }));
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  await expect(g.getByText("Etapa 1 de 7")).toBeVisible();
  await g.getByLabel("CEP").fill("75000-000");
  await expect(g.getByLabel("Bairro")).toHaveValue("Centro");
  await expect(g.getByLabel("Endereço completo")).toHaveValue(/^Rua de Teste/);
  await g.getByLabel(/^Imóvel/).fill("Imóvel novo");
  await g.getByRole("button", { name: "Continuar para inquilino" }).click();
  await g.getByLabel(/^Nome/).first().fill("Lia Teste");
  await semRolagem(page);
  // a tela sumiu no meio: volta com o que foi digitado, na mesma etapa
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  await page.getByRole("button", { name: "Recuperar" }).click();
  await expect(g.getByText("Etapa 2 de 7")).toBeVisible();
  await expect(g.getByLabel(/^Nome/).first()).toHaveValue("Lia Teste");
});
