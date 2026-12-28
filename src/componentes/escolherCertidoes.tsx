"use client";
import { escolherCertidoes, opcoesDaParte } from "@/lib/certidoes";
import { novoId } from "@/lib/formato";
import type { Dossie } from "@/lib/tipos";
import { ColunasDeEscolha, GrupoDeEscolha } from "./escolhas";

/** Quais certidões o dossiê vai pedir, uma coluna por pessoa. Quem usa decide onde guardar: no dossiê ou no rascunho dele. */
export function EscolherCertidoes({ ds, onMuda }: { ds: Dossie; onMuda: (ds: Dossie) => void }) {
  const quantas = ds.partes.length;
  return (
    <ColunasDeEscolha grupos={quantas}>
      {ds.partes.map((p) => (
        <GrupoDeEscolha
          key={p.id}
          titulo={p.papel}
          sub={p.nome || "Sem nome"}
          sobra={quantas === 1 ? "colunas" : quantas === 2 ? "detalhe" : undefined}
          opcoes={opcoesDaParte(ds, p).map((o) => ({
            id: o.tipo,
            nome: o.nome,
            detalhe: o.orgao,
            marcada: o.marcada,
            ...(o.travada ? { travada: "Já solicitada ou com arquivo" } : {}),
          }))}
          onMuda={(tipos, sim) => onMuda(escolherCertidoes(ds, p, tipos, sim, novoId))}
        />
      ))}
    </ColunasDeEscolha>
  );
}
