import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { ETAPAS_CAPTACAO } from "../src/lib/comercial";
import { dadosDemo } from "../src/lib/exemplo.fixture";
import { graficosLocacao } from "../src/lib/graficosLocacao";
import { lerXlsx } from "../src/lib/planilha";
import { REGRAS } from "../src/lib/regras";
import { CABECALHO_QUALIDADE, comExemplos, xlsx } from "./apoio";

const COM_SENHA = "http://localhost:3457";

async function entrar(page: Page) {
  await page.goto(`${COM_SENHA}/entrar`);
  await page.getByLabel("Senha do painel").fill("senha-de-teste");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(`${COM_SENHA}/`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test.describe("acesso", () => {
  test("sem senha ninguém vê tela nem API", async ({ page, request }) => {
    await page.goto(`${COM_SENHA}/leads`);
    await expect(page).toHaveURL(`${COM_SENHA}/entrar`);
    expect((await request.get(`${COM_SENHA}/api/coleta`)).status()).toBe(401);
    expect((await request.get(`${COM_SENHA}/data/carteira.json`, { maxRedirects: 0 })).status()).toBe(307);
  });
  test("senha errada avisa e a certa entra", async ({ page }) => {
    await page.goto(`${COM_SENHA}/entrar`);
    await page.getByLabel("Senha do painel").fill("errada");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Senha incorreta.")).toBeVisible();
    await entrar(page);
  });
  test("chamada semanal exige o segredo e cookie inventado não entra", async ({ request }) => {
    expect((await request.get(`${COM_SENHA}/api/agendada`)).status()).toBe(401);
    expect((await request.get(`${COM_SENHA}/api/coleta`, { headers: { cookie: `sarto_acesso=${Date.now() + 9e9}.${"0".repeat(64)}` } })).status()).toBe(401);
  });
  test("outro site não inicia varredura", async ({ page, request }) => {
    await entrar(page);
    const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const r = await request.post(`${COM_SENHA}/api/coleta`, { headers: { cookie, origin: "https://outro.com" } });
    expect(r.status()).toBe(403);
  });
});

test.describe("varredura completa", () => {
  test.describe.configure({ mode: "serial" });
  test("varre só o portal e o negócio escolhidos, com o custo antes", async ({ page, request }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    await request.get("http://localhost:3991/zerar");
    await entrar(page);
    await page.goto(`${COM_SENHA}/varredura`);
    const v = page.getByRole("region", { name: "Varrer os portais" });
    await expect(v.getByText(/^OLX, venda: inteiro, cerca de .* anúncios \(estimado\), gasto provável US\$/)).toBeVisible();
    await v.getByRole("checkbox", { name: "Aluguel" }).check();
    await v.getByLabel("Tamanho por portal").selectOption({ label: "Os 1.000 mais novos" });
    await expect(v.getByText(/^OLX, aluguel: os 1\.000 mais novos/)).toBeVisible();
    await expect(v.getByText(/^Total: US\$/)).toBeVisible();
    // sem portal, não há o que varrer
    await v.getByRole("checkbox", { name: "OLX", exact: true }).uncheck();
    await expect(v.getByRole("button", { name: "Varrer agora" })).toBeDisabled();
    await v.getByRole("checkbox", { name: "OLX", exact: true }).check();
    await v.getByRole("button", { name: "Varrer agora" }).click();
    await expect(page.getByText(/Varrendo OLX, venda; OLX, aluguel/)).toBeVisible();
  });
  test("varre, traz, filtra a cidade e oferece contato", async ({ page, request }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    test.setTimeout(90_000);
    await request.get("http://localhost:3991/zerar");
    await entrar(page);
    await page.goto(`${COM_SENHA}/varredura`);
    // um lugar só para varrer: a cidade inteira, nos portais escolhidos
    const varrer = page.getByRole("region", { name: "Varrer os portais" });
    await expect(page.getByRole("button", { name: "Varrer a cidade agora" })).toHaveCount(0);
    await varrer.getByRole("checkbox", { name: "ZAP", exact: true }).check();
    const segundas = varrer.getByRole("checkbox", { name: /dinheiro das próximas varreduras de segunda/ });
    if (await segundas.isVisible()) await segundas.check();
    await varrer.getByRole("button", { name: "Varrer agora" }).click();
    await expect(page.getByRole("button", { name: "Sobrado de teste no Anavile" })).toBeVisible({ timeout: 30000 });
    // coleta do ZAP interrompida por tempo também entra
    await expect(page.getByRole("button", { name: "Casa de teste em condomínio" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Casa de teste em Goiânia")).toHaveCount(0);
    // o número que o dono escreveu num anúncio vale para o outro anúncio dele
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: "Casa de teste no Belas Artes" })
        .getByRole("link", { name: /WhatsApp/ }),
    ).toHaveAttribute("href", /wa\.me\/5562999990000/);
    // sem número publicado não há botão de chat
    await expect(page.getByRole("link", { name: /Chat da OLX/ })).toHaveCount(0);
    // erro de escrita e preço só do ágio não tiram o anúncio da lista
    const lote = page.getByRole("row").filter({ hasText: "Lote no Alphavile" });
    await expect(lote.getByText("preço a conferir")).toBeVisible();
    await expect(lote.getByText(/^Alphaville/)).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "Casa de teste em condomínio" }).getByText("Grand Trianon")).toBeVisible();
    // achado pela busca do prédio, mesmo sem o nome no título
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: "Apartamento de teste com vista" })
        .getByText(/^Rio Pison/),
    ).toBeVisible();
    const linha = page.getByRole("row").filter({ hasText: "Sobrado de teste" });
    await expect(linha.getByText("377 m²")).toBeVisible();
    await expect(linha.getByText(/4.597\/m²/)).toBeVisible();
    await expect(linha.getByRole("link", { name: /Abrir .* em OLX/ })).toHaveAttribute("href", /^https:\/\/go\.olx\.com\.br/);
    await expect(linha.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /wa\.me\/5562999990000/);
    // no Início, o dono aparece com o link ao lado do nome
    await page.goto(`${COM_SENHA}/`);
    await expect(page.getByText("Donos para abordar")).toBeVisible();
    await expect(page.getByRole("link", { name: /Abrir Sobrado de teste/ })).toBeVisible();
    await page.goto(`${COM_SENHA}/varredura`);
    // da varredura para o checklist da captação
    await page.getByRole("button", { name: "Sobrado de teste no Anavile" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Captar para venda" }).click();
    await expect(page).toHaveURL(/\/captacao\?c=/);
    await expect(page.getByRole("dialog").getByText("Sobrado de teste no Anavile").first()).toBeVisible();
    // a captação de venda só capta para venda
    await page.goto(`${COM_SENHA}/captacao`);
    await expect(page.getByRole("heading", { name: "Captação de venda" })).toBeVisible();
    await page.getByRole("button", { name: "Puxar da varredura" }).click();
    await page.getByLabel("Buscar na varredura").fill("Belas Artes");
    await expect(page.getByRole("dialog").getByText("Casa de teste no Belas Artes").first()).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Captar para locação" })).toHaveCount(0);
    // locação vai para a captação de locação, com o card aberto
    await page.goto(`${COM_SENHA}/varredura`);
    await page.getByRole("button", { name: "Casa de teste em condomínio" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Captar para locação" }).click();
    await expect(page).toHaveURL(/\/locacao\/funil\?c=/);
    await expect(page.getByRole("dialog").getByText("Casa de teste em condomínio").first()).toBeVisible();
    await page.goto(`${COM_SENHA}/varredura`);
    // recarregar não duplica
    await page.reload();
    await expect(page.getByRole("button", { name: "Casa de teste em condomínio" })).toHaveCount(1);
    // uma lista só: o captado continua nela, com a situação marcada; sem incluir anúncio à mão
    await expect(page.getByRole("tab")).toHaveText([/Da varredura/, /Já é da Sarto/]);
    await expect(page.getByRole("row").filter({ hasText: "Sobrado de teste no Anavile" }).getByLabel("Situação")).toHaveValue("captado");
    await expect(page.getByRole("button", { name: /Incluir/ })).toHaveCount(0);
    // varredura aberta: quem usa filtra por valor, modelo e empreendimento
    await expect(page.getByText(/Fora do padrão/)).toHaveCount(0);
    await page.getByLabel("Valor mínimo").fill("999999999");
    await expect(page.getByText("Nada com esse filtro.")).toBeVisible();
    // com filtro, a mesma caixa passa a varrer com os filtros e mostra quanto deve custar antes de rodar
    const busca = page.getByRole("region", { name: "Varrer os portais" });
    await expect(busca.getByRole("radio", { name: /Só com os filtros da lista \(Venda · a partir de R\$\s999\.999\.999\)/ })).toBeChecked();
    await expect(busca.getByText(/^OLX:.*gasto provável US\$/)).toBeVisible();
    await expect(busca.getByText(/Estimativa: US\$/)).toBeVisible();
    // no modo aberto, até 3 mil anúncios e os três portais
    await expect(busca.getByLabel("Até quantos anúncios por portal").locator("option")).toHaveCount(5);
    await expect(busca.getByText(/^ZAP/)).toBeVisible();
    await expect(busca.getByRole("button", { name: "Varrer com esses filtros" })).toBeEnabled();
    await page.getByLabel("Valor mínimo").fill("");
    await page.getByLabel("Valor máximo").fill("1.800.000");
    await expect(page.getByRole("button", { name: "Sobrado de teste no Anavile" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Casa de teste em condomínio" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Lote no Alphavile, só o ágio" })).toBeVisible();
  });
  test("a API não devolve texto do anúncio nem dado a mais", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    await entrar(page);
    const corpo = await page.evaluate(async () => {
      const e = await (await fetch("/api/coleta")).json();
      return JSON.stringify(await Promise.all(e.prontas.map(async (p: { id: string }) => (await fetch(`/api/coleta?rodada=${p.id}`)).json())));
    });
    expect(corpo).toContain("62999990000");
    expect(corpo).not.toMatch(/description|não pode sair|Falar com o dono|phoneAvailable/);
  });
});

test.describe("robô do Canal Pro", () => {
  test("só aceita a chave do robô e a leitura aparece na carteira", async ({ page, request }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    const url = `${COM_SENHA}/api/canalpro`;
    const leitura = {
      coletadoEm: new Date().toISOString(),
      cartoes: [
        [
          "Rua 2 - Bairro Exemplo, Anápolis - Goiás",
          "Venda",
          "Via Integração",
          "TS1002",
          "220 m²",
          "R$ 1.650.000",
          "Identificamos que este anúncio está duplicado em sua conta.",
          "9.1/10",
          "Bloqueado",
        ],
      ],
    };
    expect((await request.post(url, { data: leitura })).status()).toBe(401);
    expect((await request.post(url, { data: leitura, headers: { authorization: "Bearer chave-errada-chave-errada-123" } })).status()).toBe(401);
    expect((await request.get(url)).status()).toBe(401);
    // o robô manda junto o relatório de qualidade que baixou do Canal Pro
    const relatorio = xlsx([CABECALHO_QUALIDADE, ["1", "TS1002", "VENDA", "CASA", "SIM", "SIM", "SIM", "SIM", "NÃO", "NÃO", "SIM", "9.1", "Ótima"]]).toString("base64");
    const ok = await request.post(url, { data: { ...leitura, relatorio }, headers: { authorization: "Bearer robo-de-teste-com-mais-de-24-letras" } });
    expect(await ok.json()).toEqual({ ok: true, anuncios: 1, qualidade: 1 });
    await entrar(page);
    await page.goto(`${COM_SENHA}/carteira`);
    // o bloqueado aparece em Fora dos portais e, na lista de todos, com o que falta
    await page.getByRole("tab", { name: /Fora dos portais/ }).click();
    await expect(page.getByText(/feita pelo robô/)).toBeVisible({ timeout: 20000 });
    await page.getByPlaceholder("Código, bairro ou condomínio").fill("TS1002");
    await expect(page.getByText("Cód. TS1002").first()).toBeVisible();
    await expect(page.getByText(/feita pelo robô do computador da Sarto/)).toBeVisible();
    await page.getByRole("tab", { name: /Imóveis do site/ }).click();
    await expect(page.getByText("sem vídeo", { exact: true })).toBeVisible();
  });
});

test.describe("nota do Canal Pro", () => {
  test("relatório de qualidade importado traz filtros, o que falta e quem está fora", async ({ page }) => {
    // sem leitura do robô: vale o relatório importado
    await page.route("**/api/canalpro", (r) => r.fulfill({ json: { leitura: null } }));
    await page.goto("/carteira");
    const linhas = [
      ["1", "TS2001", "VENDA", "CASA", "SIM", "SIM", "NÃO", "NÃO", "NÃO", "NÃO", "SIM", "7.8", "Boa"],
      ["2", "TS2002", "VENDA", "CASA", "SIM", "SIM", "SIM", "SIM", "NÃO", "NÃO", "SIM", "9.2", "Ótima"],
    ];
    await page.getByLabel("Importar nota").setInputFiles({
      name: "qualidade-dos-anuncios.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: xlsx([["Qualidade dos Anúncios"], CABECALHO_QUALIDADE, ...linhas]),
    });
    await expect(page.getByRole("region", { name: "Onde ganhar nota" })).toBeVisible();
    await expect(page.getByText("Imóvel TS2002")).toBeVisible();
    await page.getByLabel("Nota", { exact: true }).selectOption("abaixo8");
    await expect(page.getByText("Imóvel TS2002")).toBeHidden();
    await page.getByText("Imóvel TS2001").click();
    await expect(page.getByText("Como melhorar no Canal Pro")).toBeVisible();
    await expect(page.getByText("Incluir mais fotos.").last()).toBeVisible();
    await page.keyboard.press("Escape");
    // o filtro de problema junta o que falta no Canal Pro
    await page.getByLabel("Nota", { exact: true }).selectOption("");
    await page.getByLabel("Problema").selectOption("falta:imagem");
    await expect(page.getByText("Imóvel TS2001")).toBeVisible();
    await expect(page.getByText("Imóvel TS2002")).toBeHidden();
    await expect(page.getByText("Como a nota chega aqui")).toHaveCount(0);
    await expect(page.getByRole("tab", { name: /Requer atenção/ })).toHaveCount(0);
    await page.getByRole("tab", { name: /Fora dos portais/ }).click();
    await expect(page.getByText(/Pelo relatório de qualidade importado em/)).toBeVisible();
  });
});

test.describe("certidões no checklist", () => {
  test("o painel cobra as certidões e ninguém marca o item à mão", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/locacao/contratacao");
    await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
    const item = page.getByRole("checkbox", { name: "Certidões e consultas em dia" });
    await item.click();
    await expect(item).not.toBeChecked();
    // o motivo está embaixo do item e aparece também no aviso de quem clicou
    await expect(page.locator("#certidoes-auto").getByText("Dossiê de certidões não aberto")).toBeVisible();
    await expect(page.locator("[popover][aria-live]").getByText("Dossiê de certidões não aberto")).toBeVisible();
    // o dossiê fica na aba Dossiê do card: abrir cria as certidões a emitir, sem sair do funil
    await page.getByRole("button", { name: "Consultas e certidões" }).click();
    await expect(page.getByRole("tab", { name: "Dossiê" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Abrir dossiê" }).click();
    await page.getByRole("button", { name: /^Concluir: \d+ a emitir$/ }).click();
    await expect(page.getByRole("button", { name: /A emitir$/ }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/locacao\/contratacao/);
    await page.getByRole("tab", { name: "Checklist e documentos" }).click();
    await expect(page.getByText(/^0 de \d+ em dia$/)).toBeVisible();
    await expect(page.getByText(/: a emitir$/).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver e anexar as certidões" })).toHaveCount(0);
  });
  test("a tela Certidões do jurídico é só consulta e leva ao card", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/certidoes");
    await expect(page.getByRole("button", { name: /Novo dossiê/ })).toHaveCount(0);
    await page
      .getByRole("button", { name: /Casa Residencial Exemplo/ })
      .first()
      .click();
    await expect(page.getByText(/^Só consulta\./)).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir onde anexar" })).toHaveAttribute("href", /^\/pos-venda\/contrato\?v=vd_0&aba=dossie$/);
    await expect(page.getByRole("button", { name: "Editar parte" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Excluir dossiê/ })).toHaveCount(0);
  });
});

test.describe("cadastro", () => {
  test("script no nome do cliente vira texto, nunca roda", async ({ page }) => {
    const ataque = `<img src=x onerror="window.__xss=1">"><script>window.__xss=2</script>`;
    await page.goto("/leads");
    await page
      .getByRole("button", { name: /Novo lead/ })
      .first()
      .click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Nome/).fill(ataque);
    await g.getByLabel(/^WhatsApp/).fill("62999990001");
    await g.getByLabel(/^De onde veio/).selectOption({ index: 1 });
    await g.getByRole("button", { name: "Salvar lead" }).click();
    await page.reload();
    await expect(page.getByText(ataque).first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });
  test("certidão que não é PDF de verdade é recusada", async ({ page }) => {
    await comExemplos(page);
    await page.goto("/locacao/contratacao");
    await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
    await page.getByRole("tab", { name: "Dossiê" }).click();
    await page.getByRole("button", { name: "Abrir dossiê" }).click();
    await page.getByRole("button", { name: /^Concluir: \d+ a emitir$/ }).click();
    await page
      .getByRole("button", { name: /A emitir$/ })
      .first()
      .click();
    await page
      .locator('input[type=file][accept="application/pdf"]')
      .first()
      .setInputFiles({
        name: "certidao.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("<html><script>alert(1)</script></html>"),
      });
    await expect(page.getByText(/não é PDF/)).toBeVisible();
  });
  test("sair apaga o acesso deste aparelho", async ({ page, isMobile }) => {
    await entrar(page);
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Sair deste aparelho" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(`${COM_SENHA}/entrar`);
    await page.goto(`${COM_SENHA}/leads`);
    await expect(page).toHaveURL(`${COM_SENHA}/entrar`);
  });
  test("lead salvo continua depois de recarregar", async ({ page }) => {
    await page.goto("/leads");
    await page
      .getByRole("button", { name: /Novo lead/ })
      .first()
      .click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Nome/).fill("Pessoa de teste");
    await g.getByLabel(/^WhatsApp/).fill("62999990000");
    await g.getByLabel(/^De onde veio/).selectOption({ index: 1 });
    await g.getByRole("button", { name: "Salvar lead" }).click();
    await expect(page.getByText("Pessoa de teste").first()).toBeVisible();
    await page.reload();
    await expect(page.getByText("Pessoa de teste").first()).toBeVisible();
  });
  test("sem login por pessoa, o perfil escolhido respeita as telas", async ({ page, isMobile }) => {
    await page.goto("/");
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByLabel("Usando como").filter({ visible: true }).selectOption({ value: "p:corretor" });
    await page.goto("/financeiro");
    await expect(page.getByText(/^Esta seção não faz parte do perfil de/)).toBeVisible();
  });
  test("navegador que estava na demonstração perde só o inventado", async ({ page }) => {
    const { leads } = dadosDemo();
    const dados = {
      leads: [
        { ...leads[0], nome: "Inventado" },
        { ...leads[0], nome: "Lead de verdade", id: "abc123wxyz", corretorId: "" },
      ],
    };
    const estado = JSON.stringify({ state: { dados, modo: "demo", perfil: "socios" }, version: 2 });
    await page.addInitScript((e) => localStorage.getItem("sarto-painel") ?? localStorage.setItem("sarto-painel", e), estado);
    await page.goto("/leads");
    await expect(page.getByText("Lead de verdade").first()).toBeVisible();
    await expect(page.getByText("Inventado")).toHaveCount(0);
  });
  test("menu do celular abre, fecha com Esc e navega", async ({ page, isMobile }) => {
    test.skip(!isMobile, "só no celular");
    await comExemplos(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Cobranças e repasses" }).click();
    await expect(page).toHaveURL(/cobrancas/);
  });
});

test.describe("pessoas e JetImob", () => {
  test("corretor vem do JetImob com os imóveis dele, documento anexado e fornecedor na aba certa", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    test.setTimeout(90_000);
    await page.goto("/corretores");
    await expect(page.getByText("3 corretores do JetImob ainda não estão no painel")).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "Corretora Exemplo" }).click();
    const g = page.getByRole("dialog");
    await expect(g.getByRole("textbox", { name: /^Nome/ })).toHaveValue("Corretora Exemplo");
    await expect(g.getByText("2 imóveis captados por ele no JetImob.")).toBeVisible();
    await expect(g.getByText("T1: Imóvel de teste T1")).toBeVisible();
    await expect(g.getByText("T3: Imóvel de teste T3")).toHaveCount(0);
    // documento é conferido pelo conteúdo e marca o item sozinho
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    await g.getByLabel("Anexar Documento com foto (RG ou CNH)").setInputFiles({ name: "identidade.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(g.getByRole("button", { name: "identidade.pdf" })).toBeVisible();
    await expect(g.getByRole("checkbox", { name: /^Documento com foto/ })).toBeChecked();
    await g.getByLabel("Anexar Comprovante de endereço").setInputFiles({ name: "falso.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html></html>") });
    await expect(g.getByRole("checkbox", { name: /^Comprovante de endereço/ })).not.toBeChecked();
    // a cópia do CRECI também é pedida e anexada no checklist
    await expect(g.getByLabel(/^CRECI/)).toHaveValue("CRECI-1");
    await g.getByLabel("Anexar Cópia do CRECI").setInputFiles({ name: "creci.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(g.getByRole("checkbox", { name: /^Cópia do CRECI/ })).toBeChecked();
    await g.getByLabel("Chave Pix").fill("pix-de-teste");
    await g.getByRole("button", { name: "Salvar" }).click();
    await page.reload();
    await expect(page.getByText("2 corretores do JetImob ainda não estão no painel")).toBeVisible({ timeout: 20000 });
    // já trabalha na Sarto: entra como ativo, com os imóveis contados no cartão
    await page.getByRole("tab", { name: /Ativos/ }).click();
    await expect(page.getByRole("button", { name: /Corretora Exemplo/ })).toContainText("2no JetImob");
    await page
      .getByRole("button", { name: /Corretora Exemplo/ })
      .first()
      .click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "identidade.pdf" })).toBeVisible();
    await expect(page.getByRole("dialog").getByLabel("Chave Pix")).toHaveValue("pix-de-teste");
    await page.keyboard.press("Escape");

    // trazer de uma vez: só quem vende; a diretora continua na lista para entrar à mão, se quiserem
    await page.getByRole("button", { name: "Trazer o corretor do JetImob" }).click();
    await expect(page.getByRole("button", { name: /Corretor Teste/ })).toBeVisible();
    await expect(page.getByText("1 corretor do JetImob ainda não está no painel")).toBeVisible();
    await expect(page.getByRole("button", { name: "Diretora Teste" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Trazer .* do JetImob/ })).toHaveCount(0);

    await page.goto("/pessoas");
    await page.getByRole("tab", { name: /Corretores/ }).click();
    await expect(page.getByRole("button", { name: /Corretora Exemplo/ })).toBeVisible();
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    const n = page.getByRole("dialog");
    await n.getByLabel(/^Nome ou razão social/).fill("Fornecedor de teste");
    await n.getByRole("checkbox", { name: "Equipe interna" }).uncheck();
    await n.getByRole("checkbox", { name: "Fornecedor" }).check();
    // fora da equipe interna, CPF ou CNPJ aparece uma vez só: a ficha de RH some
    await expect(n.getByText("CPF ou CNPJ", { exact: true })).toHaveCount(1);
    await expect(n.getByText("Ficha de RH", { exact: false })).toHaveCount(0);
    await n.getByLabel("CPF ou CNPJ").fill("11222333000181");
    await n.getByRole("button", { name: "Salvar" }).click();
    // o mesmo CNPJ não entra de novo
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    await n.getByLabel(/^Nome ou razão social/).fill("Outro nome");
    await n.getByRole("checkbox", { name: "Equipe interna" }).uncheck();
    await n.getByRole("checkbox", { name: "Fornecedor" }).check();
    await n.getByLabel("CPF ou CNPJ").fill("11.222.333/0001-81");
    await n.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(/Fornecedor de teste já está cadastrado com este CPF ou CNPJ/)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /Fornecedores/ }).click();
    await expect(page.getByRole("button", { name: /Fornecedor de teste/ })).toBeVisible();
    await page.getByRole("tab", { name: /Equipe interna/ }).click();
    await expect(page.getByRole("button", { name: /Fornecedor de teste/ })).toHaveCount(0);
  });
});

test.describe("financeiro", () => {
  test("despesa com e sem fornecedor: aprova, paga, lança já paga e o caixa bate com a conta do banco", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    test.setTimeout(90_000);
    await page.goto("/financeiro");

    // com fornecedor, a pagar: espera aprovação
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("321,45");
    await g.getByRole("button", { name: "Energia", exact: true }).click();
    await g.getByRole("combobox", { name: /^Pagar a/ }).fill("Fornecedor de energia");
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    const linha = page.getByRole("row").filter({ hasText: "Fornecedor de energia" });
    await expect(linha.getByText("Espera aprovação")).toBeVisible();
    await expect(linha.getByRole("button", { name: "Marcar paga" })).toHaveCount(0);
    await linha.getByRole("button", { name: "Aprovar" }).click();
    await linha.getByRole("button", { name: "Marcar paga" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar pagamento" }).click();
    await expect(linha).toHaveCount(0);

    // sem fornecedor, já paga: imposto
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("89,90");
    await g.getByRole("button", { name: "Impostos", exact: true }).click();
    await g.getByRole("textbox", { name: /^Descrição/ }).fill("DAS de novembro");
    await g.getByRole("checkbox", { name: "Já paguei" }).check();
    await g.getByRole("button", { name: "PIX", exact: true }).click();
    await g.getByRole("button", { name: "Lançar como paga" }).click();
    await page.getByRole("button", { name: /^Quitadas em/ }).click();
    await expect(page.getByRole("row").filter({ hasText: "DAS de novembro" })).toContainText("PIX");
    await expect(page.getByRole("row").filter({ hasText: "Fornecedor de energia" })).toContainText("Paga");

    // o resultado conta as duas despesas
    await expect(page.getByText(/despesas R\$\s411/)).toBeVisible();
    await expect(page.getByLabel("Importar extrato")).toHaveCount(0);

    // no caixa, cada pagamento aparece uma vez; escolhida a conta, o saldo fecha como no banco
    await page.getByRole("tab", { name: /^Caixa/ }).click();
    await expect(page.getByRole("button", { name: "Fornecedor de energia" })).toHaveCount(1);
    await page.getByLabel("Conta bancária").selectOption("Inter");
    await expect(page.locator("p").filter({ hasText: /^Saldo no começo de/ })).toContainText(/saiu R\$\s411/);
    await expect(page.getByRole("table").first().getByRole("columnheader", { name: "Saldo" })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "DAS de novembro" })).toHaveCount(1);

    await page.getByRole("tab", { name: "Resultado" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: /^Despesas/ })).toContainText("411,35");

    await page.goto("/pessoas");
    await page.getByRole("tab", { name: /Fornecedores/ }).click();
    await expect(page.getByRole("button", { name: /Fornecedor de energia/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /DAS/ })).toHaveCount(0);
  });
});

test.describe("financeiro: pago x vencimento, Geral com tudo e adiantamentos", () => {
  test("conta de um mês paga no outro, correção da data, Geral soma as seções e adiantamento descontado", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    let corretor = "";
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
      corretor = d.corretores[0].nome;
    });
    const hojeSp = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const [a, m] = hojeSp.split("-").map(Number);
    const mesPassado = `${m === 1 ? a - 1 : a}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}`;
    const ontem = new Date(Date.now() - 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    await page.goto("/financeiro");

    // água do mês passado paga hoje: vencimento e mês de referência ficam, o caixa usa o dia do pagamento
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("120");
    await g.getByLabel("Outra categoria").fill("Água");
    await g.getByLabel("Data do vencimento").fill(`${mesPassado}-20`);
    await g.getByRole("checkbox", { name: "Já paguei" }).check();
    await expect(g.getByLabel("Pago em")).toHaveValue(hojeSp);
    await expect(g.getByLabel("Mês de referência")).toHaveValue(mesPassado);
    await g.getByRole("button", { name: "Lançar como paga" }).click();
    await page.getByRole("button", { name: /^Quitadas em/ }).click();
    const agua = page.getByRole("row").filter({ hasText: "Água" });
    await expect(agua).toContainText(`pago ${hojeSp.split("-").reverse().join("/")}`);

    // corrigir a data do pagamento move o lançamento do caixa junto
    await agua.getByRole("button", { name: "Água" }).click();
    g = page.getByRole("dialog");
    await expect(g.getByLabel("Data do vencimento")).toHaveValue(`${mesPassado}-20`);
    await g.getByLabel("Pago em").fill(ontem);
    await g.getByRole("button", { name: "Salvar", exact: true }).click();
    if (ontem.slice(0, 7) === hojeSp.slice(0, 7)) {
      await page.getByRole("tab", { name: /^Caixa/ }).click();
      await expect(page.getByRole("row").filter({ hasText: "Água" })).toContainText(ontem.split("-").reverse().join("/"));
      await page.getByRole("tab", { name: /Contas/ }).click();
    }

    // o que é lançado na Locação aparece no Geral; a Locação não mostra o do Geral
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Locação" }).click();
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("75");
    await g.getByLabel("Outra categoria").fill("Chaveiro da locação");
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    await page.getByRole("button", { name: /^Em aberto/ }).click();
    await expect(page.getByRole("row").filter({ hasText: "Chaveiro da locação" })).toHaveCount(1);
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Geral" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Chaveiro da locação" })).toContainText("Locação");
    await page.getByLabel("Centro de custo").first().selectOption("Administrativo");
    await expect(page.getByRole("row").filter({ hasText: "Chaveiro da locação" })).toHaveCount(0);
    await page.getByLabel("Centro de custo").first().selectOption("");

    // adiantamento ao corretor é lembrado e descontado no pagamento seguinte
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("200");
    await g.getByLabel("Outra categoria").fill("Adiantamento de comissão");
    await g.getByLabel("Corretor", { exact: true }).selectOption({ label: corretor });
    await g.getByRole("checkbox", { name: "Adiantamento ao corretor" }).check();
    await g.getByRole("checkbox", { name: "Já paguei" }).check();
    await g.getByRole("button", { name: "Lançar como paga" }).click();
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("1000");
    await g.getByLabel("Outra categoria").fill("Comissão do corretor");
    await g.getByLabel("Corretor", { exact: true }).selectOption({ label: corretor });
    await expect(g.getByText(/em 1 adiantamento ainda não descontados/)).toBeVisible();
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    const com = page.getByRole("row").filter({ hasText: "Comissão do corretor" });
    if (await com.getByRole("button", { name: "Aprovar" }).count()) await com.getByRole("button", { name: "Aprovar" }).click();
    await com.getByRole("button", { name: "Marcar paga" }).click();
    g = page.getByRole("dialog");
    await g.getByRole("checkbox", { name: /^Descontar adiantamento de/ }).check();
    await expect(g.getByText(/Total pago:/)).toContainText("800,00");
    await g.getByRole("button", { name: "Confirmar pagamento" }).click();
    await page.getByRole("tab", { name: /Corretores e vendas/ }).click();
    const linha = page.getByRole("row").filter({ hasText: corretor });
    await expect(linha).toContainText("1.000,00");
    await expect(linha.getByRole("cell").last()).toHaveText(/R\$\s0,00/);
  });
});

test.describe("financeiro: editar tudo e quem é quem (issue #97)", () => {
  test("lançamento pago abre inteiro, liga ao corretor e o caixa acompanha", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    test.setTimeout(90_000);
    let corretor = "";
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
      corretor = d.corretores[0].nome;
    });
    await page.goto("/financeiro");

    // comissão já paga a alguém escrito à mão: o palpite é corretor e não vira fornecedor
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("500");
    await g.getByRole("button", { name: "Comissões", exact: true }).click();
    await g.getByRole("combobox", { name: /^Pagar a/ }).fill("Recebedor da comissão");
    await expect(g.getByRole("group", { name: "Quem recebe é" }).getByRole("button", { name: "Corretor" })).toHaveAttribute("aria-pressed", "true");
    await g.getByRole("checkbox", { name: "Já paguei" }).check();
    await g.getByRole("button", { name: "Lançar como paga" }).click();

    // pelo lançamento do caixa, a conta abre inteira: liga ao corretor, muda valor e forma
    await page.getByRole("tab", { name: /^Caixa/ }).click();
    await page.getByRole("button", { name: /Recebedor da comissão/ }).click();
    g = page.getByRole("dialog");
    await expect(g.getByRole("heading", { name: "Recebedor da comissão" })).toBeVisible();
    await g.getByLabel("Corretor", { exact: true }).selectOption({ label: corretor });
    await g.getByLabel(/^Valor/).fill("650");
    await g.getByRole("group", { name: "Forma de pagamento" }).getByRole("button", { name: "PIX" }).click();
    await g.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: "Recebedor da comissão" })).toContainText("650,00");
    await page.getByRole("tab", { name: /Corretores e vendas/ }).click();
    await expect(page.getByRole("row").filter({ hasText: corretor })).toContainText("650,00");

    // comissão de corretor não entra no cadastro como fornecedor
    await page.goto("/pessoas");
    await page.getByRole("tab", { name: /Fornecedores/ }).click();
    await expect(page.getByRole("button", { name: /Recebedor da comissão/ })).toHaveCount(0);
  });
});

test.describe("anexo dentro da gaveta", () => {
  test("cancelar a escolha não fecha a gaveta e o erro aparece por cima dela", async ({ page }) => {
    await page.goto("/financeiro");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("123");
    const campo = g.getByLabel("Anexar Boleto ou nota fiscal");
    // escolha cancelada: o navegador manda "cancel", que sobe até a gaveta
    await campo.dispatchEvent("cancel", { bubbles: true });
    await expect(g.getByLabel(/^Valor/)).toHaveValue(/123/);
    await campo.setInputFiles({ name: "falso.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html></html>") });
    const aviso = page.getByText(/O conteúdo não é PDF/);
    await expect(aviso).toBeVisible();
    // na camada de cima, depois da gaveta: quem anexa vê o motivo
    expect(await aviso.evaluate((el) => el.closest("[popover]")?.matches(":popover-open"))).toBe(true);
    await campo.setInputFiles({ name: "boleto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste %%EOF") });
    await expect(g.getByRole("button", { name: "boleto.pdf" })).toBeVisible();
  });

  test("abrir a escolha de arquivo com o formulário rolado não deixa a gaveta branca", async ({ page }) => {
    await page.goto("/financeiro");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    const g = page.getByRole("dialog");
    await expect(g.getByRole("heading").first()).toBeVisible();
    // rola o miolo até o fim, onde fica o anexo
    await g
      .locator(".overflow-y-auto")
      .first()
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const escolha = page.waitForEvent("filechooser");
    await g.getByText("Anexar arquivo").first().click();
    await (await escolha).setFiles({ name: "boleto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste %%EOF") });
    expect(await g.evaluate((el) => el.scrollTop)).toBe(0);
    await expect(g.getByRole("heading").first()).toBeInViewport();
    await expect(g.getByRole("button", { name: "boleto.pdf" })).toBeVisible();
  });
});

test.describe("financeiro: pago pela Sarto, a descontar depois (issue #98)", () => {
  test("matrícula paga pelo dono vira pendência até ser descontada e aparece no contrato", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    test.setTimeout(90_000);
    let dono = "";
    let contrato = "";
    let id = "";
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
      // o Início mostra 14 pendências: com um contrato só, os alertas dos outros não escondem o lembrete
      d.contratos = d.contratos.slice(0, 1);
      const k = d.contratos[0];
      dono = k.proprietario.nome;
      contrato = `${k.codigo} ${k.imovel}`;
      id = k.id;
    });
    await page.goto("/financeiro");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("150");
    await g.getByLabel("Outra categoria").fill("Matrícula do imóvel");
    await g.getByLabel("Contrato de locação").selectOption({ label: contrato });
    await g.getByRole("group", { name: "Descontar depois de" }).getByRole("button", { name: "Proprietário" }).click();
    await expect(g.getByLabel("De quem descontar")).toHaveValue(dono);
    await g.getByRole("checkbox", { name: "Já paguei" }).check();
    await g.getByRole("button", { name: "Lançar como paga" }).click();

    await page.goto("/");
    await expect(page.getByText(`Descontar R$ 150,00 de ${dono}`).first()).toBeVisible();

    await page.goto(`/locacao?c=${id}`);
    const ficha = page.getByRole("dialog");
    await expect(ficha.getByRole("heading", { name: "Financeiro ligado" })).toBeVisible();
    await expect(ficha.getByText(/Falta descontar/)).toContainText("Matrícula do imóvel");

    await page.goto("/financeiro?f=descontar");
    const linha = page.getByRole("row").filter({ hasText: "Matrícula do imóvel" });
    await expect(linha).toContainText(`a descontar de ${dono}`);
    await linha.getByRole("button", { name: "Marcar descontado" }).click();
    await expect(linha).toHaveCount(0);
    await page.goto("/");
    await expect(page.getByText(`Descontar R$ 150,00 de ${dono}`)).toHaveCount(0);
  });
});

test.describe("financeiro no jeito do ERP", () => {
  test("1º aluguel dividido, baixa com multa, transferência, DRE e parcelas em cheque nas vendas", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    let captador = "";
    let atendente = "";
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
      captador = d.corretores[0].nome;
      atendente = d.corretores[1].nome;
    });
    await page.goto("/financeiro");
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Locação" }).click();

    // 1º aluguel com captador e atendente: a divisão aparece antes de lançar
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByRole("button", { name: "Receita" }).click();
    await g.getByLabel(/^Valor/).fill("2000");
    await g.getByRole("button", { name: "1º aluguel e intermediação", exact: true }).click();
    await g.getByLabel("Corretor atendente").selectOption({ label: atendente });
    await g.getByLabel("Corretor captador").selectOption({ label: captador });
    await expect(g.getByText("Divisão do 1º aluguel, ao receber")).toBeVisible();
    await expect(g.getByRole("listitem").filter({ hasText: "Corretor captador" })).toContainText("700,00");
    await g.getByRole("button", { name: "Lançar", exact: true }).click();

    // receber gera os repasses da equipe, a parte da Sarto fica no caixa
    await page.getByRole("row").filter({ hasText: "1º aluguel e intermediação" }).getByRole("button", { name: "Marcar recebida" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar recebimento" }).click();
    await page.getByRole("button", { name: /^A pagar/ }).click();
    await expect(page.getByRole("row").filter({ hasText: captador })).toContainText("700,00");
    await expect(page.getByRole("row").filter({ hasText: atendente })).toContainText("500,00");
    const gestao = page.getByRole("row").filter({ hasText: "Verônica" });
    await expect(gestao).toContainText("500,00");

    // DRE por competência: receita do 1º aluguel menos os repasses
    await page.getByRole("tab", { name: /DRE/ }).click();
    await expect(page.getByRole("row").filter({ hasText: "1º aluguel e intermediação" })).toContainText("R$ 2.000");
    await expect(page.getByRole("row").filter({ hasText: "Comissão de locação" }).last()).toContainText("R$ 1.700");
    await expect(page.getByRole("row").filter({ hasText: /^Resultado/ })).toContainText("R$ 300");

    // baixa com multa: o total pago soma a multa
    await page.getByRole("tab", { name: /Contas/ }).click();
    await page.getByRole("button", { name: /^A pagar/ }).click();
    await gestao.getByRole("button", { name: "Aprovar" }).click();
    await gestao.getByRole("button", { name: "Marcar paga" }).click();
    g = page.getByRole("dialog");
    await g.getByLabel("Multa").fill("5");
    await expect(g.getByText(/Total pago/)).toContainText("505,00");
    await g.getByRole("button", { name: "Confirmar pagamento" }).click();
    await expect(gestao).toHaveCount(0);

    // caixa: o recebido entrou no Asaas, a multa saiu, e a transferência muda o saldo sem mudar o total
    await page.getByRole("tab", { name: /Caixa/ }).click();
    const asaas = page.getByRole("listitem").filter({ hasText: /^Asaas/ });
    await expect(asaas).toContainText("1.495,00");
    await page.getByLabel("Sai de").selectOption("Asaas");
    await page.getByLabel("Entra em").selectOption("Inter");
    await page.getByLabel("Valor", { exact: true }).fill("495");
    await page.getByRole("button", { name: "Transferir" }).click();
    await expect(asaas).toContainText("1.000,00");
    await expect(page.getByRole("listitem").filter({ hasText: /^Inter/ })).toContainText("495,00");
    await expect(page.getByRole("listitem").filter({ hasText: /^Total/ })).toContainText("1.495,00");

    // vendas: parcelamento em cheque vira três contas
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Vendas" }).click();
    await page.getByRole("tab", { name: /Contas/ }).click();
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    g = page.getByRole("dialog");
    await g.getByRole("button", { name: "Receita" }).click();
    await g.getByLabel(/^Valor/).fill("900");
    await g.getByRole("button", { name: "Comissão de venda: lote", exact: true }).click();
    await g.getByRole("button", { name: "Parcelamento em cheque", exact: true }).click();
    await expect(g.getByRole("button", { name: "Parcelada", exact: true })).toHaveAttribute("aria-pressed", "true");
    await g.getByLabel("Número de parcelas").fill("3");
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    await page.getByRole("button", { name: /^A receber/ }).click();
    await expect(page.getByRole("row").filter({ hasText: "parcela 1/3" })).toContainText("300,00");
    // a receber mostra só o mês; as parcelas dos meses seguintes ficam em Em aberto
    await expect(page.getByRole("row").filter({ hasText: "parcela 3/3" })).toHaveCount(0);
    await page.getByRole("button", { name: /^Em aberto/ }).click();
    await expect(page.getByRole("row").filter({ hasText: "parcela 3/3" })).toBeVisible();
  });
});

test.describe("financeiro: contas fixas, centro de custo e categoria", () => {
  test("água que varia entra com as próximas, o valor pago vira a estimativa e a seção vem do centro", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
      d.centrosCusto = [];
    });
    await page.goto("/financeiro");

    // conta fixa mensal, sem fim, com valor que varia, no centro de custo da locação
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("150");
    await g.getByLabel("Outra categoria").fill("Água do escritório");
    await g.getByLabel("Centro de custo").selectOption("Locação");
    await g.getByRole("button", { name: "Conta fixa ou recorrente", exact: true }).click();
    await expect(g.getByLabel("Frequência")).toHaveValue("mensal");
    await g.getByRole("checkbox", { name: /valor muda a cada vez/ }).check();
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    const aguas = page.getByRole("row").filter({ hasText: "Água do escritório" });
    expect(await aguas.count()).toBeGreaterThanOrEqual(3);
    // o a pagar do mês soma só a deste mês, não as vezes seguintes
    await expect(
      page
        .locator("span", { hasText: /^A pagar em/ })
        .first()
        .locator(".."),
    ).toContainText("150");
    await expect(
      page
        .locator("span", { hasText: /^A pagar em/ })
        .first()
        .locator(".."),
    ).not.toContainText("600");
    await expect(aguas.filter({ hasText: "valor estimado" }).first()).toBeVisible();

    // a seção vem do centro: aparece na Locação e não nas Vendas
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Vendas" }).click();
    await expect(aguas).toHaveCount(0);
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Locação" }).click();
    expect(await aguas.count()).toBeGreaterThanOrEqual(3);

    // pagar a primeira com o valor que chegou: as próximas passam a ser estimadas com ele
    const primeira = aguas.first();
    await primeira.getByRole("button", { name: "Aprovar" }).click();
    await primeira.getByRole("button", { name: "Marcar paga" }).click();
    g = page.getByRole("dialog");
    await g.getByLabel("Valor da conta").fill("180");
    await expect(g.getByText(/Total pago/)).toContainText("180,00");
    await g.getByRole("button", { name: "Confirmar pagamento" }).click();
    await expect(aguas.first()).toContainText("180,00");
    await expect(aguas.first()).toContainText("estimado");

    // plano de contas: a conta fixa, a categoria que filtra a lista e o centro que muda de seção
    await page.getByRole("tab", { name: /Plano de contas/ }).click();
    await expect(page.getByText("Contas fixas e recorrentes (1)")).toBeVisible();
    await page
      .getByRole("button", { name: /^Água do escritório/ })
      .last()
      .click();
    await expect(page.getByLabel("Categoria", { exact: true })).toHaveValue("Água do escritório");
    await page.getByRole("tab", { name: /Plano de contas/ }).click();
    await page.getByLabel("Seção de Locação").selectOption("vendas");
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Vendas" }).click();
    await page.getByRole("tab", { name: /^Contas/ }).click();
    await page.getByLabel("Categoria", { exact: true }).selectOption("");
    expect(await aguas.count()).toBeGreaterThanOrEqual(2);
  });

  test("excluir uma conta fixa acaba com ela: não reaparece no mês seguinte", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [];
      d.lancamentos = [];
    });
    await page.goto("/financeiro");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    let g = page.getByRole("dialog");
    await g.getByLabel(/^Valor/).fill("6200");
    await g.getByLabel("Outra categoria").fill("Aluguel do escritório");
    await g.getByRole("button", { name: "Conta fixa ou recorrente", exact: true }).click();
    await g.getByRole("button", { name: "Lançar", exact: true }).click();
    const alugueis = page.getByRole("row").filter({ hasText: "Aluguel do escritório" });
    expect(await alugueis.count()).toBeGreaterThanOrEqual(3);

    // excluir pela primeira: a escolha aparece na confirmação e, na conta fixa, já vem em "esta e as próximas"
    await alugueis
      .first()
      .getByRole("button", { name: /Aluguel do escritório/ })
      .first()
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Excluir", exact: true }).click();
    g = page.getByRole("dialog", { name: /Excluir esta e as próximas/ });
    await expect(g.getByRole("button", { name: /Esta e as próximas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(g).toContainText("não volta nos próximos meses");
    await g.getByRole("button", { name: "Excluir as contas" }).click();
    await expect(alugueis).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(alugueis).toHaveCount(0);
  });
});

test.describe("funil de contrato de locação", () => {
  test("captação no ar abre o contrato, jurídico dá parecer, chaves travadas e contrato ativo só depois da vistoria", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    const f = { por: "Verônica", em: new Date().toISOString() };
    await comExemplos(page, "locacao", (d) => {
      const pes = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
      d.funil.push({
        id: "fun_9",
        imovel: "Casa da proposta",
        bairro: "Centro",
        proprietario: pes("Dona da casa"),
        interessado: pes(""),
        aluguel: 2500,
        etapa: "jetimob",
        checklist: {},
        desde: "2026-11-01",
        obs: "",
        criadoEm: "2026-11-01",
        noAr: f,
      });
      // card já assinado, com a documentação aceita e as certidões dispensadas
      const itens = [
        "proposta",
        "pedido",
        "pedido_proprietario",
        "docs_inquilino",
        "renda_inquilino",
        "docs_garantia",
        "docs_proprietario",
        "banco_proprietario",
        "docs_imovel",
        "regras_imovel",
        "adm_assinado",
        "minuta",
        "conferido",
        "minuta_aprovada",
        "enviado",
        "assinado",
        "vistoria_agendada",
      ];
      d.contratacoes.push({
        id: "ctl_9",
        imovel: "Casa assinada",
        bairro: "Centro",
        codigo: "",
        proprietario: pes("Dono assinado"),
        inquilino: pes("Inquilino assinado"),
        aluguel: 3000,
        garantia: "Caução",
        coluna: "assinatura",
        entrouEm: new Date().toISOString(),
        checklist: Object.fromEntries(itens.map((i) => [i, f])),
        drive: "https://drive.google.com/drive/folders/teste",
        driveEm: f,
        pareceres: [{ ...f, por: "Gabi", aceita: true, obs: "" }],
        ficha: { inicio: "2026-11-01", meses: 36, pagamento: "antecipado", indice: "IGP-M" },
        docsSelecao: { feita: f, extras: [{ id: "x1", nome: "Pacto antenupcial", dono: "inquilino" }] },
        obs: "",
        criadoEm: "2026-11-20",
      });
      d.dossies.push({
        id: "ds_9",
        titulo: "Locação: Inquilino assinado",
        origem: "locacao",
        origemId: "ctl_9",
        partes: [],
        certidoes: [{ id: "ce_9", parteId: "", tipo: "cndt", status: "dispensada" }],
        parecer: "",
        risco: "liberado",
        criadoEm: "2026-11-20",
      });
    });

    // captação no ar: a proposta fechada abre o card do contrato com o imóvel e o dono
    await page.goto("/locacao/funil");
    await page.getByRole("tab", { name: /No ar/ }).click();
    await page.getByRole("row").filter({ hasText: "Casa da proposta" }).getByRole("button", { name: "Proposta fechada" }).click();
    await expect(page).toHaveURL(/\/locacao\/contratacao\?c=/);
    let g = page.getByRole("dialog");
    await expect(g.getByRole("heading", { name: "Casa da proposta" })).toBeVisible();
    await expect(g.getByRole("textbox", { name: /^Nome/ }).last()).toHaveValue("Dona da casa");
    // a ficha-resumo vai ao jurídico com o que falta combinar
    await expect(g.getByRole("button", { name: "Encaminhar ao jurídico" })).toBeVisible();
    await expect(g.getByRole("button", { name: "Copiar ficha" })).toBeVisible();
    // link do Drive só https
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await g.getByLabel("Link da pasta no Drive").fill("http://drive.google.com/x");
    await g.getByRole("button", { name: "Ligar pasta" }).click();
    await expect(page.getByText("Use o link da pasta, começando com https://")).toBeVisible();
    await g.getByLabel("Link da pasta no Drive").fill("https://drive.google.com/drive/folders/proposta");
    await g.getByRole("button", { name: "Ligar pasta" }).click();
    await expect(g.getByRole("checkbox", { name: /no painel \(ou pasta do Drive\)/ })).toBeChecked();
    await expect(g.getByRole("link", { name: "Abrir a pasta da documentação" })).toHaveAttribute("href", "https://drive.google.com/drive/folders/proposta");
    // sem conta do jurídico, a locação registra o parecer que recebeu dele (issue 172)
    await expect(g.getByRole("button", { name: "Aceitar documentação" })).toBeVisible();
    await g.getByRole("button", { name: "Salvar", exact: true }).click();

    // jurídico: recusar pede o que falta; o card mostra a recusa e depois o aceite
    await page.getByLabel("Usando como").filter({ visible: true }).selectOption({ value: "p:juridico" });
    await page.goto("/locacao/contratacao");
    await page.getByRole("button", { name: /Casa da proposta/ }).click();
    g = page.getByRole("dialog");
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await g.getByRole("button", { name: "Recusar documentação" }).click();
    await expect(page.getByText("Para recusar, escreva o que precisa ser feito.")).toBeVisible();
    await g.getByLabel(/^Observações do jurídico/).fill("Falta o comprovante de renda do fiador");
    await g.getByRole("button", { name: "Recusar documentação" }).click();
    await expect(g.getByText("Falta o comprovante de renda do fiador")).toBeVisible();
    await g.getByRole("button", { name: "Fechar" }).click();
    await expect(page.getByRole("button", { name: /Casa da proposta/ })).toContainText("Recusada pelo jurídico");
    await page.getByRole("button", { name: /Casa da proposta/ }).click();
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Aceitar documentação" }).click();
    await expect(page.getByRole("dialog").getByRole("checkbox", { name: "Documentação aceita pelo jurídico" })).toBeChecked();
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();

    // contrato assinado: sem a vistoria assinada as chaves ficam travadas e o card não sai do funil
    await page.getByLabel("Usando como").filter({ visible: true }).selectOption({ value: "p:locacao" });
    await page.goto("/locacao/contratacao?c=ctl_9");
    g = page.getByRole("dialog");
    await expect(g.getByRole("checkbox", { name: "Termo de entrega de chaves assinado na entrega" })).toHaveAttribute("aria-readonly", "true");
    await expect(g.getByText(/^Travado: as chaves só saem/)).toBeVisible();
    await expect(g.getByText(/^Ativar contrato aparece a partir da coluna Vistoria enviada para assinatura, com o contrato e a vistoria assinados por todos/)).toBeVisible();
    await expect(g.getByRole("button", { name: "Ativar contrato" })).toHaveCount(0);
    // nem mudando o card de coluna: falta a vistoria
    await g.getByLabel("Coluna").selectOption({ label: "Vistoria enviada para assinatura" });
    await g.getByRole("button", { name: "Ativar contrato" }).click();
    await expect(page.getByText(/^Falta: Vistoria feita e laudo pronto/).last()).toBeVisible();
    await expect(page.getByRole("button", { name: /Casa assinada/, includeHidden: true })).not.toHaveCount(0);
    for (const nome of ["Vistoria feita e laudo pronto", ...["Sarto", "Igor", "Verônica", "Inquilino", "Vistoriador", "Proprietário"].map((x) => `Vistoria assinada: ${x}`)])
      await g.getByRole("checkbox", { name: nome, exact: true }).check();
    await expect(g.getByText(/^Contrato e vistoria assinados\. Ao ativar, o card sai do funil/)).toBeVisible();
    // intermediação é uma operação do funil: pede os honorários e não um contrato que já existe
    await g.getByRole("tab", { name: "Dados", exact: true }).click();
    await g.getByRole("combobox", { name: /^Tipo de operação/ }).selectOption({ label: "Intermediação" });
    await expect(g.getByRole("textbox", { name: "Honorários da intermediação" })).toBeVisible();
    await expect(g.getByLabel("Contrato que muda")).toHaveCount(0);
    await g.getByRole("combobox", { name: /^Tipo de operação/ }).selectOption({ label: "Nova locação" });
    // contrato atípico: as condições especiais entram no card e vão para o contrato ao ativar
    await g.locator("summary", { hasText: "Condições especiais" }).click();
    await g.getByLabel("Carência (nº dos aluguéis sem cobrança)").fill("2");
    await g.getByLabel("Carência (nº dos aluguéis sem cobrança)").blur();
    // escalonado sem o valor trava a ativação
    await g.getByRole("radio", { name: "Escalonado (mais de um valor)" }).check();
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await g.getByRole("button", { name: "Ativar contrato" }).click();
    await expect(page.getByText(/^Falta: /).last()).toBeVisible();
    await g.getByRole("tab", { name: "Dados", exact: true }).click();
    await g.getByLabel("2º valor do aluguel", { exact: true }).fill("3500");
    await g.getByLabel("Prazo da administração").selectOption({ label: "Indeterminado" });
    await expect(g.getByRole("listitem").filter({ hasText: /^Aluguel nº 2de/ })).toContainText("carência");
    await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 13 a 36/ })).toContainText("3.500");
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await g.getByRole("button", { name: "Ativar contrato" }).click();
    await expect(page.getByRole("button", { name: /Casa assinada/ })).toHaveCount(0);

    // no contrato, a vistoria já vem feita, e o que faltou fica no checklist
    await page.goto("/locacao");
    await page.getByRole("button", { name: "Casa assinada" }).click();
    g = page.getByRole("dialog");
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await expect(g.getByRole("checkbox", { name: "Documentação completa" })).toBeChecked();
    await expect(g.getByRole("checkbox", { name: "Garantia formalizada" })).not.toBeChecked();
    await expect(g.getByRole("checkbox", { name: "Vistoria de entrada com laudo" })).toBeChecked();
    await expect(g.getByRole("checkbox", { name: "Chaves entregues" })).not.toHaveAttribute("aria-readonly");
    await g.getByRole("tab", { name: "Dados do contrato" }).click();
    await expect(g.getByLabel("Carência (nº dos aluguéis sem cobrança)")).toHaveValue("2");
    await expect(g.getByLabel("2º valor: do aluguel nº")).toHaveValue("13");
    await expect(g.getByLabel("Prazo", { exact: true })).toHaveValue("indeterminado");
    await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 13 a 36/ })).toContainText("3.500");
    await expect(g.getByLabel("Índice de reajuste")).toHaveValue("IGP-M");

    // documentos no painel: o que está ok e o que falta; o RG do dono fica ligado a ele
    await g.getByRole("tab", { name: "Checklist e documentos" }).click();
    await expect(g.getByText(/documentos ok\. Faltam/)).toBeVisible();
    // a escolha feita no card veio junto
    await expect(g.getByText("Pacto antenupcial", { exact: true })).toBeVisible();
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    await g
      .getByRole("region", { name: "Proprietário" })
      .getByLabel("Anexar Documento com foto (CNH, ou RG e CPF)")
      .setInputFiles({ name: "rg-dono.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(g.getByRole("button", { name: "rg-dono.pdf" })).toBeVisible();
    await g.getByRole("button", { name: "Não se aplica" }).first().click();
    await expect(page.getByText(/: fora da seleção$/)).toBeVisible();
    await expect(g.getByText(/^\d+ documentos fora da seleção$/)).toBeVisible();
    await g.getByRole("button", { name: "Fechar" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Casa assinada" })).toContainText(/Faltam \d+/);
    await page.goto("/pessoas");
    await page.getByRole("tab", { name: /Propriet/ }).click();
    await page.getByRole("button", { name: /Dono assinado/ }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "rg-dono.pdf" })).toBeVisible();
  });
});

test.describe("funil de contrato de venda", () => {
  test("proposta aceita na pós-captação abre o contrato; jurídico dá parecer; finaliza na assinatura", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    await comExemplos(page);
    const coluna = (nome: string) => page.getByRole("region", { name: nome, exact: true });

    // pós-captação: fechar pede comprador, valor e corretor
    await page.goto("/pos-venda");
    await expect(coluna("Venda fechada")).toHaveCount(0);
    await coluna("Visitas")
      .getByRole("button", { name: /Ap\. 304 Ed\. Modelo/ })
      .click();
    let g = page.getByRole("dialog");
    await g.getByLabel("Coluna").selectOption({ label: "Proposta" });
    await expect(g.getByText("Para finalizar falta:")).toBeVisible();
    await g.getByRole("button", { name: "Venda fechada" }).click();
    await expect(page.getByText(/^Falta: /).last()).toBeVisible();
    await expect(page).toHaveURL(/\/pos-venda$/);
    await g.getByRole("tab", { name: "Negociação" }).click();
    await g.getByRole("group", { name: "Comprador" }).getByRole("textbox", { name: /^Nome/ }).fill("Gilda Compradora");
    await g.getByLabel("Valor da venda").fill("650000");
    await g.getByLabel("Corretor").selectOption({ index: 1 });
    await g.getByRole("button", { name: "Salvar", exact: true }).click();
    await g.getByRole("button", { name: "Venda fechada" }).click();
    await expect(page).toHaveURL(/\/pos-venda\/contrato\?v=vd_5/);
    await expect(coluna("Venda fechada").getByRole("button", { name: /Ap\. 304 Ed\. Modelo/ })).toBeVisible();

    // o card abre direto no funil de contrato: pedido de documentos e a pasta do Drive só com https
    g = page.getByRole("dialog");
    await expect(g.getByRole("heading", { name: "Ap. 304 Ed. Modelo" })).toBeVisible();
    await expect(g.getByRole("button", { name: "Copiar pedido ao vendedor" })).toBeVisible();
    await expect(g.getByRole("button", { name: "Copiar pedido ao comprador" })).toBeVisible();
    await g.getByLabel("Link da pasta no Drive").fill("javascript:alert(1)");
    await g.getByRole("button", { name: "Ligar pasta" }).click();
    await expect(page.getByText("Use o link da pasta, começando com https://")).toBeVisible();
    await g.getByLabel("Link da pasta no Drive").fill("https://drive.google.com/drive/folders/venda");
    await g.getByRole("button", { name: "Ligar pasta" }).click();
    await expect(g.getByRole("checkbox", { name: "Pasta do Drive ligada ao card" })).toBeChecked();
    // na venda, só o jurídico
    await expect(g.getByRole("button", { name: "Aceitar documentação" })).toHaveCount(0);
    await g.getByRole("button", { name: "Fechar" }).click();

    // jurídico recusa com observação e depois aceita
    await page.getByLabel("Usando como").filter({ visible: true }).selectOption({ value: "p:juridico" });
    await page.goto("/pos-venda/contrato?v=vd_5");
    g = page.getByRole("dialog");
    await g.getByRole("button", { name: "Recusar documentação" }).click();
    await expect(page.getByText("Para recusar, escreva o que precisa ser feito.")).toBeVisible();
    await g.getByLabel(/^Observações do jurídico/).fill("Falta a matrícula atualizada");
    await g.getByRole("button", { name: "Recusar documentação" }).click();
    await expect(g.getByText("Falta a matrícula atualizada")).toBeVisible();
    await g.getByRole("button", { name: "Aceitar documentação" }).click();
    await expect(g.getByRole("checkbox", { name: "Documentação aceita pelo jurídico" })).toBeChecked();
    await g.getByRole("button", { name: "Fechar" }).click();

    // a venda assinada finaliza e vai para Imóveis vendidos
    await page.getByLabel("Usando como").filter({ visible: true }).selectOption({ value: "p:socios" });
    await page.goto("/pos-venda/contrato");
    await coluna("Contrato enviado para assinatura")
      .getByRole("button", { name: /Ap\. 1101 Ed\. Horizonte/ })
      .click();
    g = page.getByRole("dialog");
    await expect(g.getByRole("button", { name: "Finalizar venda" })).toBeVisible();
    await expect(g.getByText("Pix na conta da Sarto")).toBeVisible();
  });
});

test.describe("relatório e resultado da locação", () => {
  test("clicar na barra mostra os contratos, baixa o Excel e imprime só a tabela", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    test.setTimeout(90_000);
    const carteira = graficosLocacao(dadosDemo(), REGRAS).find((g) => g.id === "carteira");
    const fatia = carteira?.fatias.find((f) => f.linhas.length > 0);
    if (!fatia) throw new Error("os dados de exemplo precisam de contrato ativo");
    await comExemplos(page);
    await page.goto("/locacao/relatorios");
    await expect(page.getByText(/^Fora do lugar · \d+ contratos?$/)).toBeVisible();
    await expect(page.getByText(/^Em ordem · \d+ contratos?$/)).toBeVisible();
    // dinheiro (recebimento, inadimplência, repasse) mora no Resultado da locação
    await expect(page.getByRole("heading", { name: "Carteira", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dinheiro", exact: true })).toHaveCount(0);
    await expect(page.getByText("Inadimplência", { exact: true })).toHaveCount(0);

    const cartao = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Contratos ativos", exact: true }) })
      .last();
    const barra = cartao.getByRole("button", { name: new RegExp(`^${fatia.nome}`) });
    await barra.click();
    await expect(barra).toHaveAttribute("aria-pressed", "true");
    const tabela = cartao.getByRole("table");
    await expect(tabela.locator("tbody tr")).toHaveCount(fatia.linhas.length);
    await expect(tabela).toContainText(String(fatia.linhas[0].imovel));

    const [download] = await Promise.all([page.waitForEvent("download"), cartao.getByRole("button", { name: "Baixar Excel" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^contratos-ativos-.+\.xlsx$/);
    const linhas = await lerXlsx(await readFile(await download.path()));
    expect(linhas).toHaveLength(fatia.linhas.length);
    expect(linhas[0]).toMatchObject({ imovel: String(fatia.linhas[0].imovel) });

    // o PDF sai pela impressão do navegador, só com o trecho da tabela
    await page.evaluate(() => {
      window.print = () => {
        const so = document.body.classList.contains("imprime-trecho") && document.querySelectorAll(".trecho-impresso table").length === 1;
        document.body.dataset.imprimiu = String(so);
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    await cartao.getByRole("button", { name: "Salvar PDF" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-imprimiu", "true");
    await expect(page.locator("body")).not.toHaveClass(/imprime-trecho/);
  });

  test("resultado da locação mostra a conta do mês e a série para exportar", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta; o celular passa em todas as telas");
    await comExemplos(page);
    await page.goto("/locacao/resultado");
    await expect(page.getByRole("heading", { name: "Resultado da locação", exact: true })).toBeVisible();
    await expect(page.getByText("Resultado da locação por mês")).toBeVisible();
    // no começo do mês ainda não há repasse; o mês passado tem
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await expect(page.getByText(/salário da Verônica ainda não está nos custos/)).toBeVisible();
    await expect(page.getByText("Receita por contrato")).toBeVisible();
    await expect(page.getByText("Taxa de administração").first()).toBeVisible();
    // recebimento, inadimplência e repasse vieram do relatório
    await expect(page.getByRole("heading", { name: "Recebimento, inadimplência e repasse" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dinheiro", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Repasse", exact: true })).toBeVisible();
    await expect(page.getByText("Inadimplência", { exact: true })).toBeVisible();
    const serie = page.getByText("Resultado da locação por mês").locator("xpath=ancestor::*[.//button[normalize-space()='Baixar Excel']][1]");
    const [download] = await Promise.all([page.waitForEvent("download"), serie.getByRole("button", { name: "Baixar Excel" }).click()]);
    const linhas = await lerXlsx(await readFile(await download.path()));
    expect(linhas).toHaveLength(6);
  });
});

test.describe("quadros", () => {
  test("colunas da equipe, card que anda livre e fim travado até completar", async ({ page, isMobile }) => {
    const ok = { em: "2026-11-01T12:00:00.000Z", por: "Teste" };
    await comExemplos(page, "socios", (d) => {
      // uma captação completa, na última coluna, com as certidões dispensadas
      d.captacoes.push({
        ...d.captacoes[0],
        id: "cap_fim",
        titulo: "Casa pronta para registrar",
        codigo: "",
        finalidade: "venda",
        etapa: "publicado",
        proprietario: { nome: "Dono Exemplo", doc: "", tel: "", email: "" },
        checklist: Object.fromEntries(ETAPAS_CAPTACAO.flatMap((e) => e.itens).map((i) => [i.id, ok])),
      });
      d.dossies.push({
        id: "ds_fim",
        titulo: "Casa pronta",
        origem: "captacao",
        origemId: "cap_fim",
        partes: [],
        certidoes: [{ id: "ce_fim", parteId: "", tipo: "cndt", status: "dispensada" }],
        parecer: "",
        risco: "liberado",
        criadoEm: "2026-11-01",
      });
    });
    const coluna = (nome: string) => page.getByRole("region", { name: nome, exact: true });
    const fechar = () => page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();

    // a equipe cria e exclui coluna
    await page.goto("/locacao/contratacao");
    await page.getByRole("button", { name: "Editar colunas" }).click();
    await page.getByRole("dialog").getByLabel("Nova coluna").fill("Assinatura digital");
    await page.getByRole("button", { name: "Incluir coluna" }).click();
    await expect(page.getByRole("dialog").getByLabel("Nome da coluna 13")).toHaveValue("Assinatura digital");
    await fechar();
    await expect(coluna("Assinatura digital")).toBeVisible();
    await page.getByRole("button", { name: "Editar colunas" }).click();
    await page.getByRole("button", { name: "Excluir Assinatura digital" }).click();
    await page.getByRole("button", { name: "Excluir coluna" }).click();
    await fechar();
    await expect(coluna("Assinatura digital")).toHaveCount(0);

    // o card vai para qualquer coluna pelo seletor, mesmo com o checklist aberto
    await page.getByRole("button", { name: /Ap\. 703 Ed\. Horizonte/ }).click();
    await expect(page.getByText(/^Ativar contrato aparece a partir da coluna Vistoria enviada para assinatura/)).toBeVisible();
    await page.getByRole("dialog").getByLabel("Coluna").selectOption({ label: "Vistoria enviada para assinatura" });
    await expect(page.getByText("Para ativar o contrato falta:")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Ativar contrato" }).click();
    await expect(page.getByText(/^Falta: /).last()).toBeVisible();
    await fechar();
    const vistoria = coluna("Vistoria enviada para assinatura");
    await expect(vistoria.getByRole("button", { name: /Ap\. 703/ })).toBeVisible();
    // e pelo teclado
    await vistoria.getByRole("button", { name: /Ap\. 703/ }).focus();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(coluna("Em processo de vistoria").getByRole("button", { name: /Ap\. 703/ })).toBeFocused();
    if (!isMobile) {
      await coluna("Em processo de vistoria")
        .getByRole("button", { name: /Ap\. 703/ })
        .dragTo(coluna("Contrato enviado para assinatura"));
      await expect(coluna("Contrato enviado para assinatura").getByRole("button", { name: /Ap\. 703/ })).toBeVisible();
    }

    // captação completa na última coluna: registra e abre o card de pós-captação
    await page.goto("/captacao");
    await page.getByRole("button", { name: /Casa pronta para registrar/ }).click();
    await page.getByRole("button", { name: "Registrar captação" }).click();
    await expect(page.getByRole("button", { name: /Casa pronta para registrar/ })).toHaveCount(0);
    await page.getByRole("tab", { name: /Registradas/ }).click();
    await expect(page.getByRole("button", { name: "Casa pronta para registrar" })).toBeVisible();
    await page.goto("/pos-venda");
    await expect(coluna("Anunciado").getByRole("button", { name: /Casa pronta para registrar/ })).toBeVisible();

    // venda antes da assinatura não finaliza; a finalizada está em Imóveis vendidos
    await page.goto("/pos-venda/contrato");
    await page.getByRole("button", { name: /Casa Residencial Exemplo/ }).click();
    await expect(page.getByText(/^Finalizar venda aparece a partir da coluna Contrato enviado para assinatura/)).toBeVisible();
    await page.getByRole("dialog").getByLabel("Coluna").selectOption({ label: "Contrato enviado para assinatura" });
    await page.getByRole("dialog").getByRole("button", { name: "Finalizar venda" }).click();
    await expect(page.getByText(/^Falta: /).last()).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Comprador", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("dialog").getByText("Nenhuma minuta liberada pela Gabi")).toBeVisible();
    await page.goto("/vendidos");
    await expect(page.getByRole("link", { name: "Casa 2 Jardim Exemplo" })).toBeVisible();
  });
});

test.describe("captação de locação e JetImob", () => {
  test("card publicado no site vai sozinho para No ar e o contrato busca o imóvel pelo código", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    // código do site: o primeiro imóvel da carteira publicada
    const cod = (await (await page.request.get("/data/carteira.json")).json()).imoveis[0].cod as string;
    await comExemplos(page, "socios", (d) => {
      d.funil[0].codigo = cod;
    });
    await page.goto("/locacao/funil");
    await expect(page.getByText("1 imóvel já está no site e foi para No ar")).toBeVisible({ timeout: 15000 });
    await page.getByRole("tab", { name: /No ar/ }).click();
    const linha = page.getByRole("row").filter({ hasText: "Casa 15 Cond. Exemplo" });
    await expect(linha).toBeVisible();
    // a proposta fechada leva o código; o contrato completa pelo JetImob o que estiver vazio
    await linha.getByRole("button", { name: "Proposta fechada" }).click();
    await expect(page).toHaveURL(/\/locacao\/contratacao\?c=/);
    const g = page.getByRole("dialog");
    await expect(g.getByLabel("Código no JetImob")).toHaveValue(cod);
    await g.getByLabel("Código no JetImob").fill("t-2");
    await g
      .getByLabel(/^Bairro/)
      .first()
      .fill("");
    await g.getByRole("button", { name: "Buscar no JetImob pelo código" }).click();
    await expect(page.getByText("Imóvel T2 trazido do JetImob")).toBeVisible({ timeout: 20000 });
    await expect(g.getByLabel(/^Bairro/).first()).toHaveValue("Jundiaí");
    await expect(g.getByRole("textbox", { name: /^Imóvel/ })).toHaveValue("Casa 15 Cond. Exemplo");
    await g.getByLabel("Código no JetImob").fill("ZZ999");
    await g.getByRole("button", { name: "Buscar no JetImob pelo código" }).click();
    await expect(page.getByText("O código ZZ999 não está no JetImob")).toBeVisible({ timeout: 20000 });
  });
});

test.describe("taxa de administração nos contratos", () => {
  test("coluna ao lado do aluguel, total ao lado dos ativos e taxa com vírgula sem passar pelo Salvar", async ({ page }) => {
    let imovel = "";
    await comExemplos(page, "socios", (d) => {
      // contrato trazido do Drive: sem início e fim, o "Salvar contrato" fica travado
      const k = { ...d.contratos[0], aluguel: 3000, imoveisDoDono: 1, taxaAdmPct: undefined, inicio: "", fim: "", status: "ativo" as const };
      d.contratos = [k];
      imovel = k.imovel;
    });
    await page.goto("/locacao");
    const total = page.getByText("Taxa de administração", { exact: true }).locator("..");
    await expect(total).toContainText("R$ 300");
    const linha = page.getByRole("row").filter({ hasText: imovel });
    await expect(linha).toContainText("R$ 300,00");

    const taxa = page.getByLabel(`Taxa de administração de ${imovel} (%)`);
    await expect(taxa).toHaveAttribute("placeholder", "10");
    await taxa.fill("8,5");
    await taxa.blur();
    await expect(page.getByText("Taxa de 8,5% salva")).toBeVisible();
    await expect(linha).toContainText("R$ 255,00");
    await expect(total).toContainText("R$ 255");

    await page.reload();
    await expect(page.getByLabel(`Taxa de administração de ${imovel} (%)`)).toHaveValue("8,5");
  });
});

test.describe("nota fiscal da receita", () => {
  test("pede ao servidor só o id da receita e diz o que falta configurar", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [
        {
          id: "rec-nf",
          fornecedor: "Tomador de teste",
          categoria: "Taxa de administração",
          valor: 300,
          vencimento: "2026-12-10",
          recorrente: false,
          tipo: "receber",
          secao: "locacao",
        },
      ];
    });
    let falta: string[] = ["o código do serviço"];
    let pedido: unknown = null;
    await page.route("**/api/nfse", async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: { ligada: true, ambiente: "teste", falta } });
      pedido = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    });
    await page.goto("/financeiro");
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Locação" }).click();
    await page.getByRole("button", { name: "Tomador de teste" }).click();
    const nota = page.getByRole("dialog").getByRole("region", { name: "Nota fiscal" });
    await expect(nota).toContainText("Falta em Configurações, Nota fiscal: o código do serviço");
    await expect(nota.getByRole("link", { name: "Configurações, Nota fiscal" })).toHaveAttribute("href", "/config");

    // com tudo configurado, em teste: o aviso de ambiente e o botão; o valor nunca sai do navegador
    falta = [];
    await page.reload();
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Locação" }).click();
    await page.getByRole("button", { name: "Tomador de teste" }).click();
    await expect(nota).toContainText("Ambiente de teste");
    await nota.getByRole("button", { name: "Emitir nota fiscal" }).click();
    await expect(page.getByText("Nota de teste emitida")).toBeVisible();
    // pessoa física (sem CNPJ): o ISS não é retido por padrão
    expect(pedido).toMatchObject({ contaId: "rec-nf", issRetido: false });
    expect(pedido).not.toHaveProperty("valor");
  });

  test("empresa retém o ISS por padrão; sem a alíquota, emitir avisa e não envia", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "uma rodada basta");
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [
        {
          id: "rec-pj",
          fornecedor: "Empresa de teste",
          categoria: "Comissão de venda",
          valor: 1000,
          vencimento: "2026-12-10",
          recorrente: false,
          tipo: "receber",
          secao: "vendas",
          doc: "11222333000181",
        },
      ];
    });
    let pedido: unknown = null;
    await page.route("**/api/nfse", async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: { ligada: true, ambiente: "teste", falta: [] } });
      pedido = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    });
    await page.goto("/financeiro");
    await page.getByRole("group", { name: "Seção" }).getByRole("button", { name: "Vendas" }).click();
    await page.getByRole("button", { name: "Empresa de teste" }).click();
    const nota = page.getByRole("dialog").getByRole("region", { name: "Nota fiscal" });
    const retido = nota.getByRole("checkbox", { name: /ISS retido pelo tomador/ });
    await expect(retido).toBeChecked();
    await expect(nota).toContainText("Com ISS retido, a nota leva a alíquota");
    // tentar emitir com a alíquota vazia avisa e não manda nada ao servidor
    await nota.getByRole("button", { name: "Emitir nota fiscal" }).click();
    await expect(page.getByText("A alíquota do ISS está vazia em Configurações, Nota fiscal")).toBeVisible();
    expect(pedido).toBeNull();

    // quem emite decide: sem retenção, a nota sai sem a alíquota
    await retido.uncheck();
    await nota.getByRole("button", { name: "Emitir nota fiscal" }).click();
    await expect(page.getByText("Nota de teste emitida")).toBeVisible();
    expect(pedido).toMatchObject({ contaId: "rec-pj", issRetido: false });
  });
});

test.describe("busca no financeiro", () => {
  test("buscar conta filtra a lista sem derrubar a tela", async ({ page }) => {
    await comExemplos(page, "socios", (d) => {
      d.contasPagar = [
        { id: "cb1", fornecedor: "Papelaria do Centro", categoria: "Material de escritório", valor: 80, vencimento: "2026-12-10", recorrente: false },
        { id: "cb2", fornecedor: "Energia do escritório", categoria: "Energia", valor: 200, vencimento: "2026-12-12", recorrente: false },
      ];
    });
    await page.goto("/financeiro");
    await page.getByPlaceholder("Buscar conta").fill("papelaria");
    await expect(page.getByText("Esta tela falhou ao abrir.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Papelaria do Centro" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Energia do escritório" })).toHaveCount(0);
  });
});
