import { Card, Chip, cn } from "@heroui/react";
import { type ReactNode } from "react";

export type MetricTone = "default" | "accent" | "success" | "warning" | "danger";

const TONE_CHIP: Record<MetricTone, string> = {
  default: "bg-default text-default-foreground",
  accent: "bg-accent-soft text-accent-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  danger: "bg-danger-soft text-danger-soft-foreground",
};

type MetricCardProps = {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: MetricTone;
  className?: string;
  onPress?: () => void;
  isActive?: boolean;
};

export function MetricCard({
  label,
  value,
  sub,
  icon,
  tone = "default",
  className,
  onPress,
  isActive,
}: MetricCardProps) {
  const body = (
    <Card
      className={cn(
        "h-full gap-3 p-4 transition-colors",
        onPress && "cursor-pointer hover:bg-surface-hover",
        isActive && "ring-2 ring-accent",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          {label}
        </span>
        {icon && (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              TONE_CHIP[tone]
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="nums text-[26px] font-bold leading-none tracking-tight text-foreground">
        {value}
      </div>
      {sub && <div className="text-xs leading-snug text-muted">{sub}</div>}
    </Card>
  );

  if (onPress) {
    return (
      <button
        type="button"
        onClick={onPress}
        className="block h-full w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        aria-pressed={isActive}
      >
        {body}
      </button>
    );
  }

  return body;
}

export { Chip };
