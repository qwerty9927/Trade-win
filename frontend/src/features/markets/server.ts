/** Server-side entry for the markets feature; kept out of `index.ts` so client bundles never pull it in. */
export { type MarketsResult, loadMarkets } from "@/features/markets/services/loadMarkets";
