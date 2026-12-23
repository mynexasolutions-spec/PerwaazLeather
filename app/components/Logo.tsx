import Image from "next/image";
import Link from "next/link";

/** `stacked` puts the name under the mark, for narrow boxes such as the admin login card. */
export default function Logo({ stacked }: { stacked?: boolean }) {
  return (
    <Link href="/" className={`flex min-w-0 items-center ${stacked ? "flex-col gap-3 text-center" : "gap-2.5 sm:gap-3"}`} aria-label="Parwaaz Leather home">
      <Image
        src="/images/duzberry/parwaaz-logo.png"
        alt=""
        width={240}
        height={240}
        loading="eager"
        className={`shrink-0 ${stacked ? "size-[clamp(80px,4rem+2vw,128px)]" : "size-[clamp(72px,6.4vw,116px)]"}`}
      />
      <span className={`font-serif leading-none font-medium whitespace-nowrap text-ink ${
          stacked ? "text-[clamp(1.5rem,1.35rem+0.5vw,2.2rem)]" : "text-[clamp(1.3rem,1rem+1.1vw,2.2rem)] lg:max-xl:text-[1.3rem]"
        }`}>
        Parwaaz Leather
      </span>
    </Link>
  );
}
