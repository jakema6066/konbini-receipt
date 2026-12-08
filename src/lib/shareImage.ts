import { generateBarcode } from './barcode';
import {
  formatAmount,
  formatCurrency,
  formatJpy,
  formatSignedPct,
  formatUsd,
} from './receipt';
import type { ComputedReceipt, CurrencyCode } from './types';
import { truncateAddress } from './validation';

function drawSerratedEdge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  toothWidth: number,
  toothHeight: number,
  direction: 'top' | 'bottom',
) {
  ctx.beginPath();
  if (direction === 'top') {
    ctx.moveTo(x, y + toothHeight);
    let cx = x;
    while (cx < x + width) {
      const next = Math.min(cx + toothWidth / 2, x + width);
      ctx.lineTo(next, y);
      const end = Math.min(cx + toothWidth, x + width);
      ctx.lineTo(end, y + toothHeight);
      cx += toothWidth;
    }
    ctx.lineTo(x + width, y + toothHeight + 2);
    ctx.lineTo(x, y + toothHeight + 2);
  } else {
    ctx.moveTo(x, y);
    let cx = x;
    while (cx < x + width) {
      const next = Math.min(cx + toothWidth / 2, x + width);
      ctx.lineTo(next, y + toothHeight);
      const end = Math.min(cx + toothWidth, x + width);
      ctx.lineTo(end, y);
      cx += toothWidth;
    }
    ctx.lineTo(x + width, y - 2);
    ctx.lineTo(x, y - 2);
  }
  ctx.closePath();
  ctx.fill();
}

function drawDashedRule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
) {
  ctx.save();
  ctx.strokeStyle = '#9b9384';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the Konbini Receipt to an offscreen high-DPI canvas and downloads a PNG.
 */
export function downloadReceiptPng(
  receipt: ComputedReceipt,
  currency: CurrencyCode,
): void {
  const scale = 2;
  const width = 620;
  const displayedItems = receipt.items.slice(0, 7);
  const paperX = 60;
  const paperW = width - 120;
  const paperTop = 52;
  const rowHeight = 42;
  const height = 670 + displayedItems.length * rowHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }

  ctx.scale(scale, scale);

  // Night Tokyo background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#0b1024');
  bg.addColorStop(0.55, '#121936');
  bg.addColorStop(1, '#090d1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle neon accent glow
  const glow = ctx.createRadialGradient(width * 0.5, 120, 20, width * 0.5, 120, 340);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Receipt paper body
  const paperH = height - 104;
  const toothH = 10;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#f8f4e8';
  ctx.fillRect(paperX, paperTop + toothH, paperW, paperH - toothH * 2);
  ctx.restore();

  ctx.fillStyle = '#f8f4e8';
  drawSerratedEdge(ctx, paperX, paperTop, paperW, 14, toothH, 'top');
  drawSerratedEdge(ctx, paperX, paperTop + paperH - toothH, paperW, 14, toothH, 'bottom');

  const padX = paperX + 28;
  const contentW = paperW - 56;
  const rightX = padX + contentW;
  let y = paperTop + 44;

  // Store header
  ctx.fillStyle = '#1d1b18';
  ctx.textAlign = 'center';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText('KONBINI RECEIPT', width / 2, y);
  y += 22;
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#4a453c';
  ctx.fillText('Solana Mart, Tokyo  //  渋谷24H', width / 2, y);
  y += 18;
  ctx.font = '400 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#6c6558';
  const sourceLabel =
    receipt.snapshot.source === 'live' ? 'LIVE COINGECKO DATA' : 'SAMPLE SNAPSHOT';
  ctx.fillText(
    `${receipt.receiptNumber}  •  ${sourceLabel}  •  READ-ONLY`,
    width / 2,
    y,
  );

  y += 18;
  drawDashedRule(ctx, padX, y, contentW);
  y += 22;

  // Metadata lines
  ctx.textAlign = 'left';
  ctx.font = '400 12px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#2d2a24';
  const dt = new Date(receipt.snapshot.fetchedAt);
  const dateStr = Number.isNaN(dt.getTime())
    ? receipt.snapshot.fetchedAt
    : dt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  ctx.fillText(`WALLET: ${truncateAddress(receipt.snapshot.address, 6, 6)}`, padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, rightX, y);
  y += 18;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#5c564b';
  ctx.fillText(`FX: 1 USD = ¥${receipt.snapshot.jpyPerUsd.toFixed(1)}`, padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(`ITEMS: ${receipt.items.length}`, rightX, y);

  y += 16;
  drawDashedRule(ctx, padX, y, contentW);
  y += 22;

  // Line items header
  ctx.textAlign = 'left';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#6c6558';
  ctx.fillText('ITEM / QTY', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(`VALUE (${currency})`, rightX, y);
  y += 16;

  const rate = receipt.snapshot.jpyPerUsd;
  for (const item of displayedItems) {
    ctx.textAlign = 'left';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#1d1b18';
    ctx.fillText(item.holding.symbol, padX, y + 6);

    ctx.font = '400 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#645e52';
    ctx.fillText(
      `${formatAmount(item.holding.amount)}  •  ${item.sharePct.toFixed(1)}%`,
      padX,
      y + 22,
    );

    ctx.textAlign = 'right';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#1d1b18';
    ctx.fillText(formatCurrency(item.valueUsd, rate, currency), rightX, y + 6);

    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.fillStyle =
      item.holding.change24hPct > 0
        ? '#147a44'
        : item.holding.change24hPct < 0
          ? '#b82a2a'
          : '#645e52';
    ctx.fillText(formatSignedPct(item.holding.change24hPct) + ' 24h', rightX, y + 22);

    y += rowHeight;
  }

  if (receipt.items.length > displayedItems.length) {
    ctx.textAlign = 'left';
    ctx.font = '400 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#645e52';
    ctx.fillText(
      `+ ${receipt.items.length - displayedItems.length} more holding(s)`,
      padX,
      y + 4,
    );
    y += 18;
  }

  y += 6;
  drawDashedRule(ctx, padX, y, contentW);
  y += 28;

  // TOTAL big
  ctx.textAlign = 'left';
  ctx.font = '700 16px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#1d1b18';
  ctx.fillText('TOTAL (PAPER)', padX, y);
  ctx.textAlign = 'right';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText(formatCurrency(receipt.totalPaperUsd, rate, currency), rightX, y);
  y += 20;

  ctx.textAlign = 'left';
  ctx.font = '400 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#5c564b';
  const secondary =
    currency === 'JPY'
      ? formatUsd(receipt.totalPaperUsd)
      : formatJpy(receipt.totalPaperJpy);
  ctx.fillText(`EQUIV: ${secondary}`, padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(
    `EST. CASH-OUT: ${formatCurrency(receipt.totalCashoutUsd, rate, currency)} (-${receipt.cashout.totalHaircutPct.toFixed(1)}%)`,
    rightX,
    y,
  );

  y += 22;
  drawDashedRule(ctx, padX, y, contentW);
  y += 24;

  // Everyday units
  ctx.textAlign = 'left';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#4a453c';
  ctx.fillText('TOKYO EVERYDAY EQUIVALENT', padX, y);
  y += 20;
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#1d1b18';
  const { ramenBowls, onigiriCount, trainRides } = receipt.everydayUnits;
  ctx.fillText(
    `RAMEN ${ramenBowls.toLocaleString('en-US')}   •   ONIGIRI ${onigiriCount.toLocaleString('en-US')}   •   TRAIN ${trainRides.toLocaleString('en-US')}`,
    padX,
    y,
  );

  // Rotated PnL Stamp
  const isProfit = receipt.snapshot.pnl.totalUsd >= 0;
  const stampColor = isProfit ? '#147a44' : '#b82a2a';
  ctx.save();
  ctx.translate(rightX - 88, y + 66);
  ctx.rotate(-0.14);
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-78, -28, 156, 56);
  ctx.lineWidth = 1;
  ctx.strokeRect(-74, -24, 148, 48);
  ctx.fillStyle = stampColor;
  ctx.textAlign = 'center';
  ctx.font = '700 13px "IBM Plex Mono", monospace';
  ctx.fillText(receipt.snapshot.pnl.available === false ? 'NO PNL DATA' : isProfit ? 'PROFIT STAMP' : 'LOSS STAMP', 0, -6);
  ctx.font = '700 14px "IBM Plex Mono", monospace';
  const pnlSign = isProfit ? '+' : '';
  ctx.fillText(
    `${pnlSign}${formatCurrency(receipt.snapshot.pnl.totalUsd, rate, currency)}`,
    0,
    12,
  );
  ctx.font = '500 9px "IBM Plex Mono", monospace';
  ctx.fillText(receipt.snapshot.pnl.available === false ? 'NO TRADES TRACKED' : `WIN RATE ${receipt.snapshot.pnl.winRatePct.toFixed(1)}%`, 0, 23);
  ctx.restore();

  // Left-side PnL breakdown beside stamp
  y += 34;
  ctx.textAlign = 'left';
  ctx.font = '400 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#4a453c';
  ctx.fillText(
    `REALIZED:   ${formatCurrency(receipt.snapshot.pnl.realizedUsd, rate, currency)}`,
    padX,
    y + 18,
  );
  ctx.fillText(
    `UNREALIZED: ${formatCurrency(receipt.snapshot.pnl.unrealizedUsd, rate, currency)}`,
    padX,
    y + 36,
  );
  ctx.fillText(
    receipt.snapshot.pnl.available === false ? 'WIN RATE:   n/a' : `WIN RATE:   ${receipt.snapshot.pnl.winRatePct.toFixed(1)}%`,
    padX,
    y + 54,
  );

  y += 88;
  drawDashedRule(ctx, padX, y, contentW);
  y += 22;

  // Barcode
  const barcode = generateBarcode(receipt.snapshot.address);
  const barScale = Math.min(2.2, (contentW - 40) / barcode.totalWidth);
  const barcodePixelW = barcode.totalWidth * barScale;
  const barStartX = width / 2 - barcodePixelW / 2;

  ctx.fillStyle = '#1d1b18';
  for (const bar of barcode.bars) {
    const barH = bar.tall ? 46 : 38;
    ctx.fillRect(barStartX + bar.x * barScale, y, bar.width * barScale, barH);
  }
  y += 58;
  ctx.textAlign = 'center';
  ctx.font = '400 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#4a453c';
  ctx.fillText(barcode.codeText, width / 2, y);

  y += 24;
  ctx.font = '500 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#1d1b18';
  ctx.fillText('ありがとうございました • Thank you for shopping!', width / 2, y);
  y += 17;
  ctx.font = '400 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#6c6558';
  ctx.fillText(
    'Powered by CoinGecko • Read-only • Not financial advice',
    width / 2,
    y,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeAddr = receipt.snapshot.address.slice(0, 6);
  link.download = `konbini-receipt-${safeAddr}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
