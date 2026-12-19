ts
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const url = req.url || '';

  if (url.startsWith('/api/auth/bootstrap-status')) {
    return res.status(200).json({ bootstrapped: true });
  }

  if (url.startsWith('/api/auth/me')) {
    return res.status(401).json({ authenticated: false, user: null });
  }

  return res.status(404).json({ error: 'Not found' });
}
