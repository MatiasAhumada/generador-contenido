import { STUDIO_NAME } from "@/constants/brand.constant";
import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/shorts" }: { href?: string }) {
  return <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 rounded-md">
    <Image src="/studio-media/delta-labs-logo.png" alt="" width={40} height={40} priority className="size-10 object-contain" />
    <span className="display text-base font-bold tracking-tight">{STUDIO_NAME}</span>
  </Link>;
}
