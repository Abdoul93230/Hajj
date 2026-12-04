import Link from "next/link";
import { planName } from "@/lib/plans";
import type { SerializedAccess } from "@/lib/subscription";

function lastDay(iso: string) {
  return new Date(new Date(iso).getTime() - 1).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Bandeau d'état de l'abonnement, en tête de chaque page de l'espace agence.
 * Rien ne s'affiche quand tout va bien : il n'apparaît qu'à l'approche de
 * l'échéance, pendant un essai, le délai de grâce ou la lecture seule.
 */
export default function SubscriptionBanner({
  access,
  showLink,
}: {
  access: SerializedAccess;
  /** Lien vers la page Abonnement (administrateur de l'agence uniquement). */
  showLink: boolean;
}) {
  const content = bannerContent(access);
  if (!content) return null;

  return (
    <div className={`px-6 py-2.5 text-sm flex flex-wrap items-center gap-x-4 gap-y-1 border-b ${content.cls}`}>
      <p className="flex-1 min-w-0">
        <span className="font-bold">{content.title}</span> {content.text}
      </p>
      {showLink && (
        <Link href="/agency-admin/abonnement" className="font-semibold underline underline-offset-2 whitespace-nowrap">
          Mon abonnement →
        </Link>
      )}
    </div>
  );
}

function bannerContent(a: SerializedAccess) {
  switch (a.state) {
    case "TRIAL":
      return {
        cls: "bg-blue-50 text-blue-800 border-blue-100",
        title: "Essai gratuit",
        text: `— ${a.daysLeft} jour${a.daysLeft === 1 ? "" : "s"} restant${a.daysLeft === 1 ? "" : "s"} (jusqu'au ${lastDay(a.current!.endsAt)}). Souscrivez un abonnement pour continuer sans interruption.`,
      };
    case "ACTIVE":
      if (!a.renewalDue) return null;
      return {
        cls: "bg-amber-50 text-amber-900 border-amber-100",
        title: "Renouvellement à prévoir",
        text: `— votre ${planName(a.current!.plan)} se termine le ${lastDay(a.current!.endsAt)}. Un renouvellement anticipé démarre exactement à l'échéance : vous ne perdez aucun jour.`,
      };
    case "GRACE":
      return {
        cls: "bg-orange-50 text-orange-900 border-orange-200",
        title: "Abonnement échu",
        text: `le ${lastDay(a.lastEnded!.endsAt)}. Il vous reste ${a.daysLeft} jour${a.daysLeft === 1 ? "" : "s"} avant le passage en lecture seule.`,
      };
    case "EXPIRED":
      return {
        cls: "bg-red-50 text-red-800 border-red-200",
        title: "Espace en lecture seule.",
        text: a.next
          ? `Votre prochain abonnement démarre le ${new Date(a.next.startsAt).toLocaleDateString("fr-FR")}. D'ici là, vos données restent consultables et imprimables.`
          : "Votre abonnement est échu : vos données restent consultables et imprimables, vos pèlerins gardent l'accès à leur portail. Renouvelez pour reprendre la saisie.",
      };
    default:
      return null;
  }
}
