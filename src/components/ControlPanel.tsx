import { useState, type FormEvent } from 'react';
import { DEMO_WALLETS } from '../lib/mock';
import { hasPhantomWallet } from '../lib/solana';
import type { CurrencyCode } from '../lib/types';
import { DownloadIcon, PrintIcon, WalletIcon } from './Icons';

interface ControlPanelProps {
  activeAddress: string;
  addressInput: string;
  onAddressInputChange: (val: string) => void;
  onSubmitAddress: (address: string) => void;
  onSelectDemo: (address: string) => void;
  onConnectPhantom: () => void;
  phantomNotice: string | null;
  validationError: string | null;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
  jpyPerUsd: number;
  loading: boolean;
  onPrint: () => void;
  onDownloadPng: () => void;
  exportNotice: string | null;
}

export function ControlPanel({
  activeAddress,
  addressInput,
  onAddressInputChange,
  onSubmitAddress,
  onSelectDemo,
  onConnectPhantom,
  phantomNotice,
  validationError,
  currency,
  onCurrencyChange,
  jpyPerUsd,
  loading,
  onPrint,
  onDownloadPng,
  exportNotice,
}: ControlPanelProps) {
  const [phantomAvailable] = useState(() => hasPhantomWallet());

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmitAddress(addressInput);
  }

  return (
    <section className="panel-card" aria-label="Receipt controls">
      <div className="panel-top-row">
        <span className="readonly-pill">READ-ONLY • NO SIGNING</span>
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
          className="coingecko-badge"
        >
          Powered by CoinGecko
        </a>
      </div>

      {/* Demo Wallets */}
      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">Sample Wallets (1-click demo)</span>
          <span className="control-hint">No API key needed</span>
        </div>
        <div className="demo-grid" role="group" aria-label="Sample Solana wallets">
          {DEMO_WALLETS.map((wallet) => {
            const isActive = wallet.snapshot.address === activeAddress;
            return (
              <button
                key={wallet.id}
                type="button"
                className={`demo-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => onSelectDemo(wallet.snapshot.address)}
                aria-pressed={isActive}
              >
                <span className="demo-btn-title">{wallet.shortName}</span>
                <span className="demo-btn-sub">{wallet.tagline}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Address Input */}
      <form className="control-block" onSubmit={handleFormSubmit} noValidate>
        <label htmlFor="solana-address-input" className="control-label">
          Solana Wallet Address (Base58)
        </label>
        <div className="address-input-row">
          <input
            id="solana-address-input"
            type="text"
            className="text-input"
            value={addressInput}
            onChange={(e) => onAddressInputChange(e.target.value)}
            placeholder="Paste 32–44 char Solana address..."
            spellCheck={false}
            autoComplete="off"
            aria-invalid={Boolean(validationError)}
            aria-describedby={validationError ? 'address-error' : undefined}
          />
          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? 'Printing…' : 'Print'}
          </button>
        </div>
        {validationError && (
          <p id="address-error" className="field-error" role="alert">
            {validationError}
          </p>
        )}
      </form>

      {/* Optional Phantom Read-Only Connect */}
      <div className="control-block">
        <button
          type="button"
          className="secondary-btn full-width"
          onClick={onConnectPhantom}
        >
          <WalletIcon />
          <span>
            {phantomAvailable
              ? 'Connect Phantom (Read-Only Address)'
              : 'Connect Phantom (Extension Optional)'}
          </span>
        </button>
        {phantomNotice && (
          <p className="field-note" role="status">
            {phantomNotice}
          </p>
        )}
      </div>

      {/* Currency Toggle */}
      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">Display Currency</span>
          <span className="control-hint">1 USD = ¥{jpyPerUsd.toFixed(1)}</span>
        </div>
        <div className="currency-toggle" role="group" aria-label="Currency toggle">
          <button
            type="button"
            className={`toggle-btn ${currency === 'JPY' ? 'is-active' : ''}`}
            onClick={() => onCurrencyChange('JPY')}
            aria-pressed={currency === 'JPY'}
          >
            JPY (¥)
          </button>
          <button
            type="button"
            className={`toggle-btn ${currency === 'USD' ? 'is-active' : ''}`}
            onClick={() => onCurrencyChange('USD')}
            aria-pressed={currency === 'USD'}
          >
            USD ($)
          </button>
        </div>
      </div>

      {/* Export Actions */}
      <div className="control-block">
        <span className="control-label">Export &amp; Share</span>
        <div className="export-row">
          <button type="button" className="secondary-btn" onClick={onPrint}>
            <PrintIcon />
            <span>Print / Save PDF</span>
          </button>
          <button type="button" className="accent-btn" onClick={onDownloadPng}>
            <DownloadIcon />
            <span>Download PNG</span>
          </button>
        </div>
        {exportNotice && (
          <p className="field-note" role="status">
            {exportNotice}
          </p>
        )}
      </div>
    </section>
  );
}
