import { describe, expect, it } from "vitest";
import { comDocsNoCard, lugarNoFunil, porLugar } from "./docsNoChecklist";
import { aceitarComRessalva, documentosExigidos, novoDocumento, paraPedir, type Partes, resumoDocumentos, semRessalva, situacaoDocumentos } from "./documentos";
import type { Documento } from "./tipos";

// pessoas inventadas
const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const p: Partes = {
  contratacaoId: "c1",
  imovel: "Casa teste",
  proprietario: { ...pessoa("Dono"), pix: "" } as Partes["proprietario"],
  inquilino: pessoa("Lia"),
  docsSelecao: { feita: f },
};
const anexar = (id: string, validade?: string): Documento => {
  const item = documentosExigidos(p).find((i) => i.id === id);
  if (!item) throw new Error(`sem o item ${id}`);
  return novoDocumento(item, p, { chave: `nuvem:documentos/${id}.pdf`, nome: `${id}.pdf`, ...f }, id, validade);
};
const comRessalva = (d: Documento, em = "2026-12-05T10:00:00.000Z") => aceitarComRessalva(d, " Conta de 4 meses atrás ", { por: "Gabi", em }) as Documento;
const ver = (docs: Documento[], id: string, ref = "2026-12-10") => situacaoDocumentos(p, docs, ref).find((x) => x.item.id === id);
const RESIDENCIA = "inquilino:residencia";

describe("documento aceito com ressalva", () => {
  it("sem motivo escrito não aceita", () => {
    expect(aceitarComRessalva(anexar(RESIDENCIA), "   ", f)).toBeNull();
  });
  it("conta como entregue, e o motivo, quem aceitou e quando continuam à vista", () => {
    const d = comRessalva(anexar(RESIDENCIA));
    expect(ver([d], RESIDENCIA)).toMatchObject({ estado: "ok", ressalva: { motivo: "Conta de 4 meses atrás", por: "Gabi", em: "2026-12-05T10:00:00.000Z" } });
    const r = resumoDocumentos(situacaoDocumentos(p, [d], "2026-12-10"));
    const sem = resumoDocumentos(situacaoDocumentos(p, [semRessalva(d)], "2026-12-10"));
    expect(r.ressalvas).toBe(1);
    expect(sem.ressalvas).toBe(0);
    expect(r.faltam).toBe(sem.faltam);
  });
  it("vencido e aceito depois não trava nem é pedido de novo ao cliente", () => {
    const vencido = anexar(RESIDENCIA, "2026-12-03");
    expect(ver([vencido], RESIDENCIA)?.estado).toBe("vencido");
    expect(ver([comRessalva(vencido)], RESIDENCIA)).toMatchObject({ estado: "ok", ressalva: { por: "Gabi" } });
    const nome = ver([vencido], RESIDENCIA)?.item.nome ?? "";
    expect(paraPedir("inquilino", p, [vencido], "2026-12-10").itens).toContain(nome);
    expect(paraPedir("inquilino", p, [comRessalva(vencido)], "2026-12-10").itens).not.toContain(nome);
  });
  it("a ressalva de antes do vencimento não cobre o vencimento", () => {
    const d = comRessalva(anexar(RESIDENCIA, "2026-12-08"));
    expect(ver([d], RESIDENCIA, "2026-12-07")?.estado).toBe("ok");
    const depois = ver([d], RESIDENCIA, "2026-12-09");
    expect(depois?.estado).toBe("vencido");
    expect(depois?.ressalva).toBeUndefined();
    // aceito às 22h30 do dia do vencimento, que em UTC já é o dia seguinte
    expect(ver([comRessalva(anexar(RESIDENCIA, "2026-12-05"), "2026-12-06T01:30:00.000Z")], RESIDENCIA)?.estado).toBe("vencido");
    // aceito no próprio dia do vencimento, quando ainda valia: também não cobre
    expect(ver([comRessalva(anexar(RESIDENCIA, "2026-12-05"))], RESIDENCIA)?.estado).toBe("vencido");
  });
  it("resolvida, some só a ressalva", () => {
    const d = anexar(RESIDENCIA);
    expect(semRessalva(comRessalva(d))).toEqual(d);
  });
  it("completa o item do checklist, que diz quantos entraram com ressalva", () => {
    const docs = documentosExigidos(p)
      .filter((i) => !i.dado && i.dono === "inquilino")
      .map((i) => anexar(i.id));
    const lugares = porLugar(situacaoDocumentos(p, [comRessalva(docs[0]), ...docs.slice(1)], "2026-12-10"), lugarNoFunil);
    const onde = lugarNoFunil(documentosExigidos(p).find((i) => i.id === docs[0].id) as never) ?? "";
    expect(lugares.lugares[onde]).toMatchObject({ completos: true, ressalvas: 1 });
    expect(comDocsNoCard({}, lugares, { docsSelecao: p.docsSelecao, proprietario: p.proprietario }, "2026-12-10").marcados).toContain(onde);
  });
});
