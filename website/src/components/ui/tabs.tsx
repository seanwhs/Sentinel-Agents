import * as React from "react";
import { cn } from "@/lib/utils";

interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number; // 0..100
}

export function Progress({ value, className, ...props }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-ink-700", className)}
      {...props}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-teal-accent to-cyan-glow transition-all"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export interface TabsProps {
  tabs: { id: string; label: string; icon?: React.ReactNode }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ tabs, active, onChange, className }: TabsProps) {
  return (
    <div className={cn("inline-flex flex-wrap gap-1 rounded-xl border border-ink-600 bg-ink-800/70 p-1", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors",
            active === t.id
              ? "bg-teal-accent text-white shadow"
              : "text-ink-300 hover:bg-ink-700 hover:text-white",
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}
