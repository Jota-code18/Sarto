"use client";
import { Ban, Check, ChevronLeft, ChevronRight, Download, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cancelarFatura, darBaixa, type Pagamento, reativarFatura } from "@/componentes/acoesLocacao";
import { useBusca } from "@/componentes/busca";
import { UltimoEmail } from "@/componentes/emails";
import { GavetaFatura, pagamentoPadrao, SITUACAO_FATURA } from "@/componentes/fatura";
import { usePosso } from "@/componentes/ficha";
import { FiltrosSalvos } from "@/componentes/filtrosSalvos";
import { Formulario } from "@/componentes/formulario";
import { type LigacaoEmail, mandarEmails, useLigacao } from "@/componentes/ligacoes";
import { Abas, Botao, Busca, Cabecalho, Confirmar, Escolha, estiloBotao, Gaveta, Nota, Numero, Numeros, Selo, Tabela, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { bate, daPessoa } from "@/lib/busca";
import { agora, br, brCompLongo, competencia, hoje, maisComp } from "@/lib/datas";
import { condominioDoMes, encargosDoMes, modoEncargos } from "@/lib/encargos";
import { previsaoDeEmissao, situacaoEmissao, valorDaFatura } from "@/lib/fatura";
import { arred, baixarArquivo, brl, csv, linkWhats } from "@/lib/formato";
import { acrescimos, gerarCobrancas, linhasCompletas, situacao, textoCobranca, totalCobranca } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { Cobranca } from "@/lib/tipos";
import { Mapa } from "./mapa";
import { cabeNoFiltro, Repasses, SITUACOES_REPASSE, type SitRepasse } from "./repasses";
import { Barra, Marcar } from "./selecao";

type Aba = "cobrancas" | "agendadas" | "atrasos" | "repasses" | "mapa";
type SitLista = "ativas" | "a_vencer" | "atrasada" | "paga" | "cancelada";
const SITUACOES: { id: SitLista; nome: string }[] = [
  { id: "ativas", nome: "Faturas ativas" },
  { id: "a_vencer", nome: "A vencer" },
  { id: "atrasada", nome: "Em atraso" },
  { id: "paga", nome: "Pagas" },
  { id: "cancelada", nome: "Canceladas" },
];
const cabe = (c: Cobranca, s: SitLista) => {
  const x = situacao(c);
  return s === "ativas" ? x !== "cancelada" : s === "a_vencer" ? x === "a_vencer" || x === "vence_hoje" : x === s;
};
const ABAS = ["cobrancas", "agendadas", "atrasos", "repasses", "mapa"];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default function Cobrancas() {
  const { dados, regras } = useSarto();
  const { varios, mudar, avisar, registrar } = acao();
  const podeMudar = usePosso("cobrancas", true);
  const correio = useLigacao<LigacaoEmail>("/api/emails");
  const pedida = useParam("fatura");
  // um alerta leva direto à aba e ao mês dele
  const pAba = useParam("aba");
  const pMes = useParam("mes");
  const [comp, setComp] = useState(pMes && /^\d{4}-(0[1-9]|1[0-2])$/.test(pMes) ? pMes : competencia(hoje()));
  const [aba, setAba] = useState<Aba>(pAba && ABAS.includes(pAba) ? (pAba as Aba) : "cobrancas");
  const [sit, setSit] = useState<SitLista>("ativas");
  const [sitRep, setSitRep] = useState<SitRepasse>("todos");
  const [aberta, setAberta] = useState<string | null>(pedida);
  const [baixa, setBaixa] = useState<Cobranca | null>(null);
  const [form, setForm] = useState<Pagamento>({ pagoEm: hoje(), valorPago: 0, descontos: 0, motivo: "" });
  const [marcados, setMarcados] = useState<string[]>([]);
  const [lote, setLote] = useState<{ oque: "baixa"; pagoEm: string } | { oque: "cancelar"; motivo: string } | null>(null);
  const [indo, setIndo] = useState("");
  const [q, setQ] = useBusca("/locacao/cobrancas");

  // o que estava marcado em outra lista não pode receber uma ação sem a pessoa ver
  // biome-ignore lint/correctness/useExhaustiveDependencies: desmarca quando a lista muda, não quando a função muda
  useEffect(() => setMarcados([]), [aba, comp, sit]);

  const k = (id: string) => dados.contratos.find((c) => c.id === id);
  const contaDe = (contratoId: string, c: string) => dados.contasInquilino.find((x) => x.contratoId === contratoId && x.comp === c);
  const porVencimento = (a: Cobranca, b: Cobranca) => a.vencimento.localeCompare(b.vencimento);
  const todasDoMes = dados.cobrancas.filter((c) => c.comp === comp).sort(porVencimento);
  const doMes = todasDoMes.filter((c) => !c.cancelada);
  const atrasos = dados.cobrancas.filter((c) => situacao(c) === "atrasada").sort(porVencimento);
  const reps = dados.repasses.filter((r) => r.comp === comp).sort((a, b) => a.previsto.localeCompare(b.previsto));
  const aGerar = gerarCobrancas(dados.contratos, dados.cobrancas, comp, dados.contasInquilino, regras).sort(porVencimento);
  // condomínio no boleto sem a conta do mês: entra o valor do contrato
  const semConta = aGerar
    .map((c) => k(c.contratoId))
    .filter(
      (x) =>
        x &&
        modoEncargos(x) === "no_boleto" &&
        !condominioDoMes(x, contaDe(x.id, comp)).real &&
        encargosDoMes(x, comp, dados.contasInquilino).some((e) => e.tipo === "condominio" && e.sit !== "nao_tem"),
    );
  const doK = (id: string) => [k(id)?.imovel, k(id)?.codigo, ...daPessoa(k(id)?.inquilino), ...daPessoa(k(id)?.proprietario)];
  const lista = (aba === "atrasos" ? atrasos : todasDoMes.filter((c) => cabe(c, sit))).filter((c) => bate(q, ...doK(c.contratoId)));
  const agendadas = aGerar.filter((c) => bate(q, ...doK(c.contratoId)));
  const repsVistos = reps.filter((r) => cabeNoFiltro(r, sitRep) && bate(q, ...doK(r.contratoId)));
  const soma = (xs: Cobranca[]) => arred(xs.reduce((a, c) => a + totalCobranca(c), 0));
  const escolhidas = lista.filter((c) => marcados.includes(c.id));
  const abertas = escolhidas.filter((c) => !c.pagoEm && !c.cancelada);

  const gerar = (novas: Cobranca[]) => {
    varios("cobrancas", novas);
    registrar("Locação", `gerou ${plural(novas.length, "cobrança", "cobranças")} de ${brCompLongo(comp)}`);
    avisar(plural(novas.length, "cobrança gerada", "cobranças geradas"));
  };
  const abrirBaixa = (c: Cobranca) => {
    setForm(pagamentoPadrao(c));
    setBaixa(c);
  };
  const confirmarBaixa = async () => {
    if (!baixa) return;
    setIndo("baixa");
    const r = await darBaixa(baixa, form);
    setIndo("");
    avisar(r === "banco" ? "O Sicoob já tinha recebido este boleto: a baixa entrou com os dados do banco." : "Baixa feita. O repasse foi para aprovação.");
    setBaixa(null);
  };
  const avisado = (c: Cobranca, tipo: string) => mudar("cobrancas", c.id, { avisos: [...c.avisos, { em: agora(), tipo }] });
  const planilha = (cs: Cobranca[]) =>
    baixarArquivo(
      `faturas-${comp}.csv`,
      csv([
        ["Inquilino", "Imóvel", "Mês", "Vencimento", "Valor", "Multa e juros", "Situação", "Pago em", "Valor pago"],
        ...cs.map((c) => {
          const ct = k(c.contratoId);
          const s = situacao(c);
          const a = ct ? acrescimos(c, ct) : { multa: 0, juros: 0 };
          return [
            ct?.inquilino.nome,
            ct?.imovel,
            brCompLongo(c.comp),
            br(c.vencimento),
            valorDaFatura(c),
            s === "atrasada" ? arred(a.multa + a.juros) : 0,
            SITUACAO_FATURA[s].nome,
            c.pagoEm ? br(c.pagoEm) : "",
            c.valorPago,
          ];
        }),
      ]),
      "text/csv;charset=utf-8",
    );
  const emLote = async () => {
    if (!lote) return;
    const alvo = abertas;
    const l = lote;
    if (l.oque === "baixa" && (!l.pagoEm || l.pagoEm > hoje())) return avisar("A data do pagamento não pode ser depois de hoje", "erro");
    setLote(null);
    setIndo("lote");
    let n = 0;
    // uma de cada vez: cada boleto aberto é baixado no banco antes da fatura
    for (const c of alvo) {
      if (l.oque === "baixa") {
        await darBaixa(c, pagamentoPadrao(c, l.pagoEm));
        n++;
      } else if (await cancelarFatura(c, l.motivo.trim())) n++;
    }
    setIndo("");
    setMarcados([]);
    if (l.oque === "baixa") avisar(`${plural(n, "baixa feita", "baixas feitas")}. Os repasses foram para aprovação.`);
    else if (n)
      avisar(plural(n, "fatura cancelada", "faturas canceladas"), "ok", () => {
        for (const c of useSarto.getState().dados.cobrancas.filter((x) => x.cancelada && alvo.some((y) => y.id === x.id))) reativarFatura(c);
      });
  };

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO COBRANÇAS"
        titulo="Cobranças e repasses"
        texto="Gera as faturas do mês, cobra com multa e juros em dia, dá baixa e calcula o repasse de cada proprietário."
      >
        {aGerar.length > 0 && podeMudar && (
          <Botao tom="cheio" onClick={() => gerar(aGerar)}>
            Gerar {plural(aGerar.length, "cobrança", "cobranças")} do mês
          </Botao>
        )}
      </Cabecalho>

      <div className="mb-5 flex items-center gap-2">
        <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
          <ChevronLeft size={16} />
        </Botao>
        <span className="min-w-44 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
        <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
          <ChevronRight size={16} />
        </Botao>
      </div>

      {semConta.length > 0 && (
        <div className="mb-6">
          <Nota tom="alerta">
            {semConta.length === 1 ? "1 boleto leva" : `${semConta.length} boletos levam`} o condomínio do contrato, porque a conta de {brCompLongo(comp)} ainda não foi registrada:{" "}
            {semConta.map((x) => x?.imovel).join(", ")}.{" "}
            <Link href="/locacao/encargos" className="underline underline-offset-4">
              Registrar em Encargos
            </Link>
          </Nota>
        </div>
      )}

      <Numeros>
        <Numero valor={brl(soma(doMes), false)} nome="Cobrado no mês" nota={plural(doMes.length, "cobrança", "cobranças")} />
        <Numero
          valor={brl(
            doMes.reduce((a, c) => a + (c.valorPago ?? 0), 0),
            false,
          )}
          nome="Recebido"
        />
        <Numero valor={brl(soma(atrasos), false)} nome="Em atraso, todos os meses" nota={plural(atrasos.length, "cobrança", "cobranças")} />
        <Numero
          valor={brl(
            reps.reduce((a, r) => a + r.taxa, 0),
            false,
          )}
          nome="Taxa da Sarto no mês"
        />
      </Numeros>

      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "cobrancas", nome: "Cobranças do mês", n: doMes.length },
          { id: "agendadas", nome: "Agendadas", n: aGerar.length },
          { id: "atrasos", nome: "Em atraso", n: atrasos.length },
          { id: "repasses", nome: "Repasses do mês", n: reps.length },
          { id: "mapa", nome: "Mapa" },
        ]}
      />

      {aba !== "mapa" && (
        <div className="mb-4 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Busca valor={q} onMuda={setQ} placeholder="Imóvel, inquilino ou proprietário" />
            {aba === "cobrancas" && <Escolha rotulo="Situação da fatura" valor={sit} onMuda={setSit} opcoes={SITUACOES} />}
            {aba === "repasses" && <Escolha rotulo="Situação do repasse" valor={sitRep} onMuda={setSitRep} opcoes={SITUACOES_REPASSE} />}
          </div>
          {aba === "cobrancas" && (
            <FiltrosSalvos
              lista="cobrancas"
              atual={{ situacao: sit, busca: q }}
              vazio={{ situacao: "ativas", busca: "" }}
              onAplicar={(f) => {
                setSit(SITUACOES.find((s) => s.id === f.situacao)?.id ?? "ativas");
                setQ(f.busca);
              }}
            />
          )}
        </div>
      )}

      {aba === "agendadas" && (
        <>
          <p className="mb-3 max-w-prose text-[13px] text-cinza">
            Faturas de {brCompLongo(comp)} que ainda não saíram. A previsão é de {plural(regras.faturaDiasAntes, "dia", "dias")} antes do vencimento.{" "}
            {regras.faturaAuto ? "No dia previsto, elas saem sozinhas às 8h." : "Para saírem sozinhas no dia previsto, ligue em "}
            {!regras.faturaAuto && (
              <Link className="underline underline-offset-4" href="/config">
                Configurações, Faturas e e-mails
              </Link>
            )}
            {!regras.faturaAuto && "."}
          </p>
          {agendadas.length === 0 ? (
            <Vazio>{q ? `Nenhuma fatura agendada com “${q}”.` : `Todas as faturas de ${brCompLongo(comp)} já saíram.`}</Vazio>
          ) : (
            <Tabela className="md:min-w-[720px]">
              <thead>
                <tr>
                  <th>Inquilino</th>
                  <th>Emissão prevista</th>
                  <th>Vencimento</th>
                  <th className="n">Valor</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {agendadas.map((c) => {
                  const ct = k(c.contratoId);
                  const noPrazo = situacaoEmissao(c.vencimento, regras) === "emitir";
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="font-medium">{ct?.inquilino.nome}</span>
                        <span className="block text-[13px] text-cinza">{ct?.imovel}</span>
                      </td>
                      <td>{br(previsaoDeEmissao(c.vencimento, regras))}</td>
                      <td>{br(c.vencimento)}</td>
                      <td className="n">{brl(totalCobranca(c))}</td>
                      <td>
                        <Selo tom={noPrazo ? "alerta" : "neutro"}>{noPrazo ? "No prazo de emissão" : "Agendada"}</Selo>
                      </td>
                      <td>
                        {podeMudar && (
                          <span className="flex justify-end">
                            <Botao pequeno onClick={() => gerar([c])}>
                              Gerar agora
                            </Botao>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabela>
          )}
        </>
      )}

      {(aba === "cobrancas" || aba === "atrasos") &&
        (lista.length === 0 ? (
          <Vazio>
            {q
              ? `Nenhuma cobrança com “${q}”.`
              : aba === "atrasos"
                ? "Ninguém em atraso."
                : sit !== "ativas"
                  ? `Nenhuma fatura nesta situação em ${brCompLongo(comp)}.`
                  : "Nenhuma cobrança neste mês."}
          </Vazio>
        ) : (
          <>
            <Marcar todos={lista.map((c) => c.id)} marcados={marcados} onMuda={setMarcados} nome="inquilinos" />
            <Tabela className="md:min-w-[920px]">
              <thead>
                <tr>
                  <th>Inquilino</th>
                  <th>Vencimento</th>
                  <th className="n">Valor</th>
                  <th className="n">Multa e juros</th>
                  <th className="n">Total hoje</th>
                  <th>Situação</th>
                  <th>Avisos</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const ct = k(c.contratoId);
                  if (!ct) return null;
                  const a = acrescimos(c, ct);
                  const s = situacao(c);
                  const viva = s !== "paga" && s !== "cancelada";
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="flex items-start gap-1">
                          <label className="-ml-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center md:-my-2">
                            <input
                              type="checkbox"
                              className="size-4"
                              aria-label={`Marcar ${ct.inquilino.nome}`}
                              checked={marcados.includes(c.id)}
                              onChange={() => setMarcados((m) => (m.includes(c.id) ? m.filter((x) => x !== c.id) : [...m, c.id]))}
                            />
                          </label>
                          <button type="button" className="min-h-11 min-w-0 text-left" onClick={() => setAberta(c.id)}>
                            <span className="font-medium underline decoration-nevoa underline-offset-4">{ct.inquilino.nome}</span>
                            <span className="block text-[13px] text-cinza">
                              {ct.imovel}
                              {aba === "atrasos" && `, ${brCompLongo(c.comp)}`}
                            </span>
                          </button>
                        </span>
                      </td>
                      <td>{br(c.vencimento)}</td>
                      <td className="n" title={c.extraMotivo}>
                        {brl(valorDaFatura(c))}
                        {c.extra > 0 && <span className="block text-[12px] text-cinza">inclui {brl(c.extra)}</span>}
                      </td>
                      <td className="n">{s === "atrasada" ? brl(a.multa + a.juros) : "—"}</td>
                      <td className="n font-medium">{s === "paga" ? brl(c.valorPago) : s === "cancelada" ? "—" : brl(a.total)}</td>
                      <td>
                        <Selo tom={SITUACAO_FATURA[s].tom}>{s === "atrasada" ? plural(a.dias, "dia", "dias") : SITUACAO_FATURA[s].nome}</Selo>
                      </td>
                      <td className="text-[13px] text-cinza">
                        <span className="flex flex-col items-end gap-1 md:items-start">
                          <span>{c.avisos.length ? `${c.avisos.length}, último ${br(c.avisos[c.avisos.length - 1].em.slice(0, 10))}` : "—"}</span>
                          <UltimoEmail emails={dados.emails} cobrancaId={c.id} />
                        </span>
                      </td>
                      <td>
                        {viva && podeMudar && (
                          <span className="flex justify-end gap-1.5 whitespace-nowrap">
                            <a
                              className={estiloBotao("linha", true)}
                              href={linkWhats(ct.inquilino.tel, textoCobranca(c, ct))}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => avisado(c, s)}
                              title="Abre a mensagem pronta no WhatsApp"
                            >
                              <MessageCircle size={15} /> Avisar
                            </a>
                            <Botao pequeno tom="cheio" onClick={() => abrirBaixa(c)}>
                              Dar baixa
                            </Botao>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabela>
            <Barra n={escolhidas.length} texto={`${plural(escolhidas.length, "fatura", "faturas")}, ${brl(soma(escolhidas))}`} onLimpa={() => setMarcados([])}>
              {abertas.length > 0 && podeMudar && (
                <>
                  <Botao pequeno icone={Check} carregando={indo === "lote"} onClick={() => setLote({ oque: "baixa", pagoEm: hoje() })}>
                    Dar baixa em {abertas.length}
                  </Botao>
                  {correio?.ligado && (
                    <Botao
                      pequeno
                      icone={Mail}
                      carregando={indo === "email"}
                      onClick={async () => {
                        setIndo("email");
                        await mandarEmails(
                          "aviso",
                          abertas.map((c) => c.id),
                        );
                        setIndo("");
                      }}
                    >
                      Mandar aviso por e-mail
                    </Botao>
                  )}
                  <Botao pequeno icone={Ban} disabled={!!indo} onClick={() => setLote({ oque: "cancelar", motivo: "" })}>
                    Cancelar {abertas.length}
                  </Botao>
                </>
              )}
              <Botao pequeno icone={Download} onClick={() => planilha(escolhidas)}>
                Baixar planilha
              </Botao>
            </Barra>
          </>
        ))}

      {aba === "repasses" && (
        <Repasses
          key={`${comp}-${sitRep}`}
          lista={repsVistos}
          vazio={q ? `Nenhum repasse com “${q}”.` : sitRep !== "todos" ? "Nenhum repasse nesta situação." : "O repasse nasce quando a cobrança do mês recebe baixa."}
        />
      )}

      {aba === "mapa" && (
        <Mapa
          comp={comp}
          faturas={doMes.flatMap((c) => {
            const ct = k(c.contratoId);
            return ct
              ? [
                  linhasCompletas(
                    c,
                    ct,
                    regras,
                    reps.find((r) => r.contratoId === ct.id),
                    contaDe(ct.id, comp),
                  ),
                ]
              : [];
          })}
        />
      )}

      <GavetaFatura id={aberta} onFecha={() => setAberta(null)} onBaixa={abrirBaixa} />

      <Gaveta
        aberta={!!baixa}
        titulo="Dar baixa"
        sub={baixa && `${k(baixa.contratoId)?.inquilino.nome}, ${brCompLongo(baixa.comp)}`}
        onFecha={() => setBaixa(null)}
        rodape={
          <Botao tom="cheio" onClick={confirmarBaixa} carregando={indo === "baixa"} falta={[!form.pagoEm && "pago em", !form.valorPago && "valor recebido"]}>
            Confirmar baixa
          </Botao>
        }
      >
        {baixa && (
          <>
            <Formulario
              grupos={[
                {
                  grupo: "Pagamento",
                  campos: [
                    { k: "pagoEm", nome: "Pago em", tipo: "data", col: 3 },
                    { k: "valorPago", nome: "Valor recebido", tipo: "dinheiro", col: 3 },
                  ],
                },
                {
                  grupo: "Desconto no repasse",
                  campos: [
                    { k: "descontos", nome: "Valor", tipo: "dinheiro", col: 2, dica: "Ex.: reparo pago pela Sarto" },
                    { k: "motivo", nome: "Motivo", col: 4 },
                  ],
                },
              ]}
              valor={form}
              onMuda={setForm}
            />
            {Math.abs(arred(form.valorPago - totalCobranca(baixa))) > 0.01 && (
              <p className="mt-4 text-[13px] text-cinza">
                Diferença para o valor original: {brl(form.valorPago - totalCobranca(baixa))}. O repasse usa só o aluguel; multa e juros ficam registrados no valor recebido.
              </p>
            )}
          </>
        )}
      </Gaveta>

      <Confirmar
        aberta={lote?.oque === "baixa"}
        titulo={`Dar baixa em ${plural(abertas.length, "fatura", "faturas")}?`}
        sim="Dar baixa"
        texto={
          lote?.oque === "baixa" && (
            <div className="space-y-3">
              <label className="block text-[13px] font-medium">
                Pagas em
                <input type="date" className="campo mt-1.5" max={hoje()} value={lote.pagoEm} onChange={(e) => setLote({ oque: "baixa", pagoEm: e.target.value })} />
              </label>
              <p>
                Entra o total de cada uma nesse dia, com multa e juros se venceu antes:{" "}
                <b className="font-medium tabular-nums">{brl(abertas.reduce((a, c) => a + pagamentoPadrao(c, lote.pagoEm || hoje()).valorPago, 0))}</b> no total.
              </p>
            </div>
          )
        }
        onNao={() => setLote(null)}
        onSim={() => void emLote()}
      />
      <Confirmar
        aberta={lote?.oque === "cancelar"}
        titulo={`Cancelar ${plural(abertas.length, "fatura", "faturas")}?`}
        sim={abertas.length === 1 ? "Cancelar fatura" : "Cancelar faturas"}
        nao="Voltar"
        texto={
          lote?.oque === "cancelar" && (
            <div className="space-y-3">
              <p>Saem das cobranças e do que está em atraso. Dá para reativar depois, em Canceladas.</p>
              <label className="block text-[13px] font-medium">
                Motivo
                <input className="campo mt-1.5" maxLength={200} value={lote.motivo} onChange={(e) => setLote({ oque: "cancelar", motivo: e.target.value })} />
              </label>
            </div>
          )
        }
        onNao={() => setLote(null)}
        onSim={() => void emLote()}
      />
    </>
  );
}
