export type CurrencyCode = 'JPY' | 'USD';

export type WalletDataSource = 'live' | 'sample';

export interface TokenHolding {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  mintAuthority: boolean;
  freezeAuthority: boolean;
  top10HolderPct: number;
  gtScore: number | null;
  isAggregate?: boolean;
  aggregateCount?: number;
}

export interface ExcludedSpamToken {
  mint: string;
  symbol: string;
  name: string;
  reason: string;
}

export interface WalletPnl {
  realizedUsd: number;
  unrealizedUsd: number;
  totalUsd: number;
  winRatePct: number;
  available?: boolean;
  tokensTracked?: number;
}

export interface WalletSnapshot {
  address: string;
  label: string;
  profileDescription?: string;
  source: WalletDataSource;
  fallbackReason?: string;
  fetchedAt: string;
  jpyPerUsd: number;
  holdings: TokenHolding[];
  excludedSpam: ExcludedSpamToken[];
  pnl: WalletPnl;
  totalHoldings?: number;
}

export interface CashoutItemEstimate {
  mint: string;
  symbol: string;
  paperValueUsd: number;
  estimatedCashoutUsd: number;
  haircutUsd: number;
  haircutPct: number;
  poolReserveSharePct: number;
}

export interface CashoutSummary {
  totalPaperUsd: number;
  totalCashoutUsd: number;
  totalHaircutUsd: number;
  totalHaircutPct: number;
  items: CashoutItemEstimate[];
}

export interface EverydayUnits {
  ramenBowls: number;
  onigiriCount: number;
  trainRides: number;
}

export interface RiskFootnote {
  id: string;
  severity: 'high' | 'medium' | 'info';
  tokenSymbol?: string;
  message: string;
}

export interface ReceiptLineItem {
  holding: TokenHolding;
  valueUsd: number;
  valueJpy: number;
  sharePct: number;
  cashoutUsd: number;
  cashoutJpy: number;
  haircutPct: number;
}

export interface ComputedReceipt {
  snapshot: WalletSnapshot;
  items: ReceiptLineItem[];
  totalPaperUsd: number;
  totalPaperJpy: number;
  totalCashoutUsd: number;
  totalCashoutJpy: number;
  cashout: CashoutSummary;
  everydayUnits: EverydayUnits;
  riskFootnotes: RiskFootnote[];
  topMoverExplanation: string | null;
  topMoverSymbol: string | null;
  receiptNumber: string;
}
