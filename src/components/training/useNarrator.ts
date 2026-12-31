"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Narration vocale par la synthèse du navigateur (Web Speech API) : aucune
 * voix à enregistrer, aucun fichier audio à héberger. On choisit la meilleure
 * voix française disponible (voix « naturelles » Edge/Windows, Google…).
 *
 * Le texte est découpé en phrases : Chrome coupe les énoncés longs (~15 s) et
 * le découpage permet d'afficher la phrase en cours en sous-titre.
 */
function rankVoice(v: SpeechSynthesisVoice): number {
  let score = 0;
  if (/natural|online|neural/i.test(v.name)) score += 4;
  if (/google/i.test(v.name)) score += 3;
  if (/denise|henri|vivienne|remy|eloise|amélie|amelie|thomas|hortense|julie|paul/i.test(v.name)) score += 1;
  if (v.lang.toLowerCase() === "fr-fr") score += 1;
  return score;
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function useNarrator() {
  const [supported, setSupported] = useState(false);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const tokenRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const pick = () => {
      const fr = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("fr"));
      voiceRef.current = fr.sort((a, b) => rankVoice(b) - rankVoice(a))[0] ?? null;
      setSupported(true);
    };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", pick);
      window.speechSynthesis.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    tokenRef.current++;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /**
   * Lit `text` phrase par phrase. `onSentence(i)` à chaque phrase, `onEnd()` à
   * la fin (jamais appelé si `stop()` ou un nouvel appel a interrompu la lecture).
   */
  const speak = useCallback(
    (text: string, opts: { rate: number; onSentence?: (i: number) => void; onEnd?: () => void }) => {
      stop();
      const token = tokenRef.current;
      const sentences = splitSentences(text);
      const synth = window.speechSynthesis;
      let i = 0;
      const next = () => {
        if (token !== tokenRef.current) return;
        if (i >= sentences.length) return opts.onEnd?.();
        const u = new SpeechSynthesisUtterance(sentences[i]);
        u.lang = voiceRef.current?.lang ?? "fr-FR";
        if (voiceRef.current) u.voice = voiceRef.current;
        u.rate = opts.rate;
        const idx = i;
        u.onstart = () => token === tokenRef.current && opts.onSentence?.(idx);
        u.onend = () => { i++; next(); };
        u.onerror = () => { i++; next(); };
        synth.speak(u);
      };
      next();
    },
    [stop],
  );

  return { supported, speak, stop };
}
