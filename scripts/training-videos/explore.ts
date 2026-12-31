/**
 * Repérage des pages de l'agence démo : capture + inventaire des éléments.
 *
 *   npx tsx --env-file=.env scripts/training-videos/explore.ts jobs.json
 *   jobs.json = [{ "name": "voy", "url": "/agency-admin/voyages", "acts": [...], "as": "admin|pilgrim|partner|anon", "phone": false }]
 *
 * Le serveur doit tourner sur le port 3100 (TRAINING_STUDIO=1 DEV_DEFAULT_TENANT=votre-agence npx next start -p 3100).
 * Sortie : videos-formation/.work/explore/<name>.png et .txt
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Browser, PAGE_HELPERS } from "./cdp";
import { BASE_URL, DESKTOP, PHONE, demoCookies, runActions, settle, type Act } from "./shoot";

type Job = { name: string; url: string; acts?: Act[]; as?: "admin" | "pilgrim" | "partner" | "anon"; phone?: boolean };
const OUT = path.join(process.cwd(), "videos-formation/.work/explore");

async function main() {
  const jobs = JSON.parse(readFileSync(process.argv[2], "utf8")) as Job[];
  mkdirSync(OUT, { recursive: true });
  const b = new Browser();
  await b.open(path.join(OUT, "profile"), [], 9350);
  try {
    for (const j of jobs) {
      try {
        const who = j.as ?? "admin";
        await b.setCookies(who === "anon" ? [{ name: "zam_dev_mode", value: "tenant" }] : await demoCookies(who));
        const phone = j.phone ?? (who !== "admin");
        if (phone) await b.viewport(PHONE.w, PHONE.h, PHONE.scale, true);
        else await b.viewport(DESKTOP.w, DESKTOP.h, DESKTOP.scale);
        await b.goto(BASE_URL + j.url);
        await settle(b);
        await b.eval(PAGE_HELPERS);
        if (j.acts) await runActions(b, j.acts);
        writeFileSync(path.join(OUT, `${j.name}.png`), await b.shot("png"));
        writeFileSync(path.join(OUT, `${j.name}.txt`), await b.eval<string>("window.__t.inventory()"));
        console.log("ok", j.name);
      } catch (e) {
        console.log("✗", j.name, e instanceof Error ? e.message : e);
      }
    }
  } finally {
    b.close();
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
