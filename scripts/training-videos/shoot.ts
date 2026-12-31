/**
 * Prise de vue du VRAI logiciel (agence démo « votre-agence ») pour les vidéos.
 *
 * Pour chaque étape d'un tutoriel (voir shots.ts) : on amène la page dans
 * l'état voulu, on photographie l'écran « avant », on mesure l'élément à
 * cliquer, puis — si l'étape le prévoit — on clique réellement et on
 * photographie l'écran « après » (fenêtre ouverte, page suivante…).
 * Rien n'est jamais enregistré : aucun bouton d'enregistrement n'est cliqué.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";
import { Browser, PAGE_HELPERS, type Cookie } from "./cdp";

export const DEMO_SLUG = "votre-agence";
export const BASE_URL = "http://localhost:3100";

/** Bureau : 1600 × 900 affiché à 120 % → images 1920 × 1080, textes bien lisibles. */
export const DESKTOP = { w: 1600, h: 900, scale: 1.2 };
/** Téléphone : 390 × 844 à 2× → images 780 × 1688. */
export const PHONE = { w: 390, h: 844, scale: 2 };

export type Act =
  | { click: string }
  | { follow: string }
  /** Clic qui change de page : on attend la nouvelle URL (jusqu'à 12 s). */
  | { open: string }
  | { type: [string, string] }
  | { select: [string, string] }
  | { scroll: string }
  | { goto: string }
  | { wait: number }
  | { eval: string }
  | { blur: true };

export type RealStep = {
  /** Page à ouvrir (sinon on reste là où l'étape précédente s'est arrêtée). */
  url?: string;
  device?: "desktop" | "phone";
  /** Qui est connecté (phone : pèlerin ou apporteur). */
  as?: "admin" | "pilgrim" | "partner" | "anon";
  /** Actions préparatoires avant la photo « avant ». */
  before?: Act[];
  /** Élément montré : le curseur s'y rend et clique. */
  target?: string;
  /** Clique réellement la cible et photographie l'écran « après ». */
  press?: boolean;
  /** Le clic change de page (attendre la navigation). */
  nav?: boolean;
  /** Actions supplémentaires après le clic, avant la photo « après ». */
  after?: Act[];
  /** Élément mis en valeur sur l'écran « après » (zoom). */
  afterTarget?: string;
  /** Pas de zoom caméra sur cette étape. */
  noZoom?: boolean;
};

export type Rect = { x: number; y: number; w: number; h: number };
export type ShotResult = {
  device: "desktop" | "phone";
  before: string;
  after?: string;
  target?: Rect | null;
  afterTarget?: Rect | null;
  size: { w: number; h: number };
  noZoom?: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── Sessions de l'agence démo ──────────────────────────────────────────────
const tokenCache = new Map<string, string>();

export async function demoCookies(who: "admin" | "pilgrim" | "partner"): Promise<Cookie[]> {
  if (!tokenCache.has(who)) {
    const prisma = new PrismaClient();
    try {
      const tenant = await prisma.tenant.findUnique({ where: { slug: DEMO_SLUG } });
      if (!tenant) throw new Error("agence démo absente : lancez scripts/training-videos/seed-demo.ts");
      const user =
        who === "admin"
          ? await prisma.user.findFirst({ where: { tenantId: tenant.id, role: "AGENCY_ADMIN" } })
          : who === "pilgrim"
            ? await prisma.user.findFirst({ where: { tenantId: tenant.id, name: "Fatouma Hassane" } })
            : await ensurePartnerAccount(prisma, tenant.id);
      if (!user) throw new Error(`compte démo ${who} introuvable`);
      const role = who === "admin" ? "AGENCY_ADMIN" : who === "pilgrim" ? "PILGRIM" : "PARTNER";
      const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? process.env.NEXTAUTH_SECRET);
      tokenCache.set(
        who,
        await new SignJWT({
          id: user.id, name: user.name, email: user.email, role,
          tenantId: tenant.id, tenantSlug: DEMO_SLUG, permissions: [],
        }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("6h").sign(secret),
      );
    } finally {
      await prisma.$disconnect();
    }
  }
  return [
    { name: "zam_session", value: tokenCache.get(who)! },
    { name: "zam_dev_tenant", value: DEMO_SLUG },
    { name: "zam_dev_mode", value: "tenant" },
  ];
}

/** Compte de l'apporteur démo (Imam Souleymane), créé par seed-demo.ts. */
async function ensurePartnerAccount(prisma: PrismaClient, tenantId: string) {
  const partner = await prisma.partner.findFirst({ where: { tenantId, code: "SOU-14" } });
  return partner?.accountId ? prisma.user.findUnique({ where: { id: partner.accountId } }) : null;
}

// ─── Actions ────────────────────────────────────────────────────────────────
const js = (v: unknown) => JSON.stringify(v);

/** Attend que la page soit stable : URL fixe, plus de « Chargement… » visible. */
export async function settle(b: Browser, max = 8000) {
  const t0 = Date.now();
  let last = "";
  let stableSince = Date.now();
  while (Date.now() - t0 < max) {
    await sleep(200);
    let state = "";
    try {
      state = await b.eval<string>(
        `document.readyState + "|" + location.href + "|" + (/Chargement/.test(document.body.innerText) ? "loading" : "")`,
      );
    } catch {
      state = "navigating";
    }
    if (state !== last) {
      last = state;
      stableSince = Date.now();
    } else if (!state.includes("loading") && state.startsWith("complete") && Date.now() - stableSince > 500) {
      break;
    }
  }
  await b.eval("document.fonts.ready.then(() => true)").catch(() => undefined);
}

export async function runActions(b: Browser, acts: Act[]) {
  for (const a of acts) {
    if ("goto" in a) {
      await b.goto(BASE_URL + a.goto);
      await settle(b);
      await b.eval(PAGE_HELPERS);
    } else if ("click" in a) {
      await b.eval(`window.__t.click(${js(a.click)})`);
      await sleep(400);
      await settle(b);
    } else if ("open" in a) {
      const href0 = await b.eval<string>("location.href");
      await b.eval(`window.__t.click(${js(a.open)})`);
      for (let k = 0; k < 80; k++) {
        await sleep(150);
        const h = await b.eval<string>("location.href").catch(() => "");
        if (h && h !== href0) break;
        if (k === 50) {
          // clic perdu (page pas encore prête) : on suit le lien directement
          const href = await b.eval<string>(`(window.__t.find(${js(a.open)}).closest("a") || {}).href || ""`).catch(() => "");
          if (href) await b.goto(href);
        }
      }
      await settle(b);
    } else if ("follow" in a) {
      // Lien qui s'ouvre d'habitude dans un nouvel onglet : on le suit ici
      const href = await b.eval<string>(`window.__t.find(${js(a.follow)}).closest("a").href`);
      await b.goto(href);
      await settle(b);
    } else if ("type" in a) {
      await b.eval(`window.__t.type(${js(a.type[0])}, ${js(a.type[1])})`);
      await sleep(350);
    } else if ("select" in a) {
      await b.eval(`window.__t.select(${js(a.select[0])}, ${js(a.select[1])})`);
      await sleep(500);
    } else if ("scroll" in a) {
      await b.eval(`window.__t.scroll(${js(a.scroll)})`);
      await sleep(400);
    } else if ("wait" in a) {
      await sleep(a.wait);
    } else if ("eval" in a) {
      await b.eval(a.eval);
      await sleep(300);
    } else if ("blur" in a) {
      await b.eval("window.__t.blur()");
    }
    await b.eval(PAGE_HELPERS); // la page a pu changer
  }
}

/** Habillage : les adresses locales deviennent celles de l'agence démo. */
const POLISH = `(() => {
  const fix = (v) => v.replace(/https?:\\/\\/localhost:\\d+/g, "https://votre-agence.hajj-e.com");
  document.querySelectorAll("input").forEach((i) => { if (/localhost:/.test(i.value)) i.value = fix(i.value); });
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) if (/localhost:/.test(n.nodeValue)) n.nodeValue = fix(n.nodeValue);
  return true;
})()`;

async function snap(b: Browser, file: string) {
  await b.eval(POLISH).catch(() => undefined);
  writeFileSync(file, await b.shot());
}

async function rectOf(b: Browser, loc: string | undefined, scale: number): Promise<Rect | null> {
  if (!loc) return null;
  const r = await b.eval<Rect>(`window.__t.rect(${js(loc)})`);
  return { x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale };
}

// ─── Prise de vue d'un tutoriel ─────────────────────────────────────────────
export async function shootTutorial(b: Browser, slug: string, steps: RealStep[], dir: string): Promise<ShotResult[]> {
  const results: ShotResult[] = [];
  let who: string | null = null;
  let device: string | null = null;
  for (const [i, s] of steps.entries()) {
    const dev = s.device ?? (s.as && s.as !== "admin" ? "phone" : "desktop");
    const as = s.as ?? "admin";
    const vp = dev === "phone" ? PHONE : DESKTOP;
    if (as !== who) {
      await b.setCookies(as === "anon" ? [{ name: "zam_dev_mode", value: "tenant" }] : await demoCookies(as));
      who = as;
    }
    if (dev !== device) {
      await b.viewport(vp.w, vp.h, vp.scale, dev === "phone");
      device = dev;
    }
    if (s.url) {
      await b.goto(BASE_URL + s.url);
      await settle(b);
      await b.eval(PAGE_HELPERS);
    }
    try {
      if (s.before) await runActions(b, s.before);
      if (s.target) await b.eval(
        `(() => { const e = window.__t.find(${js(s.target)}); const r = e.getBoundingClientRect();
          if (r.top < 60 || r.bottom > innerHeight - 20) e.scrollIntoView({ block: "center" }); return true; })()`,
      );
      await sleep(250);
      const target = await rectOf(b, s.target, vp.scale);
      const before = path.join(dir, `shot-${i + 1}-a.jpg`);
      await snap(b, before);
      const res: ShotResult = {
        device: dev, before, target, size: { w: vp.w * vp.scale, h: vp.h * vp.scale }, noZoom: s.noZoom,
      };
      if (s.press && s.target) {
        await runActions(b, [s.nav ? { open: s.target } : { click: s.target }]);
        await sleep(500);
        if (s.after) await runActions(b, s.after);
        res.afterTarget = await rectOf(b, s.afterTarget, vp.scale);
        res.after = path.join(dir, `shot-${i + 1}-b.jpg`);
        await snap(b, res.after);
      }
      results.push(res);
    } catch (e) {
      throw new Error(`${slug} étape ${i + 1} : ${e instanceof Error ? e.message : e}`);
    }
  }
  return results;
}
