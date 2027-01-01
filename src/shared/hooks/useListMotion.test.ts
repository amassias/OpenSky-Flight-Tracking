import { describe, expect, it } from "vitest";
import { rowMoves } from "./useListMotion";

const places = (...ids: string[]) => ids.map((id, index) => ({ id, top: index * 60 }));
const before = (...ids: string[]) => new Map(places(...ids).map(({ id, top }) => [id, top]));

describe("rowMoves", () => {
  it("slides the rows that changed place and leaves the others", () => {
    expect(rowMoves(before("a", "b", "c"), places("b", "a", "c"))).toEqual([{ kind: "slide", from: 60 }, { kind: "slide", from: -60 }, null]);
  });
  it("lets a new row appear among the ones that stay", () => {
    expect(rowMoves(before("a", "b"), places("a", "x", "b"))).toEqual([null, { kind: "appear", delay: 0 }, { kind: "slide", from: -60 }]);
  });
  it("brings another list in as a cascade", () => {
    expect(rowMoves(before("a", "b"), places("x", "y"))).toEqual([{ kind: "appear", delay: 0 }, { kind: "appear", delay: 22 }]);
    expect(rowMoves(new Map(), [])).toEqual([]);
  });
  it("shortens a long journey", () => {
    expect(rowMoves(new Map([["a", 0], ["b", 900]]), places("a", "b"))[1]).toEqual({ kind: "slide", from: 140 });
  });
});
