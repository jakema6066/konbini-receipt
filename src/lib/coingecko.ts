import { DEFAULT_JPY_PER_USD, getSampleFallbackForAddress } from './mock';
import type {
  ExcludedSpamToken,
  TokenHolding,
  WalletPnl,
  WalletSnapshot,
} from './types';
import { truncateAddress } from './validation';

const DEMO_BASE_URL = 'https://api.coingecko.com/api/v3';
const PRO_BASE_URL = 'https://pro-api.coingecko.com/api/v3';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ENRICHED_TOKENS = 8;

interface CoinGeckoConfig {
  baseUrl: string;
  headerName: string;
  apiKey: string;
  tier: 'pro' | 'demo';
}

export function getCoinGeckoConfig(): CoinGeckoConfig | null {
  // Preferred: server proxy (/api/coingecko) — key stays server-side, no CORS.
  if ((import.meta.env.VITE_COINGECKO_PROXY ?? '') === '1') {
    return { baseUrl: '/api/coingecko?path=', headerName: 'x-proxy', apiKey: '', tier: 'pro' };
  }
  const proKey = (import.meta.env.VITE_COINGECKO_PRO_KEY ?? '').trim();
  if (proKey) {
    return {
      baseUrl: PRO_BASE_URL,
      headerName: 'x-cg-pro-api-key',
      apiKey: proKey,
      tier: 'pro',
    };
  }

  const demoKey = (import.meta.env.VITE_COINGECKO_API_KEY ?? '').trim();
  if (demoKey) {
    return {
      baseUrl: DEMO_BASE_URL,
      headerName: 'x-cg-demo-api-key',
      apiKey: demoKey,
      tier: 'demo',
    };
  }

  return null;
}

async function cgFetchJson<T>(config: CoinGeckoConfig, path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = config.baseUrl.includes('?path=') ? `${config.baseUrl}${encodeURIComponent(path)}` : `${config.baseUrl}${path}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        [config.headerName]: config.apiKey,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`CoinGecko HTTP ${response.status} on ${path}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

interface RawBalanceItem {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number;
  valueUsd: number;
  change24hPct: number;
  reserveUsd: number;
  coinId: string | null;
}

/**
 * Defensively parses CoinGecko /onchain/wallets/{address}/balances?networks=solana responses.
 */
export function parseBalancesResponse(payload: unknown): RawBalanceItem[] {
  const root = asRecord(payload);
  if (!root) return [];

  const dataField = root.data;
  let rows: unknown[] = [];

  if (Array.isArray(dataField)) {
    rows = dataField;
  } else {
    const dataObj = asRecord(dataField);
    const attrs = asRecord(dataObj?.attributes);
    if (Array.isArray(attrs?.balances)) {
      rows = attrs.balances;
    } else if (Array.isArray(root.balances)) {
      rows = root.balances;
    }
  }

  const parsed: RawBalanceItem[] = [];
  for (const row of rows) {
    const obj = asRecord(row);
    if (!obj) continue;
    const attrs = asRecord(obj.attributes) ?? obj;
    const tokenObj = asRecord(attrs.token) ?? attrs;

    const mint = String(
      tokenObj.address ?? attrs.token_address ?? attrs.mint ?? obj.id ?? '',
    ).replace(/^solana_/, '');
    const symbol = String(tokenObj.symbol ?? attrs.symbol ?? 'UNKNOWN').toUpperCase();
    const name = String(tokenObj.name ?? attrs.name ?? symbol);
    const amount = toNumber(attrs.amount ?? attrs.balance ?? attrs.quantity, 0);
    const priceUsd = toNumber(
      attrs.price_usd ?? tokenObj.price_usd ?? attrs.price_in_usd,
      0,
    );
    const valueUsd = toNumber(attrs.value_usd ?? attrs.usd_value, amount * priceUsd);
    const change24hPct = toNumber(
      attrs.h24_price_change_percentage ?? attrs.price_change_percentage_24h ?? attrs.change_24h ?? 0,
      0,
    );

    if (!mint || amount <= 0) continue;
    parsed.push({
      mint,
      symbol,
      name,
      amount,
      priceUsd: priceUsd > 0 ? priceUsd : amount > 0 ? valueUsd / amount : 0,
      valueUsd,
      change24hPct,
      reserveUsd: toNumber(attrs.total_reserve_in_usd, 0),
      coinId: typeof attrs.coingecko_coin_id === 'string' ? attrs.coingecko_coin_id : null,
    });
  }

  return parsed;
}

/**
 * Defensively parses CoinGecko /onchain/wallets/{address}/pnl?networks=solana responses.
 */
export function parsePnlResponse(payload: unknown): WalletPnl {
  const root = asRecord(payload);
  const dataObj = asRecord(root?.data);
  const attrs = asRecord(dataObj?.attributes) ?? dataObj ?? root ?? {};
  const realizedUsd = toNumber(attrs.total_realized_pnl_usd ?? attrs.realized_pnl_usd ?? attrs.realized_pnl, 0);
  const unrealizedUsd = toNumber(attrs.total_unrealized_pnl_usd ?? attrs.unrealized_pnl_usd ?? attrs.unrealized_pnl, 0);
  const stats = Array.isArray(attrs.token_stats) ? attrs.token_stats : [];
  const tokensTracked = toNumber(attrs.total_tokens, stats.length);
  let winRatePct = 0;
  const rawWinRate = toNumber(attrs.win_rate ?? attrs.win_rate_percentage, 0);
  if (rawWinRate > 0) {
    winRatePct = rawWinRate <= 1 ? rawWinRate * 100 : rawWinRate;
  } else if (stats.length > 0) {
    const wins = stats.filter((s) => {
      const r = asRecord(s) ?? {};
      return toNumber(r.realized_pnl_usd, 0) + toNumber(r.unrealized_pnl_usd, 0) > 0;
    }).length;
    winRatePct = (wins / stats.length) * 100;
  }
  return {
    realizedUsd,
    unrealizedUsd,
    totalUsd: realizedUsd + unrealizedUsd,
    winRatePct,
    available: tokensTracked > 0 || stats.length > 0,
    tokensTracked,
  };
}

/**
 * Fetches live JPY/USD exchange rate via CoinGecko /simple/price.
 */
async function fetchJpyPerUsd(config: CoinGeckoConfig): Promise<number> {
  try {
    const data = await cgFetchJson<Record<string, { jpy?: number; usd?: number }>>(
      config,
      '/simple/price?ids=usd-coin&vs_currencies=jpy,usd',
    );
    const jpy = data?.['usd-coin']?.jpy;
    const usd = data?.['usd-coin']?.usd ?? 1;
    if (typeof jpy === 'number' && jpy > 50 && jpy < 500 && usd > 0) {
      return jpy / usd;
    }
  } catch {
    // Fall back to default rate cleanly
  }
  return DEFAULT_JPY_PER_USD;
}

interface TokenEnrichment {
  liquidityUsd: number;
  volume24hUsd: number;
  change24hPct?: number;
  priceUsd?: number;
  mintAuthority: boolean;
  freezeAuthority: boolean;
  top10HolderPct: number;
  gtScore: number | null;
}

/**
 * Enriches a single Solana token using CoinGecko's /tokens/{addr}/info and /tokens/{addr}?include=top_pools.
 */
async function enrichSolanaToken(
  config: CoinGeckoConfig,
  mint: string,
): Promise<TokenEnrichment> {
  const [infoRes, tokenRes] = await Promise.allSettled([
    cgFetchJson<unknown>(
      config,
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
    ),
    cgFetchJson<unknown>(
      config,
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`,
    ),
  ]);

  let gtScore: number | null = null;
  let mintAuthority = false;
  let freezeAuthority = false;
  let top10HolderPct = 0;

  if (infoRes.status === 'fulfilled') {
    const root = asRecord(infoRes.value);
    const attrs = asRecord(asRecord(root?.data)?.attributes);
    if (attrs) {
      const score = attrs.gt_score;
      gtScore = typeof score === 'number' ? Math.round(score) : null;
      const holders = asRecord(attrs.holders);
      const distribution = asRecord(holders?.distribution_percentage);
      top10HolderPct = toNumber(distribution?.top_10, 0);

      // Authority flags when provided by info metadata
      mintAuthority = attrs.mint_authority === 'yes' || attrs.mint_authority === true;
freezeAuthority = attrs.freeze_authority === 'yes' || attrs.freeze_authority === true;
    }
  }

  let liquidityUsd = 0;
  let volume24hUsd = 0;
  let change24hPct: number | undefined;
  let priceUsd: number | undefined;

  if (tokenRes.status === 'fulfilled') {
    const root = asRecord(tokenRes.value);
    const attrs = asRecord(asRecord(root?.data)?.attributes);
    if (attrs) {
      liquidityUsd = toNumber(attrs.total_reserve_in_usd, 0);
      const volObj = asRecord(attrs.volume_usd);
      volume24hUsd = toNumber(volObj?.h24, 0);
      const parsedPrice = toNumber(attrs.price_usd, 0);
      if (parsedPrice > 0) priceUsd = parsedPrice;
    }

    // Check included top_pools for deeper liquidity / 24h price change if missing
    if (Array.isArray(root?.included)) {
      let topPoolReserve = 0;
      for (const inc of root.included) {
        const incAttrs = asRecord(asRecord(inc)?.attributes);
        if (!incAttrs) continue;
        const reserve = toNumber(incAttrs.reserve_in_usd, 0);
        if (reserve > topPoolReserve) {
          topPoolReserve = reserve;
          const pctChange = asRecord(incAttrs.price_change_percentage);
          if (pctChange?.h24 !== undefined) {
            change24hPct = toNumber(pctChange.h24, 0);
          }
        }
      }
      if (liquidityUsd === 0 && topPoolReserve > 0) {
        liquidityUsd = topPoolReserve;
      }
    }
  }

  return {
    liquidityUsd,
    volume24hUsd,
    change24hPct,
    priceUsd,
    mintAuthority,
    freezeAuthority,
    top10HolderPct,
    gtScore,
  };
}

export const CANONICAL_MINTS: Record<string, string[]> = {
  SOL: ['11111111111111111111111111111111', 'So11111111111111111111111111111111111111112'],
  USDC: ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
  USDT: ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'],
  ETH: ['7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs'],
  WETH: ['7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs'],
  WBTC: ['3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh'],
  BTC: ['3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh'],
};

export function isLikelySpam(item: RawBalanceItem): string | null {
  const canonical = CANONICAL_MINTS[item.symbol];
  if (canonical && !canonical.includes(item.mint)) {
    return `Impostor ${item.symbol} mint (not the canonical wrapped mint)`;
  }
  if (/https?:\/\/|\.xyz|\.com|claim|voucher|airdrop/i.test(`${item.name} ${item.symbol}`)) {
    return 'Suspicious URL/airdrop label';
  }
  if (item.valueUsd < 0.05) {
    return 'Dust balance (< $0.05)';
  }
  return null;
}

/**
 * Loads a Solana wallet snapshot from CoinGecko API when an API key is configured,
 * falling back cleanly to a clearly-labelled sample snapshot on missing key or error.
 */
export async function fetchWalletSnapshot(address: string): Promise<WalletSnapshot> {
  const cleanAddress = address.trim();
  const config = getCoinGeckoConfig();

  if (!config) {
    return getSampleFallbackForAddress(
      cleanAddress,
      'Sample snapshot — add API key for live data',
    );
  }

  try {
    const [balancesPayload, pnlPayload, jpyPerUsd] = await Promise.all([
      cgFetchJson<unknown>(
        config,
        `/onchain/wallets/${encodeURIComponent(cleanAddress)}/balances?networks=solana`,
      ),
      cgFetchJson<unknown>(
        config,
        `/onchain/wallets/${encodeURIComponent(cleanAddress)}/pnl?networks=solana`,
      ).catch(() => null),
      fetchJpyPerUsd(config),
    ]);

    const rawBalances = parseBalancesResponse(balancesPayload);
    if (rawBalances.length === 0) {
      return getSampleFallbackForAddress(
        cleanAddress,
        'Sample snapshot — live API returned no Solana balances (add/check API plan)',
      );
    }

    const excludedSpam: ExcludedSpamToken[] = [];
    const validRaw: RawBalanceItem[] = [];

    for (const item of rawBalances) {
      const spamReason = isLikelySpam(item);
      if (spamReason) {
        excludedSpam.push({
          mint: item.mint,
          symbol: item.symbol,
          name: item.name,
          reason: spamReason,
        });
      } else {
        validRaw.push(item);
      }
    }

    const topBalances = validRaw
      .sort((a, b) => b.valueUsd - a.valueUsd)
      .slice(0, MAX_ENRICHED_TOKENS);

    const enrichments = await Promise.all(
      topBalances.map((item) => enrichSolanaToken(config, item.mint)),
    );

    const holdings: TokenHolding[] = topBalances.map((item, idx) => {
      const extra = enrichments[idx];
      return {
        mint: item.mint,
        symbol: item.symbol,
        name: item.name,
        amount: item.amount,
        // Balances price is authoritative; enrichment price only if it agrees within 25%
        priceUsd:
          extra.priceUsd && item.priceUsd > 0 && Math.abs(extra.priceUsd / item.priceUsd - 1) <= 0.25
            ? extra.priceUsd
            : item.priceUsd,
        change24hPct: extra.change24hPct ?? item.change24hPct,
        volume24hUsd: extra.volume24hUsd,
        liquidityUsd: extra.liquidityUsd || item.reserveUsd,
        mintAuthority: extra.mintAuthority,
        freezeAuthority: extra.freezeAuthority,
        top10HolderPct: extra.top10HolderPct,
        gtScore: extra.gtScore,
      };
    });

    const tail = validRaw.slice(MAX_ENRICHED_TOKENS);
    const tailValue = tail.reduce((s, i) => s + i.valueUsd, 0);
    if (tail.length > 0 && tailValue >= 0.01) {
      holdings.push({
        mint: 'aggregate-tail',
        symbol: `+${tail.length} MORE`,
        name: `${tail.length} smaller tokens combined`,
        amount: tailValue,
        priceUsd: 1,
        change24hPct: 0,
        volume24hUsd: 0,
        liquidityUsd: Math.max(tailValue * 20, 50_000),
        mintAuthority: false,
        freezeAuthority: false,
        top10HolderPct: 0,
        gtScore: null,
        isAggregate: true,
        aggregateCount: tail.length,
      });
    }
    const pnl = pnlPayload
      ? parsePnlResponse(pnlPayload)
      : { realizedUsd: 0, unrealizedUsd: 0, totalUsd: 0, winRatePct: 0, available: false, tokensTracked: 0 };

    return {
      address: cleanAddress,
      label: `Live Wallet (${truncateAddress(cleanAddress)})`,
      source: 'live',
      fetchedAt: new Date().toISOString(),
      jpyPerUsd,
      holdings,
      excludedSpam,
      pnl,
      totalHoldings: rawBalances.length + excludedSpam.length,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'CoinGecko request failed';
    return getSampleFallbackForAddress(
      cleanAddress,
      `Sample snapshot — live fetch failed (${message})`,
    );
  }
}
