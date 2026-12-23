import React from "react";
import type { AssetInventorySummary } from "../types/api";

interface SummaryCardsProps {
  summary: AssetInventorySummary | null;
  loading?: boolean;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  summary,
  loading = false,
}) => {
  const cards = [
    {
      label: "Total Assets",
      value: summary?.total_assets ?? 0,
      accent: "text-slate-900",
      border: "border-slate-200",
    },
    {
      label: "Supported",
      value: summary?.supported_assets ?? 0,
      accent: "text-emerald-700",
      border: "border-emerald-200",
    },
    {
      label: "Flagged / Corrupted",
      value: summary?.flagged_assets ?? 0,
      accent: "text-amber-700",
      border: "border-amber-200",
    },
    {
      label: "Duplicate Groups",
      value: summary?.duplicate_groups ?? 0,
      accent: "text-indigo-700",
      border: "border-indigo-200",
    },
    {
      label: "Missing",
      value: summary?.missing_assets ?? 0,
      accent: "text-slate-600",
      border: "border-slate-200",
    },
    {
      label: "Scan Errors",
      value: summary?.total_errors ?? 0,
      accent: "text-rose-700",
      border: "border-rose-200",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`bg-white rounded-xl border ${card.border} px-4 py-3.5 shadow-sm`}
        >
          <div className="text-xs font-medium text-slate-500">{card.label}</div>
          <div className={`text-2xl font-bold mt-1 ${card.accent}`}>
            {loading ? "…" : card.value.toLocaleString()}
          </div>
        </div>
      ))}
    </div>
  );
};