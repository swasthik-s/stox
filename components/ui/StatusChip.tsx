import { Chip, type ChipRootProps } from "@heroui/react";

type ChipColor = "default" | "accent" | "success" | "warning" | "danger";

const SEVERITY_COLOR: Record<string, ChipColor> = {
  Critical: "danger",
  High: "warning",
  Medium: "default",
  Pending: "warning",
  Approved: "success",
  Rejected: "danger",
  Active: "success",
  KVI: "accent",
  Verified: "success",
  Draft: "default",
  Ready: "success",
  Later: "default",
};

export function severityColor(severity: string): ChipColor {
  return SEVERITY_COLOR[severity] ?? "default";
}

type StatusChipProps = Omit<ChipRootProps, "color" | "children"> & {
  status?: string;
  color?: ChipColor;
  children?: React.ReactNode;
};

export function StatusChip({ status, color, children, ...rest }: StatusChipProps) {
  return (
    <Chip
      size="sm"
      variant="soft"
      color={color ?? (status ? severityColor(status) : "default")}
      {...rest}
    >
      {children ?? status}
    </Chip>
  );
}
