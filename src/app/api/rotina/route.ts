import { timingSafeEqual } from "node:crypto";
import { bancoLigado, inserirNovos, lerColecao, lerRegras, registrarAtividades } from "@/lib/banco";
import { correioLigado } from "@/lib/correio";
import { competencia, type Dia, hojeNoBrasil, maisComp, maisDias } from "@/lib/datas";
import { avisosDoDia } from "@/lib/emails";
import { situacaoEmissao } from "@/lib/fatura";
import { gerarCobrancas } from "@/lib/locacao";
import { ambienteSicoob, sicoobLigado } from "@/lib/sicoob";
import type { Boleto, Cobranca, ContaInquilino, Contrato, Despejo, EmailEnviado, Regras } from "@/lib/tipos";
import { conferir } from "../boletos/servico";
import { mandarAviso } from "../emails/servico";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const QUEM = "Rotina diária";
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const confere = (segredo: string, veio: string) => {
  const a = Buffer.from(`Bearer ${segredo}`);
  const b = Buffer.from(veio);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Gera as faturas que entraram no prazo de emissão. Vencimento que já passou fica para uma pessoa decidir. */
async function gerarFaturas(r: Regras, contratos: Contrato[], cobrancas: Cobranca[], contas: ContaInquilino[], ref: Dia): Promise<Cobranca[]> {
  const ate = competencia(maisDias(ref, r.faturaDiasAntes));
  const novas: Cobranca[] = [];
  for (let comp = competencia(ref); comp <= ate; comp = maisComp(comp, 1))
    novas.push(...gerarCobrancas(contratos, cobrancas, comp, contas, r).filter((c) => c.vencimento >= ref && situacaoEmissao(c.vencimento, r, ref) === "emitir"));
  const entraram = new Set(
    await inserirNovos(
      novas.map((c) => ({ colecao: "cobrancas", id: c.id, dados: c as unknown as Record<string, unknown> })),
      QUEM,
    ),
  );
  return novas.filter((c) => entraram.has(c.id));
}

/**
 * Todo dia às 8h de Brasília, chamada pela Vercel: gera as faturas no prazo, confere no Sicoob o que foi pago e
 * manda os avisos do dia, nesta ordem, para ninguém receber cobrança do que acabou de pagar. Cada parte só roda
 * se estiver ligada, e uma que falha não para as outras. Rodar duas vezes no dia não repete nada.
 */
export async function GET(req: Request) {
  // esta rotina gera cobrança e manda e-mail: sem o segredo, não abre para ninguém
  const segredo = process.env.CRON_SECRET;
  if (!segredo || !bancoLigado()) return new Response(null, { status: 503 });
  if (!confere(segredo, req.headers.get("authorization") ?? "")) return new Response(null, { status: 401 });
  const ref = hojeNoBrasil();
  const feito = { faturas: 0, boletosPagos: 0, emails: 0, falhas: 0 };
  try {
    const r = await lerRegras();
    const contratos = await lerColecao<Contrato>("contratos");
    if (r.faturaAuto) {
      const [cobrancas, contas] = await Promise.all([lerColecao<Cobranca>("cobrancas"), lerColecao<ContaInquilino>("contasInquilino")]);
      feito.faturas = (await gerarFaturas(r, contratos, cobrancas, contas, ref)).length;
      if (feito.faturas) await registrarAtividades([{ area: "Locação", texto: `gerou ${feito.faturas} ${feito.faturas === 1 ? "fatura" : "faturas"} no prazo` }], QUEM, "rotina");
    }
    // sem saber se foi pago, não se cobra
    const semResposta = new Set<string>();
    if (sicoobLigado()) {
      const abertos = (await lerColecao<Boleto>("boletos", "situacao", "aberto")).filter((b) => b.ambiente === ambienteSicoob());
      for (const b of abertos)
        try {
          if ((await conferir(b, "Sicoob")).situacao === "pago") feito.boletosPagos++;
        } catch {
          semResposta.add(b.cobrancaId);
          feito.falhas++;
        }
    }
    if (r.emailAuto && correioLigado()) {
      // relê: a conferência acima pode ter dado baixa
      const [cobrancas, emails, despejos] = await Promise.all([lerColecao<Cobranca>("cobrancas"), lerColecao<EmailEnviado>("emails"), lerColecao<Despejo>("despejos")]);
      // o que ficou sem sair hoje mais cedo pode ser tentado de novo; o que já saiu, não
      const mandados = emails.filter((e) => e.situacao !== "falhou" && e.situacao !== "na_fila");
      for (const a of avisosDoDia(contratos, cobrancas, mandados, r, ref, despejos)) {
        if (semResposta.has(a.cobranca.id)) continue;
        try {
          const s = await mandarAviso(a.cobranca, a.contrato, QUEM, a.passo, ref);
          if (s.r === "enviado") feito.emails++;
          if (s.r === "falhou") feito.falhas++;
        } catch {
          feito.falhas++;
        }
        // o provedor aceita 2 pedidos por segundo
        await espera(550);
      }
    }
    return Response.json(feito);
  } catch {
    return Response.json(feito, { status: 502 });
  }
}
