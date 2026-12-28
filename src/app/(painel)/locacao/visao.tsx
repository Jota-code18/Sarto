"use client";
import { type ReactNode, useId } from "react";
import { Botao, Fita, ListaInfo, Nota, Selo } from "@/componentes/ui";
import { prazoDaAdministracao } from "@/lib/administracao";
import { aluguelVigente, proximaFaixa } from "@/lib/condicoes";
import { textoPagamento } from "@/lib/contasPagamento";
import { procuradorDe, telsDe } from "@/lib/contatos";
import { br, brComp, hoje } from "@/lib/datas";
import { coproprietariosDe, ocupantesDe } from "@/lib/donos";
import { valorDaFatura } from "@/lib/fatura";
import { brl, mascaraDoc, mascaraTel, num } from "@/lib/formato";
import {
  type Alerta,
  CHECK_CONTRATO,
  type Cor,
  caucaoADevolver,
  intermediacao,
  NOMES_FINALIDADE,
  NOMES_GARANTIA,
  proximoReajuste,
  semInquilino,
  situacao,
  taxaAdm,
  tipoGarantia,
} from "@/lib/locacao";
import { fiadoresDe, outrosInquilinosDe } from "@/lib/partes";
import { useSarto } from "@/lib/store";
import type { Checklist, Contrato } from "@/lib/tipos";
import { SITUACAO_FATURA } from "@/componentes/fatura";

type Linha = [string, ReactNode];
export const COR: Record<Cor, "ok" | "alerta" | "erro"> = { verde: "ok", amarelo: "alerta", vermelho: "erro" };
const nomes = (l: { nome: string }[]) => l.map((x) => x.nome).join(", ");

/** O aluguel de hoje e, no escalonado, quando e para quanto muda */
const textoAluguel = (k: Contrato) => {
  const f = proximaFaixa(k, hoje());
  return `${brl(aluguelVigente(k, hoje()))}${f ? ` (escalonado: ${brl(f.aluguel)} a partir de ${br(f.em)})` : k.faixas?.length ? " (escalonado)" : ""}`;
};

/** O que anda junto fica no mesmo quadro, com nome */
function Bloco({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-[var(--radius-cartao)] border border-linha px-4 py-3.5">
      <div className="mb-2.5 flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-[15px] font-semibold text-tinta">
          {titulo}
        </h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

const imovel = (k: Contrato): Linha[] => [
  ...(k.endereco && k.endereco !== k.imovel ? ([["Endereço", k.endereco]] as Linha[]) : []),
  ["Bairro", [k.bairro, k.cidade, k.uf].filter(Boolean).join(", ") || "a preencher em Dados"],
  ...(k.finalidade ? ([["Finalidade", NOMES_FINALIDADE[k.finalidade]]] as Linha[]) : []),
  ...(k.matricula ? ([["Matrícula", [k.matricula, k.cartorio].filter(Boolean).join(", ")]] as Linha[]) : []),
];
const garantia = (k: Contrato): Linha[] => {
  const tipo = tipoGarantia(k);
  const fiadores = fiadoresDe(k);
  return [
    ["Garantia", [tipo && NOMES_GARANTIA[tipo], k.garantiaValor ? brl(k.garantiaValor) : "", k.garantia].filter(Boolean).join(", ") || "a definir em Dados"],
    ...(fiadores.length ? ([[fiadores.length > 1 ? "Fiadores" : "Fiador", nomes(fiadores)]] as Linha[]) : []),
    ...(k.garantiaVence ? ([["Vence", br(k.garantiaVence)]] as Linha[]) : []),
  ];
};
const inquilino = (k: Contrato): Linha[] => [
  ["Inquilino", k.inquilino.nome],
  ["Contato", telsDe(k.inquilino).map(mascaraTel).join(", ")],
  ["Documento", mascaraDoc(k.inquilino.doc)],
  ...(outrosInquilinosDe(k).length ? ([["Outros inquilinos", nomes(outrosInquilinosDe(k))]] as Linha[]) : []),
  ...(ocupantesDe(k).length ? ([["Ocupantes autorizados", nomes(ocupantesDe(k))]] as Linha[]) : []),
];
const proprietario = (k: Contrato): Linha[] => {
  const donos = coproprietariosDe(k);
  const procurador = procuradorDe(k.proprietario);
  return [
    ["Proprietário", k.proprietario.nome],
    ["Contato", telsDe(k.proprietario).map(mascaraTel).join(", ")],
    ...(procurador ? ([["Procurador", procurador.nome]] as Linha[]) : []),
    ...(donos.length ? ([["Coproprietários", donos.map((c) => (c.parte ? `${c.nome} (${num(c.parte)}%)` : c.nome)).join(", ")]] as Linha[]) : []),
  ];
};

/** Aba em que cada aviso se resolve; reajuste e renovação ficam nesta mesma página */
export type AbaDoAviso = "faturas" | "documentos" | "contas" | "dados";
const ONDE: Partial<Record<Alerta["tipo"], [AbaDoAviso, string]>> = {
  pagamento: ["faturas", "Ver faturas"],
  conta: ["contas", "Ver contas"],
  checklist: ["documentos", "Ver checklist"],
  seguro: ["dados", "Ver dados"],
  garantia: ["dados", "Ver dados"],
  administracao: ["dados", "Ver dados"],
};

/**
 * O contrato numa página: primeiro o que pede ação, depois o dinheiro, o prazo, as pessoas e o imóvel,
 * cada assunto no seu quadro.
 */
export function VisaoDoContrato({
  k,
  check,
  alertas,
  docs,
  onAba,
  onAlugar,
  children,
}: {
  k: Contrato;
  /** o checklist já com o que os documentos marcam */
  check: Checklist;
  alertas?: Alerta[];
  /** quantos documentos da lista já estão no painel */
  docs?: { ok: number; total: number };
  onAba: (a: AbaDoAviso) => void;
  /** no imóvel ainda sem inquilino: abre o cadastro da locação neste mesmo registro */
  onAlugar?: () => void;
  children?: ReactNode;
}) {
  const { dados, regras } = useSarto();
  const hojeVale = aluguelVigente(k, hoje());
  const taxa = taxaAdm({ ...k, aluguel: hojeVale }, regras);
  const pendentes = CHECK_CONTRATO.filter((i) => !check[i.id]);
  const cobrancas = dados.cobrancas
    .filter((c) => c.contratoId === k.id)
    .sort((a, b) => b.comp.localeCompare(a.comp))
    .slice(0, 6);
  const editar = (
    <Botao pequeno tom="texto" onClick={() => onAba("dados")}>
      Mudar
    </Botao>
  );

  if (intermediacao(k))
    return (
      <div className="@container space-y-4">
        <Nota>
          Intermediação: a Sarto fez a locação. Cobrança, repasse e manutenção ficam com o proprietário, então este contrato não entra no semáforo, nas cobranças nem nos relatórios
          da administração.
        </Nota>
        <div className="grid gap-4 @2xl:grid-cols-2">
          <Bloco titulo="Valores e prazo" acao={editar}>
            <ListaInfo
              itens={[
                ["Aluguel", textoAluguel(k)],
                ["Honorários", k.honorarios ? brl(k.honorarios) : "a preencher em Dados"],
                ["Vigência", `${br(k.inicio)} a ${br(k.fim)}`],
              ]}
            />
          </Bloco>
          <Bloco titulo="Imóvel e garantia">
            <ListaInfo itens={[...imovel(k), ...garantia(k)]} />
          </Bloco>
          <Bloco titulo="Quem aluga">
            <ListaInfo itens={inquilino(k)} />
          </Bloco>
          <Bloco titulo="Dono do imóvel">
            <ListaInfo itens={proprietario(k)} />
          </Bloco>
        </div>
      </div>
    );

  const pontos = alertas && alertas.length > 0 && (
    <Bloco titulo={alertas.length === 1 ? "1 ponto pede atenção" : `${alertas.length} pontos pedem atenção`}>
      <ul className="divide-y divide-linha/70">
        {alertas.map((a) => {
          const onde = ONDE[a.tipo];
          return (
            <li key={a.texto} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <Selo tom={COR[a.cor]}>{a.cor === "vermelho" ? "Resolver" : "Atenção"}</Selo>
              <span className="min-w-40 flex-1">{a.texto}</span>
              {onde && (
                <Botao pequeno tom="texto" onClick={() => onAba(onde[0])}>
                  {onde[1]}
                </Botao>
              )}
            </li>
          );
        })}
      </ul>
    </Bloco>
  );
  const repasse: Linha[] = [
    ["Repasse", k.repasseModo === "dias_uteis" ? `${k.repasseDiasUteis || regras.repasseDiasUteis} dias úteis após o pagamento` : `dia ${k.diaRepasse}`],
    ["Dados para pagamento", textoPagamento(k.proprietario) || "a preencher em Dados"],
  ];

  if (semInquilino(k))
    return (
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[var(--radius-cartao)] bg-linho p-4">
          <p className="min-w-60 flex-1 text-[14px]">
            {k.status === "encerrado"
              ? "Administração encerrada. O cadastro e os documentos continuam aqui."
              : "A Sarto administra e ainda não há inquilino. Cobrança, repasse, reajuste e DIMOB começam quando o imóvel passar para Locação, com tudo o que já está aqui."}
          </p>
          {onAlugar && k.status !== "encerrado" && (
            <Botao tom="cheio" onClick={onAlugar}>
              Alugou: passar para Locação
            </Botao>
          )}
        </div>
        {pontos}
        <div className="grid gap-4 @2xl:grid-cols-2">
          <Bloco titulo="Aluguel e repasse" acao={editar}>
            <ListaInfo
              itens={[
                ["Aluguel pretendido", k.aluguel ? brl(k.aluguel) : "a combinar"],
                ["Condomínio e IPTU", k.condominio || k.iptuMensal ? `${brl(k.condominio)} e ${brl(k.iptuMensal)} por mês` : "a preencher em Dados"],
                ["Taxa da Sarto", `${num(taxa)}%${k.aluguel ? ` = ${brl((hojeVale * taxa) / 100)}` : ""}`],
                ...repasse,
              ]}
            />
          </Bloco>
          <Bloco titulo="Contrato de administração">
            <ListaInfo
              itens={[
                ["Assinado em", k.adm?.inicio ? br(k.adm.inicio) : "a preencher em Dados"],
                ["Prazo", prazoDaAdministracao(k, regras) || "sem data: preencha em Dados"],
                ...(k.adm?.anterior ? ([["Veio de", k.adm.anterior]] as Linha[]) : []),
              ]}
            />
          </Bloco>
          <Bloco titulo="Dono do imóvel">
            <ListaInfo itens={proprietario(k)} />
          </Bloco>
          <Bloco titulo="Imóvel">
            <ListaInfo itens={[...imovel(k), ...(k.regrasDono ? ([["Regras do proprietário", k.regrasDono]] as Linha[]) : [])]} />
          </Bloco>
          {docs && (
            <Bloco
              titulo="Documentos"
              acao={
                <Botao pequeno tom="texto" onClick={() => onAba("documentos")}>
                  Abrir
                </Botao>
              }
            >
              <Fita parte={docs.ok} total={docs.total} rotulo="Documentos" />
            </Bloco>
          )}
        </div>
        {children}
      </div>
    );

  return (
    <div className="@container space-y-4">
      {pontos}
      {alertas?.length === 0 && <Nota tom="ok">Contrato em dia.</Nota>}
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Bloco titulo="Aluguel e repasse" acao={editar}>
          <ListaInfo
            itens={[
              ["Aluguel", textoAluguel(k)],
              ["Vencimento", `dia ${k.diaVencimento}, ${k.pagamento === "antecipado" ? "antecipado" : "vencido"}`],
              ["Taxa da Sarto", `${num(taxa)}% = ${brl((hojeVale * taxa) / 100)}`],
              ...repasse,
            ]}
          />
        </Bloco>
        <Bloco titulo="Prazos">
          <ListaInfo
            itens={[
              ["Vigência", `${br(k.inicio)} a ${br(k.fim)}`],
              ["Próximo reajuste", `${br(proximoReajuste(k))}, pelo ${k.indice}`],
              ["Seguro", k.seguroVence ? `vence em ${br(k.seguroVence)}` : "sem data: preencha em Dados"],
              ["Administração", prazoDaAdministracao(k, regras) || "sem data: preencha em Dados"],
            ]}
          />
        </Bloco>
        <Bloco titulo="Quem aluga">
          <ListaInfo itens={inquilino(k)} />
        </Bloco>
        <Bloco titulo="Dono do imóvel">
          <ListaInfo itens={proprietario(k)} />
        </Bloco>
        <Bloco titulo="Imóvel e garantia">
          <ListaInfo itens={[...imovel(k), ...garantia(k)]} />
          {caucaoADevolver(k) > 0 && (
            <p className="mt-3 text-[13px] text-cinza">
              Caução de {brl(caucaoADevolver(k))}: é dinheiro do inquilino, guardado à parte, com o rendimento dele. Volta na saída, depois da vistoria, como o contrato mandar. Não
              entra como receita.
            </p>
          )}
        </Bloco>
        <Bloco
          titulo="Checklist e documentos"
          acao={
            <Botao pequeno tom="texto" onClick={() => onAba("documentos")}>
              Abrir
            </Botao>
          }
        >
          <Fita parte={CHECK_CONTRATO.length - pendentes.length} total={CHECK_CONTRATO.length} rotulo="Checklist" />
          <p className="mt-2 text-[13px]">{pendentes.length ? `Falta: ${pendentes.map((i) => i.curto.toLowerCase()).join(", ")}.` : "Tudo conferido."}</p>
        </Bloco>
      </div>
      <Bloco titulo="Últimas cobranças">
        {cobrancas.length === 0 ? (
          <p className="text-[13px] text-cinza">Nenhuma cobrança ainda.</p>
        ) : (
          <ul className="divide-y divide-linha">
            {cobrancas.map((c) => {
              const s = situacao(c);
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{brComp(c.comp)}</span>
                  <span className="tabular-nums">{brl(valorDaFatura(c))}</span>
                  <Selo tom={SITUACAO_FATURA[s].tom}>{s === "paga" ? `Paga em ${br(c.pagoEm)}` : s === "a_vencer" ? `Vence ${br(c.vencimento)}` : SITUACAO_FATURA[s].nome}</Selo>
                </li>
              );
            })}
          </ul>
        )}
      </Bloco>
      {children}
    </div>
  );
}
