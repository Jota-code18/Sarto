"use client";
import { Plus, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { CampoNumero, Dinheiro } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Confirmar, cx, Escolha, Gaveta, Nota } from "@/componentes/ui";
import { agora } from "@/lib/datas";
import { grandeDemais } from "@/lib/espelho";
import { brlInteiro, num } from "@/lib/formato";
import { comPosicoes, entregaPct, faltaNaPlanta, novaCondicao, novaPosicao, numeroDa, plantaVazia, tabelaDaPlanta } from "@/lib/planta";
import { acao, useSarto } from "@/lib/store";
import type { CondicaoPlanta, Empreendimento, Planta, PosicaoPlanta } from "@/lib/tipos";

type Edicao = Planta & { id: string };

const TIPOS: { id: CondicaoPlanta["tipo"]; nome: string }[] = [
  { id: "parcelado", nome: "Parcelado (entrada, mensais, balões e entrega)" },
  { id: "price", nome: "Financiado pela Price" },
];

/** Só o que gera a tabela; preço escrito à mão em unidade que deixou de existir sai */
function limpa({ id: _, ...p }: Edicao): Planta {
  const existem = new Set<string>();
  for (let a = p.de; a <= p.ate; a++) for (const x of p.posicoes) existem.add(numeroDa(a, x.final));
  return {
    ...p,
    versao: p.versao.trim(),
    posicoes: p.posicoes.map((x) => ({ ...x, final: x.final.trim().padStart(2, "0"), tipologia: x.tipologia.trim(), vista: x.vista.trim() })),
    condicoes: p.condicoes.map((c) => ({ ...c, nome: c.nome.trim() })),
    precos: Object.fromEntries(Object.entries(p.precos).filter(([n]) => existem.has(n))),
  };
}

/**
 * Monta a tabela de vendas sem planilha: andares, as unidades de um andar (final, tipologia, área,
 * varanda, vista), o preço do m², a vaga e as condições de pagamento. O que foi digitado fica guardado
 * no aparelho até salvar ou descartar.
 */
export function MontarTabela({ e, onFecha }: { e: Empreendimento | null; onFecha: () => void }) {
  const { salvar, avisar } = acao();
  const base = useId();
  const [ed, setEd] = useState<Edicao | null>(null);
  const [trocar, setTrocar] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: abre de novo só quando muda o lançamento
  useEffect(() => {
    setEd(e ? { ...(e.planta ?? plantaVazia()), id: e.id } : null);
  }, [e?.id]);
  // cada lançamento tem o próprio rascunho, mesmo antes de ter tabela montada; a lista não some ao fechar a
  // gaveta, senão o rascunho pareceria salvo e sairia
  const todos = useSarto().dados.empreendimentos;
  const gravados = useMemo(() => todos.map((x) => ({ ...(x.planta ?? plantaVazia()), id: x.id })), [todos]);
  const avisoRascunho = useRascunho("planta", ed, (v) => setEd(v), gravados);

  const falta = ed ? faltaNaPlanta(ed) : null;
  const previa = useMemo(() => (ed && !falta ? tabelaDaPlanta(limpa(ed), agora()) : null), [ed, falta]);
  const sugestoes = (campo: "tipologia" | "vista") => [...new Set((ed?.posicoes ?? []).map((x) => x[campo].trim()).filter(Boolean))];

  const muda = (x: Partial<Planta>) => ed && setEd({ ...ed, ...x });
  const mudaPosicao = (i: number, x: Partial<PosicaoPlanta>) => ed && setEd({ ...ed, posicoes: ed.posicoes.map((p, k) => (k === i ? { ...p, ...x } : p)) });
  const mudaCondicao = (i: number, x: Partial<CondicaoPlanta>) => ed && setEd({ ...ed, condicoes: ed.condicoes.map((c, k) => (k === i ? { ...c, ...x } : c)) });

  const gravar = () => {
    if (!e || !ed) return;
    const planta = limpa(ed);
    const novo: Empreendimento = { ...e, planta, tabela: tabelaDaPlanta(planta, agora()) };
    if (grandeDemais(novo)) return avisar("A tabela ficou grande demais para gravar. Diminua os andares ou as unidades por andar.", "erro");
    salvar("empreendimentos", novo);
    avisar(`Tabela montada: ${novo.tabela?.unidades.length} unidades.`, "ok");
    setTrocar(false);
    onFecha();
  };
  const pedirParaGravar = () => {
    if (falta) return avisar(falta, "erro");
    if (e?.tabela && !e.planta) return setTrocar(true);
    gravar();
  };

  const exemplo = previa?.unidades[0];
  const andaresN = ed ? ed.ate - ed.de + 1 : 0;

  return (
    <>
      <Gaveta
        aberta={!!ed}
        larga
        titulo={e?.planta ? "Ajustar a tabela" : "Montar a tabela"}
        sub={e?.nome}
        onFecha={onFecha}
        rodape={
          <Botao tom="cheio" onClick={pedirParaGravar}>
            Salvar a tabela
          </Botao>
        }
      >
        {avisoRascunho}
        {ed && (
          <div className="space-y-8">
            <Secao titulo="Andares" texto="As unidades vão do andar inicial ao final; o número junta o andar e o final (2301 é o final 01 do 23º).">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Campo id={`${base}-de`} rotulo="Do andar">
                  {(id) => <CampoNumero id={id} valor={ed.de} onMuda={(de) => muda({ de })} />}
                </Campo>
                <Campo id={`${base}-ate`} rotulo="Até o andar">
                  {(id) => <CampoNumero id={id} valor={ed.ate} onMuda={(ate) => muda({ ate })} />}
                </Campo>
                <Campo id={`${base}-versao`} rotulo="Versão da tabela">
                  {(id) => <input id={id} className="campo" placeholder="V1" value={ed.versao} onChange={(x) => muda({ versao: x.target.value })} />}
                </Campo>
              </div>
            </Secao>

            <Secao titulo="Unidades de cada andar" texto="Todo andar repete estes finais. Preencha a tipologia, a área, a varanda e a vista de cada um.">
              <Campo id={`${base}-qtd`} rotulo="Unidades por andar">
                {(id) => <CampoNumero id={id} valor={ed.posicoes.length} onMuda={(n) => setEd(comPosicoes(ed, n) as Edicao)} className="w-28" />}
              </Campo>
              {ed.posicoes.length > 0 && (
                <div className="mt-4">
                  <div
                    aria-hidden
                    className="mb-1 hidden gap-2 px-1 text-[12px] font-medium text-cinza sm:grid sm:grid-cols-[4.5rem_minmax(0,1.3fr)_6.5rem_6.5rem_minmax(0,1fr)_2.75rem]"
                  >
                    <span>Final</span>
                    <span>Tipologia</span>
                    <span>Área (m²)</span>
                    <span>Varanda (m²)</span>
                    <span>Vista</span>
                  </div>
                  <ul className="space-y-2">
                    {ed.posicoes.map((x, i) => {
                      const id = `${base}-p${i}`;
                      return (
                        <li
                          // biome-ignore lint/suspicious/noArrayIndexKey: a ordem dos finais é a identidade da linha
                          key={i}
                          className="grid grid-cols-2 gap-2 rounded-[var(--radius-campo)] border border-linha p-2 sm:grid-cols-[4.5rem_minmax(0,1.3fr)_6.5rem_6.5rem_minmax(0,1fr)_2.75rem] sm:items-center sm:border-0 sm:p-1"
                        >
                          <Celula id={`${id}-final`} rotulo="Final" sobre={`da linha ${i + 1}`}>
                            <input
                              id={`${id}-final`}
                              className="campo tabular-nums"
                              inputMode="numeric"
                              value={x.final}
                              onChange={(v) => mudaPosicao(i, { final: v.target.value.replace(/\D/g, "").slice(0, 2) })}
                            />
                          </Celula>
                          <Celula id={`${id}-tipo`} rotulo="Tipologia" sobre={`do final ${x.final}`} largo>
                            <input id={`${id}-tipo`} className="campo" list={`${base}-tipos`} value={x.tipologia} onChange={(v) => mudaPosicao(i, { tipologia: v.target.value })} />
                          </Celula>
                          <Celula id={`${id}-area`} rotulo="Área (m²)" sobre={`do final ${x.final}`}>
                            <CampoNumero id={`${id}-area`} valor={x.area} onMuda={(area) => mudaPosicao(i, { area })} />
                          </Celula>
                          <Celula id={`${id}-varanda`} rotulo="Varanda (m²)" sobre={`do final ${x.final}`}>
                            <CampoNumero id={`${id}-varanda`} valor={x.varanda} onMuda={(varanda) => mudaPosicao(i, { varanda })} />
                          </Celula>
                          <Celula id={`${id}-vista`} rotulo="Vista" sobre={`do final ${x.final}`} largo>
                            <input id={`${id}-vista`} className="campo" list={`${base}-vistas`} value={x.vista} onChange={(v) => mudaPosicao(i, { vista: v.target.value })} />
                          </Celula>
                          <button
                            type="button"
                            aria-label={`Tirar o final ${x.final}`}
                            onClick={() => setEd({ ...ed, posicoes: ed.posicoes.filter((_, k) => k !== i) })}
                            className="col-span-2 grid min-h-11 place-items-center justify-self-end rounded-full px-3 text-cinza hover:bg-linho hover:text-erro sm:col-span-1 sm:size-11 sm:px-0"
                          >
                            <Trash2 size={16} aria-hidden />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <datalist id={`${base}-tipos`}>
                    {sugestoes("tipologia").map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  <datalist id={`${base}-vistas`}>
                    {sugestoes("vista").map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  <Botao className="mt-2" icone={Plus} onClick={() => setEd({ ...ed, posicoes: [...ed.posicoes, novaPosicao(ed.posicoes.length + 1)] })}>
                    Mais um final
                  </Botao>
                </div>
              )}
            </Secao>

            <Secao
              titulo="Preço e vaga"
              texto="O preço de cada unidade é a área (com a parte da varanda) vezes o preço do m². Depois dá para mudar o preço de uma unidade no espelho."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo id={`${base}-m2`} rotulo="Preço do m² (no primeiro andar)">
                  {(id) => <Dinheiro id={id} valor={ed.m2} onMuda={(m2) => muda({ m2 })} />}
                </Campo>
                <Campo id={`${base}-varanda`} rotulo="Parte da varanda que entra no preço (%)">
                  {(id) => <CampoNumero id={id} valor={ed.varandaPct} onMuda={(varandaPct) => muda({ varandaPct })} />}
                </Campo>
                <Campo id={`${base}-andar`} rotulo="Cada andar acima soma ao m² (%)">
                  {(id) => <CampoNumero id={id} valor={ed.porAndarPct} onMuda={(porAndarPct) => muda({ porAndarPct })} />}
                </Campo>
                <Campo id={`${base}-vaga`} rotulo="Valor da vaga (vazio se não vende vaga)">
                  {(id) => <Dinheiro id={id} valor={ed.vaga} onMuda={(vaga) => muda({ vaga })} />}
                </Campo>
              </div>
            </Secao>

            <Secao titulo="Condições de pagamento" texto="Cada condição vira colunas na tabela, com o valor de cada parte. Sem condição, a tabela mostra só o valor final.">
              <ul className="space-y-3">
                {ed.condicoes.map((c, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a ordem das condições é a identidade
                  <li key={i} className="rounded-[var(--radius-campo)] border border-linha p-3">
                    <Condicao base={`${base}-c${i}`} c={c} onMuda={(x) => mudaCondicao(i, x)} onTira={() => setEd({ ...ed, condicoes: ed.condicoes.filter((_, k) => k !== i) })} />
                  </li>
                ))}
              </ul>
              <Botao className="mt-2" icone={Plus} onClick={() => setEd({ ...ed, condicoes: [...ed.condicoes, novaCondicao(ed.condicoes.length + 1)] })}>
                Mais uma condição
              </Botao>
            </Secao>

            <div role="status">
              {falta ? (
                <Nota tom="alerta">{falta}</Nota>
              ) : (
                previa &&
                exemplo && (
                  <Nota tom="ok">
                    Gera {previa.unidades.length} unidades em {andaresN} {andaresN === 1 ? "andar" : "andares"}. Unidade {exemplo.n}: {brlInteiro(exemplo.precos[0][0])}
                    {exemplo.precos[1] ? ` sem vaga, ${brlInteiro(exemplo.precos[1][0])} com vaga` : ""}.
                  </Nota>
                )
              )}
            </div>
          </div>
        )}
      </Gaveta>

      <Confirmar
        aberta={trocar}
        titulo="Trocar a tabela da planilha?"
        texto={`A tabela ${e?.tabela?.versao || "da planilha"} sai e entra a montada aqui, com ${previa?.unidades.length ?? 0} unidades.`}
        sim="Trocar"
        onSim={gravar}
        onNao={() => setTrocar(false)}
      />
    </>
  );
}

function Condicao({ base, c, onMuda, onTira }: { base: string; c: CondicaoPlanta; onMuda: (x: Partial<CondicaoPlanta>) => void; onTira: () => void }) {
  const entrega = entregaPct(c);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Campo id={`${base}-nome`} rotulo="Nome" className="min-w-40 flex-1">
          {(id) => <input id={id} className="campo" value={c.nome} onChange={(x) => onMuda({ nome: x.target.value })} />}
        </Campo>
        <Escolha rotulo={`Tipo da ${c.nome || "condição"}`} valor={c.tipo} onMuda={(tipo) => onMuda({ tipo })} opcoes={TIPOS} />
        <button
          type="button"
          aria-label={`Tirar a ${c.nome || "condição"}`}
          onClick={onTira}
          className="grid size-11 place-items-center rounded-full text-cinza hover:bg-linho hover:text-erro"
        >
          <Trash2 size={16} aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Campo id={`${base}-entrada`} rotulo="Entrada (%)">
          {(id) => <CampoNumero id={id} valor={c.entrada} onMuda={(entrada) => onMuda({ entrada })} />}
        </Campo>
        {c.tipo === "price" ? (
          <>
            <Campo id={`${base}-parcelas`} rotulo="Parcelas">
              {(id) => <CampoNumero id={id} valor={c.mensais} onMuda={(mensais) => onMuda({ mensais })} />}
            </Campo>
            <Campo id={`${base}-juros`} rotulo="Juros ao mês (%)">
              {(id) => <CampoNumero id={id} valor={c.juros} onMuda={(juros) => onMuda({ juros })} />}
            </Campo>
          </>
        ) : (
          <>
            <Campo id={`${base}-mensais`} rotulo="Mensais (vezes)">
              {(id) => <CampoNumero id={id} valor={c.mensais} onMuda={(mensais) => onMuda({ mensais })} />}
            </Campo>
            <Campo id={`${base}-mensaispct`} rotulo="Nas mensais (%)">
              {(id) => <CampoNumero id={id} valor={c.mensaisPct} onMuda={(mensaisPct) => onMuda({ mensaisPct })} />}
            </Campo>
            <Campo id={`${base}-baloes`} rotulo="Balões (vezes)">
              {(id) => <CampoNumero id={id} valor={c.baloes} onMuda={(baloes) => onMuda({ baloes })} />}
            </Campo>
            <Campo id={`${base}-baloespct`} rotulo="Nos balões (%)">
              {(id) => <CampoNumero id={id} valor={c.baloesPct} onMuda={(baloesPct) => onMuda({ baloesPct })} />}
            </Campo>
            <div className="text-[13px]">
              <span className="block text-cinza">Na entrega</span>
              <span className={cx("block min-h-11 pt-2.5 text-[15px] tabular-nums", entrega < 0 && "text-erro")}>{num(entrega, entrega % 1 ? 1 : 0)}%</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Secao({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-[15px] font-semibold">{titulo}</h3>
      <p className="mb-3 max-w-prose text-[13px] text-cinza">{texto}</p>
      {children}
    </section>
  );
}

function Campo({ id, rotulo, className, children }: { id: string; rotulo: string; className?: string; children: (id: string) => ReactNode }) {
  return (
    <div className={cx("grid gap-1", className)}>
      <label htmlFor={id} className="text-[13px] text-cinza">
        {rotulo}
      </label>
      {children(id)}
    </div>
  );
}

/** Célula da linha de um final: no celular, com o rótulo em cima; no computador, o cabeçalho faz esse papel */
function Celula({ id, rotulo, sobre, largo, children }: { id: string; rotulo: string; sobre: string; largo?: boolean; children: ReactNode }) {
  return (
    <div className={cx("grid gap-1", largo && "col-span-2 sm:col-span-1")}>
      <label htmlFor={id} className="text-[12px] text-cinza sm:sr-only">
        {rotulo} <span className="sr-only">{sobre}</span>
      </label>
      {children}
    </div>
  );
}
