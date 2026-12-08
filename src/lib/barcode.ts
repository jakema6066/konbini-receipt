export interface BarcodeBar {
  x: number;
  width: number;
  tall: boolean;
}

export interface BarcodeSpec {
  bars: BarcodeBar[];
  totalWidth: number;
  codeText: string;
}

/**
 * Deterministically generates a Code-128-inspired barcode pattern from a Solana address.
 */
export function generateBarcode(address: string): BarcodeSpec {
  const input = address.trim() || 'SOLANA-MART-TOKYO';
  const bars: BarcodeBar[] = [];
  let cursor = 0;

  // Start guard bars
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 4;
  bars.push({ x: cursor, width: 1, tall: true });
  cursor += 3;

  // Hash-mixed byte stream across 36 modules for consistent width
  let state = 0x811c9dc5;
  for (let i = 0; i < 36; i += 1) {
    const ch = input.charCodeAt(i % input.length);
    state ^= ch + i * 31;
    state = Math.imul(state, 0x01000193);
    const barWidth = (Math.abs(state) % 3) + 1; // 1..3
    const gapWidth = (Math.abs(state >>> 4) % 2) + 1; // 1..2
    bars.push({ x: cursor, width: barWidth, tall: false });
    cursor += barWidth + gapWidth;
  }

  // End guard bars
  bars.push({ x: cursor, width: 1, tall: true });
  cursor += 3;
  bars.push({ x: cursor, width: 2, tall: true });
  cursor += 2;

  const clean = input.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const codeText = `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(-6)}`;

  return {
    bars,
    totalWidth: cursor,
    codeText,
  };
}
