import { EmptyState } from "@heroui/react";
import { type ReactNode } from "react";

type EmptyPanelProps = {
  title?: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyPanel({
  title = "Nothing here yet",
  description,
  icon,
  action,
  className,
}: EmptyPanelProps) {
  return (
    <EmptyState
      className={`flex flex-col items-center justify-center gap-2 px-6 py-10 text-center ${className ?? ""}`}
    >
      {icon && <span className="mb-1 text-muted">{icon}</span>}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && (
        <div className="max-w-md text-xs leading-relaxed text-muted">{description}</div>
      )}
      {action && <div className="mt-2">{action}</div>}
    </EmptyState>
  );
}
