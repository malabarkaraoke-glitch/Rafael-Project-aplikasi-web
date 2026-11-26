import express from 'express';
import { desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminActivityLogs,
  aiUsage,
  coupons,
  globalSettings,
  paymentSettings,
  paymentTransactions,
  subscriptionPlans,
  users,
} from '../db/schema.ts';
import { type AuthRequest, requireAdminOrOwner, requireAuth, requireOwner } from '../middleware/auth.ts';

const router = express.Router();
const USD_TO_IDR = 16000;

router.get('/admin/overview', requireAuth, requireAdminOrOwner, async (_req: AuthRequest, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const allUsers = await db.select().from(users);
    const allTx = await db.select().from(paymentTransactions).orderBy(desc(paymentTransactions.createdAt));
    const allUsage = await db.select().from(aiUsage).orderBy(desc(aiUsage.createdAt));
    const [globalCfg] = await db.select().from(globalSettings).where(eq(globalSettings.id, 1)).limit(1);

    const paidTx = allTx.filter((t) => t.status === 'paid');
    const failedTx = allTx.filter((t) => t.status === 'rejected');
    const pendingTx = allTx.filter((t) => t.status === 'pending');

    const totalRevenueIdr = paidTx.reduce((s, t) => s + t.amount, 0);
    const todayRevenueIdr = paidTx
      .filter((t) => new Date(t.createdAt) >= startOfToday)
      .reduce((s, t) => s + t.amount, 0);
    const monthRevenueIdr = paidTx
      .filter((t) => new Date(t.createdAt) >= startOfMonth)
      .reduce((s, t) => s + t.amount, 0);

    const totalTokens = allUsage.reduce((s, u) => s + u.inputTokens + u.outputTokens, 0);
    const totalRequests = allUsage.reduce((s, u) => s + u.requestCount, 0);
    const totalAiCostUsd = allUsage.reduce((s, u) => s + Number(u.estimatedCostUsd || 0), 0);
    const totalAiCostIdr = Math.round(totalAiCostUsd * USD_TO_IDR);
    const operationalCostIdr = globalCfg?.operationalCostIdr || 0;
    const netProfitIdr = totalRevenueIdr - totalAiCostIdr - operationalCostIdr;

    const modelBreakdownMap = new Map<string, { model: string; requests: number; tokens: number }>();
    for (const u of allUsage) {
      const prev = modelBreakdownMap.get(u.model) || { model: u.model, requests: 0, tokens: 0 };
      prev.requests += u.requestCount;
      prev.tokens += u.inputTokens + u.outputTokens;
      modelBreakdownMap.set(u.model, prev);
    }

    const userMap = new Map(allUsers.map((u) => [u.uid, u]));
    const pendingWithUser = pendingTx.map((tx) => ({
      ...tx,
      username: userMap.get(tx.userUid)?.username || 'unknown',
      email: userMap.get(tx.userUid)?.email || '',
    }));

    // Real 7-day chart series
    const chartMap = new Map<string, { date: string; revenue: number; tokens: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      chartMap.set(key, { date: key.slice(5), revenue: 0, tokens: 0 });
    }
    for (const t of paidTx) {
      const k = new Date(t.createdAt).toISOString().slice(0, 10);
      if (chartMap.has(k)) chartMap.get(k)!.revenue += t.amount;
    }
    for (const u of allUsage) {
      const k = new Date(u.createdAt).toISOString().slice(0, 10);
      if (chartMap.has(k)) chartMap.get(k)!.tokens += u.inputTokens + u.outputTokens;
    }

    res.json({
      stats: {
        totalUsers: allUsers.length,
        proUsers: allUsers.filter((u) => u.plan === 'pro').length,
        ultraUsers: allUsers.filter((u) => u.plan === 'ultra').length,
        totalRevenueIdr,
        todayRevenueIdr,
        monthRevenueIdr,
        paidCount: paidTx.length,
        failedCount: failedTx.length,
        pendingCount: pendingTx.length,
        totalTokens,
        totalRequests,
        totalAiCostUsd,
        totalAiCostIdr,
        operationalCostIdr,
        netProfitIdr,
      },
      modelBreakdown: Array.from(modelBreakdownMap.values()),
      chartData: Array.from(chartMap.values()),
      pendingTransactions: pendingWithUser,
    });
  } catch (error) {
    console.error('[GET /api/admin/overview]:', error);
    res.status(500).json({ error: 'Gagal memuat statistik dashboard.' });
  }
});

router.get('/admin/users', requireAuth, requireAdminOrOwner, async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(200);
    res.json({ users: rows });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

router.post('/admin/users/:uid/update', requireAuth, requireOwner, async (req: AuthRequest, res) => {
  try {
    const { role, plan } = req.body || {};
    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (['owner', 'admin', 'user'].includes(role)) updates.role = role;
    if (['free', 'pro', 'ultra'].includes(plan)) updates.plan = plan;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.uid, req.params.uid))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    await db.insert(adminActivityLogs).values({
      adminUid: req.user!.uid,
      adminName: req.dbUser?.username || 'owner',
      action: 'update_user_role_plan',
      targetType: 'user',
      targetId: req.params.uid,
      detail: updates as Record<string, unknown>,
    });

    res.json({ user: updated });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
  }
});

router.get('/admin/plans', requireAuth, requireAdminOrOwner, async (_req, res) => {
  const plans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.price);
  res.json({ plans });
});

router.put('/admin/plans/:id', requireAuth, requireOwner, async (req: AuthRequest, res) => {
  try {
    const { price, quotaDailyToken, quotaMonthlyToken, quotaDailyRequest, allowedModels, isActive } = req.body || {};
    const updates: Partial<typeof subscriptionPlans.$inferInsert> = {};
    if (typeof price === 'number') updates.price = Math.max(0, price);
    if (typeof quotaDailyToken === 'number') updates.quotaDailyToken = Math.max(1000, quotaDailyToken);
    if (typeof quotaMonthlyToken === 'number') updates.quotaMonthlyToken = Math.max(1000, quotaMonthlyToken);
    if (typeof quotaDailyRequest === 'number') updates.quotaDailyRequest = Math.max(1, quotaDailyRequest);
    if (Array.isArray(allowedModels)) updates.allowedModels = allowedModels.map(String);
    if (typeof isActive === 'boolean') updates.isActive = isActive;

    const [updated] = await db
      .update(subscriptionPlans)
      .set(updates)
      .where(eq(subscriptionPlans.id, req.params.id))
      .returning();

    await db.insert(adminActivityLogs).values({
      adminUid: req.user!.uid,
      adminName: req.dbUser?.username || 'owner',
      action: 'update_subscription_plan',
      targetType: 'subscription_plan',
      targetId: req.params.id,
      detail: updates as Record<string, unknown>,
    });

    res.json({ plan: updated });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memperbarui paket.' });
  }
});

router.get('/admin/payment-settings', requireAuth, requireAdminOrOwner, async (_req, res) => {
  const [settings] = await db.select().from(paymentSettings).where(eq(paymentSettings.id, 1)).limit(1);
  res.json({ paymentSettings: settings });
});

router.put('/admin/payment-settings', requireAuth, requireOwner, async (req: AuthRequest, res) => {
  try {
    const {
      danaNumber = '',
      danaName = '',
      gopayNumber = '',
      gopayName = '',
      isDanaActive = false,
      isGopayActive = false,
      instructions = '',
    } = req.body || {};

    const [updated] = await db
      .update(paymentSettings)
      .set({
        danaNumber: String(danaNumber).trim(),
        danaName: String(danaName).trim(),
        gopayNumber: String(gopayNumber).trim(),
        gopayName: String(gopayName).trim(),
        isDanaActive: Boolean(isDanaActive),
        isGopayActive: Boolean(isGopayActive),
        instructions: String(instructions).trim(),
        updatedAt: new Date(),
      })
      .where(eq(paymentSettings.id, 1))
      .returning();

    await db.insert(adminActivityLogs).values({
      adminUid: req.user!.uid,
      adminName: req.dbUser?.username || 'owner',
      action: 'update_payment_settings',
      targetType: 'payment_settings',
      targetId: '1',
      detail: { isDanaActive: Boolean(isDanaActive), isGopayActive: Boolean(isGopayActive) },
    });

    res.json({ paymentSettings: updated });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menyimpan pengaturan pembayaran.' });
  }
});

router.get('/admin/coupons', requireAuth, requireAdminOrOwner, async (_req, res) => {
  const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt));
  res.json({ coupons: rows });
});

router.post('/admin/coupons', requireAuth, requireOwner, async (req: AuthRequest, res) => {
  try {
    const { code, discountType = 'percent', discountValue, maxUses = 100 } = req.body || {};
    const cleanCode = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode || !discountValue) {
      return res.status(400).json({ error: 'Kode kupon dan nilai diskon wajib diisi.' });
    }
    const [created] = await db
      .insert(coupons)
      .values({
        code: cleanCode,
        discountType: discountType === 'fixed' ? 'fixed' : 'percent',
        discountValue: Number(discountValue),
        maxUses: Number(maxUses) || 100,
      })
      .returning();
    res.status(201).json({ coupon: created });
  } catch (error) {
    res.status(400).json({ error: 'Kode kupon sudah digunakan atau tidak valid.' });
  }
});

router.delete('/admin/coupons/:id', requireAuth, requireOwner, async (req, res) => {
  await db.delete(coupons).where(eq(coupons.id, req.params.id));
  res.json({ success: true });
});

router.get('/admin/global-settings', requireAuth, requireAdminOrOwner, async (_req, res) => {
  const [cfg] = await db.select().from(globalSettings).where(eq(globalSettings.id, 1)).limit(1);
  res.json({ globalSettings: cfg });
});

router.put('/admin/global-settings', requireAuth, requireOwner, async (req: AuthRequest, res) => {
  try {
    const { globalMonthlyBudgetUsd, operationalCostIdr, maintenanceMode, announcement } = req.body || {};
    const updates: Partial<typeof globalSettings.$inferInsert> = { updatedAt: new Date() };
    if (globalMonthlyBudgetUsd !== undefined) updates.globalMonthlyBudgetUsd = String(Number(globalMonthlyBudgetUsd).toFixed(2));
    if (operationalCostIdr !== undefined) updates.operationalCostIdr = Math.max(0, Number(operationalCostIdr));
    if (typeof maintenanceMode === 'boolean') updates.maintenanceMode = maintenanceMode;
    if (announcement !== undefined) updates.announcement = String(announcement).slice(0, 500);

    const [updated] = await db
      .update(globalSettings)
      .set(updates)
      .where(eq(globalSettings.id, 1))
      .returning();

    await db.insert(adminActivityLogs).values({
      adminUid: req.user!.uid,
      adminName: req.dbUser?.username || 'owner',
      action: 'update_global_settings',
      targetType: 'global_settings',
      targetId: '1',
      detail: updates as Record<string, unknown>,
    });

    res.json({ globalSettings: updated });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menyimpan konfigurasi global.' });
  }
});

router.get('/admin/logs', requireAuth, requireAdminOrOwner, async (_req, res) => {
  const rows = await db
    .select()
    .from(adminActivityLogs)
    .orderBy(desc(adminActivityLogs.createdAt))
    .limit(100);
  res.json({ logs: rows });
});

export default router;
