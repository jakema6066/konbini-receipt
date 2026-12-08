import {
  EVERYDAY_UNIT_PRICES_JPY,
  formatCompactUsd,
  formatCurrency,
  formatJpy,
  formatSignedPct,
  formatUsd,
} from './receipt';
import type { ComputedReceipt, CurrencyCode } from './types';

export interface QaResult {
  answer: string;
  matched: boolean;
  topic: string;
}

/**
 * Grounded, deterministic Q&A over the active receipt.
 * Never invents numbers; falls back honestly when a question is outside scope.
 */
export function askReceipt(
  question: string,
  receipt: ComputedReceipt,
  currency: CurrencyCode,
): QaResult {
  const q = question.trim().toLowerCase();
  const rate = receipt.snapshot.jpyPerUsd;

  if (!q) {
    return {
      matched: false,
      topic: 'empty',
      answer:
        'Ask about your biggest holding, riskiest token, cash-out gap, PnL, top mover, total value, or ramen count.',
    };
  }

  // 1. Biggest / largest holding
  if (/(biggest|largest|top holding|most|main|heavy|heaviest)/.test(q)) {
    const top = receipt.items[0];
    if (!top) {
      return { matched: true, topic: 'biggest', answer: 'This receipt has no active holdings.' };
    }
    return {
      matched: true,
      topic: 'biggest',
      answer: `Biggest holding is ${top.holding.symbol} (${top.holding.name}) at ${formatCurrency(
        top.valueUsd,
        rate,
        currency,
      )} (${formatUsd(top.valueUsd)} / ${formatJpy(top.valueJpy)}), representing ${top.sharePct.toFixed(
        1,
      )}% of paper value.`,
    };
  }

  // 2. Riskiest / risks / spam / authority
  if (/(risk|danger|safe|scam|mint|freeze|whale|spam|rug|audit)/.test(q)) {
    const tokenFootnotes = receipt.riskFootnotes.filter((f) => f.tokenSymbol);
    if (tokenFootnotes.length === 0) {
      const spamCount = receipt.snapshot.excludedSpam.length;
      return {
        matched: true,
        topic: 'risk',
        answer: `No high/medium token risks flagged across ${receipt.items.length} holdings (${spamCount} spam token${
          spamCount === 1 ? '' : 's'
        } excluded).`,
      };
    }

    // Score each token by footnote severity
    const riskScores = new Map<string, { score: number; notes: string[] }>();
    for (const note of tokenFootnotes) {
      const sym = note.tokenSymbol!;
      const entry = riskScores.get(sym) ?? { score: 0, notes: [] };
      entry.score += note.severity === 'high' ? 3 : 1;
      entry.notes.push(note.message);
      riskScores.set(sym, entry);
    }

    const sorted = [...riskScores.entries()].sort((a, b) => b[1].score - a[1].score);
    const [riskiestSym, info] = sorted[0];
    const holding = receipt.items.find((i) => i.holding.symbol === riskiestSym);
    const liqPart = holding
      ? ` Liquidity is ${formatCompactUsd(holding.holding.liquidityUsd)}, top-10 hold ${holding.holding.top10HolderPct.toFixed(
          1,
        )}%.`
      : '';

    return {
      matched: true,
      topic: 'risk',
      answer: `Riskiest holding is ${riskiestSym} with ${info.notes.length} flag${
        info.notes.length > 1 ? 's' : ''
      }: ${info.notes.join(' ')}${liqPart}`,
    };
  }

  // 3. Cash-out gap / liquidity / haircut / slippage
  if (/(cash\s*-?out|haircut|slippage|liquid|exit|gap|real value|sell)/.test(q)) {
    const { totalPaperUsd, totalCashoutUsd, totalHaircutUsd, totalHaircutPct } = receipt.cashout;
    const worstItem = [...receipt.cashout.items].sort((a, b) => b.haircutPct - a.haircutPct)[0];
    const worstNote = worstItem
      ? ` Steepest haircut is ${worstItem.symbol} at -${worstItem.haircutPct.toFixed(1)}%.`
      : '';

    return {
      matched: true,
      topic: 'cashout',
      answer: `Paper value is ${formatCurrency(
        totalPaperUsd,
        rate,
        currency,
      )}, while estimated instant DEX cash-out is ${formatCurrency(
        totalCashoutUsd,
        rate,
        currency,
      )} — a ${formatCurrency(totalHaircutUsd, rate, currency)} (-${totalHaircutPct.toFixed(
        1,
      )}%) liquidity haircut.${worstNote}`,
    };
  }

  // 4. PnL / profit / loss / win rate
  if (/(pnl|p&l|profit|loss|win\s*rate|realized|unrealized|gain|return)/.test(q)) {
    const { realizedUsd, unrealizedUsd, totalUsd, winRatePct } = receipt.snapshot.pnl;
    if (receipt.snapshot.pnl.available === false) {
      return { matched: true, topic: 'pnl', answer: 'CoinGecko has no tracked trades for this wallet yet, so PnL and win rate are not available.' };
    }
    const status = totalUsd >= 0 ? 'net profit' : 'net loss';
    return {
      matched: true,
      topic: 'pnl',
      answer: `Total PnL is ${formatCurrency(totalUsd, rate, currency)} (${status}): ${formatCurrency(
        realizedUsd,
        rate,
        currency,
      )} realized + ${formatCurrency(
        unrealizedUsd,
        rate,
        currency,
      )} unrealized, with a ${winRatePct.toFixed(1)}% win rate.`,
    };
  }

  // 5. Ramen / onigiri / train / everyday units
  if (/(ramen|onigiri|train|food|bowl|konbini|commute|everyday|eat)/.test(q)) {
    const { ramenBowls, onigiriCount, trainRides } = receipt.everydayUnits;
    return {
      matched: true,
      topic: 'everyday',
      answer: `At ${formatJpy(receipt.totalPaperJpy)}, this wallet equals ${ramenBowls.toLocaleString(
        'en-US',
      )} ramen bowls (¥${EVERYDAY_UNIT_PRICES_JPY.ramen.toLocaleString(
        'en-US',
      )}), ${onigiriCount.toLocaleString('en-US')} onigiri (¥${
        EVERYDAY_UNIT_PRICES_JPY.onigiri
      }), or ${trainRides.toLocaleString('en-US')} Tokyo train rides (¥${
        EVERYDAY_UNIT_PRICES_JPY.trainRide
      }).`,
    };
  }

  // 6. Mover / 24h change / why did it move
  if (/(mover|move|why|24h|change|pump|dump|up|down)/.test(q)) {
    if (!receipt.topMoverExplanation) {
      return { matched: true, topic: 'mover', answer: 'No 24h price movement data is available.' };
    }
    const top = receipt.items.find((i) => i.holding.symbol === receipt.topMoverSymbol);
    const extra = top
      ? ` Current price ${formatUsd(top.holding.priceUsd)} (${formatSignedPct(
          top.holding.change24hPct,
        )}).`
      : '';
    return {
      matched: true,
      topic: 'mover',
      answer: `${receipt.topMoverExplanation}${extra}`,
    };
  }

  // 7. Total / worth / balance / count
  if (/(total|worth|balance|value|how much|summary|many tokens)/.test(q)) {
    return {
      matched: true,
      topic: 'total',
      answer: `Total paper value across ${receipt.items.length} tokens is ${formatJpy(
        receipt.totalPaperJpy,
      )} (${formatUsd(receipt.totalPaperUsd)} at ¥${rate.toFixed(
        1,
      )}/USD). Estimated cash-out is ${formatCurrency(receipt.totalCashoutUsd, rate, currency)}.`,
    };
  }

  return {
    matched: false,
    topic: 'unknown',
    answer:
      "I can only answer questions grounded in this receipt's data. Try asking about: biggest holding, riskiest token, cash-out gap, PnL / win rate, ramen / onigiri count, top 24h mover, or total value.",
  };
}
