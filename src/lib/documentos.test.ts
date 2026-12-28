import { brl } from "./formato";
import { describe, expect, it } from "vitest";
import { checklistDoCard, encerraContrato, etapasDa, faltaParaContrato, NOMES_OPERACAO, textoFicha } from "./contratacao";
import { maisDiasUteis } from "./datas";
import {
  chavesDe,
  concluirEscolha,
  documentosExigidos,
  escolherDocs,
  faltaEscolher,
  incluirExtra,
  levarParaContrato,
  novoDocumento,
  paraPedir,
  type Partes,
  resumoDocumentos,
  situacaoDocumentos,
  tirarExtra,
} from "./documentos";
import { alertasContrato, calcularRepasse, caucaoADevolver, fimAdministracao, gerarCobrancas, multaRescisoria, renovar, taxaAdm, tipoGarantia } from "./locacao";
import { REGRAS } from "./regras";
import type { Cobranca, ContratacaoLocacao, Contrato, Documento, Repasse } from "./tipos";

const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const contrato = (p: Partial<Contrato> = {}): Contrato => ({
  id: "k",
  codigo: "L1",
  imovel: "Ap 101 Teste",
  endereco: "",
  bairro: "",
  proprietario: { nome: "Dona Teste", doc: "", tel: "62999990000", email: "", pix: "chave" },
  inquilino: { nome: "Inquilino Teste", doc: "", tel: "", email: "" },
  aluguel: 3000,
  condominio: 500,
  iptuMensal: 100,
  encargosNoBoleto: false,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-01-20",
  fim: "2027-01-19",
  indice: "IPCA",
  ultimoReajuste: "2026-01-20",
  garantia: "",
  garantiaVence: "",
  seguroVence: "2027-01-20",
  imoveisDoDono: 1,
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  saida: {},
  obs: "",
  checklist: {},
  ...p,
});
const cobranca = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 3000,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});

describe("contrato de administração e taxas", () => {
  it("taxa combinada no contrato vale mais que a regra", () => {
    expect(taxaAdm(contrato(), REGRAS)).toBe(10);
    expect(taxaAdm(contrato({ taxaAdmPct: 6 }), REGRAS)).toBe(6);
    expect(taxaAdm(contrato({ taxaAdmPct: 0 }), REGRAS)).toBe(10);
  });
  it("1º aluguel é captação; o 1º depois da renovação paga a de renovação somada à de administração", () => {
    const k = renovar(contrato(), "2028-01-19", 3300, f);
    expect(k.fim).toBe("2028-01-19");
    expect(k.renovacoes?.[0].em).toBe("2027-01-20");
    const cap = calcularRepasse(cobranca({ comp: "2026-02" }), k, REGRAS, 0, "", "r");
    expect(cap.tipoTaxa).toBe("captacao");
    expect(cap.taxaPct).toBe(100);
    const ren = calcularRepasse(cobranca({ comp: "2027-02", aluguel: 3300 }), k, REGRAS, 0, "", "r");
    expect(ren.tipoTaxa).toBe("renovacao");
    expect(ren.taxaPct).toBe(60);
    expect(ren.taxa).toBe(1980);
    expect(ren.liquido).toBe(1320);
    const adm = calcularRepasse(cobranca({ comp: "2027-03", aluguel: 3300 }), k, REGRAS, 0, "", "r");
    expect(adm.tipoTaxa).toBe("adm");
    expect(adm.taxa).toBe(330);
  });
  it("encargos inclusos: a Sarto paga condomínio e IPTU e tira do repasse; a taxa incide sobre o aluguel cheio", () => {
    const k = contrato({ encargos: "inclusos", aluguel: 3600 });
    const r = calcularRepasse(cobranca({ comp: "2026-04", aluguel: 3600 }), k, REGRAS, 0, "", "r");
    expect(r.encargos).toBe(600);
    expect(r.taxa).toBe(360);
    expect(r.liquido).toBe(2640);
    // nenhuma cobrança soma encargos ao boleto
    expect(gerarCobrancas([k], [], "2026-04")[0].encargos).toBe(0);
  });
  it("contrato antigo com encargos no boleto continua somando", () => {
    expect(gerarCobrancas([contrato({ encargosNoBoleto: true })], [], "2026-04")[0].encargos).toBe(600);
  });
  it("antecipado: a 1ª cobrança vence no início e o último mês não é cobrado de novo", () => {
    const k = contrato({ pagamento: "antecipado" });
    const g = gerarCobrancas([k], [], "2026-01");
    expect(g).toHaveLength(1);
    expect(g[0].vencimento).toBe("2026-01-20");
    expect(gerarCobrancas([k], [], "2027-01")).toHaveLength(0);
    expect(calcularRepasse(cobranca({ comp: "2026-01" }), k, REGRAS, 0, "", "r").tipoTaxa).toBe("captacao");
    expect(calcularRepasse(cobranca({ comp: "2026-02" }), k, REGRAS, 0, "", "r").tipoTaxa).toBe("adm");
  });
  it("repasse em dias úteis depois do pagamento, pulando fim de semana e feriado", () => {
    // sexta 13/11/2026; 15/11 é domingo e 20/11 é feriado nacional
    expect(maisDiasUteis("2026-11-13", 5)).toBe("2026-11-23");
    const k = contrato({ repasseModo: "dias_uteis", repasseDiasUteis: 5 });
    const r = calcularRepasse(cobranca({ comp: "2026-11", pagoEm: "2026-11-13" }), k, REGRAS, 0, "", "r");
    expect(r.previsto).toBe("2026-11-23");
    // sem número no contrato, vale a regra (10)
    expect(calcularRepasse(cobranca({ comp: "2026-11", pagoEm: "2026-11-13" }), contrato({ repasseModo: "dias_uteis" }), REGRAS, 0, "", "r").previsto).toBe("2026-11-30");
  });
  it("repasse atrasado vira alerta vermelho", () => {
    const rep = { id: "r", contratoId: "k", comp: "2026-04", liquido: 2700, previsto: "2026-05-15", status: "aprovado" } as Repasse;
    const a = alertasContrato(contrato({ checklist: { documentos: f, vistoria: f, garantia: f, seguro: f, energia: f, agua: f, chaves: f } }), [], [], REGRAS, "2026-05-20", [rep]);
    expect(a[0]).toMatchObject({ tipo: "repasse", cor: "vermelho" });
    expect(alertasContrato(contrato(), [], [], REGRAS, "2026-05-20", [{ ...rep, status: "pago" }]).some((x) => x.tipo === "repasse")).toBe(false);
  });
  it("multa rescisória proporcional e a parte da Sarto (20%) volta só a dela", () => {
    const k = contrato({ inicio: "2026-01-01", fim: "2026-12-27" });
    const m = multaRescisoria(k, "2026-09-28", REGRAS);
    expect(m.faltam).toBe(90);
    expect(m.valor).toBe(1800);
    expect(m.sarto).toBe(360);
    const tres = multaRescisoria({ ...k, rescisoriaModo: "alugueis", rescisoriaValor: 3 }, "2026-09-28", REGRAS);
    expect(tres.valor).toBeCloseTo((3 * 3000 * 90) / 360, 2);
    const r = calcularRepasse(cobranca({ comp: "2026-10", extra: 1800, extraMotivo: "Multa rescisória" }), k, REGRAS, 0, "", "r");
    expect(r.rescisoriaSarto).toBe(360);
    expect(r.bruto).toBe(4440);
  });
  it("contrato de administração: renova sozinho no aniversário; sem renovação, avisa antes de vencer", () => {
    const k = contrato({ adm: { inicio: "2025-03-01" } });
    expect(fimAdministracao(k, REGRAS, "2026-05-01")).toBe("2027-03-01");
    expect(fimAdministracao(contrato(), REGRAS)).toBeNull();
    const sem = contrato({ adm: { inicio: "2026-01-01", renovaAuto: false } });
    expect(alertasContrato(sem, [], [], REGRAS, "2026-12-01").some((x) => x.tipo === "administracao")).toBe(true);
    expect(alertasContrato(k, [], [], REGRAS, "2027-02-01").some((x) => x.tipo === "administracao")).toBe(false);
  });
  it("administração com prazo indeterminado não vence nem avisa, mesmo com vigência antiga preenchida", () => {
    const adm = { inicio: "2026-01-01", meses: 12, renovaAuto: false };
    const k = contrato({ adm: { ...adm, prazo: "indeterminado" } });
    expect(fimAdministracao(k, REGRAS, "2026-12-01")).toBeNull();
    expect(alertasContrato(k, [], [], REGRAS, "2026-12-01").some((x) => x.tipo === "administracao")).toBe(false);
    expect(fimAdministracao(contrato({ adm: { ...adm, prazo: "determinado" } }), REGRAS, "2026-12-01")).toBe("2027-01-01");
  });
  it("garantia: tipo pelo texto antigo; caução é do inquilino e fica a devolver", () => {
    expect(tipoGarantia({ garantia: "Seguro fiança Loft" })).toBe("seguro_fianca");
    expect(tipoGarantia({ garantia: "CredAluga" })).toBe("fianca_empresa");
    expect(tipoGarantia({ garantia: "Caução de 2 aluguéis" })).toBe("caucao");
    expect(tipoGarantia({ garantia: "" })).toBeUndefined();
    expect(caucaoADevolver(contrato({ garantiaTipo: "caucao", garantiaValor: 6000 }))).toBe(6000);
    expect(caucaoADevolver(contrato({ garantiaTipo: "caucao", garantiaValor: 6000, status: "encerrado" }))).toBe(0);
  });
});

describe("documentos no painel", () => {
  const partes = (k: Contrato): Partes => ({ ...k, contratoId: k.id });
  const doc = (x: Partial<Documento>): Documento => ({
    id: "d",
    tipo: "identidade",
    nome: "RG",
    arquivo: { chave: "nuvem:documentos/abc123.pdf", nome: "rg.pdf", ...f },
    pessoas: [],
    criadoEm: "2026-12-01",
    ...x,
  });

  it("a lista muda com o caso: PJ, fiador, mobiliado e outra administradora", () => {
    const pf = documentosExigidos(partes(contrato()));
    expect(pf.some((i) => i.id === "inquilino:imposto_renda")).toBe(true);
    expect(pf.some((i) => i.id === "imovel:moveis")).toBe(false);
    // talões de água e energia do imóvel, mandados pelo proprietário, em todo contrato
    expect(pf.filter((i) => i.id === "imovel:talao_agua" || i.id === "imovel:talao_energia")).toHaveLength(2);
    const pj = documentosExigidos(partes(contrato({ inquilino: { nome: "Empresa", doc: "11222333000181", tel: "", email: "" } })));
    expect(pj.some((i) => i.id === "inquilino:cartao_cnpj")).toBe(true);
    expect(pj.some((i) => i.id === "inquilino:imposto_renda")).toBe(false);
    const fiador = documentosExigidos(partes(contrato({ garantiaTipo: "fiador", mobiliado: true, adm: { anterior: "Outra" } })));
    expect(fiador.some((i) => i.id === "fiador:matricula_fiador")).toBe(true);
    expect(fiador.some((i) => i.id === "imovel:moveis")).toBe(true);
    expect(fiador.some((i) => i.id === "imovel:aditivo_adm")).toBe(true);
    expect(documentosExigidos(partes(contrato({ garantia: "Seguro fiança" }))).some((i) => i.id === "fiador:apolice_fianca")).toBe(true);
  });

  it("a relação de móveis vem com semimobiliado e 100% mobiliado, não sem mobília", () => {
    const moveis = (x: Partial<Contrato>) => documentosExigidos(partes(contrato(x))).some((i) => i.id === "imovel:moveis");
    expect([moveis({ mobilia: "sem" }), moveis({ mobilia: "semi" }), moveis({ mobilia: "total" })]).toEqual([false, true, true]);
    // a escolha vale mais que o "mobiliado" do contrato antigo
    expect(moveis({ mobilia: "sem", mobiliado: true })).toBe(false);
  });

  it("com os móveis escritos, o papel deixa de ser cobrado, menos no contrato antigo, sem escolha de documentos", () => {
    const opcional = (x: Partial<Contrato>, contratoId?: string) =>
      !!documentosExigidos({ ...partes(contrato({ mobilia: "total", moveis: "Sofá e geladeira", ...x })), contratoId }).find((i) => i.id === "imovel:moveis")?.opcional;
    const feita = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
    expect(opcional({}, undefined)).toBe(true);
    expect(opcional({ docsSelecao: { feita } }, "k1")).toBe(true);
    expect(opcional({}, "k1")).toBe(false);
    expect(opcional({ moveis: "  " }, undefined)).toBe(false);
  });

  it("proprietário com procurador: a procuração e o documento do procurador entram; o contato pode ser só um e-mail a mais", () => {
    const ids = (x: Partial<Contrato>) => documentosExigidos(partes(contrato(x))).map((i) => i.id);
    expect(ids({})).not.toContain("proprietario:procuracao_procurador");
    const dono = { nome: "Dona Teste", doc: "", tel: "", email: "", pix: "", outrosPix: ["outra-chave"], outrosEmails: ["dona@exemplo.com"] };
    const procurador = { nome: "Procuradora Teste", doc: "", tel: "", email: "" };
    expect(ids({ proprietario: { ...dono, temProcurador: true, procurador } })).toEqual(
      expect.arrayContaining(["proprietario:procuracao_procurador", "proprietario:identidade_procurador"]),
    );
    // marcado e desmarcado depois: some da lista
    expect(ids({ proprietario: { ...dono, temProcurador: false, procurador } })).not.toContain("proprietario:procuracao_procurador");
    const s = situacaoDocumentos(partes(contrato({ proprietario: dono })), []);
    expect(s.filter((x) => x.item.id === "proprietario:contato" || x.item.id === "proprietario:pix").map((x) => x.estado)).toEqual(["ok", "ok"]);
  });

  it("o RG do proprietário serve para todos os contratos dele; o do inquilino não conta como do dono", () => {
    const k = contrato();
    const p = partes(k);
    const rgDono = novoDocumento({ tipo: "identidade", nome: "RG", dono: "proprietario" }, p, doc({}).arquivo, "d1");
    const outro = partes(contrato({ id: "k2", imovel: "Casa 2" }));
    const s = situacaoDocumentos(outro, [rgDono]);
    expect(s.find((x) => x.item.id === "proprietario:identidade")?.estado).toBe("ok");
    expect(s.find((x) => x.item.id === "inquilino:identidade")?.estado).toBe("falta");
    // o CPF chega depois: a chave pelo nome segura o documento
    const comCpf = partes(contrato({ id: "k3", proprietario: { ...k.proprietario, doc: "52998224725" } }));
    expect(situacaoDocumentos(comCpf, [rgDono]).find((x) => x.item.id === "proprietario:identidade")?.estado).toBe("ok");
    expect(chavesDe({ nome: "Dona Teste", doc: "52998224725" })).toEqual(["doc:52998224725", "nome:dona teste"]);
  });

  it("matrícula e contrato de administração são do imóvel e valem na próxima locação dele", () => {
    const p = partes(contrato());
    const mat = novoDocumento({ tipo: "matricula", nome: "Matrícula", dono: "imovel" }, p, doc({}).arquivo, "d2");
    const proxima = partes(contrato({ id: "k9", inquilino: { nome: "Outro", doc: "", tel: "", email: "" } }));
    expect(situacaoDocumentos(proxima, [mat]).find((x) => x.item.id === "imovel:matricula")?.estado).toBe("ok");
    const assinado = novoDocumento({ tipo: "contrato_locacao", nome: "Contrato", dono: "contrato" }, p, doc({}).arquivo, "d3");
    expect(situacaoDocumentos(proxima, [assinado]).find((x) => x.item.id === "contrato:contrato_locacao")?.estado).toBe("falta");
  });

  it("ok, vencido, dispensado, opcional e dado preenchido; o resumo conta o que falta", () => {
    const k = contrato({ docsDispensados: { "imovel:endereco_imovel": f } });
    const res = doc({ tipo: "residencia", pessoas: chavesDe(k.inquilino), validade: "2026-11-30" });
    const s = situacaoDocumentos(partes(k), [res], "2026-12-04");
    const e = (id: string) => s.find((x) => x.item.id === id)?.estado;
    expect(e("inquilino:residencia")).toBe("vencido");
    expect(e("imovel:endereco_imovel")).toBe("dispensado");
    expect(e("inquilino:estado_civil")).toBe("opcional");
    expect(e("proprietario:contato")).toBe("ok");
    expect(e("proprietario:pix")).toBe("ok");
    expect(e("inquilino:contato")).toBe("falta");
    const r = resumoDocumentos(s);
    expect(r.ok).toBe(2);
    expect(r.faltam).toBe(r.total - 2);
    expect(r.nomes).toContain("Comprovante de residência atualizado");
  });

  it("a escolha tira e põe documentos: o que saiu não conta, o se aplicável pedido passa a contar", () => {
    const k = contrato({ docsSelecao: {} });
    const antes = documentosExigidos(partes(k));
    const item = (id: string) => antes.find((i) => i.id === id) as (typeof antes)[number];
    const total = resumoDocumentos(situacaoDocumentos(partes(k), [])).total;
    let e = escolherDocs(k, [item("imovel:iptu"), item("inquilino:imposto_renda")], false, f);
    e = escolherDocs(e, [item("inquilino:estado_civil")], true, f);
    const s = situacaoDocumentos({ ...partes(k), ...e }, []);
    const estado = (id: string) => s.find((x) => x.item.id === id)?.estado;
    expect([estado("imovel:iptu"), estado("inquilino:imposto_renda"), estado("inquilino:estado_civil")]).toEqual(["dispensado", "dispensado", "falta"]);
    expect(resumoDocumentos(s).total).toBe(total - 1);
    expect(e.docsDispensados?.["imovel:iptu"]).toEqual(f);
    // voltar atrás devolve cada um ao lugar
    e = escolherDocs(e, [item("imovel:iptu")], true, f);
    e = escolherDocs(e, [item("inquilino:estado_civil")], false, f);
    const v = situacaoDocumentos({ ...partes(k), ...e }, []);
    expect(v.find((x) => x.item.id === "imovel:iptu")?.estado).toBe("falta");
    expect(v.find((x) => x.item.id === "inquilino:estado_civil")?.estado).toBe("dispensado");
    // o contrato recebido não muda: a escolha é um valor novo
    expect(k.docsDispensados).toBeUndefined();
  });

  it("só o contrato novo espera a escolha; o que já estava no painel segue com a lista inteira", () => {
    expect(faltaEscolher(contrato())).toBe(false);
    expect(faltaEscolher(contrato({ docsSelecao: {} }))).toBe(true);
    // dispensar um item, ou voltar atrás, não põe o contrato antigo na fila da escolha
    const antigo = escolherDocs(contrato(), [{ id: "imovel:iptu" }], false, f);
    expect(faltaEscolher(antigo)).toBe(false);
    expect(faltaEscolher(escolherDocs(antigo, [{ id: "imovel:iptu" }], true, f))).toBe(false);
    const e = concluirEscolha(escolherDocs(contrato({ docsSelecao: {} }), [{ id: "imovel:iptu" }], false, f), f);
    expect(faltaEscolher(e)).toBe(false);
    expect(e.docsSelecao?.feita).toEqual(f);
    expect(e.docsDispensados?.["imovel:iptu"]).toEqual(f);
    // o documento que já chegou continua ok mesmo fora da escolha
    const iptu = novoDocumento({ tipo: "iptu", nome: "IPTU", dono: "imovel" }, partes(contrato()), doc({}).arquivo, "d9");
    expect(situacaoDocumentos({ ...partes(contrato()), ...e }, [iptu]).find((x) => x.item.id === "imovel:iptu")?.estado).toBe("ok");
  });

  it("documento só deste contrato entra na lista, recebe o arquivo e sai sem apagar nada", () => {
    const e = incluirExtra(contrato({ docsSelecao: {} }), { id: "x1", nome: "Pacto antenupcial", dono: "inquilino" });
    const p = { ...partes(contrato()), ...e };
    const achado = situacaoDocumentos(p, []).find((x) => x.item.nome === "Pacto antenupcial");
    expect(achado).toMatchObject({ estado: "falta", item: { id: "inquilino:extra:x1", dono: "inquilino" } });
    const arquivo = novoDocumento({ tipo: achado?.item.tipo ?? "", nome: "Pacto antenupcial", dono: "inquilino" }, p, doc({}).arquivo, "d5");
    expect(situacaoDocumentos(p, [arquivo]).find((x) => x.item.id === "inquilino:extra:x1")?.estado).toBe("ok");
    const sem = tirarExtra(e, "x1");
    expect(documentosExigidos({ ...p, ...sem }).some((i) => i.id === "inquilino:extra:x1")).toBe(false);
  });

  it("o pedido ao cliente leva só o que foi escolhido, falta e é ele quem entrega", () => {
    const k = contrato({ garantiaTipo: "fiador", fiador: { nome: "Fiadora Teste", doc: "", tel: "", email: "" }, docsSelecao: {} });
    const tira = documentosExigidos(partes(k)).filter((i) => i.id === "inquilino:imposto_renda" || i.id === "imovel:matricula");
    const p = { ...partes(k), ...escolherDocs(k, tira, false, f) };
    const rg = novoDocumento({ tipo: "identidade", nome: "RG", dono: "inquilino" }, p, doc({}).arquivo, "d1");
    const inq = paraPedir("inquilino", p, [rg]);
    expect(inq.itens).toContain("Comprovante de residência atualizado");
    expect(inq.itens).toContain("Do fiador: Matrícula de um imóvel quitado do fiador");
    expect(inq.itens).not.toContain("Documento com foto (CNH, ou RG e CPF)");
    expect(inq.itens.some((i) => /imposto de renda/.test(i))).toBe(false);
    expect(inq.imovel).toEqual([]);
    const dono = paraPedir("proprietario", p, [rg]);
    expect(dono.imovel).toEqual(["IPTU", "Comprovante de endereço do imóvel", "Talão de água", "Talão de energia", "Guia de condomínio"]);
    expect(dono.itens).toContain("Documento com foto (CNH, ou RG e CPF)");
    // na caução, o comprovante é do inquilino, não de um fiador
    expect(paraPedir("inquilino", partes(contrato({ garantiaTipo: "caucao" })), []).itens).toContain("Comprovante do depósito da caução");
    expect(paraPedir("inquilino", partes(contrato({ garantiaTipo: "seguro_fianca" })), []).itens.some((i) => /pólice/.test(i))).toBe(false);
  });

  it("a guia de condomínio é cobrada do imóvel com condomínio, ou quando alguém a pede", () => {
    const estado = (k: Contrato) => situacaoDocumentos(partes(k), []).find((x) => x.item.id === "imovel:guia_condominio")?.estado;
    expect(estado(contrato({ condominio: 450 }))).toBe("falta");
    expect(estado(contrato({ condominio: 0 }))).toBe("opcional");
    expect(estado(contrato({ condominio: 0, docsSelecao: { pedidos: ["imovel:guia_condominio"] } }))).toBe("falta");
  });

  it("análise de crédito e resumo da negociação têm lugar, mas não são cobrados nem vão no pedido ao cliente", () => {
    const k = contrato({
      garantiaTipo: "fiador",
      fiador: { nome: "Fiadora Teste", doc: "", tel: "", email: "" },
      outrosFiadores: [{ id: "of", nome: "Outro Fiador", doc: "", tel: "", email: "" }],
    });
    const ids = ["inquilino:analise_credito", "fiador:analise_credito", "outro_fiador:of:analise_credito", "contrato:resumo_negociacao"];
    const lista = situacaoDocumentos(partes(k), []);
    expect(ids.map((id) => lista.find((x) => x.item.id === id)?.estado)).toEqual(ids.map(() => "opcional"));
    expect(lista.find((x) => x.item.id === "outro_fiador:of:analise_credito")?.item.nome).toBe("Análise de crédito de Outro Fiador");
    // quem faz é a Sarto: a escolha do que obter não mostra, e com ela feita o lugar continua
    expect(
      lista
        .filter((x) => x.item.daSarto)
        .map((x) => x.item.id)
        .sort(),
    ).toEqual([...ids].sort());
    expect(paraPedir("inquilino", partes(k), []).itens.some((i) => /crédito|Resumo/.test(i))).toBe(false);
  });

  it("anexo antigo do checklist do contrato conta como documento", () => {
    const k = contrato({ anexos: { vistoria: { chave: "nuvem:contratos/abc123.pdf", nome: "laudo.pdf", ...f } } });
    expect(situacaoDocumentos(partes(k), []).find((x) => x.item.id === "contrato:vistoria_entrada")?.estado).toBe("ok");
  });

  it("saída pede aviso, vistoria, distrato e devolução das chaves", () => {
    expect(documentosExigidos(partes(contrato())).some((i) => i.dono === "saida")).toBe(false);
    expect(documentosExigidos(partes(contrato({ status: "encerrando" }))).filter((i) => i.dono === "saida")).toHaveLength(4);
  });

  it("ao virar contrato, os documentos do card passam a apontar para ele", () => {
    const d = [doc({ id: "a", contratacaoId: "c1" }), doc({ id: "b", contratacaoId: "c2" })];
    expect(levarParaContrato(d, "c1", "k").map((x) => [x.id, x.contratoId])).toEqual([["a", "k"]]);
  });
});

describe("funil de contrato por operação e ficha-resumo", () => {
  const card = (x: Partial<ContratacaoLocacao> = {}): ContratacaoLocacao => ({
    id: "c1",
    imovel: "Casa teste",
    bairro: "",
    codigo: "",
    proprietario: { nome: "Dono", doc: "", tel: "", email: "" },
    inquilino: { nome: "Inquilino", doc: "", tel: "", email: "" },
    aluguel: 2000,
    garantia: "",
    coluna: "proposta",
    entrouEm: "2026-12-01T10:00:00.000Z",
    checklist: {},
    drive: "",
    pareceres: [],
    obs: "",
    criadoEm: "2026-12-01",
    ...x,
  });
  it("renovação, aditivo e distrato pulam documentação e vistoria de entrada", () => {
    expect(etapasDa("renovacao").map((e) => e.id)).toEqual(["proposta", "confeccao", "conferencia", "assinatura", "garantia"]);
    expect(etapasDa("distrato").some((e) => e.id === "documentacao")).toBe(false);
    const falta = faltaParaContrato(card({ operacao: "renovacao" }));
    expect(falta).toContain("Contrato que vai mudar");
    expect(falta).toContain("Novo fim do contrato");
    expect(falta.some((x) => x.includes("Inquilino: documento"))).toBe(false);
  });
  it("cancelamento de contrato segue o distrato: pede a data de saída, vistoria e chaves", () => {
    expect(NOMES_OPERACAO.cancelamento).toBe("Cancelamento de contrato");
    expect(etapasDa("cancelamento").map((e) => e.id)).toEqual(etapasDa("distrato").map((e) => e.id));
    expect(encerraContrato("cancelamento")).toBe(true);
    expect(encerraContrato("distrato")).toBe(true);
    expect(encerraContrato("aditivo")).toBe(false);
    expect(encerraContrato()).toBe(false);
    const falta = faltaParaContrato(card({ operacao: "cancelamento", contratoId: "k1" }));
    expect(falta).toContain("Data de saída");
    expect(faltaParaContrato(card({ operacao: "cancelamento", contratoId: "k1", ficha: { saidaEm: "2027-01-10" } }))).not.toContain("Data de saída");
    expect(faltaParaContrato(card({ operacao: "aditivo", contratoId: "k1" }))).not.toContain("Data de saída");
    const t = textoFicha(card({ operacao: "cancelamento", ficha: { saidaEm: "2027-01-10" } }));
    expect(t).toContain("FICHA-RESUMO DA LOCAÇÃO: CANCELAMENTO DE CONTRATO");
    expect(t).toContain("Saída combinada em: 10/01/2027");
  });
  it("documentos completos no painel marcam a etapa do Drive sem link", () => {
    expect(checklistDoCard(card()).drive).toBeUndefined();
    expect(checklistDoCard(card(), f).drive).toEqual(f);
  });
  it("a ficha mostra o que falta combinar", () => {
    const t = textoFicha(card({ ficha: { garantiaTipo: "caucao", garantiaValor: 4000, mobiliado: true, pagamento: "antecipado" } }));
    expect(t).toContain("FICHA-RESUMO DA LOCAÇÃO: NOVA LOCAÇÃO");
    expect(t).toContain("Caução em dinheiro");
    expect(t).toContain("antecipado (1º aluguel na assinatura)");
    expect(t).toContain("Móveis: a combinar");
    expect(t).toContain("Ocupantes autorizados: a combinar");
    expect(t).toContain("Reajuste anual pelo IPCA");
    expect(t).not.toContain("Condições especiais");
  });
  it("a ficha diz o prazo da administração quando ele foi escolhido; na intermediação não há administração", () => {
    expect(textoFicha(card())).not.toContain("Contrato de administração");
    expect(textoFicha(card({ ficha: { admPrazo: "indeterminado" } }))).toContain("Contrato de administração: prazo indeterminado");
    expect(textoFicha(card({ ficha: { admPrazo: "determinado" } }))).toContain("Contrato de administração: com prazo");
    expect(textoFicha(card({ operacao: "intermediacao", ficha: { admPrazo: "indeterminado" } }))).not.toContain("prazo indeterminado");
  });
  it("escalonado sem valor trava a ativação do card", () => {
    const sem = card({ ficha: { faixas: [{ aPartirDoMes: 13, aluguel: 0 }] } });
    expect(faltaParaContrato(sem)).toContain("Valor do aluguel a partir do nº 13");
    expect(faltaParaContrato({ ...sem, ficha: { faixas: [{ aPartirDoMes: 13, aluguel: 2200 }] } }).some((x) => /nº 13/.test(x))).toBe(false);
  });
  it("a ficha leva as condições especiais do contrato atípico", () => {
    const t = textoFicha(card({ ficha: { indice: "IGP-M", carencia: [2], faixas: [{ aPartirDoMes: 13, aluguel: 1200 }] } }));
    expect(t).toContain("Reajuste anual pelo IGP-M");
    expect(t).toContain(`Condições especiais:
- Carência: aluguel nº 2
- Aluguel escalonado: a partir do nº 13, ${brl(1200)}`);
    expect(t).toContain(`Aluguel: ${brl(2000)} no começo (escalonado: os outros valores estão em Condições especiais)`);
    // fora da locação nova (renovação, aditivo, distrato), as condições não entram
    expect(textoFicha(card({ operacao: "aditivo", ficha: { carencia: [2] } }))).not.toContain("Condições especiais");
  });
});
