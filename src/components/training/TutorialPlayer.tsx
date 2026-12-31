"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Tutorial } from "@/lib/training";
import MockScreen from "./MockScreen";
import { splitSentences, useNarrator } from "./useNarrator";

const RATES = [1, 1.25, 1.5] as const;
/** Durée minimale d'une étape : le temps que l'animation se joue. */
const MIN_STEP_MS = 2800;

/** Durée estimée de lecture d'un texte (quand la voix est coupée). */
function readingMs(text: string, rate: number) {
  const words = text.split(/\s+/).length;
  return Math.max(3500, (words * 400) / rate);
}

function toEmbed(url: string): string {
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  return yt ? `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` : url;
}

/**
 * Lecteur « vidéo » d'un tutoriel : maquette animée + voix off + sous-titres.
 * Avance tout seul d'étape en étape ; commandes au clavier (espace, ← →).
 */
export default function TutorialPlayer({
  tutorial,
  onFinished,
  onTry,
  nextTitle,
  onNext,
}: {
  tutorial: Tutorial;
  /** Appelé quand le tutoriel a été suivi jusqu'au bout. */
  onFinished?: () => void;
  onTry?: () => void;
  nextTitle?: string;
  onNext?: () => void;
}) {
  const steps = tutorial.steps;
  const { supported, speak, stop } = useNarrator();
  const boxRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState<(typeof RATES)[number]>(1);
  const [sentence, setSentence] = useState(0);
  const [stepStart, setStepStart] = useState(0);
  const [stepDuration, setStepDuration] = useState(4000);
  const [fullscreen, setFullscreen] = useState(false);

  const step = steps[index];
  const narration = step.say ?? step.text;
  const sentences = splitSentences(narration);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const goTo = useCallback(
    (i: number) => {
      clearTimer();
      stop();
      setFinished(false);
      setIndex(Math.max(0, Math.min(steps.length - 1, i)));
    },
    [steps.length, stop],
  );

  // Étape courante lue par les minuteries (sans effet de bord dans un setState)
  const indexRef = useRef(0);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  const advance = useCallback(() => {
    if (indexRef.current >= steps.length - 1) {
      setPlaying(false);
      setFinished(true);
      onFinished?.();
    } else {
      setIndex(indexRef.current + 1);
    }
  }, [steps.length, onFinished]);

  // Joue l'étape courante
  useEffect(() => {
    if (!playing) return;
    const begun = Date.now();
    const estimate = readingMs(narration, rate);
    // L'état d'affichage est posé hors du corps de l'effet (pas de rendu en cascade)
    const init = setTimeout(() => {
      setSentence(0);
      setStepStart(begun);
      setStepDuration(Math.max(MIN_STEP_MS, estimate));
    }, 0);
    const finish = () => {
      const wait = Math.max(700, MIN_STEP_MS - (Date.now() - begun));
      timerRef.current = setTimeout(advance, wait);
    };
    if (supported && !muted) {
      speak(narration, { rate, onSentence: setSentence, onEnd: finish });
    } else {
      timerRef.current = setTimeout(advance, Math.max(MIN_STEP_MS, estimate));
    }
    return () => {
      clearTimeout(init);
      clearTimer();
      stop();
    };
  }, [playing, index, muted, rate, supported, narration, speak, stop, advance]);

  // Coupe la voix en quittant la page
  useEffect(() => () => stop(), [stop]);

  const togglePlay = useCallback(() => {
    if (finished) {
      setFinished(false);
      setIndex(0);
      setPlaying(true);
      return;
    }
    setStarted(true);
    setPlaying((p) => !p);
  }, [finished]);

  // Raccourcis clavier
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " " || e.key === "k") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowRight") { setStarted(true); goTo(index + 1); }
      else if (e.key === "ArrowLeft") { setStarted(true); goTo(index - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, goTo, index]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === boxRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else boxRef.current?.requestFullscreen().catch(() => {});
  }

  // Vraie capture vidéo : elle remplace le lecteur animé
  if (tutorial.videoUrl) {
    return (
      <div className="rounded-2xl overflow-hidden bg-black shadow-lg" style={{ aspectRatio: "16 / 9" }}>
        <iframe
          src={toEmbed(tutorial.videoUrl)}
          title={tutorial.title}
          className="w-full h-full"
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  const subtitle = muted || !supported ? narration : sentences[Math.min(sentence, sentences.length - 1)];

  return (
    <div ref={boxRef} className={`relative bg-gray-950 rounded-2xl overflow-hidden shadow-xl ${fullscreen ? "flex flex-col justify-center" : ""}`}>
      {/* Écran */}
      <div className="relative">
        <MockScreen scene={step.scene} playKey={`${index}-${started}`} animate={started} className="rounded-none" />


        {/* Écran d'accueil */}
        {!started && (
          <button
            onClick={togglePlay}
            className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-t from-gray-950/90 via-gray-950/55 to-gray-950/30 text-white group"
          >
            <span className="w-20 h-20 rounded-full bg-white/95 text-gray-900 flex items-center justify-center shadow-2xl group-hover:scale-105 transition">
              <Play size={34} className="ml-1" fill="currentColor" />
            </span>
            <span className="text-center px-6">
              <span className="block text-lg sm:text-xl font-black">{tutorial.title}</span>
              <span className="block text-sm text-white/75 mt-1">
                {steps.length} étapes · {tutorial.minutes} min · {supported ? "commenté à voix haute" : "sous-titré"}
              </span>
            </span>
          </button>
        )}

        {/* Fin */}
        {finished && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gray-950/85 text-white px-6 text-center">
            <span className="w-14 h-14 rounded-full bg-emerald-500 flex items-center justify-center text-2xl">✓</span>
            <p className="text-xl font-black">Tutoriel terminé !</p>
            <div className="flex flex-wrap justify-center gap-2">
              {onTry && (
                <button onClick={onTry} className="px-4 py-2 rounded-xl bg-white text-gray-900 text-sm font-bold hover:bg-gray-100">
                  Essayer maintenant →
                </button>
              )}
              {onNext && nextTitle && (
                <button onClick={onNext} className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark">
                  Suivant : {nextTitle}
                </button>
              )}
              <button onClick={togglePlay} className="px-4 py-2 rounded-xl border border-white/30 text-sm font-semibold hover:bg-white/10 flex items-center gap-1.5">
                <RotateCcw size={14} /> Revoir
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sous-titres */}
      {started && !finished && (
        <div className="px-4 sm:px-6 py-3 bg-gray-900 text-white min-h-[76px]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400/90 mb-0.5">
            Étape {index + 1}/{steps.length} · {step.title}
          </p>
          <p key={`${index}-${sentence}`} className="text-sm sm:text-[15px] leading-relaxed" style={{ animation: "subIn .35s ease-out both" }}>
            {subtitle}
          </p>
        </div>
      )}

      {/* Barre de progression */}
      <div className="flex gap-1 px-3 pt-2 bg-gray-900">
        {steps.map((s, i) => (
          <button key={i} onClick={() => { setStarted(true); goTo(i); }} className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden" title={s.title}>
            <span
              key={i === index ? `${index}-${stepStart}-${playing}` : i}
              className="block h-full bg-amber-400 rounded-full"
              style={
                i < index || (finished && i === index)
                  ? { width: "100%" }
                  : i === index && playing
                    ? { width: "100%", animation: `fillBar ${stepDuration}ms linear both` }
                    : { width: 0 }
              }
            />
          </button>
        ))}
      </div>

      {/* Commandes */}
      <div className="flex items-center gap-1 px-2 sm:px-3 py-2 bg-gray-900 text-white">
        <Ctrl label={playing ? "Pause" : "Lecture"} onClick={togglePlay}>
          {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </Ctrl>
        <Ctrl label="Étape précédente" onClick={() => { setStarted(true); goTo(index - 1); }} disabled={index === 0}>
          <ChevronLeft size={18} />
        </Ctrl>
        <Ctrl label="Étape suivante" onClick={() => { setStarted(true); goTo(index + 1); }} disabled={index === steps.length - 1}>
          <ChevronRight size={18} />
        </Ctrl>
        <span className="text-xs text-white/60 ml-1 hidden sm:inline">
          {index + 1} / {steps.length}
        </span>
        <div className="flex-1" />
        {supported && (
          <Ctrl label={muted ? "Activer la voix" : "Couper la voix"} onClick={() => setMuted((m) => !m)}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </Ctrl>
        )}
        <button
          onClick={() => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length])}
          className="px-2 py-1 rounded-md text-xs font-bold hover:bg-white/10"
          title="Vitesse"
        >
          {rate}×
        </button>
        <Ctrl label={fullscreen ? "Quitter le plein écran" : "Plein écran"} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </Ctrl>
      </div>

      <style>{`
        @keyframes fillBar { from { width: 0 } to { width: 100% } }
        @keyframes subIn { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
      `}</style>
    </div>
  );
}

function Ctrl({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}
