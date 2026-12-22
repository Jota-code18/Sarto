"use client";
import { Trash2, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Confirmar, cx, Gaveta, ListaInfo, Nota } from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { agora, br } from "@/lib/datas";
import { type SituacaoAoVivo, situacaoDa } from "@/lib/espelho";
import { brl, num } from "@/lib/formato";
import { avisosDaReserva, colunaDaOpcao, comValores, donaDa, faltaNaReserva, filaDa, novaReserva, opcoesDaTabela, valoresDaTabela } from "@/lib/reservas";
import { acao, useSarto } from "@/lib/store";
import type { Empreendimento, ReservaLancamento } from "@/lib/tipos";
import { Andamento, DocumentosDaReserva, gravarReserva } from "./andamento";

const dinheiro = (v: number) => brl(v, !Number.isInteger(v));

/** O que se digita na ficha; situação, documentos e valores ficam fora, para gravar um não mexer no outro */
type Ficha = Pick<
  ReservaLancamento,
  "id" | "empreendimento" | "unidade" | "cliente" | "cpf" | "telefone" | "email" | "profissao" | "conta" | "vaga" | "opcao" | "obs" | "criadoEm"
>;
const fichaDe = ({ id, empreendimento, unidade, cliente, cpf, telefone, email, profissao, conta, vaga, opcao, obs, criadoEm }: ReservaLancamento): Ficha => ({
  id,
  empreendimento,
  unidade,
  cliente,
  cpf,
  telefone,
  email,
  profissao,
  conta,
  vaga,
  opcao,
  obs,
  criadoEm,
});

/**
 * A reserva que a Sarto fez para um cliente, como uma linha da planilha: dados do cliente, unidade, vaga,
 * opção e observações. Pavimento, tipologia, área, vista e valores vêm da tabela; com vaga, do bloco com vaga.
 */
export function GavetaReserva({
  e,
  aoVivo,
  reserva,
  instante,
  onFecha,
}: {
  e: Empreendimento;
  aoVivo: SituacaoAoVivo | null;
  reserva: ReservaLancamento | null;
  /** a hora de agora, para o bloqueio vencer com a tela aberta */
  instante: string;
  onFecha: () => void;
}) {
  const { remover, avisar } = acao();
  const todas = useSarto().dados.reservas;
  const fichas = useMemo(() => todas.map(fichaDe), [todas]);
  const [ed, setEd] = useState<Ficha | null>(null);
  const [apaga, setApaga] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: abre de novo só quando muda a reserva
  useEffect(() => setEd(reserva && fichaDe(reserva)), [reserva?.id]);
  // um rascunho por lançamento: a reserva nova de um não aparece para recuperar no outro
  const avisoRascunho = useRascunho(`reserva-${e.id}`, ed, setEd, fichas);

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
        { k: "profissao", nome: "Profissão", col: 2 },
        { k: "conta", nome: "Conta ou Pix para devolução", col: 4, dica: "Banco, agência e conta, ou a chave Pix. É para onde a incorporadora devolve se houver desistência." },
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
                opcoes: [{ id: "", nome: "A escolher" }, ...opcoes.map((o) => ({ id: o, nome: o }))],
              },
            ]
          : []),
        { k: "obs", nome: "Observações", tipo: "area", col: 6 },
      ],
    },
  ];

  const inteira = ed ? { ...(antes ?? novaReserva(e.id, ed.criadoEm)), ...ed } : null;
  const pronta = inteira ? comValores(inteira, antes, e, instante) : null;
  // reserva nova numa unidade que já é de outro cliente da Sarto entra na fila
  const dona = pronta && !antes ? donaDa(pronta, todas) : undefined;
  const tomada =
    !!pronta && !antes && !dona && !!e.tabela?.unidades.some((x) => x.n === pronta.unidade) && ["reservada", "indisponivel"].includes(situacaoDa(e, pronta.unidade, aoVivo));
  const naFila = pronta ? filaDa(e.id, pronta.unidade, todas).length : 0;
  const u = pronta ? e.tabela?.unidades.find((x) => x.n === pronta.unidade) : undefined;
  const deHoje = pronta && antes ? valoresDaTabela(e, pronta.unidade, pronta.vaga) : null;
  const tabelaMudou = !!deHoje && !!pronta && (deHoje.versao !== pronta.versao || deHoje.valores.join() !== pronta.valores.join());
  const avisos = pronta ? avisosDaReserva(pronta, e, aoVivo) : [];
  const manual = !e.fonteSituacao;

  const gravar = (fila: boolean) => {
    if (!inteira) return;
    const quando = agora();
    const nova = comValores(fila ? { ...inteira, filaEm: quando } : inteira, antes, e, quando);
    const falta = faltaNaReserva(nova, e, todas);
    if (falta) return avisar(falta, "erro");
    gravarReserva(e, nova, antes);
    avisar(fila ? `${nova.cliente} entrou na fila da unidade ${nova.unidade}.` : `Reserva da unidade ${nova.unidade} salva.`, "ok");
    onFecha();
  };
  const excluir = () => {
    if (!antes) return;
    apagarAnexos(antes.docs);
    remover("reservas", antes.id);
    gravarReserva(e, null, antes);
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
            {(dona || tomada) && (
              <Botao tom={dona ? "cheio" : "linha"} icone={Users} onClick={() => gravar(true)}>
                Pôr na fila
              </Botao>
            )}
            {!dona && (
              <Botao tom="cheio" onClick={() => gravar(false)}>
                Salvar reserva
              </Botao>
            )}
          </>
        }
      >
        {avisoRascunho}
        {ed && pronta && (
          <div className="space-y-6">
            {antes && <Andamento e={e} r={antes} instante={instante} />}
            <Formulario grupos={grupos} valor={ed} onMuda={setEd} />
            {dona && (
              <Nota tom="alerta">
                A unidade {pronta.unidade} já tem reserva da Sarto, de {dona.cliente}. Este cliente entra na fila, em {naFila + 1}º.
              </Nota>
            )}
            {tomada && (
              <Nota tom="alerta">A unidade {pronta.unidade} não aparece livre. Se a reserva já é deste cliente, salve. Se é de outra pessoa, ponha este cliente na fila.</Nota>
            )}
            {avisos.map((a) => (
              <Nota key={a} tom="alerta">
                {a}
              </Nota>
            ))}
            {antes ? (
              <DocumentosDaReserva e={e} r={antes} />
            ) : (
              <p className="text-[13px] text-cinza">
                {dona
                  ? "Na fila, a unidade não fica bloqueada e o preço só é guardado quando chegar a vez deste cliente."
                  : "Ao salvar, a unidade fica bloqueada por 24 h até a incorporadora confirmar. Os documentos do cliente entram depois, nesta mesma tela."}
              </p>
            )}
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
                  {antes?.filaEm
                    ? ", de hoje: na fila, o preço ainda não fica guardado."
                    : antes
                      ? ", guardados no dia da reserva."
                      : dona
                        ? ", de hoje."
                        : ", guardados ao salvar."}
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
                {tabelaMudou && deHoje && (
                  <p className="mt-2 text-[12px] text-cinza">
                    A tabela atual ({deHoje.versao || "sem versão"}) dá {dinheiro(deHoje.valores[0] ?? 0)} para esta unidade. A reserva mantém o preço do dia em que foi feita.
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
        texto={`Os dados e os documentos do cliente saem do painel e não voltam. Se ele só desistiu, prefira encerrar.${manual && antes && !antes.filaEm && !antes.encerrada ? ` A unidade ${antes?.unidade ?? ""} volta a aparecer livre.` : ""}`}
        sim="Excluir"
        onSim={excluir}
        onNao={() => setApaga(false)}
      />
    </>
  );
}
