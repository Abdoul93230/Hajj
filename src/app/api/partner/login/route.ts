import { NextResponse } from "next/server";
import { headers, cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession, PLATFORM_SLUG } from "@/lib/session";
import { resolveApiTenantSlug } from "@/lib/tenant-slug";

const INVALID = "Code ou mot de passe incorrect";

/**
 * POST /api/partner/login — connexion à l'espace apporteur.
 * Identifiant = code de l'apporteur (ex. MOU-27), dans l'agence du site visité.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!code || !password) {
      return NextResponse.json({ error: "Code et mot de passe requis" }, { status: 400 });
    }

    const headersList = await headers();
    const cookieStore = await cookies();
    const slug = resolveApiTenantSlug({
      headerSlug: headersList.get("x-tenant-slug"),
      host: headersList.get("host"),
      cookieSlug: cookieStore.get("zam_dev_tenant")?.value,
    });
    if (!slug || slug === PLATFORM_SLUG) {
      return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });
    }

    const tenant = await prisma.tenant.findUnique({ where: { slug } });
    if (!tenant) return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });
    if (tenant.status !== "ACTIVE" && tenant.status !== "TRIAL") {
      return NextResponse.json({ error: "Ce compte agence est suspendu." }, { status: 403 });
    }

    const partner = await prisma.partner.findFirst({ where: { tenantId: tenant.id, code } });
    const user = partner?.accountId
      ? await prisma.user.findFirst({ where: { id: partner.accountId, tenantId: tenant.id, role: "PARTNER" } })
      : null;
    // Même réponse dans tous les cas d'échec (pas d'indice sur les codes existants)
    if (!partner || !user || !(await bcrypt.compare(password, user.password))) {
      return NextResponse.json({ error: INVALID }, { status: 401 });
    }
    if (!partner.active || !user.active) {
      return NextResponse.json({ error: "Accès désactivé. Contactez l'agence." }, { status: 403 });
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await createSession({
      id: user.id,
      name: partner.name,
      email: user.email,
      role: "PARTNER",
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      permissions: [],
    });

    const response = NextResponse.json({ ok: true });
    response.cookies.set("zam_dev_tenant", tenant.slug, {
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });
    return response;
  } catch (err) {
    console.error("[partner/login] erreur:", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
