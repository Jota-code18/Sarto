import { describe, expect, it } from "vitest";
import { formatarLinha, lerConta, lerLinha } from "./boleto";

const REF = "2026-12-22";
/** Exemplos públicos de documentação: não são contas de ninguém */
const BANCO = "23793.38128 60007.827136 95000.063305 9 75520000370000";
const CONSUMO = "846700000017 435900240209 024050002435 842210108119";
const lida = (t: string, ref = REF) => {
  const l = lerLinha(t, ref);
  if (!l.ok) throw new Error(l.erro);
  return l.lida;
};

/** Monta uma linha de 48 com os dígitos certos, por um caminho separado do código testado */
function consumo(segmento: string, idValor: "6" | "7" | "8" | "9", centavos: number, livre = "0".repeat(29)) {
  const dv = (t: string) => {
    const n = [...t].reverse().map(Number);
    if (idValor === "6" || idValor === "7") {
      const s = n.map((d, i) => (i % 2 === 0 ? String(d * 2) : String(d))).join("");
      const soma = [...s].reduce((a, x) => a + Number(x), 0);
      return soma % 10 === 0 ? 0 : 10 - (soma % 10);
    }
    const r = n.reduce((a, d, i) => a + d * ((i % 8) + 2), 0) % 11;
    return r === 0 || r === 1 ? 0 : r === 10 ? 1 : 11 - r;
  };
  const corpo = String(centavos).padStart(11, "0") + livre;
  const barra = `8${segmento}${idValor}${dv(`8${segmento}${idValor}${corpo}`)}${corpo}`;
  return { barra, linha: [0, 11, 22, 33].map((i) => barra.slice(i, i + 11) + dv(barra.slice(i, i + 11))).join("") };
}

describe("linha digitável do boleto de banco", () => {
  it("lê valor e vencimento, com pontos e espaços", () => {
    expect(lida(BANCO, "2018-06-01")).toEqual({ linha: BANCO.replace(/\D/g, ""), valor: 3700, vencimento: "2018-06-11" });
  });
  it("o vencimento recomeçou a contagem em 22/02/2025: vale a data mais perto de hoje", () => {
    // fator 1000: 03/07/2000 pela contagem antiga, 22/02/2025 pela nova
    const semDv = (f: string) => {
      for (let d = 1; d <= 9; d++) {
        const l = lerLinha(`23793381286000782713695000063305${d}${f}0000370000`, REF);
        if (l.ok) return l.lida.vencimento;
      }
      return "nenhum";
    };
    expect(semDv("1000")).toBe("2025-02-22");
    expect(semDv("1677")).toBe("2026-12-31");
    expect(semDv("9999")).toBe("2025-02-21");
    expect(semDv("0000")).toBeUndefined();
  });
  it("lê o código de barras de 44 números e devolve a linha", () => {
    const l = BANCO.replace(/\D/g, "");
    const barra = l.slice(0, 4) + l.slice(32) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
    expect(barra).toHaveLength(44);
    expect(lida(barra, "2018-06-01").linha).toBe(l);
  });
  it("número trocado em qualquer parte vira aviso, nunca valor errado", () => {
    const l = BANCO.replace(/\D/g, "");
    for (let i = 0; i < l.length; i++) {
      const errada = l.slice(0, i) + ((Number(l[i]) + 1) % 10) + l.slice(i + 1);
      expect(lerLinha(errada, REF).ok, `posição ${i}`).toBe(false);
    }
  });
});

describe("conta de consumo e imposto", () => {
  it("lê o exemplo publicado, sem vencimento", () => {
    expect(lida(CONSUMO)).toEqual({ linha: CONSUMO.replace(/\D/g, ""), valor: 143.59 });
  });
  it.each([
    ["1", "iptu"],
    ["2", "agua"],
    ["3", "energia"],
  ])("segmento %s é %s, com dígito por módulo 10 e 11", (seg, conta) => {
    for (const id of ["6", "8"] as const) {
      const c = consumo(seg, id, 18742, "12345678901234567890123456789");
      expect(lida(c.linha)).toEqual({ linha: c.linha, valor: 187.42, conta });
      expect(lida(c.barra).linha).toBe(c.linha);
    }
  });
  it("quantidade de moeda não é valor a pagar", () => {
    expect(lida(consumo("3", "7", 18742).linha).valor).toBeUndefined();
    expect(lida(consumo("3", "9", 18742).linha).valor).toBeUndefined();
  });
  it("número trocado vira aviso", () => {
    const { linha } = consumo("2", "8", 9900, "11122233344455566677788899900");
    let passaram = 0;
    for (let i = 1; i < linha.length; i++) if (lerLinha(linha.slice(0, i) + ((Number(linha[i]) + 1) % 10) + linha.slice(i + 1), REF).ok) passaram++;
    expect(passaram).toBe(0);
  });
  it("tamanho errado diz quantos números há", () => {
    expect(lerLinha("8467 0000", REF)).toEqual({ ok: false, erro: "A linha digitável tem 47 ou 48 números; aqui há 8." });
    expect(lerLinha("", REF).ok).toBe(false);
  });
});

describe("texto do PDF", () => {
  it("acha a linha no meio de outros números e completa o vencimento da conta de luz", () => {
    const { linha } = consumo("3", "8", 21055, "00099988877766655544433322211");
    const t = `Unidade consumidora 10012345678 Vencimento 15/01/2027 Total a pagar R$ 210,55 ${formatarLinha(linha)} 0001`;
    expect(lerConta(t, REF)).toEqual({ linha, valor: 210.55, vencimento: "2027-01-15", conta: "energia" });
  });
  it("sem linha legível, aproveita o vencimento e o total escritos", () => {
    expect(lerConta("Vencimento: 05/01/2027 Total da fatura R$ 1.234,56", REF)).toEqual({ valor: 1234.56, vencimento: "2027-01-05" });
    expect(lerConta("nada aqui", REF)).toEqual({});
  });
  it("mostra a linha do jeito impresso", () => {
    expect(formatarLinha(BANCO.replace(/\D/g, ""))).toBe(BANCO);
    expect(formatarLinha(CONSUMO)).toBe("84670000001-7 43590024020-9 02405000243-5 84221010811-9");
    expect(formatarLinha("123")).toBe("123");
  });
});

describe("dígito geral e texto do PDF", () => {
  it("o dígito geral do código de barras também é conferido", () => {
    const { barra } = consumo("3", "6", 14359);
    expect(lida(barra).valor).toBe(143.59);
    const trocada = barra.slice(0, 3) + ((Number(barra[3]) + 1) % 10) + barra.slice(4);
    expect(lerLinha(trocada, REF).ok).toBe(false);
  });
  it("48 números que não começam com 8 não são conta de consumo", () => {
    const l = lerLinha("0".repeat(48), REF);
    expect(l.ok).toBe(false);
    if (!l.ok) expect(l.erro).toContain("trocado");
  });
  it("sem linha no PDF, usa o vencimento e o total escritos nele", () => {
    expect(lerConta("Vencimento 28/12/2026 Total a pagar R$ 1.234,56", REF)).toEqual({ vencimento: "2026-12-28", valor: 1234.56 });
    expect(lerConta("Venc. 28/12/2026 Total  da  fatura: 96,40", REF)).toEqual({ vencimento: "2026-12-28", valor: 96.4 });
    expect(lerConta("Total a pagar 1.234.567,89", REF)).toEqual({ valor: 1234567.89 });
  });
});
