import { describe, expect, test } from "vitest";
import {
  adminBrandName,
  applyAdminBranding,
  applyBranding,
  auditText,
  BRAND_LIMITS,
  cleanBrandText,
  cleanBranding,
  DEFAULT_BRANDING,
  pageOverride,
  pickText,
} from "./branding";

const dict = () => ({ common: { brand: "Old", ok: "OK" }, meta: { tagline: "Tag", description: "Desc", promotions: { title: "Promo" } } });
const logo = "brand-logo-0123456789abcdef.webp";

describe("cleaning", () => {
  test("returns the defaults for nothing or rubbish", () => {
    for (const bad of [undefined, null, 7, "x", []]) expect(cleanBranding(bad)).toEqual(DEFAULT_BRANDING);
  });

  test("trims, cuts to length, drops blanks, unknown languages and unknown pages", () => {
    const t = cleanBrandText({
      name: { th: `  ${"ก".repeat(50)}  `, en: "   ", fr: "Nom" },
      pages: { promotions: { title: { th: "โปร" }, description: { th: "" } }, lotto: { title: { th: "x" } }, wallet: {} },
      hideName: 1,
    });
    expect(t.name).toEqual({ th: "ก".repeat(40) });
    expect(t.pages).toEqual({ promotions: { title: { th: "โปร" } } });
    expect(t.hideName).toBe(true);
  });

  test("text cleaning carries no image names", () => {
    expect(cleanBrandText({ logo })).not.toHaveProperty("logo");
  });

  test("keeps only brand image names", () => {
    const b = cleanBranding({ logo, adminLogo: "slip-1.webp", icon: "../brand-x.webp", share: "brand-share-ab.png" });
    expect([b.logo, b.adminLogo, b.icon, b.share]).toEqual([logo, null, null, "brand-share-ab.png"]);
  });

  test("keeps brand pictures on the CDN, and nothing else from there", () => {
    const cdn = "https://res.cloudinary.com/demo/image/upload/v1712345678/pussymobi/brand-logo-0123456789abcdef.webp";
    const slip = "https://res.cloudinary.com/demo/image/upload/v1712345678/pussymobi/slip-0123456789abcdef.webp";
    const b = cleanBranding({ logo: cdn, icon: slip, share: "https://evil.example/brand-share.png" });
    expect([b.logo, b.icon, b.share]).toEqual([cdn, null, null]);
  });
});

describe("fallback order", () => {
  const b = cleanBranding({
    name: { th: "ใหม่", en: "New" },
    description: { th: "คำอธิบาย" },
    adminName: { th: "ทีมงาน" },
    pages: { promotions: { title: { th: "แทงเลย" } } },
  });

  test("language, then Thai, then nothing", () => {
    expect(pickText(b.name, "en")).toBe("New");
    expect(pickText(b.name, "lo")).toBe("ใหม่");
    expect(pickText(b.tagline, "lo")).toBeUndefined();
  });

  test("lays name, tagline and description over the dictionary without touching it", () => {
    const original = dict();
    const t = applyBranding(original, b, "en");
    expect([t.common.brand, t.meta.tagline, t.meta.description]).toEqual(["New", "Tag", "คำอธิบาย"]);
    expect(t.meta.promotions.title).toBe("Promo");
    expect(original).toEqual(dict());
  });

  test("an empty configuration changes nothing", () => {
    expect(applyBranding(dict(), DEFAULT_BRANDING, "th")).toEqual(dict());
    expect(applyAdminBranding(dict(), DEFAULT_BRANDING, "th")).toEqual(dict());
  });

  test("the back office name wins over the site name, in any language", () => {
    expect(adminBrandName(b, "en")).toBe("ทีมงาน");
    expect(adminBrandName({ ...b, adminName: {} }, "en")).toBe("New");
    expect(applyAdminBranding(dict(), b, "en").common.brand).toBe("ทีมงาน");
  });

  test("page text only where it was written", () => {
    expect(pageOverride(b, "promotions", "my")).toEqual({ title: "แทงเลย" });
    expect(pageOverride(b, "wallet", "th")).toEqual({});
  });
});

describe("the home page's text (shown at the foot of the member site's home page)", () => {
  test("keeps its paragraphs and headings: Windows line ends become plain ones, a run of blank lines one blank line, and lines lose their outer spaces", () => {
    const t = cleanBrandText({ homeText: { th: "  ย่อหน้าแรก  \r\n\r\n\r\n\r\n## หัวข้อ \r\n  ย่อหน้าสอง\u0007  \n\n\n", en: " \n \n " } });
    expect(t.homeText).toEqual({ th: "ย่อหน้าแรก\n\n## หัวข้อ\nย่อหน้าสอง" });
  });

  test("is cut to its length; its title is cleaned like the other one-line fields", () => {
    const t = cleanBrandText({
      homeText: { en: "a".repeat(BRAND_LIMITS.homeText + 50) },
      homeTitle: { th: `  ${"ก".repeat(BRAND_LIMITS.homeTitle + 10)}  `, en: "   " },
    });
    expect(t.homeText.en).toHaveLength(BRAND_LIMITS.homeText);
    expect(t.homeTitle).toEqual({ th: "ก".repeat(BRAND_LIMITS.homeTitle) });
  });

  test("is empty until staff write it, so the site shows its own", () => {
    expect([DEFAULT_BRANDING.homeTitle, DEFAULT_BRANDING.homeText]).toEqual([{}, {}]);
    expect(cleanBrandText({}).homeText).toEqual({});
  });

  test("goes into the audit trail by its beginning only, other values as they are", () => {
    const long = "ข".repeat(1000);
    expect(auditText(long)).toBe(`${"ข".repeat(300)}… (1000)`);
    expect(auditText("สั้น")).toBe("สั้น");
    expect(auditText(5)).toBe(5);
    expect(auditText(null)).toBeNull();
  });
});
