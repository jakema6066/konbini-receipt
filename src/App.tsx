import { useEffect, useMemo, useRef, useState } from 'react';
import { AskReceiptBox } from './components/AskReceiptBox';
import { ControlPanel } from './components/ControlPanel';
import { ReceiptPaper } from './components/ReceiptPaper';
import { fetchWalletSnapshot } from './lib/coingecko';
import { DEMO_WALLETS } from './lib/mock';
import { computeReceipt } from './lib/receipt';
import { downloadReceiptPng } from './lib/shareImage';
import { connectPhantomReadOnly } from './lib/solana';
import type { CurrencyCode, WalletSnapshot } from './lib/types';
import { isValidSolanaAddress } from './lib/validation';

export function App() {
  const initialSnapshot = DEMO_WALLETS[0].snapshot;

  const [snapshot, setSnapshot] = useState<WalletSnapshot>(initialSnapshot);
  const [addressInput, setAddressInput] = useState<string>(initialSnapshot.address);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [loading, setLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [phantomNotice, setPhantomNotice] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const receipt = useMemo(() => computeReceipt(snapshot), [snapshot]);
  const autoLoaded = useRef(false);
  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    void loadAddress(initialSnapshot.address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadAddress(rawAddress: string) {
    const trimmed = rawAddress.trim();
    if (!isValidSolanaAddress(trimmed)) {
      setValidationError(
        'Enter a valid Solana base58 address (32–44 chars, excluding 0, O, I, l).',
      );
      return;
    }

    setValidationError(null);
    setExportNotice(null);
    setLoading(true);
    try {
      const next = await fetchWalletSnapshot(trimmed);
      setSnapshot(next);
      setAddressInput(trimmed);
    } finally {
      setLoading(false);
    }
  }

  function handleSelectDemo(address: string) {
    setPhantomNotice(null);
    setValidationError(null);
    setExportNotice(null);
    const demo = DEMO_WALLETS.find((w) => w.snapshot.address === address);
    if (demo) {
      setAddressInput(demo.snapshot.address);
      // Still route through fetchWalletSnapshot so if a CoinGecko key IS set, live data is fetched
      void loadAddress(demo.snapshot.address);
    }
  }

  async function handleConnectPhantom() {
    setPhantomNotice(null);
    const res = await connectPhantomReadOnly();
    if (!res.ok) {
      setPhantomNotice(res.error);
      return;
    }
    setPhantomNotice('Connected read-only. Printing wallet receipt...');
    setAddressInput(res.address);
    await loadAddress(res.address);
  }

  function handlePrint() {
    setExportNotice(null);
    window.print();
  }

  function handleDownloadPng() {
    try {
      downloadReceiptPng(receipt, currency);
      setExportNotice('Saved konbini-receipt PNG to your downloads.');
    } catch (err) {
      setExportNotice(
        err instanceof Error ? err.message : 'Unable to generate PNG image.',
      );
    }
  }

  return (
    <div className="app-shell">
      <div className="tokyo-grid-bg" aria-hidden="true" />
      <header className="top-bar no-print">
        <div className="brand-lockup">
          <span className="brand-kicker">TOKYO // SOLANA MART</span>
          <span className="brand-name">Konbini Receipt</span>
        </div>
        <p className="brand-tagline">
          Your Solana wallet printed like a convenience-store thermal receipt.
        </p>
      </header>

      <main className="workspace-layout">
        <div className="receipt-column">
          <ReceiptPaper receipt={receipt} currency={currency} loading={loading} />
        </div>

        <aside className="controls-column no-print" aria-label="Wallet controls and Q&A">
          <ControlPanel
            activeAddress={snapshot.address}
            addressInput={addressInput}
            onAddressInputChange={(val) => {
              setAddressInput(val);
              if (validationError) setValidationError(null);
            }}
            onSubmitAddress={(addr) => void loadAddress(addr)}
            onSelectDemo={handleSelectDemo}
            onConnectPhantom={() => void handleConnectPhantom()}
            phantomNotice={phantomNotice}
            validationError={validationError}
            currency={currency}
            onCurrencyChange={setCurrency}
            jpyPerUsd={snapshot.jpyPerUsd}
            loading={loading}
            onPrint={handlePrint}
            onDownloadPng={handleDownloadPng}
            exportNotice={exportNotice}
          />

          <AskReceiptBox receipt={receipt} currency={currency} />
        </aside>
      </main>
    </div>
  );
}
export default App;
