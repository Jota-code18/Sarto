"use client";
import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { Dinheiro, Formulario } from "@/componentes/formulario";
import {
  Abas,
  Anexar,
  Barras,
  Botao,
  Busca,
  Cabecalho,
  Cartao,
  Colunas,
  Confirmar,
  cx,
  estiloBotao,
  Gaveta,
  Nota,
  Numero,
  Numeros,
  Selo,
  Tabela,
  type Tom,
  Vazio,
} from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { br, brComp, brCompLongo, brHora, competencia, diaNoMes, hoje, maisComp, maisDias, prazo } from "@/lib/datas";
import { categorizar, lerExtratoCsv, lerOfx } from "@/lib/extrato";
import {
  aplicarPar,
  CONTAS_BANCARIAS,
  categoriasSugeridas,
  conferirExtrato,
  FORMAS,
  nomeConta,
  pagoPorPessoa,
  podeQuitar,
  quitar,
  resumoContas,
  SECOES,
  type Situacao,
  secaoDe,
  situacaoConta,
  tipoDe,
} from "@/lib/financeiro";
import { baixarArquivo, brl, brlCurto, csv, novoId, semAcento } from "@/lib/formato";
import { pode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { ContaPagar, Lancamento, Secao } from "@/lib/tipos";

type Aba = "contas" | "lancamentos" | "conferencia" | "resumo" | "fornecedores";
type Filtro = "abertas" | "pagar" | "receber" | "vencidas" | "pagas";
/** a conta em edição; jaPago só existe na tela, vira baixa ao salvar */
type Edicao = ContaPagar & { jaPago?: boolean };
const DOCS = [
  { id: "nota", nome: "Boleto ou nota fiscal" },
  { id: "comprovante", nome: "Comprovante de pagamento" },
];
const SITUACAO: Record<Situacao, { tom: Tom; pagar: string; receber: string }> = {
  paga: { tom: "ok", pagar: "Paga", receber: "Recebida" },
  espera: { tom: "alerta", pagar: "Espera aprovação", receber: "Espera aprovação" },
  atrasada: { tom: "erro", pagar: "Atrasada", receber: "Atrasada" },
  pendente: { tom: "neutro", pagar: "Pendente", receber: "Pendente" },
};

/** Botões que escolhem um entre vários, com o escolhido marcado */
function Pilulas({ rotulo, opcoes, valor, onMuda }: { rotulo: string; opcoes: string[]; valor: string; onMuda: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={valor === o}
            onClick={() => onMuda(valor === o ? "" : o)}
            className={cx(
              "min-h-10 rounded-full border px-3 text-[13px] pointer-coarse:min-h-11",
              valor === o ? "border-carvao bg-carvao text-papel" : "border-linha bg-giz hover:border-carvao",
            )}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function Financeiro() {
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, varios, avisar, registrar, feito } = acao();
  const gravaPessoas = usePosso("pessoas", true);
  const aprova = pode(perfil, "pagamento");
  const idValor = useId();
  const idCategoria = useId();
  const [secao, setSecao] = useState<Secao>("geral");
  const [comp, setComp] = useState(competencia(hoje()));
  const [aba, setAba] = useState<Aba>("contas");
  const [filtro, setFiltro] = useState<Filtro>("abertas");
  const [busca, setBusca] = useState("");
  const [cp, setCp] = useState<Edicao | null>(null);
  const [la, setLa] = useState<(Lancamento & { sai: boolean }) | null>(null);
  const [apaga, setApaga] = useState(false);

  const h = hoje();
  const daSecao = <T extends { secao?: Secao }>(xs: T[]) => xs.filter((x) => secaoDe(x) === secao);
  const contas = daSecao(dados.contasPagar);
  const resumo = resumoContas(contas, h);
  const lan = daSecao(dados.lancamentos)
    .filter((l) => l.data.startsWith(comp))
    .sort((a, b) => b.data.localeCompare(a.data));
  const ent = lan.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0);
  const sai = -lan.filter((l) => l.valor < 0).reduce((a, l) => a + l.valor, 0);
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
  /** categorias já usadas neste tipo e nesta seção: despesa não sugere categoria de receita */
  const usadas = (tipo: "pagar" | "receber", sec: Secao) => [
    ...new Set([
      ...dados.contasPagar.filter((c) => tipoDe(c) === tipo && secaoDe(c) === sec).map((c) => c.categoria),
      ...dados.lancamentos.filter((l) => (tipo === "pagar" ? l.valor < 0 : l.valor > 0) && secaoDe(l) === sec && l.categoria !== "Outros").map((l) => l.categoria),
    ]),
  ];

  const abertas = contas.filter((c) => !c.pagoEm);
  const pagasNoMes = contas.filter((c) => c.pagoEm?.startsWith(comp));
  const FILTROS: { id: Filtro; nome: string; xs: ContaPagar[] }[] = [
    { id: "abertas", nome: "Em aberto", xs: abertas },
    { id: "pagar", nome: "A pagar", xs: abertas.filter((c) => tipoDe(c) === "pagar") },
    { id: "receber", nome: "A receber", xs: abertas.filter((c) => tipoDe(c) === "receber") },
    { id: "vencidas", nome: "Vencidas", xs: abertas.filter((c) => c.vencimento < h) },
    { id: "pagas", nome: `Quitadas em ${brComp(comp)}`, xs: pagasNoMes },
  ];
  const termo = semAcento(busca.trim());
  const lista = (FILTROS.find((f) => f.id === filtro)?.xs ?? [])
    .filter((c) => !termo || semAcento([c.fornecedor, c.descricao, c.categoria].join(" ")).includes(termo))
    .sort((a, b) => (a.pagoEm && b.pagoEm ? b.pagoEm.localeCompare(a.pagoEm) : a.vencimento.localeCompare(b.vencimento)));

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

  const baixar = (c: ContaPagar, dia = h) => {
    if (!podeQuitar(c)) return avisar("Falta a aprovação de Pedro, Cris ou Verônica", "erro");
    const r = quitar(c, dia, feito());
    salvar("contasPagar", r.conta);
    salvar("lancamentos", r.lancamento);
    if (r.proxima) salvar("contasPagar", r.proxima);
    const receber = tipoDe(c) === "receber";
    registrar("Financeiro", `${receber ? "recebeu" : "pagou"} ${nomeConta(c)}: ${brl(c.valor)}`);
    avisar(`${receber ? "Recebida" : "Paga"}${r.proxima ? ". A do próximo mês foi criada." : ""}`);
  };
  const aprovar = (c: ContaPagar) => {
    const n = { ...c, aprovada: feito() };
    salvar("contasPagar", n);
    registrar("Financeiro", `aprovou o pagamento de ${nomeConta(c)}: ${brl(c.valor)}`);
    avisar("Pagamento aprovado");
    return n;
  };
  const novo = (tipo: "pagar" | "receber" = "pagar") =>
    setCp({
      id: novoId(),
      tipo,
      secao,
      fornecedor: "",
      descricao: "",
      categoria: "",
      valor: 0,
      vencimento: h,
      recorrente: false,
      contaBancaria: secao === "locacao" ? "Asaas" : "Banco da Sarto",
      forma: "",
      jaPago: false,
    });
  const salva = cp ? dados.contasPagar.some((c) => c.id === cp.id) : false;
  const salvarConta = (e: Edicao) => {
    const { jaPago, ...c } = e;
    const nome = c.fornecedor.trim();
    let pessoaId: string | undefined;
    if (nome) {
      const achada = (c.pessoaId && dados.pessoas.find((p) => p.id === c.pessoaId)) || dados.pessoas.find((p) => semAcento(p.nome) === semAcento(nome));
      pessoaId = achada && semAcento(achada.nome) === semAcento(nome) ? achada.id : undefined;
      // quem recebe um pagamento entra no cadastro de pessoas como fornecedor
      if (!pessoaId && tipoDe(c) === "pagar" && gravaPessoas) {
        pessoaId = novoId();
        salvar("pessoas", { id: pessoaId, nome, tipos: ["fornecedor"], funcao: c.categoria, doc: "", email: "", tel: "", endereco: "", obs: "", criadoEm: h });
        registrar("Pessoas", `cadastrou o fornecedor ${nome}`);
      }
    }
    const conta: ContaPagar = { ...c, fornecedor: nome, descricao: c.descricao?.trim(), categoria: c.categoria.trim(), pessoaId };
    if (jaPago && !conta.pagoEm) {
      if (tipoDe(conta) === "pagar" && !conta.aprovada) {
        if (!aprova) return avisar("Só Pedro, Cris ou Verônica lançam despesa já paga. Salve sem marcar Já paguei.", "erro");
        conta.aprovada = feito();
      }
      baixar(conta, conta.vencimento);
    } else {
      salvar("contasPagar", conta);
      registrar("Financeiro", `lançou ${tipoDe(conta) === "pagar" ? "a pagar" : "a receber"} ${nomeConta(conta)}: ${brl(conta.valor)}`);
      avisar(tipoDe(conta) === "pagar" && !conta.aprovada ? "Lançada. Espera a aprovação de Pedro, Cris ou Verônica." : "Lançada");
    }
    setCp(null);
  };

  const formulario = (c: Edicao) => {
    const pagar = tipoDe(c) === "pagar";
    const muda = (p: Partial<Edicao>) => setCp({ ...c, ...p });
    const sugeridas = categoriasSugeridas(tipoDe(c), secaoDe(c), usadas(tipoDe(c), secaoDe(c)));
    const travado = !!c.pagoEm;
    return (
      <div className="space-y-6">
        {!salva && (
          <fieldset className="grid grid-cols-2 gap-1 rounded-full bg-linho p-1">
            <legend className="sr-only">Tipo</legend>
            {(["pagar", "receber"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipoDe(c) === t}
                onClick={() => muda({ tipo: t, categoria: "" })}
                className={cx("min-h-11 rounded-full font-medium", tipoDe(c) === t ? (t === "pagar" ? "bg-erro text-papel" : "bg-ok text-papel") : "hover:bg-linha")}
              >
                {t === "pagar" ? "Despesa" : "Receita"}
              </button>
            ))}
          </fieldset>
        )}
        <div>
          <label htmlFor={idValor} className="mb-1.5 block text-[13px] font-medium">
            Valor <span className="text-erro">*</span>
          </label>
          <Dinheiro id={idValor} valor={c.valor} onMuda={(valor) => muda({ valor })} className={cx("min-h-14 text-[24px] font-semibold", pagar ? "text-erro" : "text-ok")} />
        </div>
        <div>
          <Pilulas rotulo="Categoria" opcoes={sugeridas} valor={c.categoria} onMuda={(categoria) => muda({ categoria })} />
          <label htmlFor={idCategoria} className="mt-2 block text-[12px] text-cinza">
            Outra categoria
          </label>
          <input id={idCategoria} className="campo mt-1" value={c.categoria} placeholder="Escreva para criar uma nova" onChange={(e) => muda({ categoria: e.target.value })} />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">{c.jaPago ? (pagar ? "Pago em" : "Recebido em") : "Vencimento"}</legend>
          <div className="flex flex-wrap items-center gap-2">
            <Botao pequeno tom={c.vencimento === h ? "cheio" : "linha"} onClick={() => muda({ vencimento: h })}>
              Hoje
            </Botao>
            <Botao pequeno tom={c.vencimento === maisDias(h, -1) ? "cheio" : "linha"} onClick={() => muda({ vencimento: maisDias(h, -1) })}>
              Ontem
            </Botao>
            <Botao pequeno tom="linha" onClick={() => muda({ vencimento: diaNoMes(competencia(maisDias(h, 1)), regras.diaFornecedores) })}>
              Dia {regras.diaFornecedores}
            </Botao>
            <input type="date" aria-label="Data" className="campo w-auto" value={c.vencimento} onChange={(e) => e.target.value && muda({ vencimento: e.target.value })} />
          </div>
        </fieldset>
        <Formulario
          grupos={[
            {
              grupo: "",
              campos: [
                { k: "descricao", nome: "Descrição (opcional)", col: 6 },
                {
                  k: "fornecedor",
                  nome: pagar ? "Pagar a (opcional)" : "Receber de (opcional)",
                  col: 6,
                  sugestoes: (pagar ? fornecedores : dados.pessoas).map((p) => p.nome),
                  dica: pagar ? "Imposto, tarifa e salário podem ficar sem. Quem for escrito entra no cadastro de pessoas." : undefined,
                },
              ],
            },
          ]}
          valor={c}
          onMuda={setCp}
        />
        {!travado && (
          <div className="rounded-[var(--radius-cartao)] border border-linha p-4">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium">
              {pagar ? "Já paguei" : "Já recebi"}
              <input
                type="checkbox"
                className="size-5 accent-carvao"
                checked={!!c.jaPago}
                disabled={pagar && !aprova && !c.aprovada}
                onChange={(e) => muda({ jaPago: e.target.checked })}
              />
            </label>
            {pagar && !aprova && !c.aprovada && <p className="text-[12px] text-cinza">Despesa lançada por você espera a aprovação de Pedro, Cris ou Verônica antes de ser paga.</p>}
            <div className="mt-3">
              <Pilulas rotulo="Forma" opcoes={FORMAS} valor={c.forma ?? ""} onMuda={(forma) => muda({ forma })} />
            </div>
          </div>
        )}
        <details className="rounded-[var(--radius-cartao)] border border-linha px-4 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-medium">Seção, conta, repetição e observações</summary>
          <div className="pb-3">
            <Formulario
              grupos={[
                {
                  grupo: "",
                  campos: [
                    { k: "secao", nome: "Seção", tipo: "opcoes", col: 3, opcoes: SECOES.map((s) => ({ id: s.id, nome: s.nome })) },
                    { k: "contaBancaria", nome: pagar ? "Sai de" : "Entra em", col: 3, sugestoes: CONTAS_BANCARIAS },
                    { k: "recorrente", nome: "Repete todo mês", tipo: "sim", col: 6 },
                    { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 2 },
                  ],
                },
              ]}
              valor={c}
              onMuda={setCp}
            />
          </div>
        </details>
        {pagar && (
          <p className="text-[13px]">
            {c.aprovada ? (
              <>
                Aprovada por <b>{c.aprovada.por}</b> em {brHora(c.aprovada.em)}.
              </>
            ) : (
              <span className="text-cinza">Espera a aprovação de Pedro, Cris ou Verônica antes de ser paga.</span>
            )}
            {c.pagoEm && ` Paga em ${br(c.pagoEm)}${c.forma ? ` por ${c.forma}` : ""}${c.conferidaCom ? ", conferida no extrato" : ""}.`}
          </p>
        )}
        <section>
          <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Documentos</h3>
          <ul className="divide-y divide-linha">
            {DOCS.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[14px]">{d.nome}</span>
                <Anexar
                  anexo={c.anexos?.[d.id]}
                  pasta="conta"
                  rotulo={d.nome}
                  onMuda={(a) => {
                    const anexos = { ...c.anexos, [d.id]: a };
                    if (!a) delete anexos[d.id];
                    const n = { ...c, anexos };
                    setCp(n);
                    // a conta já salva guarda o anexo na hora: o arquivo não fica sem dono
                    if (salva) {
                      const { jaPago: _j, ...semTela } = n;
                      salvar("contasPagar", semTela);
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  };

  const tabelaContas = () => (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Mostrar</legend>
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={cx(
                "min-h-10 rounded-full border px-3 text-[13px] pointer-coarse:min-h-11",
                filtro === f.id ? "border-carvao bg-carvao text-papel" : "border-linha bg-giz hover:border-carvao",
              )}
            >
              {f.nome} <span className="tabular-nums opacity-70">{f.xs.length}</span>
            </button>
          ))}
        </fieldset>
        <Busca valor={busca} onMuda={setBusca} placeholder="Buscar conta" />
      </div>
      {lista.length === 0 ? (
        <Vazio acao={<Botao onClick={() => novo()}>Novo lançamento</Botao>}>
          {busca ? "Nada com esse nome." : filtro === "pagas" ? `Nada quitado em ${brCompLongo(comp)}.` : "Nenhuma conta aqui."} Lance despesas e receitas, pagas ou a pagar.
        </Vazio>
      ) : (
        <Tabela className="md:min-w-[760px]">
          <thead>
            <tr>
              <th>Conta</th>
              <th>Vencimento</th>
              <th className="n">Valor</th>
              <th>Situação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const s = situacaoConta(c, h);
              const pagar = tipoDe(c) === "pagar";
              return (
                <tr key={c.id} className="clica">
                  <td>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => setCp(c)}>
                      {nomeConta(c)}
                    </button>
                    <span className="block text-[12px] text-cinza">{[c.categoria, c.fornecedor && c.descricao, c.recorrente && "todo mês"].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td>
                    {c.pagoEm ? (
                      <span className="text-cinza">
                        {pagar ? "pago" : "recebido"} {br(c.pagoEm)}
                        {c.forma ? ` · ${c.forma}` : ""}
                      </span>
                    ) : (
                      <>
                        {br(c.vencimento)} <span className="text-[12px] text-cinza">{prazo(c.vencimento)}</span>
                      </>
                    )}
                  </td>
                  <td className={cx("n font-medium", pagar ? "text-erro" : "text-ok")}>{brl(pagar ? -c.valor : c.valor)}</td>
                  <td>
                    <Selo tom={SITUACAO[s].tom}>{SITUACAO[s][pagar ? "pagar" : "receber"]}</Selo>
                  </td>
                  <td className="text-right">
                    {c.pagoEm ? null : podeQuitar(c) ? (
                      <Botao pequeno tom="cheio" onClick={() => baixar(c)}>
                        {pagar ? "Marcar paga" : "Marcar recebida"}
                      </Botao>
                    ) : aprova ? (
                      <Botao pequeno onClick={() => aprovar(c)}>
                        Aprovar
                      </Botao>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabela>
      )}
    </>
  );

  return (
    <>
      <Cabecalho
        area="GESTÃO FINANCEIRO"
        titulo="Financeiro"
        texto="Tudo o que entra e sai da Sarto e da locação: lance em segundos, aprove, dê baixa e confira com o extrato do banco."
      >
        <label className={cx(estiloBotao(), "cursor-pointer")}>
          <Upload size={16} /> Importar extrato
          <input type="file" accept=".ofx,.csv,.txt" className="sr-only" onChange={(e) => importar(e.target.files?.[0])} />
        </label>
        <Botao tom="cheio" onClick={() => novo()}>
          <Plus size={16} /> Novo lançamento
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
      {secao === "locacao" && (
        <div className="mb-5">
          <Nota>O dinheiro da locação fica no Asaas: importe aqui o extrato do Asaas para conferir.</Nota>
        </div>
      )}
      <Numeros>
        <Numero
          valor={brlCurto(resumo.receber.total)}
          nome="A receber"
          nota={resumo.receber.nVencido ? `vencido ${brl(resumo.receber.vencido, false)} (${resumo.receber.nVencido})` : "nada vencido"}
        />
        <Numero
          valor={brlCurto(resumo.pagar.total)}
          nome="A pagar"
          nota={resumo.pagar.nVencido ? `vencido ${brl(resumo.pagar.vencido, false)} (${resumo.pagar.nVencido})` : "nada vencido"}
        />
        <Numero
          valor={brlCurto(resumo.semana.entra - resumo.semana.sai)}
          nome="Próximos 7 dias"
          nota={`entra ${brl(resumo.semana.entra, false)} · sai ${brl(resumo.semana.sai, false)}`}
        />
        <Numero valor={brlCurto(ent - sai)} nome={`Resultado de ${brComp(comp)}`} nota={`entrou ${brl(ent, false)} · saiu ${brl(sai, false)}`} />
      </Numeros>
      <p className="-mt-4 mb-6 text-[13px] text-cinza">
        Hoje: receber <b className="text-carvao">{brl(resumo.hoje.receber)}</b> · pagar <b className="text-carvao">{brl(resumo.hoje.pagar)}</b>
      </p>
      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "contas", nome: "Contas", n: abertas.length },
          { id: "lancamentos", nome: "Lançamentos", n: lan.length },
          { id: "conferencia", nome: "Conferência", n: conf.pares.length + conf.semExtrato.length },
          { id: "resumo", nome: "Resumo" },
          { id: "fornecedores", nome: "Fornecedores", n: fornecedores.length },
        ]}
      />
      {aba === "contas" && tabelaContas()}
      {aba === "resumo" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Cartao titulo="Resultado por mês">
            <Colunas dados={serie} formato={brlCurto} />
          </Cartao>
          <Cartao titulo={`Saídas por categoria em ${brComp(comp)}`}>
            <Barras dados={cat.slice(0, 10)} vazio="Sem saídas neste mês." />
          </Cartao>
        </div>
      )}
      {aba === "lancamentos" &&
        (lan.length === 0 ? (
          <Vazio>Nenhum lançamento em {brCompLongo(comp)}. Importe o extrato do banco em OFX ou dê baixa nas contas.</Vazio>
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
                          {nomeConta(p.conta)} <span className="text-cinza">pago em {br(p.conta.pagoEm ?? "")}</span>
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
                          {nomeConta(c)}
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
          <Vazio>Nenhum fornecedor. Eles entram ao lançar uma despesa com "Pagar a" preenchido ou pelo Cadastro de pessoas.</Vazio>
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
        titulo={cp ? (salva ? nomeConta(cp) : "Novo lançamento") : ""}
        sub={cp && `${tipoDe(cp) === "pagar" ? "Despesa" : "Receita"} · ${SECOES.find((x) => x.id === secaoDe(cp))?.nome}`}
        onFecha={() => setCp(null)}
        rodape={
          cp && (
            <>
              {salva && (
                <Botao tom="texto" onClick={() => setApaga(true)}>
                  Excluir
                </Botao>
              )}
              {salva && tipoDe(cp) === "pagar" && !cp.aprovada && aprova && !cp.pagoEm && (
                <Botao
                  disabled={!cp.valor}
                  onClick={() => {
                    const { jaPago, ...c } = cp;
                    setCp({ ...aprovar(c), jaPago });
                  }}
                >
                  Aprovar
                </Botao>
              )}
              <Botao tom="cheio" disabled={!cp.valor || !cp.categoria.trim()} onClick={() => salvarConta(cp)}>
                {cp.jaPago ? (tipoDe(cp) === "pagar" ? "Lançar como paga" : "Lançar como recebida") : salva ? "Salvar" : "Lançar"}
              </Botao>
            </>
          )
        }
      >
        {cp && formulario(cp)}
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
                  {
                    k: "categoria",
                    nome: "Categoria",
                    col: 3,
                    sugestoes: categoriasSugeridas(la.sai ? "pagar" : "receber", secaoDe(la), usadas(la.sai ? "pagar" : "receber", secaoDe(la))),
                  },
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
