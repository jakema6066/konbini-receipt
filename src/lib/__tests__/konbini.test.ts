import { describe, expect, it } from 'vitest';
import { generateBarcode } from '../barcode';
import { estimateHoldingCashout, estimateWalletCashout, MAX_HAIRCUT } from '../cashout';
import { DEMO_WALLETS } from '../mock';
import { askReceipt } from '../qa';
import {
  computeEverydayUnits,
  computeReceipt,
  EVERYDAY_UNIT_PRICES_JPY,
  generateRiskFootnotes,
} from '../receipt';
import type { TokenHolding } from '../types';
import { isValidSolanaAddress, truncateAddress } from '../validation';

function makeHolding(overrides: Partial<TokenHolding> = {}): TokenHolding {
  return {
    mint: 'So11111111111111111111111111111111111111112',
    symbol: 'TEST',
    name: 'Test Token',
    amount: 100,
    priceUsd: 10,
    change24hPct: 5,
    volume24hUsd: 500_000,
    liquidityUsd: 1_000_000,
    mintAuthority: false,
    freezeAuthority: false,
    top10HolderPct: 20,
    gtScore: 85,
    ...overrides,
  };
}

describe('Solana address validation', () => {
  it('accepts valid base58 Solana addresses (32-44 chars)', () => {
    for (const demo of DEMO_WALLETS) {
      expect(isValidSolanaAddress(demo.snapshot.address)).toBe(true);
    }
    expect(isValidSolanaAddress('So11111111111111111111111111111111111111112')).toBe(true);
  });

  it('rejects too-short, too-long, and non-base58 addresses', () => {
    expect(isValidSolanaAddress('')).toBe(false);
    expect(isValidSolanaAddress('tooShort123')).toBe(false);
    // Contains invalid base58 chars: 0, O, I, l
    expect(isValidSolanaAddress('0OIl111111111111111111111111111111111111111')).toBe(false);
    // 45 chars (too long)
    expect(isValidSolanaAddress('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU9')).toBe(false);
  });

  it('truncates long addresses cleanly', () => {
    expect(truncateAddress('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', 4, 4)).toBe(
      '7xKX...gAsU',
    );
  });
});

describe('Cash-out liquidity haircut model', () => {
  it('applies minimal haircut on deep-liquidity positions', () => {
    const deep = estimateHoldingCashout(
      makeHolding({ amount: 10, priceUsd: 180, liquidityUsd: 400_000_000 }),
    );
    expect(deep.paperValueUsd).toBeCloseTo(1800, 2);
    expect(deep.haircutPct).toBeGreaterThan(0.29);
    expect(deep.haircutPct).toBeLessThan(0.5);
    expect(deep.estimatedCashoutUsd).toBeLessThan(deep.paperValueUsd);
  });

  it('increases haircut sharply as position grows relative to pool liquidity', () => {
    const smallPos = estimateHoldingCashout(
      makeHolding({ amount: 100, priceUsd: 1, liquidityUsd: 20_000 }),
    );
    const largePos = estimateHoldingCashout(
      makeHolding({ amount: 5000, priceUsd: 1, liquidityUsd: 20_000 }),
    );
    expect(largePos.haircutPct).toBeGreaterThan(smallPos.haircutPct * 5);
    expect(largePos.estimatedCashoutUsd).toBeLessThan(largePos.paperValueUsd * 0.7);
  });

  it('caps haircut at 95% when pool liquidity is zero', () => {
    const illiquid = estimateHoldingCashout(
      makeHolding({ amount: 1000, priceUsd: 2, liquidityUsd: 0 }),
    );
    expect(illiquid.haircutPct).toBeCloseTo(MAX_HAIRCUT * 100, 4);
    expect(illiquid.estimatedCashoutUsd).toBeCloseTo(100, 2);
  });

  it('aggregates wallet cashout consistently across holdings', () => {
    const summary = estimateWalletCashout(DEMO_WALLETS[1].snapshot.holdings);
    expect(summary.totalPaperUsd).toBeGreaterThan(0);
    expect(summary.totalCashoutUsd).toBeLessThan(summary.totalPaperUsd);
    expect(summary.totalHaircutUsd).toBeCloseTo(
      summary.totalPaperUsd - summary.totalCashoutUsd,
      6,
    );
  });
});

describe('Everyday Tokyo unit conversions', () => {
  it('converts JPY into floored ramen bowls, onigiri, and train rides', () => {
    const units = computeEverydayUnits(11_000);
    expect(units.ramenBowls).toBe(Math.floor(11_000 / EVERYDAY_UNIT_PRICES_JPY.ramen));
    expect(units.onigiriCount).toBe(Math.floor(11_000 / EVERYDAY_UNIT_PRICES_JPY.onigiri));
    expect(units.trainRides).toBe(Math.floor(11_000 / EVERYDAY_UNIT_PRICES_JPY.trainRide));
    expect(units.ramenBowls).toBe(10);
  });

  it('clamps negative totals to zero', () => {
    expect(computeEverydayUnits(-500)).toEqual({
      ramenBowls: 0,
      onigiriCount: 0,
      trainRides: 0,
    });
  });
});

describe('Receipt totals, share math, and barcode', () => {
  it('sorts holdings by value descending and sums share percentages to 100%', () => {
    const receipt = computeReceipt(DEMO_WALLETS[0].snapshot);
    const totalShare = receipt.items.reduce((sum, item) => sum + item.sharePct, 0);
    expect(totalShare).toBeCloseTo(100, 6);

    for (let i = 1; i < receipt.items.length; i += 1) {
      expect(receipt.items[i - 1].valueUsd).toBeGreaterThanOrEqual(receipt.items[i].valueUsd);
    }

    const sumUsd = receipt.items.reduce((sum, item) => sum + item.valueUsd, 0);
    expect(receipt.totalPaperUsd).toBeCloseTo(sumUsd, 6);
    expect(receipt.totalPaperJpy).toBeCloseTo(
      sumUsd * DEMO_WALLETS[0].snapshot.jpyPerUsd,
      4,
    );
  });

  it('generates a deterministic barcode for a given wallet address', () => {
    const b1 = generateBarcode(DEMO_WALLETS[0].snapshot.address);
    const b2 = generateBarcode(DEMO_WALLETS[0].snapshot.address);
    expect(b1).toEqual(b2);
    expect(b1.bars.length).toBeGreaterThan(20);
  });
});

describe('Risk footnote generation', () => {
  it('flags mint authority, freeze authority, >40% concentration, thin liquidity, and spam', () => {
    const risky = makeHolding({
      symbol: 'RUG',
      mintAuthority: true,
      freezeAuthority: true,
      top10HolderPct: 68.4,
      liquidityUsd: 8_400,
      gtScore: 22,
    });

    const notes = generateRiskFootnotes(
      [risky],
      [{ mint: 'Spam111111111111111111111111111111111111111', symbol: 'FAKE', name: 'Fake', reason: 'Zero liquidity' }],
    );

    const joined = notes.map((n) => n.message).join(' ');
    expect(joined).toContain('mint authority');
    expect(joined).toContain('freeze authority');
    expect(joined).toContain('68.4%');
    expect(joined).toContain('thin DEX liquidity');
    expect(joined).toContain('22/100');
    expect(joined).toContain('FAKE');
  });

  it('produces zero token risk flags for clean blue-chip holdings', () => {
    const clean = makeHolding({
      mintAuthority: false,
      freezeAuthority: false,
      top10HolderPct: 18,
      liquidityUsd: 100_000_000,
      gtScore: 95,
    });
    expect(generateRiskFootnotes([clean], [])).toHaveLength(0);
  });
});

describe('Ask-the-receipt grounded Q&A', () => {
  const degenReceipt = computeReceipt(DEMO_WALLETS[1].snapshot);

  it('answers biggest holding, riskiest token, cash-out gap, PnL, and ramen count with real numbers', () => {
    const biggest = askReceipt('What is my biggest holding?', degenReceipt, 'USD');
    expect(biggest.matched).toBe(true);
    expect(biggest.answer).toContain(degenReceipt.items[0].holding.symbol);

    const risk = askReceipt('Which token is riskiest?', degenReceipt, 'USD');
    expect(risk.matched).toBe(true);
    expect(risk.answer).toContain('NEKOWIF');

    const cashout = askReceipt('What is the cash-out gap?', degenReceipt, 'JPY');
    expect(cashout.matched).toBe(true);
    expect(cashout.answer).toContain('haircut');

    const pnl = askReceipt('Show my PnL and win rate', degenReceipt, 'USD');
    expect(pnl.matched).toBe(true);
    expect(pnl.answer).toContain('34.2%');

    const ramen = askReceipt('How many ramen bowls is this?', degenReceipt, 'JPY');
    expect(ramen.matched).toBe(true);
    expect(ramen.answer).toContain(
      degenReceipt.everydayUnits.ramenBowls.toLocaleString('en-US'),
    );
  });

  it('returns an honest fallback for unsupported questions without inventing facts', () => {
    const unknown = askReceipt('Will SOL hit $500 next Tuesday?', degenReceipt, 'USD');
    expect(unknown.matched).toBe(false);
    expect(unknown.answer).toContain('grounded in this receipt');
    expect(unknown.answer).toContain('biggest holding');
  });
});
