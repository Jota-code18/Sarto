"use client";
import { ArrowLeftRight, Download } from "lucide-react";
import { useId, useState } from "react";
import { Dinheiro } from "@/componentes/formulario";
import { Barras, Botao, Cartao, Colunas, cx, Nota, Tabela, Vazio } from "@/componentes/ui";
import { type Dre, dre, fluxoDeCaixa, type LinhaDre, type PorCategoria, type Regime, resultadoDoCaixa, saldosPorConta, transferir } from "@/lib/caixa";
import { brComp, brCompLongo, hoje, maisComp } from "@/lib/datas";
import { CONTAS_BANCARIAS, centrosDe, resultadoDoMes, SECOES, secaoDe } from "@/lib/financeiro";
import { baixarArquivo, brl, brlInteiro, csv } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import type { ContaPagar, Lancamento, Secao } from "@/lib/tipos";

type Recorte = Secao | "todas";

function Escolha<T extends string>({ rotulo, valor, opcoes, onMuda }: { rotulo: string; valor: T; opcoes: { id: T; nome: string }[]; onMuda: (v: T) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12px] font-medium">
        {rotulo}
      </label>
      <select id={id} className="campo w-full sm:w-auto sm:min-w-36" value={valor} onChange={(e) => onMuda(e.target.value as T)}>
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </div>
  );
}

const RECORTES: { id: Recorte; nome: string }[] = [{ id: "todas", nome: "Toda a Sarto" }, ...SECOES];

/** Saldo por conta bancária, transferência entre contas e fluxo de caixa mês a mês */
export function AbaCaixa({ comp, podeMexer }: { comp: string; podeMexer: boolean }) {
  const { dados, regras } = useSarto();
  const { varios, registrar, avisar } = acao();
  const [recorte, setRecorte] = useState<Recorte>("todas");
  const [tr, setTr] = useState({ de: CONTAS_BANCARIAS[0], para: CONTAS_BANCARIAS[1], valor: 0, data: hoje(), obs: "" });
  const idValor = useId();
  const idData = useId();
  const idObs = useId();
  const saldos = saldosPorConta(dados.lancamentos, regras.saldosIniciais);
  const nasContas = (xs: { secao?: Secao }[]) => (recorte === "todas" ? xs : xs.filter((x) => secaoDe(x) === recorte));
  const meses = Array.from({ length: 12 }, (_, i) => maisComp(comp, i - 5));
  const inicial = recorte === "todas" ? Object.values(regras.saldosIniciais ?? {}).reduce((a, v) => a + (Number(v) || 0), 0) : 0;
  const fluxo = fluxoDeCaixa(nasContas(dados.contasPagar) as typeof dados.contasPagar, nasContas(dados.lancamentos) as typeof dados.lancamentos, meses, inicial);
  const contas = [...new Set([...CONTAS_BANCARIAS, ...saldos.linhas.map((l) => l.conta)])].filter((c) => !c.startsWith("Sem conta"));

  const fazer = () => {
    const par = transferir(tr.de, tr.para, tr.valor, tr.data, tr.obs);
    if (!par) return avisar("Escolha duas contas diferentes e um valor.", "erro");
    varios("lancamentos", par);
    registrar("Financeiro", `transferiu ${brl(tr.valor)} de ${tr.de} para ${tr.para}`);
    avisar("Transferência lançada");
    setTr({ ...tr, valor: 0, obs: "" });
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Cartao titulo="Saldo por conta">
          <ul className="divide-y divide-linha">
            {saldos.linhas.map((l) => (
              <li key={l.conta} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                <span>{l.conta}</span>
                <b className={cx("tabular-nums", l.saldo < 0 && "text-erro")}>{brl(l.saldo)}</b>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 py-2 text-[15px] font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{brl(saldos.total)}</span>
            </li>
          </ul>
          <p className="mt-2 text-[12px] text-cinza">O saldo parte do inicial de cada conta, em Configurações, e soma o que foi lançado nela.</p>
        </Cartao>
        <Cartao titulo="Transferência entre contas">
          {podeMexer ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Escolha rotulo="Sai de" valor={tr.de} opcoes={contas.map((c) => ({ id: c, nome: c }))} onMuda={(de) => setTr({ ...tr, de })} />
              <Escolha rotulo="Entra em" valor={tr.para} opcoes={contas.map((c) => ({ id: c, nome: c }))} onMuda={(para) => setTr({ ...tr, para })} />
              <div>
                <label htmlFor={idValor} className="mb-1 block text-[12px] font-medium">
                  Valor
                </label>
                <Dinheiro id={idValor} valor={tr.valor} onMuda={(valor) => setTr({ ...tr, valor })} />
              </div>
              <div>
                <label htmlFor={idData} className="mb-1 block text-[12px] font-medium">
                  Data
                </label>
                <input id={idData} type="date" className="campo" value={tr.data} onChange={(e) => e.target.value && setTr({ ...tr, data: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={idObs} className="mb-1 block text-[12px] font-medium">
                  Motivo (opcional)
                </label>
                <input id={idObs} className="campo" value={tr.obs} onChange={(e) => setTr({ ...tr, obs: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <Botao
                  tom="cheio"
                  falta={tr.valor ? tr.de === tr.para && "Escolha bancos diferentes: um de onde sai e outro para onde vai." : ["valor"]}
                  onClick={fazer}
                  icone={ArrowLeftRight}
                >
                  Transferir
                </Botao>
              </div>
            </div>
          ) : (
            <p className="text-cinza">Só Pedro, Cris ou Verônica lançam transferência.</p>
          )}
          <p className="mt-2 text-[12px] text-cinza">Transferência muda o saldo das contas, mas não entra no resultado nem na DRE.</p>
        </Cartao>
      </div>
      <Cartao titulo="Fluxo de caixa" acao={<Escolha rotulo="Mostrar" valor={recorte} opcoes={RECORTES} onMuda={setRecorte} />}>
        <Tabela className="md:min-w-[640px]">
          <thead>
            <tr>
              <th>Mês</th>
              <th className="n">Entrou</th>
              <th className="n">Saiu</th>
              <th className="n">A entrar</th>
              <th className="n">A sair</th>
              <th className="n">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {fluxo.map((m) => (
              <tr key={m.mes} className={m.mes === comp ? "font-semibold" : undefined}>
                <td>{brCompLongo(m.mes)}</td>
                <td className="n text-ok">{m.entrou ? brl(m.entrou, false) : "—"}</td>
                <td className="n text-erro">{m.saiu ? brl(m.saiu, false) : "—"}</td>
                <td className="n">{m.aEntrar ? brl(m.aEntrar, false) : "—"}</td>
                <td className="n">{m.aSair ? brl(m.aSair, false) : "—"}</td>
                <td className={cx("n", m.saldo < 0 && "text-erro")}>{brl(m.saldo, false)}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
        <p className="mt-2 text-[12px] text-cinza">Entrou e saiu: o que foi lançado. A entrar e a sair: contas em aberto que vencem no mês. Transferências ficam de fora.</p>
      </Cartao>
    </div>
  );
}

const MES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function Bloco({ titulo, linhas, total, m, tom }: { titulo: string; linhas: LinhaDre[]; total: number[]; m: number; tom: "ok" | "erro" }) {
  const grupos = [...new Set(linhas.map((l) => l.grupo))];
  const ano = total.reduce((a, v) => a + v, 0);
  return (
    <>
      <tr className="bg-linho">
        <th scope="row" className="text-left">
          {titulo}
        </th>
        <td className={cx("n font-semibold", tom === "ok" ? "text-ok" : "text-erro")}>{brl(total[m], false)}</td>
        <td className={cx("n font-semibold", tom === "ok" ? "text-ok" : "text-erro")}>{brl(ano, false)}</td>
      </tr>
      {grupos.map((g) => (
        <GrupoDre key={g} grupo={g} linhas={linhas.filter((l) => l.grupo === g)} m={m} cor={tom === "ok" ? "text-ok" : "text-erro"} />
      ))}
    </>
  );
}

function GrupoDre({ grupo, linhas, m, cor }: { grupo: string; linhas: LinhaDre[]; m: number; cor: string }) {
  return (
    <>
      <tr>
        <td className="text-[12px] font-semibold uppercase tracking-wide text-cinza">{grupo}</td>
        <td className="n text-cinza">
          {brl(
            linhas.reduce((a, l) => a + l.meses[m], 0),
            false,
          )}
        </td>
        <td className="n text-cinza">
          {brl(
            linhas.reduce((a, l) => a + l.total, 0),
            false,
          )}
        </td>
      </tr>
      {linhas.map((l) => (
        <tr key={l.categoria}>
          <td className="pl-6">{l.categoria}</td>
          <td className={cx("n", !!l.meses[m] && cor)}>{l.meses[m] ? brl(l.meses[m], false) : "—"}</td>
          <td className={cx("n", cor)}>{brl(l.total, false)}</td>
        </tr>
      ))}
    </>
  );
}

const planilhaDre = (d: Dre, ano: string, regime: Regime) =>
  csv([
    [`DRE ${ano} (${regime === "caixa" ? "regime de caixa" : "regime de competência"})`],
    ["Grupo", "Categoria", ...MES, "Total"],
    ["Receitas", "", ...d.totalReceitas, d.totalReceitas.reduce((a, v) => a + v, 0)],
    ...d.receitas.map((l) => [l.grupo, l.categoria, ...l.meses, l.total]),
    ["Despesas", "", ...d.totalDespesas, d.totalDespesas.reduce((a, v) => a + v, 0)],
    ...d.despesas.map((l) => [l.grupo, l.categoria, ...l.meses, l.total]),
    ["Resultado", "", ...d.resultado, d.resultado.reduce((a, v) => a + v, 0)],
  ]);

/** DRE gerencial do ano, por regime de caixa ou de competência, com filtro de centro de custo */
export function AbaDre({ comp }: { comp: string }) {
  const { dados } = useSarto();
  const [regime, setRegime] = useState<Regime>("competencia");
  const [centro, setCentro] = useState("");
  const [recorte, setRecorte] = useState<Recorte>("todas");
  const ano = comp.slice(0, 4);
  const m = Number(comp.slice(5, 7)) - 1;
  const d = dre(dados.contasPagar, dados.lancamentos, ano, regime, { centro: centro || undefined, secao: recorte === "todas" ? undefined : recorte });
  const vazio = !d.receitas.length && !d.despesas.length;
  const totalAno = d.resultado.reduce((a, v) => a + v, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <fieldset className="flex gap-1 rounded-full bg-linho p-1">
          <legend className="sr-only">Regime</legend>
          {(["competencia", "caixa"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={regime === r}
              onClick={() => setRegime(r)}
              className={cx("min-h-11 rounded-full px-4 text-[14px] font-medium", regime === r ? "bg-carvao text-papel" : "hover:bg-linha")}
            >
              {r === "caixa" ? "Regime de caixa" : "Regime de competência"}
            </button>
          ))}
        </fieldset>
        <Escolha
          rotulo="Centro de custo"
          valor={centro}
          opcoes={[{ id: "", nome: "Todos" }, ...centrosDe(dados.centrosCusto).map((c) => ({ id: c.nome, nome: c.nome }))]}
          onMuda={setCentro}
        />
        <Escolha rotulo="Seção" valor={recorte} opcoes={RECORTES} onMuda={setRecorte} />
        <Botao pequeno disabled={vazio} onClick={() => baixarArquivo(`dre-${ano}-${regime}.csv`, planilhaDre(d, ano, regime), "text/csv;charset=utf-8")} icone={Download}>
          Baixar DRE
        </Botao>
      </div>
      <Nota>
        {regime === "caixa" ? "Regime de caixa: o que foi pago e recebido, pela data do pagamento." : "Regime de competência: cada conta no mês a que pertence, paga ou não."}{" "}
        Repasse a proprietário, condomínio, IPTU e outras transitórias não entram: o dinheiro só passa pela Sarto.
      </Nota>
      {vazio ? (
        <Vazio>Nada lançado em {ano} com esse filtro. Dê baixa nas contas ou lance à mão na aba Caixa para montar a DRE.</Vazio>
      ) : (
        <>
          <Cartao titulo={`Resultado por mês em ${ano}`}>
            <Colunas dados={d.resultado.map((v, i) => ({ nome: brComp(`${ano}-${String(i + 1).padStart(2, "0")}`), valor: Math.max(0, v) }))} formato={brlInteiro} />
            <p className="mt-2 text-[12px] text-cinza">Meses com prejuízo aparecem zerados no gráfico; o valor está na tabela.</p>
          </Cartao>
          <Tabela className="md:min-w-[560px]">
            <thead>
              <tr>
                <th>Conta</th>
                <th className="n">{brComp(comp)}</th>
                <th className="n">{ano}</th>
              </tr>
            </thead>
            <tbody>
              <Bloco titulo="Receitas" linhas={d.receitas} total={d.totalReceitas} m={m} tom="ok" />
              <Bloco titulo="Despesas" linhas={d.despesas} total={d.totalDespesas} m={m} tom="erro" />
              <tr className="bg-linho">
                <th scope="row" className="text-left">
                  Resultado
                </th>
                <td className={cx("n font-semibold", d.resultado[m] < 0 && "text-erro")}>{brl(d.resultado[m], false)}</td>
                <td className={cx("n font-semibold", totalAno < 0 && "text-erro")}>{brl(totalAno, false)}</td>
              </tr>
            </tbody>
          </Tabela>
        </>
      )}
    </div>
  );
}

const barras = (xs: PorCategoria[]) => xs.slice(0, 10).map((x) => ({ nome: x.categoria, valor: x.valor, rotulo: brl(x.valor, false) }));

/**
 * Só o resultado da Sarto no mês, pelo caixa: o que entrou e saiu que é dela. Aluguel do
 * proprietário, condomínio, IPTU, sinal e transferência entre contas ficam de fora.
 */
export function AbaResultado({ lancamentos, contas, comp }: { lancamentos: Lancamento[]; contas: ContaPagar[]; comp: string }) {
  const r = resultadoDoCaixa(lancamentos, comp);
  const meses = [-5, -4, -3, -2, -1, 0].map((n) => maisComp(comp, n));
  const serie = meses.map((m) => ({ nome: brComp(m), valor: Math.max(0, resultadoDoCaixa(lancamentos, m).resultado) }));
  const porConta = resultadoDoMes(contas, comp);
  const nada = !lancamentos.some((l) => l.data.slice(0, 7) >= meses[0] && l.data.slice(0, 7) <= comp);
  const fora = r.terceiros.entrou || r.terceiros.saiu || r.transferido;

  return (
    <div className="space-y-5">
      <Nota>
        Só o que é da Sarto, pela data em que entrou ou saiu. Aluguel, condomínio, IPTU, sinal, repasse a proprietário e transferência entre contas ficam de fora: eles estão na aba
        Caixa.
      </Nota>
      {nada ? (
        <Vazio>Nada entrou nem saiu nos últimos seis meses com esse filtro. Dê baixa nas contas ou lance à mão na aba Caixa.</Vazio>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Cartao titulo={`Resultado de ${brCompLongo(comp)}`}>
            <ul className="divide-y divide-linha">
              <li className="flex items-center justify-between gap-3 py-2 text-[14px]">
                <span>Receitas</span>
                <b className="tabular-nums text-ok">{brl(r.receitas)}</b>
              </li>
              <li className="flex items-center justify-between gap-3 py-2 text-[14px]">
                <span>Despesas</span>
                <b className="tabular-nums text-erro">{brl(r.despesas)}</b>
              </li>
              <li className="flex items-center justify-between gap-3 py-2 text-[15px] font-semibold">
                <span>Resultado</span>
                <span className={cx("tabular-nums", r.resultado < 0 && "text-erro")}>{brl(r.resultado)}</span>
              </li>
            </ul>
            <p className="mt-2 text-[13px] text-cinza">
              Pelas contas do mês, pagas ou não: <span className="whitespace-nowrap">{brl(porConta.resultado)}</span>
              {porConta.emAberto ? ` (${porConta.emAberto} em aberto)` : ""}.
            </p>
            {fora ? (
              <p className="mt-1 text-[13px] text-cinza">
                Fora do resultado: de terceiros entrou {brl(r.terceiros.entrou, false)} e saiu {brl(r.terceiros.saiu, false)}
                {r.transferido ? `; ${brl(r.transferido, false)} passou de uma conta para outra` : ""}.
              </p>
            ) : null}
          </Cartao>
          <Cartao titulo="Resultado por mês">
            <Colunas dados={serie} formato={brlInteiro} />
            <p className="mt-2 text-[12px] text-cinza">Meses com prejuízo aparecem zerados no gráfico.</p>
          </Cartao>
          <Cartao titulo={`Receitas por categoria em ${brComp(comp)}`}>
            <Barras dados={barras(r.porCategoria.receitas)} vazio="Nenhuma receita neste mês." />
          </Cartao>
          <Cartao titulo={`Despesas por categoria em ${brComp(comp)}`}>
            <Barras dados={barras(r.porCategoria.despesas)} vazio="Nenhuma despesa neste mês." />
          </Cartao>
        </div>
      )}
    </div>
  );
}
