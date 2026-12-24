"use client";
import { CalendarClock, Check, Mail } from "lucide-react";
import { useState } from "react";
import { aprovarRepasse, pagarRepasse, programarRepasse } from "@/componentes/acoesLocacao";
import { type LigacaoEmail, mandarEmails, useLigacao } from "@/componentes/ligacoes";
import { OutrosDoRepasse } from "@/componentes/outrosDoRepasse";
import { Botao, Confirmar, Copiar, estiloBotao, Nota, Selo, Tabela, type Tom, Vazio } from "@/componentes/ui";
import { br, brHora, hoje, maisDias } from "@/lib/datas";
import { donosDe, mudouDepoisDeAprovar, partesDoRepasse } from "@/lib/donos";
import { brl, mascaraDoc, num } from "@/lib/formato";
import { pode, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Repasse } from "@/lib/tipos";
import { Barra, Marcar } from "./selecao";

export type SitRepasse = "todos" | "calculado" | "aprovado" | "programado" | "pago";
export const SITUACOES_REPASSE: { id: SitRepasse; nome: string }[] = [
  { id: "todos", nome: "Todos os repasses" },
  { id: "calculado", nome: "Esperam aprovação" },
  { id: "aprovado", nome: "Aprovados" },
  { id: "programado", nome: "Programados" },
  { id: "pago", nome: "Pagos" },
];
export const cabeNoFiltro = (r: Repasse, s: SitRepasse) =>
  s === "todos" || (s === "programado" ? r.status === "aprovado" && !!r.programado : s === "aprovado" ? r.status === "aprovado" && !r.programado : r.status === s);

function estado(r: Repasse): { nome: string; tom: Tom } {
  if (r.status === "pago") return { nome: r.liquido === 0 ? "Sem repasse" : `Pago em ${br(r.pagoEm)}`, tom: "ok" };
  if (r.status === "calculado") return { nome: "Espera aprovação", tom: "alerta" };
  if (r.programado) {
    const { para } = r.programado;
    if (para === hoje()) return { nome: "Programado para hoje", tom: "alerta" };
    return para < hoje() ? { nome: `Era para ${br(para)}`, tom: "erro" } : { nome: `Programado para ${br(para)}`, tom: "forte" };
  }
  return { nome: `Aprovado por ${r.aprovado?.por}`, tom: "forte" };
}

/** Os repasses do mês: aprovar, programar o dia, copiar o Pix de cada um que recebe e marcar pago */
export function Repasses({ lista, vazio }: { lista: Repasse[]; vazio: string }) {
  const { dados, perfil } = useSarto();
  const correio = useLigacao<LigacaoEmail>("/api/emails");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [programa, setPrograma] = useState<{ ids: string[]; para: string } | null>(null);
  const [pagar, setPagar] = useState<Repasse[] | null>(null);
  const [indo, setIndo] = useState(false);
  if (!lista.length) return <Vazio>{vazio}</Vazio>;

  const k = (r: Repasse) => dados.contratos.find((x) => x.id === r.contratoId);
  const podeAprovar = pode(perfil, "repasse");
  const vivos = lista.filter((r) => marcados.includes(r.id));
  const suspenso = (r: Repasse) => mudouDepoisDeAprovar(r, k(r));
  const esperam = vivos.filter((r) => r.status === "calculado" || suspenso(r));
  const prontos = vivos.filter((r) => r.status === "aprovado" && !suspenso(r));
  const marcar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const fim = (texto: string) => {
    acao().avisar(texto);
    setMarcados([]);
  };

  return (
    <>
      <Marcar todos={lista.map((r) => r.id)} marcados={marcados} onMuda={setMarcados} nome="repasses" />
      <Tabela className="md:min-w-[920px]">
        <thead>
          <tr>
            <th>Proprietário</th>
            <th className="n">Aluguel</th>
            <th className="n">Taxa</th>
            <th className="n">Outros</th>
            <th className="n">Líquido</th>
            <th>Previsto</th>
            <th>Situação</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lista.map((r) => {
            const ct = k(r);
            const c = dados.cobrancas.find((x) => x.contratoId === r.contratoId && x.comp === r.comp);
            const partes = ct && r.liquido > 0 ? partesDoRepasse(r, ct) : [];
            const semChave = r.status === "aprovado" && partes.some((p) => !p.pix && !p.conta);
            const docDe = (id: string) => (ct ? donosDe(ct).find((d) => d.id === id)?.doc : "");
            const email = dados.emails.filter((e) => e.repasseId === r.id).sort((a, b) => b.em.localeCompare(a.em))[0];
            const e = estado(r);
            return (
              <tr key={r.id}>
                <td>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3">
                    <input type="checkbox" className="mt-1 size-4 shrink-0" checked={marcados.includes(r.id)} onChange={() => marcar(r.id)} />
                    <span className="min-w-0">
                      <span className="font-medium">{ct?.proprietario.nome}</span>
                      <span className="block text-[13px] text-cinza">{ct?.imovel}</span>
                    </span>
                  </label>
                </td>
                <td className="n">{brl(r.bruto)}</td>
                <td className="n">
                  {brl(r.taxa)}
                  <span className="block text-[12px] text-cinza">
                    {r.tipoTaxa === "captacao" || (!r.tipoTaxa && r.taxaPct === 100)
                      ? "1º aluguel"
                      : r.tipoTaxa === "renovacao"
                        ? `${num(r.taxaPct)}% com renovação`
                        : `${num(r.taxaPct)}%`}
                  </span>
                </td>
                <td className="n">
                  <OutrosDoRepasse r={r} c={c} />
                </td>
                <td className="n">
                  <span className="block">
                    <span className="font-semibold">{brl(r.liquido)}</span>
                    {partes.length > 1 &&
                      partes.map((p) => (
                        <span key={p.id} className="block text-[12px] text-cinza">
                          {p.nome.split(" ")[0]}: {brl(p.valor)}
                        </span>
                      ))}
                  </span>
                </td>
                <td>{br(r.previsto)}</td>
                <td>
                  <span className="flex flex-col items-end gap-1 md:items-start">
                    <Selo tom={e.tom}>{e.nome}</Selo>
                    {email && (
                      <Selo tom={email.situacao === "devolvido" || email.situacao === "falhou" ? "erro" : "neutro"}>Extrato {email.situacao === "lido" ? "lido" : "enviado"}</Selo>
                    )}
                  </span>
                </td>
                <td>
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {suspenso(r) && (
                      <span className="block w-full whitespace-normal text-left text-[13px] text-erro">
                        O destino do repasse mudou em {brHora(ct?.pixMudou?.em ?? "")}, por {ct?.pixMudou?.por}, depois da aprovação. Confirme com o proprietário por telefone.
                      </span>
                    )}
                    {(r.status === "calculado" || suspenso(r)) && (
                      <Botao pequeno tom="cheio" disabled={!podeAprovar} title={podeAprovar ? undefined : `Quem aprova: ${quemPode("repasse")}`} onClick={() => aprovarRepasse(r)}>
                        {suspenso(r) ? "Aprovar de novo" : "Aprovar"}
                      </Botao>
                    )}
                    {r.status === "aprovado" && !suspenso(r) && (
                      <>
                        {partes
                          .filter((p) => p.pix || p.conta)
                          .map((p) => (
                            // sem Pix, a transferência pede também o nome e o documento
                            <Copiar key={p.id} texto={p.pix || [p.nome, mascaraDoc(docDe(p.id) ?? ""), p.conta].filter(Boolean).join("\n")}>
                              {`Copiar ${p.pix ? "Pix" : "conta"}${partes.length > 1 ? ` de ${p.nome.split(" ")[0]}` : ""}`}
                            </Copiar>
                          ))}
                        {semChave && <span className="self-center text-[13px] text-cinza">Falta a conta ou o Pix no contrato</span>}
                        <Botao pequeno onClick={() => setPrograma({ ids: [r.id], para: r.programado?.para ?? (r.previsto > hoje() ? r.previsto : maisDias(hoje(), 1)) })}>
                          {r.programado ? "Mudar o dia" : "Programar"}
                        </Botao>
                        <Botao pequeno tom="cheio" onClick={() => pagarRepasse(r)}>
                          Marcar pago
                        </Botao>
                      </>
                    )}
                    <a className={estiloBotao("linha", true)} href={`/imprimir?tipo=extrato&id=${r.id}`} target="_blank" rel="noreferrer">
                      Extrato
                    </a>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Tabela>
      <Barra
        n={vivos.length}
        texto={`${vivos.length} ${vivos.length === 1 ? "repasse" : "repasses"}, ${brl(vivos.reduce((a, r) => a + r.liquido, 0))}`}
        onLimpa={() => setMarcados([])}
      >
        {esperam.length > 0 && podeAprovar && (
          <Botao
            pequeno
            icone={Check}
            onClick={() => {
              for (const r of esperam) aprovarRepasse(r);
              fim(`${esperam.length} ${esperam.length === 1 ? "repasse aprovado" : "repasses aprovados"}`);
            }}
          >
            Aprovar {esperam.length}
          </Botao>
        )}
        {prontos.length > 0 && (
          <>
            <Botao pequeno icone={CalendarClock} onClick={() => setPrograma({ ids: prontos.map((r) => r.id), para: maisDias(hoje(), 1) })}>
              Programar {prontos.length}
            </Botao>
            <Botao pequeno onClick={() => setPagar(prontos)}>
              Marcar {prontos.length} {prontos.length === 1 ? "pago" : "pagos"}
            </Botao>
          </>
        )}
        {correio?.ligado && (
          <Botao
            pequeno
            icone={Mail}
            carregando={indo}
            onClick={async () => {
              setIndo(true);
              await mandarEmails(
                "repasse",
                vivos.map((r) => r.id),
              );
              setIndo(false);
              setMarcados([]);
            }}
          >
            Mandar extrato por e-mail
          </Botao>
        )}
      </Barra>
      <Confirmar
        aberta={!!programa}
        titulo={programa && programa.ids.length > 1 ? `Programar ${programa.ids.length} repasses` : "Programar o repasse"}
        sim="Programar"
        texto={
          <div className="space-y-3">
            <label className="block text-[13px] font-medium">
              Dia da transferência
              <input
                type="date"
                className="campo mt-1.5"
                min={hoje()}
                value={programa?.para ?? ""}
                onChange={(e) => programa && setPrograma({ ...programa, para: e.target.value })}
              />
            </label>
            <Nota>O painel avisa no dia. A transferência continua sendo feita por você, no aplicativo do banco.</Nota>
          </div>
        }
        onNao={() => setPrograma(null)}
        onSim={() => {
          if (programa && (!programa.para || programa.para < hoje())) return acao().avisar("Escolha um dia de hoje em diante", "erro");
          if (programa) {
            for (const r of dados.repasses.filter((x) => programa.ids.includes(x.id) && x.status === "aprovado")) programarRepasse(r, programa.para);
            fim(`Programado para ${br(programa.para)}`);
          }
          setPrograma(null);
        }}
      />
      <Confirmar
        aberta={!!pagar}
        titulo={`Marcar ${pagar?.length ?? 0} como pagos?`}
        sim="Marcar pagos"
        texto={`Confirme que as transferências já saíram do banco: ${brl(pagar?.reduce((a, r) => a + r.liquido, 0))} no total.`}
        onNao={() => setPagar(null)}
        onSim={() => {
          for (const r of pagar ?? []) pagarRepasse(r);
          fim(`${pagar?.length} repasses pagos`);
          setPagar(null);
        }}
      />
    </>
  );
}
