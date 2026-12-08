export default async (req) => {
  const key = process.env.COINGECKO_API_KEY || '';
  if (!key) return Response.json({error:'COINGECKO_API_KEY not set'},{status:501});
  const path = new URL(req.url).searchParams.get('path') || '';
  if (!path.startsWith('/')) return Response.json({error:'bad path'},{status:400});
  const up = await fetch(`https://pro-api.coingecko.com/api/v3${path}`,{headers:{Accept:'application/json','x-cg-pro-api-key':key}});
  return new Response(await up.text(),{status:up.status,headers:{'Content-Type':'application/json'}});
};
export const config = { path: '/api/coingecko' };
