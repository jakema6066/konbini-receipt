import { estimateWalletCashout } from './cashout';
import type {
  ComputedReceipt,
  CurrencyCode,
  EverydayUnits,
  ExcludedSpamToken,
  ReceiptLineItem,
  RiskFootnote,
  TokenHolding,
  WalletSnapshot,
} from './types';

export const EVERYDAY_UNIT_PRICES_JPY = {
  ramen: 1100,
  onigiri: 180,
  trainRide: 210,
} as const;

export const RISK_THRESHOLDS = {
  top10HolderPct: 40,
  thinLiquidityUsd: 50_000,
  lowGtScore: 45,
} as const;

/**
 * Converts a JPY total into everyday Tokyo konbini & commute units.
 */
export function computeEverydayUnits(totalJpy: number): EverydayUnits {
  const safeJpy = Math.max(0, totalJpy);
  return {
    ramenBowls: Math.floor(safeJpy / EVERYDAY_UNIT_PRICES_JPY.ramen),
    onigiriCount: Math.floor(safeJpy / EVERYDAY_UNIT_PRICES_JPY.onigiri),
    trainRides: Math.floor(safeJpy / EVERYDAY_UNIT_PRICES_JPY.trainRide),
  };
}

/**
 * Generates plain-language risk footnotes grounded in token metadata and spam filters.
 */
export function generateRiskFootnotes(
  holdings: TokenHolding[],
  excludedSpam: ExcludedSpamToken[],
): RiskFootnote[] {
  const footnotes: RiskFootnote[] = [];

  for (const token of holdings) {
    if (token.isAggregate) continue;
    if (token.mintAuthority) {
      footnotes.push({
        id: `mint-${token.mint}`,
        severity: 'high',
        tokenSymbol: token.symbol,
        message: `${token.symbol}: mint authority is still active — supply can be inflated by the deployer.`,
      });
    }

    if (token.freezeAuthority) {
      footnotes.push({
        id: `freeze-${token.mint}`,
        severity: 'high',
        tokenSymbol: token.symbol,
        message: `${token.symbol}: freeze authority is active — token transfers can be frozen.`,
      });
    }

    if (token.top10HolderPct > RISK_THRESHOLDS.top10HolderPct) {
      footnotes.push({
        id: `conc-${token.mint}`,
        severity: token.top10HolderPct >= 60 ? 'high' : 'medium',
        tokenSymbol: token.symbol,
        message: `${token.symbol}: top 10 wallets hold ${token.top10HolderPct.toFixed(1)}% of supply (high whale concentration).`,
      });
    }

    if (token.liquidityUsd < RISK_THRESHOLDS.thinLiquidityUsd) {
      footnotes.push({
        id: `liq-${token.mint}`,
        severity: 'medium',
        tokenSymbol: token.symbol,
        message: `${token.symbol}: thin DEX liquidity (${formatCompactUsd(token.liquidityUsd)}) — selling may incur heavy slippage.`,
      });
    }

    if (token.gtScore !== null && token.gtScore < RISK_THRESHOLDS.lowGtScore) {
      footnotes.push({
        id: `gt-${token.mint}`,
        severity: 'medium',
        tokenSymbol: token.symbol,
        message: `${token.symbol}: low GeckoTerminal trust score (${token.gtScore}/100).`,
      });
    }
  }

  if (excludedSpam.length > 0) {
    const shown = excludedSpam.slice(0, 3).map((s) => `${s.symbol} (${s.reason})`).join('; ');
    const rest = excludedSpam.length - 3;
    footnotes.push({
      id: 'spam-excluded',
      severity: 'info',
      message: `${excludedSpam.length} spam/dust/impostor token${excludedSpam.length > 1 ? 's' : ''} excluded from totals: ${shown}${rest > 0 ? `; +${rest} more` : ''}.`,
    });
  }

  return footnotes;
}

/**
 * Generates a grounded one-liner explaining the top 24h mover using only observed numbers.
 */
export function buildTopMoverExplanation(items: ReceiptLineItem[]): {
  symbol: string | null;
  explanation: string | null;
} {
  if (items.length === 0) {
    return { symbol: null, explanation: null };
  }

  // Prefer meaningful positions (>= 1% share) if any exist
  const meaningful = items.filter((item) => item.sharePct >= 1);
  const pool = meaningful.length > 0 ? meaningful : items;

  const topMover = [...pool].sort(
    (a, b) => Math.abs(b.holding.change24hPct) - Math.abs(a.holding.change24hPct),
  )[0];

  if (!topMover) {
    return { symbol: null, explanation: null };
  }

  const { symbol, change24hPct, volume24hUsd, liquidityUsd } = topMover.holding;
  const direction = change24hPct >= 0 ? 'climbed' : 'dropped';
  const signedMove = formatSignedPct(change24hPct);
  const volStr = formatCompactUsd(volume24hUsd);
  const liqStr = formatCompactUsd(liquidityUsd);

  const turnoverNote =
    liquidityUsd > 0 && volume24hUsd / liquidityUsd >= 2
      ? `high turnover (${(volume24hUsd / liquidityUsd).toFixed(1)}x pool liquidity)`
      : `against ${liqStr} DEX liquidity`;

  return {
    symbol,
    explanation: `Top 24h mover: ${symbol} ${direction} ${signedMove} on ${volStr} 24h volume (${turnoverNote}), moving a ${topMover.sharePct.toFixed(1)}% slice of this basket.`,
  };
}

/**
 * Deterministic short receipt number derived from the wallet address.
 */
export function deriveReceiptNumber(address: string): string {
  let hash = 2166136261;
  for (let i = 0; i < address.length; i += 1) {
    hash ^= address.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = Math.abs(hash) % 900000 + 100000;
  return `TYO-${positive}`;
}

/**
 * Computes the complete receipt model from a wallet snapshot.
 */
export function computeReceipt(snapshot: WalletSnapshot): ComputedReceipt {
  const cashout = estimateWalletCashout(snapshot.holdings);
  const cashoutByMint = new Map(cashout.items.map((c) => [c.mint, c]));
  const totalPaperUsd = cashout.totalPaperUsd;
  const jpyPerUsd = snapshot.jpyPerUsd > 0 ? snapshot.jpyPerUsd : 155;

  const items: ReceiptLineItem[] = snapshot.holdings
    .map((holding) => {
      const valueUsd = Math.max(0, holding.amount * holding.priceUsd);
      const valueJpy = valueUsd * jpyPerUsd;
      const sharePct = totalPaperUsd > 0 ? (valueUsd / totalPaperUsd) * 100 : 0;
      const cashoutEstimate = cashoutByMint.get(holding.mint);
      const cashoutUsd = cashoutEstimate ? cashoutEstimate.estimatedCashoutUsd : valueUsd;
      const haircutPct = cashoutEstimate ? cashoutEstimate.haircutPct : 0;

      return {
        holding,
        valueUsd,
        valueJpy,
        sharePct,
        cashoutUsd,
        cashoutJpy: cashoutUsd * jpyPerUsd,
        haircutPct,
      };
    })
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const totalPaperJpy = totalPaperUsd * jpyPerUsd;
  const totalCashoutUsd = cashout.totalCashoutUsd;
  const totalCashoutJpy = totalCashoutUsd * jpyPerUsd;

  const everydayUnits = computeEverydayUnits(totalPaperJpy);
  const riskFootnotes = generateRiskFootnotes(snapshot.holdings, snapshot.excludedSpam);
  const mover = buildTopMoverExplanation(items);

  return {
    snapshot,
    items,
    totalPaperUsd,
    totalPaperJpy,
    totalCashoutUsd,
    totalCashoutJpy,
    cashout,
    everydayUnits,
    riskFootnotes,
    topMoverExplanation: mover.explanation,
    topMoverSymbol: mover.symbol,
    receiptNumber: deriveReceiptNumber(snapshot.address),
  };
}

export function formatJpy(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}¥${Math.abs(rounded).toLocaleString('en-US')}`;
}

export function formatUsd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrency(amountUsd: number, jpyPerUsd: number, currency: CurrencyCode): string {
  return currency === 'JPY' ? formatJpy(amountUsd * jpyPerUsd) : formatUsd(amountUsd);
}

export function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatAmount(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 10_000) return Math.round(amount).toLocaleString('en-US');
  if (amount >= 100) return amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (amount >= 1) return amount.toLocaleString('en-US', { maximumFractionDigits: 3 });
  return amount.toLocaleString('en-US', { maximumFractionDigits: 5 });
}

export function formatSignedPct(pct: number): string {
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

export function formatPriceUsd(price: number): string {
  if (price > 0 && price < 0.01) return `$${price.toPrecision(3)}`;
  return formatUsd(price);
}
