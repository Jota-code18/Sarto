"use client";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { CampoNumero, Dinheiro } from "@/componentes/formulario";
import { Botao, estiloBotao } from "@/componentes/ui";
import { type Condicoes, cronograma, lerCarencia, temCondicoes } from "@/lib/condicoes";
import { br, maisMeses } from "@/lib/datas";
import { brl } from "@/lib/formato";
import type { Contrato, FaixaAluguel } from "@/lib/tipos";

const INDICES = ["IGP-M", "IPCA", "INPC"] as const;

/** O que o bloco lê: as condições e o que o cronograma precisa (início, pagamento, aluguel e fim) */
type Base = Condicoes & Pick<Contrato, "inicio" | "fim" | "pagamento" | "aluguel" | "indice">;

/**
 * Contrato atípico num bloco só: carência, aluguel escalonado, reajuste adiado, índice substituto e
 * multa de quem sai sem aviso. A cobrança, o repasse, a multa rescisória e os alertas leem daqui.
 * Serve ao contrato e ao card do funil (que leva as condições ao contrato quando ele é ativado);
 * semAviso tira o campo de aviso prévio quando a tela já tem o seu.
 */
export function CondicoesEspeciais({ k, onMuda, semAviso }: { k: Base; onMuda: (m: Condicoes) => void; semAviso?: boolean }) {
  const ids = { carencia: useId(), reajuste: useId(), substituto: useId(), aviso: useId(), multa: useId() };
  const [carencia, setCarencia] = useState((k.carencia ?? []).join(", "));
  useEffect(() => setCarencia((k.carencia ?? []).join(", ")), [k.carencia]);
  const faixas = k.faixas ?? [];
  const mudarFaixas = (fs: FaixaAluguel[]) => onMuda({ faixas: fs.length ? fs : undefined });
  const linhas = cronograma(k);
  const aberto = temCondicoes(k) || !!k.indiceSubstituto || !!k.multaSemAviso;

  return (
    <details className="rounded-xl border border-linha px-4 py-2" open={aberto}>
      <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold uppercase tracking-wide">Condições especiais</summary>
      <div className="space-y-5 pb-3">
        <p className="text-[13px] text-cinza">Para contrato fora do padrão. O nº do aluguel conta da primeira cobrança: no pagamento antecipado, o 1º é o pago na assinatura.</p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.carencia} className="mb-1 block text-[12px] font-medium">
              Carência (nº dos aluguéis sem cobrança)
            </label>
            <input
              id={ids.carencia}
              className="campo"
              placeholder="Ex.: 2 ou 2 a 3"
              value={carencia}
              onChange={(e) => setCarencia(e.target.value)}
              onBlur={() => {
                const c = lerCarencia(carencia);
                onMuda({ carencia: c.length ? c : undefined });
              }}
            />
            <p className="mt-1 text-[12px] text-cinza">Só o aluguel fica de fora. Condomínio, IPTU e contas continuam.</p>
          </div>
          <div>
            <label htmlFor={ids.reajuste} className="mb-1 block text-[12px] font-medium">
              Primeiro reajuste em
            </label>
            <input id={ids.reajuste} type="date" className="campo" value={k.primeiroReajuste ?? ""} onChange={(e) => onMuda({ primeiroReajuste: e.target.value || undefined })} />
            <p className="mt-1 text-[12px] text-cinza">Antes dessa data o painel não pede reajuste. Depois, anual pelo {k.indice}.</p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-[12px] font-medium">Aluguel escalonado</legend>
          {faixas.length === 0 && <p className="mb-2 text-[13px] text-cinza">Sem faixas: vale o aluguel do contrato o tempo todo.</p>}
          <ul className="space-y-2">
            {faixas.map((f, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a faixa não tem id e o nº dela muda enquanto se digita
              <li key={i} className="flex flex-wrap items-end gap-3">
                <div>
                  <span className="mb-1 block text-[12px]">A partir do aluguel nº</span>
                  <CampoNumero
                    id={`faixa-mes-${i}`}
                    rotulo={`Faixa ${i + 1}: a partir do aluguel nº`}
                    className="w-24"
                    valor={f.aPartirDoMes}
                    onMuda={(v) => mudarFaixas(faixas.map((x, j) => (j === i ? { ...x, aPartirDoMes: Math.max(1, Math.round(v)) } : x)))}
                  />
                </div>
                <div>
                  <label htmlFor={`faixa-valor-${i}`} className="mb-1 block text-[12px]">
                    Aluguel
                  </label>
                  <Dinheiro id={`faixa-valor-${i}`} className="w-36" valor={f.aluguel} onMuda={(v) => mudarFaixas(faixas.map((x, j) => (j === i ? { ...x, aluguel: v } : x)))} />
                </div>
                <button type="button" className={estiloBotao("texto", true)} aria-label={`Tirar a faixa ${i + 1}`} onClick={() => mudarFaixas(faixas.filter((_, j) => j !== i))}>
                  <X size={14} aria-hidden /> Tirar
                </button>
              </li>
            ))}
          </ul>
          <Botao
            pequeno
            className="mt-2"
            onClick={() => {
              const ult = faixas[faixas.length - 1];
              mudarFaixas([...faixas, ult ? { aPartirDoMes: ult.aPartirDoMes + 12, aluguel: ult.aluguel } : { aPartirDoMes: 1, aluguel: k.aluguel }]);
            }}
          >
            <Plus size={14} /> Faixa
          </Botao>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={ids.substituto} className="mb-1 block text-[12px] font-medium">
              Índice substituto
            </label>
            <select
              id={ids.substituto}
              className="campo"
              value={k.indiceSubstituto ?? ""}
              onChange={(e) => onMuda({ indiceSubstituto: (e.target.value || undefined) as Condicoes["indiceSubstituto"] })}
            >
              <option value="">Nenhum</option>
              {INDICES.filter((x) => x !== k.indice).map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          {!semAviso && (
            <div>
              <span className="mb-1 block text-[12px] font-medium">Aviso prévio para sair (dias)</span>
              <CampoNumero id={ids.aviso} rotulo="Aviso prévio para sair (dias)" valor={k.avisoPrevioDias ?? 0} onMuda={(v) => onMuda({ avisoPrevioDias: v || undefined })} />
            </div>
          )}
          <div>
            <span className="mb-1 block text-[12px] font-medium">Sem aviso: multa em aluguéis</span>
            <CampoNumero id={ids.multa} rotulo="Multa de quem sai sem aviso, em aluguéis" valor={k.multaSemAviso ?? 0} onMuda={(v) => onMuda({ multaSemAviso: v || undefined })} />
          </div>
        </div>

        {(k.faixas?.length || k.carencia?.length) && linhas.length > 0 ? (
          <div>
            <h4 className="mb-1 text-[12px] font-semibold uppercase tracking-wide">Como fica o aluguel</h4>
            <ul className="divide-y divide-linha text-[13px]">
              {linhas.map((l) => (
                <li key={l.de} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span>
                    {l.de === l.ate ? `Aluguel nº ${l.de}` : `Aluguéis nº ${l.de} a ${l.ate}`}
                    <span className="block text-[12px] text-cinza">
                      de {br(l.desde)} a {br(maisMeses(l.desde, l.ate - l.de + 1))}
                    </span>
                  </span>
                  <b className="tabular-nums">{l.carencia ? "carência" : brl(l.aluguel)}</b>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[12px] text-cinza">A multa rescisória em % soma os aluguéis que faltam por faixa. O painel avisa 45 dias antes de cada mudança de valor.</p>
          </div>
        ) : null}
      </div>
    </details>
  );
}
