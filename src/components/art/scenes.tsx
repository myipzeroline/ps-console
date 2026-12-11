import { cn } from "@/lib/cn";
import { Coin, CoinStack, CoinTilt, Friends, GiftBox, Glints, PhoneArt, Rays, RedEnvelope, Trophy } from "./pieces";

import { ART_KEYS, type ArtKey } from "./keys";

export { ART_KEYS, type ArtKey };


const float = "motion-safe:animate-float";

/** Banner compositions. Fills its (relative, sized) parent. */
export function BannerArt({ art, className }: { art: ArtKey; className?: string; label?: string }) {
  return (
    <div className={cn("pointer-events-none relative size-full", className)} aria-hidden="true">
      <Rays className="absolute top-1/2 left-1/2 size-[150%] -translate-x-1/2 -translate-y-1/2" />
      <Glints className="absolute inset-0 size-full" />
      {art === "gift" && (
        <>
          <GiftBox className="absolute top-[14%] left-[20%] w-[58%]" />
          <Coin className={cn("absolute top-[4%] left-[2%] w-[24%] -rotate-12", float)} />
          <CoinTilt className={cn("absolute top-[24%] right-[0%] w-[28%] rotate-[16deg] [animation-delay:-1.2s]", float)} />
          <Coin className={cn("absolute right-[10%] bottom-[2%] w-[20%] rotate-6 [animation-delay:-2.4s]", float)} />
        </>
      )}
      {art === "envelope" && (
        <>
          <CoinStack className="absolute right-[2%] bottom-[2%] w-[34%]" count={5} />
          <RedEnvelope className="absolute top-[6%] left-[18%] w-[38%] -rotate-[10deg]" />
          <Coin className={cn("absolute top-[2%] right-[10%] w-[22%] rotate-12", float)} />
          <CoinTilt className={cn("absolute bottom-[8%] left-[2%] w-[26%] -rotate-12 [animation-delay:-1.6s]", float)} />
        </>
      )}
      {art === "phone-check" && (
        <>
          <CoinStack className="absolute right-[0%] bottom-[0%] w-[34%]" count={4} />
          <PhoneArt screen="check" className="absolute top-[0%] left-[26%] h-[100%] -rotate-[8deg]" />
          <Coin className={cn("absolute top-[8%] left-[4%] w-[22%] -rotate-12", float)} />
        </>
      )}
      {art === "phone-share" && (
        <>
          <Friends className="absolute right-[0%] bottom-[2%] w-[44%]" />
          <PhoneArt screen="share" className="absolute top-[0%] left-[14%] h-[100%] -rotate-[6deg]" />
          <Coin className={cn("absolute top-[6%] right-[8%] w-[20%] rotate-12", float)} />
        </>
      )}
      {art === "trophy" && (
        <>
          <CoinStack className="absolute bottom-[0%] left-[2%] w-[30%]" count={3} />
          <Trophy className="absolute top-[4%] left-[28%] h-[92%]" />
          <Coin className={cn("absolute top-[6%] right-[4%] w-[22%] rotate-12", float)} />
          <CoinTilt className={cn("absolute right-[6%] bottom-[8%] w-[24%] -rotate-6 [animation-delay:-1.4s]", float)} />
        </>
      )}
      {art === "coins" && (
        <>
          <CoinStack className="absolute bottom-[0%] left-[8%] w-[34%]" count={6} />
          <CoinStack className="absolute right-[6%] bottom-[0%] w-[30%]" count={4} />
          <Coin className={cn("absolute top-[4%] left-[36%] w-[26%]", float)} />
          <CoinTilt className={cn("absolute top-[18%] right-[0%] w-[24%] rotate-12 [animation-delay:-1.8s]", float)} />
        </>
      )}
    </div>
  );
}

