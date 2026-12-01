"use client";

import { Input } from "@heroui/react";

type CellNumberInputProps = {
  value: number | null;
  onValueChange: (value: number | null) => void;
  step?: number;
  min?: number;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
  isInvalid?: boolean;
};

export function CellNumberInput({
  value,
  onValueChange,
  step = 1,
  min,
  placeholder,
  className,
  isInvalid,
  "aria-label": ariaLabel,
}: CellNumberInputProps) {
  return (
    <Input
      aria-label={ariaLabel}
      type="number"
      step={step}
      min={min}
      value={value ?? ""}
      placeholder={placeholder}
      variant="secondary"
      className={`nums h-8 w-24 min-w-20 text-xs ${className ?? ""}`}
      data-invalid={isInvalid ? "true" : undefined}
      onChange={(e) => {
        const raw = e.target.value.trim();
        onValueChange(raw === "" ? null : Number(raw));
      }}
    />
  );
}
