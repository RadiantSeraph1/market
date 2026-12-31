import { expect, test } from "vitest";
import { ghs } from "../app/money.ts";
import { normalizeCode } from "../server/live/code.ts";

test.each([["d7", "D07"], ["D 07", "D07"], ["d-07", "D07"], ["D007", "D07"], [" d.7 ", "D07"], ["D100", "D100"], ["ab12", "AB12"], ["D0", "D00"]])("%s is read as %s", (typed, code) => {
  expect(normalizeCode(typed)).toBe(code);
});
test.each(["", "7", "D", "D1234", "ABC1", "D07; drop table", "../x", "Ɛ7"])("%s is not a code", (typed) => {
  expect(normalizeCode(typed)).toBeNull();
});
test("money is exact", () => {
  expect([5, 100, 10199, 123456789].map(ghs)).toEqual(["GHS 0.05", "GHS 1.00", "GHS 101.99", "GHS 1,234,567.89"]);
});
