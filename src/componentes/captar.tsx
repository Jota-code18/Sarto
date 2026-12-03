"use client";
import { KeyRound, Tag } from "lucide-react";
import { captacaoDoAnuncio, funilDoAnuncio } from "@/lib/comercial";
import { hoje } from "@/lib/datas";
import { colunasDe } from "@/lib/quadro";
import { acao, useSarto } from "@/lib/store";
import type { Anuncio, Captacao } from "@/lib/tipos";
import { Botao } from "./ui";

const marcarCaptado = (a: Anuncio) => {
  if (a.status === "abordar") acao().mudar("anuncios", a.id, { status: "captado" });
};

/** Cria a captação de venda a partir do anúncio, ou devolve a que já existe para o mesmo anúncio */
function captarParaVenda(a: Anuncio): Captacao {
  const st = useSarto.getState();
  const ja = a.url ? st.dados.captacoes.find((c) => c.anuncioUrl === a.url && c.finalidade === "venda") : undefined;
  if (ja) return ja;
  const c = captacaoDoAnuncio(a, "venda", hoje());
  acao().salvar("captacoes", c);
  marcarCaptado(a);
  acao().registrar("Captação", `trouxe da varredura "${a.titulo}" para venda`);
  return c;
}

/** Locação vai para a captação de locação: cria o card (ou abre o que já existe) e leva até ele */
function captarParaLocacao(a: Anuncio) {
  const st = useSarto.getState();
  let card = a.url ? st.dados.funil.find((f) => f.anuncioUrl === a.url) : undefined;
  if (!card) {
    card = funilDoAnuncio(a, hoje(), colunasDe(st.dados.quadros, "captacaoLocacao")[0]?.id ?? "");
    acao().salvar("funil", card);
    marcarCaptado(a);
    acao().registrar("Captação", `trouxe da varredura "${a.titulo}" para a captação de locação`);
  }
  acao().avisar("Na captação de locação");
  window.location.assign(`/locacao/funil?c=${encodeURIComponent(card.id)}`);
}

/** Dois botões: o mais provável primeiro, pelo negócio do anúncio. `soVenda` esconde o de locação. */
export function BotoesCaptar({ a, onCaptou, soVenda }: { a: Anuncio; onCaptou: (c: Captacao) => void; soVenda?: boolean }) {
  const aluguel = a.negocio === "aluguel" && !soVenda;
  const venda = (
    <Botao key="v" tom={aluguel ? "linha" : "cheio"} pequeno onClick={() => onCaptou(captarParaVenda(a))}>
      <Tag size={14} aria-hidden /> Captar para venda
    </Botao>
  );
  if (soVenda) return venda;
  const locacao = (
    <Botao key="l" tom={aluguel ? "cheio" : "linha"} pequeno onClick={() => captarParaLocacao(a)}>
      <KeyRound size={14} aria-hidden /> Captar para locação
    </Botao>
  );
  return <>{aluguel ? [locacao, venda] : [venda, locacao]}</>;
}
