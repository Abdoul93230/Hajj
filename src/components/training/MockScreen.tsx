"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Scene } from "@/lib/training";

/**
 * Maquette d'écran animée d'un tutoriel (le « film » du lecteur).
 *
 * Dessinée à taille fixe (W × H) puis mise à l'échelle du conteneur : le
 * curseur se déplace en coordonnées internes, quelle que soit la largeur.
 * Tout élément portant `data-mock="<libellé>"` peut être visé par `scene.focus`.
 */
export const MOCK_W = 880;
export const MOCK_H = 540;
const W = MOCK_W;
const H = MOCK_H;

const MENU = [
  "Tableau de bord",
  "Pèlerins",
  "Voyages",
  "Documents Pèlerins",
  "Paiements",
  "Apporteurs",
  "Messages SMS",
  "Formation",
];

const TONES: Record<string, string> = {
  green: "bg-emerald-50 border-emerald-200 text-emerald-700",
  amber: "bg-amber-50 border-amber-200 text-amber-700",
  red: "bg-red-50 border-red-200 text-red-700",
  blue: "bg-sky-50 border-sky-200 text-sky-700",
  violet: "bg-violet-50 border-violet-200 text-violet-700",
};

type Phase = "idle" | "moving" | "clicked" | "done";

export default function MockScreen({
  scene,
  playKey,
  animate = true,
  className = "",
}: {
  scene: Scene;
  /** Change à chaque nouvelle étape : relance l'animation. */
  playKey: string | number;
  /** false = image fixe (PDF, aperçu) : cible surlignée, pas de curseur. */
  animate?: boolean;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [cursor, setCursor] = useState({ x: W * 0.62, y: H * 0.72 });
  const [phase, setPhase] = useState<Phase>("idle");
  const [target, setTarget] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Mise à l'échelle au conteneur
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / W);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Repère la cible et anime le curseur
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    let found: HTMLElement | null = null;
    if (scene.focus) {
      const all = inner.querySelectorAll<HTMLElement>("[data-mock]");
      found = Array.from(all).find((n) => n.dataset.mock === scene.focus) ?? null;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!found) {
      timers.push(setTimeout(() => { setTarget(null); setPhase("done"); }, 0));
      return () => timers.forEach(clearTimeout);
    }
    const base = inner.getBoundingClientRect();
    const r = found.getBoundingClientRect();
    const s = base.width / W || 1;
    const t = { x: (r.left - base.left) / s, y: (r.top - base.top) / s, w: r.width / s, h: r.height / s };
    timers.push(setTimeout(() => { setTarget(t); setPhase(animate ? "moving" : "done"); }, 0));
    if (animate) {
      timers.push(setTimeout(() => setCursor({ x: t.x + Math.min(t.w * 0.6, t.w - 6), y: t.y + t.h * 0.6 }), 350));
      timers.push(setTimeout(() => setPhase("clicked"), 1350));
      timers.push(setTimeout(() => setPhase("done"), 1900));
    }
    return () => timers.forEach(clearTimeout);
  }, [scene, playKey, animate, scale]);

  const showRing = target && (phase === "clicked" || phase === "done");
  const showToast = scene.toast && (animate ? phase === "done" : true);

  return (
    <div
      ref={wrapRef}
      className={`relative w-full overflow-hidden rounded-xl bg-slate-100 select-none ${className}`}
      style={{ aspectRatio: `${W} / ${H}` }}
      aria-hidden
    >
      <div
        ref={innerRef}
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: W, height: H, transform: `scale(${scale})` }}
      >
        <Frame scene={scene} />

        {/* Surbrillance de la cible */}
        {showRing && (
          <div
            className="absolute rounded-lg pointer-events-none"
            style={{
              left: target.x - 4,
              top: target.y - 4,
              width: target.w + 8,
              height: target.h + 8,
              boxShadow: "0 0 0 3px rgba(245,158,11,.95), 0 0 0 9px rgba(245,158,11,.25)",
              animation: animate ? "mockPulse 1.6s ease-out infinite" : undefined,
            }}
          />
        )}

        {/* Bulle d'explication */}
        {scene.note && (
          <div className="absolute right-5 top-[68px] max-w-[260px] rounded-xl bg-gray-900 text-white text-[13px] font-semibold px-3.5 py-2.5 shadow-xl" style={{ animation: animate ? "mockPop .5s ease-out both" : undefined }}>
            💡 {scene.note}
          </div>
        )}

        {/* Toast de confirmation */}
        {showToast && (
          <div className="absolute left-1/2 bottom-5 -translate-x-1/2 rounded-xl bg-emerald-600 text-white text-[14px] font-semibold px-4 py-2.5 shadow-xl flex items-center gap-2" style={{ animation: animate ? "mockToast .4s ease-out both" : undefined }}>
            <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center text-xs">✓</span>
            {scene.toast}
          </div>
        )}

        {/* Curseur */}
        {animate && target && (
          <div
            className="absolute pointer-events-none z-20"
            style={{
              left: 0,
              top: 0,
              transform: `translate(${cursor.x}px, ${cursor.y}px)`,
              transition: "transform 1s cubic-bezier(.45,.05,.25,1)",
            }}
          >
            {phase === "clicked" && (
              <span className="absolute -left-4 -top-4 w-8 h-8 rounded-full bg-amber-400/50" style={{ animation: "mockRipple .5s ease-out both" }} />
            )}
            <svg width="26" height="26" viewBox="0 0 24 24" className="drop-shadow-lg" style={{ transform: phase === "clicked" ? "scale(.86)" : undefined, transition: "transform .15s" }}>
              <path d="M4 2l15 10.5-6.6 1.2 3.9 7.3-2.9 1.5-3.9-7.4L4 20z" fill="#111827" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          </div>
        )}
      </div>

      <style>{`
        @keyframes mockPulse { 0%,100% { opacity: 1 } 50% { opacity: .55 } }
        @keyframes mockToast { from { opacity: 0; transform: translate(-50%, 8px) } to { opacity: 1; transform: translate(-50%, 0) } }
        @keyframes mockPop { from { opacity: 0; transform: scale(.96) } to { opacity: 1; transform: none } }
        @keyframes mockRipple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.8); opacity: 0 } }
      `}</style>
    </div>
  );
}

// ─── Rendu de l'écran ───────────────────────────────────────────────────────

/** L'écran seul (sans curseur ni surbrillance), en W × H : utilisé par le studio vidéo. */
export function MockFrame({ scene }: { scene: Scene }) {
  return <Frame scene={scene} />;
}

function Frame({ scene }: { scene: Scene }) {
  if (scene.view === "phone") return <PhoneFrame scene={scene} />;
  if (scene.view === "print") return <PrintFrame scene={scene} />;

  const menu = scene.menu && !MENU.includes(scene.menu) ? [...MENU, scene.menu] : MENU;
  return (
    <div className="absolute inset-0 flex flex-col bg-white">
      {/* Barre du navigateur */}
      <div className="h-8 bg-slate-200 flex items-center gap-1.5 px-3 flex-shrink-0">
        <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
        <span className="w-2.5 h-2.5 rounded-full bg-green-400" />
        <span className="ml-4 flex-1 max-w-[340px] h-5 rounded-md bg-white text-[10px] text-slate-400 flex items-center px-2">
          votre-agence.hajj-e.com/agency-admin
        </span>
      </div>
      <div className="flex flex-1 min-h-0">
        {/* Menu */}
        <div className="w-[168px] bg-brand-deep flex-shrink-0 py-3 px-2 space-y-0.5">
          <div className="flex items-center gap-2 px-2 pb-3 mb-1 border-b border-white/10">
            <span className="w-7 h-7 rounded-lg bg-gold-light text-brand-deep text-[10px] font-black flex items-center justify-center">VA</span>
            <span className="text-white text-[11px] font-bold leading-tight">Votre<br />Agence</span>
          </div>
          {menu.map((m) => (
            <div
              key={m}
              data-mock={m}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium ${
                m === scene.menu ? "bg-gold-light/15 text-gold-light" : "text-white/55"
              }`}
            >
              {m}
            </div>
          ))}
        </div>

        {/* Contenu */}
        <div className="flex-1 min-w-0 bg-gray-50 relative">
          <div className="h-11 bg-white border-b border-gray-100 flex items-center justify-end gap-3 px-4">
            <span className="w-6 h-6 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center">AD</span>
          </div>
          <div className="p-5 space-y-4">
            {scene.view !== "modal" && <Header scene={scene} />}
            {scene.view === "modal" ? (
              <ModalView scene={scene} />
            ) : (
              <Body scene={scene} />
            )}
          </div>
          <span data-mock="Aide" className="absolute right-4 bottom-4 z-10 flex items-center gap-1.5 rounded-full bg-primary text-white text-[12px] font-bold pl-2 pr-3.5 py-1.5 shadow-lg">
            <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center text-[11px]">?</span>
            Aide
          </span>
        </div>
      </div>
    </div>
  );
}

function Header({ scene }: { scene: Scene }) {
  return (
    <>
      <div className="flex items-center gap-3">
        <h3 className="flex-1 text-[20px] font-black text-gray-900 truncate">{scene.title}</h3>
        {scene.actions?.map((a, i) => (
          <span
            key={a}
            data-mock={a}
            className={`text-[12px] font-semibold rounded-lg px-3 py-1.5 whitespace-nowrap ${
              i === 0 ? "bg-primary text-white" : "bg-white border border-gray-200 text-gray-600"
            }`}
          >
            {a}
          </span>
        ))}
      </div>
      {scene.tabs && <Tabs tabs={scene.tabs} focus={scene.focus} />}
    </>
  );
}

function Tabs({ tabs, focus }: { tabs: string[]; focus?: string }) {
  const active = tabs.includes(focus ?? "") ? focus : tabs[0];
  return (
    <div className="flex gap-1 bg-white border border-gray-100 rounded-lg p-1 w-fit">
      {tabs.map((t) => (
        <span key={t} data-mock={t} className={`text-[11px] font-semibold px-3 py-1 rounded-md ${t === active ? "bg-primary text-white" : "text-gray-500"}`}>
          {t}
        </span>
      ))}
    </div>
  );
}

function Body({ scene }: { scene: Scene }) {
  switch (scene.view) {
    case "table":
      return (
        <div className="space-y-3">
          {scene.cards && <CardsView cards={scene.cards} />}
          <TableView rows={scene.rows ?? []} />
        </div>
      );
    case "cards":
      return <CardsView cards={scene.cards ?? []} />;
    case "form":
    case "detail":
      return (
        <div className="space-y-3">
          {scene.cards && <CardsView cards={scene.cards} />}
          <div className={`bg-white rounded-xl border border-gray-100 p-4 ${scene.view === "detail" ? "grid grid-cols-2 gap-x-6 gap-y-3" : "space-y-3"}`}>
            {(scene.fields ?? []).map((f) => (
              <Field key={f.label} label={f.label} value={f.value} boxed={scene.view === "form"} />
            ))}
          </div>
        </div>
      );
    default:
      return null;
  }
}

function TableView({ rows }: { rows: string[][] }) {
  if (!rows.length) return null;
  const [head, ...body] = rows;
  return (
    <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
      <div className="grid text-[10px] font-bold uppercase tracking-wider text-gray-400 px-4 py-2.5 border-b border-gray-50" style={{ gridTemplateColumns: `repeat(${head.length}, minmax(0,1fr))` }}>
        {head.map((h) => <span key={h} className="truncate">{h}</span>)}
      </div>
      {body.map((r, i) => (
        <div key={i} className="grid items-center text-[12px] text-gray-700 px-4 py-3 border-b border-gray-50 last:border-0" style={{ gridTemplateColumns: `repeat(${head.length}, minmax(0,1fr))` }}>
          {r.map((c, j) => (
            <span key={j} className={`truncate ${j === 0 ? "font-semibold text-gray-900" : ""}`}>
              <span data-mock={c} className="inline-block max-w-full truncate align-middle">{c}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function CardsView({ cards }: { cards: NonNullable<Scene["cards"]> }) {
  const cols = Math.min(4, Math.max(1, cards.length));
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {cards.map((c) => (
        <div key={c.label + c.value} data-mock={c.label} className={`rounded-xl border p-3.5 ${TONES[c.tone ?? "blue"]}`}>
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-70 truncate">{c.label}</p>
          <p className="text-[16px] font-black mt-1 leading-tight">{c.value}</p>
        </div>
      ))}
    </div>
  );
}

function Field({ label, value, boxed = true }: { label: string; value?: string; boxed?: boolean }) {
  return (
    <div data-mock={label}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1 truncate">{label}</p>
      {boxed ? (
        <div className="h-8 rounded-lg border border-gray-200 bg-white px-2.5 flex items-center text-[12px] text-gray-800 truncate">
          {value ? <span data-mock={value} className="truncate">{value}</span> : <span className="text-gray-300">…</span>}
        </div>
      ) : (
        <p data-mock={value} className="text-[13px] font-semibold text-gray-800 truncate">{value ?? "—"}</p>
      )}
    </div>
  );
}

function ModalView({ scene }: { scene: Scene }) {
  return (
    <div className="absolute inset-0 z-20 bg-gray-900/35 flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl shadow-2xl w-[440px] max-h-full overflow-hidden" style={{ animation: "mockPop .35s ease-out both" }}>
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
          <p className="text-[15px] font-black text-gray-900 truncate">{scene.title}</p>
          <span className="text-gray-300 text-lg">×</span>
        </div>
        <div className="p-5 space-y-3">
          {scene.tabs && <Tabs tabs={scene.tabs} focus={scene.focus} />}
          {scene.cards && <CardsView cards={scene.cards} />}
          {(scene.fields ?? []).map((f) => <Field key={f.label} label={f.label} value={f.value} />)}
          {scene.actions && (
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {scene.actions.map((a, i) => (
                <span
                  key={a}
                  data-mock={a}
                  className={`text-[12px] font-semibold rounded-lg px-3 py-1.5 ${
                    i === scene.actions!.length - 1 ? "bg-primary text-white" : "bg-white border border-gray-200 text-gray-600"
                  }`}
                >
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PrintFrame({ scene }: { scene: Scene }) {
  return (
    <div className="absolute inset-0 bg-slate-300 flex flex-col items-center pt-4">
      <div className="flex gap-2 mb-3">
        {scene.actions?.map((a) => (
          <span key={a} data-mock={a} className="text-[12px] font-semibold rounded-lg px-4 py-1.5 bg-primary text-white">{a}</span>
        ))}
      </div>
      <div className="bg-white w-[560px] flex-1 shadow-xl rounded-t-md p-7 space-y-4">
        <div className="flex items-center justify-between border-b-2 border-gray-800 pb-3">
          <span className="text-[13px] font-black">Votre Agence</span>
          <span className="text-[11px] font-bold uppercase text-gray-500">{scene.title}</span>
        </div>
        {scene.rows && <TableView rows={scene.rows} />}
        {scene.fields && (
          <div className="space-y-2">
            {scene.fields.map((f) => (
              <div key={f.label} className="flex justify-between text-[12px] border-b border-gray-100 pb-1.5">
                <span className="text-gray-500">{f.label}</span>
                <span data-mock={f.value} className="font-bold">{f.value}</span>
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-8 pt-6 text-[10px] text-gray-400">
          <div className="border-b border-gray-300 h-8">Signature agence</div>
          <div className="border-b border-gray-300 h-8">Signature</div>
        </div>
      </div>
    </div>
  );
}

function PhoneFrame({ scene }: { scene: Scene }) {
  return (
    <div className="absolute inset-0 bg-gradient-to-br from-slate-200 to-slate-300 flex items-center justify-center">
      <div className="w-[270px] h-[500px] rounded-[38px] bg-gray-900 p-2.5 shadow-2xl">
        <div className="w-full h-full rounded-[30px] bg-gray-50 overflow-hidden flex flex-col">
          <div className="h-7 flex items-center justify-center">
            <span className="w-16 h-4 rounded-full bg-gray-900" />
          </div>
          <div className="bg-primary text-white px-4 py-3">
            <p className="text-[14px] font-bold leading-tight">{scene.title}</p>
          </div>
          <div className="p-3 space-y-2.5 flex-1">
            {scene.cards?.map((c) => (
              <div key={c.label + c.value} data-mock={c.label} className={`rounded-xl border p-3 ${TONES[c.tone ?? "blue"]}`}>
                <p className="text-[9px] font-bold uppercase tracking-wider opacity-70">{c.label}</p>
                <p className="text-[12px] font-bold mt-0.5 leading-snug">{c.value}</p>
              </div>
            ))}
            {scene.fields?.map((f) => <Field key={f.label} label={f.label} value={f.value} />)}
            {scene.actions?.map((a) => (
              <div key={a} data-mock={a} className="text-center text-[12px] font-semibold rounded-xl py-2 bg-primary text-white">{a}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
