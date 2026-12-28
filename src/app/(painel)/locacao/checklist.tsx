"use client";
import type { ReactNode } from "react";
import { type DocsDe, DocsNoItem, ForaDaSelecao, ListaDocs, OutrosDocumentos, ResumoDosDocumentos } from "@/componentes/documentos";
import { ComDocumentoAoLado } from "@/componentes/documentoAoLado";
import { ComIndice, SecaoComTitulo } from "@/componentes/indice";
import { ReceberArquivos } from "@/componentes/receberArquivos";
import { Anexar, Botao, Fita, type ItemAuto, Itens, Nota } from "@/componentes/ui";
import { brHora, hoje } from "@/lib/datas";
import { comDocsNoContrato, lugarNaSaida, lugarNoContrato, porLugar } from "@/lib/docsNoChecklist";
import { type Dono, faltaEscolher, GRUPOS_DOC, resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { CHECK_CONTRATO, CHECK_SAIDA, chavesTravadasNoContrato, emLocacao, semInquilino } from "@/lib/locacao";
import { useSarto } from "@/lib/store";
import type { Anexo, Checklist, Contrato } from "@/lib/tipos";

const ancora = (id: string) => `item-${id}`;
/** O que se confere em cada parte do contrato, depois da documentação */
const PARTES = [
  { id: "vistoria", nome: "Vistoria de entrada", itens: ["vistoria"] },
  { id: "garantia", nome: "Garantia", itens: ["garantia"] },
  { id: "seguro", nome: "Seguro incêndio", itens: ["seguro"] },
  { id: "contas", nome: "Contas no nome do inquilino", itens: ["energia", "agua"] },
  { id: "chaves", nome: "Entrega das chaves", itens: ["chaves"] },
];
/** Na seção dos documentos, os da garantia só aparecem quando há fiador: os papéis dela ficam no item Garantia */
const nomeDoGrupo = (g: Dono) => (g === "fiador" ? "Fiador" : GRUPOS_DOC[g]);
const itens = (ids: string[]) => CHECK_CONTRATO.filter((i) => ids.includes(i.id)).map(({ id, nome }) => ({ id, nome }));

/** Tira da gravação o que saiu dos documentos; a marca feita à mão antes deles fica */
const soAMao = (n: Checklist, antes: Checklist, marcados: string[]): Checklist => Object.fromEntries(Object.entries(n).filter(([id]) => !marcados.includes(id) || antes[id]));
const marcadoPelosDocs = (check: Checklist, ids: string[]): Record<string, ItemAuto> =>
  Object.fromEntries(ids.map((id) => [id, { texto: `Marcado pelos documentos: ${check[id]?.por}, ${brHora(check[id]?.em ?? "")}` }]));
const ate = (parte: number, total: number) => `${parte} de ${total}`;

/** Arquivo que ficava no item do checklist e não é de nenhum documento da lista */
function Avulso({ anexo, nome, onMuda }: { anexo?: Anexo; nome: string; onMuda: (a: Anexo | undefined) => void }) {
  return anexo ? <Anexar anexo={anexo} pasta="contrato" rotulo={nome} onMuda={onMuda} /> : null;
}

interface Props {
  k: Contrato;
  /** grava na hora: marca e arquivo não esperam o Salvar */
  onMuda: (k: Contrato) => void;
  de: Omit<DocsDe, "onAntigo">;
}

const trocarAntigo =
  (k: Contrato, onMuda: Props["onMuda"]): DocsDe["onAntigo"] =>
  (campo, item, a) => {
    const n = { ...k[campo] };
    if (a) n[item] = a;
    else delete n[item];
    onMuda({ ...k, [campo]: n });
  };

/**
 * O checklist do contrato e os documentos numa lista só: cada arquivo embaixo do item que ele prova, e
 * no fim só o que não é de nenhum. Na intermediação e no imóvel sem inquilino não há itens a cobrar: ficam os documentos.
 */
export function ChecklistDoContrato({ k, onMuda, de: base, onEscolher }: Props & { /** abre a escolha dos documentos, que ocupa a tela */ onEscolher: () => void }) {
  const documentos = useSarto((s) => s.dados.documentos);
  const adm = emLocacao(k);
  const de: DocsDe = { ...base, onAntigo: trocarAntigo(k, onMuda) };
  const porEscolher = faltaEscolher(k);

  const docs = situacaoDocumentos(de.partes, documentos, hoje());
  const { lugares } = porLugar(docs, adm ? lugarNoContrato : () => "documentos");
  const { k: marcado, marcados } = comDocsNoContrato(k, documentos);
  const check = marcado.checklist;
  const feitos = CHECK_CONTRATO.filter((i) => check[i.id]).length;
  const daLista = (lugares.documentos?.docs ?? []).filter((x) => x.item.dono !== "saida");
  // antes da escolha não há lista: ela ainda não disse o que pedir
  const grupos = (porEscolher ? [] : (Object.keys(GRUPOS_DOC) as Dono[]))
    .map((g) => ({ g, docs: daLista.filter((x) => x.item.dono === g) }))
    .map((x) => ({ ...x, r: resumoDocumentos(x.docs) }))
    // com a escolha feita, grupo sem nada a pedir não vira seção vazia
    .filter((x) => x.docs.length > 0 && (!k.docsSelecao?.feita || x.r.total > 0));
  const naTela = new Set(docs.flatMap((x) => (x.anexo ? [x.anexo.chave] : [])));
  const avulso = (id: string) => (k.anexos?.[id] && !naTela.has(k.anexos[id]?.chave ?? "") ? k.anexos[id] : undefined);
  const mudarAvulso = (id: string) => (a: Anexo | undefined) => de.onAntigo?.("anexos", id, a);
  const auto = {
    ...marcadoPelosDocs(check, marcados),
    ...(chavesTravadasNoContrato(check) ? { chaves: { texto: "Travado: a entrega das chaves exige o contrato assinado e a vistoria de entrada assinada." } } : {}),
  };
  const lista = (ids: string[], embaixo?: Record<string, ReactNode>) => (
    <Itens itens={itens(ids)} check={check} auto={auto} embaixo={embaixo} onMuda={(n) => onMuda({ ...k, checklist: soAMao(n, k.checklist, marcados) })} />
  );

  return (
    <ComDocumentoAoLado>
      <ComIndice
        rotulo="Partes do checklist"
        topo={adm ? <Fita parte={feitos} total={CHECK_CONTRATO.length} rotulo="Checklist" /> : undefined}
        secoes={[
          { id: ancora("documentos"), nome: "Documentação", feito: !!check.documentos },
          ...grupos.map((x) => ({ id: ancora(`doc-${x.g}`), nome: nomeDoGrupo(x.g), dentro: true, nota: ate(x.r.ok, x.r.total), feito: x.r.total > 0 && x.r.faltam === 0 })),
          ...(adm
            ? PARTES.map((p) => ({
                id: ancora(p.id),
                nome: p.nome,
                feito: p.itens.every((i) => check[i]),
                ...(p.itens.length > 1 ? { nota: ate(p.itens.filter((i) => check[i]).length, p.itens.length) } : {}),
              }))
            : []),
          { id: ancora("outros"), nome: "Outros documentos" },
        ]}
      >
        <div className="space-y-6">
          <SecaoComTitulo id={ancora("documentos")} titulo="Documentação">
            <div className="space-y-2">
              {adm && lista(["documentos"], { documentos: <Avulso anexo={avulso("documentos")} nome="Documentação completa" onMuda={mudarAvulso("documentos")} /> })}
              {porEscolher ? (
                <div className="space-y-2 rounded-[var(--radius-cartao)] bg-linho p-4 text-[13px]">
                  <p>Escolha o que este {semInquilino(k) ? "imóvel" : "contrato"} precisa. A lista aparece aqui, separada por pessoa.</p>
                  <Botao pequeno tom="cheio" onClick={onEscolher}>
                    Escolher documentos
                  </Botao>
                </div>
              ) : (
                <>
                  <ResumoDosDocumentos partes={de.partes} docs={docs.filter((x) => x.item.dono !== "saida")} onMudar={onEscolher} />
                  <ForaDaSelecao docs={docs} {...de} />
                  <ReceberArquivos partes={de.partes} docs={docs} />
                </>
              )}
              {k.status !== "ativo" && !semInquilino(k) && <Nota>Os documentos da saída ficam na aba Saída.</Nota>}
            </div>
          </SecaoComTitulo>
          {grupos.map((x) => (
            <SecaoComTitulo key={x.g} id={ancora(`doc-${x.g}`)} titulo={nomeDoGrupo(x.g)} nota={ate(x.r.ok, x.r.total)}>
              <div className="pt-1">
                <ListaDocs docs={x.docs} {...de} />
              </div>
            </SecaoComTitulo>
          ))}
          {adm &&
            PARTES.map((p) => (
              <SecaoComTitulo key={p.id} id={ancora(p.id)} titulo={p.nome}>
                {lista(
                  p.itens,
                  Object.fromEntries(
                    p.itens.map((i) => [
                      i,
                      lugares[i] || avulso(i) ? (
                        <div key={i} className="space-y-2">
                          <DocsNoItem do={lugares[i]} {...de} />
                          <Avulso anexo={avulso(i)} nome={p.nome} onMuda={mudarAvulso(i)} />
                        </div>
                      ) : null,
                    ]),
                  ),
                )}
              </SecaoComTitulo>
            ))}
          <SecaoComTitulo id={ancora("outros")} titulo="Outros documentos">
            <OutrosDocumentos docs={docs} soltos={[]} {...de} />
          </SecaoComTitulo>
        </div>
      </ComIndice>
    </ComDocumentoAoLado>
  );
}

/** O checklist da saída, com o aviso, a vistoria e o distrato no item de cada um */
export function ChecklistDaSaida({ k, onMuda, de: base }: Props) {
  const documentos = useSarto((s) => s.dados.documentos);
  const de: DocsDe = { ...base, onAntigo: trocarAntigo(k, onMuda) };
  const { lugares } = porLugar(situacaoDocumentos(de.partes, documentos, hoje()), lugarNaSaida);
  const { k: marcado, marcadosSaida } = comDocsNoContrato(k, documentos);
  return (
    <>
      <Fita parte={CHECK_SAIDA.filter((c) => marcado.saida[c.id]).length} total={CHECK_SAIDA.length} rotulo="Saída" />
      <Itens
        itens={CHECK_SAIDA.map(({ id, nome }) => ({ id, nome }))}
        check={marcado.saida}
        auto={marcadoPelosDocs(marcado.saida, marcadosSaida)}
        onMuda={(n) => onMuda({ ...k, saida: soAMao(n, k.saida, marcadosSaida) })}
        embaixo={Object.fromEntries(Object.entries(lugares).map(([id, d]) => [id, <DocsNoItem key={id} do={d} {...de} />]))}
      />
    </>
  );
}
