import Image from "next/image";
import builtInLogo from "@/assets/brand/pussymobi-logo.webp";
import { getI18n } from "@/i18n/rsc";
import { getBranding } from "@/server/branding";
import { imageSrc } from "@/domain/media-ref";

/**
 * The uploaded back-office logo (else the site logo), or the built-in PussyMobi wordmark the member
 * site shows too. `className` sets the height.
 */
export async function BrandMark({ className = "h-11" }: { className?: string }) {
  const { adminLogo, logo } = await getBranding();
  const file = adminLogo ?? logo;
  // Always at the top of the screen (menu, phone bar, sign-in), so never lazy-loaded.
  if (!file) return <Image src={builtInLogo} alt="PussyMobi" sizes="12rem" loading="eager" className={`w-auto max-w-none shrink-0 ${className}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imageSrc(file, 320) ?? ""} alt="" className={`w-auto max-w-40 shrink-0 object-contain ${className}`} />;
}

/** The logo plus the brand name in the page's language; the built-in wordmark already spells the name. */
export async function Logo({
  className = "",
  nameClassName = "",
  tone = "ink",
}: {
  className?: string;
  /** e.g. "max-sm:hidden" where a phone header needs the room */
  nameClassName?: string;
  tone?: "ink" | "white";
}) {
  const [{ t }, { adminLogo, logo }] = await Promise.all([getI18n(), getBranding()]);
  const builtIn = !(adminLogo ?? logo);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <BrandMark className="h-8" />
      {builtIn ? null : (
        <span className={`whitespace-nowrap text-lg font-semibold tracking-tight ${tone === "white" ? "text-white" : "text-ink"} ${nameClassName}`}>
          {t.common.brand}
        </span>
      )}
    </span>
  );
}
