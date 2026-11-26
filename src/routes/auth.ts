import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { globalSettings, userSettings, users } from '../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { checkUserQuota } from '../services/quotaService.ts';

const router = express.Router();

router.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [profile] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userUid, uid)).limit(1);
    const [globalCfg] = await db.select().from(globalSettings).where(eq(globalSettings.id, 1)).limit(1);
    const quota = await checkUserQuota(uid);

    res.json({
      profile,
      settings: settings || {
        theme: 'dark',
        displayName: profile?.username || '',
        webSearchEnabled: false,
        ttsEnabled: false,
        preferredModel: 'gemini-4-hydrogen',
      },
      quota,
      announcement: globalCfg?.announcement || '',
    });
  } catch (error) {
    console.error('[GET /api/auth/profile]:', error);
    res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
  }
});

router.post('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { username, displayName, theme, webSearchEnabled, ttsEnabled, preferredModel } = req.body || {};

    if (username !== undefined) {
      const clean = String(username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (clean.length < 3 || clean.length > 30) {
        return res.status(400).json({ error: 'Username harus 3–30 karakter huruf/angka/underscore.' });
      }
      await db
        .update(users)
        .set({ username: clean, updatedAt: new Date() })
        .where(eq(users.uid, uid));
    }

    const settingsUpdate: Partial<typeof userSettings.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (displayName !== undefined) settingsUpdate.displayName = String(displayName).trim().slice(0, 60);
    if (theme === 'dark' || theme === 'light') settingsUpdate.theme = theme;
    if (typeof webSearchEnabled === 'boolean') settingsUpdate.webSearchEnabled = webSearchEnabled;
    if (typeof ttsEnabled === 'boolean') settingsUpdate.ttsEnabled = ttsEnabled;
    if (
      preferredModel === 'gemini-4-hydrogen' ||
      preferredModel === 'gemini-3.1-flash-lite' ||
      preferredModel === 'gemini-4-neon' ||
      preferredModel === 'gemini-4-carbon'
    ) {
      settingsUpdate.preferredModel = preferredModel;
    }

    await db
      .insert(userSettings)
      .values({ userUid: uid, ...settingsUpdate })
      .onConflictDoUpdate({
        target: userSettings.userUid,
        set: settingsUpdate,
      });

    const [profile] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userUid, uid)).limit(1);

    res.json({ success: true, profile, settings });
  } catch (error) {
    console.error('[POST /api/auth/profile]:', error);
    res.status(500).json({ error: 'Gagal memperbarui pengaturan profil.' });
  }
});

export default router;
