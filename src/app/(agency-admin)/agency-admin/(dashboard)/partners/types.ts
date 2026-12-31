import type { LedgerTotals, PartnerKind, PartnerRules, PartnerSettings } from "@/lib/partners";
import type { LedgerCollection, LedgerLine, LedgerTransaction } from "@/lib/partners-server";

export type PartnerRow = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  kind: PartnerKind;
  active: boolean;
  notes: string | null;
  rules: PartnerRules | null;
  createdAt: string;
  totals: LedgerTotals;
};

export type PartnerDetail = PartnerRow & {
  lines: LedgerLine[];
  collections: LedgerCollection[];
  transactions: LedgerTransaction[];
};

export type { PartnerSettings };
