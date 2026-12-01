import { Card, cn } from "@heroui/react";
import { type ReactNode } from "react";

type PanelCardProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  footer?: ReactNode;
};

export function PanelCard({
  title,
  description,
  actions,
  children,
  className,
  contentClassName,
  footer,
}: PanelCardProps) {
  return (
    <Card className={cn("overflow-visible", className)}>
      {(title || description || actions) && (
        <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-separator px-5 py-4">
          <div className="min-w-0">
            {title && (
              <Card.Title
                className="text-[15px] font-semibold"
                render={(props) => <h2 {...props} />}
              >
                {title}
              </Card.Title>
            )}
            {description && (
              <Card.Description className="mt-0.5 text-xs">{description}</Card.Description>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </Card.Header>
      )}
      <Card.Content className={cn("px-5 py-4", contentClassName)}>{children}</Card.Content>
      {footer && (
        <Card.Footer className="border-t border-separator px-5 py-3">{footer}</Card.Footer>
      )}
    </Card>
  );
}
