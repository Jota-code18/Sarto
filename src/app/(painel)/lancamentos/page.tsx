"use client";
import { Ban, CircleCheck, Clock, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useBusca } from "@/componentes/busca";
import { usePosso } from "@/componentes/ficha";
import { Dinheiro, Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Busca, Cabecalho, Confirmar, cx, Escolha, estiloBotao, Gaveta, ListaInfo, Nota, Numero, Numeros, Selo, type Tom, Vazio } from "@/componentes/ui";
import { bate } from "@/lib/busca";
import { agora, br, brHora, hoje } from "@/lib/datas";
import {
  andares,
  FILTRO_VAZIO,
  type FiltroEspelho,
  faltaNoEmpreendimento,
  MARCAVEIS,
  marcarSituacao,
  novoEmpreendimento,
  opcoes,
  resumoDoEspelho,
  SITUACOES,
  type SituacaoAoVivo,
  type SituacaoNoEspelho,
  situacaoDa,
  tabelaDasAbas,
} from "@/lib/espelho";
import { brl, brlInteiro, num } from "@/lib/formato";
import { lerAbasXlsx } from "@/lib/planilha";
import { acao, useSarto } from "@/lib/store";
import type { Empreendimento, SituacaoUnidade, TabelaVendas, UnidadeVenda } from "@/lib/tipos";

/** O que a gaveta de cadastro muda: a tabela entra pelo arquivo, não pelo formulário */
type Cadastro = Pick<Empreendimento, "id" | "nome" | "incorporadora" | "fonteSituacao" | "totalVagas" | "obs">;
const cadastroDe = ({ id, nome, incorporadora, fonteSituacao, totalVagas, obs }: Empreendimento): Cadastro => ({ id, nome, incorporadora, fonteSituacao, totalVagas, obs });

const GRUPOS: GrupoDef[] = [
  {
    grupo: "Empreendimento",
    campos: [
      { k: "nome", nome: "Nome", obrigatorio: true, col: 3 },
      { k: "incorporadora", nome: "Incorporadora", col: 3 },
      {
        k: "fonteSituacao",
        nome: "Endereço da situação no site",
        col: 6,
        dica: "Endereço https que o site da incorporadora usa para mostrar unidades e vagas livres. Com ele, o espelho se atualiza sozinho; sem ele, a situação é marcada à mão.",
      },
      { k: "totalVagas", nome: "Total de vagas privativas", tipo: "numero", col: 3 },
      { k: "obs", nome: "Observações", tipo: "area", col: 6 },
    ],
  },
];

const COR: Record<SituacaoNoEspelho, string> = {
  livre: "bg-okf text-ok",
  reservada: "bg-alertaf text-alerta",
  vendida: "bg-errof text-erro",
  indisponivel: "bg-linho text-cinza",
  "sem-leitura": "border border-dashed border-linha text-cinza",
};
const ICONE = { reservada: Clock, vendida: CircleCheck, indisponivel: Ban } as const;
const TOM: Record<SituacaoNoEspelho, Tom> = { livre: "ok", reservada: "alerta", vendida: "erro", indisponivel: "neutro", "sem-leitura": "neutro" };
const LEITURA = 2 * 60_000;
const MAX_ARQUIVO = 10 * 1024 * 1024;

/** Lê a situação no servidor ao abrir, a cada 2 minutos com a tela à vista e ao voltar para ela */
function useSituacao(e?: Empreendimento) {
  const id = e?.fonteSituacao ? e.id : "";
  const fonte = e?.fonteSituacao ?? "";
  const [estado, setEstado] = useState<{ dados: SituacaoAoVivo | null; erro: string; lendo: boolean }>({ dados: null, erro: "", lendo: false });
  const ler = useCallback(async () => {
    if (!id) return;
    setEstado((s) => ({ ...s, lendo: true }));
    try {
      const r = await fetch(`/api/dados/situacao?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não consegui ler a situação no site.");
      setEstado({ dados: j as SituacaoAoVivo, erro: "", lendo: false });
    } catch (x) {
      setEstado((s) => ({ dados: s.dados, erro: (x as Error).message, lendo: false }));
    }
  }, [id]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: o endereço novo pede leitura nova
  useEffect(() => {
    setEstado({ dados: null, erro: "", lendo: false });
    if (!id) return;
    ler();
    const t = setInterval(() => !document.hidden && ler(), LEITURA);
    const voltou = () => !document.hidden && ler();
    document.addEventListener("visibilitychange", voltou);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [id, fonte, ler]);
  return { ...estado, ler };
}

const dinheiro = (v: number) => brl(v, !Number.isInteger(v));
const m2 = (v: number) => (v ? `${num(v, 2)} m²` : "");

export default function Lancamentos() {
  const { dados } = useSarto();
  const { salvar, remover, avisar } = acao();
  const grava = usePosso("empreendimentos", true);
  const lista = dados.empreendimentos;
  const [q, setQ] = useBusca("/lancamentos");
  // da busca geral chega o nome do empreendimento: ele vira a escolha, e a caixa de busca fica para as unidades
  const [escolhido, setEscolhido] = useState(() => (q && lista.find((x) => bate(q, x.nome, x.incorporadora))?.id) || "");
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na chegada pela busca geral
  useEffect(() => {
    if (escolhido) setQ("");
  }, []);
  const e = lista.find((x) => x.id === escolhido) ?? lista[0];
  const viva = useSituacao(e);
  const [filtro, setFiltro] = useState<FiltroEspelho>(FILTRO_VAZIO);
  const [aberta, setAberta] = useState<string | null>(null);
  const [ed, setEd] = useState<Cadastro | null>(null);
  const [apaga, setApaga] = useState(false);
  const [trocar, setTrocar] = useState<{ tabela: TabelaVendas; avisos: string[] } | null>(null);
  const [lendoArquivo, setLendoArquivo] = useState(false);

  const cadastros = useMemo(() => lista.map(cadastroDe), [lista]);
  const avisoRascunho = useRascunho("empreendimento", ed, setEd, cadastros);

  const aoVivo = e?.fonteSituacao ? viva.dados : null;
  const resumo = e ? resumoDoEspelho(e, aoVivo) : null;
  const pisos = e
    ? andares(e, aoVivo, filtro)
        .map((a) => ({ ...a, unidades: a.unidades.filter((u) => bate(q, u.n, u.tipologia, u.vista)) }))
        .filter((a) => a.unidades.length)
    : [];
  const mostradas = pisos.reduce((s, a) => s + a.unidades.length, 0);
  const filtrando = filtro !== FILTRO_VAZIO || !!q;
  const unidade = e?.tabela?.unidades.find((u) => u.n === aberta) ?? null;

  const gravarTabela = (tabela: TabelaVendas, avisos: string[]) => {
    if (!e) return;
    salvar("empreendimentos", { ...e, tabela });
    avisar([`Tabela ${tabela.versao || "nova"} com ${tabela.unidades.length} unidades.`, ...avisos].join(" "), avisos.length ? "dica" : "ok");
  };

  const lerTabela = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f || !e) return;
    if (!/\.xlsx$/i.test(f.name)) return avisar("Envie a tabela em Excel (.xlsx).", "erro");
    if (f.size > MAX_ARQUIVO) return avisar("O arquivo passa de 10 MB. Envie só a tabela de vendas.", "erro");
    setLendoArquivo(true);
    try {
      const r = tabelaDasAbas(await lerAbasXlsx(await f.arrayBuffer()), f.name, agora());
      if ("erro" in r) return avisar(r.erro, "erro");
      if (e.tabela) setTrocar(r);
      else gravarTabela(r.tabela, r.avisos);
    } catch {
      avisar("Não consegui ler o arquivo. Abra no Excel, salve como .xlsx e envie de novo.", "erro");
    } finally {
      setLendoArquivo(false);
    }
  };

  const salvarCadastro = () => {
    if (!ed) return;
    const antes = lista.find((x) => x.id === ed.id);
    const novo: Empreendimento = { ...(antes ?? novoEmpreendimento(hoje())), ...ed, fonteSituacao: ed.fonteSituacao?.trim() || undefined };
    const falta = faltaNoEmpreendimento(novo);
    if (falta) return avisar(falta, "erro");
    salvar("empreendimentos", novo);
    setEscolhido(novo.id);
    setEd(null);
    avisar(antes ? "Cadastro salvo." : "Lançamento cadastrado. Agora suba a tabela de vendas.", "ok");
  };

  const marcar = (u: UnidadeVenda, s: SituacaoUnidade) => {
    if (!e) return;
    salvar("empreendimentos", marcarSituacao(e, u.n, s));
    avisar(`Unidade ${u.n}: ${SITUACOES[s].toLowerCase()}.`, "ok");
  };

  return (
    <>
      <Cabecalho area="COMERCIAL LANÇAMENTOS" titulo="Lançamentos" texto="Espelho de vendas dos empreendimentos na planta: a tabela da incorporadora e a situação de cada unidade.">
        {grava && (
          <Botao tom="cheio" icone={Plus} onClick={() => setEd(cadastroDe(novoEmpreendimento(hoje())))}>
            Novo lançamento
          </Botao>
        )}
      </Cabecalho>

      {!e ? (
        <Vazio
          acao={
            grava && (
              <Botao tom="cheio" icone={Plus} onClick={() => setEd(cadastroDe(novoEmpreendimento(hoje())))}>
                Cadastrar o primeiro
              </Botao>
            )
          }
        >
          Nenhum lançamento cadastrado. Cadastre o empreendimento e suba a tabela de vendas que a incorporadora mandou (Excel).
        </Vazio>
      ) : (
        <>
          <section className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              {lista.length > 1 && <Escolha rotulo="Empreendimento" valor={e.id} onMuda={setEscolhido} opcoes={lista.map((x) => ({ id: x.id, nome: x.nome }))} className="mb-2" />}
              <h2 className="text-[20px] font-semibold leading-tight">
                {e.nome}
                {e.incorporadora && <span className="font-normal text-cinza"> · {e.incorporadora}</span>}
              </h2>
              {e.tabela ? (
                <p className="text-[13px] text-cinza">
                  Tabela {e.tabela.versao || "sem versão"}, importada em {br(e.tabela.importadaEm)} ({e.tabela.arquivo}).
                  {e.tabela.titulo && <span className="block">{e.tabela.titulo}</span>}
                </p>
              ) : (
                <p className="text-[13px] text-cinza">Sem tabela de vendas ainda.</p>
              )}
              <LinhaSituacao e={e} viva={viva} />
            </div>
            {grava && (
              <div className="flex flex-wrap gap-2">
                <label
                  className={cx(
                    estiloBotao(),
                    "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-carvao",
                    lendoArquivo && "pointer-events-none opacity-60",
                  )}
                >
                  <Upload size={16} aria-hidden /> {lendoArquivo ? "Lendo a tabela…" : e.tabela ? "Trocar a tabela" : "Subir a tabela (Excel)"}
                  <input
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    disabled={lendoArquivo}
                    onChange={lerTabela}
                  />
                </label>
                <Botao icone={Pencil} onClick={() => setEd(cadastroDe(e))}>
                  Editar cadastro
                </Botao>
              </div>
            )}
          </section>

          {!e.tabela ? (
            <Vazio>Suba a tabela de vendas da incorporadora (Excel) para montar o espelho. Ela precisa ter o número de cada unidade e o preço (Valor final).</Vazio>
          ) : (
            resumo && (
              <>
                <Numeros>
                  <Numero valor={resumo.conta.livre} nome="Livres" nota={`de ${resumo.total} unidades`} />
                  <Numero valor={resumo.conta.reservada} nome="Reservadas" />
                  <Numero
                    valor={resumo.conta.vendida}
                    nome="Vendidas"
                    nota={resumo.conta.indisponivel ? `${resumo.conta.indisponivel} ${resumo.conta.indisponivel === 1 ? "indisponível" : "indisponíveis"}` : undefined}
                  />
                  <Numero valor={brlInteiro(resumo.vgvLivre)} nome="VGV livre" nota={`de ${brlInteiro(resumo.vgv)} (${e.tabela.blocos[0]?.nome.toLowerCase()})`} />
                  {resumo.vagasLivres !== null ? (
                    <Numero valor={resumo.vagasLivres} nome="Vagas livres" nota={`de ${e.totalVagas}`} />
                  ) : (
                    resumo.vagasOcupadas !== null && <Numero valor={resumo.vagasOcupadas} nome="Vagas ocupadas" nota="Informe o total de vagas no cadastro" />
                  )}
                </Numeros>

                <div className="mb-4 flex flex-wrap items-end gap-2">
                  <Busca valor={q} onMuda={setQ} placeholder="Buscar unidade, tipologia ou vista" />
                  <Escolha
                    rotulo="Tipologia"
                    valor={filtro.tipologia}
                    onMuda={(tipologia) => setFiltro({ ...filtro, tipologia })}
                    opcoes={[{ id: "", nome: "Tipologias" }, ...opcoes(e, "tipologia").map((t) => ({ id: t, nome: t }))]}
                  />
                  <Escolha
                    rotulo="Vista"
                    valor={filtro.vista}
                    onMuda={(vista) => setFiltro({ ...filtro, vista })}
                    opcoes={[{ id: "", nome: "Vistas" }, ...opcoes(e, "vista").map((t) => ({ id: t, nome: t }))]}
                  />
                  <label className="flex min-h-11 items-center gap-2 text-[14px]" htmlFor="preco-ate">
                    Até
                    <Dinheiro id="preco-ate" valor={filtro.ate} onMuda={(ate) => setFiltro({ ...filtro, ate })} className="w-36" />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-[14px]">
                    <input type="checkbox" className="size-4" checked={filtro.soLivres} onChange={(x) => setFiltro({ ...filtro, soLivres: x.target.checked })} />
                    Só livres
                  </label>
                  {filtrando && (
                    <Botao
                      tom="texto"
                      onClick={() => {
                        setFiltro(FILTRO_VAZIO);
                        setQ("");
                      }}
                    >
                      Limpar
                    </Botao>
                  )}
                </div>

                <Legenda />
                <p className="mb-3 text-[13px] text-cinza" role="status">
                  {filtrando ? `${mostradas} de ${resumo.total} unidades com esses filtros.` : `${resumo.total} unidades em ${pisos.length} andares.`}
                </p>

                {pisos.length === 0 ? (
                  <Vazio>Nenhuma unidade com esses filtros.</Vazio>
                ) : (
                  <div className="space-y-2">
                    {pisos.map((a) => (
                      <section key={a.pavimento} className="flex gap-2 border-b border-linha pb-2" aria-label={a.pavimento ? `${a.pavimento}º andar` : "Sem andar"}>
                        <h3 className="w-10 shrink-0 pt-3 text-right text-[13px] font-semibold tabular-nums text-cinza">{a.pavimento ? `${a.pavimento}º` : "—"}</h3>
                        <ul className="flex min-w-0 flex-wrap gap-1.5">
                          {a.unidades.map((u) => {
                            const s = situacaoDa(e, u.n, aoVivo);
                            const I = s in ICONE ? ICONE[s as keyof typeof ICONE] : null;
                            return (
                              <li key={u.n}>
                                <button
                                  type="button"
                                  onClick={() => setAberta(u.n)}
                                  aria-label={`Unidade ${u.n}, ${u.tipologia || "sem tipologia"}, ${SITUACOES[s].toLowerCase()}`}
                                  className={cx(
                                    "inline-flex min-h-11 min-w-14 items-center justify-center gap-1 rounded-lg px-2 text-[14px] font-medium tabular-nums",
                                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carvao",
                                    COR[s],
                                  )}
                                >
                                  {u.n}
                                  {I && <I size={12} aria-hidden />}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </>
            )
          )}
        </>
      )}

      <Gaveta
        aberta={!!unidade}
        titulo={unidade ? `Unidade ${unidade.n}` : ""}
        sub={unidade && e && <Selo tom={TOM[situacaoDa(e, unidade.n, aoVivo)]}>{SITUACOES[situacaoDa(e, unidade.n, aoVivo)]}</Selo>}
        onFecha={() => setAberta(null)}
      >
        {unidade && e?.tabela && (
          <div className="space-y-6">
            <ListaInfo
              itens={[
                ["Andar", unidade.pavimento ? `${unidade.pavimento}º` : ""],
                ["Tipologia", unidade.tipologia],
                ["Área privativa", m2(unidade.area)],
                ["Varanda", m2(unidade.varanda)],
                ["Vista", unidade.vista],
              ]}
            />
            {e.tabela.blocos.map((b, i) => (
              <section key={b.nome + String(i)}>
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{b.nome}</h3>
                <ListaInfo itens={b.colunas.map((c, k): [string, string] => [c || `Coluna ${k + 1}`, dinheiro(unidade.precos[i]?.[k] ?? 0)])} />
              </section>
            ))}
            {e.fonteSituacao ? (
              <Nota>A situação vem do site da incorporadora e se atualiza sozinha.</Nota>
            ) : (
              grava && (
                <section>
                  <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Situação</h3>
                  <Escolha
                    rotulo="Situação da unidade"
                    valor={e.situacaoManual?.[unidade.n] ?? "livre"}
                    onMuda={(s) => marcar(unidade, s)}
                    opcoes={MARCAVEIS.map((s) => ({ id: s, nome: SITUACOES[s] }))}
                  />
                  <p className="mt-1 text-[12px] text-cinza">Sem endereço da situação no cadastro, a situação é marcada à mão.</p>
                </section>
              )
            )}
          </div>
        )}
      </Gaveta>

      <Gaveta
        aberta={!!ed}
        titulo={ed?.nome || "Novo lançamento"}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {lista.some((x) => x.id === ed.id) && (
                <Botao tom="texto" icone={Trash2} onClick={() => setApaga(true)}>
                  Excluir
                </Botao>
              )}
              <Botao tom="cheio" onClick={salvarCadastro}>
                Salvar
              </Botao>
            </>
          )
        }
      >
        {avisoRascunho}
        {ed && <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />}
      </Gaveta>

      <Confirmar
        aberta={apaga}
        titulo="Excluir o lançamento?"
        texto="A tabela de vendas e a situação marcada à mão saem do painel."
        sim="Excluir"
        onSim={() => {
          if (ed) remover("empreendimentos", ed.id);
          setApaga(false);
          setEd(null);
          setEscolhido("");
        }}
        onNao={() => setApaga(false)}
      />

      <Confirmar
        aberta={!!trocar}
        titulo="Trocar a tabela de vendas?"
        texto={
          trocar && e?.tabela ? `A tabela ${e.tabela.versao || "atual"} sai e entra a ${trocar.tabela.versao || "do arquivo"}, com ${trocar.tabela.unidades.length} unidades.` : ""
        }
        sim="Trocar"
        onSim={() => {
          if (trocar) gravarTabela(trocar.tabela, trocar.avisos);
          setTrocar(null);
        }}
        onNao={() => setTrocar(null)}
      />
    </>
  );
}

function LinhaSituacao({ e, viva }: { e: Empreendimento; viva: ReturnType<typeof useSituacao> }) {
  if (!e.fonteSituacao) return <p className="text-[13px] text-cinza">Situação marcada à mão: toque na unidade para mudar.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]" role="status">
      {viva.lendo && !viva.dados ? (
        <span className="text-cinza">Lendo a situação no site…</span>
      ) : viva.dados ? (
        <span className="text-cinza">Situação do site lida em {brHora(viva.dados.em)}.</span>
      ) : null}
      {viva.erro && (
        <span className="text-erro">
          {viva.erro}
          {viva.dados && " Mostrando a última leitura."}
        </span>
      )}
      <Botao pequeno tom="texto" icone={RefreshCw} carregando={viva.lendo} onClick={viva.ler}>
        Ler agora
      </Botao>
    </div>
  );
}

function Legenda() {
  const itens: SituacaoNoEspelho[] = ["livre", "reservada", "vendida", "indisponivel"];
  return (
    <ul className="mb-2 flex flex-wrap gap-3 text-[12px]" aria-label="Legenda">
      {itens.map((s) => {
        const I = s in ICONE ? ICONE[s as keyof typeof ICONE] : null;
        return (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span className={cx("inline-flex size-5 items-center justify-center rounded", COR[s])} aria-hidden>
              {I && <I size={11} />}
            </span>
            {SITUACOES[s]}
          </li>
        );
      })}
    </ul>
  );
}
