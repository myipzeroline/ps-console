import { describe, expect, test } from "vitest";
import {
  DEFAULT_LOGIN_POPUP,
  POPUP_SLIDES_MAX,
  SLIDE_ID,
  cleanSlideFields,
  hasContent,
  liveSlides,
  newSlideId,
  popupHref,
  popupStamp,
  readLoginPopup,
  slideWords,
  type PopupSlide,
} from "./login-popup";

const slide = (over: Partial<PopupSlide> = {}): PopupSlide => ({
  id: "a1",
  image: "popup-0123456789abcdef.webp",
  width: 1080,
  height: 1350,
  title: "โปรปีใหม่",
  body: "ฝากวันนี้รับโบนัส 20%",
  cta: "ฝากเลย",
  href: "/wallet#deposit",
  i18n: {},
  on: true,
  ...over,
});

describe("where an announcement's button may lead", () => {
  test("a path on the member site or an https address; empty means no button", () => {
    expect(popupHref("/promotions")).toBe("/promotions");
    expect(popupHref(" /wallet#deposit ")).toBe("/wallet#deposit");
    expect(popupHref("https://line.me/R/ti/p/@pussykh")).toBe("https://line.me/R/ti/p/@pussykh");
    expect(popupHref("")).toBe("");
    expect(popupHref(undefined)).toBe("");
  });

  test("refuses other sites in disguise, other schemes and spaces", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "http://example.com", "javascript:alert(1)", "promotions", "/pro motions", `/${"a".repeat(255)}`]) {
      expect(popupHref(bad)).toBeNull();
    }
  });
});

describe("an announcement from the back-office form", () => {
  test("tidies the words: one-line title and button, a few lines of message", () => {
    const r = cleanSlideFields({ title: "  โปร\nปีใหม่ ", body: " บรรทัดแรก  \r\n\r\n\r\n  บรรทัด   สอง ", cta: " ฝาก  เลย ", href: "/promotions", on: false });
    expect(r).toEqual({ ok: true, fields: { title: "โปร ปีใหม่", body: "บรรทัดแรก\n\nบรรทัด สอง", cta: "ฝาก เลย", href: "/promotions", i18n: {}, on: false } });
  });

  test("cuts words to their limits and keeps only the translations given", () => {
    const r = cleanSlideFields({ title: "ก".repeat(100), body: "ข".repeat(500), cta: "ค".repeat(40), i18n: { en: { title: " New year ", body: "" }, lo: { cta: "  " }, xx: { title: "no" } } });
    expect(r.ok && r.fields).toEqual({ title: "ก".repeat(80), body: "ข".repeat(400), cta: "ค".repeat(30), href: "", i18n: { en: { title: "New year" } }, on: true });
  });

  test("refuses a link it can't trust", () => {
    expect(cleanSlideFields({ title: "x", href: "//evil.example" })).toEqual({ ok: false, error: "href" });
  });

  test("needs a picture or Thai words to show", () => {
    expect(hasContent(slide({ title: "", body: "" }))).toBe(true);
    expect(hasContent(slide({ image: null, body: "" }))).toBe(true);
    expect(hasContent(slide({ image: null, title: "", body: "", i18n: { en: { title: "Only English" } } }))).toBe(false);
  });

  test("new keys are short, lowercase and fit the stored format", () => {
    const ids = new Set(Array.from({ length: 50 }, () => newSlideId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(SLIDE_ID);
  });
});

describe("the stored popup", () => {
  test("nothing stored yet: on, with no announcements", () => {
    expect(readLoginPopup(undefined)).toEqual(DEFAULT_LOGIN_POPUP);
    expect(readLoginPopup("broken")).toEqual(DEFAULT_LOGIN_POPUP);
  });

  test("keeps good announcements as they are", () => {
    const stored = { enabled: false, slides: [slide(), slide({ id: "b2", image: null, width: 0, height: 0, i18n: { en: { title: "New year deal" } } })] };
    expect(readLoginPopup(stored)).toEqual(stored);
  });

  test("leaves out broken or repeated announcements, drops a bad link, keeps at most five", () => {
    const stored = {
      slides: [slide({ href: "javascript:alert(1)" }), slide(), { id: "BAD!" }, "x", ...Array.from({ length: 8 }, (_, i) => slide({ id: `n${i}` }))],
    };
    const p = readLoginPopup(stored);
    expect(p.slides.map((s) => s.id)).toEqual(["a1", "n0", "n1", "n2", "n3"]);
    expect(p.slides).toHaveLength(POPUP_SLIDES_MAX);
    expect(p.slides[0].href).toBe("");
  });

  test("a picture's size is kept only with a picture", () => {
    const p = readLoginPopup({ slides: [slide({ image: null }), slide({ id: "b", width: -3, height: Number.NaN })] });
    expect(p.slides.map((s) => [s.width, s.height])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
});

describe("what members see", () => {
  test("nothing while the popup is off; otherwise the announcements switched on that have something to show", () => {
    const slides = [slide({ id: "a" }), slide({ id: "b", on: false }), slide({ id: "c", image: null, title: "", body: "" }), slide({ id: "d", image: null })];
    expect(liveSlides({ enabled: false, slides })).toEqual([]);
    expect(liveSlides({ enabled: true, slides }).map((s) => s.id)).toEqual(["a", "d"]);
  });

  test("words in the member's language, the Thai where a translation is missing", () => {
    const s = slide({ i18n: { en: { title: "New year deal", cta: "Deposit now" }, km: { body: "សួស្តី" } } });
    expect(slideWords(s, "th")).toEqual({ title: "โปรปีใหม่", body: "ฝากวันนี้รับโบนัส 20%", cta: "ฝากเลย" });
    expect(slideWords(s, "en")).toEqual({ title: "New year deal", body: "ฝากวันนี้รับโบนัส 20%", cta: "Deposit now" });
    expect(slideWords(s, "km")).toEqual({ title: "โปรปีใหม่", body: "សួស្តី", cta: "ฝากเลย" });
    expect(slideWords(s, "lo")).toEqual(slideWords(s, "th"));
  });

  test("the stamp changes when what members see changes, and only then", () => {
    const base = [slide(), slide({ id: "b2", image: null })];
    const stamp = popupStamp(base);
    expect(popupStamp(base.map((s) => ({ ...s })))).toBe(stamp);
    expect(popupStamp([{ ...base[0], width: 999 }, base[1]])).toBe(stamp);
    expect(popupStamp([{ ...base[0], title: "โปรใหม่" }, base[1]])).not.toBe(stamp);
    expect(popupStamp([{ ...base[0], i18n: { en: { title: "New" } } }, base[1]])).not.toBe(stamp);
    expect(popupStamp([base[1], base[0]])).not.toBe(stamp);
    expect(popupStamp([base[0]])).not.toBe(stamp);
    expect(stamp).toMatch(/^[a-z0-9]{1,7}$/);
  });
});
