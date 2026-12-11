import { describe, expect, test } from "vitest";
import { adminBrandName, applyAdminBranding, applyBranding, cleanBrandText, cleanBranding, DEFAULT_BRANDING, pageOverride, pickText } from "./branding";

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
