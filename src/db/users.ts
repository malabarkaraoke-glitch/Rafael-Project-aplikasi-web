import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, userSettings } from '../db/schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string, avatarUrl?: string) {
  try {
    const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
    const matchesOwnerEmail = Boolean(ownerEmail && email.toLowerCase() === ownerEmail);

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      if (matchesOwnerEmail && (existing[0].role !== 'owner' || existing[0].plan !== 'ultra')) {
        const [promoted] = await db
          .update(users)
          .set({ role: 'owner', plan: 'ultra', updatedAt: new Date() })
          .where(eq(users.uid, uid))
          .returning();
        return promoted;
      }
      return existing[0];
    }

    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const isInitialOwner = count === 0 || matchesOwnerEmail;

    const baseName = (displayName || email.split('@')[0] || 'dev')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 18) || 'dev';
    const uniqueUsername = `${baseName}_${uid.slice(0, 4).toLowerCase()}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        username: uniqueUsername,
        avatarUrl: avatarUrl || null,
        role: isInitialOwner ? 'owner' : 'user',
        plan: isInitialOwner ? 'ultra' : 'free',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .insert(userSettings)
      .values({
        userUid: uid,
        displayName: displayName || uniqueUsername,
        theme: 'dark',
      })
      .onConflictDoNothing();

    return created;
  } catch (error) {
    console.error('Failed to get or create user:', error);
    throw new Error('Gagal menyinkronkan profil pengguna.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to load user:', error);
    throw new Error('Gagal memuat profil pengguna.', { cause: error });
  }
}
