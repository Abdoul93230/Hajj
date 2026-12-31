import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { denyUnless, parseTransactionInput } from "@/lib/partners-input";

type Ctx = { params: Promise<{ id: string }> };

// POST — enregistrer un mouvement d'argent avec l'apporteur :
// paiement de commission / avance, remise d'argent encaissé, compensation.
// Aucun plafond : une avance (solde négatif) est autorisée, elle se voit.
export async function POST(req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;
  const tenantId = session.tenantId;

  const partner = await prisma.partner.findFirst({ where: { id, tenantId }, select: { id: true, name: true } });
  if (!partner) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseTransactionInput(body);
  if (!parsed.data) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const transaction = await prisma.partnerTransaction.create({
    data: { tenantId, partnerId: id, ...parsed.data, createdBy: session.id },
  });

  await logAction({
    session,
    action: `partner.${parsed.data.type.toLowerCase()}`,
    resource: "partner",
    resourceId: id,
    after: {
      transactionId: transaction.id,
      partner: partner.name,
      type: parsed.data.type,
      amount: parsed.data.amount,
      method: parsed.data.method,
      reference: parsed.data.reference,
    },
  });

  return NextResponse.json({ transaction }, { status: 201 });
}
