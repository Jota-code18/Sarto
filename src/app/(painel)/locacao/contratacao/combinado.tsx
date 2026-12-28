"use client";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Botao, cx } from "@/componentes/ui";
import { br } from "@/lib/datas";
import { combinarEtapa, escolhidosDa, PERFIS_DO_FUNIL, responsaveisDa } from "@/lib/prazosEtapa";
import { PERFIS } from "@/lib/regras";
import type { ContratacaoLocacao, EtapaCombinada } from "@/lib/tipos";

/** Quem cuida da etapa e até quando. Sem ninguém escolhido, mostra o padrão; a escolha vale só para este card. */
export function CombinadoDaEtapa({ card, etapa, nome, onMuda }: { card: ContratacaoLocacao; etapa: string; nome: string; onMuda: (etapas: ContratacaoLocacao["etapas"]) => void }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const escolhidos = escolhidosDa(card, etapa);
  const prazo = card.etapas?.[etapa]?.prazo;
  const mudar = (x: EtapaCombinada) => onMuda(combinarEtapa(card, etapa, { responsaveis: escolhidos, prazo, ...x }));
  return (
    <div className="mb-2 text-[13px]">
      <p className="flex flex-wrap items-center gap-x-3 text-cinza">
        <span>
          Com{" "}
          {responsaveisDa(card, etapa)
            .map((p) => PERFIS[p].nome)
            .join(" e ")}
          {prazo ? `, até ${br(prazo)}` : ""}
        </span>
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={id}
          aria-label={`Responsáveis e prazo: ${nome}`}
          className="flex min-h-11 items-center gap-1 underline underline-offset-4 hover:text-tinta"
          onClick={() => setAberto(!aberto)}
        >
          Responsáveis e prazo
          <ChevronDown size={14} aria-hidden className={cx("transition-transform", aberto && "rotate-180")} />
        </button>
      </p>
      {aberto && (
        <div id={id} className="space-y-3 rounded-[var(--radius-cartao)] border border-linha p-4">
          <fieldset>
            <legend className="text-[12px] font-medium">Quem cuida desta etapa (pode ser mais de um)</legend>
            <div className="mt-1 flex flex-wrap gap-x-5">
              {PERFIS_DO_FUNIL.map((p) => (
                <label key={p} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-[18px] accent-carvao"
                    checked={escolhidos.includes(p)}
                    onChange={(e) => mudar({ responsaveis: e.target.checked ? [...escolhidos, p] : escolhidos.filter((x) => x !== p) })}
                  />
                  <span>
                    {PERFIS[p].nome} <span className="text-cinza">({PERFIS[p].area})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[12px] font-medium">
              Prazo da etapa
              <input type="date" className="campo mt-1" value={prazo ?? ""} onChange={(e) => mudar({ prazo: e.target.value || undefined })} />
            </label>
            {(prazo || escolhidos.length > 0) && (
              <Botao pequeno tom="texto" onClick={() => onMuda(combinarEtapa(card, etapa, {}))}>
                Voltar ao padrão
              </Botao>
            )}
          </div>
          <p className="text-[12px] text-cinza">O lembrete aparece no Início de quem cuida da etapa. Salve o card para guardar.</p>
        </div>
      )}
    </div>
  );
}
