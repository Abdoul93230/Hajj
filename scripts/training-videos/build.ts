/**
 * Fabrique les vidéos MP4 des tutoriels de formation (à publier sur YouTube).
 *
 *   npx next build                                   (une fois, après toute modification)
 *   npx tsx --env-file=.env scripts/training-videos/build.ts [options] [slug…]
 *
 * Options :
 *   --voice henri|denise   voix off (défaut : henri)
 *   --music <fichier.mp3>  musique de fond (défaut : MUSIC_DEFAULT ci-dessous)
 *   --force                refait aussi les vidéos déjà produites
 *
 * Pour chaque tutoriel : voix (edge-tts) → minutage → capture image par image
 * du studio (/agency-admin/formation-studio/<slug>) dans Chrome → mixage voix +
 * clics + musique atténuée sous la voix → MP4 1080p + miniature YouTube.
 * Sortie : videos-formation/ (ignoré par git) + youtube.md (titres, descriptions,
 * chapitres à copier dans YouTube).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Browser as ShotBrowser } from "./cdp";
import { DEMO_SLUG, demoCookies, shootTutorial, type ShotResult } from "./shoot";
import { SHOTS } from "./shots";
import { THEMES, tutorialsOfTheme, type Tutorial } from "../../src/lib/training";
import type { StudioSegment, StudioTimeline } from "../../src/app/(agency-admin)/agency-admin/formation-studio/[slug]/Studio";

// ─── Réglages ───────────────────────────────────────────────────────────────
const ROOT = process.cwd();
const OUT = path.join(ROOT, "videos-formation");
const WORK = path.join(OUT, ".work");
const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;
const FPS = 30;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const MUSIC_DEFAULT = "C:/Users/admin/Desktop/PERSO/Ihambaoba/videos/musique-baobab-kora-originale.mp3";
const VOICES: Record<string, string> = { henri: "fr-FR-HenriNeural", denise: "fr-FR-DeniseNeural" };

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const FORCE = args.includes("--force");
const VOICE = VOICES[opt("voice") ?? "henri"] ?? VOICES.henri;
const MUSIC = opt("music") ?? MUSIC_DEFAULT;
const ONLY = args.filter((a, i) => !a.startsWith("--") && !["--voice", "--music"].includes(args[i - 1] ?? ""));

// Tous les tutoriels, dans l'ordre du Centre de formation
const ORDERED: Tutorial[] = THEMES.flatMap((th) => tutorialsOfTheme(th.key));

// ─── Prononciation (voix uniquement : les sous-titres gardent l'orthographe) ─
const PRONOUNCE: [RegExp, string][] = [
  [/hajj-e\.com/gi, "hadj-i point com"],
  [/\bhajj-e\b/gi, "hadj-i"],
  [/\bHajj\b/g, "Hadj"],
  [/\bFCFA\b/g, "francs CFA"],
  [/\bPNR\b/g, "P N R"],
  [/\bQR\b/g, "Q R"],
  [/\bCNI\b/g, "C N I"],
  [/½/g, "la moitié du"],
  [/→/g, ", puis"],
  [/\s*·\s*/g, ", "],
];
const pronounce = (s: string) => PRONOUNCE.reduce((acc, [re, to]) => acc.replace(re, to), s);
const splitSentences = (s: string) => s.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);
const ensureDot = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : s.trim() + ".");

type Narration = { id: string; kind: StudioSegment["kind"]; step?: number; text: string };

function narrationOf(t: Tutorial): Narration[] {
  const tip = t.tips?.[0];
  return [
    { id: "intro", kind: "intro", text: `${ensureDot(t.title)} ${ensureDot(t.summary)}` },
    ...t.steps.map((s, i) => ({ id: `step-${i + 1}`, kind: "step" as const, step: i, text: ensureDot(s.say ?? s.text) })),
    {
      id: "outro",
      kind: "outro",
      text: tip ? `Et voilà ! Petite astuce : ${ensureDot(tip)} À vous de jouer !` : "Et voilà ! À vous de jouer !",
    },
  ];
}

// ─── Outils ─────────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function run(cmd: string, argv: string[], opts: { input?: string } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, argv, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${code}\n${err.slice(-2000)}`))));
    if (opts.input) p.stdin.end(opts.input);
    else p.stdin.end();
  });
}

async function duration(file: string): Promise<number> {
  const out = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Math.round(parseFloat(out.trim()) * 1000);
}

// ─── 1. Voix ────────────────────────────────────────────────────────────────
async function makeVoices(t: Tutorial, dir: string) {
  const jobs: { text: string; out: string; voice: string }[] = [];
  for (const n of narrationOf(t)) {
    const out = path.join(dir, n.id);
    const tts = pronounce(n.text);
    const hash = createHash("sha1").update(VOICE + "\n" + tts).digest("hex").slice(0, 12);
    const meta = out + ".json";
    const ok = existsSync(out + ".mp3") && existsSync(meta) && JSON.parse(readFileSync(meta, "utf8")).hash === hash;
    if (!ok) jobs.push({ text: tts, out, voice: VOICE });
    writeFileSync(out + ".hash", hash);
  }
  if (jobs.length) {
    const jobsFile = path.join(dir, "voice-jobs.json");
    writeFileSync(jobsFile, JSON.stringify(jobs));
    await run("python", ["-X", "utf8", path.join(ROOT, "scripts/training-videos/voice.py"), jobsFile]);
    for (const j of jobs) {
      const meta = JSON.parse(readFileSync(j.out + ".json", "utf8"));
      meta.hash = readFileSync(j.out + ".hash", "utf8");
      writeFileSync(j.out + ".json", JSON.stringify(meta));
    }
  }
}

// ─── 2. Minutage ────────────────────────────────────────────────────────────
type Placed = { file: string; at: number };

async function makeTimeline(t: Tutorial, dir: string, shots: ShotResult[] | null) {
  const segments: StudioSegment[] = [];
  const voices: Placed[] = [];
  const clicks: number[] = [];
  let cursor = 0;
  for (const n of narrationOf(t)) {
    const file = path.join(dir, n.id + ".mp3");
    const v = await duration(file);
    const voiceAt = n.kind === "intro" ? 900 : n.kind === "outro" ? 900 : 700;
    const dur =
      n.kind === "intro" ? Math.max(4200, voiceAt + v + 1000)
      : n.kind === "outro" ? voiceAt + v + 2400
      : Math.max(3600, voiceAt + v + 900);
    const start = cursor;
    const tts = JSON.parse(readFileSync(path.join(dir, n.id + ".json"), "utf8")).sentences as { s: number; e: number; text: string }[];
    const original = splitSentences(n.text);
    const sentences = tts.map((s, i) => ({
      s: start + voiceAt + s.s,
      e: start + voiceAt + s.e,
      text: tts.length === original.length ? original[i] : s.text,
    }));
    if (!sentences.length) sentences.push({ s: start + voiceAt, e: start + voiceAt + v, text: n.text });
    const seg: StudioSegment = { kind: n.kind, step: n.step, start, dur, sentences };
    if (n.kind === "step" && shots?.[n.step!]) seg.shot = embedShot(shots[n.step!]);
    if (n.kind === "step" && (shots ? shots[n.step!]?.target : t.steps[n.step!].scene.focus)) {
      seg.click = start + 1450;
      clicks.push(seg.click);
    }
    segments.push(seg);
    voices.push({ file, at: start + voiceAt });
    cursor += dur;
  }
  const timeline: StudioTimeline = { total: cursor, segments };
  if (shots?.[0]) timeline.introImage = dataUrl(shots[0].before);
  return { timeline, voices, clicks };
}

const dataUrl = (file: string) => `data:image/jpeg;base64,${readFileSync(file).toString("base64")}`;
const embedShot = (s: ShotResult) => ({
  ...s,
  before: dataUrl(s.before),
  after: s.after ? dataUrl(s.after) : undefined,
  target: s.target ?? undefined,
  afterTarget: s.afterTarget ?? undefined,
});

// ─── 3. Chrome (protocole DevTools) ─────────────────────────────────────────
class Browser {
  private proc!: ChildProcess;
  private ws!: WebSocket;
  private id = 0;
  private pending = new Map<number, (v: { result?: Record<string, unknown>; error?: { message: string } }) => void>();

  async open(profile: string, cookie: string) {
    this.proc = spawn(CHROME, [
      "--headless=new", "--remote-debugging-port=9334", `--user-data-dir=${profile}`,
      "--window-size=1920,1080", "--hide-scrollbars", "--force-device-scale-factor=1",
      "--mute-audio", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-gpu", "--disable-extensions",
      "--no-first-run", "--disable-features=Translate,BackForwardCache,CalculateNativeWinOcclusion", "about:blank",
    ], { stdio: "ignore" });
    let pages: { type: string; webSocketDebuggerUrl: string }[] = [];
    for (let i = 0; i < 60 && !pages.length; i++) {
      try {
        pages = ((await (await fetch("http://127.0.0.1:9334/json")).json()) as typeof pages).filter((p) => p.type === "page");
      } catch {
        await sleep(250);
      }
    }
    this.ws = new WebSocket(pages[0].webSocketDebuggerUrl);
    await new Promise((r) => (this.ws.onopen = r));
    this.ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.id && this.pending.has(d.id)) {
        this.pending.get(d.id)!(d);
        this.pending.delete(d.id);
      }
    };
    await this.send("Page.enable");
    await this.send("Network.enable");
    for (const [name, value] of [["zam_session", cookie], ["zam_dev_mode", "tenant"]]) {
      await this.send("Network.setCookie", { name, value, domain: "localhost", path: "/" });
    }
    await this.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  }

  send(method: string, params: Record<string, unknown> = {}) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const i = ++this.id;
      this.pending.set(i, (d) => (d.error ? reject(new Error(`${method}: ${d.error.message}`)) : resolve(d.result ?? {})));
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }

  async eval<T>(expression: string): Promise<T> {
    const r = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  async shot(format: "jpeg" | "png" = "jpeg") {
    const r = (await this.send("Page.captureScreenshot", { format, quality: format === "jpeg" ? 93 : undefined, optimizeForSpeed: true })) as { data: string };
    return Buffer.from(r.data, "base64");
  }

  close() {
    try { this.ws.close(); } catch { /* déjà fermé */ }
    this.proc.kill();
  }
}

async function record(browser: Browser, t: Tutorial, timeline: StudioTimeline, videoFile: string, thumbFile: string) {
  await browser.send("Page.navigate", { url: `${BASE_URL}/agency-admin/formation-studio/${t.slug}` });
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    try {
      if ((await browser.eval<string>("document.documentElement.dataset.studioReady || ''")) === "1") break;
    } catch { /* navigation en cours */ }
    if (i === 119) throw new Error("studio introuvable : serveur lancé avec TRAINING_STUDIO=1 ?");
  }
  await browser.eval("document.fonts.ready.then(() => true)");
  await browser.eval(`window.__studio.setTimeline(${JSON.stringify(timeline)})`);

  // Miniature YouTube : l'écran-titre une fois tout apparu
  await browser.eval(`window.__studio.render(2200)`);
  writeFileSync(thumbFile + ".png", await browser.shot("png"));
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", thumbFile + ".png", "-vf", "scale=1280:720", "-q:v", "2", thumbFile]);
  rmSync(thumbFile + ".png", { force: true });

  const ff = spawn("ffmpeg", [
    "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), videoFile,
  ], { stdio: ["pipe", "ignore", "inherit"] });
  const done = new Promise<void>((res, rej) => ff.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg vidéo " + c)))));
  const write = (buf: Buffer) =>
    new Promise<void>((res) => (ff.stdin.write(buf) ? res() : ff.stdin.once("drain", () => res())));

  const frames = Math.ceil((timeline.total / 1000) * FPS);
  let lastKey = "";
  let last: Buffer | null = null;
  let shots = 0;
  const t0 = Date.now();
  let tRender = 0;
  let tShot = 0;
  for (let f = 0; f < frames; f++) {
    const a0 = Date.now();
    const key = await browser.eval<string>(`window.__studio.render(${(f * 1000) / FPS})`);
    tRender += Date.now() - a0;
    if (key !== lastKey || !last) {
      const b0 = Date.now();
      last = await browser.shot();
      tShot += Date.now() - b0;
      lastKey = key;
      shots++;
    }
    await write(last);
    if (f % FPS === 0) console.log(`    images ${f}/${frames} · captures ${shots} · ${((Date.now() - t0) / 1000).toFixed(0)} s (rendu ${tRender} ms, captures ${tShot} ms)`);
  }
  ff.stdin.end();
  await done;
  process.stdout.write(`\r    images ${frames}/${frames} (captures ${shots})   \n`);
}

// ─── 4. Mixage et assemblage ────────────────────────────────────────────────
async function mix(videoFile: string, out: string, total: number, voices: Placed[], clicks: number[], clickWav: string) {
  const T = (total / 1000).toFixed(3);
  const inputs = ["-i", videoFile, "-stream_loop", "-1", "-i", MUSIC, "-i", clickWav];
  voices.forEach((v) => inputs.push("-i", v.file));
  const f: string[] = [];
  f.push(`[1:a]atrim=0:${T},asetpts=N/SR/TB,volume=0.22,afade=t=in:d=1.5,afade=t=out:st=${(total / 1000 - 3).toFixed(3)}:d=3[mus]`);
  voices.forEach((v, i) => f.push(`[${3 + i}:a]adelay=delays=${v.at}:all=1[v${i}]`));
  f.push(`${voices.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voices.length}:normalize=0:duration=longest,apad=whole_dur=${T}[voice]`);
  f.push(`[voice]asplit=2[vsc][vout]`);
  f.push(`[mus][vsc]sidechaincompress=threshold=0.015:ratio=7:attack=20:release=450[duck]`);
  let last = "[duck][vout]";
  let n = 2;
  if (clicks.length) {
    f.push(`[2:a]asplit=${clicks.length}${clicks.map((_, i) => `[c${i}]`).join("")}`);
    clicks.forEach((c, i) => f.push(`[c${i}]adelay=delays=${c}:all=1[cd${i}]`));
    f.push(`${clicks.map((_, i) => `[cd${i}]`).join("")}amix=inputs=${clicks.length}:normalize=0[sfx]`);
    last += "[sfx]";
    n = 3;
  }
  f.push(`${last}amix=inputs=${n}:normalize=0:duration=first,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]`);
  await run("ffmpeg", [
    "-y", "-loglevel", "error", ...inputs, "-filter_complex", f.join(";"),
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2",
    "-t", T, "-movflags", "+faststart", out,
  ]);
}

async function startServer(): Promise<ChildProcess | null> {
  try {
    const r = await fetch(`${BASE_URL}/agency-admin/formation-studio/${ORDERED[0].slug}`, { redirect: "manual" });
    if (r.status !== 404) return null; // déjà lancé avec le studio
    throw new Error(`le port ${PORT} est occupé par un serveur sans TRAINING_STUDIO=1`);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("le port")) throw e;
  }
  const p = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], {
    env: { ...process.env, TRAINING_STUDIO: "1", DEV_DEFAULT_TENANT: DEMO_SLUG },
    stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    try {
      await fetch(BASE_URL, { redirect: "manual" });
      return p;
    } catch { /* démarrage */ }
  }
  throw new Error("le serveur ne démarre pas (avez-vous lancé « npx next build » ?)");
}

// ─── Programme ──────────────────────────────────────────────────────────────
async function main() {
  if (!existsSync(MUSIC)) throw new Error(`musique introuvable : ${MUSIC}`);
  mkdirSync(WORK, { recursive: true });
  const list = ORDERED.map((t, i) => ({ t, n: String(i + 1).padStart(2, "0") })).filter(
    ({ t }) => !ONLY.length || ONLY.includes(t.slug),
  );
  if (!list.length) throw new Error("aucun tutoriel ne correspond");

  const clickWav = path.join(WORK, "click.wav");
  if (!existsSync(clickWav)) {
    await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i",
      "aevalsrc='0.55*sin(2*PI*1900*t)*exp(-75*t)+0.35*sin(2*PI*950*t)*exp(-55*t)':s=48000:d=0.12", clickWav]);
  }

  const server = await startServer();
  const browser = new Browser();
  await browser.open(path.join(WORK, "chrome-profile"), (await demoCookies("admin"))[0].value);
  // Second Chrome : prises de vue du vrai logiciel (agence démo)
  const shooter = new ShotBrowser();
  await shooter.open(path.join(WORK, "chrome-shoot"), await demoCookies("admin"), 9336);
  const youtube: string[] = [];
  const failed: string[] = [];
  try {
    for (const { t, n } of list) {
      const name = `${n}-${t.slug}`;
      const final = path.join(OUT, `${name}.mp4`);
      const dir = path.join(WORK, t.slug);
      mkdirSync(dir, { recursive: true });
      console.log(`\n▶ ${name} — ${t.title}`);
      await makeVoices(t, dir);
      const plan = SHOTS[t.slug];
      if (plan && plan.length !== t.steps.length) throw new Error(`${t.slug} : ${plan.length} prises pour ${t.steps.length} étapes`);
      const todo = FORCE || !existsSync(final);
      let shots: ShotResult[] | null = null;
      if (plan && todo) {
        console.log(`    prises de vue (${plan.length})`);
        for (let attempt = 1; !shots; attempt++) {
          try {
            shots = await shootTutorial(shooter, t.slug, plan, dir);
          } catch (e) {
            const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
            if (attempt >= 3) {
              console.log(`    ✗ abandon : ${msg}`);
              failed.push(`${name} : ${msg}`);
              break;
            }
            console.log(`    nouvel essai (${msg})`);
            await sleep(2000);
          }
        }
        if (!shots) continue;
      }
      const { timeline, voices, clicks } = await makeTimeline(t, dir, shots);
      writeFileSync(path.join(dir, "timeline.json"), JSON.stringify(timeline, (k, v) => (typeof v === "string" && v.startsWith("data:") ? "…" : v), 1));
      if (todo) {
        const silent = path.join(dir, "video.mp4");
        await record(browser, t, timeline, silent, path.join(OUT, `${name}.jpg`));
        await mix(silent, final, timeline.total, voices, clicks, clickWav);
        rmSync(silent, { force: true }); // brouillon sans son : inutile une fois mixé
        console.log(`    ✓ ${path.relative(ROOT, final)} (${fmt(timeline.total)})`);
      } else {
        console.log("    déjà produite (--force pour refaire)");
      }
      youtube.push(youtubeBlock(t, name, timeline));
    }
  } finally {
    browser.close();
    shooter.close();
    server?.kill();
  }
  if (failed.length) console.log(`\n✗ Non fabriquées :\n  ${failed.join("\n  ")}`);
  if (!ONLY.length && !failed.length) {
    writeFileSync(path.join(OUT, "youtube.md"), `# Vidéos de formation hajj-e — fiches YouTube\n\n${youtube.join("\n\n---\n\n")}\n`);
    console.log(`\nFiches YouTube : ${path.relative(ROOT, path.join(OUT, "youtube.md"))}`);
  }
}

function youtubeBlock(t: Tutorial, name: string, tl: StudioTimeline) {
  const theme = THEMES.find((th) => th.key === t.theme)!;
  const chapters = [
    "0:00 Introduction",
    ...tl.segments.filter((s) => s.kind === "step").map((s) => `${fmt(s.start)} ${t.steps[s.step!].title}`),
    `${fmt(tl.segments[tl.segments.length - 1].start)} À vous de jouer`,
  ];
  return [
    `## ${name}`,
    "",
    `**Fichiers :** \`${name}.mp4\` + miniature \`${name}.jpg\``,
    "",
    `**Titre :** ${t.title} | Formation hajj-e (${theme.title})`.slice(0, 120),
    "",
    "**Description :**",
    "",
    "```",
    `${t.summary}`,
    "",
    `Tutoriel ${t.minutes} min · ${theme.title}`,
    "",
    "Au programme :",
    ...chapters,
    "",
    ...(t.tips?.length ? ["Astuces :", ...t.tips.map((x) => `• ${x}`), ""] : []),
    "Retrouvez tous les tutoriels dans le menu « Formation » de votre espace agence hajj-e.",
    "```",
    "",
    `**Tags :** hajj-e, formation, tutoriel, agence hajj, agence omra, ${theme.title.toLowerCase()}, ${t.keywords.slice(0, 6).join(", ")}`,
    "",
    `**Lien à coller ensuite dans** \`src/lib/training/videos.ts\` → \`"${t.slug}": "https://youtu.be/…"\``,
  ].join("\n");
}

main().catch((e) => {
  console.error("\n✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
