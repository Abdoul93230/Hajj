import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { getTenantBySlug } from "@/lib/tenant-data";
import { REF_COOKIE, findActivePartnerByCode } from "@/lib/partners-server";
import { getSession } from "@/lib/session";
import CompteClient from "./CompteClient";

// /compte — connexion / inscription pèlerin.


export default async function ComptePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const session = await getSession();
  if (session?.role === "PILGRIM") {
    redirect(`/${locale}/compte/mon-dossier`);
  }

  // Arrivée par le lien d'un apporteur (?ref=CODE, ou cookie posé plus tôt) :
  // on ouvre l'inscription et on affiche qui recommande le pèlerin.
  const sp = await searchParams;
  const urlRef = typeof sp.ref === "string" ? sp.ref : null;
  const tenant = await getTenantBySlug((await headers()).get("x-tenant-slug") ?? "");
  const referrer = tenant
    ? await findActivePartnerByCode(tenant.id, urlRef ?? (await cookies()).get(REF_COOKIE)?.value)
    : null;

  return (
    <CompteClient
      referrer={referrer ? { name: referrer.name, code: referrer.code } : null}
      startOnRegister={!!(urlRef && referrer)}
    />
  );
}