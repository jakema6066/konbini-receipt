const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Validates a Solana base58 public key (32 to 44 chars, no 0, O, I, l).
 */
export function isValidSolanaAddress(address: string): boolean {
  const trimmed = address.trim();
  return BASE58_REGEX.test(trimmed);
}

/**
 * Truncates a Solana address for compact display on thermal paper.
 */
export function truncateAddress(address: string, head = 4, tail = 4): string {
  const trimmed = address.trim();
  if (trimmed.length <= head + tail + 3) {
    return trimmed;
  }
  return `${trimmed.slice(0, head)}...${trimmed.slice(-tail)}`;
}

export function solscanAccountUrl(address: string): string {
  return `https://solscan.io/account/${encodeURIComponent(address.trim())}`;
}

export function solscanTokenUrl(mint: string): string {
  return `https://solscan.io/token/${encodeURIComponent(mint.trim())}`;
}
