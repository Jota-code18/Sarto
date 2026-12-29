import { describe, expect, it } from "vitest";
import {
  abreContrato,
  atraso,
  chavesLiberadas,
  checklistDoCard,
  checklistDoContrato,
  darParecer,
  driveValido,
  ETAPAS_CONTRATO,
  etapasDa,
  faltaParaContrato,
  AGUARDA_MINUTA,
  minutaAprovada,
  parecerAtual,
  pedidoDeDocumentos,
  podeFinalizar,
  colunaDoFim,
  textoFicha,
} from "./contratacao";
import { documentosExigidos } from "./documentos";
import { ETAPAS_VENDA, emContrato, faltaParaFechar } from "./juridico";
import { chavesTravadasNoContrato } from "./locacao";
import { COLUNAS_PADRAO } from "./quadro";
import type { Checklist, ContratacaoLocacao, Venda } from "./tipos";

const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const gabi = { por: "Gabi", em: "2026-12-02T10:00:00.000Z" };
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const card = (x: Partial<ContratacaoLocacao> = {}): ContratacaoLocacao => ({
  id: "c1",
  imovel: "Casa teste",
  bairro: "",
  codigo: "",
  proprietario: pessoa("Dono"),
  inquilino: pessoa("Inquilino"),
  aluguel: 2000,
  garantia: "Caução",
  coluna: "proposta",
  entrouEm: "2026-12-01T10:00:00.000Z",
  checklist: {},
  drive: "",
  pareceres: [],
  obs: "",
  criadoEm: "2026-12-01",
  ...x,
});
const ate = (id: string): Checklist => {
  const n: Checklist = {};
  for (const e of ETAPAS_CONTRATO.slice(0, ETAPAS_CONTRATO.findIndex((x) => x.id === id) + 1)) for (const i of e.itens) n[i.id] = f;
  return n;
};
const vistoria = Object.fromEntries(
  ETAPAS_CONTRATO.filter((e) => e.id === "vistoria" || e.id === "vistoria_assinatura")
    .flatMap((e) => e.itens)
    .map((i) => [i.id, f]),
);

describe("funil de contrato de locação", () => {
  it("tem as colunas pedidas pela Sarto, na ordem", () => {
    expect(COLUNAS_PADRAO.contratoLocacao.map((c) => c.nome)).toEqual([
      "Proposta fechada",
      "Documentação solicitada",
      "Documentação completa",
      "Documentação no painel para análise jurídica",
      "Análise jurídica (24h)",
      "Contrato em confecção jurídica (24h)",
      "Contrato em conferência final",
      "Contrato enviado para assinatura",
      "Em processo de vistoria",
      "Vistoria enviada para assinatura",
      "Garantia formalizada",
      "Termo de entrega de chaves",
    ]);
    const assinantes = ETAPAS_CONTRATO.find((e) => e.id === "vistoria_assinatura")?.itens.map((i) => i.nome);
    expect(assinantes).toEqual(["Sarto", "Igor", "Verônica", "Inquilino", "Vistoriador", "Proprietário"].map((n) => `Vistoria assinada: ${n}`));
  });

  it("drive só com https e parecer aceito marcam os itens sozinhos; marcar à mão não vale", () => {
    expect(driveValido("https://drive.google.com/x")).toBe(true);
    expect(driveValido("http://drive.google.com/x")).toBe(false);
    expect(driveValido("javascript:alert(1)")).toBe(false);
    expect(driveValido("https://a b")).toBe(false);
    const manual = checklistDoCard(card({ checklist: { drive: f, parecer: f } }));
    expect(manual.drive).toBeUndefined();
    expect(manual.parecer).toBeUndefined();
    const c = checklistDoCard(card({ drive: "https://drive.google.com/x", driveEm: f, pareceres: [{ ...gabi, aceita: true, obs: "" }] }));
    expect(c.drive).toEqual(f);
    expect(c.parecer).toEqual(gabi);
    expect(checklistDoCard(card({ drive: "http://x", driveEm: f })).drive).toBeUndefined();
  });

  it("recusar exige observação; vale o último parecer", () => {
    expect(darParecer(card(), false, "  ", gabi)).toBeNull();
    const r = darParecer(card(), false, " falta renda ", gabi);
    expect(r && parecerAtual(r)).toEqual({ ...gabi, aceita: false, obs: "falta renda" });
    const a = darParecer(r as ContratacaoLocacao, true, "", { ...gabi, em: "2026-12-03T10:00:00.000Z" });
    expect(a?.pareceres).toHaveLength(2);
    expect(a && parecerAtual(a)?.aceita).toBe(true);
    expect(checklistDoCard(r as ContratacaoLocacao).parecer).toBeUndefined();
    expect(parecerAtual(card())).toBeUndefined();
  });

  it("para virar contrato precisa das partes, do valor e de tudo até a vistoria assinada", () => {
    const vazio = faltaParaContrato(card({ inquilino: pessoa(" "), proprietario: pessoa(""), aluguel: 0 }));
    expect(vazio.slice(0, 3)).toEqual(["Nome do inquilino", "Nome do proprietário", "Valor do aluguel"]);
    expect(vazio).toContain("Contrato assinado por todos");
    const quase = card({ checklist: ate("vistoria_assinatura"), drive: "https://d/x", driveEm: f });
    expect(faltaParaContrato(quase)).toEqual(["Documentação aceita pelo jurídico"]);
    // a tela passa o checklist com as certidões cobradas pelo dossiê
    expect(faltaParaContrato(quase, { ...checklistDoCard(quase), certidoes: undefined } as unknown as Checklist)).toContain("Certidões e consultas em dia");
    const pronto = { ...quase, pareceres: [{ ...gabi, aceita: true, obs: "" }] };
    expect(faltaParaContrato(pronto)).toEqual([]);
  });

  it("contrato novo só sai do funil depois da vistoria assinada por todos; as outras operações, na assinatura", () => {
    const pronto = { drive: "https://d/x", driveEm: f, pareceres: [{ ...gabi, aceita: true, obs: "" }] };
    const daVistoria = ETAPAS_CONTRATO.filter((e) => e.id === "vistoria" || e.id === "vistoria_assinatura").flatMap((e) => e.itens.map((i) => i.nome));
    for (const operacao of [undefined, "nova", "intermediacao"] as const) {
      expect(colunaDoFim(operacao)).toBe("vistoria_assinatura");
      // assinado, sem vistoria: falta a vistoria inteira, e só ela
      expect(faltaParaContrato(card({ ...pronto, operacao, checklist: ate("assinatura") }))).toEqual(daVistoria);
      // garantia e chaves não prendem o card
      expect(faltaParaContrato(card({ ...pronto, operacao, checklist: ate("vistoria_assinatura") }))).toEqual([]);
      const { vist_inquilino: _, ...semInquilino } = ate("vistoria_assinatura");
      expect(faltaParaContrato(card({ ...pronto, operacao, checklist: semInquilino }))).toEqual(["Vistoria assinada: Inquilino"]);
    }
    for (const operacao of ["renovacao", "aditivo", "distrato", "cancelamento"] as const) {
      expect(colunaDoFim(operacao)).toBe("assinatura");
      const c = card({ ...pronto, operacao, contratoId: "k1", ficha: { novoFim: "2028-01-01", saidaEm: "2027-01-01" }, checklist: ate("assinatura") });
      expect(faltaParaContrato(c)).toEqual([]);
    }
  });

  it("o contrato só vai para assinatura com a minuta aprovada pelo proprietário", () => {
    expect(ETAPAS_CONTRATO.find((e) => e.id === "conferencia")?.itens.map((i) => i.nome)).toContain("Minuta aprovada pelo proprietário");
    expect(AGUARDA_MINUTA).toContain("Minuta aprovada pelo proprietário");
    const { minuta_aprovada: _, ...semAprovacao } = ate("vistoria_assinatura");
    const pronto = { pareceres: [{ ...gabi, aceita: true, obs: "" }], drive: "https://d/x", driveEm: f };
    // enviado depois da regra sem a aprovação: falta, e o envio fica travado
    const depois = card({ ...pronto, checklist: { ...semAprovacao, enviado: { por: "Igor", em: "2026-12-20T10:00:00.000Z" } } });
    expect(minutaAprovada(checklistDoCard(depois))).toBe(false);
    expect(faltaParaContrato(depois)).toEqual(["Minuta aprovada pelo proprietário"]);
    expect(minutaAprovada({})).toBe(false);
    // aprovada pelo proprietário: libera
    expect(minutaAprovada({ minuta_aprovada: f })).toBe(true);
    // o que já tinha ido para assinatura antes de 19/12/2026 não volta atrás
    const antes = card({ ...pronto, checklist: { ...semAprovacao, enviado: { por: "Igor", em: "2026-12-18T10:00:00.000Z" } } });
    expect(minutaAprovada(checklistDoCard(antes))).toBe(true);
    expect(faltaParaContrato(antes)).toEqual([]);
  });

  it("intermediação abre um contrato como a locação nova, sem administração", () => {
    expect(abreContrato("intermediacao")).toBe(true);
    expect(abreContrato("nova")).toBe(true);
    expect(abreContrato("renovacao")).toBe(false);
    expect(etapasDa("intermediacao")).toEqual(etapasDa("nova"));
    // pede as partes e o valor, não um contrato que já existe
    const vazio = faltaParaContrato(card({ operacao: "intermediacao", inquilino: pessoa(""), aluguel: 0 }));
    expect(vazio).toContain("Nome do inquilino");
    expect(vazio).not.toContain("Contrato que vai mudar");
    const ficha = textoFicha(card({ operacao: "intermediacao", ficha: { honorarios: 2000 } }));
    expect(ficha).toContain("INTERMEDIAÇÃO");
    // o jurídico vê quem assina pelo proprietário, todos os contatos e a mobília
    const fora = textoFicha(
      card({
        proprietario: {
          ...pessoa("Dono Teste"),
          email: "dono@exemplo.com",
          outrosEmails: ["dono2@exemplo.com"],
          tel: "+14075550100",
          pix: "chave-1",
          outrosPix: ["chave-2"],
          temProcurador: true,
          procurador: { ...pessoa("Procuradora Teste"), tel: "62999990000" },
        },
        ficha: { mobilia: "total", moveis: "Sofá e geladeira" },
      }),
    );
    expect(fora).toContain("Proprietário: Dono Teste, +14075550100, dono@exemplo.com, dono2@exemplo.com");
    expect(fora).toContain("Procurador do proprietário (assina por ele): Procuradora Teste, (62) 99999-0000");
    expect(fora).toContain("Dados para pagamento do proprietário: Pix chave-1; Pix chave-2");
    expect(fora).toContain("Mobília: 100% mobiliado. Móveis: Sofá e geladeira");
    expect(textoFicha(card({ ficha: { mobilia: "sem", moveis: "sobrou de antes" } }))).toContain("Mobília: Sem mobília\n");
    expect(textoFicha(card())).toContain("Mobília: a combinar");
    expect(textoFicha(card({ ficha: { regrasDono: " Não aceita animais " } }))).toContain("Regras do proprietário: Não aceita animais\n");
    // inscrição municipal: a da locação nova vai na ficha; na renovação, o contrato já tem
    expect(textoFicha(card({ ficha: { inscricaoMunicipal: " 000.000.0000 " } }))).toContain("Inscrição municipal: 000.000.0000\n");
    expect(textoFicha(card())).toContain("Inscrição municipal: a informar");
    expect(textoFicha(card({ operacao: "renovacao" }))).not.toContain("Inscrição municipal");
    expect(ficha).toMatch(/Honorários da intermediação: R\$\s2\.000/);
    // documentos: sem contrato de administração, procuração nem Pix do repasse
    const ids = documentosExigidos({ contratacaoId: "c1", imovel: "Casa teste", proprietario: pessoa("Dono"), inquilino: pessoa("Inquilino"), modalidade: "intermediacao" }).map(
      (d) => d.id,
    );
    expect(ids).not.toContain("imovel:contrato_adm");
    expect(ids).not.toContain("imovel:procuracao");
    expect(ids).toContain("contrato:contrato_locacao");
    expect(ids).toEqual(expect.arrayContaining(["imovel:talao_agua", "imovel:talao_energia"]));
  });

  it("ativar aparece da coluna do fim em diante, e só com nada faltando", () => {
    const cols = COLUNAS_PADRAO.contratoLocacao;
    const fim = colunaDoFim("nova");
    expect(podeFinalizar(cols, "assinatura", [], fim)).toEqual({ mostra: false, pode: false });
    expect(podeFinalizar(cols, "vistoria", [], fim)).toEqual({ mostra: false, pode: false });
    expect(podeFinalizar(cols, "vistoria_assinatura", ["x"], fim)).toEqual({ mostra: true, pode: false });
    expect(podeFinalizar(cols, "vistoria_assinatura", [], fim)).toEqual({ mostra: true, pode: true });
    expect(podeFinalizar(cols, "conferencia", [])).toEqual({ mostra: false, pode: false });
    expect(podeFinalizar(cols, "assinatura", ["x"])).toEqual({ mostra: true, pode: false });
    expect(podeFinalizar(cols, "assinatura", [])).toEqual({ mostra: true, pode: true });
    expect(podeFinalizar(cols, "chaves", [])).toEqual({ mostra: true, pode: true });
    expect(podeFinalizar(cols, "sumiu", [])).toEqual({ mostra: false, pode: false });
    // sem a coluna de assinatura, vale a última
    const sem = cols.filter((c) => c.id !== "assinatura");
    expect(podeFinalizar(sem, "garantia", []).mostra).toBe(false);
    expect(podeFinalizar(sem, "chaves", []).mostra).toBe(true);
  });

  it("chaves só com contrato e vistoria assinados por todos", () => {
    expect(chavesLiberadas({ assinado: f })).toBe(false);
    expect(chavesLiberadas(vistoria)).toBe(false);
    expect(chavesLiberadas({ assinado: f, ...vistoria })).toBe(true);
    const { vist_igor: _i, ...semIgor } = vistoria;
    expect(chavesLiberadas({ assinado: f, ...semIgor })).toBe(false);
    expect(chavesTravadasNoContrato({})).toBe(true);
    expect(chavesTravadasNoContrato({ vistoria: f })).toBe(false);
    expect(chavesTravadasNoContrato({ chaves: f })).toBe(false);
  });

  it("o contrato herda a documentação e só o que foi feito de vistoria, garantia e chaves", () => {
    const base = ate("assinatura");
    expect(checklistDoContrato(card({ checklist: base }), gabi)).toEqual({ documentos: f });
    expect(checklistDoContrato(card({ checklist: {} }), gabi)).toEqual({ documentos: gabi });
    const tudo = checklistDoContrato(card({ checklist: { ...base, ...vistoria, garantia: f, chaves: f } }), gabi);
    expect(tudo).toEqual({ documentos: f, vistoria: f, garantia: f, chaves: f });
    // chaves marcadas sem a vistoria assinada não passam
    expect(checklistDoContrato(card({ checklist: { ...base, chaves: f } }), gabi).chaves).toBeUndefined();
  });

  it("análise e confecção têm prazo; as outras colunas não", () => {
    const t0 = new Date("2026-12-01T10:00:00.000Z").getTime();
    const c = card({ coluna: "analise", entrouEm: "2026-12-01T10:00:00.000Z" });
    expect(atraso(c, 24, t0 + 23 * 36e5)).toBeNull();
    expect(atraso(c, 24, t0 + 24 * 36e5)).toBe(0);
    expect(atraso({ ...c, coluna: "confeccao" }, 24, t0 + 30 * 36e5)).toBe(6);
    expect(atraso({ ...c, coluna: "conferencia" }, 24, t0 + 99 * 36e5)).toBeNull();
    expect(atraso({ ...c, entrouEm: "" }, 24, t0)).toBeNull();
  });

  it("o pedido de documentos segue o processo da Sarto, com a garantia do inquilino", () => {
    const inq = pedidoDeDocumentos("inquilino", " Ana Maria ", "Ap. 1", "Fiador");
    expect(inq.split("\n")[0]).toBe("Olá, Ana. Para a análise cadastral e a validação financeira do imóvel Ap. 1, precisamos de:");
    expect(inq).toContain("- Últimos 3 comprovantes de renda");
    expect(inq).toContain("- Do fiador: os mesmos documentos do inquilino e a matrícula de um imóvel quitado em nome dele");
    expect(inq).not.toContain("Do imóvel:");
    expect(pedidoDeDocumentos("inquilino", "", "Ap. 1", "Sem garantia")).not.toContain("fiador");
    expect(pedidoDeDocumentos("inquilino", "", "Ap. 1").startsWith("Olá. Para")).toBe(true);
    const prop = pedidoDeDocumentos("proprietario", "Bia", "Ap. 1");
    expect(prop).toContain("formalização com precisão e segurança jurídica");
    expect(prop).toContain("- Dados bancários completos, com chave Pix");
    expect(prop).toContain("Do imóvel:\n- Endereço completo");
    expect(pedidoDeDocumentos("vendedor", "Caio", "Lote 2")).toContain("Do imóvel:\n- Matrícula atualizada");
    // com a escolha feita no card, o pedido sai só com ela
    const so = pedidoDeDocumentos("inquilino", "Ana", "Ap. 1", "Fiador", { itens: ["Pacto antenupcial"], imovel: [] });
    expect(so.split("\n").filter((l) => l.startsWith("- "))).toEqual(["- Pacto antenupcial"]);
    const doDono = pedidoDeDocumentos("proprietario", "Bia", "Ap. 1", "", { itens: ["Certidão de estado civil"], imovel: ["IPTU"] });
    expect(doDono).toContain("- Certidão de estado civil\n- Profissão");
    expect(doDono).toContain("Do imóvel:\n- IPTU\n- Endereço completo");
    expect(doDono).not.toContain("Matrícula atualizada");
    expect(pedidoDeDocumentos("comprador", "Duda", "Lote 2")).not.toContain("Do imóvel:");
  });
});

describe("funil de contrato de venda", () => {
  const venda = (x: Partial<Venda> = {}) => ({ comprador: pessoa("Quem compra"), valor: 100, corretorId: "c", contrato: undefined, coluna: "anunciado", ...x }) as Venda;

  it("tem o mesmo desenho do de locação, da venda fechada ao cartório", () => {
    expect(COLUNAS_PADRAO.vendas.map((c) => c.nome)).toEqual(["Anunciado", "Visitas", "Proposta"]);
    expect(COLUNAS_PADRAO.contratoVenda.map((c) => c.id)).toEqual(ETAPAS_VENDA.map((e) => e.id));
    expect(ETAPAS_VENDA.filter((e) => e.prazo).map((e) => e.nome)).toEqual(["Análise jurídica (24h)", "Minuta em confecção jurídica (24h)"]);
    expect(ETAPAS_VENDA.map((e) => e.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // a finalização aparece na assinatura, como na locação
    expect(podeFinalizar(COLUNAS_PADRAO.contratoVenda, "conferencia", []).mostra).toBe(false);
    expect(podeFinalizar(COLUNAS_PADRAO.contratoVenda, "assinatura", []).pode).toBe(true);
    expect(podeFinalizar(COLUNAS_PADRAO.contratoVenda, "cartorio", ["x"])).toEqual({ mostra: true, pode: false });
  });

  it("a venda está na pós-captação até fechar; venda antiga sem coluna é de contrato", () => {
    expect(emContrato(venda())).toBe(false);
    expect(emContrato(venda({ contrato: f }))).toBe(true);
    expect(emContrato(venda({ coluna: undefined }))).toBe(true);
    expect(emContrato(venda({ coluna: "7" }))).toBe(true);
    expect(faltaParaFechar(venda())).toEqual([]);
    expect(faltaParaFechar(venda({ comprador: pessoa(" "), valor: 0, corretorId: "" }))).toEqual(["Comprador", "Valor da venda", "Corretor"]);
  });

  it("análise e minuta da venda têm prazo pelas etapas da venda", () => {
    const t0 = new Date("2026-12-01T10:00:00.000Z").getTime();
    const c = { coluna: "minuta", entrouEm: "2026-12-01T10:00:00.000Z" };
    expect(atraso(c, 24, t0 + 26 * 36e5, ETAPAS_VENDA)).toBe(2);
    // "minuta" não é coluna do funil de locação
    expect(atraso(c, 24, t0 + 26 * 36e5)).toBeNull();
    expect(atraso({ ...c, coluna: "pagamento" }, 24, t0 + 99 * 36e5, ETAPAS_VENDA)).toBeNull();
    expect(atraso({ coluna: "minuta" }, 24, t0, ETAPAS_VENDA)).toBeNull();
  });
});

describe("captação de locação publicada no site", () => {
  it("o card com o código entre os publicados sai do quadro; os outros ficam", async () => {
    const { publicadosNoSite } = await import("./locacao");
    const cards = [
      { id: "a", codigo: "AP0123" },
      { id: "b", codigo: "ap-123" },
      { id: "c", codigo: "CA77" },
      { id: "d", codigo: "" },
      { id: "e" },
      { id: "f", codigo: "AP0123", noAr: { em: "2026-12-01T10:00:00Z", por: "Ana" } },
    ];
    expect(publicadosNoSite(cards, [{ cod: "AP123" }, { cod: "" }])).toEqual(["a", "b"]);
    expect(publicadosNoSite(cards, [])).toEqual([]);
    expect(publicadosNoSite(cards, [{ cod: "CA077" }])).toEqual(["c"]);
    expect(publicadosNoSite([{ id: "g", codigo: "1023" }], [{ cod: "1023" }, { cod: "123" }])).toEqual(["g"]);
    expect(publicadosNoSite([{ id: "h", codigo: "1023" }], [{ cod: "123" }])).toEqual([]);
  });
});
