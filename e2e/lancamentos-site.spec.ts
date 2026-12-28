import { expect, type Page, test } from "@playwright/test";
import type { SiteDoLancamento } from "../src/lib/siteLancamento";
import type { Empreendimento, TabelaVendas } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

// o site da incorporadora é simulado e tudo aqui é inventado
const NOME = "Residencial Exemplo";
const cartao = (page: Page) => page.locator("section[id^=lancamento-]").filter({ has: page.getByRole("heading", { name: new RegExp(`^${NOME}`) }) });
const setinha = (page: Page) => page.getByRole("button", { name: new RegExp(`^${NOME}`) });
/** uma planta de mentira: retângulo cinza com quatro apartamentos */
const PLANTA = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#fff"/>${[0, 1, 2, 3]
  .map((i) => `<rect x="${80 + i * 260}" y="160" width="240" height="480" fill="#eee" stroke="#444" stroke-width="6"/>`)
  .join("")}</svg>`;

type Muda = (site: SiteDoLancamento, e: Empreendimento) => void;
async function abrir(page: Page, muda: Muda = () => undefined, perfil?: Parameters<typeof comExemplos>[1]) {
  let site: SiteDoLancamento | undefined;
  await comExemplos(page, perfil ?? "socios", (d) => {
    const e: Empreendimento = d.empreendimentos[0];
    e.fonteSituacao = "https://incorporadora.example.com/situacao";
    e.fonteTour = "https://incorporadora.example.com/tours/exemplo/tour.json";
    e.descontos = { vista: 10 };
    const lido: SiteDoLancamento = {
      tabela: structuredClone(e.tabela) as TabelaVendas,
      descontos: { vista: 10 },
      correcao: "Correção mensal pelo INCC até a entrega.",
      notas: {},
      plantas: [
        { i: 0, nome: "Garagem 1", largura: 1200, altura: 800, andares: [], finais: {} },
        { i: 1, nome: "Andar tipo", largura: 1200, altura: 800, andares: [1, 2, 3], finais: { "1": [16.7, 50], "2": [38.4, 50], "3": [60.1, 50], "4": [81.8, 50] } },
      ],
      vagas: ["001", "002", "003", "004"].map((n, i) => ({ n, lugar: "Garagem 1", planta: 0, x: 16.7 + i * 21.7, y: 50 })),
      aviso: "Empreendimento de exemplo, sem registro de incorporação.",
      tour: "https://incorporadora.example.com/?tour=exemplo",
      mapa: null,
      em: "2026-12-20T13:00:00.000Z",
    };
    muda(lido, e);
    site = lido;
  });
  await page.route(/\/api\/dados\/situacao\?/, (r) =>
    r.fulfill({ json: { unidades: { "101": "vendida", "102": "reservada" }, vagasOcupadas: ["001"], em: "2026-12-20T13:00:00.000Z" } }),
  );
  await page.route(/\/api\/dados\/site\?/, (r) => r.fulfill({ json: site }));
  await page.route(/\/api\/dados\/site\/planta\?/, (r) => r.fulfill({ contentType: "image/svg+xml", body: PLANTA }));
  await page.goto("/lancamentos");
  await expect(cartao(page).locator("[role=tooltip]").getByText("Situação do site lida em")).toBeAttached();
}
const semRolagemLateral = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe("o que vem do site da incorporadora", () => {
  test("tabela nova: mostra o que mudou e só troca quando a pessoa confirma", async ({ page }) => {
    await abrir(page, (site) => {
      const t = site.tabela as TabelaVendas;
      t.versao = "V3";
      t.unidades[2].precos[0][0] += 10_000;
      site.descontos = { vista: 12, parcelas: 8, vezes: 12, semCorrecao: true };
    });
    const card = cartao(page);
    await expect(card.getByText(/^A incorporadora publicou a tabela V3: 1 unidade com preço novo/)).toBeVisible();
    const balao = card.locator("[role=tooltip]");
    await expect(balao.getByText(/Tabela V2, importada em/)).toBeAttached();
    await expect(balao.getByText(/^Tabela igual à do site/)).toHaveCount(0);

    await card.getByRole("button", { name: "Ver o que mudou" }).click();
    const g = page.getByRole("dialog");
    await expect(g.getByText("V2 → V3")).toBeVisible();
    await expect(g.getByText("À vista: 12%; Em 12 parcelas: 8%")).toBeVisible();
    await expect(g.getByText(/As reservas já feitas mantêm o preço/)).toBeVisible();
    await semRolagemLateral(page);
    await g.getByRole("button", { name: "Atualizar o painel" }).click();
    await expect(page.getByText("Tabela V3 do site no painel.")).toBeVisible();
    await expect(balao).toBeHidden();
    await card.getByRole("button", { name: "Sobre a tabela e a situação" }).click();
    await expect(balao.getByText(/^Tabela igual à do site/)).toBeVisible();
    await expect(balao.getByText(/Tabela V3, importada em/)).toBeVisible();
    await expect(balao.getByText("Situação do site lida em 20/12 10:00.")).toBeVisible();
    await semRolagemLateral(page);
  });

  test("à vista fica só o Ler agora; a hora da leitura aparece para quem pediu", async ({ page }) => {
    await abrir(page);
    const card = cartao(page);
    await expect(card.locator("[role=tooltip]")).toBeHidden();
    await expect(card.getByRole("status").getByText("Situação do site lida em")).toHaveCount(0);
    await page.route(/\/api\/dados\/situacao\?/, (r) => r.fulfill({ json: { unidades: { "101": "vendida" }, vagasOcupadas: ["001"], em: "2026-12-20T14:30:00.000Z" } }));
    await card.getByRole("button", { name: "Ler agora" }).click();
    await expect(card.getByRole("status").getByText("Situação do site lida em 20/12 11:30.")).toBeVisible();
    // leitura que falha avisa, e a hora de antes não passa por nova
    await page.route(/\/api\/dados\/situacao\?/, (r) => r.fulfill({ status: 502, json: { erro: "O site da incorporadora não respondeu." } }));
    await card.getByRole("button", { name: "Ler agora" }).click();
    await expect(card.getByRole("status")).toHaveText("O site da incorporadora não respondeu. Mostrando a última leitura.");
    await semRolagemLateral(page);
  });

  test("site fora do ar: avisa, e a tabela do painel continua valendo", async ({ page }) => {
    await abrir(page);
    await page.route(/\/api\/dados\/site\?/, (r) => r.fulfill({ status: 502, json: { erro: "O site da incorporadora não respondeu. Tento de novo em alguns minutos." } }));
    await page.reload();
    await expect(cartao(page).getByText("Tabela do site: O site da incorporadora não respondeu.")).toBeVisible();
    await expect(
      cartao(page)
        .locator("[role=tooltip]")
        .getByText(/Tabela V2, importada em/),
    ).toBeAttached();
  });

  test("a unidade mostra o preço com desconto, o lugar na planta e a mensagem para o cliente", async ({ page }) => {
    await abrir(page);
    await setinha(page).click();
    await cartao(page)
      .getByRole("button", { name: /^Unidade 201,/ })
      .click();
    const g = page.getByRole("dialog");
    await expect(g.getByText("À vista (10% de desconto)").first()).toBeVisible();
    const planta = g.getByRole("region", { name: "Lugar na planta" });
    await expect(planta.getByRole("img", { name: "Planta: Andar tipo, com a unidade 201 em destaque" })).toBeVisible();
    // o final 1 fica na beira do andar: aproximado, vai para o meio do quadro em vez de sair cortado
    const meio = async (x: number) => {
      const [quadro, img] = await Promise.all([planta.locator("figure > div").boundingBox(), planta.getByRole("img").boundingBox()]);
      if (!quadro || !img) throw new Error("a planta não está na tela");
      return { zoom: img.width / quadro.width, dx: (img.x + (img.width * x) / 100 - quadro.x) / quadro.width, dy: (img.y + img.height / 2 - quadro.y) / quadro.height };
    };
    expect((await meio(16.7)).dx).toBeCloseTo(0.167, 1);
    await planta.getByRole("button", { name: "Aproximar" }).click();
    await expect.poll(async () => (await meio(16.7)).zoom).toBeCloseTo(2.5, 1);
    expect((await meio(16.7)).dx).toBeCloseTo(0.5, 1);
    expect((await meio(16.7)).dy).toBeCloseTo(0.5, 1);
    await expect(planta.getByRole("button", { name: "Ver o andar todo" })).toHaveAttribute("aria-pressed", "true");
    await expect(planta.getByRole("link", { name: "Abrir o tour 360°" })).toHaveAttribute("href", "https://incorporadora.example.com/?tour=exemplo");

    const texto = g.getByLabel("Texto da mensagem");
    await expect(texto).toHaveValue(/^\*Residencial Exemplo\*, unidade 201\n/);
    await g.getByLabel("Condição na mensagem").selectOption("À vista");
    await expect(texto).toHaveValue(/\(10% de desconto\)\nPagamento integral, à vista\./);
    await expect(texto).toHaveValue(/sem registro de incorporação\.$/);
    await semRolagemLateral(page);
  });

  test("reserva: vaga escolhida entre as livres e condição com desconto", async ({ page }) => {
    await abrir(page);
    await setinha(page).click();
    await cartao(page)
      .getByRole("button", { name: /^Unidade 201,/ })
      .click();
    await page.getByRole("button", { name: "Reservar esta unidade" }).click();
    const g = page.getByRole("dialog").filter({ hasText: "Nova reserva" });
    await g.getByLabel("Nome").fill("Cliente Exemplo Três");
    await g.getByLabel("CPF").fill("529.982.247-25");
    const vaga = g.getByLabel("Vaga nº");
    // a 001 está ocupada no site, e a 003 está em outra reserva da Sarto
    await expect(vaga.locator("option")).toHaveText(["Sem vaga", "002 · Garagem 1", "004 · Garagem 1"]);
    await vaga.selectOption("004");
    await expect(g.getByRole("img", { name: "Planta: Garagem 1, com a vaga 004 em destaque" })).toBeVisible();
    await g.getByLabel("Opção escolhida").selectOption("À vista");
    await expect(g.getByText("À vista, com 10% de desconto")).toBeVisible();
    await expect(g.getByLabel("Entrada em quantas vezes")).toHaveCount(0);
    await expect(g.getByText(/^Como o cliente paga: pagamento integral, à vista, de/)).toBeVisible();
    await semRolagemLateral(page);
    await g.getByRole("button", { name: "Salvar reserva" }).click();
    await expect(page.getByText("Reserva da unidade 201 salva.")).toBeVisible();
  });

  test("ritmo de vendas compara a leitura de hoje com a mais antiga do período", async ({ page }) => {
    await abrir(page);
    await setinha(page).click();
    let leituras: unknown[] = [];
    await page.route(/\/api\/dados\/ritmo\?/, (r) => r.fulfill({ json: { leituras } }));
    await cartao(page).getByRole("button", { name: "Ritmo de vendas" }).click();
    const g = page.getByRole("dialog");
    await expect(g.getByText(/O ritmo aparece a partir da segunda leitura/)).toBeVisible();
    await g.getByRole("button", { name: "Fechar" }).click();

    const dia = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    leituras = [{ dia, ocupadas: ["101"], vagas: 0 }];
    await cartao(page).getByRole("button", { name: "Ritmo de vendas" }).click();
    await expect(g.getByText(/^1 unidade saiu desde/)).toBeVisible();
    await expect(g.getByText("O que sai mais rápido")).toBeVisible();
    await semRolagemLateral(page);
  });
});
