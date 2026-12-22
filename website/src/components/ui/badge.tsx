import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-teal-accent text-white",
        cyan: "border-transparent bg-cyan-glow/15 text-cyan-glow border-cyan-glow/30",
        outline: "border-ink-500 text-ink-200",
        warn: "border-transparent bg-signal-orange/15 text-signal-orange border-signal-orange/30",
        green: "border-transparent bg-signal-green/15 text-emerald-300 border-signal-green/30",
        red: "border-transparent bg-signal-red/15 text-red-300 border-signal-red/30",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
