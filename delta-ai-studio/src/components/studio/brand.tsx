import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/studio", small = false }: { href?: string; small?: boolean }) {
  return <Link href={href} className="inline-flex shrink-0 items-center gap-2.5 rounded-md" aria-label="Delta Labs Video Studio">
    <Image src="/studio-media/delta.png" alt="" width={34} height={34} priority className="size-8 object-contain" />
    <span className="flex flex-col leading-none">
      <span className="display text-base font-extrabold tracking-[-.045em]">Delta Labs</span>
      {!small && <span className="mt-1 text-[10px] font-semibold tracking-wide text-muted-foreground">Video Studio</span>}
    </span>
  </Link>;
}
