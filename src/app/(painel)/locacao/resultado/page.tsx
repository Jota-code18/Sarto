"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { TabelaExportavel } from "@/componentes/grafico";
import { GruposDoMes, PontosDoMes } from "@/componentes/indicadores";
import { Botao, Cabecalho, Cartao, Colunas, Nota, Numero, Numeros, Tabela, Vazio } from "@/componentes/ui";
import { brComp, brCompLongo, competencia, hoje, maisComp } from "@/lib/datas";
import { brl, num } from "@/lib/formato";
import { type ColunaGrafico, graficosLocacao } from "@/lib/graficosLocacao";
import { GRUPOS_DINHEIRO, recorte, relatorioLocacao } from "@/lib/relatorioLocacao";
import { resultadoLocacao, serieLocacao } from "@/lib/rentabilidade";
import { useSarto } from "@/lib/store";

const COLUNAS_CONTRATO: ColunaGrafico[] = [
  { k: "imovel", nome: "Imóvel" },
  { k: "proprietario", nome: "Proprietário" },
  { k: "adm", nome: "Taxa de administração", tipo: "dinheiro" },
  { k: "primeiro", nome: "1º aluguel", tipo: "dinheiro" },
  { k: "multa", nome: "Multa e juros", tipo: "dinheiro" },
  { k: "total", nome: "Total", tipo: "dinheiro" },
];
const COLUNAS_MESES: ColunaGrafico[] = [
  { k: "mes", nome: "Mês" },
  { k: "receita", nome: "Receita", tipo: "dinheiro" },
  { k: "custo", nome: "Custo", tipo: "dinheiro" },
  { k: "resultado", nome: "Resultado", tipo: "dinheiro" },
  { k: "margem", nome: "Margem" },
];
const pct = (m: number | null) => (m === null ? "—" : `${num(m, m % 1 ? 1 : 0)}%`);

export default function ResultadoLocacao() {
  const { dados, regras } = useSarto();
  const [comp, setComp] = useState(competencia(hoje()));
  const serie = useMemo(() => serieLocacao(dados, regras, comp), [dados, regras, comp]);
  const r = useMemo(() => resultadoLocacao(dados, regras, comp), [dados, regras, comp]);
  const vazio = !r.receitas.length && !r.custos.length && r.semCategoria.qtd === 0;
  const contexto = `Locação, ${brCompLongo(comp)}`;
  // recebimento, inadimplência e repasse, vindos do relatório da locação
  const din = useMemo(() => recorte(relatorioLocacao(dados, regras, comp), GRUPOS_DINHEIRO), [dados, regras, comp]);
  const graficos = useMemo(() => graficosLocacao(dados, regras, comp), [dados, regras, comp]);

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO RESULTADO"
        titulo="Resultado da locação"
        texto="Visão interna: o que a locação rende para a Sarto menos o que ela custa, e como anda o recebimento, a inadimplência e o repasse. Aluguel e repasse só passam pela Sarto e não contam na receita."
      />

      <div className="mb-6 flex items-center gap-2">
        <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
          <ChevronLeft size={16} />
        </Botao>
        <span className="min-w-44 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
        <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
          <ChevronRight size={16} />
        </Botao>
      </div>

      {vazio ? (
        <Vazio
          acao={
            <span className="flex flex-wrap justify-center gap-x-5 gap-y-2">
              <Link href="/locacao/cobrancas" className="underline underline-offset-4">
                Calcular os repasses
              </Link>
              <Link href="/financeiro" className="underline underline-offset-4">
                Lançar uma conta da locação
              </Link>
            </span>
          }
        >
          Nada da locação em {brCompLongo(comp)}. A receita vem dos repasses (taxa de administração e 1º aluguel) e da multa paga; o custo vem das contas da seção Locação do
          financeiro.
        </Vazio>
      ) : (
        <>
          <Numeros>
            <Numero valor={brl(r.receita, false)} nome="Receita" nota="da Sarto na locação" />
            <Numero valor={brl(r.custo, false)} nome="Custos diretos" nota="pagos na seção Locação" />
            <Numero valor={brl(r.resultado, false)} nome="Resultado" nota={r.resultado < 0 ? "a locação custou mais do que rendeu" : "receita menos custos"} />
            <Numero valor={pct(r.margem)} nome="Margem" nota="resultado sobre a receita" />
          </Numeros>

          <div className="mb-6 space-y-3">
            {!r.temSalario && (
              <Nota tom="alerta">
                O salário da Verônica ainda não está nos custos. Lance como conta a pagar na seção Locação do{" "}
                <Link href="/financeiro" className="underline underline-offset-4">
                  financeiro
                </Link>
                , categoria RH e folha.
              </Nota>
            )}
            {r.semCategoria.qtd > 0 && (
              <Nota tom="alerta">
                {r.semCategoria.qtd} {r.semCategoria.qtd === 1 ? "lançamento da seção Locação está" : "lançamentos da seção Locação estão"} sem categoria (
                {brl(r.semCategoria.valor)}) e ficaram fora da conta. Classifique no{" "}
                <Link href="/financeiro" className="underline underline-offset-4">
                  financeiro
                </Link>
                .
              </Nota>
            )}
            {!regras.parteSartoMulta && (
              <Nota>
                A parte da Sarto na multa e nos juros está em 0%, então multa não entra na receita. Ajuste em{" "}
                <Link href="/config" className="underline underline-offset-4">
                  Configurações
                </Link>
                .
              </Nota>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao titulo="Receitas">
              {r.receitas.length === 0 ? (
                <p className="text-[13px] text-cinza">Sem receita neste mês.</p>
              ) : (
                <Tabela>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>De onde vem</th>
                      <th className="n">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.receitas.map((x) => (
                      <tr key={x.nome}>
                        <td>{x.nome}</td>
                        <td className="text-cinza">{x.origem}</td>
                        <td className="n">{brl(x.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabela>
              )}
            </Cartao>
            <Cartao titulo="Custos diretos">
              {r.custos.length === 0 ? (
                <p className="text-[13px] text-cinza">Nenhuma conta paga na seção Locação neste mês.</p>
              ) : (
                <Tabela>
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th className="n">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.custos.map((x) => (
                      <tr key={x.nome}>
                        <td>{x.nome}</td>
                        <td className="n">{brl(x.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabela>
              )}
            </Cartao>
          </div>

          <Cartao className="mt-4">
            <TabelaExportavel titulo="Receita por contrato" subtitulo={contexto} colunas={COLUNAS_CONTRATO} linhas={r.porContrato} />
          </Cartao>
        </>
      )}

      <Cartao className="mt-4" titulo="Receita nos últimos 6 meses">
        <Colunas dados={serie.map((x) => ({ nome: brComp(x.comp), valor: x.receita }))} formato={(v) => brl(v, false)} />
        <div className="mt-5 border-t border-linha pt-4">
          <TabelaExportavel
            titulo="Resultado da locação por mês"
            subtitulo={`${brCompLongo(serie[0].comp)} a ${brCompLongo(comp)}`}
            colunas={COLUNAS_MESES}
            linhas={serie.map((x) => ({ mes: brComp(x.comp), receita: x.receita, custo: x.custo, resultado: x.resultado, margem: pct(x.margem) }))}
          />
        </div>
      </Cartao>

      <section className="mt-10" aria-labelledby="recebimento">
        <h2 id="recebimento" className="text-[18px] font-semibold">
          Recebimento, inadimplência e repasse
        </h2>
        <p className="mb-4 mt-1 text-[13px] text-cinza">
          O aluguel que entrou do que foi cobrado, o que está em atraso e se o repasse saiu no prazo. Clique numa barra para ver os contratos.
        </p>
        {din.ativos === 0 ? (
          <Vazio
            acao={
              <Link href="/locacao" className="underline underline-offset-4">
                Cadastrar ou importar contratos
              </Link>
            }
          >
            Ainda não há contrato ativo para acompanhar o recebimento.
          </Vazio>
        ) : (
          <>
            <PontosDoMes r={din} contratos={dados.contratos} />
            <GruposDoMes r={din} graficos={graficos} grupos={GRUPOS_DINHEIRO} contexto={contexto} />
            <div className="mt-8">
              <Nota>
                Enquanto a cobrança e o repasse ficam no Jetimob, mantenha aqui a baixa e o repasse de cada mês para estes números valerem. Carteira, proteção e atendimento estão
                no{" "}
                <Link href="/locacao/relatorios" className="underline underline-offset-4">
                  Relatório da locação
                </Link>
                .
              </Nota>
            </div>
          </>
        )}
      </section>
    </>
  );
}
