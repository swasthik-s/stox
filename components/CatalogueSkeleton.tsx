"use client";

import { Card, Skeleton } from "@heroui/react";

/**
 * Shown while the shared item catalogue is being read for the first time, so
 * the app never flashes "0 SKUs" or empty tables while data is loading.
 */
export function CatalogueSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-live="polite">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="p-4">
            <Skeleton className="mb-2 h-3 w-24 rounded-md" />
            <Skeleton className="mb-1 h-7 w-20 rounded-md" />
            <Skeleton className="h-3 w-32 rounded-md" />
          </Card>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i} className="flex flex-col gap-3 p-4">
            <Skeleton className="h-4 w-40 rounded-md" />
            {Array.from({ length: 6 }).map((_, j) => (
              <Skeleton key={j} className="h-3 w-full rounded-md" />
            ))}
          </Card>
        ))}
      </div>
      <Card className="flex flex-col gap-2 p-4">
        <Skeleton className="h-4 w-48 rounded-md" />
        <Skeleton className="h-3 w-full rounded-md" />
        <Skeleton className="h-3 w-5/6 rounded-md" />
        <Skeleton className="h-3 w-2/3 rounded-md" />
      </Card>
    </div>
  );
}
