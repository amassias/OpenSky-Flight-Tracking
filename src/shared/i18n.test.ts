import { afterEach, describe, expect, it } from "vitest";
import { getLanguage, languageTables, setLanguage, translate } from "./i18n";

afterEach(() => { setLanguage("en"); window.localStorage.clear(); });

describe("i18n", () => {
  it("defines every English key in French, with the same placeholders", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [key, english] of Object.entries(languageTables.en)) {
      const french = languageTables.fr[key as keyof typeof languageTables.en];
      expect(french, key).toBeTruthy();
      expect(placeholders(french), key).toBe(placeholders(english));
    }
  });

  it("interpolates, switches language, remembers it and sets the document language", () => {
    expect(translate("toolbar.deletePreset", { name: "A380" })).toBe("Delete preset A380");
    setLanguage("fr");
    expect(getLanguage()).toBe("fr");
    expect(translate("traffic.alerts")).toBe("Alertes");
    expect(window.localStorage.getItem("skytrace-language")).toBe("fr");
    expect(document.documentElement.lang).toBe("fr");
  });
});
