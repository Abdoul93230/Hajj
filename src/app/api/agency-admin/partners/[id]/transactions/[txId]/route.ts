import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { denyUnless } from "@/lib/partners-input";
import { extractCloudinaryPublicId, deleteCloudinaryFile } from "@/lib/cloudinary";

type Ctx = { params: Promise<{ id: string; txId: string }> };

// DELETE — annuler une opération saisie par erreur (tracée dans le journal).
export async function DELETE(_req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id, txId } = await params;

  const tx = await prisma.partnerTransaction.findFirst({
    where: { id: txId, partnerId: id, tenantId: session.tenantId },
  });
  if (!tx) return NextResponse.json({ error: "Opération introuvable" }, { status: 404 });

  await logAction({
    session,
    action: "partner.transaction_deleted",
    resource: "partner",
    resourceId: id,
    before: {
      transactionId: tx.id, type: tx.type, amount: tx.amount, method: tx.method,
      reference: tx.reference, occurredAt: tx.occurredAt,
    },
  });
  await prisma.partnerTransaction.delete({ where: { id: txId } });

  if (tx.receiptUrl) {
    const publicId = extractCloudinaryPublicId(tx.receiptUrl);
    if (publicId) await deleteCloudinaryFile(publicId).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}
