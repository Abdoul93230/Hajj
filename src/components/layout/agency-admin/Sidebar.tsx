"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserRole } from "@/types";
import LogoutButton from "@/components/ui/LogoutButton";
import { PLATFORM_NAME } from "@/lib/platform-brand";

// Seules les pages réellement implémentées sont listées ici — les entrées sans
// page (Groupes, Billets d'avion, Hôtels, Transports, Guides, Crédits & Soldes,
// Factures & Devis, Planning, Messages…) redirigeaient vers une 404.
const NAV: { href: string; label: string; Icon: ({ active }: { active: boolean }) => React.ReactElement }[] = [
  { href: "",           label: "Tableau de bord",    Icon: DashboardIcon },
  { href: "/pilgrims",  label: "Pèlerins",           Icon: PilgrimsIcon },
  { href: "/voyages",   label: "Voyages",            Icon: VoyagesIcon },
  { href: "/documents", label: "Documents Pèlerins", Icon: DocumentsIcon },
  { href: "/payments",  label: "Paiements",          Icon: PaymentsIcon },
  { href: "/partners",  label: "Apporteurs",         Icon: PartnersIcon },
  { href: "/messages",  label: "Messages SMS",       Icon: MessagesIcon },
  { href: "/formation", label: "Formation",          Icon: FormationIcon },
];

// La rangée « Équipe / Portail / Paramètres » a été retirée : aucune de ces
// pages n'est implémentée (liens morts vers une 404).

export default function AgencyAdminSidebar({
  user,
  tenantName,
  tenantSlug,
  logoUrl,
  selfPersonalisation,
  showSubscription,
  showPartners = true,
}: {
  user: { name: string; email: string; role: UserRole };
  tenantName: string;
  tenantSlug: string;
  logoUrl?: string | null;
  /** true = la plateforme a ouvert la personnalisation à cette agence. */
  selfPersonalisation?: boolean;
  /** Entrée « Abonnement » (formule, quotas, échéance) — admin uniquement. */
  showSubscription?: boolean;
  /** Entrée « Apporteurs » — selon la permission partners:read. */
  showPartners?: boolean;
}) {
  const pathname = usePathname();
  const base = "/agency-admin";
  const currentYear = new Date().getFullYear();

  // « Personnalisation » n'apparaît que si le superadmin l'a activée pour CETTE
  // agence (Tenant.selfPersonalization) ET pour l'ADMIN de l'agence (un agent ne
  // personnalise pas) — voir /agency-admin/personalisation.
  const isAdmin = user.role === "AGENCY_ADMIN";
  const items = [
    ...NAV.filter((n) => n.href !== "/partners" || showPartners),
    ...(selfPersonalisation && isAdmin
      ? [{ href: "/personalisation", label: "Personnalisation", Icon: PersonalisationIcon }]
      : []),
    ...(showSubscription && isAdmin
      ? [{ href: "/abonnement", label: "Abonnement", Icon: SubscriptionIcon }]
      : []),
  ];

  function isActive(href: string) {
    const full = `${base}${href}`;
    if (href === "") return pathname === base || pathname === base + "/";
    return pathname === full || pathname.startsWith(full + "/");
  }

  return (
    <aside className="w-64 min-w-[256px] bg-brand-deep flex flex-col h-screen sticky top-0">
      {/* ── Logo ── */}
      <div className="px-5 py-5 border-b border-white/10 flex-shrink-0">
        <div className="flex items-center gap-3">
          {/* Même logo que le portail public (tenant.theme.logoUrl → défaut
              plateforme hajj-e). Boîte large : le lockup horizontal (~3:1)
              serait illisible dans l'ancien carré 40×40. */}
          {logoUrl ? (
            <div className="h-10 w-[72px] rounded-xl bg-white flex items-center justify-center flex-shrink-0 overflow-hidden px-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoUrl}
                alt={tenantName}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-gold-light flex items-center justify-center flex-shrink-0">
              <span className="text-brand-deep font-black text-sm leading-none">
                {tenantSlug.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-white font-bold text-sm leading-tight truncate">{tenantName}</p>
            <p className="text-gold-light text-[9px] font-bold uppercase tracking-widest mt-0.5">
              Agence Partenaire
            </p>
          </div>
        </div>
      </div>

      {/* ── Nav ── */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto space-y-0.5">
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={`${base}${item.href}`}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all group ${
                active
                  ? "bg-gold-light/15 text-gold-light"
                  : "text-white/55 hover:text-white hover:bg-white/5"
              }`}
            >
              <item.Icon active={active} />
              <span className="truncate">{item.label}</span>
              {active && (
                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-gold-light flex-shrink-0" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* ── Footer ── */}
      <div className="border-t border-white/10 flex-shrink-0">
        <div className="px-3 pt-2 pb-1 space-y-1">
          {/* Changement volontaire du mot de passe → page dédiée (la modale
              forcée du 1re connexion reste gérée par ForcePasswordChange) */}
          <Link
            href={`${base}/change-password`}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
              isActive("/change-password")
                ? "bg-gold-light/15 text-gold-light"
                : "text-white/55 hover:text-white hover:bg-white/5"
            }`}
            title="Changer mon mot de passe"
          >
            <svg
              className="w-[15px] h-[15px] flex-shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
            <span className="truncate">Changer mon mot de passe</span>
          </Link>

          <div className="flex items-center justify-around">
            <LogoutButton
              className="p-2 rounded-lg text-white/30 hover:text-red-400 hover:bg-red-500/10 transition-all"
              title="Se déconnecter"
            />
          </div>
        </div>

        {/* Branding */}
        <div className="px-4 pb-3 text-center">
          <p className="text-white/25 text-[9px] font-bold tracking-widest uppercase">
            {PLATFORM_NAME} • v1.0
          </p>
          <p className="text-white/15 text-[9px] mt-0.5">
            {tenantName} © {currentYear}
          </p>
        </div>
      </div>
    </aside>
  );
}

// ── Icon helpers ───────────────────────────────────────────────────────────────

function NavIcon({ active, d, d2 }: { active: boolean; d: string; d2?: string }) {
  return (
    <svg
      className={`w-[15px] h-[15px] flex-shrink-0 transition-colors ${
        active ? "text-gold-light" : "text-white/40 group-hover:text-white/70"
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
      {d2 && <path strokeLinecap="round" strokeLinejoin="round" d={d2} />}
    </svg>
  );
}

function DashboardIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />;
}
function PilgrimsIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />;
}
function VoyagesIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />;
}
function PaymentsIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />;
}
function DocumentsIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />;
}
function MessagesIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />;
}
function FormationIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />;
}
function PartnersIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />;
}
function SubscriptionIcon({ active }: { active: boolean }) {
  return <NavIcon active={active} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />;
}
function PersonalisationIcon({ active }: { active: boolean }) {
  return (
    <NavIcon
      active={active}
      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      d2="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
    />
  );
}
