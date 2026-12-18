import type { Request, Response, NextFunction } from 'express';
import { eq, or } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { verifySessionToken, type DbUser } from '../lib/security.ts';

export interface AuthRequest extends Request {
  dbUser?: DbUser;
  firebaseDecoded?: { uid: string; email?: string; name?: string; picture?: string };
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    const sessionCookie = cookies.find((c) => c.startsWith('routinex_session='));
    if (sessionCookie) {
      return decodeURIComponent(sessionCookie.slice('routinex_session='.length));
    }
  }
  return null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  // Enforce CSRF check on cookie-based state-changing requests
  const usingCookieOnly = !req.headers.authorization && req.headers.cookie?.includes('routinex_session=');
  if (usingCookieOnly && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'RoutineX-SPA') {
      res.status(403).json({ error: 'Forbidden: Missing CSRF confirmation header.' });
      return;
    }
  }

  try {
    // 1. Check signed session token (email/password login)
    const session = verifySessionToken(token);
    if (session) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      if (!user) {
        res.status(401).json({ error: 'Session invalid or user not found.' });
        return;
      }
      if (user.accountStatus === 'SUSPENDED') {
        res.status(403).json({ error: 'Account has been suspended by an administrator.' });
        return;
      }
      req.dbUser = user;
      next();
      return;
    }

    // 2. Otherwise verify as Firebase ID Token
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseDecoded = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
    };

    const conditions = [eq(users.uid, decoded.uid)];
    if (decoded.email) {
      conditions.push(eq(users.email, decoded.email.toLowerCase()));
    }
    const [user] = await db
      .select()
      .from(users)
      .where(conditions.length > 1 ? or(...conditions) : conditions[0])
      .limit(1);

    if (!user) {
      res.status(403).json({
        error: 'Profile setup required.',
        code: 'PROFILE_REQUIRED',
      });
      return;
    }

    if (user.accountStatus === 'SUSPENDED') {
      res.status(403).json({ error: 'Account has been suspended by an administrator.' });
      return;
    }

    req.dbUser = user;
    next();
  } catch (error) {
    console.error('Authentication check failed:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRole = (...allowedRoles: Array<'STUDENT' | 'TEACHER' | 'ADMINISTRATOR'>) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.dbUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(user.role as 'STUDENT' | 'TEACHER' | 'ADMINISTRATOR')) {
      res.status(403).json({ error: 'Forbidden: Insufficient role permissions.' });
      return;
    }
    next();
  };
};

export const requireApprovedTeacher = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  const user = req.dbUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (user.role !== 'TEACHER') {
    res.status(403).json({ error: 'Forbidden: Teacher role required.' });
    return;
  }
  if (user.teacherApprovalStatus === 'PENDING') {
    res.status(403).json({
      error:
        'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
      code: 'TEACHER_PENDING',
    });
    return;
  }
  if (user.teacherApprovalStatus === 'REJECTED') {
    res.status(403).json({
      error: user.rejectionReason
        ? `Your teacher registration was not approved: ${user.rejectionReason}`
        : 'Your teacher registration was rejected by an administrator.',
      code: 'TEACHER_REJECTED',
    });
    return;
  }
  if (user.teacherApprovalStatus !== 'APPROVED' || user.accountStatus !== 'ACTIVE') {
    res.status(403).json({ error: 'Teacher account is restricted.' });
    return;
  }
  next();
};
