interface PhantomProvider {
  isPhantom?: boolean;
  publicKey?: { toString(): string };
  connect: (options?: { onlyIfTrusted?: boolean }) => Promise<{
    publicKey: { toString(): string };
  }>;
  disconnect?: () => Promise<void>;
}

declare global {
  interface Window {
    solana?: PhantomProvider;
  }
}

export function hasPhantomWallet(): boolean {
  return typeof window !== 'undefined' && Boolean(window.solana?.isPhantom);
}

/**
 * Connects read-only to Phantom to read the user's public address.
 * Never requests message signing or transaction signing.
 */
export async function connectPhantomReadOnly(): Promise<
  { ok: true; address: string } | { ok: false; error: string }
> {
  if (typeof window === 'undefined' || !window.solana) {
    return {
      ok: false,
      error:
        'Phantom wallet extension not detected. Paste any Solana address above or pick a sample wallet.',
    };
  }

  try {
    const response = await window.solana.connect();
    const address = response?.publicKey?.toString();
    if (!address) {
      return { ok: false, error: 'Wallet connected but returned no public key.' };
    }
    return { ok: true, address };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection cancelled';
    return { ok: false, error: `Read-only connect cancelled: ${msg}` };
  }
}
