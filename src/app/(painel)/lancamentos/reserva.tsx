"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Confirmar, cx, Gaveta, ListaInfo, Nota } from "@/componentes/ui";
import { br } from "@/lib/datas";
import type { SituacaoAoVivo } from "@/lib/espelho";
import { brl, num } from "@/lib/formato";
import { avisosDaReserva, colunaDaOpcao, comValores, faltaNaReserva, manualAposReserva, opcoesDaTabela, valoresDaTabela } from "@/lib/reservas";
import { acao, useSarto } from "@/lib/store";
import type { Empreendimento, ReservaLancamento } from "@/lib/tipos";

const dinheiro = (v: number) => brl(v, !Number.isInteger(v));

/**
 * A reserva que a Sarto fez para um cliente, como uma linha da planilha: dados do cliente, unidade, vaga,
 * opção e observações. Pavimento, tipologia, área, vista e valores vêm da tabela; com vaga, do bloco com vaga.
 */
export function GavetaReserva({ e, aoVivo, reserva, onFecha }: { e: Empreendimento; aoVivo: SituacaoAoVivo | null; reserva: ReservaLancamento | null; onFecha: () => void }) {
  const { salvar, remover, avisar } = acao();
  const todas = useSarto().dados.reservas;
  const [ed, setEd] = useState<ReservaLancamento | null>(null);
  const [apaga, setApaga] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: abre de novo só quando muda a reserva
  useEffect(() => setEd(reserva), [reserva?.id]);
  // um rascunho por lançamento: a reserva nova de um não aparece para recuperar no outro
  const avisoRascunho = useRascunho(`reserva-${e.id}`, ed, setEd, todas);

  const antes = ed ? todas.find((x) => x.id === ed.id) : undefined;
  const opcoes = opcoesDaTabela(e.tabela);
  const unidades = useMemo(() => e.tabela?.unidades.map((u) => u.n) ?? [], [e.tabela]);
  const grupos: GrupoDef[] = [
    {
      grupo: "Cliente",
      campos: [
        { k: "cliente", nome: "Nome", obrigatorio: true, col: 6 },
        { k: "cpf", nome: "CPF", tipo: "doc", obrigatorio: true, col: 2 },
        { k: "telefone", nome: "Telefone", tipo: "tel", col: 2 },
        { k: "email", nome: "E-mail", tipo: "email", col: 2 },
      ],
    },
    {
      grupo: "Unidade e pagamento",
      descricao: "Pavimento, tipologia e valores vêm da tabela. Com nº de vaga, os valores são os com vaga.",
      campos: [
        { k: "unidade", nome: "Unidade", obrigatorio: true, col: 2, sugestoes: unidades },
        { k: "vaga", nome: "Vaga nº", col: 2, dica: "Em branco, a reserva é sem vaga." },
        ...(opcoes.length
          ? [
              {
                k: "opcao",
                nome: "Opção escolhida",
                tipo: "opcoes" as const,
                col: 2 as const,
                opcoes: [{ id: "", nome: "Ainda não escolheu" }, ...opcoes.map((o) => ({ id: o, nome: o }))],
              },
            ]
          : []),
        { k: "obs", nome: "Observações", tipo: "area", col: 6 },
      ],
    },
  ];

  const pronta = ed ? comValores(ed, antes, e) : null;
  const u = pronta ? e.tabela?.unidades.find((x) => x.n === pronta.unidade) : undefined;
  const agora = pronta && antes ? valoresDaTabela(e, pronta.unidade, pronta.vaga) : null;
  const tabelaMudou = !!agora && !!pronta && (agora.versao !== pronta.versao || agora.valores.join() !== pronta.valores.join());
  const avisos = pronta ? avisosDaReserva(pronta, e, aoVivo) : [];
  const manual = !e.fonteSituacao;

  const gravar = () => {
    if (!pronta) return;
    const falta = faltaNaReserva(pronta, e, todas);
    if (falta) return avisar(falta, "erro");
    salvar("reservas", pronta);
    const marcado = manualAposReserva(e, pronta.unidade, antes?.unidade ?? null);
    if (marcado !== e) salvar("empreendimentos", marcado);
    avisar(`Reserva da unidade ${pronta.unidade} salva.`, "ok");
    onFecha();
  };
  const excluir = () => {
    if (!antes) return;
    remover("reservas", antes.id);
    const marcado = manualAposReserva(e, null, antes.unidade);
    if (marcado !== e) salvar("empreendimentos", marcado);
    avisar(`Reserva da unidade ${antes.unidade} excluída.`, "ok");
    setApaga(false);
    onFecha();
  };

  return (
    <>
      <Gaveta
        aberta={!!ed}
        larga
        titulo={antes ? `Reserva de ${antes.cliente}` : "Nova reserva"}
        sub={`${e.nome}${antes ? ` · feita em ${br(antes.criadoEm)}` : ""}`}
        onFecha={onFecha}
        rodape={
          <>
            {antes && (
              <Botao tom="texto" icone={Trash2} onClick={() => setApaga(true)}>
                Excluir
              </Botao>
            )}
            <Botao tom="cheio" onClick={gravar}>
              Salvar reserva
            </Botao>
          </>
        }
      >
        {avisoRascunho}
        {ed && pronta && (
          <div className="space-y-6">
            <Formulario grupos={grupos} valor={ed} onMuda={setEd} />
            {avisos.map((a) => (
              <Nota key={a} tom="alerta">
                {a}
              </Nota>
            ))}
            {u && (
              <section>
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Unidade {u.n}</h3>
                <ListaInfo
                  itens={[
                    ["Pavimento", u.pavimento ? `${u.pavimento}º` : "Térreo"],
                    ["Tipologia", u.tipologia],
                    ["Área privativa", u.area ? `${num(u.area, 2)} m²` : ""],
                    ["Vista", u.vista],
                  ]}
                />
              </section>
            )}
            {pronta.colunas.length > 0 && (
              <section>
                <h3 className="text-[13px] font-semibold uppercase tracking-wide">Valores · {pronta.bloco}</h3>
                <p className="mb-2 text-[12px] text-cinza">
                  Tabela {pronta.versao || "sem versão"}
                  {antes ? ", guardados no dia da reserva." : ", guardados ao salvar."}
                  {pronta.opcao ? ` Em destaque, o que vale para a ${pronta.opcao}.` : ""}
                </p>
                <dl className="divide-y divide-linha rounded-[var(--radius-campo)] border border-linha">
                  {pronta.colunas.map((c, i) => {
                    const destaque = colunaDaOpcao(c, pronta.opcao);
                    return (
                      <div key={c + String(i)} className={cx("flex items-baseline justify-between gap-3 px-3 py-2 text-[14px]", destaque && "bg-linho font-semibold")}>
                        <dt>{c}</dt>
                        <dd className="tabular-nums">{dinheiro(pronta.valores[i] ?? 0)}</dd>
                      </div>
                    );
                  })}
                </dl>
                {tabelaMudou && agora && (
                  <p className="mt-2 text-[12px] text-cinza">
                    A tabela atual ({agora.versao || "sem versão"}) dá {dinheiro(agora.valores[0] ?? 0)} para esta unidade. A reserva mantém o preço do dia em que foi feita.
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </Gaveta>

      <Confirmar
        aberta={apaga}
        titulo="Excluir a reserva?"
        texto={`Os dados do cliente saem do painel.${manual ? ` A unidade ${antes?.unidade ?? ""} volta a aparecer livre.` : ""}`}
        sim="Excluir"
        onSim={excluir}
        onNao={() => setApaga(false)}
      />
    </>
  );
}
