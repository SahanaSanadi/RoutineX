ts
export default function handler(req: any, res: any) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  return res.status(200).json({
    bootstrapped: true,
    requiresSetup: false,
  });
}
