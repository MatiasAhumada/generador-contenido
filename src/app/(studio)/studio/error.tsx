"use client";

import { CollectionError } from "@/components/studio/collection-error";

export default function Error({ retry }: { retry: () => void }) {
  return <CollectionError title="No pudimos cargar tus proyectos" retry={retry} />;
}
