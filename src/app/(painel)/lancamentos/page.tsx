"use client";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBusca } from "@/componentes/busca";
import { usePosso } from "@/componentes/ficha";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Cabecalho, Confirmar, Gaveta, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { apagarAnexos } from "@/lib/arquivos";
import { bate } from "@/lib/busca";
import { hoje } from "@/lib/datas";
import { ehDeReserva } from "@/lib/contratoReserva";
import { faltaNoEmpreendimento, novoEmpreendimento } from "@/lib/espelho";
import { erroDaRegra, regraDa } from "@/lib/fin/comissao";
import { anexosDas, reservasDo } from "@/lib/reservas";
import { acao, useSarto } from "@/lib/store";
import type { Empreendimento, Modelo } from "@/lib/tipos";
import { CartaoLancamento } from "./cartao";
import { MontarTabela } from "./montar";

/** O que a gaveta de cadastro muda: a tabela entra pela planilha ou é montada na tela */
type Cadastro = Pick<
  Empreendimento,
  "id" | "nome" | "incorporadora" | "fonteSituacao" | "fonteTour" | "totalVagas" | "descontos" | "registroAte" | "registradoEm" | "contrato" | "comissao" | "obs"
>;
const cadastroDe = ({
  id,
  nome,
  incorporadora,
  fonteSituacao,
  fonteTour,
  totalVagas,
  descontos,
  registroAte,
  registradoEm,
  contrato,
  comissao,
  obs,
}: Empreendimento): Cadastro => ({
  id,
  nome,
  incorporadora,
  fonteSituacao,
  fonteTour,
  totalVagas,
  descontos,
  registroAte,
  registradoEm,
  contrato,
  comissao: regraDa({ comissao }),
  obs,
});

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
      {
        k: "fonteTour",
        nome: "Endereço do tour no site",
        col: 6,
        dica: "Endereço https do arquivo tour.json do tour da incorporadora. Com ele, o painel confere a tabela, mostra as vagas livres em lista e o lugar da unidade na planta.",
      },
      { k: "totalVagas", nome: "Total de vagas privativas", tipo: "numero", col: 2 },
      { k: "registroAte", nome: "Prazo do registro", tipo: "data", col: 2, dica: "Até quando a incorporadora precisa registrar a incorporação. O painel avisa 30 dias antes." },
      { k: "registradoEm", nome: "Registrada em", tipo: "data", col: 2 },
      { k: "obs", nome: "Observações", tipo: "area", col: 6 },
    ],
  },
];
const DESCONTOS: GrupoDef = {
  grupo: "Condições com desconto",
  descricao: "O que a incorporadora dá a quem paga mais rápido, sobre o preço de tabela. Cada condição preenchida vira uma opção na reserva. Em branco, ela não existe.",
  campos: [
    { k: "descontos.vista", nome: "À vista: % de desconto", tipo: "numero", col: 6 },
    { k: "descontos.parcelas", nome: "Parcelado: % de desconto", tipo: "numero", col: 2 },
    { k: "descontos.vezes", nome: "Em quantas parcelas", tipo: "numero", col: 2 },
    { k: "descontos.semCorrecao", nome: "Parcelas sem correção", tipo: "sim", col: 2 },
    { k: "descontos.fluxo", nome: "Parte à vista: % de desconto", tipo: "numero", col: 3 },
    { k: "descontos.parte", nome: "% do preço pago à vista", tipo: "numero", col: 3, dica: "O resto é pago na entrega das chaves." },
  ],
};
const COMISSAO: GrupoDef = {
  grupo: "Comissão",
  descricao:
    "O que a incorporadora paga à Sarto em cada venda e quanto disso é do corretor e do gestor. O resto fica com a Sarto. Mudar aqui vale para as comissões lançadas daqui em diante.",
  campos: [
    { k: "comissao.pct", nome: "% do preço da unidade", tipo: "numero", col: 2 },
    { k: "comissao.corretor", nome: "% do corretor", tipo: "numero", col: 2 },
    { k: "comissao.gestor", nome: "% do gestor", tipo: "numero", col: 2 },
  ],
};
/** Vale para o contrato de todas as reservas do lançamento; o modelo é o que a Gabi subiu */
const gruposDoContrato = (modelos: Modelo[]): GrupoDef[] => [
  {
    grupo: "Contrato de reserva",
    descricao: modelos.length
      ? "O painel preenche o modelo com a ficha de cada cliente, e a Gabi revisa antes de sair para assinatura."
      : "Ainda não há modelo de contrato de reserva. A Gabi sobe o Word da incorporadora em Minutas e modelos, com os campos entre chaves duplas, e ele aparece aqui.",
    campos: [
      { k: "contrato.modeloId", nome: "Modelo do contrato", tipo: "opcoes", col: 4, opcoes: [{ id: "", nome: "A escolher" }, ...modelos.map((m) => ({ id: m.id, nome: m.nome }))] },
      { k: "contrato.valorReserva", nome: "Valor da reserva", tipo: "dinheiro", col: 2, dica: "O valor fixo que o cliente paga para reservar, abatido da entrada." },
    ],
  },
  ...(
    [
      ["incorporadora", "Quem assina pela incorporadora"],
      ["sarto", "Quem assina pela Sarto"],
    ] as const
  ).map(([k, grupo]) => ({
    grupo,
    campos: [
      { k: `contrato.${k}.nome`, nome: "Nome completo", col: 6 as const },
      { k: `contrato.${k}.email`, nome: "E-mail", tipo: "email" as const, col: 2 as const },
      { k: `contrato.${k}.tel`, nome: "Celular", tipo: "tel" as const, col: 2 as const },
      { k: `contrato.${k}.cpf`, nome: "CPF", tipo: "doc" as const, col: 2 as const },
    ],
  })),
];

/** quais cards ficam abertos neste aparelho; sem escolha, só abre quando há um lançamento só */
const ABERTOS = "sarto-lancamentos-abertos";

export default function Lancamentos() {
  const { dados } = useSarto();
  const { salvar, remover, avisar } = acao();
  const grava = usePosso("empreendimentos", true);
  const gravaReservas = usePosso("reservas", true);
  const [reservaInicial, setReservaInicial] = useState<{ empreendimento: string; id: string } | null>(null);
  const lista = dados.empreendimentos;
  const [q, setQ] = useBusca("/lancamentos");
  const doLink = useParam("r");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [ed, setEd] = useState<Cadastro | null>(null);
  const [apaga, setApaga] = useState(false);
  const [montando, setMontando] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: só na chegada à tela
  useEffect(() => {
    let guardados: Record<string, boolean> = {};
    try {
      guardados = JSON.parse(localStorage.getItem(ABERTOS) ?? "{}") ?? {};
    } catch {}
    // da busca geral chega o nome do cliente de uma reserva ou o do empreendimento: o card abre e vem para a vista
    // da tela Início chega o id da reserva
    const r = doLink ? dados.reservas.find((x) => x.id === doLink) : q ? dados.reservas.find((x) => bate(q, x.cliente, x.cpf, x.telefone, x.email)) : undefined;
    const alvo = r ? lista.find((x) => x.id === r.empreendimento) : q ? lista.find((x) => bate(q, x.nome, x.incorporadora)) : undefined;
    if (r && alvo) setReservaInicial({ empreendimento: alvo.id, id: r.id });
    setAbertos(alvo ? { ...guardados, [alvo.id]: true } : guardados);
    if (alvo) requestAnimationFrame(() => document.getElementById(`lancamento-${alvo.id}`)?.scrollIntoView({ block: "start" }));
    if (q) setQ("");
  }, []);
  const alternar = (id: string, aberto: boolean) =>
    setAbertos((a) => {
      const novo = { ...a, [id]: aberto };
      try {
        localStorage.setItem(ABERTOS, JSON.stringify(novo));
      } catch {}
      return novo;
    });

  const grupos = useMemo(() => [...GRUPOS, DESCONTOS, COMISSAO, ...gruposDoContrato(dados.modelos.filter(ehDeReserva))], [dados.modelos]);
  const cadastros = useMemo(() => lista.map(cadastroDe), [lista]);
  const avisoRascunho = useRascunho("empreendimento", ed, setEd, cadastros);
  const suas = ed ? dados.reservas.filter((r) => r.empreendimento === ed.id) : [];
  const novo = () => setEd(cadastroDe(novoEmpreendimento(hoje())));

  const pedirExclusao = () => {
    if (dados.assinaturas.some((a) => suas.some((r) => r.id === a.reservaId)))
      return avisar("Este lançamento tem contrato de reserva no ClickSign e não pode ser excluído.", "erro");
    if (suas.some((r) => r.docs?.contrato)) return avisar("Este lançamento tem reserva com contrato anexado e não pode ser excluído.", "erro");
    if (suas.some((r) => r.comissaoEm)) return avisar("Este lançamento tem comissão no financeiro e não pode ser excluído.", "erro");
    setApaga(true);
  };

  const salvarCadastro = () => {
    if (!ed) return;
    const antes = lista.find((x) => x.id === ed.id);
    const e: Empreendimento = {
      ...(antes ?? novoEmpreendimento(hoje())),
      ...ed,
      fonteSituacao: ed.fonteSituacao?.trim() || undefined,
      fonteTour: ed.fonteTour?.trim() || undefined,
    };
    const falta = faltaNoEmpreendimento(e) ?? erroDaRegra(regraDa(e));
    if (falta) return avisar(falta, "erro");
    salvar("empreendimentos", e);
    if (!antes) alternar(e.id, true);
    setEd(null);
    avisar(
      antes ? "Cadastro salvo." : e.fonteTour ? "Lançamento cadastrado. A tabela vem do site: confira no card." : "Lançamento cadastrado. Agora monte a tabela ou suba a planilha.",
      "ok",
    );
  };

  return (
    <>
      <Cabecalho area="COMERCIAL LANÇAMENTOS" titulo="Lançamentos" texto="Espelho de vendas dos empreendimentos na planta: a tabela de cada um e a situação de cada unidade.">
        {grava && (
          <Botao tom="cheio" icone={Plus} onClick={novo}>
            Novo lançamento
          </Botao>
        )}
      </Cabecalho>

      {lista.length === 0 ? (
        <Vazio
          acao={
            grava && (
              <Botao tom="cheio" icone={Plus} onClick={novo}>
                Cadastrar o primeiro
              </Botao>
            )
          }
        >
          Nenhum lançamento cadastrado. Cadastre o empreendimento e monte a tabela de vendas aqui, ou suba a planilha que a incorporadora mandou.
        </Vazio>
      ) : (
        <div className="space-y-4">
          <p className="text-[13px] text-cinza">
            {lista.length} {lista.length === 1 ? "lançamento" : "lançamentos"}. Toque no nome para mostrar ou esconder o espelho.
          </p>
          {lista.map((e) => (
            <CartaoLancamento
              key={e.id}
              e={e}
              grava={grava}
              aberto={abertos[e.id] ?? lista.length === 1}
              onAlterna={(v) => alternar(e.id, v)}
              onEditar={() => setEd(cadastroDe(e))}
              onMontar={() => setMontando(e.id)}
              reservas={reservasDo(e, dados.reservas)}
              gravaReservas={gravaReservas}
              reservaInicial={reservaInicial?.empreendimento === e.id ? reservaInicial.id : undefined}
            />
          ))}
          {grava && (
            <button
              type="button"
              onClick={novo}
              className="flex min-h-16 w-full items-center justify-center gap-2 rounded-[var(--radius-painel)] border border-dashed border-nevoa text-[14px] font-medium text-cinza transition-colors hover:border-carvao hover:text-tinta focus-visible:outline-2 focus-visible:outline-carvao"
            >
              <Plus size={16} aria-hidden /> Novo lançamento
            </button>
          )}
        </div>
      )}

      <MontarTabela e={lista.find((x) => x.id === montando) ?? null} onFecha={() => setMontando(null)} />

      <Gaveta
        aberta={!!ed}
        titulo={ed?.nome || "Novo lançamento"}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {lista.some((x) => x.id === ed.id) && (
                <Botao tom="texto" icone={Trash2} onClick={pedirExclusao}>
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
        {ed && <Formulario grupos={grupos} valor={ed} onMuda={setEd} />}
      </Gaveta>

      <Confirmar
        aberta={apaga}
        titulo="Excluir o lançamento?"
        texto={`A tabela de vendas e a situação marcada à mão saem do painel.${
          suas.length
            ? ` ${suas.length === 1 ? "A reserva da Sarto sai" : `As ${suas.length} reservas da Sarto saem`} junto, com os dados e os documentos dos clientes. Não dá para desfazer.`
            : ""
        }`}
        sim="Excluir"
        onSim={() => {
          // apagar é apagar: os dados e os documentos dos clientes saem junto
          apagarAnexos(...anexosDas(suas));
          for (const m of dados.minutas) if (suas.some((r) => r.id === m.reservaId)) remover("minutas", m.id);
          for (const r of suas) remover("reservas", r.id);
          if (ed) remover("empreendimentos", ed.id);
          setApaga(false);
          setEd(null);
        }}
        onNao={() => setApaga(false)}
      />
    </>
  );
}
