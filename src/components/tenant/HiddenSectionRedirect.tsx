"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import type { HideableSection } from "@/lib/tenant-theme";
import { useTenantBranding } from "./TenantBranding";

/** Vrai si l'agence a masqué cette section de son portail. */
export function useSectionHidden(section: HideableSection): boolean {
  return !!useTenantBranding()?.hiddenSections?.includes(section);
}

/**
 * Page entière masquée pour l'agence (ex. « Notre histoire » sans contenu
 * fourni) : renvoie vers `to` au lieu d'afficher le contenu de démonstration.
 */
export function useHiddenPageRedirect(section: HideableSection, to: string): boolean {
  const hidden = useSectionHidden(section);
  const router = useRouter();
  useEffect(() => {
    if (hidden) router.replace(to);
  }, [hidden, router, to]);
  return hidden;
}
