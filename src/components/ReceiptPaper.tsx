import { generateBarcode } from '../lib/barcode';
import { CASHOUT_METHOD_NOTE } from '../lib/cashout';
import {
  EVERYDAY_UNIT_PRICES_JPY,
  formatAmount,
  formatCurrency,
  formatJpy,
  formatPriceUsd,
  formatSignedPct,
  formatUsd,
} from '../lib/receipt';
import type { ComputedReceipt, CurrencyCode } from '../lib/types';
import { solscanAccountUrl, solscanTokenUrl, truncateAddress } from '../lib/validation';
import { ExternalLinkIcon, OnigiriIcon, RamenIcon, TrainIcon } from './Icons';

interface ReceiptPaperProps {
  receipt: ComputedReceipt;
  currency: CurrencyCode;
  loading: boolean;
}

function formatReceiptDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function ReceiptPaper({ receipt, currency, loading }: ReceiptPaperProps) {
  const { snapshot, items, cashout, everydayUnits, riskFootnotes } = receipt;
  const rate = snapshot.jpyPerUsd;
  const pnlAvailable = snapshot.pnl.available !== false;
  const isProfit = snapshot.pnl.totalUsd >= 0;
  const barcode = generateBarcode(snapshot.address);

  const primaryTotal = formatCurrency(receipt.totalPaperUsd, rate, currency);
  const secondaryTotal =
    currency === 'JPY'
      ? formatUsd(receipt.totalPaperUsd)
      : formatJpy(receipt.totalPaperJpy);

  return (
    <article
      className={`receipt-sheet ${loading ? 'is-loading' : ''}`}
      key={`${snapshot.address}-${snapshot.fetchedAt}`}
      aria-label="Solana wallet Konbini receipt"
    >
      <div className="receipt-edge receipt-edge-top" aria-hidden="true" />

      <div className="receipt-body">
        {/* Source status ribbon */}
        <div
          className={`source-banner ${
            snapshot.source === 'live' ? 'source-live' : 'source-sample'
          }`}
          role="status"
        >
          <span className="source-dot" aria-hidden="true" />
          <span className="source-text">
            {snapshot.source === 'live'
              ? 'Live CoinGecko API data'
              : snapshot.fallbackReason || 'Sample snapshot — add API key for live data'}
          </span>
        </div>

        {/* Store Header */}
        <header className="receipt-header">
          <div className="receipt-store-jp">渋谷24時間営業 • SOLANA MART</div>
          <h1 className="receipt-title">KONBINI RECEIPT</h1>
          <p className="receipt-subtitle">Solana Mart, Tokyo</p>
          <div className="receipt-meta-grid">
            <div>
              <span className="meta-label">NO.</span> {receipt.receiptNumber}
            </div>
            <div className="meta-right">
              <span className="meta-label">TIME</span> {formatReceiptDate(snapshot.fetchedAt)}
            </div>
            <div>
              <span className="meta-label">WALLET</span>{' '}
              <a
                href={solscanAccountUrl(snapshot.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="receipt-link"
                title={`View ${snapshot.address} on Solscan`}
              >
                {truncateAddress(snapshot.address, 5, 5)}
                <ExternalLinkIcon />
              </a>
            </div>
            <div className="meta-right">
              <span className="meta-label">MODE</span> READ-ONLY
            </div>
          </div>
          {snapshot.label && (
            <div className="receipt-profile-tag">{snapshot.label}</div>
          )}
        </header>

        <hr className="receipt-divider" />

        {/* Line Items */}
        <section aria-label="Token holdings">
          <div className="items-header">
            <span>ITEM / QTY</span>
            <span>VALUE ({currency})</span>
          </div>

          <ul className="line-items">
            {items.map((item) => {
              const { holding } = item;
              const moveClass =
                holding.change24hPct > 0
                  ? 'move-up'
                  : holding.change24hPct < 0
                    ? 'move-down'
                    : 'move-flat';
              const secondaryVal =
                currency === 'JPY'
                  ? formatUsd(item.valueUsd)
                  : formatJpy(item.valueJpy);

              return (
                <li key={holding.mint} className="line-item">
                  <div className="line-item-main">
                    <div className="line-item-left">
                      <a
                        href={solscanTokenUrl(holding.mint)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="token-symbol-link"
                        title={`${holding.name} (${holding.mint}) on Solscan`}
                      >
                        <span className="token-symbol">{holding.symbol}</span>
                        <ExternalLinkIcon />
                      </a>
                      <span className="token-share">{item.sharePct.toFixed(1)}%</span>
                    </div>
                    <div className="line-item-right">
                      <span className="token-value">
                        {formatCurrency(item.valueUsd, rate, currency)}
                      </span>
                    </div>
                  </div>
                  <div className="line-item-sub">
                    <span>
                      {holding.isAggregate
                        ? `${holding.aggregateCount} smaller tokens combined`
                        : `${formatAmount(holding.amount)} @ ${formatPriceUsd(holding.priceUsd)}`}
                    </span>
                    <span className="line-item-sub-right">
                      <span className="token-secondary">{secondaryVal}</span>
                      <span className={`token-move ${moveClass}`}>
                        {formatSignedPct(holding.change24hPct)}
                      </span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <hr className="receipt-divider" />

        {/* Totals */}
        <section className="totals-section" aria-label="Portfolio totals">
          <div className="total-row subtotal-row">
            <span>SUBTOTAL ({items.length} LINES)</span>
            <span>{primaryTotal}</span>
          </div>
          <div className="total-row subtotal-row">
            <span>FX RATE (USD/JPY)</span>
            <span>¥{rate.toFixed(1)}</span>
          </div>

          <div className="total-row grand-total-row">
            <span>TOTAL</span>
            <span className="grand-total-amount">{primaryTotal}</span>
          </div>
          <div className="total-secondary-line">Paper equiv: {secondaryTotal}</div>

          {/* Paper vs Cash-out Reality Check */}
          <div className="cashout-box">
            <div className="cashout-row">
              <span>PAPER VALUE</span>
              <span>{primaryTotal}</span>
            </div>
            <div className="cashout-row cashout-emphasis">
              <span>EST. CASH-OUT VALUE*</span>
              <span>{formatCurrency(receipt.totalCashoutUsd, rate, currency)}</span>
            </div>
            <div className="cashout-row cashout-gap">
              <span>LIQUIDITY HAIRCUT</span>
              <span>
                -{formatCurrency(cashout.totalHaircutUsd, rate, currency)} (
                -{cashout.totalHaircutPct.toFixed(1)}%)
              </span>
            </div>
            <p className="cashout-footnote">* {CASHOUT_METHOD_NOTE}</p>
          </div>
        </section>

        <hr className="receipt-divider" />

        {/* Everyday Tokyo Units */}
        <section className="everyday-section" aria-label="Everyday Tokyo units">
          <h2 className="section-heading">TOKYO EVERYDAY UNITS</h2>
          <div className="everyday-grid">
            <div className="everyday-card">
              <span className="everyday-icon">
                <RamenIcon />
              </span>
              <span className="everyday-count">
                {everydayUnits.ramenBowls.toLocaleString('en-US')}
              </span>
              <span className="everyday-label">
                Ramen (¥{EVERYDAY_UNIT_PRICES_JPY.ramen.toLocaleString('en-US')})
              </span>
            </div>
            <div className="everyday-card">
              <span className="everyday-icon">
                <OnigiriIcon />
              </span>
              <span className="everyday-count">
                {everydayUnits.onigiriCount.toLocaleString('en-US')}
              </span>
              <span className="everyday-label">
                Onigiri (¥{EVERYDAY_UNIT_PRICES_JPY.onigiri})
              </span>
            </div>
            <div className="everyday-card">
              <span className="everyday-icon">
                <TrainIcon />
              </span>
              <span className="everyday-count">
                {everydayUnits.trainRides.toLocaleString('en-US')}
              </span>
              <span className="everyday-label">
                Train (¥{EVERYDAY_UNIT_PRICES_JPY.trainRide})
              </span>
            </div>
          </div>
        </section>

        <hr className="receipt-divider" />

        {/* PnL + Rotated Stamp */}
        <section className="pnl-section" aria-label="Profit and loss summary">
          <div className="pnl-details">
            <h2 className="section-heading">PNL SUMMARY</h2>
            <div className="pnl-line">
              <span>REALIZED</span>
              <span>{formatCurrency(snapshot.pnl.realizedUsd, rate, currency)}</span>
            </div>
            <div className="pnl-line">
              <span>UNREALIZED</span>
              <span>{formatCurrency(snapshot.pnl.unrealizedUsd, rate, currency)}</span>
            </div>
            <div className="pnl-line">
              <span>WIN RATE</span>
              <span>{pnlAvailable ? `${snapshot.pnl.winRatePct.toFixed(1)}%` : 'n/a'}</span>
            </div>
            {!pnlAvailable && (
              <p className="cashout-footnote">CoinGecko has no tracked trades for this wallet yet.</p>
            )}
          </div>

          <div
            className={`pnl-stamp ${isProfit ? 'stamp-profit' : 'stamp-loss'}`}
            aria-label={`PnL stamp: ${isProfit ? 'Profit' : 'Loss'} ${formatCurrency(
              snapshot.pnl.totalUsd,
              rate,
              currency,
            )}`}
          >
            <span className="stamp-title">{!pnlAvailable ? 'NO PNL' : isProfit ? 'PROFIT' : 'LOSS'}</span>
            <span className="stamp-value">
              {isProfit ? '+' : ''}
              {formatCurrency(snapshot.pnl.totalUsd, rate, currency)}
            </span>
            <span className="stamp-sub">{pnlAvailable ? `WIN ${snapshot.pnl.winRatePct.toFixed(0)}%` : 'NO TRADES TRACKED'}</span>
          </div>
        </section>

        {/* Why did it move? */}
        {receipt.topMoverExplanation && (
          <>
            <hr className="receipt-divider" />
            <section className="mover-section" aria-label="Top mover note">
              <h2 className="section-heading">WHY DID IT MOVE?</h2>
              <p className="mover-text">{receipt.topMoverExplanation}</p>
            </section>
          </>
        )}

        {/* Risk Footnotes */}
        <hr className="receipt-divider" />
        <section className="risk-section" aria-label="Risk footnotes">
          <h2 className="section-heading">RISK FOOTNOTES</h2>
          {riskFootnotes.length === 0 ? (
            <p className="risk-clear">
              No active mint/freeze authorities, whale concentration &gt;40%, or thin liquidity detected.
            </p>
          ) : (
            <ul className="risk-list">
              {riskFootnotes.map((note) => (
                <li key={note.id} className={`risk-item risk-${note.severity}`}>
                  <span className="risk-tag">
                    {note.severity === 'high'
                      ? '[HIGH]'
                      : note.severity === 'medium'
                        ? '[WARN]'
                        : '[INFO]'}
                  </span>{' '}
                  {note.message}
                </li>
              ))}
            </ul>
          )}
        </section>

        <hr className="receipt-divider" />

        {/* Barcode */}
        <section className="barcode-section" aria-label="Wallet address barcode">
          <svg
            className="barcode-svg"
            viewBox={`0 0 ${barcode.totalWidth} 44`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Barcode for wallet ${truncateAddress(snapshot.address)}`}
          >
            {barcode.bars.map((bar, idx) => (
              <rect
                key={`${bar.x}-${idx}`}
                x={bar.x}
                y={0}
                width={bar.width}
                height={bar.tall ? 44 : 36}
                fill="#1d1b18"
              />
            ))}
          </svg>
          <div className="barcode-text">{barcode.codeText}</div>
        </section>

        {/* Footer */}
        <footer className="receipt-footer">
          <p className="thank-you-jp">ありがとうございました</p>
          <p className="thank-you-en">Thank you for visiting Solana Mart!</p>
          <p className="receipt-disclaimer">
            Data: CoinGecko API • Read-only • Not financial advice
          </p>
          <p className="receipt-attribution">Powered by CoinGecko</p>
        </footer>
      </div>

      <div className="receipt-edge receipt-edge-bottom" aria-hidden="true" />
    </article>
  );
}
