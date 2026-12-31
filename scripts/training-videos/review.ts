/**
 * Contrôle des prises de vue sans fabriquer de vidéo :
 *   npx tsx --env-file=.env scripts/training-videos/review.ts [slug…]
 * Écrit videos-formation/.work/review/<slug>/shot-N-a|b.jpg + planche.jpg
 * (cible entourée en rouge, cible « après » en bleu).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { Browser } from "./cdp";
import { demoCookies, shootTutorial } from "./shoot";
import { SHOTS } from "./shots";

async function main() {
  const only = process.argv.slice(2);
  const slugs = Object.keys(SHOTS).filter((s) => !only.length || only.includes(s));
  const b = new Browser();
  await b.open(path.join(process.cwd(), "videos-formation/.work/chrome-review"), await demoCookies("admin"), 9335);
  try {
    for (const slug of slugs) {
      const dir = path.join(process.cwd(), "videos-formation/.work/review", slug);
      mkdirSync(dir, { recursive: true });
      try {
        const res = await shootTutorial(b, slug, SHOTS[slug], dir);
        writeFileSync(path.join(dir, "shots.json"), JSON.stringify(res, null, 1));
        spawnSync("python", ["-X", "utf8", path.join(process.cwd(), "scripts/training-videos/sheet.py"), dir], { stdio: "inherit" });
        console.log("ok", slug);
      } catch (e) {
        console.log("✗", e instanceof Error ? e.message : e);
      }
    }
  } finally {
    b.close();
  }
}
main();
