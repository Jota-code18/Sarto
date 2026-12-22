import { expect, it } from "vitest";
import { hojeNoBrasil } from "./datas";

it("o dia do servidor é o do Brasil, não o do relógio em UTC", () => {
  expect(hojeNoBrasil(new Date("2026-12-23T02:59:00Z"))).toBe("2026-12-22");
  expect(hojeNoBrasil(new Date("2026-12-23T03:00:00Z"))).toBe("2026-12-23");
  expect(hojeNoBrasil(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31");
});
