"use client";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { Botao, cx, Gaveta, ListaInfo, Nota } from "@/componentes/ui";
import { brHora } from "@/lib/datas";
import { condicoesComDesconto, pctTexto } from "@/lib/descontos";
import { brlInteiro, num } from "@/lib/formato";
import { type NovidadesDoSite, novidadesDoSite, type SiteDoLancamento, variacaoMedia } from "@/lib/siteLancamento";
import type { DescontosLancamento, Empreendimento } from "@/lib/tipos";
import type { Leitura } from "./leitura";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const sinal = (v: number) => `${v > 0 ? "+" : ""}${num(v, 1)}%`;
const emTexto = (d: DescontosLancamento | null | undefined) =>
  condicoesComDesconto(d ?? undefined)
    .map((c) => `${c.nome}: ${pctTexto(c.pct)}`)
    .join("; ") || "Nenhum";

/** A novidade em uma frase, para o aviso do card */
function frase(x: NovidadesDoSite, site: SiteDoLancamento): string {
  if (x.primeira)
    return `O site da incorporadora tem a tabela${site.tabela?.versao ? ` ${site.tabela.versao}` : ""}, com ${plural(site.tabela?.unidades.length ?? 0, "unidade", "unidades")}.`;
  const partes = [
    x.precos.length && `${plural(x.precos.length, "unidade", "unidades")} com preço novo (${sinal(variacaoMedia(x.precos))} em média)`,
    x.outras.length && `${plural(x.outras.length, "unidade", "unidades")} com outro dado diferente`,
    x.entram.length && `${plural(x.entram.length, "unidade nova", "unidades novas")}`,
    x.saem.length && `${plural(x.saem.length, "unidade", "unidades")} fora da tabela`,
    x.descontos && "condições com desconto diferentes",
  ].filter(Boolean);
  const versao = x.versao ? `A incorporadora publicou a tabela ${x.versao.depois || "nova"}` : "O site da incorporadora mudou";
  return `${versao}${partes.length ? `: ${partes.join(", ")}` : ""}.`;
}

/** Quando a tabela do site foi conferida e está igual à do painel. Com diferença, quem fala é o aviso do card. */
export function tabelaConferida(e: Empreendimento, { dados: site }: Leitura<SiteDoLancamento>): string | undefined {
  return e.fonteTour && site?.tabela && !novidadesDoSite(e, site) ? `Tabela igual à do site, conferida em ${brHora(site.em)}.` : undefined;
}

/**
 * O que o site da incorporadora tem de diferente do painel. A tabela não troca sozinha: a pessoa vê o que mudou e
 * confirma. Quem já reservou mantém o preço.
 */
export function NovidadesDoLancamento({ e, leitura, onAplica }: { e: Empreendimento; leitura: Leitura<SiteDoLancamento>; onAplica: (site: SiteDoLancamento) => void }) {
  const [aberta, setAberta] = useState(false);
  const site = leitura.dados;
  if (!e.fonteTour) return null;
  if (!site)
    return leitura.erro ? (
      <div className="flex flex-wrap items-center gap-2 text-[13px]" role="status">
        <span className="text-erro">Tabela do site: {leitura.erro}</span>
        <Botao pequeno tom="texto" icone={RefreshCw} carregando={leitura.lendo} onClick={leitura.ler}>
          Tentar de novo
        </Botao>
      </div>
    ) : null;
  const x = novidadesDoSite(e, site);
  return (
    <>
      {site.erroTabela && <Nota tom="alerta">{site.erroTabela}</Nota>}
      {x && (
        <Nota tom="alerta">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>{frase(x, site)}</span>
            <Botao pequeno onClick={() => setAberta(true)}>
              Ver o que mudou
            </Botao>
          </span>
        </Nota>
      )}
      <Gaveta
        aberta={aberta && !!x}
        titulo={x?.primeira ? "Trazer a tabela do site" : "O que mudou no site"}
        sub={e.nome}
        onFecha={() => setAberta(false)}
        rodape={
          <Botao
            tom="cheio"
            onClick={() => {
              onAplica(site);
              setAberta(false);
            }}
          >
            {x?.primeira ? "Trazer a tabela" : "Atualizar o painel"}
          </Botao>
        }
      >
        {x && <Detalhe e={e} site={site} x={x} />}
      </Gaveta>
    </>
  );
}

const Titulo = ({ children }: { children: string }) => <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{children}</h3>;

function Detalhe({ e, site, x }: { e: Empreendimento; site: SiteDoLancamento; x: NovidadesDoSite }) {
  return (
    <div className="space-y-6">
      <p className="text-[14px]">
        {x.primeira ? "A tabela entra como está no site." : "Ao atualizar, vale o que está no site. As reservas já feitas mantêm o preço e a condição do dia em que foram feitas."}
      </p>
      {e.planta && site.tabela && <Nota tom="alerta">A tabela montada no painel sai e entra a do site.</Nota>}
      <ListaInfo
        itens={[
          ["Tabela", x.versao ? `${x.versao.antes || "sem versão"} → ${x.versao.depois || "sem versão"}` : (site.tabela?.versao ?? e.tabela?.versao ?? "")],
          ...(site.tabela?.titulo ? [["No site", site.tabela.titulo] as [string, string]] : []),
          ...(x.entram.length ? [["Entram", x.entram.join(", ")] as [string, string]] : []),
          ...(x.saem.length ? [["Saem", x.saem.join(", ")] as [string, string]] : []),
          ...(x.outras.length ? [["Outro dado", x.outras.join(", ")] as [string, string]] : []),
        ]}
      />
      {x.descontos && (
        <section>
          <Titulo>Condições com desconto</Titulo>
          <ListaInfo
            itens={[
              ["No painel", emTexto(e.descontos)],
              ["No site", emTexto(site.descontos)],
            ]}
          />
        </section>
      )}
      {x.precos.length > 0 && (
        <section>
          <Titulo>Preços novos, sem vaga</Titulo>
          <ul className="divide-y divide-linha rounded-[var(--radius-campo)] border border-linha">
            {x.precos.map((p) => {
              const pct = p.antes ? (p.depois / p.antes - 1) * 100 : 0;
              return (
                <li key={p.n} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-[14px] tabular-nums">
                  <span className="font-medium">{p.n}</span>
                  <span>
                    <span className="text-cinza">{brlInteiro(p.antes)} →</span> {brlInteiro(p.depois)}{" "}
                    <span className={cx("text-[12px]", pct < 0 ? "text-ok" : "text-alerta")}>{sinal(pct)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
