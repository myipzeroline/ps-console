/**
 * Where an image lives, as stored in the database. Pure; the same file in the back office and the
 * member site (src/lib/media-ref.ts there).
 *  - an upload-store file name, "banner-3-ab12cd34ef56ab78.webp", served at /media/<name> by either app
 *  - a CDN address, "https://res.cloudinary.com/<cloud>/image/upload/v1712345678/pussymobi/banner-3-....webp"
 *  - a picture bundled with the member site, "/games/fortune.webp"
 */

const UPLOAD = /^[a-z0-9-]{1,40}\.(png|jpg|webp)$/;
const CDN = /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]{1,64}\/image\/upload\/[A-Za-z0-9_,./-]{1,180}\.(png|jpg|jpeg|webp|avif|gif)$/;
const BUNDLED = /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp)$/;
const UPLOAD_MARK = "/image/upload/";

export const isUploadName = (ref: string) => UPLOAD.test(ref);
export const isCdnUrl = (ref: string) => CDN.test(ref) && !ref.includes("..");
export const isBundledPath = (ref: string) => BUNDLED.test(ref);
export const isImageRef = (ref: unknown): ref is string => typeof ref === "string" && (isUploadName(ref) || isCdnUrl(ref) || isBundledPath(ref));

/**
 * The address a browser loads. A CDN picture is asked for at `width` pixels at most, in the best
 * format the browser takes (the CDN resizes and caches each size once).
 */
export function imageSrc(ref: string | null | undefined, width?: number): string | null {
  if (!ref) return null;
  if (isCdnUrl(ref)) {
    const size = width && width > 0 ? `,c_limit,w_${Math.round(width)}` : "";
    return ref.replace(UPLOAD_MARK, `${UPLOAD_MARK}f_auto,q_auto${size}/`);
  }
  if (isUploadName(ref)) return `/media/${ref}`;
  if (isBundledPath(ref)) return ref;
  return null;
}

/** The CDN's id for a stored address ("pussymobi/banner-3-ab12"), for deleting it; null for anything else. */
export function cdnPublicId(ref: string): string | null {
  if (!isCdnUrl(ref)) return null;
  const rest = ref.slice(ref.indexOf(UPLOAD_MARK) + UPLOAD_MARK.length);
  // Stored addresses carry the version and no transformations: "v1712345678/folder/name.webp".
  return rest.replace(/^v\d+\//, "").replace(/\.[a-z0-9]+$/i, "") || null;
}
