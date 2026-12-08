import { describe, expect, it } from 'vitest';
import { isLikelySpam, parseBalancesResponse, parsePnlResponse } from '../coingecko';
import { generateRiskFootnotes } from '../receipt';

const balancePayload = (rows: unknown[]) => ({
  data: { attributes: { balances: rows } },
});

describe('live data parsing', () => {
  it('parses real balances shape (string numbers, native SOL)', () => {
    const rows = parseBalancesResponse(balancePayload([
      { address: '11111111111111111111111111111111', name: 'Solana', symbol: 'SOL', balance: '72.04', price_usd: '60.49', value_usd: '4357.7', coingecko_coin_id: 'solana' },
    ]));
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBeCloseTo(72.04);
    expect(rows[0].coinId).toBe('solana');
    expect(isLikelySpam(rows[0])).toBeNull();
  });

  it('flags impostor ETH/WBTC mints, accepts canonical wrapped mints', () => {
    const rows = parseBalancesResponse(balancePayload([
      { address: 'HVsTZQBmomA6PvRbHfqFs897ApeLTdjKDE41CDNx6Pxk', name: 'Ethereum', symbol: 'ETH', balance: '880149', price_usd: '17.35', value_usd: '15273166', coingecko_coin_id: null },
      { address: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', name: 'Wrapped Ether (Wormhole)', symbol: 'WETH', balance: '2', price_usd: '1446', value_usd: '2892', coingecko_coin_id: 'ethereum' },
      { address: 'FakeWBTCmint11111111111111111111111111111', name: 'Wrapped BTC', symbol: 'WBTC', balance: '10', price_usd: '12', value_usd: '120', coingecko_coin_id: null },
      { address: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', name: 'Wrapped BTC (Wormhole)', symbol: 'WBTC', balance: '0.5', price_usd: '47436', value_usd: '23718', coingecko_coin_id: 'wrapped-bitcoin' },
    ]));
    expect(isLikelySpam(rows[0])).toContain('Impostor ETH');
    expect(isLikelySpam(rows[1])).toBeNull();
    expect(isLikelySpam(rows[2])).toContain('Impostor WBTC');
    expect(isLikelySpam(rows[3])).toBeNull();
  });

  it('computes PnL total and win rate from token_stats', () => {
    const pnl = parsePnlResponse({ data: { attributes: {
      total_realized_pnl_usd: '364.80', total_unrealized_pnl_usd: '-67.06', total_tokens: 5,
      token_stats: [
        { realized_pnl_usd: '183.5', unrealized_pnl_usd: null },
        { realized_pnl_usd: '181.3', unrealized_pnl_usd: null },
        { realized_pnl_usd: '0', unrealized_pnl_usd: '-67.6' },
        { realized_pnl_usd: '0', unrealized_pnl_usd: '0.56' },
        { realized_pnl_usd: '-1', unrealized_pnl_usd: null },
      ],
    } } });
    expect(pnl.totalUsd).toBeCloseTo(297.74, 1);
    expect(pnl.winRatePct).toBeCloseTo(60);
    expect(pnl.available).toBe(true);
  });

  it('marks PnL unavailable when no trades tracked', () => {
    const pnl = parsePnlResponse({ data: { attributes: {
      total_realized_pnl_usd: 0, total_unrealized_pnl_usd: 0, total_tokens: 0, networks: [], token_stats: [],
    } } });
    expect(pnl.available).toBe(false);
  });

  it('truncates excluded-token footnote', () => {
    const excluded = Array.from({ length: 47 }, (_, i) => ({
      mint: `m${i}`, symbol: `DUST${i}`, name: `Dust ${i}`, reason: 'Dust balance (< $0.05)',
    }));
    const notes = generateRiskFootnotes([], excluded);
    expect(notes[0].message).toContain('47 spam/dust/impostor tokens');
    expect(notes[0].message).toContain('+44 more');
    expect(notes[0].message.length).toBeLessThan(260);
  });
});
