"use client";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useBusca } from "@/componentes/busca";
import { type AlvoConta, CelulaConta, GavetaConta, PedirComprovantes, SITUACAO } from "@/componentes/encargos";
import { Abas, Botao, Busca, Cabecalho, Colunas, Copiar, Escolha, Numero, Numeros, Selo, Tabela, Vazio } from "@/componentes/ui";
import { bate, daPessoa } from "@/lib/busca";
import { br, brComp, brCompLongo, competencia, diasEntre, hoje, maisComp, prazo } from "@/lib/datas";
import {
  aPedir,
  avisoDaGarantia,
  CONTAS,
  type Encargo,
  emAtraso,
  encargosDoMes,
  historicoDeAtraso,
  idNoFinanceiro,
  linhasParaPagar,
  NOME_DE_QUEM_PAGA,
  nomeConta,
  quemManda,
} from "@/lib/encargos";
import { baixarArquivo, brl, csv } from "@/lib/formato";
import { intermediacao, NOMES_GARANTIA, tipoGarantia } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { Contrato, TipoGarantia } from "@/lib/tipos";

const TITULO = "Encargos dos imóveis";

export default function Encargos() {
  const { dados, regras } = useSarto();
  const { avisar } = acao();
  const [comp, setComp] = useState(competencia(hoje()));
  const [aba, setAba] = useState<"todos" | "atraso" | "sem" | "sarto">("todos");
  const [garantia, setGarantia] = useState<TipoGarantia | "">("");
  const [q, setQ] = useBusca("/locacao/encargos");
  const [alvo, setAlvo] = useState<AlvoConta | null>(null);
  const h = hoje();

  const vivos = useMemo(() => dados.contratos.filter((k) => !intermediacao(k) && k.status !== "encerrado"), [dados.contratos]);
  const doMes = useMemo(
    () => vivos.filter((k) => competencia(k.inicio || k.adm?.inicio || "") <= comp).map((k) => ({ k, es: encargosDoMes(k, comp, dados.contasInquilino, h) })),
    [vivos, comp, dados.contasInquilino, h],
  );
  const atrasadas = useMemo(() => emAtraso(vivos, dados.contasInquilino, h), [vivos, dados.contasInquilino, h]);
  const historico = useMemo(() => historicoDeAtraso(vivos, dados.contasInquilino, comp, 6, h), [vivos, dados.contasInquilino, comp, h]);

  const visto = (k: Contrato) => (!garantia || tipoGarantia(k) === garantia) && bate(q, k.imovel, k.codigo, k.endereco, ...daPessoa(k.inquilino), ...daPessoa(k.proprietario));
  const todas = doMes.flatMap((l) => l.es);
  const esperadas = todas.filter((e) => e.sit !== "nao_tem");
  const semRegistro = esperadas.filter((e) => e.sit === "sem" || e.sit === "pedida");
  const vencem = todas.filter((e) => e.sit === "a_vencer" && e.det.vencimento && diasEntre(h, e.det.vencimento) <= 7);
  const sarto = todas.filter((e) => e.quem === "sarto" && e.sit !== "nao_tem");
  const mes = historico[historico.length - 1];
  const garantias = [...new Set(vivos.map(tipoGarantia))].filter((g): g is TipoGarantia => !!g);

  const abrir = (e: Encargo) => setAlvo({ contratoId: e.k.id, tipo: e.tipo, comp: e.comp });

  const linhas = doMes.filter((l) => visto(l.k)).filter((l) => aba !== "sem" || l.es.some((e) => e.sit === "sem" || e.sit === "pedida"));
  const atrasadasVistas = atrasadas.filter((e) => visto(e.k));
  const sartoVistas = sarto.filter((e) => visto(e.k)).sort((a, b) => (a.det.vencimento ?? "9").localeCompare(b.det.vencimento ?? "9"));
  const planilha = linhasParaPagar(sartoVistas);
  const filtrando = !!q || !!garantia;
  const nada = `Nenhuma conta ${q ? `com “${q}”` : "com esta garantia"}.`;

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO ENCARGOS"
        titulo={TITULO}
        texto="IPTU, condomínio, água e energia dos imóveis administrados, mês a mês. Conta vencida sem pagamento vira atraso sozinha."
      />

      <div className="mb-5 flex items-center gap-2">
        <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
          <ChevronLeft size={16} />
        </Botao>
        <span className="min-w-44 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
        <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
          <ChevronRight size={16} />
        </Botao>
      </div>

      <Numeros>
        <Numero valor={atrasadas.length} nome="Em atraso, todos os meses" nota={atrasadas.length ? brl(atrasadas.reduce((a, e) => a + (e.det.valor ?? 0), 0)) : "nenhuma conta"} />
        <Numero valor={vencem.length} nome="Vencem em 7 dias" nota={vencem.length ? brl(vencem.reduce((a, e) => a + (e.det.valor ?? 0), 0)) : "nenhuma conta"} />
        <Numero valor={semRegistro.length} nome="Sem registro no mês" nota={`de ${esperadas.length} contas`} />
        <Numero valor={mes.total ? `${mes.pct}%` : "—"} nome="Atrasaram no mês" nota={mes.total ? `${mes.atrasou} de ${mes.total} registradas` : "nenhuma registrada"} />
      </Numeros>

      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "todos", nome: "Todos os imóveis", n: doMes.length },
          { id: "atraso", nome: "Em atraso", n: atrasadas.length },
          { id: "sem", nome: "Sem registro", n: doMes.filter((l) => l.es.some((e) => e.sit === "sem" || e.sit === "pedida")).length },
          { id: "sarto", nome: "A Sarto paga", n: sarto.length },
        ]}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Busca valor={q} onMuda={setQ} placeholder="Imóvel, inquilino ou proprietário" />
        {garantias.length > 1 && (
          <Escolha
            valor={garantia}
            onMuda={setGarantia}
            rotulo="Garantia"
            opcoes={[{ id: "", nome: "Todas as garantias" }, ...garantias.map((g) => ({ id: g, nome: NOMES_GARANTIA[g] }))]}
          />
        )}
        {aba === "sarto" && planilha.length > 1 && (
          <Botao
            icone={Download}
            onClick={() => {
              baixarArquivo(`contas-para-pagar-${comp}.csv`, csv(planilha), "text/csv;charset=utf-8");
              avisar("Planilha com as linhas digitáveis baixada");
            }}
          >
            Baixar linhas para pagar
          </Botao>
        )}
      </div>

      {(aba === "todos" || aba === "sem") &&
        (linhas.length === 0 ? (
          <Vazio>{filtrando ? nada : aba === "sem" ? "Todas as contas do mês estão registradas." : "Nenhum contrato em administração neste mês."}</Vazio>
        ) : (
          <Tabela>
            <thead>
              <tr>
                <th>Imóvel</th>
                {CONTAS.map((c) => (
                  <th key={c.id}>{c.nome}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ k, es }) => (
                <tr key={k.id}>
                  <td>
                    <Link href={`/locacao?c=${k.id}`} className="font-medium underline-offset-4 hover:underline">
                      {k.imovel}
                    </Link>
                    <span className="block text-[13px] text-cinza">{k.inquilino.nome || "sem inquilino"}</span>
                  </td>
                  {es.map((e) => (
                    <td key={e.tipo}>
                      <CelulaConta e={e} onAbrir={() => abrir(e)} />
                    </td>
                  ))}
                  <td>
                    <span className="flex justify-end">
                      <PedirComprovantes es={aPedir(es)} nome="Pedir" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        ))}

      {aba === "atraso" &&
        (atrasadasVistas.length === 0 ? (
          <Vazio>{filtrando ? nada : "Nenhuma conta em atraso. Registre o vencimento das contas para o painel avisar."}</Vazio>
        ) : (
          <Tabela>
            <thead>
              <tr>
                <th>Conta</th>
                <th>Mês</th>
                <th>Vencimento</th>
                <th className="n">Valor</th>
                <th>Garantia</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {atrasadasVistas.map((e) => {
                const g = e.quem === "inquilino" ? avisoDaGarantia(e.k, tipoGarantia(e.k), e.dias, regras) : null;
                return (
                  <tr key={`${e.k.id}${e.comp}${e.tipo}`}>
                    <td>
                      <span className="font-medium">{nomeConta(e.tipo)}</span>
                      <span className="block text-[13px] text-cinza">
                        {e.k.imovel}, {quemManda(e.k, e.comp).nome}
                      </span>
                    </td>
                    <td>{brComp(e.comp)}</td>
                    <td>{e.det.vencimento ? <span className="text-erro">{`${br(e.det.vencimento)}, ${prazo(e.det.vencimento, h)}`}</span> : "—"}</td>
                    <td className="n">{e.det.valor ? brl(e.det.valor) : "—"}</td>
                    <td className="text-[13px]">
                      <span className={g?.acionar ? "font-medium text-erro" : "text-cinza"}>{g ? g.texto : `Quem paga é ${NOME_DE_QUEM_PAGA[e.quem]}`}</span>
                    </td>
                    <td>
                      <span className="flex justify-end gap-1.5">
                        {e.quem !== "sarto" && <PedirComprovantes es={[e]} nome="Cobrar" />}
                        <Botao pequeno onClick={() => abrir(e)} aria-label={`Abrir ${nomeConta(e.tipo)} de ${brComp(e.comp)}, ${e.k.imovel}`}>
                          Abrir
                        </Botao>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        ))}

      {aba === "sarto" &&
        (sartoVistas.length === 0 ? (
          <Vazio>{filtrando ? nada : "Nenhum contrato com condomínio e IPTU somados no boleto ou inclusos no aluguel. É em Dados do contrato, Aluguel e encargos."}</Vazio>
        ) : (
          <Tabela>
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
              {sartoVistas.map((e) => {
                const la = dados.contasPagar.some((c) => c.id === idNoFinanceiro(e.k.id, e.comp, e.tipo));
                const falta = e.sit === "sem" || e.sit === "pedida";
                return (
                  <tr key={`${e.k.id}${e.tipo}`}>
                    <td>
                      <span className="font-medium">{nomeConta(e.tipo)}</span>
                      <span className="block text-[13px] text-cinza">{e.k.imovel}</span>
                    </td>
                    <td>{br(e.det.vencimento)}</td>
                    <td className="n">{e.det.valor ? brl(e.det.valor) : "—"}</td>
                    <td>
                      <Selo tom={SITUACAO[e.sit].tom}>{SITUACAO[e.sit].nome}</Selo>
                      {la && e.sit !== "paga" && <span className="mt-1 block text-[12px] text-cinza">em contas a pagar</span>}
                      {e.cotaUnica && <span className="mt-1 block text-[12px] text-cinza">cota única</span>}
                    </td>
                    <td>
                      <span className="flex justify-end gap-1.5">
                        {e.det.linha && e.sit !== "paga" && <Copiar texto={e.det.linha}>Copiar linha</Copiar>}
                        <Botao
                          pequeno
                          tom={falta ? "cheio" : undefined}
                          onClick={() => abrir(e)}
                          aria-label={`${falta ? "Registrar" : "Abrir"} ${nomeConta(e.tipo)}, ${e.k.imovel}`}
                        >
                          {falta ? "Registrar" : "Abrir"}
                        </Botao>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        ))}

      {historico.some((x) => x.total > 0) && (
        <section className="mt-10 max-w-xl" aria-label="Atrasos por mês">
          <h2 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Atrasos por mês</h2>
          <p className="mb-4 text-[13px] text-cinza">Das contas registradas, quantas foram pagas depois do vencimento ou ainda estão em aberto.</p>
          <Colunas dados={historico.map((x) => ({ nome: brComp(x.comp), valor: x.pct }))} formato={(v) => `${v}%`} />
        </section>
      )}

      <GavetaConta alvo={alvo} onFecha={() => setAlvo(null)} />
    </>
  );
}
