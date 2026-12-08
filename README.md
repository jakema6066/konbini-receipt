# Konbini Receipt — Solana Mart, Tokyo

Your Solana wallet printed like a Tokyo convenience-store thermal receipt.  
Built for the **CoinGecko × Superteam Hackathon (Consumer Track)**.

- **Zero-setup demo**: runs immediately on 3 realistic, deterministic sample wallets — no API key required.
- **Live CoinGecko API ready**: drop in a CoinGecko Demo or Pro API key to print any live Solana wallet.
- **Read-only by design**: paste any Solana address or optionally connect Phantom to read your public key only (never signs or transacts).

---

## Screenshots

![Konbini Receipt](screenshots/01-receipt.png)
![Live wallet via CoinGecko API](screenshots/02-live-wallet.png)

---

## Quick Start (2 Minutes)

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

### Optional: Enable Live CoinGecko Data

CoinGecko Pro API has no browser CORS, so live mode goes through a server
proxy and the key never enters the client bundle:

```bash
COINGECKO_API_KEY=your-analyst-key VITE_COINGECKO_PROXY=1 npm run dev
```

Production (Vercel): set `COINGECKO_API_KEY` + `VITE_COINGECKO_PROXY=1` in
project env — `api/coingecko.js` is the serverless proxy. Alternatively a
CoinGecko Demo key works browser-side via `VITE_COINGECKO_API_KEY`.

Restart `npm run dev`. If no key is set or if an endpoint fails, the app falls back transparently to a clearly labelled **Sample snapshot** with timestamp — it never fabricates live data.

### Tests & Production Build

```bash
npm test
npm run build
```

---

## Demo Wallets (1-Click Sample Profiles)

| Profile | Wallet Address | Highlights |
| --- | --- | --- |
| **SOL Saver** | `7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU` | Blue-chip SOL, JitoSOL, mSOL, USDC, JUP, PYTH; clean risk profile; green **PROFIT** stamp |
| **Memecoin Degen** | `9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM` | WIF, BONK, POPCAT + thin-liquidity microcaps (`ONIGIRI`, `NEKOWIF`); heavy cash-out haircut; red **LOSS** stamp; live mint/freeze authority warnings |
| **Stable + DeFi** | `HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH` | USDC/USDT + RAY, JTO, KMNO, JUP, SOL, ORCA; moderate concentration notes; 78.6% win rate |

---

## How CoinGecko API Is Used

All CoinGecko integration lives in [`src/lib/coingecko.ts`](./src/lib/coingecko.ts):

1. **Wallet Balances**: `GET /onchain/wallets/{address}/balances?networks=solana` — fetches Solana token balances and USD values, filtering out dust/phishing tokens into the excluded spam list.
2. **Wallet PnL**: `GET /onchain/wallets/{address}/pnl?networks=solana` — powers the realized/unrealized PnL breakdown, win rate, and rotated Profit/Loss stamp.
3. **Token Security & Metadata**: `GET /onchain/networks/solana/tokens/{addr}/info` — enriches top holdings with GeckoTerminal score (`gt_score`), top-10 holder concentration, and mint/freeze authority risk flags.
4. **Liquidity & Pool Depth**: `GET /onchain/networks/solana/tokens/{addr}?include=top_pools` — retrieves 24h volume, 24h price change, and USD pool reserves for the cash-out reality check and top-mover explainer.
5. **Fiat FX Rate**: `GET /simple/price?ids=usd-coin&vs_currencies=jpy,usd` — live JPY/USD conversion rate (falls back to `¥154.8/$1` if unavailable) for JPY/USD toggle and Tokyo everyday unit conversions (ramen ¥1,100, onigiri ¥180, train ride ¥210).

*Powered by CoinGecko.*

---

## How Solana Is Used

- **Read-only address inspection**: validates Solana base58 public keys (32–44 characters) in [`src/lib/validation.ts`](./src/lib/validation.ts).
- **Solscan deep links**: every wallet address and token symbol on the receipt links directly to Solscan (`solscan.io/account/...` and `solscan.io/token/...`).
- **Optional Phantom read-only connect**: if `window.solana` (Phantom) is installed, clicking **Connect Phantom** reads only the user's public key to populate the receipt. It never requests message signatures or transactions.

---

## Estimated Cash-Out Method

Implemented in [`src/lib/cashout.ts`](./src/lib/cashout.ts). Paper value assumes every token sells at spot price, which overstates exit value for thin-liquidity tokens. Konbini Receipt models an instant single-transaction DEX exit:

- Quote-side pool reserve: $R = \text{liquidityUsd} / 2$
- Reserve share ratio: $r = \text{positionUsd} / R$
- Constant-product AMM price impact: $\frac{r}{1 + r}$
- Total haircut: $\min\left(0.95,\ 0.003 + \frac{r}{1+r} + 0.15 \cdot \max(0, r - 0.15)\right)$

Zero-liquidity tokens receive a 95% haircut. All figures are clearly labelled **EST. CASH-OUT VALUE** with a method footnote on the receipt.

---

## Disclaimer

Konbini Receipt is a read-only visualization tool for informational and entertainment purposes only. Sample wallets use deterministic mock snapshots when no API key is configured. Cash-out estimates are approximations and do not account for MEV, multi-hop routing, or order-book depth. **Not financial advice.**
