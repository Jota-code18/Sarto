"use client";
import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { Abas, Anexar, Barras, Botao, Cabecalho, Cartao, Colunas, Confirmar, cx, estiloBotao, Gaveta, Nota, Numero, Numeros, Selo, Tabela, Vazio } from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { br, brComp, brCompLongo, brHora, competencia, diaNoMes, hoje, maisComp, maisDias, prazo } from "@/lib/datas";
import { categorizar, lerExtratoCsv, lerOfx } from "@/lib/extrato";
import { aplicarPar, CONTAS_BANCARIAS, categoriasSugeridas, conferirExtrato, pagoPorPessoa, podeQuitar, quitar, SECOES, secaoDe, tipoDe } from "@/lib/financeiro";
import { baixarArquivo, brl, brlCurto, csv, novoId, semAcento } from "@/lib/formato";
import { pode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { ContaPagar, Lancamento, Secao } from "@/lib/tipos";

type Aba = "pagar" | "receber" | "lancamentos" | "conferencia" | "fornecedores";
const DOCS = [
  { id: "nota", nome: "Boleto ou nota fiscal" },
  { id: "comprovante", nome: "Comprovante de pagamento" },
];

export default function Financeiro() {
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, varios, avisar, registrar, feito } = acao();
  const gravaPessoas = usePosso("pessoas", true);
  const aprova = pode(perfil, "pagamento");
  const [secao, setSecao] = useState<Secao>("geral");
  const [comp, setComp] = useState(competencia(hoje()));
  const [aba, setAba] = useState<Aba>("pagar");
  const [cp, setCp] = useState<ContaPagar | null>(null);
  const [la, setLa] = useState<(Lancamento & { sai: boolean }) | null>(null);
  const [apaga, setApaga] = useState(false);

  const daSecao = <T extends { secao?: Secao }>(xs: T[]) => xs.filter((x) => secaoDe(x) === secao);
  const contas = daSecao(dados.contasPagar);
  const lan = daSecao(dados.lancamentos)
    .filter((l) => l.data.startsWith(comp))
    .sort((a, b) => b.data.localeCompare(a.data));
  const ent = lan.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0);
  const sai = -lan.filter((l) => l.valor < 0).reduce((a, l) => a + l.valor, 0);
  const abertas = (t: "pagar" | "receber") => contas.filter((c) => tipoDe(c) === t && !c.pagoEm).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const quitadas = (t: "pagar" | "receber") => contas.filter((c) => tipoDe(c) === t && c.pagoEm?.startsWith(comp));
  const cat = [...lan.filter((l) => l.valor < 0).reduce((m, l) => m.set(l.categoria, (m.get(l.categoria) ?? 0) - l.valor), new Map<string, number>())]
    .map(([nome, valor]) => ({ nome, valor, rotulo: brl(valor, false) }))
    .sort((a, b) => b.valor - a.valor);
  const serie = [-5, -4, -3, -2, -1, 0].map((n) => {
    const c = maisComp(comp, n);
    return {
      nome: brComp(c),
      valor: Math.max(
        0,
        daSecao(dados.lancamentos).reduce((a, l) => a + (l.data.startsWith(c) ? l.valor : 0), 0),
      ),
    };
  });
  const conf = conferirExtrato(dados.contasPagar, dados.lancamentos, secao);
  const fornecedores = dados.pessoas.filter((p) => p.tipos.includes("fornecedor")).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const usadas = [...new Set([...dados.contasPagar.map((c) => c.categoria), ...dados.lancamentos.map((l) => l.categoria)])];

  const importar = async (f?: File) => {
    if (!f) return;
    const buf = await f.arrayBuffer();
    // bancos ainda exportam em latin1
    let t = new TextDecoder("utf-8").decode(buf);
    if (t.includes("�")) t = new TextDecoder("windows-1252").decode(buf);
    const ls = /<OFX>|<STMTTRN>/i.test(t) ? lerOfx(t) : lerExtratoCsv(t);
    if (!ls.length) return avisar("Não reconheci o arquivo. Use OFX ou CSV com Data, Descrição e Valor.", "erro");
    const chave = (l: { data: string; descricao: string; valor: number; fitid?: string }) => l.fitid ?? `${l.data}|${l.descricao}|${l.valor}`;
    const tem = new Set(dados.lancamentos.map((l) => chave(l)));
    const novos = ls.filter((l) => !tem.has(chave(l))).map((l): Lancamento => ({ id: novoId(), ...l, categoria: categorizar(l.descricao), origem: "extrato", secao }));
    varios("lancamentos", novos);
    // o que bate com conta paga já sai conferido, sem contar duas vezes
    const pares = conferirExtrato(dados.contasPagar, [...dados.lancamentos, ...novos], secao).pares;
    confirmar(pares);
    registrar("Financeiro", `importou ${novos.length} lançamentos do extrato (${SECOES.find((s) => s.id === secao)?.nome})`);
    avisar(`${novos.length} novos, ${ls.length - novos.length} já existiam${pares.length ? `, ${pares.length} conferidos com contas pagas` : ""}`);
    setAba("conferencia");
  };
  const confirmar = (pares: ReturnType<typeof conferirExtrato>["pares"]) => {
    for (const p of pares) {
      const r = aplicarPar(p);
      salvar("contasPagar", r.conta);
      salvar("lancamentos", r.extrato);
      if (r.remover) remover("lancamentos", r.remover);
    }
  };

  const quitarConta = (c: ContaPagar) => {
    if (!podeQuitar(c)) return avisar("Falta a aprovação de Pedro, Cris ou Verônica", "erro");
    const r = quitar(c, hoje(), feito());
    salvar("contasPagar", r.conta);
    salvar("lancamentos", r.lancamento);
    if (r.proxima) salvar("contasPagar", r.proxima);
    const receber = tipoDe(c) === "receber";
    registrar("Financeiro", `${receber ? "recebeu de" : "pagou"} ${c.fornecedor}: ${brl(c.valor)}`);
    avisar(`${receber ? "Recebida" : "Paga"}${r.proxima ? ". A do próximo mês foi criada." : ""}`);
  };
  const aprovar = (c: ContaPagar) => {
    const n = { ...c, aprovada: feito() };
    salvar("contasPagar", n);
    registrar("Financeiro", `aprovou o pagamento de ${c.fornecedor}: ${brl(c.valor)}`);
    avisar("Pagamento aprovado");
    return n;
  };
  const nova = (tipo: "pagar" | "receber") =>
    setCp({
      id: novoId(),
      tipo,
      secao,
      fornecedor: "",
      categoria: "",
      valor: 0,
      vencimento: tipo === "pagar" ? diaNoMes(competencia(maisDias(hoje(), 1)), regras.diaFornecedores) : hoje(),
      recorrente: false,
      contaBancaria: secao === "locacao" ? "Asaas" : "Banco da Sarto",
    });
  const salvarConta = (c: ContaPagar) => {
    const nome = c.fornecedor.trim();
    const achada = c.pessoaId ? dados.pessoas.find((p) => p.id === c.pessoaId) : dados.pessoas.find((p) => semAcento(p.nome) === semAcento(nome));
    let pessoaId = achada && semAcento(achada.nome) === semAcento(nome) ? achada.id : undefined;
    // fornecedor novo entra no cadastro de pessoas
    if (!pessoaId && tipoDe(c) === "pagar" && gravaPessoas) {
      pessoaId = novoId();
      salvar("pessoas", { id: pessoaId, nome, tipos: ["fornecedor"], funcao: c.categoria, doc: "", email: "", tel: "", endereco: "", obs: "", criadoEm: hoje() });
      registrar("Pessoas", `cadastrou o fornecedor ${nome}`);
    }
    salvar("contasPagar", { ...c, fornecedor: nome, pessoaId });
    avisar("Conta salva");
    setCp(null);
  };

  const grupoConta = (c: ContaPagar): GrupoDef[] => [
    {
      grupo: "",
      campos: [
        {
          k: "fornecedor",
          nome: tipoDe(c) === "pagar" ? "Fornecedor" : "De quem",
          col: 6,
          obrigatorio: true,
          sugestoes: (tipoDe(c) === "pagar" ? fornecedores : dados.pessoas).map((p) => p.nome),
          dica: tipoDe(c) === "pagar" ? "Fornecedor novo entra no cadastro de pessoas." : undefined,
        },
        { k: "descricao", nome: "Descrição", col: 6 },
        { k: "categoria", nome: "Categoria", col: 3, obrigatorio: true, sugestoes: categoriasSugeridas(tipoDe(c), secaoDe(c), usadas), dica: "Escolha ou escreva uma nova." },
        { k: "valor", nome: "Valor", tipo: "dinheiro", col: 3, obrigatorio: true },
        { k: "vencimento", nome: "Vencimento", tipo: "data", col: 3 },
        { k: "contaBancaria", nome: tipoDe(c) === "pagar" ? "Sai de" : "Entra em", col: 3, sugestoes: CONTAS_BANCARIAS },
        {
          k: "secao",
          nome: "Seção",
          tipo: "opcoes",
          col: 3,
          opcoes: SECOES.map((s) => ({ id: s.id, nome: s.nome })),
        },
        { k: "recorrente", nome: "Repete todo mês", tipo: "sim", col: 3 },
        { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 2 },
      ],
    },
  ];

  const tabelaContas = (t: "pagar" | "receber") => {
    const xs = abertas(t);
    const ja = quitadas(t);
    return (
      <>
        {xs.length === 0 ? (
          <Vazio>
            {t === "pagar" ? "Nenhuma conta a pagar em aberto." : "Nada a receber em aberto."} Use {t === "pagar" ? "Conta a pagar" : "Conta a receber"} para lançar.
          </Vazio>
        ) : (
          <Tabela className="md:min-w-[760px]">
            <thead>
              <tr>
                <th>{t === "pagar" ? "Fornecedor" : "De quem"}</th>
                <th>Categoria</th>
                <th>Vencimento</th>
                <th className="n">Valor</th>
                <th>Situação</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {xs.map((c) => (
                <tr key={c.id} className="clica">
                  <td>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => setCp(c)}>
                      {c.fornecedor}
                    </button>
                    {(c.descricao || c.recorrente) && <span className="block text-[12px] text-cinza">{[c.descricao, c.recorrente && "todo mês"].filter(Boolean).join(" · ")}</span>}
                  </td>
                  <td>{c.categoria}</td>
                  <td>
                    {br(c.vencimento)} <Selo tom={c.vencimento < hoje() ? "erro" : "neutro"}>{prazo(c.vencimento)}</Selo>
                  </td>
                  <td className="n">{brl(c.valor)}</td>
                  <td>
                    {t === "receber" ? (
                      <span className="text-cinza">—</span>
                    ) : c.aprovada ? (
                      <Selo tom="ok">Aprovada por {c.aprovada.por}</Selo>
                    ) : (
                      <Selo tom="alerta">Espera aprovação</Selo>
                    )}
                  </td>
                  <td className="text-right">
                    {podeQuitar(c) ? (
                      <Botao pequeno tom="cheio" onClick={() => quitarConta(c)}>
                        {t === "pagar" ? "Marcar paga" : "Marcar recebida"}
                      </Botao>
                    ) : aprova ? (
                      <Botao pequeno onClick={() => aprovar(c)}>
                        Aprovar
                      </Botao>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
        {ja.length > 0 && (
          <p className="mt-3 text-[13px] text-cinza">
            {t === "pagar" ? "Pagas" : "Recebidas"} em {brComp(comp)}: {ja.map((c) => `${c.fornecedor} (${brl(c.valor, false)})`).join(", ")}.
          </p>
        )}
      </>
    );
  };

  return (
    <>
      <Cabecalho area="GESTÃO FINANCEIRO" titulo="Financeiro" texto="Contas a pagar e a receber da Sarto e da locação, com aprovação e conferência pelo extrato do banco.">
        <label className={cx(estiloBotao(), "cursor-pointer")}>
          <Upload size={16} /> Importar extrato
          <input type="file" accept=".ofx,.csv,.txt" className="sr-only" onChange={(e) => importar(e.target.files?.[0])} />
        </label>
        <Botao onClick={() => nova("receber")}>
          <Plus size={16} /> Conta a receber
        </Botao>
        <Botao tom="cheio" onClick={() => nova("pagar")}>
          <Plus size={16} /> Conta a pagar
        </Botao>
      </Cabecalho>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex gap-1 rounded-full bg-linho p-1">
          <legend className="sr-only">Seção</legend>
          {SECOES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={secao === s.id}
              onClick={() => setSecao(s.id)}
              className={cx("min-h-11 rounded-full px-4 text-[14px] font-medium", secao === s.id ? "bg-carvao text-papel" : "hover:bg-linha")}
            >
              {s.nome}
            </button>
          ))}
        </fieldset>
        <div className="flex items-center gap-2">
          <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
            <ChevronLeft size={16} />
          </Botao>
          <span className="min-w-40 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
          <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
            <ChevronRight size={16} />
          </Botao>
        </div>
      </div>
      {secao === "locacao" && <Nota>O dinheiro da locação fica no Asaas: importe aqui o extrato do Asaas para conferir.</Nota>}
      <Numeros>
        <Numero valor={brlCurto(ent)} nome="Entradas do mês" />
        <Numero valor={brlCurto(sai)} nome="Saídas do mês" />
        <Numero valor={brlCurto(abertas("pagar").reduce((a, c) => a + c.valor, 0))} nome="A pagar" nota={`${abertas("pagar").length} contas`} />
        <Numero valor={brlCurto(abertas("receber").reduce((a, c) => a + c.valor, 0))} nome="A receber" nota={`${abertas("receber").length} contas`} />
      </Numeros>
      <div className="mb-7 grid gap-5 lg:grid-cols-2">
        <Cartao titulo="Resultado por mês">
          <Colunas dados={serie} formato={brlCurto} />
        </Cartao>
        <Cartao titulo="Saídas por categoria">
          <Barras dados={cat.slice(0, 8)} vazio="Sem saídas neste mês." />
        </Cartao>
      </div>
      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "pagar", nome: "A pagar", n: abertas("pagar").length },
          { id: "receber", nome: "A receber", n: abertas("receber").length },
          { id: "lancamentos", nome: "Lançamentos", n: lan.length },
          { id: "conferencia", nome: "Conferência", n: conf.pares.length + conf.semExtrato.length },
          { id: "fornecedores", nome: "Fornecedores", n: fornecedores.length },
        ]}
      />
      {aba === "pagar" && tabelaContas("pagar")}
      {aba === "receber" && tabelaContas("receber")}
      {aba === "lancamentos" &&
        (lan.length === 0 ? (
          <Vazio>Nenhum lançamento em {brCompLongo(comp)}. Importe o extrato do banco em OFX ou lance à mão.</Vazio>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap justify-end gap-2">
              <Botao pequeno onClick={() => setLa({ id: novoId(), data: hoje(), descricao: "", valor: 0, categoria: "", origem: "manual", secao, sai: true })}>
                Lançar à mão
              </Botao>
              <Botao
                pequeno
                onClick={() =>
                  baixarArquivo(
                    `financeiro-${secao}-${comp}.csv`,
                    csv([
                      ["Data", "Descrição", "Categoria", "Valor", "Origem", "Conferido"],
                      ...lan.map((l) => [br(l.data), l.descricao, l.categoria, l.valor, l.origem, l.contaId ? "sim" : ""]),
                    ]),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                Exportar planilha
              </Botao>
            </div>
            <Tabela className="md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th className="n">Valor</th>
                </tr>
              </thead>
              <tbody>
                {lan.map((l) => (
                  <tr key={l.id} className="clica">
                    <td>{br(l.data)}</td>
                    <td>
                      <button type="button" className="text-left hover:underline" onClick={() => setLa({ ...l, valor: Math.abs(l.valor), sai: l.valor < 0 })}>
                        {l.descricao}
                      </button>
                      <span className="block text-[12px] text-cinza">{l.origem === "extrato" ? (l.contaId ? "extrato, conferido com conta" : "extrato") : l.origem}</span>
                    </td>
                    <td>{l.categoria || "Sem categoria"}</td>
                    <td className="n font-medium">{brl(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          </>
        ))}
      {aba === "conferencia" && (
        <div className="space-y-6">
          {!daSecao(dados.lancamentos).some((l) => l.origem === "extrato") ? (
            <Vazio>Importe o extrato do banco em OFX (botão Importar extrato) para conferir o que foi pago e recebido.</Vazio>
          ) : (
            <>
              <Cartao
                titulo={`Batem com o extrato (${conf.pares.length})`}
                acao={
                  conf.pares.length > 0 ? (
                    <Botao
                      pequeno
                      tom="cheio"
                      onClick={() => {
                        confirmar(conf.pares);
                        registrar("Financeiro", `conferiu ${conf.pares.length} contas com o extrato`);
                        avisar("Conferidas");
                      }}
                    >
                      Confirmar {conf.pares.length}
                    </Botao>
                  ) : undefined
                }
              >
                {conf.pares.length === 0 ? (
                  <p className="text-cinza">Nada esperando confirmação.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.pares.map((p) => (
                      <li key={p.conta.id} className="flex flex-wrap justify-between gap-2 py-2 text-[14px]">
                        <span>
                          {p.conta.fornecedor} <span className="text-cinza">pago em {br(p.conta.pagoEm ?? "")}</span>
                        </span>
                        <span className="text-cinza">
                          extrato {br(p.extrato.data)}: {p.extrato.descricao} · <b className="text-carvao">{brl(p.extrato.valor)}</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo={`Pagas ou recebidas sem linha no extrato (${conf.semExtrato.length})`}>
                {conf.semExtrato.length === 0 ? (
                  <p className="text-cinza">Todas as contas quitadas apareceram no extrato.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.semExtrato.map((c) => (
                      <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2 text-[14px]">
                        <button type="button" className="text-left hover:underline" onClick={() => setCp(c)}>
                          {c.fornecedor}
                        </button>
                        <span className="text-cinza">
                          {tipoDe(c) === "pagar" ? "paga" : "recebida"} em {br(c.pagoEm ?? "")} · {brl(c.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[12px] text-cinza">Confira se o pagamento saiu de outra conta ou se o extrato desse período ainda não foi importado.</p>
              </Cartao>
              <Cartao titulo={`No extrato sem conta (${conf.soNoExtrato.length})`}>
                {conf.soNoExtrato.length === 0 ? (
                  <p className="text-cinza">Toda linha do extrato tem conta.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.soNoExtrato
                      .sort((a, b) => b.data.localeCompare(a.data))
                      .slice(0, 50)
                      .map((l) => (
                        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]">
                          <span>
                            {br(l.data)} · {l.descricao} <span className="text-cinza">({l.categoria || "sem categoria"})</span>
                          </span>
                          <span className="flex items-center gap-2">
                            <b>{brl(l.valor)}</b>
                            <Botao pequeno onClick={() => setLa({ ...l, valor: Math.abs(l.valor), sai: l.valor < 0 })}>
                              Categoria
                            </Botao>
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </Cartao>
              <p className="text-[13px] text-cinza">
                {conf.conferidas.length} {conf.conferidas.length === 1 ? "conta conferida" : "contas conferidas"} nesta seção.
              </p>
            </>
          )}
        </div>
      )}
      {aba === "fornecedores" &&
        (fornecedores.length === 0 ? (
          <Vazio>Nenhum fornecedor. Eles entram ao salvar uma conta a pagar ou pelo Cadastro de pessoas.</Vazio>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-cinza">
              Dados bancários e documentos ficam na ficha de cada um, no{" "}
              <Link href="/pessoas" className="underline underline-offset-4">
                Cadastro de pessoas
              </Link>
              .
            </p>
            <Tabela className="md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>O que fornece</th>
                  <th className="n">Em aberto</th>
                  <th className="n">Pago em 12 meses</th>
                </tr>
              </thead>
              <tbody>
                {fornecedores.map((p) => {
                  const ab = dados.contasPagar.filter((c) => !c.pagoEm && tipoDe(c) === "pagar" && c.pessoaId === p.id);
                  return (
                    <tr key={p.id}>
                      <td className="font-medium">{p.nome}</td>
                      <td>{p.funcao || "—"}</td>
                      <td className="n">{ab.length ? brl(ab.reduce((a, c) => a + c.valor, 0)) : "—"}</td>
                      <td className="n">{brl(pagoPorPessoa(dados.contasPagar, p, maisDias(hoje(), -365)))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabela>
          </>
        ))}

      <Gaveta
        aberta={!!cp}
        titulo={cp?.fornecedor || (cp && tipoDe(cp) === "receber" ? "Conta a receber" : "Conta a pagar")}
        sub={cp && `${tipoDe(cp) === "pagar" ? "A pagar" : "A receber"} · ${SECOES.find((s) => s.id === secaoDe(cp))?.nome}`}
        onFecha={() => setCp(null)}
        rodape={
          cp && (
            <>
              {dados.contasPagar.some((c) => c.id === cp.id) && (
                <Botao tom="texto" onClick={() => setApaga(true)}>
                  Excluir
                </Botao>
              )}
              {tipoDe(cp) === "pagar" && !cp.aprovada && aprova && !cp.pagoEm && (
                <Botao onClick={() => setCp(aprovar({ ...cp, fornecedor: cp.fornecedor.trim() }))} disabled={!cp.fornecedor.trim() || !cp.valor}>
                  Aprovar
                </Botao>
              )}
              <Botao tom="cheio" disabled={!cp.fornecedor.trim() || !cp.valor || !cp.categoria.trim()} onClick={() => salvarConta(cp)}>
                Salvar conta
              </Botao>
            </>
          )
        }
      >
        {cp && (
          <div className="space-y-6">
            <Formulario grupos={grupoConta(cp)} valor={cp} onMuda={setCp} />
            {tipoDe(cp) === "pagar" && (
              <p className="text-[13px]">
                {cp.aprovada ? (
                  <>
                    Aprovada por <b>{cp.aprovada.por}</b> em {brHora(cp.aprovada.em)}.
                  </>
                ) : (
                  <span className="text-cinza">Espera a aprovação de Pedro, Cris ou Verônica antes de ser paga.</span>
                )}
                {cp.pagoEm && ` Paga em ${br(cp.pagoEm)}${cp.conferidaCom ? ", conferida no extrato" : ""}.`}
              </p>
            )}
            <section>
              <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Documentos</h3>
              <ul className="divide-y divide-linha">
                {DOCS.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-[14px]">{d.nome}</span>
                    <Anexar
                      anexo={cp.anexos?.[d.id]}
                      pasta="conta"
                      rotulo={d.nome}
                      onMuda={(a) => {
                        const anexos = { ...cp.anexos, [d.id]: a };
                        if (!a) delete anexos[d.id];
                        const n = { ...cp, anexos };
                        setCp(n);
                        // a conta já salva guarda o anexo na hora: o arquivo não fica sem dono
                        if (dados.contasPagar.some((c) => c.id === cp.id)) salvar("contasPagar", n);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </Gaveta>
      <Gaveta
        aberta={!!la}
        titulo="Lançamento"
        onFecha={() => setLa(null)}
        rodape={
          la && (
            <>
              {dados.lancamentos.some((l) => l.id === la.id) && la.origem !== "extrato" && (
                <Botao
                  tom="texto"
                  onClick={() => {
                    remover("lancamentos", la.id);
                    setLa(null);
                  }}
                >
                  Excluir
                </Botao>
              )}
              <Botao
                tom="cheio"
                disabled={!la.descricao || !la.valor}
                onClick={() => {
                  const { sai: s, ...l } = la;
                  salvar("lancamentos", { ...l, valor: s ? -Math.abs(l.valor) : Math.abs(l.valor) });
                  avisar("Lançamento salvo");
                  setLa(null);
                }}
              >
                Salvar
              </Botao>
            </>
          )
        }
      >
        {la && (
          <Formulario
            grupos={[
              {
                grupo: "",
                campos: [
                  { k: "descricao", nome: "Descrição", col: 6 },
                  { k: "data", nome: "Data", tipo: "data", col: 3 },
                  { k: "valor", nome: "Valor", tipo: "dinheiro", col: 3 },
                  { k: "categoria", nome: "Categoria", col: 3, sugestoes: categoriasSugeridas(la.sai ? "pagar" : "receber", secaoDe(la), usadas) },
                  { k: "sai", nome: "É saída", tipo: "sim", col: 3 },
                ],
              },
            ]}
            valor={la}
            onMuda={setLa}
          />
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir esta conta?"
        texto="Ela sai das contas, com os documentos anexados. Pagamentos já lançados continuam."
        sim="Excluir conta"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (cp) {
            apagarAnexos(cp.anexos);
            remover("contasPagar", cp.id);
          }
          setApaga(false);
          setCp(null);
        }}
      />
    </>
  );
}
