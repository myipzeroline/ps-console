import { describe, expect, test } from "vitest";
import { DEFAULT_THEME, isThemeId, THEME_GROUPS, THEMES, themeColors } from "./themes";

describe("the member site's colour themes", () => {
  test("ruby velvet, the house look, comes first and is the default; then the casino colours, then sport, casino, slots and Thai", () => {
    expect(THEMES.map((t) => t.id)).toEqual([
      "ruby", "royal", "emerald", "sapphire", "onyx",
      "arena", "vegas", "ocean", "cyber", "temple",
      "classic", "champagne", "royalgold", "antique", "modern",
      "yellow", "pink", "lime", "blue", "gray",
    ]);
    expect(DEFAULT_THEME).toBe("ruby");
  });

  test("the picker shows them in four groups of five: classic casino; sport, casino, slots and Thai; black and gold; vivid colours", () => {
    expect(THEME_GROUPS).toEqual(["casino", "games", "blackgold", "vivid"]);
    for (const g of THEME_GROUPS) expect(THEMES.filter((t) => t.group === g)).toHaveLength(5);
  });

  test("a theme from the old lottery site is not a theme any more", () => {
    expect(isThemeId("onyx")).toBe(true);
    expect(isThemeId("sunset")).toBe(false);
    expect(isThemeId(undefined)).toBe(false);
  });

  test("the house look previews with exactly the member site's own colours", () => {
    const c = themeColors("ruby");
    expect(c.velvet950).toBe("oklch(0.145 0.028 18)");
    expect(c.velvet900).toBe("oklch(0.185 0.034 18)");
    expect(c.ruby500).toBe("oklch(0.57 0.2 21)");
    expect(c.ruby800).toBe("oklch(0.33 0.12 18)");
    expect(c.mist).toBe("oklch(0.8 0.025 40)");
  });

  test("another theme moves the hues and chroma the way the member site's stylesheet does", () => {
    const c = themeColors("royal");
    expect(c.velvet950).toBe("oklch(0.145 0.0308 318)");
    expect(c.ruby500).toBe("oklch(0.57 0.19 333)");
    expect(themeColors("onyx").velvet950).toBe("oklch(0.145 0.0084 60)");
  });

  test("the new themes keep their buttons inside what a screen can show (turquoise needs the lightest touch)", () => {
    expect(themeColors("ocean").ruby500).toBe("oklch(0.57 0.09 199)");
    expect(themeColors("temple").ruby500).toBe("oklch(0.57 0.17 41)");
    expect(themeColors("vegas").ruby500).toBe("oklch(0.57 0.2 355)");
  });

  test("the house gold never moves; a black-and-gold theme brings its own black and its own gold", () => {
    expect(themeColors("ruby").gold400).toBe("oklch(0.84 0.135 86)");
    expect(themeColors("ocean").gold400).toBe("oklch(0.84 0.135 86)");
    const modern = themeColors("modern");
    expect(modern.velvet950).toBe("oklch(0.195 0.0112 261)");
    expect(modern.gold400).toBe("oklch(0.805 0.0864 86)");
  });

  test("yellow and lime main buttons are light with dark lettering; the others keep cream lettering on their actions colour", () => {
    const yellow = themeColors("yellow");
    expect(yellow.ctaTop).toBe("oklch(0.905 0.17 98)");
    expect(yellow.ctaInk).toBe("oklch(0.25 0.05 70)");
    const pink = themeColors("pink");
    expect(pink.ctaTop).toBe(pink.ruby500);
    expect(pink.ctaInk).toBe("oklch(0.96 0.012 80)");
  });
});
