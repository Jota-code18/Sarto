import { describe, expect, it } from "vitest";
import { nomesDaFalta, textoDaFalta } from "./falta";

describe("o que falta para a ação", () => {
  it("junta só os nomes do que falta mesmo", () => {
    expect(textoDaFalta(["título", false, undefined, "", "preço"])).toBe("Falta: título, preço.");
    expect(nomesDaFalta(["título", false, null, "", "preço"])).toEqual(["título", "preço"]);
  });
  it("lista longa cita três e conta o resto", () => {
    expect(textoDaFalta(["a", "b", "c", "d"])).toBe("Falta: a, b, c, d.");
    expect(textoDaFalta(["a", "b", "c", "d", "e"])).toBe("Falta: a, b, c e mais 2.");
  });
  it("frase pronta vai como está e não procura campo", () => {
    expect(textoDaFalta("Salve o card antes.")).toBe("Salve o card antes.");
    expect(nomesDaFalta("Salve o card antes.")).toEqual([]);
  });
  it("sem nada a dizer, a ação segue", () => {
    for (const f of [undefined, null, false as const, "", [], [false as const, null]]) expect(textoDaFalta(f)).toBe("");
  });
});
