ts
export default function handler(req: any, res: any) {
  if (req?.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader?.('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  res.statusCode = 401;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify({ authenticated: false, user: null }));
}
