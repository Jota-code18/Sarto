import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hmacConfere } from "./clicksign";

describe("webhook do ClickSign", () => {
  const segredo = "segredo-de-teste-0000000000";
  const corpo = JSON.stringify({ event: { name: "auto_close" }, document: { key: "abc" } });
  const assinatura = `sha256=${createHmac("sha256", segredo).update(corpo).digest("hex")}`;

  it("aceita só o corpo assinado com o segredo do webhook", () => {
    expect(hmacConfere(segredo, corpo, assinatura)).toBe(true);
    expect(hmacConfere(segredo, corpo, assinatura.replace("sha256=", ""))).toBe(true);
  });
  it("recusa corpo mudado, segredo errado, cabeçalho ausente ou torto", () => {
    expect(hmacConfere(segredo, `${corpo} `, assinatura)).toBe(false);
    expect(hmacConfere("outro-segredo-000000000000", corpo, assinatura)).toBe(false);
    expect(hmacConfere(segredo, corpo, null)).toBe(false);
    expect(hmacConfere(segredo, corpo, "sha256=abc")).toBe(false);
    expect(hmacConfere("", corpo, assinatura)).toBe(false);
  });
});
