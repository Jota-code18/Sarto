import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { competencia, hoje, maisDias } from "../src/lib/datas";
import { novoDespejo } from "../src/lib/despejo";
import { MODELOS_PROVISORIOS } from "../src/lib/modelos";
import type { Dados, Despejo } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

const h = hoje();
/** Um contrato só, com uma fatura vencida há 20 dias e uma conta de luz atrasada */
const comAtraso = (page: Page, perfil = "juridico", ajuste?: (d: Dados) => void) =>
  comExemplos(page, perfil, (d) => {
    const venceu = maisDias(h, -20);
    d.contratos = [
      {
        ...d.contratos[1],
        id: "k1",
        codigo: "L1",
        imovel: "Casa de teste",
        status: "ativo",
        garantia: "Sem garantia",
        multaPct: 10,
        jurosMes: 1,
        inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "" },
      },
    ];
    d.cobrancas = [{ id: "c1", contratoId: "k1", comp: competencia(venceu), vencimento: venceu, aluguel: 3000, encargos: 0, extra: 0, extraMotivo: "", avisos: [] }];
    d.contasInquilino = [
      {
        id: "ci1",
        contratoId: "k1",
        comp: competencia(venceu),
        itens: {},
        detalhes: { energia: { valor: 150, vencimento: venceu } },
      } as unknown as Dados["contasInquilino"][number],
    ];
    d.despejos = [];
    ajuste?.(d);
  });
const semSobra = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "rolagem lateral").toBeLessThanOrEqual(0);
  const miolo = await page.locator("dialog[open] .overflow-y-auto").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(miolo, "rolagem lateral na gaveta").toBeLessThanOrEqual(1);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => (a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY ? null : a.finished))));
  const axe = await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
};

test("do atraso à notificação: abre o caso, e o aviso some quando a data entra", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await expect(page.getByRole("heading", { name: "Para notificar" })).toBeVisible();
  await expect(page.getByText("20 dias de atraso")).toBeVisible();
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await expect(g.getByLabel("Contrato *")).toHaveValue("k1");
  await expect(g.getByLabel("Advogado")).toHaveValue("Gabi");
  await expect(g.getByText("Liminar possível.")).toBeVisible();
  await g.getByRole("button", { name: "Salvar caso" }).click();

  // aberto e ainda sem notificação: continua na lista, agora levando ao caso
  await page.getByRole("button", { name: "Ver caso de Lia Teste" }).click();
  await g.getByRole("tab", { name: "Dados" }).click();
  await g.getByLabel("Inquilino notificado em").fill(maisDias(h, -1));
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("heading", { name: "Para notificar" })).toBeHidden();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Notificado");
});

test("dívida: multa e juros do contrato, contas do imóvel se marcadas, e o cálculo em PDF", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Custas até agora").fill("200");
  await g.getByRole("tab", { name: "Dívida" }).click();
  const linha = (nome: string) => g.locator("dt", { hasText: nome }).locator("xpath=following-sibling::dd[1]");
  // 3.000 + 300 de multa + 20 de juros
  await expect(linha("Dívida até hoje")).toHaveText(/3\.320,00/);
  await g.getByLabel("Somar estas contas à dívida").check();
  await expect(linha("Dívida até hoje")).toHaveText(/3\.470,00/);
  await expect(linha("Honorários de 10%")).toHaveText(/347,00/);
  await expect(linha("Para quitar dentro da ação")).toHaveText(/4\.017,00/);
  await expect(g.getByText("Salve o caso para gerar o PDF.")).toBeVisible();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();

  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("tab", { name: "Dívida" }).click();
  const destino = await g.getByRole("link", { name: "PDF para a ação" }).getAttribute("href");
  await page.goto(destino ?? "");
  await expect(page.getByRole("heading", { name: "Cálculo discriminado do débito" })).toBeVisible();
  await expect(page.getByText("Total do débito").locator("xpath=following-sibling::td")).toHaveText(/3\.470,00/);
});

test("ação: a citação cria o prazo de 15 dias, que avisa no Início e some ao cumprir", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Inquilino citado em").fill(maisDias(h, -14));
  await expect(g.getByText("Falta a data em que a ação foi proposta.")).toBeVisible();
  await g.getByLabel("Ação proposta em").fill(maisDias(h, -18));
  await g.getByLabel("Número do processo").fill("0000001-34.2026.8.09.0006");
  await expect(g.getByText(/O número do processo não confere/)).toBeVisible();
  await g.getByLabel("Número do processo").fill("00000013320268090006");
  await expect(g.getByText(/O número do processo não confere/)).toBeHidden();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Citado");
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("amanhã");

  await page.goto("/");
  await page
    .getByRole("link", { name: /Inquilino pode quitar a dívida até: amanhã/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/despejos\?caso=/);
  await g.getByRole("button", { name: "Anotar andamento" }).click();
  await g.getByLabel("Texto: anotação 1").fill("Mandado cumprido");
  await g.getByRole("button", { name: "Anotar prazo" }).click();
  await g.getByLabel("Data: prazo anotado 1").fill(maisDias(h, 30));
  await g.getByLabel("Nome: prazo anotado 1").fill("Audiência");
  await semSobra(page);
  await g.getByRole("button", { name: /^Marcar como cumprido: Inquilino pode quitar/ }).click();
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Audiência");
  // o número foi gravado no padrão, e a busca acha pelo processo e pela anotação
  for (const termo of ["0000001-33.2026", "mandado"]) {
    await page.getByRole("searchbox", { name: "Imóvel, inquilino ou processo" }).fill(termo);
    await expect(page.getByRole("button", { name: "Casa de teste" })).toBeVisible();
  }
});

test("a tela fechou no meio: o que foi digitado volta; apagar tem desfazer", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Vara").fill("1ª Vara Cível");
  await page.reload();
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  await g.getByRole("button", { name: "Recuperar" }).click();
  await expect(g.getByLabel("Vara")).toHaveValue("1ª Vara Cível");
  await g.getByRole("button", { name: "Salvar caso" }).click();

  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("button", { name: "Apagar caso" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeHidden();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeVisible();
});

test("encerrar pagando na ação avisa no próximo caso do mesmo inquilino; o comercial não vê a tela", async ({ page }) => {
  await comAtraso(page);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Como terminou").selectOption({ label: "Dívida quitada dentro da ação" });
  await expect(g.getByLabel("Encerrado em")).toHaveValue(h);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await page.getByRole("tab", { name: /^Encerrados/ }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Encerrado");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  await expect(g.getByText(/já encerrou uma ação pagando/)).toBeVisible();
});

test("quem é do comercial não entra em Ações de despejo", async ({ page }) => {
  await comAtraso(page, "comercial");
  await page.goto("/despejos");
  await expect(page.getByText(/não faz parte do perfil/)).toBeVisible();
});

const pdf = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
/** Os dois modelos já conferidos pela Gabi, e as partes com documento */
const comModelos = (d: Dados) => {
  d.modelos = MODELOS_PROVISORIOS.map((m) => ({ ...m, validado: { por: "Gabi", em: new Date().toISOString() } }));
  Object.assign(d.contratos[0], {
    endereco: "Rua Um, 10",
    bairro: "Centro",
    cidade: "Anápolis",
    uf: "GO",
    fiador: undefined,
    garantiaTipo: undefined,
    coproprietarios: undefined,
    proprietario: { nome: "Rui Dono Teste", doc: "11144477735", tel: "", email: "rui@exemplo.com", pix: "" },
    inquilino: { nome: "Lia Teste Exemplo", doc: "12345678909", tel: "", email: "lia@exemplo.com" },
  });
};
const abrirCaso = (d: Dados, p: Partial<Despejo> = {}) => {
  d.despejos = [{ ...novoDespejo("dsp1", "k1", maisDias(h, -3)), ...p }];
};
/** Troca de perfil e abre o endereço */
async function comoPerfil(page: Page, perfil: string, destino: string) {
  await page.goto("/");
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("button", { name: "Menu" }).first().click();
  await page
    .getByLabel("Usando como")
    .filter({ visible: true })
    .selectOption({ value: `p:${perfil}` });
  await page.goto(destino);
}
const daGabi = async (page: Page, titulo: string) => {
  await comoPerfil(page, "juridico", "/minutas");
  await page.getByRole("button", { name: new RegExp(`^${titulo}`) }).click();
  const m = page.getByRole("dialog");
  await expect(m.locator("mark")).toHaveCount(0);
  await m.getByRole("button", { name: "Revisei e libero" }).click();
  await expect(m.getByText(/^Revisada e liberada por /)).toBeVisible();
};

test("notificação: o texto sai do caso, a Gabi libera, e o prazo só começa quando o inquilino recebe", async ({ page }) => {
  await comAtraso(page, "locacao", (d) => {
    comModelos(d);
    abrirCaso(d);
  });
  await page.goto("/despejos?caso=dsp1");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Notificação" }).click();
  const texto = g.getByRole("region", { name: "Texto da notificação" });
  await texto.getByLabel("Dias para pagar").fill("15");
  await texto.getByRole("button", { name: "Gerar a notificação" }).click();
  await expect(texto.getByText("Confira o texto e mande para a Gabi revisar.")).toBeVisible();
  await semSobra(page);
  await texto.getByRole("button", { name: "Mandar para a Gabi" }).click();
  await expect(texto.getByText(/^A Gabi revisa até /)).toBeVisible();
  await expect(texto.getByRole("link", { name: "PDF para enviar" })).toHaveCount(0);

  await daGabi(page, "Notificação");
  const m = page.getByRole("dialog");
  await expect(m.getByText(/3\.320,00/).first()).toBeVisible();
  await expect(m.getByText(/15 dias corridos/).first()).toBeVisible();
  await m.getByRole("link", { name: "Ver o caso" }).click();

  await comoPerfil(page, "locacao", "/");
  // liberada e ainda não enviada: o Início cobra
  await page
    .getByRole("link", { name: /Mandar a notificação de Lia Teste/ })
    .first()
    .click();
  await g.getByRole("tab", { name: "Notificação" }).click();
  await expect(texto.getByRole("link", { name: "PDF para enviar" })).toHaveAttribute("href", /tipo=minuta/);
  await g.getByRole("button", { name: "Registrar envio" }).click();
  await g.getByLabel("Enviada em").fill(maisDias(h, -2));
  await g.getByLabel("Rastreio, protocolo ou quem recebeu").fill("AA123456789BR");
  await g.getByLabel("Anexar comprovante do envio 1").setInputFiles(pdf("ar.pdf"));
  await expect(g.getByRole("button", { name: /ar\.pdf/ }).first()).toBeVisible();
  // com a prova guardada, o envio não some num toque
  await expect(g.getByRole("button", { name: "Tirar o envio 1" })).toHaveCount(0);
  await expect(g.getByText(/é ela que começa o prazo/)).toBeVisible();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByText(/^Notificação enviada em .* sem confirmação de recebimento$/)).toBeVisible();

  await page.getByRole("button", { name: "Ver caso de Lia Teste" }).click();
  await g.getByRole("tab", { name: "Notificação" }).click();
  await g.getByLabel("Recebida em").fill(maisDias(h, -1));
  await expect(g.getByText(/^Inquilino notificado em .* Prazo para pagar: .* em 14 dias\.$/)).toBeVisible();
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("heading", { name: "Para notificar" })).toBeHidden();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Notificado");
});

test("acordo: parcelas, ok do proprietário, revisão da Gabi e envio para assinatura", async ({ page }) => {
  await comAtraso(page, "locacao", (d) => {
    comModelos(d);
    abrirCaso(d, { notificadoEm: maisDias(h, -2) });
  });
  let enviado: Record<string, unknown> = {};
  await page.route("**/api/clicksign", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { ligado: true, webhook: true } });
    enviado = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, envelope: "env-1", semAviso: false } });
  });
  await page.goto("/despejos?caso=dsp1");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Acordo" }).click();
  await g.getByRole("button", { name: "Montar acordo" }).click();
  await expect(g.getByText("O texto é gerado depois que as parcelas estiverem montadas.")).toBeVisible();
  await g.getByLabel("Total do acordo").fill("3000");
  await g.getByLabel("Entrada", { exact: true }).fill("1000");
  await g.getByLabel("Número de parcelas").fill("3");
  await g.getByRole("button", { name: "Montar as parcelas" }).click();
  await expect(g.getByLabel("Valor: 3ª parcela")).toHaveValue(/666,68/);
  await expect(g.getByText(/com desconto de R\$\s320,00/)).toBeVisible();
  await g.getByLabel("Como ele concordou").fill("WhatsApp");
  await g.getByRole("button", { name: "Registrar o ok" }).click();
  await expect(g.getByText(/^Rui Dono Teste concordou: WhatsApp\./)).toBeVisible();
  // mudou uma parcela, o ok é pedido de novo
  await g.getByLabel("Valor: 3ª parcela").fill("700");
  await expect(g.getByRole("button", { name: "Registrar o ok" })).toBeVisible();
  await g.getByRole("button", { name: "Registrar o ok" }).click();
  await semSobra(page);
  await g.getByRole("button", { name: "Gerar o acordo" }).click();
  await g.getByRole("button", { name: "Mandar para a Gabi" }).click();
  await expect(g.getByRole("button", { name: "Mandar para assinatura" })).toHaveCount(0);

  await daGabi(page, "Acordo de pagamento");
  await comoPerfil(page, "locacao", "/despejos?caso=dsp1");
  await g.getByRole("tab", { name: "Acordo" }).click();
  await g.getByRole("button", { name: "Mandar para assinatura" }).click();
  await semSobra(page);
  await g.getByRole("button", { name: "Enviar para 2 assinantes" }).click();
  await expect(page.getByText("Enviado. Cada assinante recebe o pedido pelo canal escolhido.")).toBeVisible();
  expect(enviado).toMatchObject({ acao: "enviar", despejoId: "dsp1" });
  expect(Object.keys(enviado).sort()).toEqual(expect.not.arrayContaining(["texto", "parcelas", "valor"]));
  expect((enviado.assinantes as { papel: string }[]).map((a) => a.papel)).toEqual(["proprietario", "inquilino"]);
});

test("acordo assinado fora do painel: parcela atrasada avisa no Início, a baixa tira o aviso e o caso encerra", async ({ page }) => {
  await comAtraso(page, "locacao", (d) => {
    comModelos(d);
    const parcela = (id: string, em: string) => ({ id, em, valor: 1500 });
    abrirCaso(d, {
      notificadoEm: maisDias(h, -3),
      acordo: {
        calculadoEm: maisDias(h, -3),
        extras: 0,
        plano: { valor: 3000, entrada: 1500, entradaEm: maisDias(h, -1), vezes: 1, primeiraEm: maisDias(h, 29) },
        parcelas: [parcela("entrada", maisDias(h, -1)), parcela("p1", maisDias(h, 29))],
        dono: { em: new Date().toISOString(), por: "Verônica" },
      },
    });
  });
  await page.goto("/despejos?caso=dsp1");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Acordo" }).click();
  await g.getByLabel("Anexar acordo assinado").setInputFiles(pdf("acordo.pdf"));
  await g.getByLabel("Acordo firmado em").fill(maisDias(h, -2));
  await expect(g.getByText(/^Entrada atrasada desde /)).toBeVisible();
  await semSobra(page);
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Acordo");

  await page.goto("/");
  await page
    .getByRole("link", { name: /Entrada do acordo de Lia Teste Exemplo atrasada desde/ })
    .first()
    .click();
  await g.getByRole("tab", { name: "Acordo" }).click();
  await g.getByRole("button", { name: "Dar baixa: Entrada" }).click();
  await expect(g.getByText(/^Entrada atrasada desde /)).toHaveCount(0);
  await g.getByRole("button", { name: "Dar baixa: 1ª parcela" }).click();
  await g.getByRole("button", { name: "Desfazer a baixa: 1ª parcela" }).click();
  await g.getByRole("button", { name: "Dar baixa: 1ª parcela" }).click();
  await g.getByRole("button", { name: "Encerrar como acordo cumprido" }).click();
  await g.getByRole("button", { name: "Salvar caso" }).click();
  await page.getByRole("tab", { name: /^Encerrados/ }).click();
  await expect(page.getByRole("row", { name: /Casa de teste/ })).toContainText("Encerrado");

  // com arquivo guardado, apagar pergunta antes
  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("button", { name: "Apagar caso" }).click();
  await expect(page.getByText(/O arquivo anexado também é apagado, e não dá para desfazer/)).toBeVisible();
});

test("apagar o caso leva o texto dele, e o desfazer traz os dois de volta", async ({ page }) => {
  await comAtraso(page, "juridico", (d) => {
    comModelos(d);
    abrirCaso(d);
  });
  await page.goto("/despejos?caso=dsp1");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Notificação" }).click();
  await g.getByRole("button", { name: "Gerar a notificação" }).click();
  const texto = g.getByText("Confira o texto e mande para a Gabi revisar.");
  await expect(texto).toBeVisible();
  await g.getByRole("button", { name: "Apagar caso" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeHidden();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("tab", { name: "Notificação" }).click();
  await expect(texto).toBeVisible();
  await g.getByRole("button", { name: "Apagar caso" }).click();
  await expect(page.getByRole("button", { name: "Casa de teste" })).toBeHidden();
  await page.goto("/minutas");
  await expect(page.getByRole("heading", { name: "Minutas e modelos" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Notificação: Casa de teste/ })).toHaveCount(0);
});

test("comprovante anexado num caso novo já salva o caso: fechar sem salvar não deixa o arquivo sem dono", async ({ page }) => {
  await comAtraso(page, "locacao", comModelos);
  await page.goto("/despejos");
  await page.getByRole("button", { name: "Abrir caso de Lia Teste" }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Notificação" }).click();
  await g.getByRole("button", { name: "Registrar envio" }).click();
  await g.getByLabel("Anexar comprovante do envio 1").setInputFiles(pdf("ar.pdf"));
  await expect(g.getByRole("button", { name: /ar\.pdf/ }).first()).toBeVisible();
  await g.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Casa de teste" }).click();
  await g.getByRole("tab", { name: "Notificação" }).click();
  await expect(g.getByRole("button", { name: /ar\.pdf/ }).first()).toBeVisible();
});
