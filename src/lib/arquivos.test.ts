import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardar } from "./arquivos";

const MB = 1024 * 1024;
const pdf = (tamanho: number) => new Blob(["%PDF-1.4\n", new Uint8Array(tamanho - 9)], { type: "application/pdf" });
const ENVIO = "https://exemplo.supabase.co/storage/v1/object/upload/sign/documentos/contratos/a.pdf?token=t";
let pedidos: { metodo: string; url: string; corpo: unknown }[];
let respostas: Record<string, () => Response>;

beforeEach(() => {
  pedidos = [];
  respostas = {
    "POST /api/arquivos": () => Response.json({ chave: "nuvem:contratos/pequeno.pdf" }),
    "POST /api/arquivos/direto": () => Response.json({ chave: "nuvem:contratos/grande.pdf", envio: ENVIO }),
    [`PUT ${ENVIO}`]: () => Response.json({}),
    "PATCH /api/arquivos/direto": () => Response.json({ chave: "nuvem:contratos/grande.pdf" }),
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url, corpo: init.body });
    return respostas[`${metodo} ${url}`]?.() ?? new Response(null, { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());
const feitos = () => pedidos.map((p) => `${p.metodo} ${p.url}`);
const APAGOU = `DELETE /api/arquivos?k=${encodeURIComponent("nuvem:contratos/grande.pdf")}`;

describe("guardar arquivo na nuvem", () => {
  it("até 4 MB vai num pedido só, pelo servidor", async () => {
    expect(await guardar(pdf(4 * MB), "contrato")).toBe("nuvem:contratos/pequeno.pdf");
    expect(feitos()).toEqual(["POST /api/arquivos"]);
  });
  it("de 4 a 15 MB vai direto ao bucket e só vale depois de conferido", async () => {
    const b = pdf(15 * MB);
    expect(await guardar(b, "contrato")).toBe("nuvem:contratos/grande.pdf");
    expect(feitos()).toEqual(["POST /api/arquivos/direto", `PUT ${ENVIO}`, "PATCH /api/arquivos/direto"]);
    expect(JSON.parse(pedidos[0].corpo as string)).toEqual({ pasta: "contrato", tipo: "pdf", tamanho: 15 * MB });
    expect(pedidos[1].corpo).toBe(b);
  });
  it("acima de 15 MB nem sai do aparelho", async () => {
    await expect(guardar(pdf(15 * MB + 1), "contrato")).rejects.toThrow("Arquivo acima de 15 MB");
    expect(feitos()).toEqual([]);
  });
  it("conteúdo que não é do painel não pede endereço", async () => {
    await expect(guardar(new Blob([new Uint8Array(5 * MB)]), "contrato")).rejects.toThrow("não é PDF");
    expect(feitos()).toEqual([]);
  });
  it("envio que cai no meio avisa em português e não deixa sobra", async () => {
    respostas[`PUT ${ENVIO}`] = () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(guardar(pdf(5 * MB), "contrato")).rejects.toThrow("Não consegui guardar o arquivo. Tente de novo.");
    expect(feitos().at(-1)).toBe(APAGOU);
  });
  it("recusado na conferência: mostra o motivo do servidor e apaga", async () => {
    respostas["PATCH /api/arquivos/direto"] = () => Response.json({ erro: "O conteúdo não é PDF, imagem nem .docx" }, { status: 415 });
    await expect(guardar(pdf(5 * MB), "contrato")).rejects.toThrow("O conteúdo não é PDF");
    expect(feitos().at(-1)).toBe(APAGOU);
  });
});
