import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, getUserByUid } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: Awaited<ReturnType<typeof getOrCreateUser>>;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    req.dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || '',
      decodedToken.name,
      decodedToken.picture
    );
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Sesi tidak valid atau sudah kedaluwarsa.' });
  }
};

export const requireAdminOrOwner = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Autentikasi diperlukan.' });
  }
  const dbUser = req.dbUser || (await getUserByUid(req.user.uid));
  if (!dbUser || !['owner', 'admin'].includes(dbUser.role)) {
    return res.status(403).json({ error: 'Akses ditolak. Khusus Owner atau Admin.' });
  }
  req.dbUser = dbUser;
  next();
};

export const requireOwner = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Autentikasi diperlukan.' });
  }
  const dbUser = req.dbUser || (await getUserByUid(req.user.uid));
  if (!dbUser || dbUser.role !== 'owner') {
    return res.status(403).json({ error: 'Akses ditolak. Khusus Owner.' });
  }
  req.dbUser = dbUser;
  next();
};
