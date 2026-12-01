import { Item } from "./types";

export type BundleBreakSuggestion = {
  item: Item;
  bundlesToBreak: number;
  piecesAdded: number;
  resultingPcsStock: number;
  remainingOuterStock: number;
  totalCostReconciled: number | null;
};
