import { comAssinaturas } from "./assinaturas";
import { cobrarCertidoes, comCertidoes } from "./certidoes";
import { abreContrato, checklistDaLocacao } from "./contratacao";
import { type Dia, hoje } from "./datas";
import { comDocsNoCard, lugarNoCard, porLugar } from "./docsNoChecklist";
import { type Dono, GRUPOS_DOC, type Partes, type SituacaoDoc, situacaoDocumentos } from "./documentos";
import { dossieDe } from "./dossieLocacao";
import { mobiliaDe } from "./locacao";
import type { ContratacaoLocacao, Dados, Feito } from "./tipos";

/** O card do funil visto como as partes de um contrato: é o que a lista de documentos lê */
export const partesDoCard = (c: ContratacaoLocacao): Partes => ({
  contratacaoId: c.id,
  imovel: c.imovel,
  proprietario: c.proprietario,
  coproprietarios: c.coproprietarios,
  inquilino: c.inquilino,
  outrosInquilinos: c.outrosInquilinos,
  ocupantes: c.ocupantes,
  fiador: c.ficha?.fiador,
  outrosFiadores: c.ficha?.outrosFiadores,
  garantia: c.garantia,
  garantiaTipo: c.ficha?.garantiaTipo,
  mobilia: mobiliaDe(c.ficha ?? {}),
  moveis: c.ficha?.moveis,
  condominio: c.ficha?.condominio,
  // intermediação: sem contrato de administração, procuração nem Pix do repasse
  ...(c.operacao === "intermediacao" ? { modalidade: "intermediacao" as const } : {}),
  docsDispensados: c.docsDispensados,
  docsSelecao: c.docsSelecao,
});

/** Os documentos que vêm antes da assinatura: os das pessoas e os do imóvel */
const ANTES_DA_ASSINATURA = new Set<Dono>(["proprietario", "coproprietario", "inquilino", "outro_inquilino", "ocupante", "fiador", "outro_fiador", "imovel"]);

/** "Comprovante de residência (Inquilino)": curto, sem as opções de cada documento, e com o nome do grupo */
export const nomeComDono = ({ item }: SituacaoDoc) => `${item.nome.replace(/ \(.*\)$/, "").replace(/,.*$/, "")} (${GRUPOS_DOC[item.dono]})`;

/**
 * O card com tudo o que o painel marca sozinho: o que os documentos provam, as certidões do dossiê e o
 * que o ClickSign já fez. É a mesma leitura na tela e nos lembretes do Início.
 */
export function lerCard(c: ContratacaoLocacao, d: Pick<Dados, "documentos" | "dossies" | "assinaturas">, ref: Dia = hoje()) {
  const docs = situacaoDocumentos(partesDoCard(c), d.documentos ?? [], ref);
  const antes = docs.filter((x) => ANTES_DA_ASSINATURA.has(x.item.dono));
  const faltamAntes = antes.filter((x) => x.estado === "falta" || x.estado === "vencido");
  // documentos das partes e do imóvel completos no painel: a etapa do Drive se marca sozinha
  const docsOk: Feito | undefined =
    faltamAntes.length === 0
      ? (antes
          .flatMap((x) => (x.doc ? [x.doc.arquivo] : []))
          .sort((a, b) => b.em.localeCompare(a.em))
          .map((a) => ({ por: a.por, em: a.em }))[0] ??
        // nenhum arquivo a esperar: quem disse isso foi a escolha dos documentos
        c.docsSelecao?.feita)
      : undefined;
  // as certidões são cobradas pelo dossiê, não por um clique
  const cert = cobrarCertidoes(dossieDe(d.dossies ?? [], c.id));
  const lugares = porLugar(docs, lugarNoCard(c));
  const { check: doPainel, doClicksign } = comAssinaturas(
    comCertidoes(checklistDaLocacao(c, docsOk), "certidoes", cert),
    (d.assinaturas ?? []).filter((a) => a.contratacaoId === c.id),
  );
  // renovação, aditivo e saída não têm documentos aqui: eles ficam no contrato
  const { check, marcados } = abreContrato(c.operacao) ? comDocsNoCard(doPainel, lugares, c) : { check: doPainel, marcados: [] as string[] };
  return { docs, lugares, docsOk, faltamAntes, cert, check, marcados, doClicksign };
}
