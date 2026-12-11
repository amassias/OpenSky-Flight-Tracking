import { afterEach, describe, expect, it } from "vitest";
import { en, ensureLanguage, getLanguage, setLanguage, translate } from "./i18n";
import fr from "./i18n.fr";

afterEach(() => { setLanguage("en"); window.localStorage.clear(); });

describe("i18n", () => {
  it("defines every English key in French, with the same placeholders", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [key, english] of Object.entries(en)) {
      const french = fr[key as keyof typeof en];
      expect(french, key).toBeTruthy();
      expect(placeholders(french), key).toBe(placeholders(english));
    }
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });

  it("interpolates, switches language once its table has loaded, remembers it and sets the document language", async () => {
    expect(translate("toolbar.deletePreset", { name: "A380" })).toBe("Delete preset A380");
    setLanguage("fr");
    await ensureLanguage("fr");
    expect(getLanguage()).toBe("fr");
    expect(translate("traffic.alerts")).toBe("Alertes");
    expect(window.localStorage.getItem("skytrace-language")).toBe("fr");
    expect(document.documentElement.lang).toBe("fr");
  });

  it("falls back to English while a table is still loading", () => {
    expect(translate("traffic.alerts", undefined, "fr")).toMatch(/Alert/);
  });
});
