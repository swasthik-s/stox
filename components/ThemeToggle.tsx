"use client";

import { Switch, useTheme } from "@heroui/react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme("system");
  const isDark = resolvedTheme === "dark";

  return (
    <Switch
      isSelected={isDark}
      onChange={(selected) => setTheme(selected ? "dark" : "light")}
      size="sm"
      aria-label="Dark mode"
    >
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb>
            <Switch.Icon>
              {isDark ? (
                <Moon className="size-2.5" aria-hidden />
              ) : (
                <Sun className="size-2.5" aria-hidden />
              )}
            </Switch.Icon>
          </Switch.Thumb>
        </Switch.Control>
        <span className="text-xs text-muted">{isDark ? "Dark" : "Light"}</span>
      </Switch.Content>
    </Switch>
  );
}
