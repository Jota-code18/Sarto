import { aprovarTitulo, bancoLigado, cancelarTitulo, garantirContas, gravarCompromisso, gravarTitulo, lancar, lerLivro, registrarAtividades } from "@/lib/banco";
import { competencia, hoje } from "@/lib/datas";
import { areasVisiveis, podeAprovar } from "@/lib/fin/acesso";
import { partesDaVez } from "@/lib/fin/compromissos";
import { baixar, classificacoes, classificar, estornar, LancamentoInvalido, transferir } from "@/lib/fin/lancamentos";
import { type Acesso, type Livro, montarMes, titulosDoMes } from "@/lib/fin/painel";
import { lerPedido } from "@/lib/fin/pedidos";
import { PLANO } from "@/lib/fin/plano";
import { AREAS, type Area, type Compromisso, type Conta, type Titulo } from "@/lib/fin/tipos";
import { mesmaOrigem } from "@/lib/protecao";
import { naoEntrou, type Pedido, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";

/**
 * Financeiro novo: a tela do mês lê e grava só por aqui. A área de cada um sai da conta dele no
 * servidor (src/lib/fin/acesso.ts, a mesma regra de fin_areas() no banco); o navegador não escolhe.
 * Pagar, transferir e estornar mexem nos bancos: só quem vê todas as áreas.
 */

const LIMITE = 16 * 1024;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const SEM_CACHE = { "Cache-Control": "no-store" };
const recusa = (status: number, erro: string) => Response.json({ erro }, { status, headers: SEM_CACHE });
const ok = (corpo: unknown) => Response.json(corpo, { headers: SEM_CACHE });
const AREA_HISTORICO = "Financeiro";

interface Quem {
  nome: string;
  acesso: Acesso;
  aprova: (a: Area) => boolean;
}

function quemE(p: Pedido | null): Quem | Response {
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  if (!p) return naoEntrou();
  if (p.login && p.eu.trocarSenha) return semPermissao();
  const { perfil, acessos } = p.quem;
  const areas = areasVisiveis(perfil, acessos);
  if (!areas.length) return semPermissao();
  return {
    nome: p.login ? p.eu.nome : "Painel",
    acesso: { areas, veTudo: areas.length === AREAS.length, aprova: areas.filter((a) => podeAprovar(perfil, acessos, a)) },
    aprova: (a) => podeAprovar(perfil, acessos, a),
  };
}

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
  const dia = hoje();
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
        const feito = p.acao === "aprovar" ? await aprovarTitulo(t.id, q.nome) : await cancelarTitulo(t.id);
        if (!feito) return recusa(409, p.acao === "aprovar" ? "Esta conta já foi aprovada ou paga" : "Esta conta já foi paga ou cancelada");
        await registrar(q, `${p.acao === "aprovar" ? "aprovou" : "cancelou"} a conta ${t.descricao}`);
        return ok({ id: t.id });
      }
      case "pagar": {
        if (!q.acesso.veTudo) return semPermissao();
        const t = l.titulos.find((x) => x.id === p.id);
        if (!t) return recusa(404, "Conta não encontrada");
        const e = baixar(
          t,
          { contaId: p.contaId, data: p.data, juros: p.juros, multa: p.multa, desconto: p.desconto, por: q.nome, chave: `tela:${p.pedido}` },
          l.contas,
          l.fechadoAte,
        );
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
        const dia = hoje();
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
        const id = await lancar(estornar(e, { data: hoje(), por: q.nome, chave: `estorno:${e.id}` }, l.contas, l.fechadoAte));
        await registrar(q, `estornou ${e.descricao || "um lançamento"}`);
        return ok({ id });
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
