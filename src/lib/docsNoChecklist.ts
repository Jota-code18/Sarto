import { chavesLiberadas, etapasDoCard, faltaNoImovel, ITENS_DA_VISTORIA } from "./contratacao";
import { hoje } from "./datas";
import { type ItemDoc, pedeGuiaDeCondominio, resumoDocumentos, type SituacaoDoc, situacaoDocumentos } from "./documentos";
import { ehPJ } from "./partes";
import { chavesTravadasNoContrato } from "./locacao";
import type { Checklist, ContratacaoLocacao, Contrato, Documento, Feito } from "./tipos";

/**
 * Cada documento mora junto do item do checklist que ele prova, no funil e no contrato. Quando os
 * documentos de um item estão completos, o painel marca o item; se um sai, a marca do painel sai
 * junto. O que a equipe marcou à mão continua valendo.
 */
type Lugar = Pick<ItemDoc, "dono" | "tipo">;

const DA_RENDA: Record<string, string> = { imposto_renda: "ir_inquilino", renda: "comprovantes_inquilino", atividade: "atividade_inquilino" };
const DO_IMOVEL: Record<string, string> = {
  matricula: "matricula_imovel",
  iptu: "iptu_imovel",
  endereco_imovel: "endereco_imovel",
  talao_agua: "agua_imovel",
  talao_energia: "energia_imovel",
  guia_condominio: "condominio_imovel",
  moveis: "regras_imovel",
};
const ADMINISTRACAO = new Set(["contrato_adm", "procuracao", "aditivo_adm"]);
/** A garantia que é um papel só (apólice, depósito, título); a do fiador são os documentos dele */
const DA_GARANTIA = new Set(["apolice_fianca", "certificado_fianca", "comprovante_caucao", "titulo", "garantia"]);

/** Documento que acompanha a etapa inteira, e não um item dela */
export const naEtapa = (id: string) => `etapa:${id}`;

/** O item do funil a que o documento pertence. Sem lugar, ele fica em Outros documentos. */
export function lugarNoFunil({ dono, tipo }: Lugar): string | undefined {
  // a consulta é feita pela Sarto: fica com as certidões, e não com o que o inquilino ou o fiador entrega
  if (tipo === "analise_credito") return "certidoes";
  if (dono === "inquilino" || dono === "outro_inquilino") return DA_RENDA[tipo] ?? "docs_inquilino";
  if (dono === "ocupante") return "docs_inquilino";
  if (dono === "fiador" || dono === "outro_fiador") return "docs_garantia";
  if (dono === "proprietario") return tipo === "pix" ? "banco_proprietario" : "docs_proprietario";
  if (dono === "coproprietario") return "docs_proprietario";
  if (dono === "imovel") return ADMINISTRACAO.has(tipo) ? "adm_assinado" : (DO_IMOVEL[tipo] ?? "outros_imovel");
  if (tipo === "contrato_locacao") return "assinado";
  if (tipo === "vistoria_entrada") return naEtapa("vistoria_assinatura");
  if (tipo === "seguro_incendio") return naEtapa("garantia");
  if (tipo === "termo_chaves") return "chaves";
  if (tipo === "resumo_negociacao") return naEtapa("proposta");
  return undefined;
}

/** O lugar de cada documento neste card. Quando o item dele não aparece aqui, o documento acompanha a etapa: nunca some da tela. */
export function lugarNoCard(c: Parameters<typeof etapasDoCard>[0]) {
  const itens = new Set(etapasDoCard(c).flatMap((e) => e.itens.map((i) => i.id)));
  return (x: Lugar) => {
    const lugar = lugarNoFunil(x);
    return lugar && x.dono === "imovel" && !itens.has(lugar) ? naEtapa("completa") : lugar;
  };
}

/** O item do checklist do contrato a que o documento pertence. Os da saída ficam na aba Saída. */
export function lugarNoContrato({ dono, tipo }: Lugar): string | undefined {
  if (dono === "saida") return undefined;
  if (dono === "fiador" && DA_GARANTIA.has(tipo)) return "garantia";
  if (dono === "contrato" && tipo === "vistoria_entrada") return "vistoria";
  if (dono === "contrato" && tipo === "seguro_incendio") return "seguro";
  if (dono === "contrato" && tipo === "termo_chaves") return "chaves";
  return "documentos";
}

const NA_SAIDA: Record<string, string> = { aviso_saida: "aviso", vistoria_saida: "vistoria", distrato: "distrato", devolucao_chaves: "chaves" };
export const lugarNaSaida = ({ dono, tipo }: Lugar): string | undefined => (dono === "saida" ? NA_SAIDA[tipo] : undefined);

export interface DocsDoItem {
  docs: SituacaoDoc[];
  ok: number;
  total: number;
  completos: boolean;
  /** aceitos com pendência: contam como ok, mas não podem sumir da vista */
  ressalvas: number;
}
export interface DocsPorLugar {
  lugares: Record<string, DocsDoItem>;
  /** pedidos neste contrato, sem item no checklist */
  soltos: SituacaoDoc[];
}

/** Os documentos separados pelo item a que cada um pertence */
export function porLugar(s: SituacaoDoc[], lugar: (x: Lugar) => string | undefined): DocsPorLugar {
  const juntos: Record<string, SituacaoDoc[]> = {};
  const soltos: SituacaoDoc[] = [];
  for (const x of s) {
    const onde = lugar(x.item);
    if (!onde) soltos.push(x);
    else juntos[onde] = [...(juntos[onde] ?? []), x];
  }
  const lugares = Object.fromEntries(
    Object.entries(juntos).map(([id, docs]) => {
      // e-mail e telefone aparecem junto, mas não seguram um item que é de papel
      const papeis = docs.filter((x) => !x.item.dado);
      const { ok, total, faltam, ressalvas } = resumoDocumentos(papeis.length ? papeis : docs);
      return [id, { docs, ok, total, completos: total > 0 && faltam === 0, ressalvas }];
    }),
  );
  return { lugares, soltos };
}

/** O autor da marca que não veio de arquivo nenhum, e sim do que está escrito no cadastro */
export const PELOS_DADOS = "Painel, pelos dados";

/** Quem anexou o último arquivo e quando. Sem arquivo (só dado do cadastro), a marca é do painel. */
function ultimoArquivo(docs: SituacaoDoc[], quando: string): Feito {
  const a = docs
    .flatMap((x) => (x.estado !== "ok" ? [] : [x.doc?.arquivo ?? x.anexo]))
    .flatMap((x) => (x ? [x] : []))
    .sort((x, y) => y.em.localeCompare(x.em))[0];
  return a ? { por: a.por, em: a.em } : { por: PELOS_DADOS, em: quando };
}

/** Itens que são só reunir papel: sem nenhum documento escolhido, não há o que esperar */
const SO_DOCUMENTOS = [
  "docs_inquilino",
  ...Object.values(DA_RENDA),
  "docs_garantia",
  "docs_proprietario",
  ...Object.values(DO_IMOVEL).filter((id) => id !== "regras_imovel" && id !== "condominio_imovel"),
  "adm_assinado",
];

/** O que falta ao proprietário para o item da profissão e do banco, além da conta */
const faltaProfissao = (c: Pick<ContratacaoLocacao, "proprietario">) => !ehPJ(c.proprietario) && !c.proprietario.profissao?.trim();

/**
 * O checklist do card com o que os documentos provam. `marcados` são os itens que o painel marca:
 * a tela mostra de onde veio a marca e não deixa desmarcar enquanto os documentos estão lá.
 */
export function comDocsNoCard(
  check: Checklist,
  { lugares }: DocsPorLugar,
  c: Pick<ContratacaoLocacao, "docsSelecao" | "proprietario"> & Partial<Pick<ContratacaoLocacao, "aluguel" | "ficha">>,
  quando: string = hoje(),
): { check: Checklist; marcados: string[] } {
  const n: Checklist = { ...check };
  const marcados: string[] = [];
  const marca = (ids: string[], f: Feito) => {
    for (const id of ids) {
      n[id] ??= f;
      marcados.push(id);
    }
  };
  const pronto = (lugar: string, ids: string[] = [lugar]) => {
    const d = lugares[lugar];
    if (d?.completos) marca(ids, ultimoArquivo(d.docs, quando));
  };
  const feita = c.docsSelecao?.feita;
  // a guia só tem item no card do imóvel com condomínio
  const guia = pedeGuiaDeCondominio({ condominio: c.ficha?.condominio, docsSelecao: c.docsSelecao }) ? ["condominio_imovel"] : [];
  for (const id of [...SO_DOCUMENTOS, ...guia]) {
    pronto(id);
    if (feita && !lugares[id]?.total) marca([id], feita);
  }
  // este só existe no card que pediu algo a mais do imóvel
  pronto("outros_imovel");
  if (!faltaProfissao(c)) pronto("banco_proprietario");
  // o que o proprietário combinou está escrito, com os móveis na lista ou no papel anexado
  const moveis = lugares.regras_imovel;
  if (!faltaNoImovel(c, !!moveis?.completos).length && (!moveis?.total || moveis.completos)) marca(["regras_imovel"], ultimoArquivo(moveis?.docs ?? [], quando));
  // apólice, depósito ou título no painel: a garantia está formalizada. Com fiador, quem formaliza é o contrato
  const papel = lugares.docs_garantia?.docs.filter((x) => DA_GARANTIA.has(x.item.tipo)) ?? [];
  if (papel.length > 0 && papel.every((x) => x.estado === "ok")) marca(["garantia"], ultimoArquivo(papel, quando));
  pronto("assinado", ["enviado", "assinado"]);
  // o laudo já assinado prova a vistoria inteira: agendada, feita e assinada por todos
  pronto(naEtapa("vistoria_assinatura"), ITENS_DA_VISTORIA);
  // o termo não passa por cima da trava: chaves só com contrato e vistoria assinados
  if (chavesLiberadas(n)) pronto("chaves");
  return { check: n, marcados };
}

/** O contrato com o checklist e a saída marcados também pelos documentos: é o que a lista, os alertas e os relatórios leem */
export function comDocsNoContrato<T extends Contrato>(k: T, docs: Documento[], ref = hoje()): { k: T; marcados: string[]; marcadosSaida: string[] } {
  const s = situacaoDocumentos({ ...k, contratoId: k.id }, docs, ref);
  const aplica = (check: Checklist, { lugares }: DocsPorLugar, ids: string[], travado?: (id: string, n: Checklist) => boolean) => {
    const n: Checklist = { ...check };
    const marcados: string[] = [];
    for (const id of ids) {
      const d = lugares[id];
      if (!d?.completos || travado?.(id, n)) continue;
      // a documentação completa do contrato conta também os dados: é o mesmo número do resumo na tela
      if (id === "documentos" && resumoDocumentos(d.docs).faltam > 0) continue;
      n[id] ??= ultimoArquivo(d.docs, ref);
      marcados.push(id);
    }
    return { n, marcados };
  };
  // a vistoria vem antes das chaves: é ela que destrava
  const a = aplica(
    k.checklist,
    porLugar(s, lugarNoContrato),
    ["documentos", "vistoria", "garantia", "seguro", "chaves"],
    (id, n) => id === "chaves" && chavesTravadasNoContrato(n),
  );
  const b = aplica(k.saida, porLugar(s, lugarNaSaida), ["aviso", "vistoria", "distrato", "chaves"]);
  return { k: { ...k, checklist: a.n, saida: b.n }, marcados: a.marcados, marcadosSaida: b.marcados };
}
