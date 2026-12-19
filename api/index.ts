ts
import type { IncomingMessage, ServerResponse } from 'node:http';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = req.url || '';
  res.setHeader('Content-Type', 'application/json');

  if (url.startsWith('/api/auth/bootstrap-status')) {
    res.statusCode = 200;
    return res.end(JSON.stringify({ bootstrapped: true, requiresSetup: false }));
  }
  if (url.startsWith('/api/auth/me')) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ authenticated: false, user: null }));
  }

  res.statusCode = 404;
  return res.end(JSON.stringify({ error: 'Not found' }));
}
