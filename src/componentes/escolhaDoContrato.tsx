"use client";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useRef, useState } from "react";
import { certidoesPorEscolher, montarDossie, resumoDossie } from "@/lib/certidoes";
import { concluirEscolha, type EscolhaDocs, faltaEscolher, type Partes, resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { acompanharPessoas, partesDoDossie, tituloDoDossie } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { semInquilino } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { Dossie } from "@/lib/tipos";
import { SEM_CERTIDAO } from "./dossie";
import { BarraDaEscolha } from "./escolhas";
import { EscolherCertidoes } from "./escolherCertidoes";
import { EscolherDocumentos } from "./escolherDocumentos";
import { usePosso } from "./ficha";
import { Botao } from "./ui";

export type PassoDaEscolha = "documentos" | "certidoes";

/**
 * O contrato ou o card na tela, com o dossiê que ainda não existe no banco. O rascunho dele fica junto
 * do que foi digitado, no aparelho, e só vira dossiê quando a escolha termina e o cadastro está salvo.
 */
export type ComDossieNovo<T> = T & { dossieNovo?: Dossie };
export function semDossieNovo<T extends object>(x: ComDossieNovo<T>): T {
  const { dossieNovo: _, ...resto } = x;
  return resto as T;
}

/** O rascunho do dossiê com as pessoas de agora; sem ninguém com nome, não há de quem pedir certidão */
export function comDossieNovo<T extends { id: string }>(x: ComDossieNovo<T>, partes: Partes): ComDossieNovo<T> {
  const pessoas = partesDoDossie(partes, novoId);
  if (!pessoas.length) return semDossieNovo(x);
  const base = x.dossieNovo ?? montarDossie({ titulo: "", origem: "locacao", origemId: x.id, partes: pessoas }, novoId);
  return { ...x, dossieNovo: { ...acompanharPessoas(base, pessoas, novoId), titulo: tituloDoDossie(partes), origemId: x.id } };
}

/** Grava o dossiê escolhido antes de o contrato existir. Sem certidão marcada, o contrato fica sem dossiê. */
export function gravarDossieNovo<T extends { id: string }>(x: ComDossieNovo<T>, partes: Partes) {
  if (!x.dossieNovo) return;
  const ds = comDossieNovo(x, partes).dossieNovo;
  if (!ds?.certidoes.length) return;
  acao().salvar("dossies", ds);
  acao().registrar("Jurídico", `abriu o dossiê de ${partes.inquilino.nome || partes.imovel}`);
}

/**
 * O passo da escolha aberto num contrato ou card. No cadastro novo ela emenda os documentos nas
 * certidões; em quem já escolheu os documentos, abre só o que foi pedido.
 */
export function useEscolhaDoContrato<T extends { id: string }>(
  ed: ComDossieNovo<T> | null,
  setEd: Dispatch<SetStateAction<ComDossieNovo<T> | null>>,
  { partes, existe, doss }: { partes: Partes | null; existe: boolean; doss?: Dossie },
) {
  const gravaDossie = usePosso("dossies", true);
  const [passo, setPasso] = useState<PassoDaEscolha | null>(null);
  const [emenda, setEmenda] = useState(false);
  const comCertidoes = gravaDossie && !!partes && partesDoDossie(partes, novoId).length > 0 && (!doss || certidoesPorEscolher(doss));

  const irPara = (p: PassoDaEscolha | null) => {
    if (p === "certidoes" && !doss && partes) setEd((x) => x && comDossieNovo(x, partes));
    setPasso(p);
  };
  const abrir = (p: PassoDaEscolha) => {
    setEmenda(p === "documentos" && comCertidoes && !!partes && faltaEscolher(partes));
    irPara(p);
  };
  const concluirCertidoes = () => {
    const ds = doss ?? ed?.dossieNovo;
    if (!ds || !ed || !partes) return setPasso(null);
    if (doss && !doss.certidoes.length) return acao().avisar(SEM_CERTIDAO, "erro");
    const pronto = { ...ds, selecao: { feita: acao().feito() } };
    if (doss) acao().salvar("dossies", pronto);
    else if (existe) {
      gravarDossieNovo({ ...ed, dossieNovo: pronto }, partes);
      setEd((x) => x && semDossieNovo(x));
    } else setEd((x) => x && { ...x, dossieNovo: pronto });
    acao().avisar(ds.certidoes.length ? "Certidões escolhidas. Elas ficam na aba Dossiê." : "Nenhuma certidão marcada: sem dossiê por enquanto.");
    setPasso(null);
  };
  return {
    passo,
    abrir,
    fechar: () => setPasso(null),
    tela: {
      passo,
      emenda,
      ds: doss ?? ed?.dossieNovo,
      onCertidoes: (ds: Dossie) => (doss ? acao().salvar("dossies", ds) : setEd((x) => x && { ...x, dossieNovo: ds })),
      onPasso: irPara,
      onConcluirCertidoes: concluirCertidoes,
    },
  };
}

function Topo({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  const r = useRef<HTMLHeadingElement>(null);
  // a tela trocou de assunto: o leitor de tela ouve o título novo, e a lista começa do topo
  useEffect(() => {
    r.current?.focus();
    r.current?.scrollIntoView({ block: "end" });
  }, []);
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6">
      <h3 ref={r} tabIndex={-1} className="text-[17px] font-semibold outline-none">
        {titulo}
      </h3>
      {nota && <span className="text-[13px] tabular-nums text-cinza">{nota}</span>}
      <p className="w-full text-[13px] text-cinza">{children}</p>
    </div>
  );
}

/** A escolha do que obter, ocupando a tela: os documentos e, no cadastro novo, as certidões do dossiê logo depois */
export function EscolhaDoContrato({
  partes,
  onEscolha,
  passo,
  emenda,
  ds,
  onCertidoes,
  onPasso,
  onConcluirCertidoes,
}: ReturnType<typeof useEscolhaDoContrato>["tela"] & { partes: Partes; onEscolha: (e: EscolhaDocs) => void }) {
  const documentos = useSarto((s) => s.dados.documentos);
  const nota = (n: 1 | 2) => (emenda ? `Etapa ${n} de 2` : undefined);
  if (passo === "certidoes") {
    if (!ds) return null;
    const aEmitir = resumoDossie(ds.certidoes).pendentes;
    return (
      <div key="certidoes">
        <Topo titulo="Quais certidões este dossiê precisa?" nota={nota(2)}>
          Já vêm marcadas as de uso comum. Desmarque o que não vai pedir. Dá para mudar depois, na aba Dossiê.
        </Topo>
        <EscolherCertidoes ds={ds} onMuda={onCertidoes} />
        <BarraDaEscolha>
          {emenda ? (
            <Botao icone={ArrowLeft} onClick={() => onPasso("documentos")}>
              <span className="max-sm:sr-only">Voltar aos documentos</span>
            </Botao>
          ) : (
            <Botao onClick={() => onPasso(null)}>Escolher depois</Botao>
          )}
          <Botao tom="cheio" icone={Check} className="max-sm:flex-1" onClick={onConcluirCertidoes}>
            Concluir: {aEmitir} a emitir
          </Botao>
        </BarraDaEscolha>
      </div>
    );
  }
  const aObter = resumoDocumentos(situacaoDocumentos(partes, documentos).filter((x) => !x.item.dado)).faltam;
  const concluir = (depois: PassoDaEscolha | null) => {
    onEscolha(concluirEscolha(partes, acao().feito()));
    onPasso(depois);
  };
  return (
    <div key="documentos">
      <Topo titulo={`Quais documentos este ${semInquilino(partes) ? "imóvel" : "contrato"} precisa?`} nota={nota(1)}>
        A lista já vem marcada pelo caso: {semInquilino(partes) ? "" : "garantia, "}mobília e pessoa física ou empresa. Desmarque o que não vai pedir. Dá para mudar depois.
      </Topo>
      <EscolherDocumentos partes={partes} onMuda={onEscolha} />
      <BarraDaEscolha>
        {emenda ? (
          <>
            <Botao tom="cheio" icone={ArrowRight} className="max-sm:flex-1" onClick={() => concluir("certidoes")}>
              Continuar para certidões
            </Botao>
            <Botao tom="texto" onClick={() => concluir(null)}>
              Concluir sem certidões: {aObter} a obter
            </Botao>
          </>
        ) : (
          <Botao tom="cheio" icone={Check} className="max-sm:flex-1" onClick={() => concluir(null)}>
            Concluir: {aObter} a obter
          </Botao>
        )}
        <Botao tom="texto" className="sm:ml-auto" onClick={() => onPasso(null)}>
          Escolher depois
        </Botao>
      </BarraDaEscolha>
    </div>
  );
}
