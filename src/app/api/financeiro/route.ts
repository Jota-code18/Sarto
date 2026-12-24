import {
  aprovarTitulo,
  cancelarComissoes,
  cancelarTitulo,
  garantirContas,
  gravarCompromisso,
  gravarTitulo,
  lancar,
  lerLivro,
  registrarAtividades,
  vencerRepasses,
} from "@/lib/banco";
import { competencia, hojeNoBrasil } from "@/lib/datas";
import { ehComissao, esperamComissao, repassesDa } from "@/lib/fin/comissao";
import { partesDaVez } from "@/lib/fin/compromissos";
import { baixar, classificacoes, classificar, estornar, LancamentoInvalido, transferir } from "@/lib/fin/lancamentos";
import { type Livro, montarMes, titulosDoMes } from "@/lib/fin/painel";
import { lerPedido } from "@/lib/fin/pedidos";
import { PLANO } from "@/lib/fin/plano";
import type { Compromisso, Conta, Titulo } from "@/lib/fin/tipos";
import { mesmaOrigem } from "@/lib/protecao";
import { quemPede, semPermissao } from "../quem";
import { ok, type Quem, quemE, recusa } from "./quem";
import { lancarComissao } from "./vendaLancada";

export const dynamic = "force-dynamic";

/**
 * Financeiro novo: a tela do mês lê e grava só por aqui. A área de cada um sai da conta dele no
 * servidor (src/lib/fin/acesso.ts, a mesma regra de fin_areas() no banco); o navegador não escolhe.
 * Pagar, transferir e estornar mexem nos bancos: só quem vê todas as áreas.
 */

const LIMITE = 16 * 1024;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const AREA_HISTORICO = "Financeiro";
const ESPERA = "Este repasse espera a comissão da incorporadora entrar";

/** O livro com o plano padrão garantido: a conta que falta no banco entra uma vez */
async function livro(): Promise<Livro> {
  const l = await lerLivro();
  const ids = new Set(l.contas.map((c) => c.id));
  const faltam = PLANO.filter((c) => !ids.has(c.id));
  if (faltam.length) await garantirContas(faltam);
  return { ...l, contas: [...l.contas, ...faltam] };
}

export async function GET(req: Request) {
  const q = quemE(await quemPede());
  if (q instanceof Response) return q;
  const pedido = new URL(req.url).searchParams.get("mes");
  const dia = hojeNoBrasil();
  const mes = pedido ?? competencia(dia);
  if (!MES.test(mes)) return recusa(400, "Mês inválido");
  try {
    const l = await livro();
    // as vezes dos compromissos que já chegaram viram título; o id da vez não deixa duplicar
    for (const t of titulosDoMes(l.compromissos, l.titulos, mes, dia)) if (await gravarTitulo(t, "Painel")) l.titulos.push(t);
    return ok(montarMes(l, mes, dia, q.acesso));
  } catch {
    return recusa(502, "Não consegui ler o financeiro");
  }
}

async function corpo(req: Request): Promise<unknown> {
  const t = await req.text();
  if (t.length > LIMITE) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/** A categoria serve para este lado: despesa (ou dinheiro a receber de alguém) para pagar, receita para receber */
function categoria(contas: Conta[], id: string, lado: "pagar" | "receber"): Conta | string {
  const c = contas.find((x) => x.id === id && x.ativa);
  if (!c || (c.tipo !== "comum" && c.tipo !== "terceiros")) return "Escolha a categoria";
  if (c.natureza === (lado === "pagar" ? "receita" : "despesa") || c.natureza === "patrimonio")
    return lado === "pagar" ? "Essa categoria é de receita" : "Essa categoria é de despesa";
  return c;
}

const registrar = (q: Quem, texto: string) => registrarAtividades([{ area: AREA_HISTORICO, texto }], q.nome).catch(() => undefined);

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const q = quemE(await quemPede());
  if (q instanceof Response) return q;
  const p = lerPedido(await corpo(req));
  if ("erro" in p) return recusa(400, p.erro);
  try {
    const l = await livro();
    const agora = new Date().toISOString();
    switch (p.acao) {
      case "conta": {
        if (!q.acesso.areas.includes(p.area)) return semPermissao();
        const c = categoria(l.contas, p.contaId, p.lado);
        if (typeof c === "string") return recusa(400, c);
        const t: Titulo = {
          id: crypto.randomUUID(),
          lado: p.lado,
          descricao: p.descricao,
          area: p.area,
          ...(p.quem ? { quem: { nome: p.quem } } : {}),
          valor: p.valor,
          partes: [{ contaId: c.id, valor: p.valor }],
          vencimento: p.vencimento,
          competencia: p.competencia,
          situacao: "aberto",
          // quem pode aprovar e lança a conta já aprova; os outros esperam a aprovação
          ...(p.lado === "pagar" && q.aprova(p.area) ? { aprovado: { em: agora, por: q.nome } } : {}),
          ...(p.documento ? { documento: p.documento } : {}),
          ...(p.obs ? { obs: p.obs } : {}),
        };
        await gravarTitulo(t, q.nome);
        await registrar(q, `lançou a conta ${t.descricao}`);
        return ok({ id: t.id });
      }
      case "aprovar":
      case "cancelar": {
        const t = l.titulos.find((x) => x.id === p.id);
        if (!t || !q.acesso.areas.includes(t.area)) return recusa(404, "Conta não encontrada");
        if (!q.aprova(t.area)) return semPermissao();
        if (p.acao === "aprovar" && esperamComissao(l.titulos).has(t.id)) return recusa(409, ESPERA);
        // a comissão que não vem leva junto os repasses que esperavam por ela
        const cancelar = async () => (ehComissao(t) ? (await cancelarComissoes([t.id])) > 0 : cancelarTitulo(t.id));
        const feito = p.acao === "aprovar" ? await aprovarTitulo(t.id, q.nome) : await cancelar();
        if (!feito) return recusa(409, p.acao === "aprovar" ? "Esta conta já foi aprovada ou paga" : "Esta conta já foi paga ou cancelada");
        await registrar(q, `${p.acao === "aprovar" ? "aprovou" : "cancelou"} a conta ${t.descricao}`);
        return ok({ id: t.id });
      }
      case "pagar": {
        if (!q.acesso.veTudo) return semPermissao();
        const t = l.titulos.find((x) => x.id === p.id);
        if (!t) return recusa(404, "Conta não encontrada");
        if (esperamComissao(l.titulos).has(t.id)) return recusa(409, ESPERA);
        const e = baixar(
          t,
          { contaId: p.contaId, data: p.data, juros: p.juros, multa: p.multa, desconto: p.desconto, por: q.nome, chave: `tela:${p.pedido}` },
          l.contas,
          l.fechadoAte,
        );
        // antes da baixa: se cair no meio, o repasse segue travado e o pedido pode ser refeito
        if (ehComissao(t)) await vencerRepasses(t.id, p.data);
        const id = await lancar(e);
        await registrar(q, `${t.lado === "pagar" ? "pagou" : "recebeu"} a conta ${t.descricao}`);
        return ok({ id });
      }
      case "transferir": {
        if (!q.acesso.veTudo) return semPermissao();
        const nome = (id: string) => l.contas.find((c) => c.id === id)?.nome ?? id;
        const e = transferir(
          p.de,
          p.para,
          p.valor,
          { data: p.data, por: q.nome, chave: `tela:${p.pedido}`, descricao: p.descricao ?? `Do ${nome(p.de)} para o ${nome(p.para)}` },
          l.contas,
          l.fechadoAte,
        );
        const id = await lancar(e);
        await registrar(q, `transferiu do ${nome(p.de)} para o ${nome(p.para)}`);
        return ok({ id });
      }
      case "classificar": {
        if (!q.acesso.veTudo) return semPermissao();
        const situacao = classificacoes(l.eventos);
        // o que já foi classificado (outra pessoa, ou parte de um envio que caiu no meio) fica de fora
        const movimentos = l.eventos.filter((e) => p.eventos.includes(e.id) && situacao.get(e.id) === null);
        if (!movimentos.length) return recusa(409, "Esses movimentos já foram classificados");
        const dia = hojeNoBrasil();
        // confere todos antes de gravar o primeiro
        const novos = movimentos.map((e) =>
          classificar(e, { contaId: p.contaId, area: p.area, descricao: p.descricao }, { data: dia, por: q.nome, pedido: p.pedido }, l.contas, l.fechadoAte),
        );
        for (const e of novos) await lancar(e);
        const nome = l.contas.find((c) => c.id === p.contaId)?.nome ?? p.contaId;
        await registrar(q, `classificou ${novos.length === 1 ? "1 movimento" : `${novos.length} movimentos`} do banco em ${nome}`);
        return ok({ classificados: novos.length });
      }
      case "estornar": {
        if (!q.acesso.veTudo) return semPermissao();
        const e = l.eventos.find((x) => x.id === p.eventoId);
        if (!e) return recusa(404, "Lançamento não encontrado");
        if (l.eventos.some((x) => x.estorna === e.id)) return recusa(409, "Este lançamento já foi estornado");
        if (classificacoes(l.eventos).get(e.id)) return recusa(409, "Desfaça a classificação deste movimento antes de estornar");
        if (e.tipo === "baixa" && e.tituloId && repassesDa(e.tituloId, l.titulos).some((t) => t.situacao === "quitado"))
          return recusa(409, "O repasse desta comissão já foi pago. Estorne o repasse antes");
        const id = await lancar(estornar(e, { data: hojeNoBrasil(), por: q.nome, chave: `estorno:${e.id}` }, l.contas, l.fechadoAte));
        await registrar(q, `estornou ${e.descricao || "um lançamento"}`);
        return ok({ id });
      }
      case "comissao": {
        if (!q.vendeLancamento) return semPermissao();
        const r = await lancarComissao(p.reservaId, p.vezes, p.primeiro, l.titulos, q.nome);
        if ("erro" in r) return recusa(r.status, r.erro);
        await registrar(q, `lançou a comissão da ${r.texto}, em ${p.vezes === 1 ? "1 parcela" : `${p.vezes} parcelas`}`);
        return ok({ total: r.total });
      }
      case "cancelarComissao": {
        if (!q.vendeLancamento || !q.aprova("vendas")) return semPermissao();
        const abertas = l.titulos.filter((t) => ehComissao(t) && t.origem?.id === p.reservaId && t.situacao === "aberto");
        const n = abertas.length ? await cancelarComissoes(abertas.map((t) => t.id)) : 0;
        if (!n) return recusa(409, "Não há comissão a receber desta reserva");
        await registrar(q, `cancelou ${abertas[0].descricao}${n > 1 ? ` e mais ${n - 1}` : ""}`);
        return ok({ canceladas: n });
      }
      case "compromisso": {
        if (!q.aprova(p.area)) return semPermissao();
        const c = categoria(l.contas, p.contaId, p.lado);
        const emprestimo = l.contas.find((x) => x.id === p.contaId && x.ativa && x.tipo === "emprestimo");
        if (typeof c === "string" && !(emprestimo && p.lado === "pagar")) return recusa(400, c);
        if (p.principal && !emprestimo) return recusa(400, "Valor que entrou só vale para empréstimo");
        if (p.bancoId && !l.contas.some((x) => x.id === p.bancoId && x.ativa && x.tipo === "banco")) return recusa(400, "Escolha o banco");
        const novo: Compromisso = {
          id: crypto.randomUUID(),
          lado: p.lado,
          descricao: p.descricao,
          area: p.area,
          ...(p.quem ? { quem: { nome: p.quem } } : {}),
          contaId: p.contaId,
          ...(p.bancoId ? { bancoId: p.bancoId } : {}),
          valor: p.valor,
          freq: p.freq,
          inicio: p.inicio,
          ...(p.vezes ? { vezes: p.vezes } : {}),
          ...(p.principal ? { principal: p.principal } : {}),
          // aprovado uma vez, aqui: as vezes já nascem aprovadas
          aprovado: { em: agora, por: q.nome },
        };
        try {
          partesDaVez(novo, 1);
        } catch (e) {
          return recusa(400, e instanceof Error ? e.message : "Confira os valores do empréstimo");
        }
        await gravarCompromisso(novo, q.nome);
        await registrar(q, `criou a conta fixa ${novo.descricao}`);
        return ok({ id: novo.id });
      }
    }
  } catch (e) {
    if (e instanceof LancamentoInvalido) return recusa(400, e.message);
    return recusa(502, "Não consegui gravar no financeiro");
  }
}
