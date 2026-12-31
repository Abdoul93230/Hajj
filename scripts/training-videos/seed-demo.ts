/**
 * Agence de démonstration « Votre Agence » (base LOCALE uniquement), filmée
 * pour les vidéos de formation : voyages, pèlerins, paiements, documents,
 * apporteurs, SMS. Toutes les personnes sont fictives.
 *
 *   npx tsx --env-file=.env scripts/training-videos/seed-demo.ts          (recrée tout)
 *   npx tsx --env-file=.env scripts/training-videos/seed-demo.ts --clean  (supprime)
 *
 * Connexion : admin@votre-agence.ne / Demo-2026 (tenant « votre-agence »).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient, type PaymentMethod, type PaymentType, type PilgrimCategory } from "@prisma/client";

export const DEMO_SLUG = "votre-agence";
export const DEMO_ADMIN_EMAIL = "admin@votre-agence.ne";
const PASSWORD = "Demo-2026";

const prisma = new PrismaClient();

function assertLocalDatabase() {
  const url = process.env.DATABASE_URL ?? "";
  const db = url.split("?")[0].split("/").pop();
  if (db !== "hadj_oumra") throw new Error("seed-demo : base non locale, abandon (seule « hadj_oumra » est autorisée).");
}

const d = (s: string) => new Date(s);
let seq = 0;
const ref = () => `REC-2026-${(0x1a2b3 + ++seq * 7919).toString(36).toUpperCase().slice(-5)}`;

// ─── Voyages ────────────────────────────────────────────────────────────────
const DOCS = [
  { icon: "📘", title: "Passeport", content: "Passeport valable au minimum 6 mois après la date de retour." },
  { icon: "📷", title: "Photos d'identité", content: "Quatre photos d'identité récentes, fond blanc (avec voile pour les femmes)." },
  { icon: "💉", title: "Vaccinations", content: "Carnet jaune : fièvre jaune et méningite obligatoires." },
  { icon: "💳", title: "Acompte", content: "Acompte à la réservation, solde au plus tard 30 jours avant le départ." },
];

const OFFERS = [
  {
    slug: "hajj-2027-confort",
    type: "HAJJ" as const,
    titleFr: "Hajj 2027 · Formule Confort",
    descFr: "Le Hajj en groupe, encadré de Niamey jusqu'au retour : vol affrété, hôtels proches du Haram, tentes climatisées à Mina.",
    departureDate: d("2027-05-10"),
    returnDate: d("2027-06-02"),
    priceAdult: 4_650_000,
    priceChild: 3_900_000,
    priceBaby: 1_200_000,
    priceCouple: 9_100_000,
    data: {
      maxCapacity: 60,
      highlights: [
        { icon: "🕋", label: "Type", value: "Hajj officiel" },
        { icon: "🏨", label: "Hébergement", value: "Hôtel 4★ à 600 m du Haram" },
        { icon: "✈️", label: "Vol", value: "Charter Niamey → Djeddah" },
        { icon: "👤", label: "Encadrement", value: "Guide et imam pour 20 pèlerins" },
      ],
      flights: [
        { id: "hc-out-1", kind: "CHARTER", operator: "Sahel Aviation Services", seats: 40, direction: "Aller", airline: "Charter Hajj", flightNo: "SH 2701", from: "Niamey (NIM)", to: "Djeddah (JED)", date: "10/05/2027", time: "02:30", arrivalTime: "08:15", bagageSoute: "2 × 23 kg", bagageCabine: "7 kg" },
        { id: "hc-out-2", kind: "CHARTER", operator: "Sahel Aviation Services", seats: 30, direction: "Aller", airline: "Charter Hajj", flightNo: "SH 2703", from: "Niamey (NIM)", to: "Djeddah (JED)", date: "13/05/2027", time: "03:00", arrivalTime: "08:45", bagageSoute: "2 × 23 kg", bagageCabine: "7 kg" },
        { id: "hc-ret-1", kind: "CHARTER", operator: "Sahel Aviation Services", seats: 70, direction: "Retour", airline: "Charter Hajj", flightNo: "SH 2702", from: "Médine (MED)", to: "Niamey (NIM)", date: "02/06/2027", time: "14:00", arrivalTime: "18:40", bagageSoute: "2 × 23 kg", bagageCabine: "7 kg" },
      ],
      hotels: [
        { city: "Makkah", name: "Hôtel Al Safwah Tower", nights: 15, distance: "600 m du Haram", pension: "Demi-pension" },
        { city: "Médine", name: "Hôtel Dar Al Hijra", nights: 6, distance: "300 m de la Mosquée du Prophète", pension: "Demi-pension" },
      ],
      program: [
        { day: "1", title: "Départ de Niamey", description: "Rassemblement à l'aéroport, formalités prises en charge par l'équipe." },
        { day: "2", title: "Arrivée à Makkah", description: "Installation à l'hôtel, réunion d'information et Omra d'arrivée." },
        { day: "8", title: "Mina — Yawm at-Tarwiyah", description: "Départ vers les tentes climatisées de Mina." },
        { day: "9", title: "Arafat", description: "Journée d'Arafat, pilier du Hajj, sous la conduite de l'imam." },
        { day: "10", title: "Muzdalifah et Jamarat", description: "Nuit à Muzdalifah, lapidation et sacrifice." },
        { day: "17", title: "Médine", description: "Visite de la Mosquée du Prophète ﷺ, de Quba et d'Uhud." },
        { day: "24", title: "Retour à Niamey", description: "Vol retour depuis Médine." },
      ],
      included: ["Visa Hajj", "Vol charter aller-retour", "Hôtels Makkah et Médine", "Tentes climatisées à Mina", "Encadrement religieux", "Transferts sur place", "Kit du pèlerin"],
      notIncluded: ["Sacrifice (hady)", "Dépenses personnelles"],
      documents: DOCS,
    },
  },
  {
    slug: "hajj-2027-vip",
    type: "HAJJ" as const,
    titleFr: "Hajj 2027 · Formule VIP",
    descFr: "Le Hajj tout confort : vols réguliers, hôtels 5★ face au Haram, pension complète et petits groupes.",
    departureDate: d("2027-05-12"),
    returnDate: d("2027-05-30"),
    priceAdult: 6_900_000,
    priceChild: 5_800_000,
    priceBaby: 1_500_000,
    priceCouple: 13_500_000,
    data: {
      maxCapacity: 20,
      highlights: [
        { icon: "🕋", label: "Type", value: "Hajj VIP" },
        { icon: "🏨", label: "Hébergement", value: "5★ face au Haram" },
        { icon: "✈️", label: "Vol", value: "Turkish Airlines via Istanbul" },
        { icon: "🍽️", label: "Pension", value: "Complète" },
      ],
      flights: [
        { id: "hv-out", kind: "REGULAR", direction: "Aller", airline: "Turkish Airlines", flightNo: "TK 588", from: "Niamey (NIM)", to: "Djeddah (JED)", date: "12/05/2027", time: "23:55", stopover: "Istanbul", bagageSoute: "2 × 23 kg", bagageCabine: "8 kg" },
        { id: "hv-ret", kind: "REGULAR", direction: "Retour", airline: "Turkish Airlines", flightNo: "TK 589", from: "Médine (MED)", to: "Niamey (NIM)", date: "30/05/2027", time: "10:20", stopover: "Istanbul", bagageSoute: "2 × 23 kg", bagageCabine: "8 kg" },
      ],
      hotels: [
        { city: "Makkah", name: "Swissôtel Al Maqam", nights: 12, distance: "Face au Haram", pension: "Complète" },
        { city: "Médine", name: "Anwar Al Madinah Mövenpick", nights: 5, distance: "100 m de la Mosquée", pension: "Complète" },
      ],
      program: [
        { day: "1", title: "Départ de Niamey", description: "Vol Turkish Airlines, escale à Istanbul." },
        { day: "2", title: "Arrivée à Makkah", description: "Accueil VIP et Omra d'arrivée avec le guide." },
        { day: "9", title: "Arafat", description: "Tente VIP climatisée, repas servis." },
        { day: "14", title: "Médine", description: "Train à grande vitesse Haramain vers Médine." },
      ],
      included: ["Visa Hajj", "Vols réguliers", "Hôtels 5★", "Pension complète", "Tentes VIP", "Train Haramain"],
      notIncluded: ["Sacrifice (hady)", "Dépenses personnelles"],
      documents: DOCS,
    },
  },
  {
    slug: "omra-decembre-2026",
    type: "UMRAH" as const,
    titleFr: "Omra Décembre 2026",
    descFr: "Quinze jours à Makkah et Médine pendant les vacances de fin d'année, en groupe accompagné.",
    departureDate: d("2026-12-27"),
    returnDate: d("2027-01-10"),
    priceAdult: 1_450_000,
    priceChild: 1_150_000,
    priceBaby: 450_000,
    priceCouple: 2_800_000,
    data: {
      maxCapacity: 40,
      highlights: [
        { icon: "🕋", label: "Type", value: "Omra accompagnée" },
        { icon: "🏨", label: "Hébergement", value: "Hôtel 4★ à Makkah" },
        { icon: "✈️", label: "Vol", value: "Royal Air Maroc via Casablanca" },
        { icon: "📅", label: "Durée", value: "15 jours" },
      ],
      flights: [
        { id: "od-out", kind: "REGULAR", direction: "Aller", airline: "Royal Air Maroc", flightNo: "AT 572", from: "Niamey (NIM)", to: "Djeddah (JED)", date: "27/12/2026", time: "03:10", stopover: "Casablanca", bagageSoute: "23 kg", bagageCabine: "10 kg" },
        { id: "od-ret", kind: "REGULAR", direction: "Retour", airline: "Royal Air Maroc", flightNo: "AT 573", from: "Djeddah (JED)", to: "Niamey (NIM)", date: "10/01/2027", time: "18:45", stopover: "Casablanca", bagageSoute: "23 kg", bagageCabine: "10 kg" },
      ],
      hotels: [
        { city: "Makkah", name: "Hôtel Elaf Ajyad", nights: 9, distance: "400 m du Haram", pension: "Petit-déjeuner" },
        { city: "Médine", name: "Hôtel Al Eiman Royal", nights: 5, distance: "200 m de la Mosquée", pension: "Petit-déjeuner" },
      ],
      program: [
        { day: "1", title: "Départ de Niamey", description: "Vol Royal Air Maroc avec escale à Casablanca." },
        { day: "2", title: "Omra", description: "Accomplissement de l'Omra avec le guide." },
        { day: "10", title: "Médine", description: "Transfert en car climatisé, visites." },
        { day: "15", title: "Retour", description: "Vol retour depuis Djeddah." },
      ],
      included: ["Visa Omra", "Vol aller-retour", "Hôtels", "Transferts", "Visites guidées"],
      notIncluded: ["Repas du midi et du soir", "Dépenses personnelles"],
      documents: DOCS,
    },
  },
  {
    slug: "omra-ramadan-2027",
    type: "UMRAH" as const,
    titleFr: "Omra Ramadan 2027",
    descFr: "Les dix derniers jours du Ramadan à Makkah, la nuit du Destin au plus près du Haram.",
    departureDate: d("2027-02-26"),
    returnDate: d("2027-03-12"),
    priceAdult: 1_950_000,
    priceChild: 1_550_000,
    priceBaby: 500_000,
    priceCouple: 3_800_000,
    data: {
      maxCapacity: 30,
      highlights: [
        { icon: "🌙", label: "Période", value: "10 derniers jours du Ramadan" },
        { icon: "🏨", label: "Hébergement", value: "Hôtel 4★ à 300 m du Haram" },
        { icon: "✈️", label: "Vol", value: "EgyptAir via Le Caire" },
        { icon: "🍲", label: "Repas", value: "Ftour et shour inclus" },
      ],
      flights: [
        { id: "or-out", kind: "REGULAR", direction: "Aller", airline: "EgyptAir", flightNo: "MS 878", from: "Niamey (NIM)", to: "Djeddah (JED)", date: "26/02/2027", time: "01:40", stopover: "Le Caire", bagageSoute: "23 kg", bagageCabine: "8 kg" },
        { id: "or-ret", kind: "REGULAR", direction: "Retour", airline: "EgyptAir", flightNo: "MS 879", from: "Djeddah (JED)", to: "Niamey (NIM)", date: "12/03/2027", time: "16:30", stopover: "Le Caire", bagageSoute: "23 kg", bagageCabine: "8 kg" },
      ],
      hotels: [{ city: "Makkah", name: "Hôtel Le Méridien Towers", nights: 14, distance: "300 m du Haram", pension: "Ftour et shour" }],
      program: [
        { day: "1", title: "Départ", description: "Vol EgyptAir via Le Caire." },
        { day: "2", title: "Omra", description: "Omra avec le guide dès l'arrivée." },
        { day: "7", title: "Nuits du Destin", description: "Prières de nuit au Haram." },
      ],
      included: ["Visa Omra", "Vols", "Hôtel", "Ftour et shour", "Encadrement"],
      notIncluded: ["Dépenses personnelles"],
      documents: DOCS,
    },
  },
];

// ─── Pèlerins (fictifs) ─────────────────────────────────────────────────────
type P = {
  name: string; g: "M" | "F"; city: string; job: string; born: string;
  offer: string; cat?: PilgrimCategory; paid: number[]; methods?: PaymentMethod[];
  status?: string; docs?: string; partner?: string; collected?: boolean; flight?: string; created: string;
};

// paid : versements successifs en FCFA ; docs : P=passeport C=CNI V=vaccin X=visa R=passeport rejeté
const PILGRIMS: P[] = [
  { name: "Abdoulaye Moussa Garba", g: "M", city: "Niamey", job: "Commerçant", born: "1968-03-12", offer: "hajj-2027-confort", paid: [1_500_000, 1_500_000, 1_650_000], docs: "PCV", partner: "SOU", flight: "hc-out-1", created: "2026-09-04" },
  { name: "Fatouma Hassane", g: "F", city: "Niamey", job: "Enseignante", born: "1975-07-22", offer: "hajj-2027-confort", paid: [1_000_000, 1_000_000], docs: "PCV", partner: "SOU", flight: "hc-out-1", created: "2026-09-06" },
  { name: "Issoufou Hamidou", g: "M", city: "Dosso", job: "Fonctionnaire retraité", born: "1959-11-02", offer: "hajj-2027-confort", cat: "COUPLE", paid: [3_000_000, 3_000_000, 3_100_000], docs: "PCV", flight: "hc-out-1", created: "2026-09-10" },
  { name: "Aïssata Boureima", g: "F", city: "Zinder", job: "Couturière", born: "1981-01-15", offer: "hajj-2027-confort", paid: [500_000], docs: "C", partner: "MAR", collected: true, created: "2026-10-02" },
  { name: "Seydou Boubacar Maïga", g: "M", city: "Tillabéri", job: "Agriculteur", born: "1963-05-30", offer: "hajj-2027-confort", paid: [2_000_000, 1_000_000], docs: "PCV", flight: "hc-out-2", created: "2026-09-18" },
  { name: "Hadiza Mamane", g: "F", city: "Maradi", job: "Commerçante", born: "1970-09-09", offer: "hajj-2027-confort", paid: [4_650_000], docs: "PCV", partner: "MAR", collected: true, flight: "hc-out-2", created: "2026-09-21" },
  { name: "Hamadou Ibrahim Djibo", g: "M", city: "Niamey", job: "Transporteur", born: "1972-02-18", offer: "hajj-2027-confort", paid: [], docs: "", created: "2026-12-15" },
  { name: "Mariama Ousmane Seyni", g: "F", city: "Tahoua", job: "Sage-femme", born: "1978-12-01", offer: "hajj-2027-confort", paid: [1_200_000, 800_000], docs: "RCV", partner: "NOU", created: "2026-10-12" },
  { name: "Oumarou Sani Abdou", g: "M", city: "Tahoua", job: "Éleveur", born: "1961-08-25", offer: "hajj-2027-confort", paid: [2_500_000], docs: "PC", partner: "NOU", created: "2026-10-14" },
  { name: "Zeinabou Adamou", g: "F", city: "Niamey", job: "Pharmacienne", born: "1984-04-04", offer: "hajj-2027-confort", paid: [1_500_000, 1_500_000], methods: ["BANK_TRANSFER", "BANK_TRANSFER"], docs: "PCV", flight: "hc-out-2", created: "2026-10-20" },
  { name: "Moctar Alhassane", g: "M", city: "Agadez", job: "Guide touristique", born: "1966-06-14", offer: "hajj-2027-confort", paid: [800_000], docs: "E", created: "2026-11-03" },
  { name: "Rakia Abdoulkarim", g: "F", city: "Niamey", job: "Secrétaire", born: "1988-10-27", offer: "hajj-2027-confort", paid: [1_000_000, 500_000, 500_000], methods: ["MOBILE_MONEY", "MOBILE_MONEY", "CASH"], docs: "PCV", created: "2026-11-08" },
  { name: "Elhadji Mahamane Bachir", g: "M", city: "Niamey", job: "Chef d'entreprise", born: "1958-01-20", offer: "hajj-2027-vip", cat: "COUPLE", paid: [6_000_000, 7_500_000], methods: ["BANK_TRANSFER", "CHECK"], docs: "PCV", created: "2026-09-02" },
  { name: "Salamatou Moumouni", g: "F", city: "Niamey", job: "Avocate", born: "1974-03-03", offer: "hajj-2027-vip", paid: [3_000_000], methods: ["BANK_TRANSFER"], docs: "PCV", created: "2026-10-05" },
  { name: "Ibrahim Soumana Kadri", g: "M", city: "Maradi", job: "Industriel", born: "1965-07-07", offer: "hajj-2027-vip", paid: [6_900_000], methods: ["CHECK"], docs: "PCV", partner: "SOU", created: "2026-09-25" },
  { name: "Balkissa Garba", g: "F", city: "Niamey", job: "Médecin", born: "1980-11-11", offer: "omra-decembre-2026", paid: [700_000, 750_000], docs: "PCVX", status: "VISA_OK", created: "2026-10-01" },
  { name: "Adamou Harouna", g: "M", city: "Niamey", job: "Informaticien", born: "1986-05-19", offer: "omra-decembre-2026", paid: [1_450_000], methods: ["MOBILE_MONEY"], docs: "PCVX", status: "VISA_OK", partner: "SOU", created: "2026-10-03" },
  { name: "Ramatou Sidi", g: "F", city: "Dosso", job: "Commerçante", born: "1977-02-28", offer: "omra-decembre-2026", cat: "COUPLE", paid: [1_400_000, 1_400_000], docs: "PCVX", status: "VISA_OK", created: "2026-10-09" },
  { name: "Yacouba Idrissa Halidou", g: "M", city: "Niamey", job: "Comptable", born: "1983-09-16", offer: "omra-decembre-2026", paid: [1_000_000, 450_000], docs: "PCV", status: "VISA_DEPOSE", created: "2026-10-16" },
  { name: "Safiatou Amadou", g: "F", city: "Zinder", job: "Enseignante", born: "1990-06-06", offer: "omra-decembre-2026", paid: [725_000], docs: "PCV", status: "VISA_DEPOSE", partner: "MAR", collected: true, created: "2026-11-02" },
  { name: "Mahamadou Zakari", g: "M", city: "Maradi", job: "Mécanicien", born: "1979-12-24", offer: "omra-decembre-2026", paid: [400_000], docs: "PC", created: "2026-11-20" },
  { name: "Nana Aïcha Tanko", g: "F", city: "Niamey", job: "Étudiante", born: "1999-08-08", offer: "omra-decembre-2026", cat: "CHILD", paid: [1_150_000], methods: ["MOBILE_MONEY"], docs: "PVX", status: "VISA_OK", created: "2026-10-22" },
  { name: "Abdourahamane Souley", g: "M", city: "Niamey", job: "Banquier", born: "1976-04-12", offer: "omra-ramadan-2027", paid: [1_000_000], methods: ["BANK_TRANSFER"], docs: "PC", created: "2026-11-15" },
  { name: "Halima Daouda", g: "F", city: "Tahoua", job: "Commerçante", born: "1969-10-30", offer: "omra-ramadan-2027", paid: [500_000, 500_000], docs: "PCV", partner: "NOU", created: "2026-11-18" },
  { name: "Kadidja Mounkaïla", g: "F", city: "Niamey", job: "Infirmière", born: "1985-01-09", offer: "omra-ramadan-2027", paid: [], docs: "", created: "2026-12-18" },
  { name: "Salissou Mahaman Lawan", g: "M", city: "Zinder", job: "Imam", born: "1957-03-21", offer: "omra-ramadan-2027", paid: [1_950_000], docs: "PCV", created: "2026-11-25" },
  { name: "Habsatou Issa", g: "F", city: "Niamey", job: "Gestionnaire", born: "1987-07-17", offer: "omra-ramadan-2027", paid: [650_000], methods: ["MOBILE_MONEY"], docs: "P", created: "2026-12-02" },
  { name: "Amadou Tidjani Yacouba", g: "M", city: "Dosso", job: "Entrepreneur", born: "1973-11-05", offer: "omra-ramadan-2027", paid: [300_000], status: "CANCELLED", docs: "P", created: "2026-11-10" },
];

const PARTNERS = [
  { key: "SOU", code: "SOU-14", name: "Imam Souleymane Hamani", kind: "RELIGIOUS" as const, city: "Niamey", phone: "+22799001401", rules: null },
  { key: "MAR", code: "MAR-32", name: "Mariama Issoufou", kind: "INDIVIDUAL" as const, city: "Zinder", phone: "+22799003202", rules: { HAJJ: { type: "PERCENT", value: 4 }, UMRAH: { type: "PERCENT", value: 4 } } },
  { key: "NOU", code: "NOU-07", name: "Association Nour de Tahoua", kind: "ASSOCIATION" as const, city: "Tahoua", phone: "+22799000703", rules: null },
];
const SETTINGS = { trigger: "FULL_PAYMENT", rules: { HAJJ: { type: "FIXED", value: 150_000 }, UMRAH: { type: "FIXED", value: 50_000 } } };

function slugEmail(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "");
}

async function clean() {
  const t = await prisma.tenant.findUnique({ where: { slug: DEMO_SLUG } });
  if (!t) return;
  const w = { tenantId: t.id };
  await prisma.trainingProgress.deleteMany({ where: w });
  await prisma.smsMessage.deleteMany({ where: w });
  await prisma.partnerTransaction.deleteMany({ where: w });
  await prisma.payment.deleteMany({ where: w });
  await prisma.pilgrimDocument.deleteMany({ where: w });
  await prisma.reservation.deleteMany({ where: w });
  await prisma.partner.deleteMany({ where: w });
  await prisma.auditLog.deleteMany({ where: w });
  await prisma.passwordResetOtp.deleteMany({ where: w });
  await prisma.user.deleteMany({ where: w });
  await prisma.offer.deleteMany({ where: w });
  await prisma.review.deleteMany({ where: w });
  await prisma.contactMessage.deleteMany({ where: w });
  await prisma.subscription.deleteMany({ where: w });
  await prisma.tenant.delete({ where: { id: t.id } });
}

async function seed() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const tenant = await prisma.tenant.create({
    data: {
      slug: DEMO_SLUG,
      name: "Votre Agence",
      email: "contact@votre-agence.ne",
      phone: "+22720000000",
      address: "Avenue de l'Islam, Niamey",
      plan: "PACK_100",
      status: "ACTIVE",
      activationPrice: 50_000,
      activationPaidAt: d("2026-08-28"),
      activationPaymentMethod: "MOBILE_MONEY",
      selfPersonalization: true,
      partnerSettings: SETTINGS,
      theme: { tagline: "Votre Hajj et votre Omra en toute sérénité", whatsappNumber: "+22790000000", phone: "+22720000000" },
      // agence cliente depuis 2024 : le sélecteur de saison propose aussi 2025 et 2024
      createdAt: d("2024-09-02"),
    },
  });
  const tenantId = tenant.id;
  await prisma.subscription.create({
    data: {
      tenantId, seasonYear: 2026, plan: "PACK_100", kind: "PAID", status: "ACTIVE",
      startsAt: d("2026-09-01"), endsAt: d("2027-08-31"), pilgrimQuota: 100, smsIncluded: 1000,
      price: 65_000, amountPaid: 65_000, paidAt: d("2026-08-28"), paymentMethod: "MOBILE_MONEY",
    },
  });
  const admin = await prisma.user.create({
    data: { tenantId, email: DEMO_ADMIN_EMAIL, name: "Aïcha Mahamadou", phone: "+22790000001", password: hash, role: "AGENCY_ADMIN", createdAt: d("2026-08-28") },
  });
  await prisma.user.create({
    data: { tenantId, email: "agent@votre-agence.ne", name: "Ibrahim Seyni", phone: "+22790000002", password: hash, role: "AGENCY_AGENT", createdAt: d("2026-09-01") },
  });

  const offers: Record<string, { id: string; type: "HAJJ" | "UMRAH"; prices: Record<PilgrimCategory, number> }> = {};
  for (const o of OFFERS) {
    const created = await prisma.offer.create({
      data: {
        tenantId, slug: o.slug, type: o.type, seasonYear: 2026, titleFr: o.titleFr, descFr: o.descFr,
        departureDate: o.departureDate, returnDate: o.returnDate, priceAdult: o.priceAdult, priceChild: o.priceChild,
        priceBaby: o.priceBaby, priceCouple: o.priceCouple, data: o.data, createdBy: admin.id, createdAt: d("2026-08-30"),
      },
    });
    offers[o.slug] = { id: created.id, type: o.type, prices: { ADULT: o.priceAdult, CHILD: o.priceChild, BABY: o.priceBaby, COUPLE: o.priceCouple } };
  }

  const partners: Record<string, string> = {};
  for (const p of PARTNERS) {
    const created = await prisma.partner.create({
      data: { tenantId, code: p.code, name: p.name, kind: p.kind, city: p.city, phone: p.phone, rules: p.rules ?? undefined, createdBy: admin.id, createdAt: d("2026-09-01") },
    });
    partners[p.key] = created.id;
  }
  // Accès en ligne de l'Imam Souleymane (espace apporteur filmé)
  const souAccount = await prisma.user.create({
    data: { tenantId, email: `apporteur-${partners.SOU}@${DEMO_SLUG}.nomail`, name: "Imam Souleymane Hamani", phone: "+22799001401", password: hash, role: "PARTNER", createdAt: d("2026-09-01") },
  });
  await prisma.partner.update({ where: { id: partners.SOU }, data: { accountId: souAccount.id } });

  let phoneN = 1100;
  /** Image SPÉCIMEN (document fictif) intégrée en data URL : aucun fichier à héberger. */
  const specimen = (file: string) =>
    `data:image/jpeg;base64,${readFileSync(path.join(process.cwd(), "scripts/training-videos/assets", file)).toString("base64")}`;
  for (const p of PILGRIMS) {
    const offer = offers[p.offer];
    const cat = p.cat ?? "ADULT";
    const total = offer.prices[cat];
    const paidSum = p.paid.reduce((a, b) => a + b, 0);
    const status =
      p.status ?? (paidSum <= 0 ? "NOUVEAU" : paidSum >= total ? "COMPLET" : "EN_COURS");
    const docs = p.docs ?? "";
    const created = d(p.created);
    const user = await prisma.user.create({
      data: {
        tenantId, email: `${slugEmail(p.name)}@votre-agence.nomail`, name: p.name, phone: `+22799${String(++phoneN).padStart(6, "0")}`,
        password: hash, role: "PILGRIM", gender: p.g, birthDate: d(p.born), city: p.city, country: "Niger",
        profession: p.job, emergencyName: p.g === "M" ? "Épouse" : "Époux", emergencyPhone: `+22796${String(phoneN).padStart(6, "0")}`,
        hasPassport: docs.includes("P"), hasCni: docs.includes("C"), hasVaccine: docs.includes("V"), pilgrimStatus: status,
        referredByPartnerId: p.partner ? partners[p.partner] : undefined, createdBy: admin.id, createdAt: created,
      },
    });
    const partnerRule = p.partner
      ? (PARTNERS.find((x) => x.key === p.partner)!.rules?.[offer.type] ?? SETTINGS.rules[offer.type])
      : null;
    const reservation = await prisma.reservation.create({
      data: {
        tenantId, userId: user.id, offerId: offer.id, category: cat,
        status: p.status === "CANCELLED" ? "CANCELLED" : paidSum > 0 ? "CONFIRMED" : "PENDING",
        totalAmount: total, deposit: p.paid[0] ?? 0, outboundFlightId: p.flight, returnFlightId: p.flight ? "hc-ret-1" : undefined,
        partnerId: p.partner ? partners[p.partner] : undefined,
        commissionType: partnerRule?.type, commissionValue: partnerRule?.value,
        createdBy: admin.id, createdAt: created,
      },
    });
    let when = created.getTime();
    for (const [i, amount] of p.paid.entries()) {
      when += (12 + i * 9) * 86_400_000;
      const paidAt = new Date(Math.min(when, d("2026-12-21").getTime()));
      const type: PaymentType = i === 0 ? "DEPOSIT" : paidSum >= total && i === p.paid.length - 1 ? "FINAL" : "INSTALLMENT";
      const method = p.methods?.[i] ?? "CASH";
      await prisma.payment.create({
        data: {
          tenantId, reservationId: reservation.id, pilgrimId: user.id, amount, type, method, reference: ref(),
          transferRef: method === "BANK_TRANSFER" ? `VIR-BOA-${4100 + seq}` : undefined,
          checkNumber: method === "CHECK" ? `${7_340_000 + seq}` : undefined,
          collectedByPartnerId: p.collected ? partners[p.partner!] : undefined,
          createdBy: admin.id, paidAt, createdAt: paidAt,
        },
      });
    }
    if (p.status === "CANCELLED" && paidSum > 0) {
      await prisma.payment.create({
        data: {
          tenantId, reservationId: reservation.id, pilgrimId: user.id, amount: paidSum, type: "REFUND", method: "CASH",
          reference: ref(), notes: "Annulation pour raison de santé", createdBy: admin.id, paidAt: d("2026-12-05"), createdAt: d("2026-12-05"),
        },
      });
    }
    const docDate = new Date(created.getTime() + 5 * 86_400_000);
    const mk = (type: "PASSPORT" | "CNI" | "VACCINE" | "VISA", status: "VALID" | "RECEIVED" | "REJECTED", extra: Record<string, unknown> = {}) =>
      prisma.pilgrimDocument.create({ data: { tenantId, userId: user.id, type, status, createdBy: admin.id, createdAt: docDate, ...extra } });
    if (docs.includes("P")) await mk("PASSPORT", "VALID", { number: `P${(10_234_567 + phoneN * 37).toString().slice(0, 8)}`, expiresAt: d("2031-06-30") });
    // E : passeport reçu, mais expirant moins de 6 mois après le retour (règle des 6 mois)
    if (docs.includes("E")) await mk("PASSPORT", "RECEIVED", { number: "P3011821", expiresAt: d("2027-09-15"), fileUrl: specimen("specimen-passeport.jpg") });
    if (docs.includes("R")) await mk("PASSPORT", "REJECTED", { number: `P${(20_456_789 + phoneN).toString().slice(0, 8)}`, notes: "Photo illisible, merci de rescanner la page d'identité." });
    if (docs.includes("C")) await mk("CNI", "VALID", { number: `NE-${(4_520_000 + phoneN * 11).toString()}` });
    if (docs.includes("V"))
      await mk("VACCINE", docs.includes("X") ? "VALID" : "RECEIVED", {
        expiresAt: d("2030-01-01"),
        // une pièce consultable pour la démo « Ouvrir l'aperçu »
        ...(p.name === "Hadiza Mamane" ? { fileUrl: specimen("specimen-vaccin.jpg") } : {}),
      });
    if (docs.includes("X")) await mk("VISA", "VALID", { number: `UMR-${(6_100_000 + phoneN * 13).toString()}`, expiresAt: d("2027-03-01") });
  }

  // Opérations apporteurs
  await prisma.partnerTransaction.createMany({
    data: [
      { tenantId, partnerId: partners.SOU, type: "PAYOUT", amount: 150_000, method: "MOBILE_MONEY", reference: "AM-55810", notes: "Commission Abdoulaye Moussa Garba", occurredAt: d("2026-12-10"), createdBy: admin.id },
      { tenantId, partnerId: partners.MAR, type: "REMITTANCE", amount: 4_650_000, method: "CASH", notes: "Remise des versements de Hadiza Mamane", occurredAt: d("2026-11-02"), createdBy: admin.id },
      { tenantId, partnerId: partners.MAR, type: "OFFSET", amount: 186_000, method: "OTHER", notes: "Commission Hadiza Mamane déduite de l'argent encaissé", occurredAt: d("2026-11-02"), createdBy: admin.id },
    ],
  });

  // Historique SMS
  const batch = "demo-rappel-hajj";
  const hajjPilgrims = await prisma.user.findMany({ where: { tenantId, role: "PILGRIM" }, take: 9 });
  await prisma.smsMessage.createMany({
    data: [
      ...hajjPilgrims.map((u) => ({
        tenantId, to: u.phone!, toNormalized: u.phone!, recipientName: u.name, recipientId: u.id, body: "Rappel : réunion d'information Hajj 2027 samedi 9 janvier à 10h au siège de l'agence. Merci d'apporter votre passeport.",
        segments: 1, source: "MANUAL", batchId: batch, sender: "VOTREAGENCE", status: "SENT", sentById: admin.id, sentByName: admin.name, createdAt: d("2026-12-19T09:30:00"),
      })),
      { tenantId, to: "+22799001117", toNormalized: "+22799001117", recipientName: "Adamou Harouna", body: "Votre Agence : versement de 1 450 000 FCFA reçu. Votre Omra Décembre 2026 est soldée. Merci !", segments: 1, source: "PAYMENT", sender: "VOTREAGENCE", status: "SENT", createdAt: d("2026-10-15T11:02:00") },
      { tenantId, to: "+22799001125", toNormalized: "+22799001125", recipientName: "Kadidja Mounkaïla", body: "Bienvenue chez Votre Agence ! Votre espace pèlerin est créé : suivez vos paiements et documents en ligne.", segments: 1, source: "ACCOUNT", sender: "VOTREAGENCE", status: "SENT", createdAt: d("2026-12-18T16:40:00") },
    ],
  });

  console.log(`Agence démo prête : ${PILGRIMS.length} pèlerins, ${OFFERS.length} voyages, ${PARTNERS.length} apporteurs.`);
  console.log(`Connexion : ${DEMO_ADMIN_EMAIL} / ${PASSWORD}`);
}

async function main() {
  assertLocalDatabase();
  await clean();
  if (!process.argv.includes("--clean")) await seed();
  else console.log("Agence démo supprimée.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
