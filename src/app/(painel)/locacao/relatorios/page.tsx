"use client";
import { Check, ChevronLeft, ChevronRight, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GraficoClicavel } from "@/componentes/grafico";
import { Botao, Cabecalho, Cartao, Copiar, Nota, Selo, type Tom, Vazio } from "@/componentes/ui";
import { brCompLongo, competencia, hoje, maisComp } from "@/lib/datas";
import { graficosLocacao, porContrato } from "@/lib/graficosLocacao";
import { type Estado, geral, type Indicador, relatorioLocacao } from "@/lib/relatorioLocacao";
import { useSarto } from "@/lib/store";

const TOM: Record<Estado, Tom> = { ok: "ok", atencao: "alerta", fora: "erro", sem_dado: "neutro" };
const ROTULO: Record<Estado, string> = { ok: "No lugar", atencao: "Atenção", fora: "Fora do lugar", sem_dado: "Sem dado" };
const GRUPOS: Indicador["grupo"][] = ["Dinheiro", "Repasse", "Carteira", "Proteção", "Atendimento"];

export default function Relatorios() {
  const { dados, regras } = useSarto();
  const [comp, setComp] = useState(competencia(hoje()));
  const r = useMemo(() => relatorioLocacao(dados, regras, comp), [dados, regras, comp]);
  const graficos = useMemo(() => graficosLocacao(dados, regras, comp), [dados, regras, comp]);
  const pc = useMemo(() => porContrato(r, dados.contratos), [r, dados.contratos]);
  const contexto = `Locação, ${brCompLongo(comp)}`;
  const g = geral(r);
  const foraN = r.fora.filter((f) => f.gravidade === "fora").length;
  const resumo = [
    `Locação, ${brCompLongo(comp)}: ${r.ativos} contratos.`,
    ...r.indicadores.filter((i) => i.estado !== "sem_dado").map((i) => `${i.estado === "ok" ? "✓" : i.estado === "fora" ? "✗" : "!"} ${i.nome}: ${i.valor}`),
    "",
    r.fora.length ? `Fora do lugar (${r.fora.length}):` : "Nada fora do lugar.",
    ...r.fora.slice(0, 20).map((f) => `- ${f.imovel}: ${f.texto}`),
  ].join("\n");

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO RELATÓRIOS"
        titulo="Relatório da locação"
        texto="O que está fora do lugar e o que está certo em cada contrato, os gráficos do mês e os indicadores com a meta. Clique numa barra para ver os contratos."
      >
        <Copiar texto={resumo} pequeno={false}>
          Copiar resumo
        </Copiar>
        <Botao className="nao-imprime" onClick={() => window.print()}>
          <Printer size={16} aria-hidden /> Imprimir
        </Botao>
      </Cabecalho>

      <div className="nao-imprime mb-6 flex items-center gap-2">
        <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
          <ChevronLeft size={16} />
        </Botao>
        <span className="min-w-44 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
        <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
          <ChevronRight size={16} />
        </Botao>
      </div>

      {r.ativos === 0 ? (
        <Vazio
          acao={
            <Link href="/locacao" className="underline underline-offset-4">
              Cadastrar ou importar contratos
            </Link>
          }
        >
          O relatório nasce dos contratos, cobranças e repasses do painel. Ainda não há contrato ativo.
        </Vazio>
      ) : (
        <>
          <section className={`mb-8 rounded-2xl p-5 sm:p-6 ${g === "fora" ? "bg-errof" : g === "atencao" ? "bg-alertaf" : "bg-okf"}`} aria-live="polite">
            <p className="text-[13px] font-semibold uppercase tracking-wide">Situação geral</p>
            <p className="mt-1 text-[22px] font-semibold leading-tight">
              {g === "ok" ? "Tudo no lugar" : g === "atencao" ? "No caminho, com pontos de atenção" : `${foraN} ${foraN === 1 ? "ponto fora" : "pontos fora"} do lugar`}
            </p>
            <p className="mt-1 text-[14px]">
              {r.ativos} contratos ativos · {r.indicadores.filter((i) => i.estado === "ok").length} de {r.indicadores.filter((i) => i.estado !== "sem_dado").length} indicadores na
              meta
            </p>
          </section>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <Cartao titulo={`Fora do lugar · ${pc.fora.length} ${pc.fora.length === 1 ? "contrato" : "contratos"}`}>
              {pc.fora.length === 0 ? (
                <p className="text-[13px] text-cinza">Nada fora do lugar neste mês.</p>
              ) : (
                <ul className="divide-y divide-linha text-[13px]">
                  {pc.fora.map((c) => (
                    <li key={c.id}>
                      <details>
                        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 py-1.5">
                          <span className="min-w-0 truncate font-medium">{c.imovel}</span>
                          <span className="flex shrink-0 gap-1">
                            {c.fora > 0 && <Selo tom="erro">{c.fora} agir</Selo>}
                            {c.atencao > 0 && <Selo tom="alerta">{c.atencao} olhar</Selo>}
                          </span>
                        </summary>
                        <ul className="mb-2 list-disc space-y-0.5 pl-5 text-cinza">
                          {c.itens.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
            <Cartao titulo={`Em ordem · ${pc.certos.length} ${pc.certos.length === 1 ? "contrato" : "contratos"}`}>
              {pc.certos.length === 0 ? (
                <p className="text-[13px] text-cinza">Todo contrato ativo tem algum ponto para olhar neste mês.</p>
              ) : (
                <details className="text-[13px]">
                  <summary className="flex min-h-11 cursor-pointer items-center">Ver os contratos sem nenhum ponto</summary>
                  <p className="pb-2 text-cinza">{pc.certos.join(" · ")}</p>
                </details>
              )}
              {r.certo.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-linha pt-3 text-[13px]">
                  {r.certo.map((c) => (
                    <li key={c} className="flex items-start gap-2">
                      <Check size={14} strokeWidth={2.4} className="mt-0.5 shrink-0 text-ok" aria-hidden />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>

          {GRUPOS.map((gr) => {
            const lista = r.indicadores.filter((i) => i.grupo === gr);
            const dele = graficos.filter((x) => x.grupo === gr);
            return (
              <section key={gr} className="mt-9">
                <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide">{gr}</h2>
                {dele.length > 0 && (
                  <div className="mb-4 grid gap-4 lg:grid-cols-2">
                    {dele.map((x) => (
                      <GraficoClicavel key={x.id} g={x} contexto={contexto} />
                    ))}
                  </div>
                )}
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {lista.map((i) => (
                    <li key={i.id} className="flex flex-col rounded-2xl border border-linha bg-giz p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium leading-snug">{i.nome}</p>
                        <Selo tom={TOM[i.estado]}>{ROTULO[i.estado]}</Selo>
                      </div>
                      <p className="mt-2 text-[17px] font-semibold tabular-nums leading-snug">{i.valor}</p>
                      <p className="mt-auto pt-3 text-[12px] text-cinza">
                        Meta: {i.meta}
                        <span className="block">{i.conta}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <div className="mt-8">
            <Nota>
              Os números vêm dos contratos, cobranças e repasses deste painel. Enquanto a cobrança e o repasse ficam no Jetimob, mantenha aqui a baixa e o repasse de cada mês para
              o relatório valer.
            </Nota>
          </div>
        </>
      )}
    </>
  );
}
