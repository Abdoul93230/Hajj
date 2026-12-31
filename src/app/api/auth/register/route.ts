import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { headers, cookies } from "next/headers";
import { REF_COOKIE, findActivePartnerByCode } from "@/lib/partners-server";
import { resolveTenantSlugFromHost } from "@/lib/tenant-slug";
import { notifyAccountCreated } from "@/lib/sms-service";
import { checkPilgrimCapacity } from "@/lib/subscription";

export async function POST(req: Request) {
  try {
    const { name, email, password, phone, ref } = await req.json();
    if (!name || !email || !password) {
      return NextResponse.json({ error: "Champs requis manquants" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Mot de passe trop court (min. 6 caractères)" }, { status: 400 });
    }

    // Résolution du tenant — le middleware n'injecte pas x-tenant-slug sur /api :
    // 1. header (si présent)  2. host de la requête  3. fallback DEV_DEFAULT_TENANT
    const headersList = await headers();
    const tenantSlug = headersList.get("x-tenant-slug")
      ?? resolveTenantSlugFromHost(headersList.get("host"));

    const tenant = tenantSlug
      ? await prisma.tenant.findUnique({ where: { slug: tenantSlug } })
      : null;

    if (!tenant) {
      return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });
    }
    // Une agence suspendue/annulée ne doit plus accepter d'inscriptions
    if (tenant.status !== "ACTIVE" && tenant.status !== "TRIAL") {
      return NextResponse.json(
        { error: "Cette agence ne peut plus accepter d'inscriptions." },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email } },
    });
    if (existing) {
      return NextResponse.json({ error: "Email déjà utilisé" }, { status: 409 });
    }

    // Un compte pèlerin compte dans le quota de l'abonnement en cours. Le visiteur
    // n'a pas à connaître l'abonnement de l'agence : message neutre.
    const blocked = await checkPilgrimCapacity(tenant.id, new Date());
    if (blocked) {
      return NextResponse.json(
        {
          error:
            "Les inscriptions en ligne sont momentanément fermées. Contactez directement l'agence pour vous inscrire.",
          code: "REGISTRATION_CLOSED",
        },
        { status: 403 }
      );
    }

    // Recommandé par un apporteur (?ref=CODE dans le lien, mémorisé en cookie)
    const cookieStore = await cookies();
    const referrer = await findActivePartnerByCode(
      tenant.id,
      typeof ref === "string" && ref ? ref : cookieStore.get(REF_COOKIE)?.value,
    );

    const hash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      // Volontairement minimal (comme le portail) : nom + email + mot de passe.
      // `phone` est facultatif mais recommandé — c'est la donnée dont l'agence a
      // besoin pour joindre le pèlerin. Le reste (ville, pays, contact d'urgence)
      // se complète ensuite depuis le portail pèlerin ou par l'agence.
      data: {
        name,
        email,
        password: hash,
        phone: phone?.trim() || null,
        tenantId: tenant.id,
        role: "PILGRIM",
        referredByPartnerId: referrer?.id ?? null,
      },
      select: { id: true, name: true, email: true, phone: true, role: true },
    });

    // Notifications automatiques (non bloquantes) : au pèlerin + à l'agence.
    notifyAccountCreated({
      tenantId: tenant.id,
      pilgrim: { id: user.id, name: user.name, phone: user.phone, email: user.email },
      source: "PORTAL",
    });

    const response = NextResponse.json(user, { status: 201 });
    if (referrer) response.cookies.delete(REF_COOKIE);
    return response;
  } catch {
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
