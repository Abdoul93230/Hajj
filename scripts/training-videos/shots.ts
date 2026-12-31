/**
 * Plans de tournage : pour chaque tutoriel, une prise de vue par étape
 * (même ordre que les étapes du tutoriel dans src/lib/training/content-*.ts).
 *
 * Locateurs (voir cdp.ts) : text:…, box:… (la carte qui contient ce texte),
 * title:…, ph:… (placeholder), label:… (champ sous ce libellé), css:…, suffixe @n.
 *
 * Règle d'or : on ne clique JAMAIS un bouton qui enregistre (Enregistrer,
 * Créer, Rembourser, Ouvrir son accès, Marquer dossier déposé…). On le montre.
 */
import type { Act, RealStep } from "./shoot";

const P = "/agency-admin";

/** Ouvre le dossier d'un pèlerin depuis la liste (recherche + œil « Voir le dossier »). */
const dossier = (name: string): Act[] => [
  { goto: `${P}/pilgrims` },
  { type: ["ph:Rechercher par nom", name] },
  { wait: 900 },
  { open: "title:Voir le dossier" },
];
/** Fiche d'un apporteur depuis la liste. */
const apporteur = (name: string): Act[] => [{ goto: `${P}/partners` }, { wait: 600 }, { open: `text:${name}` }];
/** Volet paiements d'un pèlerin (page Paiements). */
const volet = (name: string): Act[] => [
  { goto: `${P}/payments` },
  { type: ["ph:Rechercher un pèlerin", name] },
  { wait: 900 },
  { click: `box:${name}` },
  { wait: 900 },
];
const programme: Act[] = [{ goto: `${P}/voyages` }, { click: "title:Programme du voyage" }, { wait: 900 }];

export const SHOTS: Record<string, RealStep[]> = {
  // ─── Démarrage ────────────────────────────────────────────────────────────
  "decouvrir-espace": [
    { url: P, target: 'css:a[href="/agency-admin/pilgrims"]' },
    { target: "box:Restes à recouvrer" },
    { target: "title:Aide et tutoriels", press: true, after: [{ wait: 600 }] },
  ],
  "changer-saison": [
    { url: P, target: "text:Saison 2026", press: true, after: [{ wait: 400 }] },
    { url: `${P}/pilgrims`, before: [{ click: "text:Saison 2026" }, { wait: 400 }], target: "text:Saison 2025" },
  ],
  "securiser-compte": [
    { url: P, target: "title:Changer mon mot de passe", press: true, nav: true, afterTarget: "label:NOUVEAU MOT DE PASSE" },
    {
      before: [
        { type: ["label:MOT DE PASSE ACTUEL", "Demo-2026"] },
        { type: ["label:NOUVEAU MOT DE PASSE", "Kaaba-2027!"] },
        { type: ["label:CONFIRMER LE NOUVEAU MOT DE PASSE", "Kaaba-2027!"] },
        { blur: true },
      ],
      target: "text:Enregistrer",
    },
  ],

  // ─── Voyages ──────────────────────────────────────────────────────────────
  "creer-hajj": [
    { url: P, target: 'css:a[href="/agency-admin/voyages"]', press: true, nav: true, afterTarget: "text:Hajj 2026" },
    {
      target: "text:+ Créer un Voyage",
      press: true,
      after: [
        { type: ["label:NOM DU VOYAGE (FR)", "Hajj 2027 · Formule Économique"] },
        { select: ["label:TYPE", "Hajj"] },
        { type: ["label:TARIF ADULTE", "3900000"] },
        { type: ["label:TARIF COUPLE", "7600000"] },
        { blur: true },
      ],
      afterTarget: "label:TARIF ADULTE",
    },
    {
      before: [
        { type: ["label:DATE DE DÉPART", "2027-05-09"] },
        { type: ["label:DATE DE RETOUR", "2027-06-01"] },
        { type: ["label:NOMBRE MAX DE PÈLERINS", "50"] },
        { blur: true },
      ],
      target: "text:Enregistrer le Voyage",
    },
  ],
  "creer-omra": [
    {
      url: `${P}/voyages`,
      before: [{ scroll: "text:+ Créer ce voyage@2" }],
      target: "text:+ Créer ce voyage@2",
      press: true,
      afterTarget: "label:NOM DU VOYAGE (FR)",
    },
    {
      before: [
        { type: ["label:TARIF ADULTE", "1950000"] },
        { type: ["label:DATE DE DÉPART", "2027-02-12"] },
        { type: ["label:DATE DE RETOUR", "2027-02-26"] },
        { type: ["label:NOMBRE MAX DE PÈLERINS", "40"] },
        { blur: true },
      ],
      target: "text:Enregistrer le Voyage",
    },
  ],
  "programme-voyage": [
    { url: `${P}/voyages`, target: "title:Programme du voyage", press: true, after: [{ wait: 900 }] },
    { before: [...programme, { scroll: "text:🗓️ Programme jour par jour" }], target: "text:🏨 Hôtels" },
    { before: [{ scroll: "text:Enregistrer@last" }], target: "text:Enregistrer@last" },
  ],
  "vols-affectation": [
    { url: `${P}/voyages`, before: [{ click: "title:Programme du voyage" }, { wait: 900 }], target: "text:Un vol" },
    { url: `${P}/voyages`, target: "title:Gérer les pèlerins", press: true, after: [{ wait: 1500 }, { scroll: "text:À affecter" }], afterTarget: "text:À affecter" },
    {
      url: `${P}/voyages`,
      before: [
        { click: "title:Gérer les pèlerins@2" },
        { wait: 1500 },
        { type: ["ph:N° BILLET", "235-2114567890"] },
        { type: ["ph:PNR", "K7XQ2B"] },
      ],
      target: "ph:N° BILLET",
    },
  ],
  manifeste: [
    { url: `${P}/voyages`, before: [{ click: "title:Gérer les pèlerins" }, { wait: 1500 }], target: "text:Manifeste", press: true, after: [{ follow: "text:Manifeste" }] },
    { target: "text:Imprimer" },
  ],

  // ─── Pèlerins ─────────────────────────────────────────────────────────────
  "inscrire-pelerin": [
    { url: `${P}/pilgrims`, target: "text:Ajouter un Pèlerin", press: true, after: [{ wait: 500 }] },
    {
      before: [
        { type: ["label:NOM COMPLET", "Ousmane Garba Issa"] },
        { type: ["ph:00 00 00 00", "96 45 12 30"] },
        { blur: true },
      ],
      target: "ph:00 00 00 00",
    },
    {
      before: [
        { select: ["opt:Formule Confort", "Formule Confort"] },
        { wait: 500 },
        { select: ["opt:Venu directement", "Imam Souleymane"] },
        { scroll: "opt:Venu directement" },
      ],
      target: "opt:Venu directement",
    },
    { before: [{ scroll: "text:Enregistrer@last" }], target: "text:Enregistrer@last" },
  ],
  "dossier-pelerin": [
    {
      url: `${P}/pilgrims`,
      before: [{ type: ["ph:Rechercher par nom", "Fatouma"] }, { wait: 900 }],
      target: "title:Voir le dossier",
      press: true,
      nav: true,
    },
    { target: "text:Paiements@2", press: true, after: [{ wait: 600 }] },
    { before: [{ click: "text:Infos" }, { wait: 400 }], target: "text:Modifier le dossier", press: true, after: [{ wait: 600 }] },
  ],
  "statuts-pelerin": [
    { url: `${P}/pilgrims`, target: "text:Complet@1" },
    { before: dossier("Safiatou"), target: "text:Uploader le visa → Visa obtenu" },
    { url: `${P}/pilgrims`, before: [{ select: ["css:select@1", "Visa obtenu"] }, { wait: 700 }], target: "css:select@1" },
  ],
  "retrouver-pelerin": [
    { url: `${P}/pilgrims`, before: [{ type: ["ph:Rechercher par nom", "Tahoua"] }, { wait: 900 }], target: "ph:Rechercher par nom" },
    { url: `${P}/pilgrims`, before: [{ select: ["css:select@2", "Impayé"] }, { wait: 700 }], target: "css:select@2" },
  ],
  "acces-pelerin": [
    { url: "/fr/compte", as: "pilgrim", target: 'css:a[href="/fr/compte/mes-documents"]', press: true, nav: true },
    { before: dossier("Fatouma"), target: "text:Réinitialiser le mot de passe" },
  ],
  "badge-pelerin": [
    { before: dossier("Fatouma"), target: "text:Badge / Carte", press: true, after: [{ follow: "text:Badge / Carte" }] },
    { target: "text:Imprimer" },
  ],

  // ─── Documents ────────────────────────────────────────────────────────────
  "deposer-document": [
    { url: `${P}/documents`, target: "text:Aïssata Boureima", press: true, after: [{ wait: 900 }] },
    { target: "text:Ajouter", press: true, after: [{ wait: 600 }] },
  ],
  "valider-document": [
    { url: `${P}/documents`, before: [{ click: "text:Moctar Alhassane" }, { wait: 900 }], target: "title:Ouvrir l'aperçu", press: true, after: [{ wait: 1200 }] },
    { url: `${P}/documents`, before: [{ click: "text:Moctar Alhassane" }, { wait: 900 }], target: "text:Valider@last" },
    { url: `${P}/documents`, before: [{ click: "text:Moctar Alhassane" }, { wait: 900 }], target: "text:Recalé" },
  ],
  visa: [
    { before: dossier("Abdoulaye Moussa"), target: "text:Marquer dossier déposé" },
    { before: dossier("Safiatou"), target: "text:Uploader le visa → Visa obtenu" },
  ],

  // ─── Paiements ────────────────────────────────────────────────────────────
  "enregistrer-versement": [
    {
      url: `${P}/payments`,
      before: [{ type: ["ph:Rechercher un pèlerin", "Fatouma"] }, { wait: 900 }],
      target: "box:Fatouma Hassane",
      press: true,
      after: [{ wait: 900 }],
      afterTarget: "text:Enregistrer un paiement",
    },
    { before: [{ click: "text:Enregistrer un paiement" }, { wait: 600 }], target: "text:½ reste", press: true, after: [{ wait: 300 }] },
    { target: "text:Virement", press: true, after: [{ wait: 300 }] },
    { target: "text:Enregistrer@last" },
  ],
  "recu-paiement": [
    { before: volet("Fatouma Hassane"), target: "title:Voir le reçu", press: true, after: [{ follow: "title:Voir le reçu" }] },
    { target: "text:Imprimer" },
  ],
  remboursement: [
    { before: dossier("Fatouma"), target: "text:Remboursement", press: true, after: [{ wait: 600 }] },
    { target: "text:Total versé", press: true, after: [{ wait: 300 }], afterTarget: "text:Rembourser" },
  ],
  "corriger-paiement": [
    { before: volet("Fatouma Hassane"), target: "title:Modifier", press: true, after: [{ wait: 600 }] },
    { before: volet("Fatouma Hassane"), target: "title:Supprimer" },
  ],
  "suivi-finances": [
    { url: `${P}/payments`, target: "box:Reste à collecter" },
    { url: `${P}/payments`, before: [{ select: ["css:select@2", "Partiel"] }, { wait: 700 }], target: "css:select@2" },
  ],

  // ─── Apporteurs ───────────────────────────────────────────────────────────
  "bareme-commissions": [
    { url: `${P}/partners`, target: "text:Modifier", press: true, after: [{ wait: 600 }] },
    { target: "text:% du forfait" },
    { target: "text:Au solde du pèlerin@last" },
  ],
  "creer-apporteur": [
    {
      url: `${P}/partners`,
      target: "text:+ Nouvel apporteur",
      press: true,
      after: [
        { type: ["label:NOM COMPLET", "Moussa Abdou Kané"] },
        { type: ["ph:00 00 00 00", "97 12 45 78"] },
        { select: ["label:TYPE", "Imam"] },
        { type: ["label:VILLE", "Maradi"] },
        { blur: true },
      ],
      afterTarget: "label:NOM COMPLET",
    },
    { before: [{ click: "text:Barème particulier pour cet apporteur" }, { wait: 400 }], target: "text:Créer l'apporteur" },
  ],
  "rattacher-apporteur": [
    { before: [...dossier("Fatouma"), { scroll: "text:Appliquer le barème actuel" }], target: "css:select@last" },
    { target: "text:Appliquer le barème actuel" },
  ],
  "encaissement-apporteur": [
    { before: [...volet("Habsatou Issa"), { click: "text:Enregistrer un paiement" }, { wait: 600 }], target: "text:Argent reçu par" },
    { before: apporteur("Mariama Issoufou"), target: "text:Il remet l'argent", press: true, after: [{ wait: 600 }] },
  ],
  "payer-apporteur": [
    { before: apporteur("Imam Souleymane Hamani"), target: "text:Vous lui devez" },
    { target: "text:Payer l'apporteur", press: true, after: [{ wait: 600 }] },
    { before: apporteur("Mariama Issoufou"), target: "text:Compensation", press: true, after: [{ wait: 600 }] },
  ],
  "espace-lien-apporteur": [
    { before: apporteur("Mariama Issoufou"), target: "text:Envoyer le lien par WhatsApp" },
    { target: "text:Ouvrir son accès" },
    { url: "/fr/apporteur", as: "partner", before: [{ scroll: "box:Reste à recevoir" }], target: "box:Reste à recevoir" },
  ],
  "releve-apporteur": [
    { before: apporteur("Imam Souleymane Hamani"), target: "text:Relevé imprimable", press: true, after: [{ follow: "text:Relevé imprimable" }] },
  ],

  // ─── Messages ─────────────────────────────────────────────────────────────
  "sms-groupe": [
    { url: `${P}/messages`, target: "text:Par voyage", press: true, after: [{ wait: 600 }] },
    { before: [{ select: ["text:Modèle…", "Convocation voyage"] }, { wait: 400 }], target: "css:textarea" },
    { target: "text:Envoyer à@last" },
  ],
  "sms-automatiques": [
    { url: `${P}/messages`, target: "text:Historique", press: true, after: [{ wait: 900 }] },
    { url: `${P}/abonnement`, target: "text:SMS :" },
  ],

  // ─── Mon agence ───────────────────────────────────────────────────────────
  abonnement: [
    { url: `${P}/abonnement`, target: "box:Pack 100 pèlerins" },
    { before: [{ scroll: "box:250 pèlerins" }], target: "box:250 pèlerins" },
    { before: [{ scroll: "text:15 jours de délai de grâce" }], target: "text:15 jours de délai de grâce" },
  ],
  "personnaliser-site": [
    { url: `${P}/personalisation`, target: "text:🖼️ Logo & Contact", press: true, nav: true },
    { target: "text:Enregistrer" },
  ],
  "site-public": [
    { url: "/fr/offres", as: "anon", device: "phone", before: [{ scroll: "text:Réserver cette offre" }], target: "text:Réserver cette offre" },
    { url: "/fr/compte", as: "anon", device: "phone", target: "text:Créer un compte" },
  ],
};
