import { hoje, hojeNoBrasil } from "./datas";
import { semAcento, soDigitos } from "./formato";
import { contasAtivas } from "./contasPagamento";
import { procuradorDe } from "./contatos";
import { coproprietariosDe, ocupantesDe } from "./donos";
import { semInquilino, temMoveis, tipoGarantia } from "./locacao";
import { ehPJ as pj, outrosFiadoresDe, outrosInquilinosDe } from "./partes";
import { chavePessoa } from "./pessoas";
import type {
  Anexos,
  Checklist,
  Contrato,
  Coproprietario,
  DocExtra,
  Documento,
  Feito,
  Mobilia,
  Ocupante,
  OutraParte,
  Pessoa,
  Proprietario,
  Ressalva,
  SelecaoDocs,
  TipoGarantia,
} from "./tipos";

/**
 * Documentos da locação guardados no painel, no lugar da pasta do Drive. A lista do que cada
 * contrato pede segue o processo de locação da Sarto (locador, imóvel e locatário) e muda com o
 * caso: pessoa jurídica, tipo de garantia, imóvel com móveis, imóvel vindo de outra administradora,
 * proprietário que assina por procurador.
 * Nem todo contrato precisa dos mesmos documentos: no contrato novo a equipe escolhe quais serão
 * pedidos, e a regra só sugere. Item que não se aplica pode sair a qualquer momento.
 */
export type Dono = "proprietario" | "coproprietario" | "inquilino" | "outro_inquilino" | "ocupante" | "fiador" | "outro_fiador" | "imovel" | "contrato" | "saida";

export interface ItemDoc {
  /** dono:tipo, único na lista */
  id: string;
  tipo: string;
  nome: string;
  dono: Dono;
  /** "se aplicável": falta não conta como pendência */
  opcional?: boolean;
  /** quem faz é a Sarto: tem sempre lugar para anexar, mas não é pedido, cobrado nem escolhido */
  daSarto?: boolean;
  /** coproprietário, ocupante e quem aluga ou garante junto: pode haver mais de um, então o documento é o desta pessoa */
  pessoa?: Pick<Pessoa, "nome" | "doc">;
  /** conferido pelos dados do contrato, sem arquivo */
  dado?: (p: Partes) => boolean;
}

/** Na ordem do cadastro: o imóvel, quem aluga, a garantia e o dono */
export const GRUPOS_DOC: Record<Dono, string> = {
  imovel: "Imóvel",
  inquilino: "Inquilino",
  outro_inquilino: "Outros inquilinos",
  ocupante: "Ocupantes autorizados",
  fiador: "Garantia",
  outro_fiador: "Outros fiadores",
  proprietario: "Proprietário",
  coproprietario: "Coproprietários",
  contrato: "Contrato",
  saida: "Saída",
};

/** O que um contrato ou um card do funil precisa ter para montar a lista */
export interface Partes {
  contratoId?: string;
  contratacaoId?: string;
  /** código do contrato, para o título do dossiê */
  codigo?: string;
  imovel: string;
  proprietario: Proprietario;
  coproprietarios?: Coproprietario[];
  inquilino: Pessoa;
  outrosInquilinos?: OutraParte[];
  ocupantes?: Ocupante[];
  fiador?: Pessoa;
  outrosFiadores?: OutraParte[];
  garantia?: string;
  garantiaTipo?: TipoGarantia;
  mobilia?: Mobilia;
  /** contrato antigo, antes da escolha de mobília */
  mobiliado?: boolean;
  /** os móveis escritos no cadastro: valem pela relação em papel */
  moveis?: string;
  /** valor do condomínio: com ele, a guia entra na lista */
  condominio?: number;
  adm?: { anterior?: string };
  /** intermediação: sem contrato de administração, procuração nem Pix do repasse. Sem inquilino: só o imóvel e os donos */
  modalidade?: Contrato["modalidade"];
  renovacoes?: unknown[];
  status?: Contrato["status"];
  docsDispensados?: Checklist;
  docsSelecao?: SelecaoDocs;
  /** anexos antigos do checklist do contrato, que também valem */
  anexos?: Anexos;
  anexosSaida?: Anexos;
}

const contato = (p?: Pessoa) => !!(p?.tel?.trim() || p?.email?.trim() || p?.outrosTels?.some((x) => x.trim()) || p?.outrosEmails?.some((x) => x.trim()));

function daPessoa(dono: "proprietario" | "inquilino" | "fiador", p?: Proprietario, semPix = false): ItemDoc[] {
  const it = (tipo: string, nome: string, extra: Partial<ItemDoc> = {}): ItemDoc => ({ id: `${dono}:${tipo}`, tipo, nome, dono, ...extra });
  const base = pj(p)
    ? [it("contrato_social", "Contrato social e última alteração"), it("cartao_cnpj", "Cartão CNPJ"), it("identidade", "Documento com foto do representante")]
    : [
        it("identidade", "Documento com foto (CNH, ou RG e CPF)"),
        it("residencia", "Comprovante de residência atualizado"),
        it("estado_civil", "Certidão de estado civil (se aplicável)", { opcional: true }),
      ];
  const analise = it("analise_credito", `Análise de crédito do ${dono}`, { opcional: true, daSarto: true });
  if (dono === "fiador") return [...base, it("renda", "Comprovantes de renda"), it("matricula_fiador", "Matrícula de um imóvel quitado do fiador"), analise];
  const contatoItem = it("contato", "E-mail e telefone", { dado: (x) => contato(x[dono]) });
  if (dono === "proprietario")
    return [
      ...base,
      contatoItem,
      ...(semPix ? [] : [it("pix", "Dados para pagamento (conta bancária ou Pix)", { dado: (x) => contasAtivas(x.proprietario).length > 0 })]),
      // quem mora fora assina por procurador: a procuração e o documento dele entram na lista
      ...(procuradorDe(p)
        ? [
            it("procuracao_procurador", "Procuração para o procurador (pública ou com firma reconhecida)"),
            it("identidade_procurador", "Documento com foto do procurador (CNH, ou RG e CPF)"),
          ]
        : []),
    ];
  return [
    ...base,
    contatoItem,
    ...(pj(p)
      ? [it("renda", "Faturamento ou extrato bancário dos últimos 3 meses")]
      : [
          it("imposto_renda", "Declaração de imposto de renda do último exercício"),
          it("renda", "Últimos 3 comprovantes de renda"),
          it("atividade", "Comprovante de atividade profissional (MEI: contrato social ou extrato)"),
        ]),
    analise,
  ];
}

/** "Comprovantes de renda de Fulana": sem o parêntese, que já está no documento do principal */
const nomeDoOutro = (nome: string, de: string) => `${nome.replace(/ \(.*\)$/, "").replace(/ do (fiador|inquilino)$/, "")} de ${de.trim()}`;
/** Quem aluga ou garante junto entrega o mesmo que o principal; o contato dele está no cadastro */
const doOutro = (dono: "outro_inquilino" | "outro_fiador", x: OutraParte): ItemDoc[] =>
  daPessoa(dono === "outro_inquilino" ? "inquilino" : "fiador", x)
    .filter((i) => !i.dado)
    .map((i) => ({ ...i, id: `${dono}:${x.id}:${i.tipo}`, nome: nomeDoOutro(i.nome, x.nome), dono, pessoa: { nome: x.nome, doc: x.doc } }));

const doDaPessoa = (dono: Dono, x: { id: string; nome: string; doc: string }, tipo: string, nome: string, opcional = false): ItemDoc => ({
  id: `${dono}:${x.id}:${tipo}`,
  tipo,
  nome: `${nome} de ${x.nome.trim()}`,
  dono,
  pessoa: { nome: x.nome, doc: x.doc },
  ...(opcional ? { opcional } : {}),
});
/** Coproprietário assina, então entrega o mesmo que o proprietário */
const dosCoproprietarios = (p: Partes): ItemDoc[] =>
  coproprietariosDe(p).flatMap((c) =>
    pj(c)
      ? [doDaPessoa("coproprietario", c, "contrato_social", "Contrato social"), doDaPessoa("coproprietario", c, "identidade", "Documento com foto do representante")]
      : [
          doDaPessoa("coproprietario", c, "identidade", "Documento com foto"),
          doDaPessoa("coproprietario", c, "residencia", "Comprovante de residência"),
          doDaPessoa("coproprietario", c, "estado_civil", "Certidão de estado civil", true),
        ],
  );
/** Quem aluga junto entrega o mesmo que o principal; do ocupante basta a identidade, e ela não trava nada */
const dosOutros = (p: Partes): ItemDoc[] => [
  ...outrosInquilinosDe(p).flatMap((x) => doOutro("outro_inquilino", x)),
  ...ocupantesDe(p).map((o) => doDaPessoa("ocupante", o, "identidade", "Documento com foto", true)),
];

const DA_GARANTIA: Partial<Record<TipoGarantia, [string, string]>> = {
  seguro_fianca: ["apolice_fianca", "Apólice ou certificado do seguro fiança"],
  fianca_empresa: ["certificado_fianca", "Contrato ou certificado da fiança"],
  caucao: ["comprovante_caucao", "Comprovante do depósito da caução"],
  titulo: ["titulo", "Título de capitalização em nome do inquilino"],
  outra: ["garantia", "Documento da garantia"],
};

/** Com os móveis escritos, o papel fica se quiser. O contrato antigo, sem escolha de documentos, segue com a lista inteira */
const moveisEscritos = (p: Partes) => !!p.moveis?.trim() && (!p.contratoId || !!p.docsSelecao?.feita);

/** Imóvel com condomínio pede a guia dele. Sem valor no cadastro ela fica como "se aplicável", para casa de rua não ganhar pendência. */
const GUIA_CONDOMINIO = "imovel:guia_condominio";
export const pedeGuiaDeCondominio = (p: Pick<Partes, "condominio" | "docsSelecao">) => (p.condominio ?? 0) > 0 || !!p.docsSelecao?.pedidos?.includes(GUIA_CONDOMINIO);

/** A lista do que o contrato (ou o card do funil) precisa ter */
export function documentosExigidos(p: Partes): ItemDoc[] {
  const it = (dono: Dono, tipo: string, nome: string, extra: Partial<ItemDoc> = {}): ItemDoc => ({ id: `${dono}:${tipo}`, tipo, nome, dono, ...extra });
  const extras = (p.docsSelecao?.extras ?? []).map((x) => it(x.dono, `extra:${x.id}`, x.nome));
  const doImovel: ItemDoc[] = [
    it("imovel", "matricula", "Matrícula atualizada"),
    it("imovel", "iptu", "IPTU"),
    it("imovel", "endereco_imovel", "Comprovante de endereço do imóvel"),
    // o proprietário manda os talões: mostram o código do imóvel na Saneago e na Equatorial e se há conta em aberto
    it("imovel", "talao_agua", "Talão de água, enviado pelo proprietário"),
    it("imovel", "talao_energia", "Talão de energia, enviado pelo proprietário"),
    it("imovel", "guia_condominio", "Guia de condomínio, enviada pelo proprietário", (p.condominio ?? 0) > 0 ? {} : { opcional: true }),
    ...(temMoveis(p) ? [it("imovel", "moveis", "Relação de móveis", moveisEscritos(p) ? { opcional: true } : {})] : []),
    ...(p.modalidade === "intermediacao"
      ? []
      : [
          it("imovel", "contrato_adm", "Contrato de administração assinado"),
          it("imovel", "procuracao", "Procuração do proprietário"),
          ...(p.adm?.anterior?.trim() ? [it("imovel", "aditivo_adm", "Aditivo do contrato de administração (veio de outra administradora)")] : []),
        ]),
  ];
  // ainda sem inquilino: só o imóvel e quem é dono dele
  if (semInquilino(p)) return [...daPessoa("proprietario", p.proprietario), ...dosCoproprietarios(p), ...doImovel, ...extras];

  const g = p.garantiaTipo ?? tipoGarantia({ garantia: p.garantia ?? "" });
  const garantia: ItemDoc[] =
    g === "fiador"
      ? [...daPessoa("fiador", p.fiador), ...outrosFiadoresDe(p).flatMap((x) => doOutro("outro_fiador", x))]
      : g === "sem"
        ? []
        : [it("fiador", ...(DA_GARANTIA[g ?? "outra"] ?? ["garantia", "Documento da garantia"]))];
  const lista: ItemDoc[] = [
    ...daPessoa("proprietario", p.proprietario, p.modalidade === "intermediacao"),
    ...dosCoproprietarios(p),
    ...dosOutros(p),
    ...doImovel,
    ...daPessoa("inquilino", p.inquilino),
    ...garantia,
    it("contrato", "contrato_locacao", "Contrato de locação assinado"),
    it("contrato", "vistoria_entrada", "Laudo de vistoria de entrada assinado"),
    it("contrato", "termo_chaves", "Termo de entrega de chaves assinado"),
    it("contrato", "seguro_incendio", "Apólice do seguro incêndio"),
    it("contrato", "resumo_negociacao", "Resumo da negociação", { opcional: true, daSarto: true }),
    ...(p.renovacoes?.length ? [it("contrato", "renovacao", "Termo de renovação assinado")] : []),
    ...extras,
  ];
  if (p.status === "encerrando" || p.status === "encerrado")
    lista.push(
      it("saida", "aviso_saida", "Aviso de saída por escrito"),
      it("saida", "vistoria_saida", "Laudo de vistoria de saída"),
      it("saida", "distrato", "Distrato assinado"),
      it("saida", "devolucao_chaves", "Termo de devolução das chaves"),
    );
  return lista;
}

/** Todas as chaves de uma pessoa: o CPF/CNPJ (se tiver) e o nome. O nome segura o documento quando o CPF chega depois. */
export function chavesDe(p?: Pick<Pessoa, "nome" | "doc">): string[] {
  if (!p || (!p.nome?.trim() && !soDigitos(p.doc ?? ""))) return [];
  const doc = chavePessoa(p);
  const nome = chavePessoa({ nome: p.nome });
  return [...new Set([doc, nome])].filter((k) => k !== "nome:");
}

const chaveImovel = (imovel: string) => semAcento(imovel).replace(/\s+/g, " ").trim();

/** Anexos antigos do checklist do contrato que contam como documento */
const ANEXO_ANTIGO: Record<string, [keyof Pick<Partes, "anexos" | "anexosSaida">, string]> = {
  "contrato:vistoria_entrada": ["anexos", "vistoria"],
  "contrato:seguro_incendio": ["anexos", "seguro"],
  // o anexo da garantia valia para qualquer tipo; com fiador, os documentos são dele
  ...Object.fromEntries(Object.values(DA_GARANTIA).map(([tipo]) => [`fiador:${tipo}`, ["anexos", "garantia"] as ["anexos", string]])),
  "saida:aviso_saida": ["anexosSaida", "aviso"],
  "saida:vistoria_saida": ["anexosSaida", "vistoria"],
  "saida:distrato": ["anexosSaida", "distrato"],
};

/** Onde o contrato guardava o arquivo deste documento, antes de ele ir para a coleção de documentos */
export const anexoAntigoDe = (id: string) => ANEXO_ANTIGO[id];

const doMesmoCard = (d: Documento, p: Partes) => (!!p.contratoId && d.contratoId === p.contratoId) || (!!p.contratacaoId && d.contratacaoId === p.contratacaoId);

/** O documento serve para este item deste contrato? */
function serve(d: Documento, item: ItemDoc, p: Partes): boolean {
  if (d.tipo !== item.tipo) return false;
  const mesmo = doMesmoCard(d, p);
  // pode haver dois coproprietários ou dois fiadores: só o nome ou o CPF diz de qual é
  if (item.pessoa) {
    const chaves = chavesDe(item.pessoa);
    return d.pessoas.some((k) => chaves.includes(k));
  }
  if (item.dono === "proprietario" || item.dono === "inquilino" || item.dono === "fiador") {
    const chaves = chavesDe(p[item.dono]);
    return d.pessoas.some((k) => chaves.includes(k)) || (mesmo && d.papel === item.dono);
  }
  // matrícula, IPTU e contrato de administração são do imóvel: valem para a próxima locação dele
  if (item.dono === "imovel") return mesmo || (!!d.imovel && d.imovel === chaveImovel(p.imovel));
  return mesmo;
}

/** Aceita o documento com uma pendência escrita: ele conta como entregue, e o motivo continua à vista. Sem motivo, não aceita. */
export function aceitarComRessalva(d: Documento, motivo: string, quem: Feito): Documento | null {
  const texto = motivo.trim();
  return texto ? { ...d, ressalva: { motivo: texto, ...quem } } : null;
}
export function semRessalva(d: Documento): Documento {
  const { ressalva: _, ...resto } = d;
  return resto;
}

/** Vale se não venceu ou se alguém o aceitou já vencido. Ressalva dada antes de vencer não cobre o vencimento. */
const emDia = (d: Documento, ref: string) => !d.validade || d.validade >= ref || (!!d.ressalva && hojeNoBrasil(new Date(d.ressalva.em)) > d.validade);

type EstadoDoc = "ok" | "vencido" | "falta" | "opcional" | "dispensado";
export interface SituacaoDoc {
  item: ItemDoc;
  estado: EstadoDoc;
  /** aceito com pendência: conta como ok, mas a tela mostra o motivo */
  ressalva?: Ressalva;
  doc?: Documento;
  /** anexo antigo do checklist do contrato */
  anexo?: Anexos[string];
}

/** Item por item: o que está ok, vencido, faltando ou dispensado */
export function situacaoDocumentos(p: Partes, docs: Documento[], ref = hoje()): SituacaoDoc[] {
  return documentosExigidos(p).map((item) => {
    const achados = docs.filter((d) => serve(d, item, p)).sort((a, b) => (b.arquivo.em ?? "").localeCompare(a.arquivo.em ?? ""));
    const doc = achados.find((d) => emDia(d, ref)) ?? achados[0];
    const antigo = ANEXO_ANTIGO[item.id];
    const anexo = antigo ? p[antigo[0]]?.[antigo[1]] : undefined;
    let estado: EstadoDoc;
    if (doc && emDia(doc, ref)) estado = "ok";
    else if (anexo) estado = "ok";
    else if (item.dado?.(p)) estado = "ok";
    else if (p.docsDispensados?.[item.id]) estado = "dispensado";
    else if (doc) estado = "vencido";
    else estado = item.opcional && !p.docsSelecao?.pedidos?.includes(item.id) ? "opcional" : "falta";
    return { item, estado, doc, anexo, ...(estado === "ok" && doc?.ressalva ? { ressalva: doc.ressalva } : {}) };
  });
}

/** O que muda no contrato ou no card quando alguém escolhe os documentos */
export type EscolhaDocs = Pick<Partes, "docsDispensados" | "docsSelecao">;

/** Contrato ou card novo em que ninguém concluiu a escolha dos documentos */
export const faltaEscolher = (p: EscolhaDocs) => !!p.docsSelecao && !p.docsSelecao.feita;

/** Põe ou tira itens da lista deste contrato. O "se aplicável" só conta como pendência quando alguém o pede. */
export function escolherDocs(p: EscolhaDocs, itens: Pick<ItemDoc, "id" | "opcional">[], pedir: boolean, quem: Feito): EscolhaDocs {
  const docsDispensados = { ...p.docsDispensados };
  const pedidos = new Set(p.docsSelecao?.pedidos);
  for (const i of itens) {
    if (pedir) {
      delete docsDispensados[i.id];
      if (i.opcional) pedidos.add(i.id);
    } else {
      docsDispensados[i.id] = quem;
      pedidos.delete(i.id);
    }
  }
  // dispensar um item do contrato antigo não o transforma em contrato novo à espera da escolha
  return { docsDispensados, docsSelecao: p.docsSelecao || pedidos.size ? { ...p.docsSelecao, pedidos: [...pedidos] } : undefined };
}

/** Inclui um documento que só este contrato pede */
export const incluirExtra = (p: EscolhaDocs, x: DocExtra): EscolhaDocs => ({
  docsDispensados: p.docsDispensados,
  docsSelecao: { ...p.docsSelecao, extras: [...(p.docsSelecao?.extras ?? []), x] },
});
/** Tira o documento incluído. O arquivo que ele já tinha continua em Outros documentos. */
export const tirarExtra = (p: EscolhaDocs, id: string): EscolhaDocs => ({
  docsDispensados: p.docsDispensados,
  docsSelecao: { ...p.docsSelecao, extras: (p.docsSelecao?.extras ?? []).filter((x) => x.id !== id) },
});
export const concluirEscolha = (p: EscolhaDocs, quem: Feito): EscolhaDocs => ({ docsDispensados: p.docsDispensados, docsSelecao: { ...p.docsSelecao, feita: quem } });

/** Feitos pela Sarto ou pela seguradora: não entram no pedido ao cliente */
const NAO_PEDE_AO_CLIENTE = new Set(["contrato_adm", "aditivo_adm", "procuracao", "apolice_fianca", "certificado_fianca"]);

/** O que ainda falta pedir ao inquilino ou ao proprietário, pela escolha feita neste contrato */
export function paraPedir(papel: "inquilino" | "proprietario", p: Partes, docs: Documento[], ref = hoje()): { itens: string[]; imovel: string[] } {
  const donos = papel === "inquilino" ? ["inquilino", "outro_inquilino", "ocupante", "fiador", "outro_fiador"] : ["proprietario", "coproprietario"];
  const comFiador = (p.garantiaTipo ?? tipoGarantia({ garantia: p.garantia ?? "" })) === "fiador";
  const falta = situacaoDocumentos(p, docs, ref).filter((x) => (x.estado === "falta" || x.estado === "vencido") && !NAO_PEDE_AO_CLIENTE.has(x.item.tipo));
  const nome = (x: SituacaoDoc) =>
    (x.item.dono === "fiador" && comFiador) || x.item.dono === "outro_fiador" ? `Do fiador: ${x.item.nome}` : x.item.nome.replace(/, enviad[oa] pelo proprietário$/, "");
  return {
    itens: falta.filter((x) => donos.includes(x.item.dono)).map(nome),
    imovel: papel === "proprietario" ? falta.filter((x) => x.item.dono === "imovel").map(nome) : [],
  };
}

/** Contagem para a lista de contratos: quantos faltam (vencido conta como falta) e quantos entraram com ressalva */
export function resumoDocumentos(s: SituacaoDoc[]) {
  const conta = s.filter((x) => x.estado !== "opcional" && x.estado !== "dispensado");
  const ok = conta.filter((x) => x.estado === "ok").length;
  return {
    ok,
    total: conta.length,
    faltam: conta.length - ok,
    ressalvas: conta.filter((x) => x.ressalva).length,
    nomes: conta.filter((x) => x.estado !== "ok").map((x) => x.item.nome),
  };
}

/** Documento novo ligado a quem ele pertence: a pessoa do item, o imóvel e o contrato ou card */
export function novoDocumento(item: Pick<ItemDoc, "tipo" | "nome" | "dono" | "pessoa">, p: Partes, arquivo: Documento["arquivo"], id: string, validade?: string): Documento {
  const pessoas = item.pessoa
    ? chavesDe(item.pessoa)
    : item.dono === "proprietario" || item.dono === "inquilino" || item.dono === "fiador"
      ? chavesDe(p[item.dono])
      : item.dono === "imovel"
        ? chavesDe(p.proprietario)
        : [...chavesDe(p.proprietario), ...chavesDe(p.inquilino)];
  return {
    id,
    tipo: item.tipo,
    nome: item.nome,
    arquivo,
    pessoas,
    papel: item.dono,
    imovel: chaveImovel(p.imovel) || undefined,
    ...(p.contratoId ? { contratoId: p.contratoId } : {}),
    ...(p.contratacaoId ? { contratacaoId: p.contratacaoId } : {}),
    ...(validade ? { validade } : {}),
    criadoEm: arquivo.em.slice(0, 10),
  };
}

/** Todos os documentos de uma pessoa, em qualquer contrato ou card */
export const documentosDaPessoa = (p: Pick<Pessoa, "nome" | "doc">, docs: Documento[]) => {
  const chaves = chavesDe(p);
  return docs.filter((d) => d.pessoas.some((k) => chaves.includes(k)));
};

/** Ao virar contrato, os documentos do card passam a apontar também para o contrato */
export const levarParaContrato = (docs: Documento[], contratacaoId: string, contratoId: string) =>
  docs.filter((d) => d.contratacaoId === contratacaoId && d.contratoId !== contratoId).map((d) => ({ ...d, contratoId }));
