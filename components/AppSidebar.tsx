"use client";

import { Badge, Button, Chip, Separator, Sheet, cn } from "@heroui/react";
import { Boxes, type LucideIcon } from "lucide-react";
import { ModuleName } from "@/lib/types";

export type NavItem = {
  name: ModuleName;
  group: string;
  icon: LucideIcon;
  permission?: ModuleName;
};

type SidebarNavProps = {
  items: NavItem[];
  groups: string[];
  active: ModuleName;
  pendingApprovalsCount: number;
  onNavigate: (name: ModuleName) => void;
  currentRole: string;
  className?: string;
};

export function SidebarNav({
  items,
  groups,
  active,
  pendingApprovalsCount,
  onNavigate,
  currentRole,
  className,
}: SidebarNavProps) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="px-2 pb-3 pt-1">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <Boxes className="size-5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-base font-bold tracking-[0.12em] text-foreground">
              STOX
            </span>
            <span className="block text-[10px] font-semibold tracking-[0.14em] text-muted">
              RETAIL INTELLIGENCE
            </span>
          </span>
        </div>
        <Separator className="my-3" />
        <div className="flex items-center gap-2 px-1">
          <span className="relative flex size-2 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-success" />
          </span>
          <span className="truncate text-xs font-medium text-muted">
            Al Madina · {currentRole}
          </span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-1" aria-label="Modules">
        {groups.map((g) => (
          <div key={g} className="mb-4">
            <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
              {g}
            </p>
            <div className="flex flex-col gap-0.5">
              {items
                .filter((n) => n.group === g)
                .map((n) => {
                  const isActive = active === n.name;
                  return (
                    <Button
                      key={n.name}
                      variant={isActive ? "secondary" : "ghost"}
                      size="sm"
                      fullWidth
                      className={cn(
                        "justify-start gap-2.5 text-[13px]",
                        isActive && "font-semibold"
                      )}
                      onPress={() => onNavigate(n.name)}
                    >
                      <n.icon className="size-4 shrink-0" aria-hidden />
                      <span className="flex-1 truncate text-left">{n.name}</span>
                      {n.name === "Approvals" && pendingApprovalsCount > 0 && (
                        <Badge color="danger" size="sm" variant="soft" className="shrink-0">
                          {pendingApprovalsCount}
                        </Badge>
                      )}
                    </Button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-separator px-2 pt-3">
        <Chip size="sm" variant="soft" color="default" className="w-full justify-center">
          STOX · Blueprint v1.0
        </Chip>
      </div>
    </div>
  );
}

export function MobileSidebar(props: Omit<SidebarNavProps, "className"> & {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { isOpen, onOpenChange, ...rest } = props;
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} placement="left">
      <Sheet.Backdrop>
        <Sheet.Content className="w-72">
          <Sheet.Dialog aria-label="Navigation">
            <Sheet.CloseTrigger />
            <Sheet.Body className="p-3">
              <SidebarNav
                {...rest}
                onNavigate={(name) => {
                  rest.onNavigate(name);
                  onOpenChange(false);
                }}
              />
            </Sheet.Body>
          </Sheet.Dialog>
        </Sheet.Content>
      </Sheet.Backdrop>
    </Sheet>
  );
}
