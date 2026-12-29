"use client";

import React from "react";
import { ShieldCheck, CheckCircle2, Info, AlertCircle } from "lucide-react";
import type { ReliabilityStatus } from "@/types/calora";
import { useApp } from "@/components/providers/AppProvider";

export function ReliabilityBadge({
  status,
  compact = false,
}: {
  status: ReliabilityStatus;
  compact?: boolean;
}) {
  const { t } = useApp();

  const config: Record<
    ReliabilityStatus,
    { labelAr: string; labelEn: string; cls: string; Icon: React.ElementType }
  > = {
    official_verified: {
      labelAr: "موثق من المصدر الرسمي",
      labelEn: "Official Verified",
      cls: "bg-emerald-500/12 text-emerald-400 border-emerald-500/25",
      Icon: ShieldCheck,
    },
    calculated_verified: {
      labelAr: "محسوب من مكونات موثقة",
      labelEn: "Calculated Verified",
      cls: "bg-sky-500/12 text-sky-400 border-sky-500/25",
      Icon: CheckCircle2,
    },
    estimated: {
      labelAr: "تقديري",
      labelEn: "Estimated",
      cls: "bg-amber-500/12 text-amber-400 border-amber-500/25",
      Icon: Info,
    },
    unavailable: {
      labelAr: "غير متوفر",
      labelEn: "Unavailable",
      cls: "bg-slate-500/15 text-slate-400 border-slate-500/25",
      Icon: AlertCircle,
    },
  };

  const c = config[status] || config.estimated;
  const Icon = c.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${c.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {compact ? (status === "official_verified" ? t("موثق", "Verified") : t(c.labelAr, c.labelEn)) : t(c.labelAr, c.labelEn)}
    </span>
  );
}
