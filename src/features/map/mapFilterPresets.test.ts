import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "./mapFilters";
import { BUILT_IN_PRESETS, MAX_SAVED_PRESETS, removePreset, sameFilters, savePreset } from "./mapFilterPresets";

describe("filter presets", () => {
  it("saves under a trimmed name, replaces the same name and ignores empty names", () => {
    let saved = savePreset([], "  Low  ", { ...NO_FILTERS, maxAltitudeFt: 5000 });
    saved = savePreset(saved, "low", { ...NO_FILTERS, maxAltitudeFt: 8000 });
    expect(saved).toHaveLength(1);
    expect(saved[0].filters.maxAltitudeFt).toBe(8000);
    expect(savePreset(saved, "   ", NO_FILTERS)).toHaveLength(1);
  });

  it("keeps only the newest presets and removes by id", () => {
    let saved = [] as ReturnType<typeof savePreset>;
    for (let index = 0; index < MAX_SAVED_PRESETS + 2; index += 1) saved = savePreset(saved, `p${index}`, NO_FILTERS);
    expect(saved).toHaveLength(MAX_SAVED_PRESETS);
    expect(saved[0].name).toBe("p2");
    expect(removePreset(saved, saved[0].id)).toHaveLength(MAX_SAVED_PRESETS - 1);
  });

  it("compares filters ignoring query case and spacing, and ships distinct built-ins", () => {
    expect(sameFilters({ ...NO_FILTERS, query: " A388 " }, BUILT_IN_PRESETS[0].filters)).toBe(true);
    expect(sameFilters(NO_FILTERS, BUILT_IN_PRESETS[2].filters)).toBe(false);
    expect(new Set(BUILT_IN_PRESETS.map((preset) => preset.id)).size).toBe(BUILT_IN_PRESETS.length);
  });
});
