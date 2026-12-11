import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cdnConfig, cdnSignature } = await import("./cdn");

describe("the image CDN", () => {
  test("reads Cloudinary's API environment variable", () => {
    expect(cdnConfig({ CLOUDINARY_URL: "cloudinary://123456789012345:abcdEFGH_ij@my-cloud" })).toEqual({ cloud: "my-cloud", key: "123456789012345", secret: "abcdEFGH_ij", folder: "pussymobi" });
    expect(cdnConfig({ CLOUDINARY_URL: "cloudinary://k:s@c", CLOUDINARY_FOLDER: "site-a" })?.folder).toBe("site-a");
    expect(cdnConfig({})).toBeNull();
    expect(cdnConfig({ CLOUDINARY_URL: "https://k:s@c" })).toBeNull();
    expect(cdnConfig({ CLOUDINARY_URL: "cloudinary://@c" })).toBeNull();
  });

  test("or its three parts, which wait for the cloud name before anything goes there", () => {
    const parts = { CLOUDINARY_API_KEY: "123456789012345", CLOUDINARY_API_SECRET: "abcdEFGH_ij" };
    expect(cdnConfig(parts)).toBeNull();
    expect(cdnConfig({ ...parts, CLOUDINARY_CLOUD_NAME: "my-cloud" })).toEqual({ cloud: "my-cloud", key: "123456789012345", secret: "abcdEFGH_ij", folder: "pussymobi" });
    expect(cdnConfig({ ...parts, CLOUDINARY_CLOUD_NAME: "bad name!" })).toBeNull();
  });

  test("signs requests the way Cloudinary documents it", () => {
    // Example from Cloudinary's "Generating authentication signatures" guide.
    expect(cdnSignature({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 }, "abcd")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });
});
