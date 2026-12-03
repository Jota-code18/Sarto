"use client";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GruposDoMes, PontosDoMes } from "@/componentes/indicadores";
import { Botao, Cabecalho, Copiar, Nota, Vazio } from "@/componentes/ui";
import { brCompLongo, competencia, hoje, maisComp } from "@/lib/datas";
import { graficosLocacao } from "@/lib/graficosLocacao";
import { GRUPOS_RELATORIO, geral, recorte, relatorioLocacao } from "@/lib/relatorioLocacao";
import { useSarto } from "@/lib/store";

export default function Relatorios() {
  const { dados, regras } = useSarto();
  const [comp, setComp] = useState(competencia(hoje()));
  // recebimento, inadimplência e repasse ficam no Resultado da locação
  const r = useMemo(() => recorte(relatorioLocacao(dados, regras, comp), GRUPOS_RELATORIO), [dados, regras, comp]);
  const graficos = useMemo(() => graficosLocacao(dados, regras, comp), [dados, regras, comp]);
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
        texto="Carteira, proteção e atendimento: o que está fora do lugar em cada contrato, os gráficos e os indicadores com a meta. Recebimento, inadimplência e repasse ficam no Resultado da locação."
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

          <PontosDoMes r={r} contratos={dados.contratos} />
          <GruposDoMes r={r} graficos={graficos} grupos={GRUPOS_RELATORIO} contexto={contexto} />
          <div className="mt-8">
            <Nota>Os números vêm dos contratos, cobranças, seguros e chamados deste painel.</Nota>
          </div>
        </>
      )}
    </>
  );
}
