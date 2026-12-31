"use client";

import type { CommissionRule, CommissionType } from "@/lib/partners";

/** Saisie d'une règle de commission : montant fixe par pèlerin ou % du forfait. */
export default function RuleFields({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: CommissionRule;
  onChange: (rule: CommissionRule) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">{label}</p>
      <div className="flex gap-2">
        <select
          value={value.type}
          disabled={disabled}
          onChange={(e) => onChange({ type: e.target.value as CommissionType, value: 0 })}
          className="px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:bg-gray-50"
        >
          <option value="FIXED">Montant fixe</option>
          <option value="PERCENT">% du forfait</option>
        </select>
        <div className="relative flex-1">
          <input
            type="number"
            min={0}
            max={value.type === "PERCENT" ? 100 : undefined}
            step={value.type === "PERCENT" ? 0.5 : 1000}
            value={Number.isFinite(value.value) ? value.value : 0}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, value: e.target.value === "" ? 0 : Number(e.target.value) })}
            className="w-full pl-3 pr-16 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:bg-gray-50"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">
            {value.type === "PERCENT" ? "%" : "FCFA"}
          </span>
        </div>
      </div>
    </div>
  );
}
