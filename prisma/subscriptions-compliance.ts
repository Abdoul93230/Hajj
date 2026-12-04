// ─────────────────────────────────────────────────────────────────────────────
// CONFORMITÉ ABONNEMENTS — met les agences EXISTANTES en règle avec le système
// d'abonnement par saison (src/lib/subscription.ts), sans rien casser.
//
// Pour chaque agence qui n'a encore AUCUN abonnement (« à régulariser ») :
//   · une SAISON PASSÉE contenant des pèlerins  → abonnement « Reprise de
//     l'existant » (LEGACY), du 1er janvier au 31 décembre, montant 0 ;
//   · la SAISON EN COURS                         → LEGACY jusqu'au 31 décembre,
//     ou TRIAL (essai) si l'agence était au statut TRIAL ;
//   · pack = Tenant.plan actuel (ancienne grille convertie : Découverte → 50,
//     Pro → 100, Élite → Réseau), quotas et crédit SMS copiés depuis src/lib/plans.ts ;
//   · DROITS ACQUIS : si une saison compte déjà plus de pèlerins que le quota de
//     la formule, l'écart est accordé en extension (extraPilgrims) — aucune
//     agence ne se retrouve « hors quota » du jour au lendemain. (--no-grandfather
//     pour ne pas l'accorder : l'agence ne pourra simplement plus en ajouter.)
//   · un essai déjà terminé reçoit au moins RUNWAY_DAYS jours pour régulariser ;
//   · statut TRIAL → ACTIVE (l'essai est désormais porté par l'abonnement).
//
// Mise en service (frais uniques) : toute agence existante dont la mise en
// service n'est ni encaissée ni renseignée est marquée OFFERTE (« client
// historique ») — la grille du 04/12/2026 ne s'applique qu'aux nouvelles
// agences. --no-waive-activation pour la laisser « à encaisser ».
//
// Garanties : ne supprime RIEN, ne touche à AUCUN pèlerin, idempotent (une agence
// qui a déjà un abonnement est ignorée), simulation par défaut.
//
// Usage :
//   npm run compliance:subscriptions                     # simulation (rapport)
//   npm run compliance:subscriptions -- --apply          # écriture en base
//   npm run compliance:subscriptions -- --apply --tenant=zam
//   npm run compliance:subscriptions -- --no-grandfather
//   npm run compliance:subscriptions -- --no-waive-activation
// ─────────────────────────────────────────────────────────────────────────────

import { PrismaClient, type Plan } from "@prisma/client";
import { PLANS, normalizePlan, planName, seasonBounds } from "../src/lib/plans";

const prisma = new PrismaClient();

const PLATFORM_SLUG = "__platform__";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Délai minimal laissé à une agence dont l'essai est déjà terminé. */
const RUNWAY_DAYS = 15;
const DEFAULT_TRIAL_DAYS = 30;

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const GRANDFATHER = !args.includes("--no-grandfather");
const WAIVE_ACTIVATION = !args.includes("--no-waive-activation");
const ONLY_TENANT = args.find((a) => a.startsWith("--tenant="))?.split("=")[1] ?? null;

type PlannedSubscription = {
  seasonYear: number;
  plan: Plan;
  kind: "LEGACY" | "TRIAL";
  startsAt: Date;
  endsAt: Date;
  pilgrimQuota: number | null;
  extraPilgrims: number;
  smsIncluded: number | null;
  notes: string;
  /** Pour le rapport. */
  pilgrims: number;
  overQuota: number;
};

function d(date: Date) {
  return date.toLocaleDateString("fr-FR");
}

async function main() {
  const now = new Date();
  const currentYear = now.getFullYear();

  console.log("\n══ Conformité des abonnements ══════════════════════════════════════");
  console.log(APPLY ? "Mode : ÉCRITURE EN BASE (--apply)" : "Mode : SIMULATION (rien n'est écrit — ajoutez --apply)");
  console.log(`Droits acquis sur les dépassements : ${GRANDFATHER ? "oui" : "non (--no-grandfather)"}`);
  if (ONLY_TENANT) console.log(`Agence ciblée : ${ONLY_TENANT}`);

  const auditor = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN", tenant: { slug: PLATFORM_SLUG } },
  });

  const tenants = await prisma.tenant.findMany({
    where: { status: { not: "PLATFORM" }, ...(ONLY_TENANT && { slug: ONLY_TENANT }) },
    orderBy: { createdAt: "asc" },
  });

  const totals = {
    scanned: 0, alreadyCompliant: 0, regularised: 0, subscriptions: 0, grandfathered: 0, overQuota: 0,
    activationWaived: 0,
  };

  // Tenant plateforme : reflet de formule de l'ancienne grille → pack Réseau
  const platform = await prisma.tenant.findUnique({ where: { slug: PLATFORM_SLUG }, select: { id: true, plan: true } });
  if (platform && platform.plan !== normalizePlan(platform.plan)) {
    console.log(`Tenant plateforme : formule ${platform.plan} → ${normalizePlan(platform.plan)}`);
    if (APPLY) {
      await prisma.tenant.update({ where: { id: platform.id }, data: { plan: normalizePlan(platform.plan) } });
    }
  }

  for (const tenant of tenants) {
    totals.scanned++;
    const existing = await prisma.subscription.count({ where: { tenantId: tenant.id } });
    console.log(`\n▸ ${tenant.name} (${tenant.slug}) — statut ${tenant.status}, formule ${planName(tenant.plan)}`);

    // ── Mise en service : clients historiques = offerte ──────────────────
    const activationUnset =
      !tenant.activationPaidAt && !tenant.activationWaived && tenant.activationPrice === null;
    if (activationUnset && WAIVE_ACTIVATION) {
      totals.activationWaived++;
      console.log("  · mise en service : offerte (client historique)");
      if (APPLY) {
        await prisma.tenant.update({
          where: { id: tenant.id },
          data: {
            activationWaived: true,
            activationPrice: 0,
            activationNote: "Client historique : mise en service offerte (grille du 04/12/2026).",
          },
        });
      }
    }

    if (existing > 0) {
      totals.alreadyCompliant++;
      console.log(`  ✔ déjà conforme (${existing} abonnement(s)) — ignorée`);
      continue;
    }

    // Pèlerins actifs par saison (même règle que le quota : année du createdAt)
    const pilgrims = await prisma.user.findMany({
      where: { tenantId: tenant.id, role: "PILGRIM", active: true },
      select: { createdAt: true },
    });
    const perYear = new Map<number, number>();
    for (const p of pilgrims) {
      const y = p.createdAt.getFullYear();
      perYear.set(y, (perYear.get(y) ?? 0) + 1);
    }
    const future = [...perYear.keys()].filter((y) => y > currentYear);
    if (future.length) {
      console.log(`  ⚠ pèlerins datés dans le futur (saisons ${future.join(", ")}) — non couverts, à vérifier`);
    }

    const seasons = [...new Set([...perYear.keys(), currentYear])]
      .filter((y) => y <= currentYear)
      .sort((a, b) => a - b);

    const def = PLANS[normalizePlan(tenant.plan)];
    const planned: PlannedSubscription[] = seasons.map((year) => {
      const count = perYear.get(year) ?? 0;
      const overQuota = def.pilgrimQuota === null ? 0 : Math.max(0, count - def.pilgrimQuota);
      const bounds = seasonBounds(year);
      const common = {
        seasonYear: year,
        plan: def.code,
        pilgrimQuota: def.pilgrimQuota,
        extraPilgrims: GRANDFATHER ? overQuota : 0,
        smsIncluded: def.smsIncluded,
        pilgrims: count,
        overQuota,
      };

      if (year === currentYear && tenant.status === "TRIAL") {
        const startsAt = tenant.createdAt;
        const declaredEnd = tenant.trialEndsAt ?? new Date(startsAt.getTime() + DEFAULT_TRIAL_DAYS * DAY_MS);
        const minEnd = new Date(now.getTime() + RUNWAY_DAYS * DAY_MS);
        const endsAt = declaredEnd < minEnd ? minEnd : declaredEnd;
        return {
          ...common,
          kind: "TRIAL" as const,
          startsAt,
          endsAt,
          notes:
            `Conformité : essai repris (fin déclarée ${tenant.trialEndsAt ? d(tenant.trialEndsAt) : "absente"}` +
            (endsAt !== declaredEnd ? `, prolongé de ${RUNWAY_DAYS} j pour régulariser)` : ")"),
        };
      }

      return {
        ...common,
        kind: "LEGACY" as const,
        startsAt: bounds.start,
        endsAt: bounds.end,
        notes:
          year === currentYear
            ? "Conformité : saison en cours reprise de l'existant — à facturer ou à offrir."
            : "Conformité : saison passée reprise de l'existant.",
      };
    });

    for (const p of planned) {
      const quota = p.pilgrimQuota === null ? "illimité" : `${p.pilgrimQuota}${p.extraPilgrims ? ` + ${p.extraPilgrims} acquis` : ""}`;
      const flag = p.overQuota > 0 ? (GRANDFATHER ? "  ← dépassement couvert (droits acquis)" : "  ← DÉPASSEMENT : ajouts bloqués") : "";
      console.log(
        `  · saison ${p.seasonYear} : ${String(p.pilgrims).padStart(4)} pèlerin(s) / quota ${quota}` +
          ` — ${p.kind} du ${d(p.startsAt)} au ${d(new Date(p.endsAt.getTime() - 1))}${flag}`
      );
      if (p.overQuota > 0) {
        totals.overQuota++;
        if (GRANDFATHER) totals.grandfathered += p.overQuota;
      }
    }
    if (tenant.status === "TRIAL") console.log("  · statut TRIAL → ACTIVE (essai porté par l'abonnement)");

    totals.regularised++;
    totals.subscriptions += planned.length;
    if (!APPLY) continue;

    await prisma.$transaction(async (tx) => {
      for (const plan of planned) {
        const { pilgrims, overQuota, ...data } = plan;
        void pilgrims;
        void overQuota;
        const sub = await tx.subscription.create({
          data: { ...data, tenantId: tenant.id, price: 0, createdBy: auditor?.id ?? null },
        });
        if (auditor) {
          await tx.auditLog.create({
            data: {
              tenantId: tenant.id,
              userId: auditor.id,
              userEmail: auditor.email,
              userName: "Script de conformité",
              action: "subscription.compliance_created",
              resource: "subscription",
              resourceId: sub.id,
              after: { seasonYear: sub.seasonYear, plan: sub.plan, kind: sub.kind, extraPilgrims: sub.extraPilgrims },
            },
          });
        }
      }
      await tx.tenant.update({
        where: { id: tenant.id },
        data: { plan: def.code, ...(tenant.status === "TRIAL" && { status: "ACTIVE" as const }) },
      });
    });
    console.log("  ✔ régularisée");
  }

  console.log("\n══ Bilan ═══════════════════════════════════════════════════════════");
  console.log(`Agences analysées        : ${totals.scanned}`);
  console.log(`Déjà conformes           : ${totals.alreadyCompliant}`);
  console.log(`${APPLY ? "Régularisées" : "À régulariser"}            : ${totals.regularised} (${totals.subscriptions} abonnement(s))`);
  console.log(`Mises en service offertes : ${totals.activationWaived}${WAIVE_ACTIVATION ? "" : " (--no-waive-activation)"}`);
  console.log(`Saisons en dépassement   : ${totals.overQuota}${GRANDFATHER ? ` (${totals.grandfathered} place(s) accordée(s) en droits acquis)` : ""}`);
  if (!APPLY && totals.regularised > 0) {
    console.log("\n→ Relancez avec --apply pour écrire ces abonnements.");
  }
  if (APPLY && totals.regularised > 0) {
    console.log(
      `\n→ La reprise ${currentYear} est offerte jusqu'au 31/12/${currentYear}. Vendez ensuite un abonnement ` +
        "de 12 mois depuis la console (fiche agence → Renouveler) : il démarrera le 01/01."
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
