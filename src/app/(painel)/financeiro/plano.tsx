"use client";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { Botao, Cartao, cx, Nota, Selo, Tabela, Vazio } from "@/componentes/ui";
import { br, brComp } from "@/lib/datas";
import { CENTROS_PADRAO, centroDe, centrosDe, grupoDe, moverCentro, nomeConta, SECAO_DO_CENTRO, secaoDe, tipoDe } from "@/lib/financeiro";
import { brl, novoId, semAcento } from "@/lib/formato";
import { nomeFrequencia } from "@/lib/recorrencia";
import { acao, useSarto } from "@/lib/store";
import type { CentroCusto, ContaPagar, Secao } from "@/lib/tipos";

const SECOES_CENTRO = Object.entries(SECAO_DO_CENTRO) as [Secao, string][];

/**
 * Plano de contas, como no Aloed: os centros de custo e a seção de cada um, as contas fixas e as
 * categorias com o que está em aberto e o que foi pago no mês.
 */
export function PlanoDeContas({
  comp,
  contas,
  onAbrir,
  onNovaFixa,
  onCategoria,
}: {
  comp: string;
  /** as contas do recorte da tela (seção e centro) */
  contas: ContaPagar[];
  onAbrir: (c: ContaPagar) => void;
  onNovaFixa: () => void;
  onCategoria: (categoria: string) => void;
}) {
  return (
    <div className="space-y-6">
      <Centros />
      <ContasFixas contas={contas} onAbrir={onAbrir} onNovaFixa={onNovaFixa} />
      <Categorias comp={comp} contas={contas} onCategoria={onCategoria} />
    </div>
  );
}

function Centros() {
  const { dados } = useSarto();
  const { salvar, varios, remover, registrar, avisar } = acao();
  const grava = usePosso("centrosCusto", true);
  const idNome = useId();
  const idSecao = useId();
  const [nome, setNome] = useState("");
  const [secao, setSecao] = useState<Secao>("geral");
  const centros = centrosDe(dados.centrosCusto);
  const usos = (c: CentroCusto) => dados.contasPagar.filter((x) => centroDe(x) === c.nome).length + dados.lancamentos.filter((x) => centroDe(x) === c.nome).length;
  /** o primeiro cadastro guarda os de sempre junto, para nenhum sumir */
  const cadastrar = (c: CentroCusto) => {
    if (!dados.centrosCusto.length)
      varios(
        "centrosCusto",
        CENTROS_PADRAO.filter((x) => x.id !== c.id),
      );
    salvar("centrosCusto", c);
  };
  const mudarSecao = (c: CentroCusto, s: Secao) => {
    cadastrar({ ...c, secao: s });
    const contas = moverCentro(dados.contasPagar, c.nome, s);
    const lans = moverCentro(dados.lancamentos, c.nome, s);
    if (contas.length) varios("contasPagar", contas);
    if (lans.length) varios("lancamentos", lans);
    registrar("Financeiro", `passou o centro de custo ${c.nome} para ${SECAO_DO_CENTRO[s]}`);
    avisar(
      contas.length + lans.length
        ? `${c.nome} agora é de ${SECAO_DO_CENTRO[s]}, com ${contas.length + lans.length} contas e lançamentos`
        : `${c.nome} agora é de ${SECAO_DO_CENTRO[s]}`,
    );
  };
  const limpo = nome.trim();
  const repetido = centros.some((c) => semAcento(c.nome) === semAcento(limpo));
  return (
    <Cartao titulo="Centros de custo">
      <p className="mb-3 text-[13px] text-cinza">Cada centro pertence a uma seção. No lançamento, escolha o centro: a seção vem dele.</p>
      <ul className="divide-y divide-linha">
        {centros.map((c) => {
          const n = usos(c);
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-medium">
                {c.nome} <span className="text-[12px] font-normal text-cinza">{n ? `${n} contas e lançamentos` : "sem uso"}</span>
              </span>
              <span className="flex items-center gap-2">
                <select aria-label={`Seção de ${c.nome}`} className="campo w-auto" value={c.secao} disabled={!grava} onChange={(e) => mudarSecao(c, e.target.value as Secao)}>
                  {SECOES_CENTRO.map(([id, nomeSecao]) => (
                    <option key={id} value={id}>
                      {nomeSecao}
                    </option>
                  ))}
                </select>
                {grava && !n && centros.length > 1 && dados.centrosCusto.some((x) => x.id === c.id) && (
                  <Botao
                    pequeno
                    tom="texto"
                    onClick={() => {
                      remover("centrosCusto", c.id);
                      registrar("Financeiro", `removeu o centro de custo ${c.nome}`);
                    }}
                  >
                    Remover
                  </Botao>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {grava ? (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!limpo || repetido) return;
            cadastrar({ id: novoId(), nome: limpo, secao });
            registrar("Financeiro", `cadastrou o centro de custo ${limpo} (${SECAO_DO_CENTRO[secao]})`);
            setNome("");
          }}
        >
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <label htmlFor={idNome} className="mb-1.5 block text-[13px] font-medium">
              Novo centro de custo
            </label>
            <input id={idNome} className="campo" value={nome} placeholder="Ex.: Marketing" onChange={(e) => setNome(e.target.value)} />
          </div>
          <div>
            <label htmlFor={idSecao} className="mb-1.5 block text-[13px] font-medium">
              Seção
            </label>
            <select id={idSecao} className="campo w-auto" value={secao} onChange={(e) => setSecao(e.target.value as Secao)}>
              {SECOES_CENTRO.map(([id, nomeSecao]) => (
                <option key={id} value={id}>
                  {nomeSecao}
                </option>
              ))}
            </select>
          </div>
          <Botao type="submit" falta={repetido ? "Já existe um centro com esse nome." : [!limpo && "novo centro de custo"]}>
            <Plus size={16} /> Adicionar
          </Botao>
          {repetido && <p className="w-full text-[12px] text-erro">Já existe um centro com esse nome.</p>}
        </form>
      ) : (
        <p className="mt-3 text-[12px] text-cinza">Só quem cuida do financeiro muda os centros de custo.</p>
      )}
    </Cartao>
  );
}

interface Fixa {
  id: string;
  ultima: ContaPagar;
  proxima?: ContaPagar;
  pagas: number;
  total: number;
}

/** Cada conta fixa (série), com a próxima em aberto */
function fixas(contas: ContaPagar[]): Fixa[] {
  const m = new Map<string, Fixa>();
  for (const c of contas) {
    if (!c.serie) continue;
    const f = m.get(c.serie.id) ?? { id: c.serie.id, ultima: c, pagas: 0, total: 0 };
    if ((c.serie.n ?? 0) > (f.ultima.serie?.n ?? 0)) f.ultima = c;
    if (c.pagoEm) f.pagas++;
    else if (!f.proxima || c.vencimento < f.proxima.vencimento) f.proxima = c;
    f.total++;
    m.set(c.serie.id, f);
  }
  return [...m.values()].sort(
    (a, b) => (a.proxima?.vencimento ?? "9").localeCompare(b.proxima?.vencimento ?? "9") || nomeConta(a.ultima).localeCompare(nomeConta(b.ultima), "pt-BR"),
  );
}

function ContasFixas({ contas, onAbrir, onNovaFixa }: { contas: ContaPagar[]; onAbrir: (c: ContaPagar) => void; onNovaFixa: () => void }) {
  const xs = fixas(contas);
  return (
    <Cartao
      titulo={`Contas fixas e recorrentes (${xs.length})`}
      acao={
        <Botao pequeno onClick={onNovaFixa}>
          <Plus size={16} /> Nova conta fixa
        </Botao>
      }
    >
      {xs.length === 0 ? (
        <Vazio>
          Nenhuma conta fixa. Cadastre aluguel, internet, contabilidade, água e energia uma vez só: as próximas já entram na lista e no fluxo de caixa. Para água e energia, marque
          que o valor muda.
        </Vazio>
      ) : (
        <Tabela className="md:min-w-[680px]">
          <thead>
            <tr>
              <th>Conta</th>
              <th>Repete</th>
              <th>Próxima</th>
              <th className="n">Valor</th>
            </tr>
          </thead>
          <tbody>
            {xs.map((f) => {
              const s = f.ultima.serie;
              const c = f.proxima ?? f.ultima;
              const pagar = tipoDe(c) === "pagar";
              return (
                <tr key={f.id} className="clica">
                  <td>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => onAbrir(c)}>
                      {nomeConta(c)}
                    </button>
                    <span className="block text-[12px] text-cinza">
                      {c.categoria} · {centroDe(c)}
                    </span>
                  </td>
                  <td>
                    {s ? nomeFrequencia(s.freq) : ""}
                    <span className="block text-[12px] text-cinza">{s?.de ? `${f.pagas} de ${s.de} pagas` : s?.fim ? "encerrada" : "sem fim"}</span>
                  </td>
                  <td>{f.proxima ? br(f.proxima.vencimento) : <Selo tom="ok">Todas pagas</Selo>}</td>
                  <td className={cx("n font-medium", pagar ? "text-erro" : "text-ok")}>
                    {brl((pagar ? -1 : 1) * Math.abs(c.valor))}
                    {s?.variavel && <span className="block text-[11px] font-normal text-cinza">{c.estimado ? "estimado, varia" : "varia"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabela>
      )}
    </Cartao>
  );
}

interface LinhaCategoria {
  nome: string;
  grupo: string;
  abertas: number;
  aberto: number;
  noMes: number;
}

function Categorias({ comp, contas, onCategoria }: { comp: string; contas: ContaPagar[]; onCategoria: (c: string) => void }) {
  const linhas = (tipo: "pagar" | "receber") => {
    const m = new Map<string, LinhaCategoria>();
    for (const c of contas.filter((x) => tipoDe(x) === tipo && x.categoria)) {
      const l = m.get(c.categoria) ?? { nome: c.categoria, grupo: grupoDe(c.categoria, tipo, secaoDe(c)), abertas: 0, aberto: 0, noMes: 0 };
      if (!c.pagoEm) {
        l.abertas++;
        l.aberto += Math.abs(c.valor);
      } else if (c.pagoEm.startsWith(comp)) l.noMes += c.baixa?.total ?? Math.abs(c.valor);
      m.set(c.categoria, l);
    }
    return [...m.values()].sort((a, b) => a.grupo.localeCompare(b.grupo, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
  };
  const blocos = [
    { tipo: "pagar" as const, titulo: "Despesas", pago: "Pago" },
    { tipo: "receber" as const, titulo: "Receitas", pago: "Recebido" },
  ];
  return (
    <Cartao titulo="Categorias">
      <Nota>Categoria nova nasce no lançamento, em Outra categoria. Toque numa categoria para ver as contas dela.</Nota>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        {blocos.map((b) => {
          const ls = linhas(b.tipo);
          return (
            <section key={b.tipo}>
              <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{b.titulo}</h3>
              {ls.length === 0 ? (
                <p className="text-[14px] text-cinza">Nenhuma conta aqui ainda.</p>
              ) : (
                <ul className="divide-y divide-linha">
                  {ls.map((l, i) => (
                    <li key={l.nome} className="py-1.5">
                      {(i === 0 || ls[i - 1].grupo !== l.grupo) && <p className="pt-2 pb-1 text-[12px] font-medium text-cinza">{l.grupo}</p>}
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[var(--radius-campo)] px-2 text-left hover:bg-linho"
                        onClick={() => onCategoria(l.nome)}
                      >
                        <span className="min-w-0 truncate">{l.nome}</span>
                        <span className="shrink-0 text-right text-[12px] text-cinza tabular-nums">
                          {l.abertas ? `${l.abertas} em aberto · ${brl(l.aberto, false)}` : "nada em aberto"}
                          {l.noMes > 0 && (
                            <span className="block">
                              {b.pago} em {brComp(comp)}: {brl(l.noMes, false)}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Cartao>
  );
}
