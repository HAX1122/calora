"use client";

import React from "react";
import { motion } from "framer-motion";
import { Flame } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

interface CalorieRingProps {
  target: number;
  consumed: number;
  remaining: number;
  burned: number;
}

export function CalorieRing({ target, consumed, remaining, burned }: CalorieRingProps) {
  const { t } = useApp();
  const radius = 84;
  const stroke = 14;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const pct = target > 0 ? Math.min(1, Math.max(0, consumed / target)) : 0;
  const strokeDashoffset = circumference - pct * circumference;
  const overBudget = remaining < 0;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 180 180">
          <circle
            cx="90"
            cy="90"
            r={normalizedRadius}
            fill="transparent"
            stroke="var(--bg-elevated)"
            strokeWidth={stroke}
          />
          <motion.circle
            cx="90"
            cy="90"
            r={normalizedRadius}
            fill="transparent"
            stroke={overBudget ? "#FB7185" : "var(--accent-lime)"}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            {overBudget ? t("تجاوزت الهدف بـ", "Over target by") : t("السعرات المتبقية", "Remaining")}
          </span>
          <span
            className={`text-4xl font-bold tracking-tight tabular-nums mt-0.5 ${
              overBudget ? "text-rose-400" : "text-[var(--text-primary)]"
            }`}
          >
            {Math.abs(Math.round(remaining))}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            {t("سعرة حرارية", "kcal")}
          </span>
        </div>
      </div>

      {/* Three Key Pill Metrics below Ring (Target / Consumed / Activity Burned separately) */}
      <div className="grid grid-cols-3 gap-2 w-full mt-3">
        <div className="calora-surface p-2.5 text-center">
          <div className="text-[10px] text-[var(--text-secondary)]">{t("المستهدف", "Target")}</div>
          <div className="text-sm font-bold tabular-nums mt-0.5">{Math.round(target)}</div>
        </div>
        <div className="calora-surface p-2.5 text-center">
          <div className="text-[10px] text-[var(--text-secondary)]">{t("المستهلك", "Eaten")}</div>
          <div className="text-sm font-bold tabular-nums mt-0.5 text-[var(--accent-lime)]">
            {Math.round(consumed)}
          </div>
        </div>
        <div className="calora-surface p-2.5 text-center">
          <div className="text-[10px] text-[var(--text-secondary)] flex items-center justify-center gap-0.5">
            <Flame className="h-3 w-3 text-amber-400" />
            <span>{t("محروق (منفصل)", "Burned")}</span>
          </div>
          <div className="text-sm font-bold tabular-nums mt-0.5 text-amber-400">
            {Math.round(burned)}
          </div>
        </div>
      </div>
    </div>
  );
}
