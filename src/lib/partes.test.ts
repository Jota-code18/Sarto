import { describe, expect, it } from "vitest";
import { assinantesDoAcordo, camposDaNotificacao, camposDoAcordo, faltaAssinante, faltaNoTexto } from "./acordo";
import { assinantesDoCard } from "./assinaturas";
import { bate, buscarTudo, dosOutros } from "./busca";
import { faltaParaContrato, textoFicha } from "./contratacao";
import { liminar, novoDespejo } from "./despejo";
import { documentosExigidos, novoDocumento, paraPedir, type Partes, situacaoDocumentos } from "./documentos";
import { textoCoproprietarios } from "./donos";
import { guardarCertidao, partesDoDossie, quemTemCertidao } from "./dossieLocacao";
import { avisoDaGarantia } from "./encargos";
import { camposDoContrato, camposVazios, nomeCampo } from "./juridico";
import { MODELOS_PROVISORIOS } from "./modelos";
import { camposDaPessoa, faltaNaQualificacao, faltaNasOutrasPartes, fiadoresDe, pessoaPorExtenso, qualificacaoDe, resumoQualificacao } from "./partes";
import { juntarPessoas } from "./pessoas";
import { REGRAS } from "./regras";
import type { ContratacaoLocacao, Contrato, Dados, Documento, Dossie, Pessoa } from "./tipos";

// pessoas, documentos e endereços inventados
const pessoa = (nome: string, p: Partial<Pessoa> = {}): Pessoa => ({ nome, doc: "", tel: "", email: "", ...p });
const outro = (id: string, nome: string, p: Partial<Pessoa> = {}) => ({ id, ...pessoa(nome, p) });
const QUALIFICADA = { rg: "123 SSP/GO", nacionalidade: "brasileira", estadoCivil: "casado(a)", profissao: "professora", endereco: "Rua Um, 10, Centro, Anápolis/GO" };
const TEXTO = "brasileira, casado(a), professora, RG nº 123 SSP/GO, residente em Rua Um, 10, Centro, Anápolis/GO";
const CPF = "11144477735";
const CNPJ = "11222333000181";

const contrato = (p: Partial<Contrato> = {}) =>
  ({
    id: "k1",
    codigo: "L001",
    imovel: "Casa de teste",
    endereco: "Rua Um, 10",
    bairro: "Centro",
    proprietario: pessoa("Rui Dono", { doc: CPF }),
    inquilino: pessoa("Lia Teste", { doc: "12345678909", email: "lia@exemplo.com" }),
    aluguel: 2000,
    condominio: 0,
    iptuMensal: 0,
    diaVencimento: 10,
    inicio: "2026-12-01",
    fim: "2029-06-01",
    indice: "IPCA",
    garantia: "",
    garantiaTipo: "fiador",
    multaPct: 10,
    jurosMes: 1,
    status: "ativo",
    checklist: {},
    saida: {},
    obs: "",
    ...p,
  }) as Contrato;
const cheio = contrato({
  outrosInquilinos: [outro("i2", "Bia Junto", { doc: CPF, email: "bia@exemplo.com" })],
  fiador: pessoa("Ivo Fiador", { doc: CPF, email: "ivo@exemplo.com" }),
  outrosFiadores: [outro("f2", "Eva Fiadora", { email: "eva@exemplo.com" })],
});
const corpo = (id: string) => MODELOS_PROVISORIOS.find((m) => m.id === id)?.corpo ?? "";

describe("qualificação", () => {
  it("completa sai na ordem do contrato, sem nome nem CPF, que o modelo já traz", () => {
    expect(qualificacaoDe(pessoa("Ana", QUALIFICADA))).toBe(TEXTO);
    expect(pessoaPorExtenso(pessoa(" Ana ", { ...QUALIFICADA, doc: CPF }))).toBe(`Ana, ${TEXTO}, CPF 111.444.777-35`);
  });
  it.each(["rg", "nacionalidade", "estadoCivil", "profissao", "endereco"] as const)("sem %s fica vazia, para a minuta não ser liberada pela metade", (k) => {
    const p = pessoa("Ana", { ...QUALIFICADA, [k]: "  " });
    expect(qualificacaoDe(p)).toBe("");
    expect(faltaNaQualificacao(p)).toHaveLength(1);
    expect(pessoaPorExtenso(p)).toBe("Ana");
  });
  it("empresa só pede a sede", () => {
    const e = pessoa("Firma Exemplo", { doc: CNPJ });
    expect(faltaNaQualificacao(e)).toEqual(["endereço da sede"]);
    expect(resumoQualificacao(e)).toBe("a informar: endereço da sede");
    expect(qualificacaoDe({ ...e, ...QUALIFICADA })).toBe("pessoa jurídica de direito privado, com sede em Rua Um, 10, Centro, Anápolis/GO");
  });
  it("empresa por extenso sai com o CNPJ", () => {
    expect(pessoaPorExtenso(pessoa("Firma Exemplo", { doc: CNPJ }))).toBe("Firma Exemplo, CNPJ 11.222.333/0001-81");
  });
  it("cada item vai para o campo da pessoa certa, e sem pessoa fica vazio", () => {
    expect(camposDaPessoa("fiador", pessoa("Ana", { ...QUALIFICADA, doc: CPF }))).toEqual({
      fiador_nome: "Ana",
      fiador_doc: "111.444.777-35",
      fiador_qualificacao: TEXTO,
      fiador_rg: "123 SSP/GO",
      fiador_nacionalidade: "brasileira",
      fiador_estado_civil: "casado(a)",
      fiador_profissao: "professora",
      fiador_endereco: "Rua Um, 10, Centro, Anápolis/GO",
    });
    expect(new Set(Object.values(camposDaPessoa("fiador", undefined)))).toEqual(new Set([""]));
  });
  it("a ficha mostra o que há e o que falta", () => {
    expect(resumoQualificacao(pessoa("Ana", { nacionalidade: "brasileira", rg: "123" }))).toBe("brasileira, RG nº 123; a informar: estado civil, profissão e endereço");
    expect(resumoQualificacao(pessoa("Ana", QUALIFICADA))).toBe(TEXTO);
    expect(resumoQualificacao(undefined)).toBe("a informar: nacionalidade, estado civil, profissão, RG e endereço");
  });
  it("o coproprietário entra qualificado no texto", () => {
    expect(textoCoproprietarios({ coproprietarios: [{ ...outro("c", "Ana", { ...QUALIFICADA, doc: CPF }), parte: 50 }] })).toBe(`Ana, ${TEXTO}, CPF 111.444.777-35 (50%)`);
  });
});

describe("quem garante o contrato", () => {
  it("o principal vem primeiro, e o bloco vazio não conta", () => {
    expect(fiadoresDe({ ...cheio, outrosFiadores: [...(cheio.outrosFiadores ?? []), outro("f3", " ")] }).map((p) => p.nome)).toEqual(["Ivo Fiador", "Eva Fiadora"]);
    expect(fiadoresDe({})).toEqual([]);
  });
  it("trocada a garantia, o fiador digitado antes não assina nem entra na minuta", () => {
    const k = { ...cheio, garantiaTipo: "caucao" as const };
    expect(fiadoresDe(k)).toEqual([]);
    expect(assinantesDoCard({ ...k, ficha: k }).map((a) => a.papel)).toEqual(["proprietario", "inquilino", "inquilino"]);
    expect(camposDoContrato(k, 10, corpo("mod_locacao")).fiadores).toBe("");
    // contrato antigo, sem o tipo: o fiador do cadastro vale
    expect(fiadoresDe({ ...cheio, garantiaTipo: undefined })).toHaveLength(2);
  });
  it("sem nome não salva, e o fiador escondido não trava", () => {
    const vazios = { outrosInquilinos: [outro("a", " ")], outrosFiadores: [outro("b", " ")] };
    expect(faltaNasOutrasPartes(vazios)).toEqual(["nome do outro inquilino", "nome do outro fiador"]);
    expect(faltaNasOutrasPartes({ ...vazios, garantiaTipo: "caucao" })).toEqual(["nome do outro inquilino"]);
    expect(faltaNasOutrasPartes(cheio)).toEqual([]);
    expect(faltaNasOutrasPartes({})).toEqual([]);
  });
  it("o aviso da garantia nomeia todos", () => {
    expect(avisoDaGarantia(cheio, "fiador", 40, REGRAS).texto).toBe("Hora de avisar os fiadores (Ivo Fiador e Eva Fiadora): 40 dias de atraso.");
    expect(avisoDaGarantia(contrato(), "fiador", 40, REGRAS).texto).toBe("Hora de avisar o fiador: 40 dias de atraso.");
  });
});

describe("a minuta do contrato", () => {
  it("a qualificação completa preenche o campo; pela metade, ele espera", () => {
    const k = contrato({ proprietario: pessoa("Rui Dono", QUALIFICADA), inquilino: pessoa("Lia Teste", { ...QUALIFICADA, rg: "" }) });
    const c = camposDoContrato(k, 10, corpo("mod_locacao"));
    expect(c.locador_qualificacao).toBe(TEXTO);
    expect(c.locatario_profissao).toBe("professora");
    expect(camposVazios(corpo("mod_locacao"), c)).toContain("locatario_qualificacao");
    expect(camposVazios(corpo("mod_locacao"), c)).not.toContain("locador_qualificacao");
  });
  it("sem campo próprio no modelo, o resto vai para as condições especiais", () => {
    const k = contrato({
      ...cheio,
      proprietario: { ...pessoa("Rui Dono"), temProcurador: true, procurador: pessoa("Rita Procuradora", { doc: CPF }) },
      matricula: "9.999",
      cartorio: "Registro de Imóveis de Teste",
      finalidade: "comercial",
    });
    expect(camposDoContrato(k, 10, corpo("mod_locacao")).condicoes).toBe(
      "O locador é representado neste contrato por procurador: Rita Procuradora, CPF 111.444.777-35. " +
        "Também são locatários, respondem solidariamente e assinam este contrato: Bia Junto, CPF 111.444.777-35. " +
        "Fiadores, que respondem com o locatário e assinam este contrato: Ivo Fiador, CPF 111.444.777-35; Eva Fiadora. " +
        "Finalidade da locação: comercial. Matrícula do imóvel: 9.999, Registro de Imóveis de Teste.",
    );
    // o contrato de administração é com o proprietário: inquilino, fiador e finalidade ficam fora
    expect(camposDoContrato(k, 10, corpo("mod_adm")).condicoes).toBe(
      "O locador é representado neste contrato por procurador: Rita Procuradora, CPF 111.444.777-35. Matrícula do imóvel: 9.999, Registro de Imóveis de Teste.",
    );
  });
  it("com campo próprio, não repete", () => {
    const k = contrato({ ...cheio, matricula: "9.999", finalidade: "residencial" });
    const c = camposDoContrato(k, 10, "{{aluguel}} {{outros_locatarios}} {{fiadores}} {{finalidade}} {{imovel_matricula}} {{condicoes}}");
    expect(c).toMatchObject({
      outros_locatarios: "Bia Junto, CPF 111.444.777-35",
      fiadores: "Ivo Fiador, CPF 111.444.777-35; Eva Fiadora",
      finalidade: "residencial",
      imovel_matricula: "9.999",
    });
    expect(c.condicoes).toBeUndefined();
    // o modelo que nomeia o fiador principal só precisa dos outros
    expect(camposDoContrato(cheio, 10, "{{aluguel}} {{outros_locatarios}} {{fiador_nome}}").condicoes).toBe(
      "Fiadores, que respondem com o locatário e assinam este contrato: Eva Fiadora.",
    );
    // sem matrícula, o cartório sozinho não diz nada
    expect(camposDoContrato(contrato({ cartorio: "Registro de Imóveis de Teste" }), 10, corpo("mod_adm")).condicoes).toBeUndefined();
  });
  it("os campos têm nome para quem revisa", () => {
    expect(["fiador_rg", "locador_estado_civil", "locatario_endereco", "outros_locatarios", "outra_coisa"].map(nomeCampo)).toEqual([
      "RG do fiador",
      "Estado civil do locador",
      "Endereço do locatário",
      "Outros locatários",
      "outra coisa",
    ]);
  });
});

const card = (p: Partial<ContratacaoLocacao> = {}) =>
  ({
    id: "c1",
    imovel: "Casa de teste",
    bairro: "",
    codigo: "",
    proprietario: pessoa("Rui Dono", QUALIFICADA),
    inquilino: pessoa("Lia Teste"),
    outrosInquilinos: [outro("i2", "Bia Junto")],
    aluguel: 2000,
    garantia: "",
    coluna: "proposta",
    entrouEm: "",
    checklist: {},
    drive: "",
    pareceres: [],
    ficha: { garantiaTipo: "fiador", fiador: pessoa("Ivo Fiador"), outrosFiadores: [outro("f2", "Eva Fiadora")], matricula: "9.999", cartorio: "Registro de Teste" },
    obs: "",
    criadoEm: "2026-12-01",
    ...p,
  }) as ContratacaoLocacao;

describe("a ficha do funil", () => {
  it("leva a matrícula, todas as partes e o que falta de cada uma", () => {
    const t = textoFicha(card());
    expect(t).toContain("Matrícula: 9.999, Registro de Teste");
    expect(t).toContain(`Proprietário: Rui Dono\n  Qualificação: ${TEXTO}`);
    expect(t).toContain("Outro inquilino (aluga e assina junto): Bia Junto\n  Qualificação: a informar: nacionalidade");
    expect(t).toContain("Outro fiador (assina junto): Eva Fiadora");
    expect(textoFicha(card({ ficha: {} }))).toContain("Matrícula: a informar");
    // na renovação a qualificação já está no contrato
    expect(textoFicha(card({ operacao: "renovacao" }))).not.toContain("Qualificação");
  });
  it("não vira contrato com alguém sem nome", () => {
    expect(faltaParaContrato(card({ outrosInquilinos: [outro("i2", "")] }))).toContain("Nome do outro inquilino");
    expect(faltaParaContrato(card({ ficha: { garantiaTipo: "fiador", outrosFiadores: [outro("f2", "")] } }))).toContain("Nome do outro fiador");
    expect(faltaParaContrato(card()).some((x) => x.startsWith("Nome"))).toBe(false);
  });
  it("coproprietário e procurador também vão qualificados para a ficha", () => {
    const t = textoFicha(
      card({
        proprietario: { ...pessoa("Rui Dono"), temProcurador: true, procurador: pessoa("Rita Procuradora", QUALIFICADA) },
        coproprietarios: [{ ...outro("c", "Ana Sócia", QUALIFICADA), parte: 50 }],
      }),
    );
    expect(t).toContain(`Procurador do proprietário (assina por ele): Rita Procuradora\n  Qualificação: ${TEXTO}`);
    expect(t).toContain(`Coproprietário (assina junto): Ana Sócia, 50% do repasse\n  Qualificação: ${TEXTO}`);
    // sem fiador ainda, a linha existe e não inventa qualificação
    expect(textoFicha(card({ ficha: { garantiaTipo: "fiador" } }))).toMatch(/\nFiador: [^\n]+\n(?! {2}Qualificação)/);
  });
  it("todos assinam", () => {
    expect(assinantesDoCard(card()).map((a) => [a.papel, a.nome])).toEqual([
      ["proprietario", "Rui Dono"],
      ["inquilino", "Lia Teste"],
      ["inquilino", "Bia Junto"],
      ["fiador", "Ivo Fiador"],
      ["fiador", "Eva Fiadora"],
    ]);
  });
});

describe("documentos e certidões de cada um", () => {
  const p: Partes = { ...cheio, contratoId: "k1" };
  it("quem aluga ou garante junto entrega o mesmo que o principal, com o nome no item", () => {
    const itens = documentosExigidos(p);
    const de = (dono: string) => itens.filter((x) => x.dono === dono);
    expect(de("outro_inquilino").map((x) => x.tipo)).toEqual(
      de("inquilino")
        .filter((x) => !x.dado)
        .map((x) => x.tipo),
    );
    expect(de("outro_inquilino")[0]).toMatchObject({ id: "outro_inquilino:i2:identidade", nome: "Documento com foto de Bia Junto", pessoa: { nome: "Bia Junto" } });
    expect(de("outro_fiador").map((x) => x.nome)).toContain("Matrícula de um imóvel quitado de Eva Fiadora");
    expect(documentosExigidos({ ...p, garantiaTipo: "caucao" }).some((x) => x.dono === "outro_fiador")).toBe(false);
  });
  it("o documento de um não serve para o outro", () => {
    const item = documentosExigidos(p).find((x) => x.id === "outro_inquilino:i2:identidade");
    if (!item) throw new Error("item");
    const doc: Documento = novoDocumento(item, p, { chave: "x", nome: "rg.pdf", em: "2026-12-01", por: "Equipe" }, "d1");
    const s = situacaoDocumentos(p, [doc], "2026-12-24");
    const estado = (id: string) => s.find((x) => x.item.id === id)?.estado;
    expect(estado("outro_inquilino:i2:identidade")).toBe("ok");
    expect(estado("inquilino:identidade")).toBe("falta");
  });
  it("o pedido ao inquilino leva os documentos de todos", () => {
    const { itens } = paraPedir("inquilino", p, []);
    expect(itens).toContain("Documento com foto de Bia Junto");
    expect(itens).toContain("Do fiador: Documento com foto de Eva Fiadora");
  });
  it("o dossiê novo começa com todos os inquilinos e fiadores", () => {
    let n = 0;
    expect(partesDoDossie(p, () => `p${n++}`).map((x) => [x.papel, x.nome])).toEqual([
      ["Inquilino", "Lia Teste"],
      ["Inquilino", "Bia Junto"],
      ["Fiador", "Ivo Fiador"],
      ["Fiador", "Eva Fiadora"],
    ]);
  });
  it("com dois inquilinos, a certidão de um não cai na parte do outro", () => {
    let n = 0;
    const id = () => `i${n++}`;
    const partes = partesDoDossie({ ...p, outrosInquilinos: undefined }, id);
    const d = { id: "d", partes, certidoes: [] } as unknown as Dossie;
    const arq = [{ chave: "a", nome: "a.pdf", em: "2026-12-01", por: "Equipe" }];
    const bia = quemTemCertidao(p).find((q) => q.nome === "Bia Junto");
    if (!bia) throw new Error("quem");
    expect(guardarCertidao(d, "Certidão cível", arq, bia, id).partes.map((x) => x.nome)).toEqual(["Lia Teste", "Ivo Fiador", "Eva Fiadora", "Bia Junto"]);
    // um só inquilino: o nome corrigido depois continua na mesma parte
    expect(guardarCertidao(d, "Certidão cível", arq, { papel: "Inquilino", nome: "Lia T. Exemplo" }, id).partes).toHaveLength(partes.length);
  });
});

describe("despejo com mais de um inquilino ou fiador", () => {
  const x = { d: novoDespejo("d1", "k1", "2026-12-01"), k: cheio, cobrancas: [], contas: [] };
  it("a notificação e o acordo nomeiam todos", () => {
    expect(camposDaNotificacao(x, "2026-12-24").inquilino_identificacao).toBe("Lia Teste, CPF 123.456.789-09; e Bia Junto, CPF 111.444.777-35");
    const c = camposDoAcordo(x, "2026-12-24");
    expect(c.acordo_devedor).toBe("Lia Teste, CPF 123.456.789-09; e Bia Junto, CPF 111.444.777-35");
    expect(c.acordo_fiador).toMatch(/^Ivo Fiador, CPF 111\.444\.777-35; e Eva Fiadora, fiadores do contrato, assinam este acordo/);
    const semDoc = { ...x, k: { ...cheio, outrosInquilinos: [outro("i2", "Bia Junto")] } };
    expect(camposDoAcordo(semDoc, "2026-12-24").acordo_devedor).toBe("");
    expect(faltaNoTexto("acordo", semDoc.k)).toContain("CPF ou CNPJ dos outros inquilinos");
  });
  it("falta um, o acordo não vai para assinatura", () => {
    const todos = assinantesDoAcordo(cheio);
    expect(faltaAssinante(cheio, todos)).toBeNull();
    expect(
      faltaAssinante(
        cheio,
        todos.filter((a) => a.nome !== "Bia Junto"),
      ),
    ).toBe("Falta inquilino entre os assinantes: o contrato tem 2, e todos precisam assinar.");
    expect(
      faltaAssinante(
        cheio,
        todos.filter((a) => a.nome !== "Eva Fiadora"),
      ),
    ).toMatch(/^Falta fiador entre os assinantes: o contrato tem 2/);
  });
  it("o fiador do contrato antigo, sem o tipo da garantia, também precisa assinar", () => {
    const k = contrato({ garantiaTipo: undefined, garantia: "", fiador: pessoa("Ivo Fiador", { doc: CPF }) });
    expect(faltaAssinante(k, [{ papel: "inquilino" }, { papel: "proprietario" }])).toMatch(/^Falta o fiador/);
  });
  it("no contrato residencial, a falta de pagamento e a garantia continuam com a liminar", () => {
    expect(liminar("falta_pagamento", { garantia: "Sem garantia", finalidade: "residencial" }).cabe).toBe(true);
    expect(liminar("garantia", { garantia: "Fiador", finalidade: "residencial" }).cabe).toBe(true);
  });
  it("contrato residencial não tem liminar pelo fim do prazo", () => {
    expect(liminar("fim_prazo", { garantia: "", finalidade: "residencial" })).toMatchObject({ cabe: false, texto: expect.stringContaining("residencial") });
    expect(liminar("fim_prazo", { garantia: "", finalidade: "comercial" }).cabe).toBe(true);
  });
});

describe("busca e pessoas", () => {
  it("acha pelo nome de qualquer parte e pela matrícula", () => {
    expect(bate("eva fiadora", ...dosOutros(cheio))).toBe(true);
    const d = { contratos: [{ ...cheio, matricula: "98.765" }], contratacoes: [card({ ficha: { ...card().ficha, matricula: "98.765" } })] };
    for (const termo of ["bia junto", "eva fiadora", "ivo fiador", "98765"])
      expect(buscarTudo(d, termo, () => true).map((s) => s.nome)).toEqual(["Contratos de locação", "Funil de contrato"]);
  });
  it("quem aluga junto aparece em Inquilinos", () => {
    const vazio = { pessoas: [], corretores: [], vendas: [], captacoes: [], leads: [] };
    const l = juntarPessoas({ ...vazio, contratos: [contrato({ outrosInquilinos: [outro("i2", "Bia Junto")] })] } as unknown as Dados);
    expect(l.filter((p) => p.tipos.includes("inquilino")).map((p) => p.nome)).toEqual(["Bia Junto", "Lia Teste"]);
  });
});
