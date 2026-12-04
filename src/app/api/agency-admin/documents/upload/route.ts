import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import {
  uploadDocumentBuffer,
  deleteCloudinaryFile,
  buildDocumentPublicId,
  extractCloudinaryPublicId,
} from "@/lib/cloudinary";
import { syncPilgrimFlags } from "@/lib/pilgrim-sync";
import { checkPilgrimPassport } from "@/lib/passport-check";
import { defaultDocumentLabel } from "@/lib/documents";

export const runtime = "nodejs";

// POST /api/agency-admin/documents/upload
// multipart/form-data : file, userId, type, status?, label?, expiresAt?, notes?, number?
export async function POST(req: Request) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;

  const formData = await req.formData();
  const file     = formData.get("file") as File | null;
  const userId   = formData.get("userId") as string | null;
  const type     = formData.get("type") as string | null;
  const status   = (formData.get("status") as string | null) ?? "RECEIVED";
  const label    = (formData.get("label") as string | null)?.trim() || null;
  const expiresAt= formData.get("expiresAt") as string | null;
  const notes    = (formData.get("notes") as string | null)?.trim() || null;
  const number   = (formData.get("number") as string | null)?.trim() || null;

  if (!file || !userId || !type) {
    return NextResponse.json({ error: "file, userId et type sont requis" }, { status: 400 });
  }

  const validTypes = ["PASSPORT", "CNI", "VISA", "PHOTO", "OTHER"];
  if (!validTypes.includes(type)) {
    return NextResponse.json({ error: "Type de document invalide" }, { status: 400 });
  }

  // Vérifier que le pèlerin appartient au tenant
  const pilgrim = await prisma.user.findFirst({ where: { id: userId, tenantId, role: "PILGRIM" } });
  if (!pilgrim) return NextResponse.json({ error: "Pèlerin introuvable" }, { status: 404 });

  // ── Règle passeport : valide au moins 6 mois après la date de retour ───────
  // Un passeport non conforme est recalé : l'upload est refusé (aucun fichier
  // n'est envoyé sur Cloudinary).
  if (type === "PASSPORT") {
    const verdict = await checkPilgrimPassport(tenantId, userId, expiresAt);
    if (!verdict.ok) {
      return NextResponse.json({ error: verdict.message, code: verdict.code }, { status: 400 });
    }
  }

  // Chercher un document existant du même type pour ce pèlerin
  // (pour supprimer l'ancien fichier Cloudinary avant d'uploader le nouveau)
  const existingDoc = await prisma.pilgrimDocument.findFirst({
    where: { tenantId, userId, type: type as "PASSPORT" | "CNI" | "VISA" | "PHOTO" | "OTHER" },
    orderBy: { createdAt: "desc" },
    select: { id: true, fileUrl: true },
  });

  // Upload vers Cloudinary — publicId fixe par type + pèlerin pour écraser l'ancien
  const bytes  = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const ext    = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const resourceType: "image" | "raw" = ext === "pdf" ? "raw" : "image";
  const fixedPublicId = buildDocumentPublicId(type, userId, ext, resourceType);

  let fileUrl: string;
  try {
    const result = await uploadDocumentBuffer(buffer, {
      folder:       `hajj-platform/${tenantId}/documents/${userId}`,
      publicId:     fixedPublicId,
      resourceType,
    });
    fileUrl = result.secure_url;
  } catch (e) {
    console.error("Cloudinary upload error:", e);
    return NextResponse.json({ error: "Erreur lors de l'upload du fichier" }, { status: 500 });
  }

  // Supprimer l'ancien record DB si même type (et l'ancien fichier Cloudinary si publicId différent)
  if (existingDoc) {
    if (existingDoc.fileUrl) {
      const oldPublicId = extractCloudinaryPublicId(existingDoc.fileUrl);
      if (oldPublicId) await deleteCloudinaryFile(oldPublicId).catch(() => {});
    }
    await prisma.pilgrimDocument.delete({ where: { id: existingDoc.id } }).catch(() => {});
  }

  // Dater dans l'année sélectionnée
  const cookieStore = await cookies();
  const cookieYear  = cookieStore.get("zam_selected_year")?.value;
  const currentYear = new Date().getFullYear();
  const parsedYear  = cookieYear ? parseInt(cookieYear, 10) : NaN;
  const selectedYear = !isNaN(parsedYear) ? parsedYear : currentYear;
  const createdAt    = selectedYear === currentYear ? new Date() : new Date(selectedYear, 0, 2);

  const doc = await prisma.pilgrimDocument.create({
    data: {
      tenantId,
      userId,
      type: type as "PASSPORT" | "CNI" | "VISA" | "PHOTO" | "OTHER",
      status: status as "RECEIVED" | "VALID" | "EXPIRED" | "REJECTED",
      // Libellé automatique : plus de champ « Libellé » dans l'interface
      label: label ?? defaultDocumentLabel(type),
      fileUrl,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      notes,
      number,
      createdBy: session.id,
      createdAt,
    },
    include: {
      user: { select: { id: true, name: true, photoUrl: true, pilgrimStatus: true } },
    },
  });

  // Sync flags booléens
  await syncPilgrimFlags(tenantId, userId);

  // Upload d'un visa → auto-avance le statut vers VISA_OK
  if (type === "VISA") {
    const current = await prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: { pilgrimStatus: true },
    });
    const advanceable = ["NOUVEAU", "EN_COURS", "COMPLET", "VISA_DEPOSE",
      "PENDING", "INCOMPLETE", "REGISTERED"];
    if (current && advanceable.includes(current.pilgrimStatus)) {
      await prisma.user.update({
        where: { id: userId },
        data: { pilgrimStatus: "VISA_OK" },
      });
    }
  }

  return NextResponse.json({ document: doc }, { status: 201 });
}
