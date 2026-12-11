import { describe, expect, test } from "vitest";
import { cdnPublicId, imageSrc, isImageRef } from "./media-ref";

const cdn = "https://res.cloudinary.com/demo/image/upload/v1712345678/pussymobi/banner-3-ab12cd34ef56ab78.webp";

describe("image references", () => {
  test("upload-store names are served by the app, bundled pictures as they are", () => {
    expect(imageSrc("banner-3-ab12cd34ef56ab78.webp")).toBe("/media/banner-3-ab12cd34ef56ab78.webp");
    expect(imageSrc("/games/fortune.webp")).toBe("/games/fortune.webp");
  });

  test("CDN pictures are asked for at a size, in the browser's best format", () => {
    expect(imageSrc(cdn, 640)).toBe("https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v1712345678/pussymobi/banner-3-ab12cd34ef56ab78.webp");
    expect(imageSrc(cdn)).toBe("https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1712345678/pussymobi/banner-3-ab12cd34ef56ab78.webp");
  });

  test("anything else is refused: other hosts, scripts, paths that climb out", () => {
    for (const bad of ["https://evil.example/x.webp", "javascript:alert(1)", "/../etc/passwd.png", "//evil.example/a.png", "banner.svg", "", null, 3]) {
      expect(isImageRef(bad)).toBe(false);
    }
    expect(imageSrc("https://evil.example/x.webp")).toBeNull();
    expect(imageSrc("https://res.cloudinary.com/demo/image/upload/../x.webp")).toBeNull();
  });

  test("the CDN id of a stored address, for deleting it", () => {
    expect(cdnPublicId(cdn)).toBe("pussymobi/banner-3-ab12cd34ef56ab78");
    expect(cdnPublicId("banner-3-ab12cd34ef56ab78.webp")).toBeNull();
  });
});
