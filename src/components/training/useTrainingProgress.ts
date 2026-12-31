"use client";

import { useCallback, useState } from "react";

/** Progression du Centre de formation (optimiste, synchronisée avec l'API). */
export function useTrainingProgress(initial: string[]) {
  const [completed, setCompleted] = useState<Set<string>>(() => new Set(initial));

  const setDone = useCallback(async (slug: string, done: boolean) => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (done) next.add(slug);
      else next.delete(slug);
      return next;
    });
    try {
      const res = await fetch("/api/agency-admin/training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, done }),
      });
      if (res.ok) {
        const data = (await res.json()) as { completed: string[] };
        if (Array.isArray(data.completed) && data.completed.length) setCompleted(new Set(data.completed));
      }
    } catch {
      // Hors ligne : l'état local reste, il sera resynchronisé au prochain chargement
    }
  }, []);

  return { completed, setDone };
}
