import type { CashoutItemEstimate, CashoutSummary, TokenHolding } from './types';

export const BASE_SWAP_FEE = 0.003; // 0.30% typical DEX fee
export const MAX_HAIRCUT = 0.95; // 95% cap for effectively illiquid positions
export const DEEP_IMPACT_THRESHOLD = 0.15; // 15% of one side of pool reserve

export const CASHOUT_METHOD_NOTE =
  'Estimate only: models single-tx DEX exit via constant-product slippage against half of reported USD pool liquidity + 0.30% swap fee, with extra depth penalty above 15% reserve share.';

/**
 * Estimates the realizable USD cash-out value for a single token holding.
 *
 * Model:
 * - Quote-side pool reserve R = liquidityUsd / 2.
 * - Reserve share ratio r = positionUsd / R.
 * - Constant-product price impact = r / (1 + r).
 * - Total haircut = min(0.95, 0.003 + r / (1 + r) + extraDepthPenalty),
 *   where extraDepthPenalty = 0.15 * max(0, r - 0.15) captures thin-book degradation.
 * - If liquidityUsd <= 0, haircut is 95% (illiquid).
 */
export function estimateHoldingCashout(holding: TokenHolding): CashoutItemEstimate {
  const paperValueUsd = Math.max(0, holding.amount * holding.priceUsd);

  if (paperValueUsd === 0) {
    return {
      mint: holding.mint,
      symbol: holding.symbol,
      paperValueUsd: 0,
      estimatedCashoutUsd: 0,
      haircutUsd: 0,
      haircutPct: 0,
      poolReserveSharePct: 0,
    };
  }

  if (holding.liquidityUsd <= 0) {
    const haircutUsd = paperValueUsd * MAX_HAIRCUT;
    return {
      mint: holding.mint,
      symbol: holding.symbol,
      paperValueUsd,
      estimatedCashoutUsd: paperValueUsd - haircutUsd,
      haircutUsd,
      haircutPct: MAX_HAIRCUT * 100,
      poolReserveSharePct: 100,
    };
  }

  const quoteReserveUsd = holding.liquidityUsd / 2;
  const reserveRatio = paperValueUsd / quoteReserveUsd;
  const ammImpact = reserveRatio / (1 + reserveRatio);
  const depthPenalty =
    reserveRatio > DEEP_IMPACT_THRESHOLD
      ? 0.15 * (reserveRatio - DEEP_IMPACT_THRESHOLD)
      : 0;

  const haircutFraction = Math.min(MAX_HAIRCUT, BASE_SWAP_FEE + ammImpact + depthPenalty);
  const haircutUsd = paperValueUsd * haircutFraction;
  const estimatedCashoutUsd = Math.max(0, paperValueUsd - haircutUsd);

  return {
    mint: holding.mint,
    symbol: holding.symbol,
    paperValueUsd,
    estimatedCashoutUsd,
    haircutUsd,
    haircutPct: haircutFraction * 100,
    poolReserveSharePct: Math.min(100, reserveRatio * 100),
  };
}

/**
 * Aggregates cash-out estimates across all holdings in a wallet.
 */
export function estimateWalletCashout(holdings: TokenHolding[]): CashoutSummary {
  const items = holdings.map(estimateHoldingCashout);
  const totalPaperUsd = items.reduce((sum, item) => sum + item.paperValueUsd, 0);
  const totalCashoutUsd = items.reduce((sum, item) => sum + item.estimatedCashoutUsd, 0);
  const totalHaircutUsd = Math.max(0, totalPaperUsd - totalCashoutUsd);
  const totalHaircutPct = totalPaperUsd > 0 ? (totalHaircutUsd / totalPaperUsd) * 100 : 0;

  return {
    totalPaperUsd,
    totalCashoutUsd,
    totalHaircutUsd,
    totalHaircutPct,
    items,
  };
}
