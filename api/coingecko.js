// Vercel serverless proxy for CoinGecko Pro API (no browser CORS upstream).
// Set COINGECKO_API_KEY in the deployment environment — never commit it.
export default async function handler(req, res) {
  const key = process.env.COINGECKO_API_KEY || '';
  if (!key) return res.status(501).json({ error: 'COINGECKO_API_KEY not set' });
  const path = req.query.path || '';
  if (!path.startsWith('/')) return res.status(400).json({ error: 'bad path' });
  const upstream = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
    headers: { Accept: 'application/json', 'x-cg-pro-api-key': key },
  });
  res.status(upstream.status);
  res.setHeader('Content-Type', 'application/json');
  res.send(await upstream.text());
}
