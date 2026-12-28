"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EnvioClickSign } from "@/componentes/assinatura";
import { Pareceres, PastaDrive } from "@/componentes/contrato";
import { type DocsDe, DocsNoItem, ForaDaSelecao, ListaDocs, OutrosDocumentos, ResumoDosDocumentos } from "@/componentes/documentos";
import { ComDocumentoAoLado } from "@/componentes/documentoAoLado";
import { ComIndice, irPara, SecaoComTitulo } from "@/componentes/indice";
import { ReceberArquivos } from "@/componentes/receberArquivos";
import { Botao, Copiar, Fita, type ItemAuto, Itens, Nota } from "@/componentes/ui";
import { abreContrato, etapasDoCard, minutaAprovada, pedidoDeDocumentos } from "@/lib/contratacao";
import { type DocsPorLugar, naEtapa } from "@/lib/docsNoChecklist";
import { faltaEscolher, paraPedir, type SituacaoDoc } from "@/lib/documentos";
import { NOMES_GARANTIA } from "@/lib/locacao";
import { useSarto } from "@/lib/store";
import type { Checklist, ContratacaoLocacao, Contrato } from "@/lib/tipos";
import { CombinadoDaEtapa } from "./combinado";
import { CombinadoDoImovel } from "./imovel";

export const ancora = (etapa: string) => `etapa-${etapa}`;
const ANCORA_OUTROS = "etapa-outros";

/** Copia a mensagem que pede ao cliente os documentos dele */
function Pedidos({ card, de }: { card: ContratacaoLocacao; de: DocsDe }) {
  const documentos = useSarto((s) => s.dados.documentos);
  // com a escolha feita, o pedido leva só o que ela diz e ainda falta
  const escolhidos = (papel: "inquilino" | "proprietario") => (card.docsSelecao?.feita ? paraPedir(papel, de.partes, documentos) : undefined);
  return (
    <div className="flex flex-wrap gap-2">
      <Copiar
        texto={pedidoDeDocumentos(
          "inquilino",
          card.inquilino.nome,
          card.imovel,
          card.ficha?.garantiaTipo ? NOMES_GARANTIA[card.ficha.garantiaTipo] : card.garantia,
          escolhidos("inquilino"),
        )}
      >
        Copiar pedido ao inquilino
      </Copiar>
      <Copiar texto={pedidoDeDocumentos("proprietario", card.proprietario.nome, card.imovel, "", escolhidos("proprietario"))}>Copiar pedido ao proprietário</Copiar>
    </div>
  );
}

/**
 * Da proposta às chaves, uma etapa por seção e o índice sempre à vista. Cada documento fica embaixo do
 * item que ele prova; no fim, só o que não é de nenhum item.
 */
export function ChecklistDoCard({
  card,
  existe,
  check,
  auto,
  docs,
  lugares,
  de,
  onEscolher,
  onCheck,
  onEtapas,
  onCard,
  onDossie,
  onDrive,
  onParecer,
  onSalvar,
  alvo,
  children,
}: {
  card: ContratacaoLocacao;
  existe: boolean;
  check: Checklist;
  auto: Record<string, ItemAuto>;
  docs: SituacaoDoc[];
  lugares: DocsPorLugar;
  de: DocsDe;
  /** abre a escolha dos documentos, que ocupa a tela */
  onEscolher: () => void;
  onCheck: (c: Checklist) => void;
  /** responsáveis e prazo de cada etapa */
  onEtapas: (e: ContratacaoLocacao["etapas"]) => void;
  /** os valores, a mobília e as regras escritos embaixo do item deles */
  onCard: (c: ContratacaoLocacao) => void;
  onDossie: () => void;
  onDrive: (url: string) => void;
  onParecer: (aceita: boolean, obs: string) => boolean;
  onSalvar?: () => void;
  /** o contrato que esta operação muda */
  alvo?: Contrato;
  /** a situação do card, antes das etapas */
  children?: ReactNode;
}) {
  const etapas = etapasDoCard(card);
  const comDocumentos = abreContrato(card.operacao);
  const porEscolher = comDocumentos && faltaEscolher(card);
  // antes da escolha a lista ainda não disse o que pedir; na mudança de contrato, os documentos ficam nele
  const mostraDocs = comDocumentos && !porEscolher;
  const conta = (ids: { id: string }[]) => ids.filter((i) => check[i.id]).length;
  const total = etapas.reduce((a, e) => a + e.itens.length, 0);
  const feitos = etapas.reduce((a, e) => a + conta(e.itens), 0);
  const proxima = etapas.find((e) => conta(e.itens) < e.itens.length);
  const proximo = proxima?.itens.find((i) => !check[i.id]);

  const embaixo: Record<string, ReactNode> = {
    ...Object.fromEntries(Object.entries(mostraDocs ? lugares.lugares : {}).map(([id, d]) => [id, <DocsNoItem key={id} do={d} {...de} />])),
    regras_imovel: (
      <div className="space-y-2">
        <CombinadoDoImovel card={card} relacaoAnexada={!!lugares.lugares.regras_imovel?.completos} onMuda={onCard} />
        {mostraDocs && <DocsNoItem do={lugares.lugares.regras_imovel} {...de} />}
      </div>
    ),
    certidoes: (
      <div className="space-y-2">
        <Botao pequeno onClick={onDossie}>
          Consultas e certidões
        </Botao>
        {mostraDocs && <ListaDocs docs={lugares.lugares.certidoes?.docs ?? []} {...de} />}
      </div>
    ),
  };
  const daEtapa = (id: string) => mostraDocs && <ListaDocs docs={lugares.lugares[naEtapa(id)]?.docs ?? []} {...de} />;

  return (
    <ComDocumentoAoLado>
      <div className="space-y-6">
        {children}
        {proxima && proximo && (
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-cartao)] border border-linha px-4 py-3 text-left hover:bg-linho"
            onClick={() => irPara(ancora(proxima.id))}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] text-cinza">Próximo passo</span>
              <span className="block font-medium">{proximo.nome}</span>
            </span>
            <ArrowRight aria-hidden className="size-4 shrink-0" />
          </button>
        )}
        <ComIndice
          rotulo="Etapas do checklist"
          topo={<Fita parte={feitos} total={total} rotulo="Checklist" />}
          secoes={[
            ...etapas.map((e) => ({
              id: ancora(e.id),
              nome: e.nome,
              feito: conta(e.itens) === e.itens.length,
              ...(e.itens.length > 1 ? { nota: `${conta(e.itens)} de ${e.itens.length}` } : {}),
            })),
            ...(comDocumentos ? [{ id: ANCORA_OUTROS, nome: "Outros documentos" }] : []),
          ]}
        >
          <div className="space-y-6">
            {etapas.map((e) => (
              <SecaoComTitulo key={e.id} id={ancora(e.id)} titulo={e.nome} nota={e.itens.length > 1 ? `${conta(e.itens)} de ${e.itens.length}` : undefined}>
                <CombinadoDaEtapa card={card} etapa={e.id} nome={e.nome} onMuda={onEtapas} />
                {e.id === "documentacao" &&
                  comDocumentos &&
                  (porEscolher ? (
                    <div className="my-3 space-y-2 rounded-[var(--radius-cartao)] bg-linho p-4 text-[13px]">
                      <p>Escolha o que este contrato precisa. A lista vira o pedido ao cliente e aparece em cada item abaixo.</p>
                      <Botao pequeno tom="cheio" onClick={onEscolher}>
                        Escolher documentos
                      </Botao>
                    </div>
                  ) : (
                    <div className="my-3 space-y-3">
                      <ResumoDosDocumentos partes={de.partes} docs={docs} onMudar={onEscolher} />
                      <ForaDaSelecao docs={docs} {...de} />
                      <Pedidos card={card} de={de} />
                      {existe && <ReceberArquivos partes={de.partes} docs={docs} />}
                    </div>
                  ))}
                {e.id === "completa" && porEscolher && (
                  <p className="my-2 text-[13px] text-cinza">
                    Os documentos aparecem embaixo de cada item depois da escolha.{" "}
                    <button type="button" className="min-h-11 text-tinta underline underline-offset-4" onClick={onEscolher}>
                      Ir para a escolha
                    </button>
                  </p>
                )}
                {e.id === "completa" && !porEscolher && !existe && onSalvar && (
                  <Nota>
                    Salve o card para anexar os arquivos.
                    <Botao className="mt-2" pequeno onClick={onSalvar}>
                      Salvar e continuar
                    </Botao>
                  </Nota>
                )}
                <Itens itens={e.itens} check={check} auto={auto} onMuda={onCheck} embaixo={embaixo} />
                {daEtapa(e.id)}
                {e.id === "drive" && <PastaDrive link={card.drive} onLigar={onDrive} />}
                {e.id === "analise" && <Pareceres origem="locacao" pareceres={card.pareceres} onParecer={onParecer} />}
                {existe && e.id === "assinatura" && <EnvioClickSign card={card} doc="contrato" aguardaMinuta={!minutaAprovada(check)} />}
                {existe && e.id === "vistoria_assinatura" && <EnvioClickSign card={card} doc="vistoria" />}
              </SecaoComTitulo>
            ))}
            {comDocumentos && (
              <SecaoComTitulo id={ANCORA_OUTROS} titulo="Outros documentos">
                <OutrosDocumentos docs={docs} soltos={porEscolher ? [] : lugares.soltos} {...de} />
              </SecaoComTitulo>
            )}
            {!comDocumentos && alvo && (
              <Nota>
                Os documentos ficam no contrato {alvo.codigo}. Anexe lá o termo assinado, ou{" "}
                <Link className="underline underline-offset-4" href={`/locacao?c=${alvo.id}&aba=documentos`}>
                  abra o contrato
                </Link>
                .
              </Nota>
            )}
          </div>
        </ComIndice>
      </div>
    </ComDocumentoAoLado>
  );
}
