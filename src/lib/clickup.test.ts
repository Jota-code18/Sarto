import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickupLigado, executarClickup, listasDoClickup, RecusaClickup } from "./clickup";
import { corpoTarefa, FERRAMENTAS_CLICKUP, linkClickup, listasPermitidas, prazoEmMs, resumoPedido, validarPedidoClickup } from "./clickupFerramentas";

describe("pedido da IA ao ClickUp", () => {
  it("cada ferramenta tem esquema fechado e só aceita o que espera", () => {
    for (const f of FERRAMENTAS_CLICKUP) {
      expect(f.entrada.additionalProperties).toBe(false);
      for (const r of f.entrada.required) expect(Object.keys(f.entrada.properties)).toContain(r);
    }
    expect(FERRAMENTAS_CLICKUP.filter((f) => f.grava).map((f) => f.nome)).toEqual(["clickup_criar_tarefa", "clickup_atualizar_tarefa", "clickup_comentar"]);
    const r = validarPedidoClickup("clickup_criar_tarefa", {
      lista: "901713482174",
      nome: "  Cobrar vistoria  ",
      perfil: "socios",
      token: "x",
      prioridade: 2,
      prazo: "2026-12-10",
    });
    expect(r).toEqual({ pedido: { ferramenta: "clickup_criar_tarefa", lista: "901713482174", nome: "Cobrar vistoria", prioridade: 2, prazo: "2026-12-10" } });
  });

  it("recusa ferramenta desconhecida, id estranho, texto grande, data e prioridade inválidas", () => {
    expect(validarPedidoClickup("apagar_tudo", {})).toEqual({ erro: "ferramenta desconhecida" });
    expect(validarPedidoClickup("clickup_tarefas", { lista: "../team" })).toEqual({ erro: "lista inválida" });
    expect(validarPedidoClickup("clickup_tarefas", { lista: 123 })).toEqual({ erro: "lista inválida" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "   " })).toEqual({ erro: "a tarefa precisa de nome" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "x".repeat(201) })).toEqual({ erro: "nome passa de 200 caracteres" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: 5 })).toEqual({ erro: "nome precisa ser texto" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "a", prazo: "2026-02-30" })).toEqual({ erro: "prazo precisa ser uma data AAAA-MM-DD" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "a", prazo: "amanhã" })).toEqual({ erro: "prazo precisa ser uma data AAAA-MM-DD" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "a", prioridade: 5 })).toEqual({ erro: "prioridade vai de 1 a 4" });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "a", prioridade: "1" })).toEqual({ erro: "prioridade vai de 1 a 4" });
    expect(validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "86abc" })).toEqual({ erro: "nada para mudar" });
    expect(validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "a b" })).toEqual({ erro: "tarefa inválida" });
    expect(validarPedidoClickup("clickup_comentar", { tarefa: "86abc", texto: " " })).toEqual({ erro: "o comentário está vazio" });
    expect(validarPedidoClickup("clickup_comentar", { tarefa: "86abc", texto: "x".repeat(4001) })).toEqual({ erro: "texto passa de 4000 caracteres" });
    expect(validarPedidoClickup("clickup_tarefas", { lista: "1", busca: "x".repeat(101) })).toEqual({ erro: "busca passa de 100 caracteres" });
    expect(validarPedidoClickup("clickup_listas", "não é objeto")).toEqual({ pedido: { ferramenta: "clickup_listas" } });
    expect(validarPedidoClickup("clickup_criar_tarefa", { nome: "a" })).toEqual({ erro: "lista inválida" });
    expect(validarPedidoClickup("clickup_comentar", { texto: "a" })).toEqual({ erro: "tarefa inválida" });
    expect(validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "86abc", prazo: 20261210 })).toEqual({ erro: "prazo precisa ser uma data AAAA-MM-DD" });
    expect(validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "86abc", nome: "x".repeat(201) })).toEqual({ erro: "nome passa de 200 caracteres" });
  });

  it("aceita o que está no limite e cada prioridade de 1 a 4", () => {
    for (const prioridade of [1, 2, 3, 4])
      expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "a", prioridade })).toEqual({
        pedido: { ferramenta: "clickup_criar_tarefa", lista: "1", nome: "a", prioridade },
      });
    expect(validarPedidoClickup("clickup_criar_tarefa", { lista: "1", nome: "x".repeat(200) })).toMatchObject({ pedido: { nome: "x".repeat(200) } });
    expect(validarPedidoClickup("clickup_tarefas", { lista: "1" })).toEqual({ pedido: { ferramenta: "clickup_tarefas", lista: "1" } });
    expect(validarPedidoClickup("clickup_tarefas", { lista: "1", busca: " vistoria " })).toEqual({ pedido: { ferramenta: "clickup_tarefas", lista: "1", busca: "vistoria" } });
    expect(validarPedidoClickup("clickup_comentar", { tarefa: "86abc", texto: " Feito " })).toEqual({
      pedido: { ferramenta: "clickup_comentar", tarefa: "86abc", texto: "Feito" },
    });
    expect(validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "86abc", prazo: "2026-12-31", prioridade: 4 })).toEqual({
      pedido: { ferramenta: "clickup_atualizar_tarefa", tarefa: "86abc", prazo: "2026-12-31", prioridade: 4 },
    });
  });

  it("atualizar leva só o que mudou; nulo é o mesmo que não mandar", () => {
    const r = validarPedidoClickup("clickup_atualizar_tarefa", { tarefa: "86abc", status: "em andamento", nome: null, prazo: null, prioridade: null, descricao: "" });
    expect(r).toEqual({ pedido: { ferramenta: "clickup_atualizar_tarefa", tarefa: "86abc", status: "em andamento" } });
    if (!("pedido" in r)) throw new Error("esperava pedido");
    expect(corpoTarefa(r.pedido as { status: string })).toEqual({ status: "em andamento" });
    expect(resumoPedido(r.pedido)).toBe("mudou status da tarefa 86abc");
  });

  it("corpo da API: prazo ao meio-dia de Brasília, sem hora, e só os campos pedidos", () => {
    expect(new Date(prazoEmMs("2026-12-10")).toISOString()).toBe("2026-12-10T15:00:00.000Z");
    expect(corpoTarefa({ nome: "a", descricao: "b", status: "c", prazo: "2026-12-10", prioridade: 1 })).toEqual({
      name: "a",
      description: "b",
      status: "c",
      due_date: prazoEmMs("2026-12-10"),
      due_date_time: false,
      priority: 1,
    });
    expect(corpoTarefa({})).toEqual({});
  });

  it("listas permitidas: as da configuração que existem, ou todas", () => {
    const todas = [{ id: "1" }, { id: "2" }, { id: "3" }];
    expect([...listasPermitidas(todas, undefined)]).toEqual(["1", "2", "3"]);
    expect([...listasPermitidas(todas, " , ")]).toEqual(["1", "2", "3"]);
    expect([...listasPermitidas(todas, "2, 9")]).toEqual(["2"]);
  });

  it("link só https do ClickUp; o resumo de cada ação cabe no histórico", () => {
    expect(linkClickup("https://app.clickup.com/t/86abc")).toBe("https://app.clickup.com/t/86abc");
    expect(linkClickup("javascript:alert(1)")).toBe("");
    expect(linkClickup("https://app.clickup.com.mal.io/t")).toBe("");
    expect(linkClickup(undefined)).toBe("");
    expect(linkClickup("https://mal.io/?https://app.clickup.com/t/1")).toBe("");
    expect(linkClickup(["https://app.clickup.com/t/1"])).toBe("");
    expect(resumoPedido({ ferramenta: "clickup_listas" })).toBe("leu as listas do ClickUp");
    expect(resumoPedido({ ferramenta: "clickup_tarefas", lista: "1", busca: "vistoria" })).toBe("leu as tarefas da lista 1 (busca: vistoria)");
    expect(resumoPedido({ ferramenta: "clickup_tarefas", lista: "1" })).toBe("leu as tarefas da lista 1");
    expect(resumoPedido({ ferramenta: "clickup_criar_tarefa", lista: "1", nome: "x".repeat(600) }).length).toBe(500);
    expect(resumoPedido({ ferramenta: "clickup_comentar", tarefa: "86abc", texto: "ok" })).toBe("comentou na tarefa 86abc");
  });
});

describe("ClickUp no servidor", () => {
  const chamadas: { url: string; metodo: string; corpo?: unknown; chave: string }[] = [];
  const respostas: Record<string, unknown> = {
    "GET /team": { teams: [{ id: "10", name: "Sarto" }] },
    "GET /team/10/space?archived=false": { spaces: [{ id: "20", name: "Sarto Imóveis" }] },
    "GET /space/20/folder?archived=false": { folders: [{ id: "30", name: "Locação", lists: [{ id: "41", name: "Fazeres" }] }] },
    "GET /space/20/list?archived=false": { lists: [{ id: "40", name: "TO DO" }] },
    "GET /list/41/task?archived=false&include_closed=false&page=0": {
      tasks: [
        { id: "t1", name: "Cobrar vistoria", url: "https://app.clickup.com/t/t1", status: { status: "a fazer" }, due_date: String(prazoEmMs("2026-12-12")), priority: { id: "2" } },
        { id: "t2", name: "Renovar seguro", url: "http://outro", status: { status: "a fazer" }, due_date: null, priority: null },
        // 01:00 UTC do dia 12 ainda é dia 11 em Brasília
        { id: "t4", name: "Pagar condomínio", status: { status: "a fazer" }, due_date: String(Date.parse("2026-12-12T01:00:00Z")) },
      ],
    },
    "GET /task/t1": { id: "t1", name: "Cobrar vistoria", list: { id: "41" } },
    "GET /task/fora": { id: "fora", name: "De outra lista", list: { id: "99" } },
    "PUT /task/t1": { id: "t1", name: "Cobrar vistoria", status: { status: "feito" } },
    "POST /task/t1/comment": { id: "c1" },
    "POST /list/41/task": { id: "t3", name: "Nova", url: "https://app.clickup.com/t/t3", status: { status: "a fazer" } },
  };
  beforeEach(() => {
    chamadas.length = 0;
    vi.stubEnv("CLICKUP_TOKEN", "pk_123456_ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    vi.stubEnv("CLICKUP_LISTAS", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const caminho = url.replace("https://api.clickup.com/api/v2", "");
        const metodo = init.method ?? "GET";
        chamadas.push({
          url: caminho,
          metodo,
          corpo: init.body ? JSON.parse(String(init.body)) : undefined,
          chave: String((init.headers as Record<string, string>).Authorization),
        });
        const r = respostas[`${metodo} ${caminho}`];
        return r ? new Response(JSON.stringify(r), { status: 200 }) : new Response(JSON.stringify({ err: "Token invalid" }), { status: 401 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("ligado só com uma chave de verdade; a chave vai no cabeçalho", async () => {
    expect(clickupLigado()).toBe(true);
    vi.stubEnv("CLICKUP_TOKEN", " curta ");
    expect(clickupLigado()).toBe(false);
    vi.stubEnv("CLICKUP_TOKEN", "pk_123456_ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    const { equipe, listas } = await listasDoClickup();
    expect(equipe).toBe("Sarto");
    expect(listas).toEqual([
      { id: "40", nome: "TO DO", pasta: "", espaco: "Sarto Imóveis" },
      { id: "41", nome: "Fazeres", pasta: "Locação", espaco: "Sarto Imóveis" },
    ]);
    expect(chamadas.every((c) => c.chave === "pk_123456_ABCDEFGHIJKLMNOPQRSTUVWXYZ")).toBe(true);
  });

  it("lê tarefas abertas com prazo, prioridade e só link https do ClickUp", async () => {
    const r = await executarClickup({ ferramenta: "clickup_tarefas", lista: "41", busca: "VISTORIA" });
    expect(r).toEqual({ tarefas: [{ id: "t1", nome: "Cobrar vistoria", status: "a fazer", prazo: "2026-12-12", prioridade: 2, link: "https://app.clickup.com/t/t1" }] });
    const todas = (await executarClickup({ ferramenta: "clickup_tarefas", lista: "41" })) as { tarefas: { link: string; prazo: string; prioridade: number | null }[] };
    expect(todas.tarefas[1]).toMatchObject({ link: "", prazo: "", prioridade: null });
    expect(todas.tarefas[2]).toMatchObject({ prazo: "2026-12-11", link: "", status: "a fazer" });
  });

  it("cria, muda e comenta só em lista permitida; tarefa de outra lista é recusada antes de mudar", async () => {
    const criada = await executarClickup({ ferramenta: "clickup_criar_tarefa", lista: "41", nome: "Nova", prioridade: 3 });
    expect(criada).toMatchObject({ tarefa: { id: "t3", link: "https://app.clickup.com/t/t3" } });
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({ name: "Nova", priority: 3 });
    expect(await executarClickup({ ferramenta: "clickup_atualizar_tarefa", tarefa: "t1", status: "feito" })).toMatchObject({ tarefa: { status: "feito" } });
    expect(await executarClickup({ ferramenta: "clickup_comentar", tarefa: "t1", texto: "Feito" })).toEqual({ comentado: true });
    expect(chamadas.find((c) => c.url === "/task/t1/comment")?.corpo).toEqual({ comment_text: "Feito", notify_all: false });

    chamadas.length = 0;
    await expect(executarClickup({ ferramenta: "clickup_atualizar_tarefa", tarefa: "fora", status: "feito" })).rejects.toMatchObject({ status: 403 });
    await expect(executarClickup({ ferramenta: "clickup_comentar", tarefa: "fora", texto: "x" })).rejects.toBeInstanceOf(RecusaClickup);
    expect(chamadas.some((c) => c.metodo !== "GET")).toBe(false);
  });

  it("CLICKUP_LISTAS limita onde a IA mexe", async () => {
    vi.stubEnv("CLICKUP_LISTAS", "40");
    expect(await executarClickup({ ferramenta: "clickup_listas" })).toEqual({ listas: [{ id: "40", nome: "TO DO", pasta: "", espaco: "Sarto Imóveis" }] });
    await expect(executarClickup({ ferramenta: "clickup_criar_tarefa", lista: "41", nome: "x" })).rejects.toMatchObject({ status: 403, detalhe: "lista fora das permitidas" });
    await expect(executarClickup({ ferramenta: "clickup_tarefas", lista: "41" })).rejects.toMatchObject({ status: 403 });
    await expect(executarClickup({ ferramenta: "clickup_atualizar_tarefa", tarefa: "t1", nome: "y" })).rejects.toMatchObject({ detalhe: "tarefa fora das listas permitidas" });
  });

  it("chave recusada vira RecusaClickup com o detalhe do ClickUp, sem a chave", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ err: "Token invalid" }), { status: 401 })),
    );
    const e = await listasDoClickup().catch((x) => x);
    expect(e).toBeInstanceOf(RecusaClickup);
    expect(e).toMatchObject({ status: 401, detalhe: "Token invalid" });
    expect(String(e.message)).not.toContain("pk_");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("não é json", { status: 500 })),
    );
    await expect(listasDoClickup()).rejects.toMatchObject({ status: 500, detalhe: "" });
  });
});
