"use client";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { CampoNumero, Dinheiro } from "@/componentes/formulario";
import { Botao, cx } from "@/componentes/ui";
import { type Condicoes, cronograma, faltaNasFaixas, lerCarencia, maisUmValor, temCondicoes, totalDeAlugueis } from "@/lib/condicoes";
import { br, maisMeses } from "@/lib/datas";
import { brl } from "@/lib/formato";
import type { Contrato, FaixaAluguel } from "@/lib/tipos";

const INDICES = ["IGP-M", "IPCA", "INPC"] as const;

/** O que o bloco lê: as condições e o que o cronograma precisa (início, pagamento, aluguel e fim) */
type Base = Condicoes & Pick<Contrato, "inicio" | "fim" | "pagamento" | "aluguel" | "indice">;

/** O contrato inteiro em trechos, com as datas, para conferir antes de salvar */
function Cronograma({ k }: { k: Base }) {
  const linhas = cronograma(k);
  if (!linhas.length) return <p className="text-[12px] text-cinza">Com o início e o prazo preenchidos, aparece aqui quanto vale cada mês.</p>;
  return (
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
            <b className="tabular-nums">{l.carencia ? "carência" : l.aluguel > 0 ? brl(l.aluguel) : "sem valor"}</b>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[12px] text-cinza">A multa rescisória em % soma os aluguéis que faltam, cada um com o seu valor. O painel avisa 45 dias antes de cada mudança.</p>
    </div>
  );
}

/**
 * Mais de um valor de aluguel no mesmo contrato, ao lado do campo Aluguel (que é o 1º valor). Serve ao
 * contrato e ao card do funil. Trocar para "Um valor só" e voltar traz de volta o que já foi digitado.
 */
export function AluguelEscalonado({ k, onMuda }: { k: Base; onMuda: (m: Condicoes) => void }) {
  const id = useId();
  const [guardadas, setGuardadas] = useState<FaixaAluguel[]>([]);
  const faixas = k.faixas ?? [];
  const escalonado = faixas.length > 0;
  const mudar = (fs: FaixaAluguel[]) => onMuda({ faixas: fs.length ? fs : undefined });
  const mudarUma = (i: number, m: Partial<FaixaAluguel>) => mudar(faixas.map((x, j) => (j === i ? { ...x, ...m } : x)));
  const total = totalDeAlugueis(k);
  const falta = faltaNasFaixas(faixas);

  return (
    <fieldset className="space-y-4 rounded-xl border border-linha px-4 py-3">
      <legend className="sr-only">Valores do aluguel</legend>
      <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px]">
          <input
            type="radio"
            name={`${id}-tipo`}
            className="size-[18px] accent-carvao"
            checked={!escalonado}
            onChange={() => {
              setGuardadas(faixas);
              mudar([]);
            }}
          />
          Um valor só
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px]">
          <input
            type="radio"
            name={`${id}-tipo`}
            className="size-[18px] accent-carvao"
            checked={escalonado}
            onChange={() => mudar(guardadas.length ? guardadas : maisUmValor([]))}
          />
          Escalonado (mais de um valor)
        </label>
      </div>
      {escalonado && (
        <>
          <p className="text-[13px] text-cinza">
            O contrato começa com o valor do campo Aluguel{k.aluguel > 0 ? ` (${brl(k.aluguel)})` : ""}. Abaixo, os valores seguintes e o aluguel em que cada um começa. O nº conta
            da primeira cobrança: depois de um ano, é o 13.
          </p>
          <ul className="space-y-4">
            {faixas.map((f, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a faixa não tem id e o nº dela muda enquanto se digita
              <li key={i}>
                <div className="flex items-end gap-2">
                  <div className="w-28 shrink-0">
                    <label htmlFor={`${id}-mes-${i}`} className="mb-1 block text-[12px] font-medium">
                      Do aluguel nº
                    </label>
                    <CampoNumero
                      id={`${id}-mes-${i}`}
                      rotulo={`${i + 2}º valor: do aluguel nº`}
                      valor={f.aPartirDoMes}
                      onMuda={(v) => mudarUma(i, { aPartirDoMes: Math.max(2, Math.round(v)) })}
                    />
                  </div>
                  <div className="min-w-0 max-w-48 flex-1">
                    <label htmlFor={`${id}-valor-${i}`} className="mb-1 block text-[12px] font-medium">
                      {i + 2}º valor do aluguel
                    </label>
                    <Dinheiro id={`${id}-valor-${i}`} valor={f.aluguel} onMuda={(v) => mudarUma(i, { aluguel: v })} />
                  </div>
                  <Botao tom="texto" pequeno icone={X} aria-label={`Tirar o ${i + 2}º valor`} onClick={() => mudar(faixas.filter((_, j) => j !== i))} />
                </div>
                {total > 0 && (
                  <p className={cx("mt-1 text-[12px]", f.aPartirDoMes > total ? "text-alerta" : "text-cinza")}>
                    {f.aPartirDoMes > total
                      ? `O contrato tem ${total} aluguéis: este valor não chega a valer.`
                      : `Vale de ${br(maisMeses(k.inicio, f.aPartirDoMes - 1))} em diante`}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Botao
            pequeno
            icone={Plus}
            onClick={() => {
              mudar(maisUmValor(faixas));
              // o foco vai para o valor novo, pronto para digitar
              requestAnimationFrame(() => document.getElementById(`${id}-valor-${faixas.length}`)?.focus());
            }}
          >
            Outro valor
          </Botao>
          {falta.length > 0 && (
            <p data-falta className="text-[13px] text-erro">
              Falta: {falta.join("; ")}.
            </p>
          )}
          <Cronograma k={k} />
          <p className="text-[12px] text-cinza">
            O reajuste anual pelo {k.indice} continua à parte. Se ele só começa depois, preencha “Primeiro reajuste em”, em Condições especiais.
          </p>
        </>
      )}
    </fieldset>
  );
}

/**
 * Contrato atípico num bloco só: carência, reajuste adiado, índice substituto e multa de quem sai sem
 * aviso. A cobrança, o repasse, a multa rescisória e os alertas leem daqui.
 * Serve ao contrato e ao card do funil (que leva as condições ao contrato quando ele é ativado);
 * semAviso tira o campo de aviso prévio quando a tela já tem o seu.
 */
export function CondicoesEspeciais({ k, onMuda, semAviso }: { k: Base; onMuda: (m: Condicoes) => void; semAviso?: boolean }) {
  const ids = { carencia: useId(), reajuste: useId(), substituto: useId(), aviso: useId(), multa: useId() };
  const [carencia, setCarencia] = useState((k.carencia ?? []).join(", "));
  useEffect(() => setCarencia((k.carencia ?? []).join(", ")), [k.carencia]);

  return (
    <details className="rounded-xl border border-linha px-4 py-2" open={temCondicoes(k)}>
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

        {/* escalonado: o cronograma já aparece ao lado do aluguel */}
        {!k.faixas?.length && !!k.carencia?.length && <Cronograma k={k} />}
      </div>
    </details>
  );
}
