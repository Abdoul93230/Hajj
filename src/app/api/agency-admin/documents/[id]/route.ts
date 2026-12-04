import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { deleteCloudinaryFile, extractCloudinaryPublicId } from "@/lib/cloudinary";
import { syncPilgrimFlags } from "@/lib/pilgrim-sync";
import { checkPilgrimPassport } from "@/lib/passport-check";

// PATCH /api/agency-admin/documents/[id]
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const { id } = await params;

  const existing = await prisma.pilgrimDocument.findFirst({ where: { id, tenantId } });
  if (!existing) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });

  const body = await req.json();
  const { status, label, fileUrl, expiresAt, notes, number } = body;

  const validStatuses = ["RECEIVED", "VALID", "EXPIRED", "REJECTED"];
  if (status && !validStatuses.includes(status)) {
    return NextResponse.json({ error: "Statut invalide" }, { status: 400 });
  }

  // ── Règle passeport : valide au moins 6 mois après la date de retour ───────
  // Un passeport non conforme ne peut ni être validé, ni être enregistré avec
  // une date d'expiration insuffisante. Le recalé (REJECTED) reste possible.
  if (existing.type === "PASSPORT") {
    const nextStatus   = status ?? existing.status;
    const touchesProof = expiresAt !== undefined || status === "VALID";
    if (touchesProof && nextStatus !== "REJECTED") {
      const effectiveExpiry = expiresAt !== undefined ? expiresAt : existing.expiresAt;
      const verdict = await checkPilgrimPassport(tenantId, existing.userId, effectiveExpiry);
      if (!verdict.ok) {
        return NextResponse.json({ error: verdict.message, code: verdict.code }, { status: 400 });
      }
    }
  }

  const updated = await prisma.pilgrimDocument.update({
    where: { id },
    data: {
      ...(status    !== undefined && { status }),
      ...(label     !== undefined && { label: label?.trim() || null }),
      ...(fileUrl   !== undefined && { fileUrl: fileUrl?.trim() || null }),
      ...(expiresAt !== undefined && { expiresAt: expiresAt ? new Date(expiresAt) : null }),
      ...(notes     !== undefined && { notes: notes?.trim() || null }),
      ...(number    !== undefined && { number: typeof number === "string" ? number.trim() || null : null }),
    },
    include: {
      user: { select: { id: true, name: true, photoUrl: true, pilgrimStatus: true } },
    },
  });

  // Resync flags
  await syncPilgrimFlags(tenantId, existing.userId);

  return NextResponse.json({ document: updated });
}

// DELETE /api/agency-admin/documents/[id]
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const { id } = await params;

  const existing = await prisma.pilgrimDocument.findFirst({ where: { id, tenantId } });
  if (!existing) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });

  await prisma.pilgrimDocument.delete({ where: { id } });

  // Supprimer le fichier sur Cloudinary (silencieux si déjà supprimé)
  if (existing.fileUrl) {
    const publicId = extractCloudinaryPublicId(existing.fileUrl);
    if (publicId) await deleteCloudinaryFile(publicId).catch(() => {});
  }

  await syncPilgrimFlags(tenantId, existing.userId, existing.fileUrl);

  return NextResponse.json({ ok: true });
}
