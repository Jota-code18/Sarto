"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { type CampoDef, Formulario } from "@/componentes/formulario";
import { Botao, Confirmar, Escolha, Nota } from "@/componentes/ui";
import { brComp, brCompLongo, competencia, hoje, maisComp } from "@/lib/datas";
import { aplicarNasAbertas, CATEGORIAS_FATURA, emAberto, faltaNoLancamento, LADOS, mesesParaEscolher, nomeLado, quandoEntra, sentidoDa } from "@/lib/fatura";
import { brl, novoId, num } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import type { Contrato, LancamentoContrato } from "@/lib/tipos";

const LADOS_CAMPO = LADOS.map((l) => ({ id: l.id, nome: l.nome }));
const TIPOS = [
  { id: "unico", nome: "Uma vez" },
  { id: "recorrente", nome: "Todo mês" },
  { id: "parcelado", nome: "Parcelado" },
];
const mexeNoLocador = (v: Record<string, unknown>) => v.debito === "locador" || v.credito === "locador";

const campos = (meses: string[], fim: string): CampoDef[] => {
  const opcoes = meses.map((m) => ({ id: m, nome: brCompLongo(m) }));
  return [
    { k: "categoria", nome: "Categoria", tipo: "opcoes", col: 3, opcoes: CATEGORIAS_FATURA, obrigatorio: true },
    { k: "descricao", nome: "Descrição (opcional)", col: 3 },
    { k: "debito", nome: "De: quem paga", tipo: "opcoes", col: 3, opcoes: LADOS_CAMPO },
    { k: "credito", nome: "Para: quem recebe", tipo: "opcoes", col: 3, opcoes: LADOS_CAMPO },
    { k: "tipo", nome: "Quando", tipo: "opcoes", col: 3, opcoes: TIPOS },
    { k: "comp", nome: "Primeiro mês", tipo: "opcoes", col: 3, opcoes, se: (v) => v.tipo !== "unico" },
    { k: "comp", nome: "Mês da fatura", tipo: "opcoes", col: 3, opcoes, se: (v) => v.tipo === "unico" },
    { k: "valor", nome: "Valor", tipo: "dinheiro", col: 3, obrigatorio: true, se: (v) => !v.emPct && v.tipo !== "parcelado" },
    { k: "valor", nome: "Valor de cada parcela", tipo: "dinheiro", col: 3, obrigatorio: true, se: (v) => !v.emPct && v.tipo === "parcelado" },
    { k: "valor", nome: "Percentual do aluguel (%)", tipo: "numero", col: 3, obrigatorio: true, se: (v) => !!v.emPct },
    { k: "emPct", nome: "Em % do aluguel", tipo: "sim", col: 3 },
    { k: "parcelas", nome: "Total de parcelas", tipo: "numero", col: 3, se: (v) => v.tipo === "parcelado" },
    { k: "parcela", nome: "Começa na parcela", tipo: "numero", col: 3, dica: "Maior que 1 quando já vinha sendo cobrado fora do painel", se: (v) => v.tipo === "parcelado" },
    {
      k: "ate",
      nome: "Último mês",
      tipo: "opcoes",
      col: 3,
      opcoes: [{ id: "", nome: "Até o fim do contrato" }, ...opcoes.filter((o) => !fim || o.id <= fim)],
      se: (v) => v.tipo === "recorrente",
    },
    { k: "taxaAdm", nome: "Entra na taxa de administração", tipo: "sim", col: 3, se: mexeNoLocador },
    { k: "dimob", nome: "Entra na DIMOB", tipo: "sim", col: 3, se: mexeNoLocador },
  ];
};

/** Guarda os lançamentos no contrato e leva a mudança para as faturas ainda em aberto */
function gravar(k: Contrato, lancamentos: LancamentoContrato[]) {
  const { mudar, varios } = acao();
  mudar("contratos", k.id, { lancamentos });
  const abertas = aplicarNasAbertas({ ...k, lancamentos }, useSarto.getState().dados.cobrancas);
  if (abertas.length) varios("cobrancas", abertas);
}

/**
 * O que entra na fatura além do aluguel: desconto combinado, reparo parcelado, chamada extra. Cada um diz de
 * quem sai e para quem vai. `comp`: aberto dentro de uma fatura, o lançamento novo já nasce no mês dela.
 */
export function LancamentosContrato({ contratoId, comp, onMuda }: { contratoId: string; comp?: string; onMuda?: (l: LancamentoContrato[]) => void }) {
  const k = useSarto((s) => s.dados.contratos.find((c) => c.id === contratoId));
  const cobrancas = useSarto((s) => s.dados.cobrancas);
  const { registrar, avisar, feito } = acao();
  const [ed, setEd] = useState<LancamentoContrato | null>(null);
  const [encerra, setEncerra] = useState<{ l: LancamentoContrato; de: string } | null>(null);
  if (!k) return null;
  const lista = k.lancamentos ?? [];
  const minhas = cobrancas.filter((c) => c.contratoId === k.id);
  // já entrou em fatura fechada: o que foi cobrado fica, então encerra em vez de excluir
  const usado = (l: LancamentoContrato) => minhas.some((c) => !emAberto(c) && c.lancamentos?.some((x) => x.regraId === l.id));
  const abertos = minhas
    .filter(emAberto)
    .map((c) => c.comp)
    .sort();
  // o primeiro mês que ainda aceita lançamento: fatura paga ou cancelada não muda mais
  const fechados = new Set(minhas.filter((c) => !emAberto(c)).map((c) => c.comp));
  let livre = competencia(hoje());
  while (fechados.has(livre)) livre = maisComp(livre, 1);
  const mesPadrao = comp ?? abertos[0] ?? livre;
  const nova = (): LancamentoContrato => ({
    id: novoId(),
    categoria: "Desconto",
    ...sentidoDa("Desconto"),
    valor: 0,
    tipo: "unico",
    comp: mesPadrao,
    criado: feito(),
  });
  const guardar = (nl: LancamentoContrato[], texto: string) => {
    gravar(k, nl);
    onMuda?.(nl);
    registrar("Locação", `${texto} em ${k.imovel}`);
  };
  const falta = ed ? faltaNoLancamento(ed, cobrancas, k.id) : [];
  const meses = [...new Set([...mesesParaEscolher(), ...(ed ? [ed.comp, ed.ate || ed.comp] : []), mesPadrao])].sort();
  return (
    <section aria-label="Lançamentos do contrato">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Lançamentos do contrato</h3>
      {lista.length === 0 && !ed && (
        <p className="mt-1 text-[13px] text-cinza">Nenhum. Use para desconto combinado, reparo parcelado, chamada extra: entra sozinho na fatura de cada mês em que vale.</p>
      )}
      {lista.length > 0 && (
        <ul className="mt-2 divide-y divide-linha">
          {lista.map((l) => (
            <li key={l.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5" aria-label={l.categoria}>
              <div className="min-w-0">
                <p className="font-medium">
                  {l.categoria}
                  {l.descricao && <span className="font-normal text-cinza">, {l.descricao}</span>}
                </p>
                <p className="text-[13px] text-cinza">
                  De {nomeLado(l.debito)} para {nomeLado(l.credito)}. {quandoEntra(l)}.
                </p>
                {(l.taxaAdm || l.dimob) && (
                  <p className="text-[12px] text-cinza">Entra {[l.taxaAdm && "na taxa de administração", l.dimob && "na DIMOB"].filter(Boolean).join(" e ")}</p>
                )}
              </div>
              <div className="flex items-center gap-1">
                <span className="mr-1 tabular-nums">{l.emPct ? `${num(l.valor, Number.isInteger(l.valor) ? 0 : 2)}%` : brl(l.valor)}</span>
                <Botao tom="texto" pequeno icone={Pencil} aria-label={`Editar ${l.categoria}`} onClick={() => setEd(l)} />
                <Botao tom="texto" pequeno icone={Trash2} aria-label={`Tirar ${l.categoria}`} onClick={() => setEncerra({ l, de: abertos[0] ?? competencia(hoje()) })} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {ed ? (
        <div className="mt-3 rounded-xl border border-linha px-4 py-4">
          <Formulario
            grupos={[{ grupo: "", campos: campos(meses, competencia(k.fim)) }]}
            valor={ed}
            onMuda={(n) => setEd(n.categoria === ed.categoria ? n : { ...n, ...sentidoDa(n.categoria) })}
          />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Botao
              tom="cheio"
              disabled={falta.length > 0}
              onClick={() => {
                const novo = !lista.some((l) => l.id === ed.id);
                // locador fora da conta: taxa e DIMOB não se aplicam
                const limpo = mexeNoLocador(ed as unknown as Record<string, unknown>) ? ed : { ...ed, taxaAdm: false, dimob: false };
                guardar(novo ? [...lista, limpo] : lista.map((l) => (l.id === ed.id ? limpo : l)), `${novo ? "lançou" : "mudou"} ${ed.categoria.toLowerCase()}`);
                avisar("Lançamento salvo. As faturas em aberto já mudaram.");
                setEd(null);
              }}
            >
              Salvar lançamento
            </Botao>
            <Botao onClick={() => setEd(null)}>Cancelar</Botao>
            {falta.length > 0 && <span className="text-[13px] text-cinza">Falta: {falta.join(", ")}.</span>}
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <Botao pequeno icone={Plus} onClick={() => setEd(nova())}>
            Novo lançamento
          </Botao>
        </div>
      )}
      <Confirmar
        aberta={!!encerra}
        titulo={encerra && usado(encerra.l) ? `Encerrar ${encerra.l.categoria.toLowerCase()}?` : `Tirar ${encerra?.l.categoria.toLowerCase() ?? ""}?`}
        texto={
          encerra && usado(encerra.l) ? (
            <div className="space-y-3">
              <p>Já entrou em fatura fechada, que não muda. Escolha a partir de qual mês ele deixa de entrar.</p>
              <Escolha
                rotulo="Deixa de entrar a partir de"
                valor={encerra.de}
                onMuda={(de) => setEncerra({ ...encerra, de })}
                opcoes={[...new Set([...mesesParaEscolher(), encerra.de])].sort().map((m) => ({ id: m, nome: brCompLongo(m) }))}
              />
            </div>
          ) : (
            "Sai do contrato e das faturas em aberto."
          )
        }
        sim={encerra && usado(encerra.l) ? "Encerrar" : "Tirar"}
        onNao={() => setEncerra(null)}
        onSim={() => {
          if (encerra) {
            const { l, de } = encerra;
            if (usado(l))
              guardar(
                lista.map((x) => (x.id === l.id ? { ...x, canceladoDe: de } : x)),
                `encerrou ${l.categoria.toLowerCase()} a partir de ${brComp(de)}`,
              );
            else
              guardar(
                lista.filter((x) => x.id !== l.id),
                `tirou ${l.categoria.toLowerCase()}`,
              );
          }
          setEncerra(null);
        }}
      />
      {ed && ed.tipo === "parcelado" && ed.parcelas && ed.valor > 0 && !ed.emPct ? (
        <div className="mt-3">
          <Nota>
            {num(ed.parcelas - (ed.parcela || 1) + 1)} parcelas de {brl(ed.valor)}: {brl(ed.valor * (ed.parcelas - (ed.parcela || 1) + 1))} no total, a última em{" "}
            {brCompLongo(maisComp(ed.comp, Math.max(0, ed.parcelas - (ed.parcela || 1))))}.
          </Nota>
        </div>
      ) : null}
    </section>
  );
}
