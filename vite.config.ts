import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * Dev/preview proxy: CoinGecko Pro API has no browser CORS, and the key must
 * never ship in the client bundle. The browser calls /api/coingecko?path=...
 * and this middleware injects x-cg-pro-api-key from the server environment
 * (COINGECKO_API_KEY, not VITE_-prefixed). In production, api/coingecko.js
 * (Vercel serverless) does the same job.
 */
function coingeckoProxy(): Plugin {
  const handler = async (req: any, res: any, next: any) => {
    if (!req.url?.startsWith('/api/coingecko')) return next();
    const key = process.env.COINGECKO_API_KEY || '';
    if (!key) {
      res.statusCode = 501;
      res.end(JSON.stringify({ error: 'COINGECKO_API_KEY not set on server' }));
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    const path = url.searchParams.get('path') || '';
    if (!path.startsWith('/')) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'bad path' }));
      return;
    }
    try {
      const upstream = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
        headers: { Accept: 'application/json', 'x-cg-pro-api-key': key },
      });
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(await upstream.text());
    } catch (e) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: String(e) }));
    }
  };
  return {
    name: 'coingecko-proxy',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [react(), coingeckoProxy()],
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
  },
});
