"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { getTheme, getTutorial } from "@/lib/training";
import { MOCK_H, MOCK_W, MockFrame } from "@/components/training/MockScreen";

/**
 * Scène vidéo 1920 × 1080 entièrement fonction du temps : `render(t)` dessine
 * l'image exacte de l'instant t (ms). Aucune animation CSS : le script
 * d'enregistrement capture les images une par une, à cadence fixe, et la voix
 * est posée ensuite aux instants du minutage — synchronisation parfaite.
 */

export type StudioSentence = { s: number; e: number; text: string };
export type StudioSegment = {
  kind: "intro" | "step" | "outro";
  step?: number;
  start: number;
  dur: number;
  sentences: StudioSentence[];
  click?: number;
  /** Étape filmée sur le vrai logiciel (images en data URL, rectangles en px d'image). */
  shot?: StudioShot;
};
export type StudioShot = {
  device: "desktop" | "phone";
  before: string;
  after?: string;
  target?: Rect | null;
  afterTarget?: Rect | null;
  size: { w: number; h: number };
  noZoom?: boolean;
};
export type StudioTimeline = { total: number; segments: StudioSegment[]; introImage?: string };

type Rect = { x: number; y: number; w: number; h: number };

const VW = 1920;
const VH = 1080;
// Zone de l'écran simulé
const TOP = 120;
const SUB_H = 150;
const STAGE_H = VH - TOP - SUB_H - 24;
const BASE = STAGE_H / MOCK_H;
const STAGE_W = MOCK_W * BASE;
const STAGE_X = (VW - STAGE_W) / 2;
const ZOOM = 1.32;
const REAL_ZOOM = 1.45;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v: number) => {
  const x = clamp(v);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const back = (v: number) => {
  const x = clamp(v);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const r2 = (v: number) => Math.round(v * 100) / 100;

declare global {
  interface Window {
    __studio?: {
      setTimeline: (tl: StudioTimeline) => Promise<boolean>;
      render: (t: number) => Promise<string>;
    };
  }
}

export default function Studio({ slug }: { slug: string }) {
  const tutorial = getTutorial(slug)!;
  const theme = getTheme(tutorial.theme);
  const [timeline, setTimeline] = useState<StudioTimeline | null>(null);
  const [t, setT] = useState(0);
  const [targets, setTargets] = useState<Record<number, Rect | null>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<StudioTimeline | null>(null);
  const targetsRef = useRef<Record<number, Rect | null>>({});

  const segIndex = timeline ? findSeg(timeline, t) : -1;
  const seg = timeline && segIndex >= 0 ? timeline.segments[segIndex] : null;

  useEffect(() => {
    window.__studio = {
      setTimeline: async (tl) => {
        // Images décodées d'avance : aucune image vide à la première apparition
        const srcs = [tl.introImage, ...tl.segments.flatMap((sg) => [sg.shot?.before, sg.shot?.after])].filter(Boolean) as string[];
        await Promise.all(srcs.map((src) => { const im = new Image(); im.src = src; return im.decode().catch(() => undefined); }));
        tlRef.current = tl;
        flushSync(() => setTimeline(tl));
        return true;
      },
      render: async (time) => {
        flushSync(() => setT(time));
        // Première image d'une étape : on mesure la cible dans l'écran simulé
        const tl = tlRef.current;
        if (tl) {
          const i = findSeg(tl, time);
          const sg = tl.segments[i];
          if (sg?.kind === "step" && !(i in targetsRef.current)) {
            const rect = measure(stageRef.current, tutorial.steps[sg.step!].scene.focus);
            targetsRef.current = { ...targetsRef.current, [i]: rect };
            flushSync(() => setTargets(targetsRef.current));
          }
        }
        // DOM à jour (flushSync) : la capture d'écran se charge de dessiner l'image
        return document.getElementById("studio-key")?.dataset.key ?? String(time);
      },
    };
    document.documentElement.dataset.studioReady = "1";
  }, [tutorial]);

  // ── Clé visuelle : deux images de même clé sont identiques ───────────────
  const keyParts: (string | number)[] = [segIndex];
  let content: React.ReactNode = null;

  if (!timeline || !seg) {
    content = null;
  } else if (seg.kind === "intro") {
    const lt = t - seg.start;
    const a = (d: number) => ease((lt - d) / 600);
    const out = 1 - ease((lt - (seg.dur - 350)) / 350);
    keyParts.push(r2(a(150)), r2(a(400)), r2(a(700)), r2(a(950)), r2(out));
    content = (
      <Intro
        tutorial={tutorial}
        theme={theme}
        appear={[a(150), a(400), a(700), a(950)]}
        fade={out}
        image={timeline.introImage}
      />
    );
  } else if (seg.kind === "outro") {
    const lt = t - seg.start;
    const a = (d: number) => ease((lt - d) / 600);
    keyParts.push(r2(a(0)), r2(a(300)), r2(a(700)), r2(a(1100)));
    content = <Outro tutorial={tutorial} appear={[a(0), a(300), a(700), a(1100)]} />;
  } else if (seg.shot) {
    // ── Étape filmée sur le vrai logiciel ──
    const shot = seg.shot;
    const lt = t - seg.start;
    const click = (seg.click ?? seg.start + 1450) - seg.start;
    const prev = timeline.segments[segIndex - 1]?.shot;
    const prevPt = prev && prev.device === shot.device ? lastPoint(prev) : null;
    const startPt = prevPt ?? { x: shot.size.w * 0.62, y: shot.size.h * 0.78 };
    const endPt = shot.target ? cursorPoint(shot.target) : startPt;
    const mv = ease((lt - 300) / 1000);
    const cur = { x: startPt.x + (endPt.x - startPt.x) * mv, y: startPt.y + (endPt.y - startPt.y) * mv };
    const hasTarget = !!shot.target;
    const pressed = hasTarget && lt >= click && lt < click + 160;
    const ripple = hasTarget && lt >= click ? clamp((lt - click) / 450) : -1;
    const afterIn = shot.after ? ease((lt - click - 150) / 320) : 0;
    const ring = hasTarget && lt >= click ? back((lt - click) / 380) * (1 - afterIn) : 0;
    const ring2 = shot.after && shot.afterTarget ? back((lt - click - 650) / 380) : 0;
    // Caméra (bureau) : vers la cible, ou vers l'élément mis en valeur après le clic
    const focus = shot.after ? shot.afterTarget : shot.target;
    const zoomable = shot.device === "desktop" && !shot.noZoom && !!focus && focus.w < shot.size.w * 0.55 && focus.h < shot.size.h * 0.6;
    const zStart = click + (shot.after ? 650 : 250);
    const zIn = zoomable ? ease((lt - zStart) / 900) : 0;
    const zOut = zoomable ? ease((lt - (seg.dur - 650)) / 600) : 0;
    const z = 1 + (REAL_ZOOM - 1) * zIn * (1 - zOut);
    const sceneIn = ease(lt / 280);
    const sentence = currentSentence(seg, t);
    keyParts.push(
      r2(sceneIn), Math.round(cur.x), Math.round(cur.y), pressed ? 1 : 0, r2(ripple), r2(ring), r2(ring2),
      r2(afterIn), r2(z), sentence, progressOf(timeline, t),
    );
    content = (
      <RealStepScene
        tutorial={tutorial}
        stepIndex={seg.step!}
        shot={shot}
        sceneIn={sceneIn}
        cursor={cur}
        pressed={pressed}
        ripple={ripple}
        ring={ring}
        ring2={ring2}
        afterIn={afterIn}
        zoom={z}
        focus={focus ?? null}
        sentence={sentence}
        progress={progressOf(timeline, t)}
      />
    );
  } else {
    const step = tutorial.steps[seg.step!];
    const lt = t - seg.start;
    const click = (seg.click ?? seg.start + 1500) - seg.start;
    const target = targets[segIndex] ?? null;
    const prevTarget = findPrevTarget(timeline, segIndex, targets);

    // Fondu d'entrée de la scène
    const sceneIn = ease(lt / 320);
    // Curseur : du point précédent vers la cible
    const startPt = prevTarget ? cursorPoint(prevTarget) : { x: MOCK_W * 0.6, y: MOCK_H * 0.82 };
    const endPt = target ? cursorPoint(target) : startPt;
    const mv = ease((lt - 300) / 1000);
    const cur = { x: startPt.x + (endPt.x - startPt.x) * mv, y: startPt.y + (endPt.y - startPt.y) * mv };
    const pressed = lt >= click && lt < click + 160;
    const ripple = clamp((lt - click) / 450);
    const ring = lt >= click ? back((lt - click) / 380) : 0;
    const toast = step.scene.toast ? ease((lt - click - 450) / 400) : 0;
    const note = step.scene.note ? ease((lt - 500) / 450) : 0;
    // Caméra : zoom vers la cible après le clic, retour avant l'étape suivante
    const zoomable = !!target && !step.scene.note && target.w < MOCK_W * 0.5;
    const zIn = zoomable ? ease((lt - click - 250) / 900) : 0;
    const zOut = zoomable ? ease((lt - (seg.dur - 650)) / 600) : 0;
    const z = 1 + (ZOOM - 1) * zIn * (1 - zOut);
    const center = target ? { x: target.x + target.w / 2, y: target.y + target.h / 2 } : { x: MOCK_W / 2, y: MOCK_H / 2 };
    // La caméra glisse pour centrer la cible, sans jamais sortir de l'écran simulé
    const k = (z - 1) / (ZOOM - 1);
    const ox = clamp((STAGE_W / 2 - center.x * BASE * z) * k, STAGE_W - STAGE_W * z, 0);
    const oy = clamp((STAGE_H / 2 - center.y * BASE * z) * k, STAGE_H - STAGE_H * z, 0);

    const sentence = currentSentence(seg, t);
    keyParts.push(
      r2(sceneIn), Math.round(cur.x), Math.round(cur.y), pressed ? 1 : 0,
      lt >= click ? r2(ripple) : -1, r2(ring), r2(toast), r2(note), r2(z), sentence, progressOf(timeline, t),
    );

    content = (
      <StepScene
        tutorial={tutorial}
        theme={theme}
        stepIndex={seg.step!}
        sceneIn={sceneIn}
        stageRef={stageRef}
        camera={{ z, ox, oy }}
        cursor={cur}
        pressed={pressed}
        ripple={lt >= click ? ripple : -1}
        ring={ring}
        target={target}
        toast={toast}
        note={note}
        sentence={sentence}
        progress={progressOf(timeline, t)}
      />
    );
  }

  return (
    <div className="studio-root" style={{ width: VW, height: VH, position: "relative", overflow: "hidden", background: "#0b1f16" }}>
      <style>{`
        html, body { margin: 0; background: #000; overflow: hidden; }
        .studio-root *, .studio-root *::before, .studio-root *::after { animation: none !important; transition: none !important; }
      `}</style>
      <span id="studio-key" data-key={keyParts.join("|")} hidden />
      {content}
    </div>
  );
}

// ─── Calculs de minutage ────────────────────────────────────────────────────

function findSeg(tl: StudioTimeline, t: number) {
  for (let i = tl.segments.length - 1; i >= 0; i--) if (t >= tl.segments[i].start) return i;
  return 0;
}

function currentSentence(seg: StudioSegment, t: number) {
  let txt = "";
  for (const s of seg.sentences) if (t >= s.s - 60) txt = s.text;
  return txt;
}

/** Quantifiée (pas de 8 px) : évite une capture d'écran à chaque image. */
function progressOf(tl: StudioTimeline, t: number) {
  return Math.round(clamp(t / tl.total) * 240) / 240;
}

function lastPoint(shot: StudioShot) {
  return shot.target ? cursorPoint(shot.target) : null;
}

function cursorPoint(r: Rect) {
  return { x: r.x + Math.min(r.w * 0.62, r.w - 8), y: r.y + r.h * 0.62 };
}

function findPrevTarget(tl: StudioTimeline, i: number, targets: Record<number, Rect | null>) {
  for (let j = i - 1; j >= 0; j--) {
    if (tl.segments[j].kind !== "step") break;
    if (targets[j]) return targets[j];
  }
  return null;
}

function measure(stage: HTMLElement | null, focus?: string): Rect | null {
  if (!stage || !focus) return null;
  const el = Array.from(stage.querySelectorAll<HTMLElement>("[data-mock]")).find((n) => n.dataset.mock === focus);
  if (!el) return null;
  const base = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const s = base.width / MOCK_W || 1;
  return { x: (r.left - base.left) / s, y: (r.top - base.top) / s, w: r.width / s, h: r.height / s };
}

// ─── Habillage ──────────────────────────────────────────────────────────────

type ThemeT = ReturnType<typeof getTheme>;
type TutorialT = NonNullable<ReturnType<typeof getTutorial>>;

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-12 h-12 rounded-2xl bg-gold-light text-brand-deep flex items-center justify-center text-[22px] font-black">h</span>
      <div className="leading-tight">
        <p className={`text-[24px] font-black ${light ? "text-white" : "text-gray-900"}`}>hajj-e</p>
        <p className={`text-[14px] font-semibold uppercase tracking-[.2em] ${light ? "text-gold-light" : "text-primary"}`}>
          Centre de formation
        </p>
      </div>
    </div>
  );
}

function Intro({ tutorial, theme, appear, fade, image }: { tutorial: TutorialT; theme: ThemeT; appear: number[]; fade: number; image?: string }) {
  const up = (v: number) => ({ opacity: v, transform: `translateY(${(1 - v) * 28}px)` });
  return (
    <div className="absolute inset-0 bg-brand-deep text-white overflow-hidden" style={{ opacity: fade }}>
      <div className="absolute -right-40 -top-40 w-[820px] h-[820px] rounded-full bg-gold-light/10" />
      <div className="absolute right-[360px] -bottom-72 w-[640px] h-[640px] rounded-full bg-white/[.04]" />
      <div className="absolute left-[120px] top-[90px]" style={up(appear[0])}>
        <Brand light />
      </div>
      <div className="absolute left-[120px] top-[300px] w-[920px]">
        <p className="inline-flex items-center gap-3 rounded-full bg-white/10 px-6 py-2.5 text-[26px] font-bold" style={up(appear[0])}>
          <span>{theme.icon}</span> {theme.title}
        </p>
        <h1 className="text-[86px] font-black leading-[1.04] mt-8" style={up(appear[1])}>
          {tutorial.title}
        </h1>
        <p className="text-[34px] text-white/70 mt-7 leading-snug" style={up(appear[2])}>
          {tutorial.summary}
        </p>
        <div className="flex gap-4 mt-10 text-[24px] font-bold" style={up(appear[3])}>
          <span className="rounded-2xl bg-gold-light text-brand-deep px-6 py-3">⏱ {tutorial.minutes} min</span>
          <span className="rounded-2xl border-2 border-white/25 px-6 py-3">{tutorial.steps.length} étapes</span>
          {tutorial.adminOnly && <span className="rounded-2xl border-2 border-white/25 px-6 py-3">Administrateur</span>}
        </div>
      </div>
      {/* Aperçu incliné du premier écran */}
      <div
        className="absolute right-[-60px] top-[250px] w-[860px] rounded-3xl overflow-hidden shadow-2xl border-8 border-white/10"
        style={{
          opacity: appear[2],
          transform: `perspective(1800px) rotateY(-16deg) rotateX(4deg) translateX(${(1 - appear[2]) * 80}px)`,
        }}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" decoding="sync" style={{ width: 860, display: "block" }} />
        ) : (
          <div style={{ width: 860, height: (860 * MOCK_H) / MOCK_W, position: "relative" }}>
            <div style={{ width: MOCK_W, height: MOCK_H, transform: `scale(${860 / MOCK_W})`, transformOrigin: "0 0", position: "absolute" }}>
              <MockFrame scene={tutorial.steps[0].scene} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Outro({ tutorial, appear }: { tutorial: TutorialT; appear: number[] }) {
  const up = (v: number) => ({ opacity: v, transform: `translateY(${(1 - v) * 28}px)` });
  const tips = (tutorial.tips ?? []).slice(0, 2);
  return (
    <div className="absolute inset-0 bg-brand-deep text-white overflow-hidden flex flex-col items-center justify-center text-center px-[200px]">
      <div className="absolute -left-40 -bottom-40 w-[720px] h-[720px] rounded-full bg-gold-light/10" />
      <span
        className="w-[120px] h-[120px] rounded-full bg-emerald-500 flex items-center justify-center text-[64px] font-black shadow-2xl"
        style={{ opacity: appear[0], transform: `scale(${0.6 + 0.4 * back(appear[0])})` }}
      >
        ✓
      </span>
      <p className="text-[30px] text-gold-light font-bold mt-10 uppercase tracking-[.18em]" style={up(appear[1])}>
        Tutoriel terminé
      </p>
      <h2 className="text-[68px] font-black leading-tight mt-4 max-w-[1300px]" style={up(appear[1])}>
        {tutorial.title}
      </h2>
      {tips.length > 0 && (
        <div className="mt-10 rounded-3xl bg-white/[.07] border border-white/10 px-10 py-7 text-left max-w-[1200px]" style={up(appear[2])}>
          <p className="text-[24px] font-black text-gold-light mb-3">💡 Astuce</p>
          {tips.map((tip) => (
            <p key={tip} className="text-[28px] text-white/85 leading-snug mt-1">
              {tip}
            </p>
          ))}
        </div>
      )}
      <p className="text-[30px] font-bold mt-12" style={up(appear[3])}>
        À vous de jouer ! <span className="text-white/60 font-semibold">· Menu Formation de votre espace agence</span>
      </p>
      <div className="absolute left-[120px] bottom-[70px]" style={{ opacity: appear[3] }}>
        <Brand light />
      </div>
    </div>
  );
}

function StepScene({ stageRef, ...props }: {
  tutorial: TutorialT;
  theme: ThemeT;
  stepIndex: number;
  sceneIn: number;
  stageRef: React.RefObject<HTMLDivElement | null>;
  camera: { z: number; ox: number; oy: number };
  cursor: { x: number; y: number };
  pressed: boolean;
  ripple: number;
  ring: number;
  target: Rect | null;
  toast: number;
  note: number;
  sentence: string;
  progress: number;
}) {
  const { tutorial, theme, stepIndex, camera, target } = props;
  const step = tutorial.steps[stepIndex];
  const scene = step.scene;
  return (
    <div className="absolute inset-0" style={{ background: "linear-gradient(160deg,#f1f5f3 0%,#e6ece9 100%)" }}>
      {/* En-tête */}
      <div className="absolute left-0 right-0 top-0 flex items-center gap-6 px-[64px]" style={{ height: TOP }}>
        <span className="rounded-2xl bg-primary text-white text-[26px] font-black px-5 py-2.5 whitespace-nowrap">
          Étape {stepIndex + 1}<span className="text-white/60"> / {tutorial.steps.length}</span>
        </span>
        <p className="flex-1 min-w-0 text-[40px] font-black text-gray-900 truncate">{step.title}</p>
        <p className="text-[22px] font-bold text-gray-500 whitespace-nowrap">
          {theme.icon} {tutorial.title}
        </p>
      </div>

      {/* Écran simulé */}
      <div
        className="absolute rounded-[22px] overflow-hidden shadow-[0_30px_80px_-20px_rgba(6,43,26,.45)] bg-white"
        style={{ left: STAGE_X, top: TOP, width: STAGE_W, height: STAGE_H, opacity: 0.35 + 0.65 * props.sceneIn }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transformOrigin: "0 0",
            transform: `translate(${camera.ox}px, ${camera.oy}px) scale(${BASE * camera.z})`,
          }}
        >
          <div ref={stageRef} style={{ width: MOCK_W, height: MOCK_H, position: "relative" }}>
            <MockFrame scene={scene} />

            {target && props.ring > 0 && (
              <div
                className="absolute rounded-lg pointer-events-none"
                style={{
                  left: target.x - 4,
                  top: target.y - 4,
                  width: target.w + 8,
                  height: target.h + 8,
                  opacity: clamp(props.ring),
                  transform: `scale(${0.85 + 0.15 * props.ring})`,
                  boxShadow: "0 0 0 3px rgba(245,158,11,.95), 0 0 0 9px rgba(245,158,11,.28)",
                }}
              />
            )}

            {scene.note && props.note > 0 && (
              <div
                className="absolute right-5 top-[68px] max-w-[260px] rounded-xl bg-gray-900 text-white text-[13px] font-semibold px-3.5 py-2.5 shadow-xl"
                style={{ opacity: props.note, transform: `translateY(${(1 - props.note) * 8}px)` }}
              >
                💡 {scene.note}
              </div>
            )}

            {scene.toast && props.toast > 0 && (
              <div
                className="absolute left-1/2 bottom-5 rounded-xl bg-emerald-600 text-white text-[14px] font-semibold px-4 py-2.5 shadow-xl flex items-center gap-2 whitespace-nowrap"
                style={{ opacity: props.toast, transform: `translate(-50%, ${(1 - props.toast) * 10}px)` }}
              >
                <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center text-xs">✓</span>
                {scene.toast}
              </div>
            )}

            {/* Curseur */}
            <div className="absolute z-30" style={{ left: 0, top: 0, transform: `translate(${props.cursor.x}px, ${props.cursor.y}px)` }}>
              {props.ripple >= 0 && props.ripple < 1 && (
                <span
                  className="absolute rounded-full bg-amber-400"
                  style={{
                    left: -16,
                    top: -16,
                    width: 32,
                    height: 32,
                    opacity: 0.55 * (1 - props.ripple),
                    transform: `scale(${0.3 + 1.6 * props.ripple})`,
                  }}
                />
              )}
              <svg width="26" height="26" viewBox="0 0 24 24" style={{ transform: props.pressed ? "scale(.84)" : undefined, filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }}>
                <path d="M4 2l15 10.5-6.6 1.2 3.9 7.3-2.9 1.5-3.9-7.4L4 20z" fill="#111827" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Sous-titres */}
      <div className="absolute left-[64px] right-[64px] flex items-center justify-center" style={{ top: TOP + STAGE_H + 18, height: SUB_H - 26 }}>
        {props.sentence && (
          <p className="max-w-[1600px] text-center text-[38px] leading-[1.3] font-semibold text-white bg-gray-900/90 rounded-2xl px-9 py-4">
            {props.sentence}
          </p>
        )}
      </div>

      {/* Progression */}
      <div className="absolute left-0 right-0 bottom-0 h-[8px] bg-black/10">
        <div className="h-full bg-gold-light" style={{ width: `${props.progress * 100}%` }} />
      </div>
    </div>
  );
}

// ─── Étape filmée sur le vrai logiciel ──────────────────────────────────────

function Cursor({ x, y, pressed, ripple, touch }: { x: number; y: number; pressed: boolean; ripple: number; touch?: boolean }) {
  return (
    <div className="absolute z-30" style={{ left: 0, top: 0, transform: `translate(${x}px, ${y}px)` }}>
      {ripple >= 0 && ripple < 1 && (
        <span
          className="absolute rounded-full bg-amber-400"
          style={{ left: -26, top: -26, width: 52, height: 52, opacity: 0.55 * (1 - ripple), transform: `scale(${0.3 + 1.6 * ripple})` }}
        />
      )}
      {touch ? (
        <span
          className="absolute rounded-full border-4 border-white bg-gray-900/45"
          style={{ left: -22, top: -22, width: 44, height: 44, transform: pressed ? "scale(.8)" : undefined, boxShadow: "0 4px 14px rgba(0,0,0,.35)" }}
        />
      ) : (
        <svg width="38" height="38" viewBox="0 0 24 24" style={{ transform: pressed ? "scale(.84)" : undefined, filter: "drop-shadow(0 4px 5px rgba(0,0,0,.35))" }}>
          <path d="M4 2l15 10.5-6.6 1.2 3.9 7.3-2.9 1.5-3.9-7.4L4 20z" fill="#111827" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

function Ring({ r, v }: { r: Rect; v: number }) {
  if (v <= 0) return null;
  return (
    <div
      className="absolute rounded-xl pointer-events-none"
      style={{
        left: r.x - 6, top: r.y - 6, width: r.w + 12, height: r.h + 12,
        opacity: clamp(v), transform: `scale(${0.85 + 0.15 * v})`,
        boxShadow: "0 0 0 4px rgba(245,158,11,.95), 0 0 0 12px rgba(245,158,11,.28)",
      }}
    />
  );
}

function RealStepScene(p: {
  tutorial: TutorialT;
  stepIndex: number;
  shot: StudioShot;
  sceneIn: number;
  cursor: { x: number; y: number };
  pressed: boolean;
  ripple: number;
  ring: number;
  ring2: number;
  afterIn: number;
  zoom: number;
  focus: Rect | null;
  sentence: string;
  progress: number;
}) {
  const { shot, tutorial } = p;
  const step = tutorial.steps[p.stepIndex];
  const chip = (
    <span className="rounded-xl bg-primary text-white text-[24px] font-black px-4 py-1.5 whitespace-nowrap">
      Étape {p.stepIndex + 1}<span className="text-white/60"> / {tutorial.steps.length}</span>
    </span>
  );

  const layers = (w: number, h: number, touch: boolean) => (
    <div style={{ width: w, height: h, position: "relative" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shot.before} alt="" decoding="sync" style={{ position: "absolute", inset: 0, width: w, height: h }} />
      {shot.after && p.afterIn > 0 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shot.after} alt="" decoding="sync" style={{ position: "absolute", inset: 0, width: w, height: h, opacity: p.afterIn }} />
      )}
      {shot.target && <Ring r={shot.target} v={p.ring} />}
      {shot.afterTarget && <Ring r={shot.afterTarget} v={p.ring2} />}
      {shot.target && <Cursor x={p.cursor.x} y={p.cursor.y} pressed={p.pressed} ripple={p.ripple} touch={touch} />}
    </div>
  );

  if (shot.device === "phone") {
    const PH = 900;
    const sc = PH / shot.size.h;
    const PW = shot.size.w * sc;
    return (
      <div className="absolute inset-0 bg-brand-deep overflow-hidden">
        <div className="absolute -right-40 -top-40 w-[760px] h-[760px] rounded-full bg-gold-light/10" />
        <div
          className="absolute rounded-[56px] bg-gray-950 p-[14px] shadow-2xl"
          style={{ left: 250, top: (VH - PH) / 2 - 14, opacity: 0.4 + 0.6 * p.sceneIn }}
        >
          <div className="rounded-[44px] overflow-hidden relative" style={{ width: PW, height: PH }}>
            <div style={{ transform: `scale(${sc})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
              {layers(shot.size.w, shot.size.h, true)}
            </div>
          </div>
        </div>
        <div className="absolute text-white" style={{ left: 250 + PW + 150, right: 140, top: 260 }}>
          {chip}
          <p className="text-[58px] font-black leading-tight mt-6">{step.title}</p>
          <p key={p.sentence} className="text-[34px] leading-snug text-white/80 mt-6">{p.sentence}</p>
        </div>
        <div className="absolute left-0 right-0 bottom-0 h-[8px] bg-white/10">
          <div className="h-full bg-gold-light" style={{ width: `${p.progress * 100}%` }} />
        </div>
      </div>
    );
  }

  // Bureau : capture plein cadre (1920 × 1080), caméra centrée sur la cible
  const W = shot.size.w;
  const H = shot.size.h;
  const z = p.zoom;
  const c = p.focus ? { x: p.focus.x + p.focus.w / 2, y: p.focus.y + p.focus.h / 2 } : { x: W / 2, y: H / 2 };
  const k = (z - 1) / (REAL_ZOOM - 1 || 1);
  const ox = clamp((VW / 2 - c.x * z) * k, VW - W * z, 0);
  const oy = clamp((VH / 2 - c.y * z) * k, VH - H * z, 0);
  return (
    <div className="absolute inset-0 bg-white overflow-hidden">
      <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `translate(${ox}px, ${oy}px) scale(${z})`, opacity: 0.55 + 0.45 * p.sceneIn }}>
        {layers(W, H, false)}
      </div>
      {/* Étape en cours */}
      <div className="absolute left-1/2 top-[20px] -translate-x-1/2 flex items-center gap-3 rounded-2xl bg-gray-900/88 pl-2 pr-5 py-2 shadow-xl">
        {chip}
        <span className="text-white text-[26px] font-bold whitespace-nowrap">{step.title}</span>
      </div>
      {/* Sous-titres */}
      {p.sentence && (
        <div className="absolute left-0 right-0 bottom-[42px] flex justify-center px-[180px]">
          <p className="text-center text-[36px] leading-[1.3] font-semibold text-white bg-gray-900/90 rounded-2xl px-9 py-4 shadow-2xl">
            {p.sentence}
          </p>
        </div>
      )}
      <div className="absolute left-0 right-0 bottom-0 h-[8px] bg-black/15">
        <div className="h-full bg-gold-light" style={{ width: `${p.progress * 100}%` }} />
      </div>
    </div>
  );
}
