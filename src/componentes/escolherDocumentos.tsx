"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { type Dono, type EscolhaDocs, escolherDocs, GRUPOS_DOC, incluirExtra, type Partes, situacaoDocumentos, tirarExtra } from "@/lib/documentos";
import { certidaoPeloNome } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { semInquilino } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { DocExtra } from "@/lib/tipos";
import { ColunasDeEscolha, GrupoDeEscolha } from "./escolhas";
import { Botao } from "./ui";

const DONOS_EXTRA: DocExtra["dono"][] = ["inquilino", "proprietario", "imovel", "fiador", "contrato"];

/**
 * Quais documentos este contrato vai pedir. A lista já vem marcada pelo caso (garantia, mobília,
 * pessoa física ou jurídica); a equipe tira o que não precisa. Cada marca vai direto para o contrato.
 */
export function EscolherDocumentos({ partes, onMuda }: { partes: Partes; onMuda: (e: EscolhaDocs) => void }) {
  const documentos = useSarto((s) => s.dados.documentos);
  const { feito, avisar } = acao();
  const [nome, setNome] = useState("");
  const deQuem = semInquilino(partes) ? DONOS_EXTRA.filter((d) => d === "proprietario" || d === "imovel") : DONOS_EXTRA;
  const [dono, setDono] = useState<DocExtra["dono"]>(deQuem[0]);
  // e-mail, telefone e Pix são conferidos pelos dados, e o que a Sarto faz não se pede a ninguém: não há o que escolher
  const s = situacaoDocumentos(partes, documentos).filter((x) => !x.item.dado && !x.item.daSarto);
  const extras = partes.docsSelecao?.extras ?? [];
  const grupos = (Object.keys(GRUPOS_DOC) as Dono[]).filter((g) => s.some((x) => x.item.dono === g));

  const incluir = () => {
    const n = nome.trim();
    if (!n) return;
    if (certidaoPeloNome(n, "PF")) return avisar("Certidão é escolhida na aba Dossiê, não aqui.", "erro");
    onMuda(incluirExtra(partes, { id: novoId(), nome: n, dono }));
    setNome("");
  };

  return (
    <ColunasDeEscolha grupos={grupos.length + 1}>
      {grupos.map((g) => {
        const doGrupo = s.filter((x) => x.item.dono === g);
        return (
          <GrupoDeEscolha
            key={g}
            titulo={GRUPOS_DOC[g]}
            opcoes={doGrupo.map((x) => ({
              id: x.item.id,
              nome: x.item.nome,
              marcada: x.estado !== "dispensado" && x.estado !== "opcional",
              ...(x.estado === "ok" ? { travada: "Já está no painel" } : {}),
            }))}
            onMuda={(ids, sim) =>
              onMuda(
                escolherDocs(
                  partes,
                  doGrupo.map((x) => x.item).filter((i) => ids.includes(i.id)),
                  sim,
                  feito(),
                ),
              )
            }
          />
        );
      })}
      <section>
        <h4 className="flex min-h-8 items-center border-b border-linha text-[13px] font-semibold uppercase tracking-wide">Fora da lista</h4>
        {extras.length > 0 && (
          <ul>
            {extras.map((x) => (
              <li key={x.id} className="flex items-center gap-3 text-[13px]">
                <span className="min-w-0 flex-1">
                  {x.nome} <span className="text-[12px] text-cinza">({GRUPOS_DOC[x.dono]})</span>
                </span>
                <button
                  type="button"
                  aria-label={`Tirar ${x.nome}`}
                  className="grid size-8 place-items-center rounded-full hover:bg-linho pointer-coarse:size-11"
                  onClick={() => onMuda(tirarExtra(partes, x.id))}
                >
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="w-full text-[12px] font-medium">
            Documento só deste {semInquilino(partes) ? "imóvel" : "contrato"}
            <input
              className="campo mt-1"
              value={nome}
              maxLength={80}
              placeholder="Ex.: pacto antenupcial"
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                incluir();
              }}
            />
          </label>
          <label className="min-w-32 flex-1 text-[12px] font-medium">
            De quem
            <select className="campo mt-1" value={dono} onChange={(e) => setDono(e.target.value as DocExtra["dono"])}>
              {deQuem.map((d) => (
                <option key={d} value={d}>
                  {GRUPOS_DOC[d]}
                </option>
              ))}
            </select>
          </label>
          <Botao icone={Plus} falta={[!nome.trim() && `documento só deste ${semInquilino(partes) ? "imóvel" : "contrato"}`]} onClick={incluir}>
            Incluir
          </Botao>
        </div>
      </section>
    </ColunasDeEscolha>
  );
}
