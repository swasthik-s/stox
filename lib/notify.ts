import { toast } from "@heroui/react";

export type NotifyVariant = "default" | "accent" | "success" | "warning" | "danger";

export function notify(
  title: string,
  opts: { description?: string; variant?: NotifyVariant } = {}
): void {
  const { description, variant = "default" } = opts;
  switch (variant) {
    case "success":
      toast.success(title, { description });
      break;
    case "warning":
      toast.warning(title, { description });
      break;
    case "danger":
      toast.danger(title, { description });
      break;
    case "accent":
      toast.info(title, { description });
      break;
    default:
      toast(title, { description });
  }
}
