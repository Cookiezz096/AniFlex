// api/hianime.js
const HIANIME_BASE =
  process.env.HIANIME_API_URL || 'https://vercel.app';

export default async function handler(req, res) {
  const { endpoint, ...params } = req.query;

  if (!endpoint) {
    return res.status(400).json({ error: 'Missing endpoint parameter' });
  }

  const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const targetUrl = new URL(`${HIANIME_BASE.replace(/\/+$/, '')}${cleanPath}`);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      targetUrl.searchParams.set(key, value);
    }
  });

  try {
    const upstream = await fetch(targetUrl.toString());
    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({ error: 'Failed to reach HiAnime API', detail: err.message });
  }
}
