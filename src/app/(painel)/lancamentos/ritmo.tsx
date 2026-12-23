"use client";
import { useEffect, useState } from "react";
import { Botao, Colunas, Escolha, Fita, Gaveta, Nota, Vazio } from "@/componentes/ui";
import { br, brCurto, hojeNoBrasil } from "@/lib/datas";
import type { SituacaoAoVivo } from "@/lib/espelho";
import { num } from "@/lib/formato";
import { type LeituraDoDia, ocupadasDe, ritmoDe } from "@/lib/ritmo";
import type { Empreendimento } from "@/lib/tipos";

const JANELAS = [
  { id: "7", nome: "Últimos 7 dias" },
  { id: "30", nome: "Últimos 30 dias" },
  { id: "90", nome: "Últimos 90 dias" },
];
const unidades = (n: number) => `${n} ${n === 1 ? "unidade" : "unidades"}`;
/** quantas colunas cabem no celular sem rolagem */
const COLUNAS = 14;

/** O que está saindo no prédio inteiro, com a leitura que o painel guarda toda noite e a de agora */
export function GavetaRitmo({ e, aoVivo, onFecha }: { e: Empreendimento; aoVivo: SituacaoAoVivo | null; onFecha: () => void }) {
  const [janela, setJanela] = useState("30");
  const [leituras, setLeituras] = useState<LeituraDoDia[] | null>(null);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: "vez" pede a leitura de novo
  useEffect(() => {
    let vivo = true;
    setErro("");
    fetch(`/api/dados/ritmo?id=${encodeURIComponent(e.id)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || "Não consegui ler o histórico de vendas.");
        if (vivo) setLeituras(j.leituras ?? []);
      })
      .catch((x: Error) => vivo && setErro(x.message));
    return () => {
      vivo = false;
    };
  }, [e.id, vez]);

  const r =
    leituras && aoVivo && e.tabela ? ritmoDe(leituras, e.tabela, { dia: hojeNoBrasil(), ocupadas: ocupadasDe(aoVivo), vagas: aoVivo.vagasOcupadas.length }, Number(janela)) : null;
  return (
    <Gaveta aberta larga titulo="Ritmo de vendas" sub={`${e.nome}, o prédio inteiro`} onFecha={onFecha}>
      {erro ? (
        <Nota tom="alerta">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {erro}
            <Botao pequeno onClick={() => setVez(vez + 1)}>
              Tentar de novo
            </Botao>
          </span>
        </Nota>
      ) : !leituras ? (
        <p className="text-[14px] text-cinza" role="status">
          Lendo o histórico…
        </p>
      ) : !aoVivo ? (
        <Vazio>A situação do site ainda não foi lida. Use "Ler agora" no card e abra de novo.</Vazio>
      ) : (
        <div className="space-y-7">
          <Escolha rotulo="Período" valor={janela} onMuda={setJanela} opcoes={JANELAS} />
          {!r ? (
            <Vazio>O painel guarda uma leitura por noite. O ritmo aparece a partir da segunda leitura, amanhã.</Vazio>
          ) : (
            <>
              <div>
                <p className="text-[22px] leading-tight font-light">
                  {r.sairam.length ? `${unidades(r.sairam.length)} ${r.sairam.length === 1 ? "saiu" : "saíram"}` : "Nenhuma unidade saiu"} desde {br(r.desde)}
                </p>
                <p className="mt-1 text-[14px] text-cinza">
                  {r.voltaram.length > 0 &&
                    `${unidades(r.voltaram.length)} ${r.voltaram.length === 1 ? "voltou" : "voltaram"} a ficar ${r.voltaram.length === 1 ? "livre" : "livres"}: ${r.voltaram.join(", ")}. `}
                  {r.dias >= 7 ? `Média de ${num(r.porSemana, 1)} por semana.` : "A média por semana aparece com 7 dias de leitura."}
                  {r.semanas !== null && ` Neste ritmo, as livres acabam em cerca de ${r.semanas} ${r.semanas === 1 ? "semana" : "semanas"}.`}
                </p>
              </div>
              <section>
                <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide">O que sai mais rápido</h3>
                <ul className="space-y-4">
                  {r.tipologias.map((t) => (
                    <li key={t.nome}>
                      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[14px]">
                        <span>{t.nome}</span>
                        <span className="text-[13px] text-cinza tabular-nums">
                          {t.livresAntes ? `${t.sairam} de ${t.livresAntes} livres (${num((t.sairam / t.livresAntes) * 100)}%)` : "nenhuma livre no período"}
                        </span>
                      </div>
                      <Fita parte={t.sairam} total={t.livresAntes} />
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide">Unidades reservadas ou vendidas, por dia</h3>
                <Colunas dados={r.linha.slice(-COLUNAS).map((l) => ({ nome: brCurto(l.dia), valor: l.ocupadas }))} formato={(v) => String(v)} />
              </section>
            </>
          )}
        </div>
      )}
    </Gaveta>
  );
}
