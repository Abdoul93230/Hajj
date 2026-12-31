/**
 * Crée ou met à jour les offres d'une agence depuis un fichier offers.json
 * (une offre par slug : mise à jour si le slug existe déjà, sinon création).
 *
 *   npx tsx --env-file=.env scripts/tenants/apply-offers.ts scripts/tenants/addawa          # simulation
 *   npx tsx --env-file=.env scripts/tenants/apply-offers.ts scripts/tenants/addawa --apply  # écriture
 *
 * Ne supprime ni ne désactive aucune offre existante, et ne touche pas aux
 * réservations (leurs montants restent figés).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient, type OfferType } from "@prisma/client";

type OfferSpec = {
  slug: string;
  type: OfferType;
  titleFr: string;
  titleEn?: string;
  titleAr?: string;
  descFr: string;
  descEn?: string;
  descAr?: string;
  priceAdult: number;
  departureDate?: string | null;
  returnDate?: string | null;
  provisional?: boolean;
};
type Spec = { slug: string; seasonYear: number; offers: OfferSpec[] };

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const APPLY = args.includes("--apply");
if (!dir) {
  console.error("Usage : apply-offers.ts <dossier> [--apply]");
  process.exit(1);
}

const spec = JSON.parse(readFileSync(path.join(dir, "offers.json"), "utf8")) as Spec;
const prisma = new PrismaClient();

(async () => {
  const dbName = (process.env.DATABASE_URL ?? "").match(/\/([^/?]+)(\?|$)/)?.[1] ?? "?";
  const tenant = await prisma.tenant.findFirst({ where: { slug: spec.slug }, select: { id: true, name: true } });
  if (!tenant) throw new Error(`Agence introuvable : ${spec.slug}`);
  console.log(`Base : ${dbName} · agence : ${spec.slug} (${tenant.name}) · ${APPLY ? "ÉCRITURE" : "simulation (ajoutez --apply pour écrire)"}`);

  for (const o of spec.offers) {
    const data = {
      type: o.type,
      seasonYear: spec.seasonYear,
      titleFr: o.titleFr,
      titleEn: o.titleEn ?? null,
      titleAr: o.titleAr ?? null,
      descFr: o.descFr,
      descEn: o.descEn ?? null,
      descAr: o.descAr ?? null,
      priceAdult: o.priceAdult,
      departureDate: o.departureDate ? new Date(o.departureDate) : null,
      returnDate: o.returnDate ? new Date(o.returnDate) : null,
      provisional: o.provisional ?? true,
      active: true,
      currency: "FCFA",
    };
    const existing = await prisma.offer.findUnique({
      where: { tenantId_slug: { tenantId: tenant.id, slug: o.slug } },
      select: { id: true },
    });
    const price = o.priceAdult.toLocaleString("fr-FR");
    console.log(`  ${existing ? "mise à jour" : "création"} · ${o.type} · ${o.titleFr} · ${price} FCFA · saison ${spec.seasonYear}`);
    if (!APPLY) continue;
    if (existing) await prisma.offer.update({ where: { id: existing.id }, data });
    else await prisma.offer.create({ data: { ...data, tenantId: tenant.id, slug: o.slug } });
  }
  if (APPLY) console.log("✓ Offres appliquées.");
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
