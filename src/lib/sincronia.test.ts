import { describe, expect, it } from "vitest";
import { dadosVazios } from "./base";
import {
  aplicarMudancas,
  COLECOES_BANCO,
  juntarPorId,
  lerDesde,
  montarDados,
  motivoDaFalha,
  type Op,
  separarPermitidas,
  soNoNavegador,
  ultimaVersao,
  validarPacote,
  vaiProBanco,
} from "./sincronia";
import type { Dados } from "./tipos";

const salvar = (colecao: string, id: string, extra: Record<string, unknown> = {}): Op => ({ colecao, op: "salvar", id, dados: { id, ...extra } });

describe("o que vai para o banco", () => {
  it("leads e histórico ficam de fora; regras entram como config", () => {
    expect(vaiProBanco("contratos")).toBe(true);
    expect(vaiProBanco("config")).toBe(true);
    expect(vaiProBanco("leads")).toBe(false);
    expect(vaiProBanco("logs")).toBe(false);
    expect(vaiProBanco("usuarios_do_supabase")).toBe(false);
    expect(COLECOES_BANCO).not.toContain("leads");
  });

  it("confere o pacote do navegador", () => {
    const ok = validarPacote({
      ops: [salvar("contratos", "ab12cd"), { colecao: "funil", op: "remover", id: "x1" }],
      atividades: [{ area: "Locação", texto: " ativou o contrato " }],
      quem: "Verônica",
    });
    expect(ok).toEqual({
      ops: [salvar("contratos", "ab12cd"), { colecao: "funil", op: "remover", id: "x1" }],
      atividades: [{ area: "Locação", texto: "ativou o contrato" }],
      quem: "Verônica",
    });
    // config grava as regras sem id dentro
    expect(validarPacote({ ops: [{ colecao: "config", op: "salvar", id: "regras", dados: { multaPadrao: 2 } }] })?.ops).toHaveLength(1);
  });

  it("recusa coleção estranha, lead, id sujo, id trocado e item gigante", () => {
    for (const ops of [
      [salvar("leads", "l1")],
      [salvar("registros_falsos", "a")],
      [salvar("contratos", "a b")],
      [salvar("contratos", "../x")],
      [{ colecao: "contratos", op: "salvar", id: "a1", dados: { id: "b2" } }],
      [{ colecao: "contratos", op: "salvar", id: "a1", dados: [] }],
      [{ colecao: "contratos", op: "apagar_tudo", id: "a1" }],
      [salvar("contratos", "a1", { obs: "x".repeat(500_000) })],
    ])
      expect(validarPacote({ ops })).toBeNull();
    expect(validarPacote(null)).toBeNull();
    expect(validarPacote({ ops: "tudo" })).toBeNull();
    expect(validarPacote({ ops: Array.from({ length: 3001 }, (_, i) => salvar("funil", `f${i}`)) })).toBeNull();
  });

  it("corta atividade vazia ou longa e o nome de quem fez", () => {
    const p = validarPacote({ ops: [], atividades: [{ area: "", texto: "x" }, { area: "A", texto: "y".repeat(900) }, "solto"], quem: "Q".repeat(300) });
    expect(p?.atividades).toEqual([{ area: "A", texto: "y".repeat(500) }]);
    expect(p?.quem).toHaveLength(120);
  });

  it("várias mudanças no mesmo item: vale a última", () => {
    const r = ultimaVersao([salvar("funil", "a", { v: 1 }), salvar("funil", "b"), { colecao: "funil", op: "remover", id: "a" }, salvar("funil", "a", { v: 3 })]);
    expect(r).toEqual([salvar("funil", "b"), salvar("funil", "a", { v: 3 })]);
  });
});

describe("do banco para o painel", () => {
  it("separa coleções, regras e histórico", () => {
    const { dados, regras } = montarDados(
      [
        { colecao: "contratos", id: "c1", dados: { id: "c1" } },
        { colecao: "contratos", id: "c2", dados: { id: "c2" } },
        { colecao: "config", id: "regras", dados: { multaPadrao: 10 } },
        { colecao: "leads", id: "l1", dados: { id: "l1" } },
      ],
      [
        { id: 7, em: "2026-11-30T12:00:00Z", origem: "painel", quem: "Igor", area: "Captação", texto: "captou" },
        { id: 8, em: "2026-11-30T12:01:00Z", origem: "ia", quem: "", area: "WhatsApp", texto: "respondeu o inquilino" },
      ],
    );
    expect(dados.contratos).toHaveLength(2);
    expect(dados.leads).toBeUndefined();
    expect(regras).toEqual({ multaPadrao: 10 });
    expect(dados.logs?.map((l) => [l.id, l.quem])).toEqual([
      ["at_7", "Igor"],
      ["at_8", "IA"],
    ]);
  });

  it("na primeira conexão sobe só o que não está no banco", () => {
    const ops = soNoNavegador(
      { contratos: [{ id: "c1" }, { id: "c9" }] as never, leads: [{ id: "l1" }] as never, funil: [{ id: "" }, { id: "x y" }] as never },
      { contratos: [{ id: "c1" }] as never },
    );
    expect(ops).toEqual([salvar("contratos", "c9")]);
  });

  it("na primeira conexão não sobe o que o perfil não grava (os modelos do jurídico travavam a fila do administrativo)", () => {
    const local = { modelos: [{ id: "m1" }] as never, contasPagar: [{ id: "k1" }] as never };
    const administrativo = (o: Op) => o.colecao !== "modelos";
    expect(soNoNavegador(local, {}, administrativo)).toEqual([salvar("contasPagar", "k1")]);
  });

  it("o aviso diz por que não gravou, em vez de sempre culpar a conexão", () => {
    expect(motivoDaFalha(401)).toContain("sessão acabou");
    expect(motivoDaFalha(403)).toContain("senha inicial");
    expect(motivoDaFalha(502)).toContain("não respondeu");
    expect(motivoDaFalha(null)).toContain("Sem internet");
  });

  it("separa o permitido do recusado, sem perder nenhum", () => {
    const ops = [salvar("modelos", "m1"), salvar("contasPagar", "k1"), { colecao: "lancamentos", op: "remover", id: "l1" } as Op];
    const r = separarPermitidas(ops, (o) => o.colecao !== "modelos");
    expect(r.vao.map((o) => o.id)).toEqual(["k1", "l1"]);
    expect(r.recusadas.map((o) => o.id)).toEqual(["m1"]);
  });
});

describe("depois da primeira carga, só o que mudou", () => {
  const agora = Date.parse("2026-11-30T18:00:00Z");
  it("aceita só marca recente e bem formada", () => {
    expect(lerDesde("2026-11-30T17:58:00.000Z", agora)).toBe("2026-11-30T17:58:00.000Z");
    expect(lerDesde(null, agora)).toBeNull();
    expect(lerDesde("ontem", agora)).toBeNull();
    expect(lerDesde("2026-10-01T00:00:00Z", agora)).toBeNull();
    expect(lerDesde("2026-12-01T00:00:00Z", agora)).toBeNull();
    expect(lerDesde(`2026-11-30T17:58:00Z${"0".repeat(50)}`, agora)).toBeNull();
  });

  it("troca no lugar, põe o novo no topo, tira o apagado e mantém o resto", () => {
    const local = {
      ...dadosVazios(),
      funil: [
        { id: "a", v: 1 },
        { id: "b", v: 1 },
        { id: "c", v: 1 },
      ],
      leads: [{ id: "l1" }],
    } as unknown as Dados;
    const { dados, regras } = aplicarMudancas(local, {
      registros: [
        { colecao: "funil", id: "b", dados: { id: "b", v: 2 } },
        { colecao: "funil", id: "n", dados: { id: "n", v: 1 } },
        { colecao: "config", id: "regras", dados: { multaPadrao: 5 } },
      ],
      removidos: [
        { colecao: "funil", id: "c" },
        { colecao: "funil", id: "n" },
        { colecao: "contratos", id: "x" },
      ],
      atividades: [],
    });
    // "n" foi apagado e recriado na mesma janela: fica
    expect(dados.funil).toEqual([
      { id: "n", v: 1 },
      { id: "a", v: 1 },
      { id: "b", v: 2 },
    ]);
    expect(dados.leads).toEqual([{ id: "l1" }]);
    expect(dados.contratos).toEqual([]);
    // coleção que não mudou continua a mesma, sem cópia
    expect(dados.eventos).toBe(local.eventos);
    expect(regras).toEqual({ multaPadrao: 5 });
  });

  it("o histórico que volta do banco não aparece duas vezes", () => {
    const local = {
      ...dadosVazios(),
      logs: [
        { id: "abc123", em: "", quem: "Igor", area: "Captação", texto: "captou" },
        { id: "at_1", em: "", quem: "IA", area: "WhatsApp", texto: "respondeu" },
      ],
    };
    const at = (id: number, texto: string) => ({ id, em: "2026-11-30T18:00:00Z", origem: "painel", quem: "Igor", area: "Captação", texto });
    const { dados } = aplicarMudancas(local, { registros: [], removidos: [], atividades: [at(2, "captou"), at(1, "respondeu")] });
    expect(dados.logs.map((l) => l.id)).toEqual(["at_2", "at_1"]);
  });
});

describe("gravar vários", () => {
  it("troca o que já existe pelo id e põe o novo no topo, sem duplicar", () => {
    const lista = [
      { id: "a", v: 1 },
      { id: "b", v: 1 },
    ];
    expect(
      juntarPorId(lista, [
        { id: "b", v: 2 },
        { id: "c", v: 1 },
      ]),
    ).toEqual([
      { id: "b", v: 2 },
      { id: "c", v: 1 },
      { id: "a", v: 1 },
    ]);
    expect(juntarPorId(lista, [])).toEqual(lista);
  });
});
