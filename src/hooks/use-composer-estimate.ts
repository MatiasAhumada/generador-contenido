import { useEffect, useState } from "react";
import type { ComposerEstimate, ComposerTarget } from "@/types/composer.type";
import { composerEstimate } from "@/schemas/composer.schema";
import { apiMessage, mutateApi } from "@/components/studio/api";

export function useComposerEstimate(target: ComposerTarget, ready: boolean) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; quote?: ComposerEstimate; error?: string }>();
  const key = JSON.stringify([target, revision, ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void mutateApi("POST", "/api/shorts/cotizacion", composerEstimate, target)
      .then(quote => { if (active) setResult({ key, quote }); })
      .catch(failure => { if (active) setResult({ key, error: apiMessage(failure) }); });
    return () => { active = false; };
  }, [key, ready, target]);
  return { current: result?.key === key ? result : undefined, retry: () => setRevision(previous => previous + 1) };
}
