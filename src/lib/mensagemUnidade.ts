import { condicoesDaReserva, entradaDa } from "./contratoReserva";
import { condicoesComDesconto, pctTexto } from "./descontos";
import { brl, num } from "./formato";
import { valorDeTabela, valorFinal, valoresDaTabela } from "./reservas";
import type { SiteDoLancamento } from "./siteLancamento";
import type { Empreendimento } from "./tipos";

const dinheiro = (v: number) => brl(v, !Number.isInteger(v)).replace(/\s/g, " ");
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** O que vale enquanto a incorporação não está registrada: não se oferece a unidade como venda (Lei 4.591/1964) */
const SEM_REGISTRO = "Empreendimento sem registro de incorporação. Mensagem informativa, não é oferta de venda.";

/**
 * Mensagem pronta para mandar ao cliente no WhatsApp: a unidade, o preço, a condição escolhida e os links do site.
 * Sai só o que está na tabela e no site; vazio se a unidade não está na tabela.
 */
export function mensagemDaUnidade(
  e: Empreendimento,
  n: string,
  x: { vaga: boolean; opcao: string; site?: Pick<SiteDoLancamento, "tour" | "mapa" | "aviso" | "correcao" | "notas"> | null },
): string {
  const u = e.tabela?.unidades.find((i) => i.n === n);
  const valores = valoresDaTabela(e, n, x.vaga ? "com vaga" : "");
  if (!u || !valores) return "";
  const desconto = condicoesComDesconto(e.descontos).find((d) => d.nome === x.opcao);
  const r = { ...valores, opcao: x.opcao, desconto };
  const entrada = entradaDa(r);
  // o desconto já aparece na linha do valor: aqui fica só como se paga
  const condicao = x.opcao
    ? condicoesDaReserva(r)
        .replace(/\u00a0/g, " ")
        .split(", já com o desconto")[0]
    : "";
  const correcao = desconto?.tipo === "vista" || desconto?.semCorrecao ? "" : (x.site?.notas[x.opcao] ?? x.site?.correcao ?? "");
  const detalhes = [
    u.tipologia,
    u.area && `${num(u.area, 2)} m²${u.varanda ? ` + varanda de ${num(u.varanda, 2)} m²` : ""}`,
    u.pavimento ? `${u.pavimento}º andar` : "térreo",
    u.vista && (/^vista/i.test(u.vista) ? u.vista.toLowerCase() : `vista: ${u.vista}`),
  ].filter(Boolean);
  const blocos = [
    [`*${e.nome}*, unidade ${n}`, detalhes.join(", ")],
    [
      `Valor${x.vaga ? " com vaga de garagem" : ""}: ${desconto ? `de ${dinheiro(valorDeTabela(r))} por ${dinheiro(valorFinal(r))} (${pctTexto(desconto.pct)} de desconto)` : dinheiro(valorFinal(r))}`,
      desconto?.tipo === "vista" ? "Pagamento integral, à vista." : condicao && `${x.opcao}: ${entrada ? `entrada de ${dinheiro(entrada)}; ` : ""}${condicao}.`,
      condicao && correcao,
    ],
    [x.site?.tour && `Fotos, plantas e tour 360°: ${x.site.tour}`, x.site?.mapa && `Localização: ${x.site.mapa}`],
    [`Valores da tabela${valores.versao ? ` ${valores.versao}` : ""}, sujeitos a disponibilidade e a mudança sem aviso.`, e.registradoEm ? "" : x.site?.aviso || SEM_REGISTRO],
  ];
  return blocos
    .map((b) => b.filter(Boolean).map((l) => maiuscula(String(l))))
    .filter((b) => b.length)
    .map((b) => b.join("\n"))
    .join("\n\n");
}
