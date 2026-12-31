/**
 * Applique la personnalisation d'une agence (nom, couleurs, logo, visuels,
 * textes fr/en/ar, sections masquées) à partir d'un dossier :
 *
 *   scripts/tenants/<agence>/branding.json   (+ les images qu'il référence)
 *
 *   npx tsx --env-file=.env scripts/tenants/apply-branding.ts scripts/tenants/addawa            # simulation
 *   npx tsx --env-file=.env scripts/tenants/apply-branding.ts scripts/tenants/addawa --apply    # écrit
 *
 * Sans --apply : rien n'est écrit, le script affiche ce qui changerait.
 * Avec --apply : le thème actuel est d'abord sauvegardé dans
 * <dossier>/backup-<slug>-<date>.json (pour revenir en arrière), les images
 * sont envoyées sur Cloudinary (hajj-platform/<tenantId>/branding/), puis le
 * thème est fusionné : seules les clés du fichier changent, le reste est gardé.
 *
 * La base visée est celle de DATABASE_URL : vérifiez le nom affiché.
 *
 * Aperçu local (base de dev) sur une autre agence, images intégrées sans envoi :
 *   … apply-branding.ts scripts/tenants/addawa --slug votre-agence --preview --apply
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";

type Localized = Record<"fr" | "en" | "ar", unknown>;
type BrandingFile = {
  slug: string;
  name?: string;
  /** clé du thème → fichier image du dossier (ex. logoUrl → logo.png) */
  assets?: Record<string, string>;
  theme: Record<string, unknown> & { content?: Record<string, Localized> };
};

const args = process.argv.slice(2);
const dir = path.resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--slug") ?? "");
const APPLY = args.includes("--apply");
const PREVIEW = args.includes("--preview");
/** --no-assets : ne renvoie pas les images (garde celles déjà en ligne). */
const NO_ASSETS = args.includes("--no-assets");
const SLUG = args.includes("--slug") ? args[args.indexOf("--slug") + 1] : undefined;

/** Envoi Cloudinary (mêmes identifiants que l'application : CLOUDINARY_*). */
async function upload(buffer: Buffer, folder: string, publicId: string): Promise<string> {
  const { v2: cloudinary } = await import("cloudinary");
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder, public_id: publicId, resource_type: "image", overwrite: true }, (err, res) =>
        err || !res ? reject(err ?? new Error("envoi Cloudinary échoué")) : resolve(res.secure_url),
      )
      .end(buffer);
  });
}

async function main() {
  const file = path.join(dir, "branding.json");
  if (!existsSync(file)) throw new Error(`introuvable : ${file}`);
  const spec = JSON.parse(readFileSync(file, "utf8")) as BrandingFile;
  if (SLUG) spec.slug = SLUG;
  if (PREVIEW && !/^hadj_oumra$/.test((process.env.DATABASE_URL ?? "").match(/\/([^/?]+)(\?|$)/)?.[1] ?? "")) {
    throw new Error("--preview est réservé à la base locale hadj_oumra");
  }

  const dbName = (process.env.DATABASE_URL ?? "").match(/\/([^/?]+)(\?|$)/)?.[1] ?? "?";
  console.log(`Base : ${dbName} · agence : ${spec.slug} · ${APPLY ? "ÉCRITURE" : "simulation (ajoutez --apply pour écrire)"}`);

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findUnique({ where: { slug: spec.slug } });
    if (!tenant) throw new Error(`agence « ${spec.slug} » introuvable dans la base ${dbName}`);
    const before = (tenant.theme && typeof tenant.theme === "object" ? tenant.theme : {}) as Record<string, unknown>;

    // Images : vérifiées en simulation, envoyées seulement avec --apply
    const assetUrls: Record<string, string> = {};
    for (const [key, name] of Object.entries(NO_ASSETS ? {} : spec.assets ?? {})) {
      const p = path.join(dir, name);
      if (!existsSync(p)) throw new Error(`image introuvable : ${p}`);
      if (!APPLY) {
        assetUrls[key] = `(envoi de ${name})`;
        continue;
      }
      if (PREVIEW) {
        const mime = name.endsWith(".png") ? "image/png" : "image/jpeg";
        assetUrls[key] = `data:${mime};base64,${readFileSync(p).toString("base64")}`;
        continue;
      }
      assetUrls[key] = await upload(readFileSync(p), `hajj-platform/${tenant.id}/branding`, `${key}-${Date.now()}`);
    }

    const { content: contentPatch = {}, ...themePatch } = spec.theme;
    const prevContent = (before.content && typeof before.content === "object" ? before.content : {}) as Record<string, unknown>;
    const next: Record<string, unknown> = {
      ...before,
      ...themePatch,
      ...assetUrls,
      content: { ...prevContent, ...contentPatch },
    };

    // Résumé
    console.log(`Nom : ${tenant.name} → ${spec.name ?? tenant.name}`);
    for (const k of [...Object.keys(themePatch), ...Object.keys(assetUrls)]) {
      const a = JSON.stringify(before[k] ?? null);
      const b = JSON.stringify(next[k]);
      if (a !== b) console.log(`  ${k} : ${a.slice(0, 60)} → ${b.slice(0, 60)}`);
    }
    const changedTexts = Object.keys(contentPatch).filter((k) => JSON.stringify(prevContent[k]) !== JSON.stringify(contentPatch[k]));
    console.log(`  textes : ${changedTexts.length} modifiés sur ${Object.keys(contentPatch).length}`);

    if (!APPLY) return;
    const backup = path.join(dir, `backup-${spec.slug}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync(backup, JSON.stringify({ name: tenant.name, theme: before }, null, 1));
    console.log(`Sauvegarde : ${backup}`);
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: { name: spec.name ?? tenant.name, theme: next as Prisma.InputJsonValue },
    });
    console.log("✓ Personnalisation appliquée.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
