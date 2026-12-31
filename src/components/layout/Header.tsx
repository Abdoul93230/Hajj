"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import NextLink from "next/link";
import { useState } from "react";
import Image from "next/image";
import { Menu, X, ShoppingCart, Globe, ChevronDown } from "lucide-react";
import UserMenu from "./UserMenu";
import { spaceHomeForRole, spaceLabelForRole, isLocaleAwareSpace } from "@/lib/space";
import { useTenantBranding } from "@/components/tenant/TenantBranding";
import type { HideableSection } from "@/lib/tenant-theme";
import { DEFAULT_LOGO_URL } from "@/lib/tenant-theme";

const locales = ["fr", "en", "ar"] as const;
const localeNames: Record<string, string> = { fr: "FR", en: "EN", ar: "AR" };

type NavItem = {
  label: string;
  href: string;
  mega?: {
    categoryLabel: string;
    leftImage: string;
    leftTitle: string;
    leftSubtitle: string;
    rightImage: string;
    links: { label: string; href: string }[];
  };
};

function MegaDropdown({ item }: { item: NavItem }) {
  const { mega } = item;
  if (!mega) return null;
  return (
    <div className="absolute top-full left-1/2 -translate-x-1/2 bg-white border border-gray-100 shadow-xl rounded-xl mt-1 z-50 overflow-hidden"
      style={{ width: 640 }}>
      <div className="grid grid-cols-[200px_1fr_200px] gap-0">
        <div className="relative h-full min-h-[180px] overflow-hidden rounded-tl-xl rounded-bl-xl">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url('${mega.leftImage}')` }}
          />
          <div className="absolute inset-0 bg-primary/70" />
          <div className="absolute bottom-0 left-0 right-0 p-4">
            <p className="text-white font-bold text-sm leading-tight">{mega.leftTitle}</p>
            <p className="text-cream-dark text-xs mt-1 leading-snug">{mega.leftSubtitle}</p>
          </div>
        </div>

        <div className="px-6 py-5">
          <p className="text-xs font-bold tracking-widest text-gold mb-3 uppercase">
            {mega.categoryLabel}
          </p>
          <ul className="space-y-1">
            {mega.links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="block text-sm text-gray-700 hover:text-primary py-1 transition-colors hover:translate-x-1 transform duration-150"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative min-h-[180px] overflow-hidden rounded-tr-xl rounded-br-xl">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url('${mega.rightImage}')` }}
          />
          <div className="absolute inset-0 bg-primary/20" />
        </div>
      </div>
    </div>
  );
}

export default function Header({
  user,
}: {
  user: { name: string; role: string; photoUrl?: string | null } | null;
}) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);

  const tn = useTranslations("nav");
  const th = useTranslations("header");
  // Bandeau d'annonce : texte saisi par le superadmin pour CETTE agence
  // (éditeur « Textes du portail » → groupe « Annonce défilante »), traduit fr/en/ar.
  const announcement = useTranslations("announcement")("text").trim();
  const branding = useTenantBranding();
  const hidden = (section: HideableSection) => !!branding?.hiddenSections?.includes(section);
  const brandName = branding?.tenantName ?? "Hajj et Oumra ZAM";
  const logoSrc = branding?.logoUrl ?? DEFAULT_LOGO_URL;

  const NAV: NavItem[] = [
    { label: tn("home"), href: "/" },
    {
      label: tn("about"),
      href: "/a-propos",
      mega: {
        categoryLabel: th("aboutCategory"),
        leftImage: branding?.menuIhramImageUrl ?? "/images/men-ihram.jpg",
        leftTitle: th("aboutLeftTitle"),
        leftSubtitle: th("aboutLeftSubtitle"),
        rightImage: branding?.founderImageUrl ?? "/images/560922223_122098605927071313_4417420479539281621_n.jpg",
        links: [
          ...(hidden("history") ? [] : [{ label: th("aboutLink1"), href: "/notre-histoire" }]),
          { label: th("aboutLink2"), href: "/a-propos" },
          ...(hidden("history") ? [] : [{ label: th("aboutLink3"), href: "/notre-histoire#galerie" }]),
          ...(hidden("testimonials") ? [] : [{ label: th("aboutLink4"), href: "/avis" }]),
          { label: th("aboutLink5"), href: "/#faq" },
          { label: th("aboutLink6"), href: "/contact" },
        ],
      },
    },
    {
      label: tn("hajjUmrah"),
      href: "/offres",
      mega: {
        categoryLabel: th("hajjCategory"),
        leftImage: branding?.makkahImageUrl ?? "/images/kaaba.jpg",
        leftTitle: th("hajjLeftTitle"),
        leftSubtitle: th("hajjLeftSubtitle"),
        rightImage: branding?.hajjImageUrl ?? "/images/tawaf.jpg",
        links: [
          { label: th("hajjLink1"), href: "/offres#umrah-2026" },
          { label: th("hajjLink2"), href: "/offres#umrah-ramadan" },
          { label: th("hajjLink3"), href: "/offres#hajj-2027" },
          { label: th("hajjLink4"), href: "/offres" },
        ],
      },
    },
    {
      label: tn("tools"),
      href: "/guide-pelerin",
      mega: {
        categoryLabel: th("toolsCategory"),
        leftImage: branding?.coranBannerUrl ?? "/images/quran.jpg",
        leftTitle: th("toolsLeftTitle"),
        leftSubtitle: th("toolsLeftSubtitle"),
        rightImage: branding?.menuMosqueUrl ?? "/images/mosque-dome.jpg",
        links: [
          { label: th("toolsLink1"), href: "/guide-pelerin" },
          { label: th("toolsLink2"), href: "/coran" },
          { label: th("toolsLink3"), href: "/qibla" },
          { label: th("toolsLink4"), href: "/guide-pelerin#duas" },
        ],
      },
    },
    { label: tn("shop"), href: "/boutique" },
    { label: tn("ticketing"), href: "/billetterie" },
  ];

  return (
    <div className="sticky top-0 z-50">
      {/* Bandeau d'annonce — texte propre à l'agence (défilant). Si l'agence n'a
          rien saisi, la barre statique par défaut reste affichée. */}
      {announcement ? (
        <div className="bg-primary text-white text-xs py-2 overflow-hidden">
          <div className="flex w-max animate-ticker motion-reduce:animate-none">
            {[0, 1].map((copy) => (
              <span
                key={copy}
                aria-hidden={copy === 1}
                className="flex items-center gap-2 px-6 font-semibold whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-cream-dark inline-block animate-pulse flex-shrink-0" />
                {announcement}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-primary text-white text-xs py-2 px-4 flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold">
            <span className="w-2 h-2 rounded-full bg-cream-dark inline-block animate-pulse" />
            {th("announcement1")}
          </span>
          <span className="hidden sm:block">{th("announcement2")}</span>
        </div>
      )}

      {/* Main header */}
      <header className="bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link href="/" className="flex-shrink-0 flex items-center gap-2">
              {/* Slot logo : le lockup hajj-e est horizontal (~3:1) — boîte large
                  + object-contain pour l'afficher entier (l'ancien object-cover
                  + scale-x[1.5] le recadrait dans un carré). Les logos carrés
                  d'agences ne gardent que leur propre largeur (pas de vide
                  entre le logo et le nom). */}
              <div className="h-[52px] flex-shrink-0 flex items-center">
                <Image
                  src={logoSrc}
                  alt={brandName}
                  width={156}
                  height={52}
                  className="h-full w-auto max-w-[124px] sm:max-w-[156px] object-contain"
                />
              </div>
              <div className="flex flex-col leading-none">
                <span
                  className="font-bold text-xl tracking-tight text-primary"
                  style={{ fontFamily: "var(--font-playfair, serif)" }}
                >
                  {brandName}
                </span>
                <span className="text-xs tracking-widest text-gold-dark font-semibold">
                  {th("logoSubtitle")}
                </span>
              </div>
            </Link>

            {/* Desktop nav */}
            <nav className="hidden lg:flex items-center gap-0 relative">
              {NAV.map((item) => (
                <div
                  key={item.href}
                  className="relative"
                  onMouseEnter={() => item.mega && setOpenDropdown(item.label)}
                  onMouseLeave={() => setOpenDropdown(null)}
                >
                  <Link
                    href={item.href}
                    className={`flex items-center gap-1 px-3 py-2 text-sm font-medium transition-colors rounded ${
                      openDropdown === item.label
                        ? "text-primary"
                        : "text-gray-700 hover:text-primary"
                    }`}
                  >
                    {item.label}
                    {item.mega && (
                      <ChevronDown
                        size={13}
                        className={`transition-transform duration-200 ${openDropdown === item.label ? "rotate-180" : ""}`}
                      />
                    )}
                  </Link>
                  {item.mega && openDropdown === item.label && (
                    <MegaDropdown item={item} />
                  )}
                </div>
              ))}
            </nav>

            {/* Right actions */}
            <div className="flex items-center gap-2">
              <Link href="/boutique" className="p-2 text-gray-500 hover:text-primary">
                <ShoppingCart size={18} />
              </Link>

              {/* Language switcher */}
              <div className="relative">
                <button
                  onClick={() => setLangOpen(!langOpen)}
                  className="flex items-center gap-1 text-sm font-medium text-gray-600 hover:text-primary px-2 py-1"
                >
                  <Globe size={15} />
                  {localeNames[locale]}
                  <ChevronDown size={12} />
                </button>
                {langOpen && (
                  <div className="absolute right-0 mt-1 bg-white border border-gray-100 rounded-lg shadow-lg py-1 min-w-[70px] z-50">
                    {locales.map((l) => (
                      <button
                        key={l}
                        onClick={() => { router.push(pathname, { locale: l }); setLangOpen(false); }}
                        className={`w-full text-left px-4 py-2 text-sm hover:bg-cream hover:text-primary ${
                          l === locale ? "font-bold text-primary" : "text-gray-700"
                        }`}
                      >
                        {localeNames[l]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Espace pèlerin / user */}
              <UserMenu user={user} />

              {/* Mobile toggle */}
              <button
                className="lg:hidden p-2 text-gray-700"
                onClick={() => setMobileOpen(!mobileOpen)}
              >
                {mobileOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </div>

          {/* Mobile menu */}
          {mobileOpen && (
            <div className="lg:hidden border-t border-gray-100 py-3">
              {NAV.map((item) => (
                <div key={item.href}>
                  {item.mega ? (
                    <>
                      <button
                        onClick={() => setMobileExpanded(mobileExpanded === item.label ? null : item.label)}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium text-gray-700 hover:text-primary hover:bg-cream rounded"
                      >
                        {item.label}
                        <ChevronDown
                          size={14}
                          className={`transition-transform ${mobileExpanded === item.label ? "rotate-180" : ""}`}
                        />
                      </button>
                      {mobileExpanded === item.label && (
                        <div className="pl-4 pb-1">
                          {item.mega.links.map((link) => (
                            <Link
                              key={link.href}
                              href={link.href}
                              onClick={() => setMobileOpen(false)}
                              className="block px-3 py-1.5 text-sm text-gray-600 hover:text-primary"
                            >
                              {link.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className="block px-3 py-2 text-sm font-medium text-gray-700 hover:text-primary hover:bg-cream rounded"
                    >
                      {item.label}
                    </Link>
                  )}
                </div>
              ))}
              {user ? (
                (() => {
                  const home = spaceHomeForRole(user.role);
                  const label = spaceLabelForRole(user.role);
                  const cls = "block px-3 py-2 text-sm font-medium text-gray-700 hover:text-primary hover:bg-cream rounded";
                  return isLocaleAwareSpace(home) ? (
                    <Link href={home} onClick={() => setMobileOpen(false)} className={cls}>
                      {label}
                    </Link>
                  ) : (
                    <NextLink href={home} onClick={() => setMobileOpen(false)} className={cls}>
                      {label}
                    </NextLink>
                  );
                })()
              ) : (
                <Link
                  href="/compte"
                  onClick={() => setMobileOpen(false)}
                  className="block px-3 py-2 text-sm font-medium text-gray-700 hover:text-primary hover:bg-cream rounded"
                >
                  {th("pilgrimSpace")}
                </Link>
              )}
            </div>
          )}
        </div>
      </header>
    </div>
  );
}
