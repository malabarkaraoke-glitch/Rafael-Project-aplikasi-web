import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminActivityLogs,
  coupons,
  paymentSettings,
  paymentTransactions,
  subscriptionPlans,
  users,
} from '../db/schema.ts';
import { type AuthRequest, requireAdminOrOwner, requireAuth } from '../middleware/auth.ts';

const router = express.Router();
const PROOFS_BASE = path.resolve(process.cwd(), 'storage', 'proofs');
fs.mkdirSync(PROOFS_BASE, { recursive: true });

function resolveSafeProofPath(relPath: string): string {
  const resolved = path.resolve(PROOFS_BASE, relPath);
  if (!resolved.startsWith(PROOFS_BASE + path.sep)) {
    throw new Error('Invalid proof path.');
  }
  return resolved;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/billing/plans', async (_req, res) => {
  try {
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(subscriptionPlans.price);

    const [paySettings] = await db
      .select({
        danaNumber: paymentSettings.danaNumber,
        danaName: paymentSettings.danaName,
        gopayNumber: paymentSettings.gopayNumber,
        gopayName: paymentSettings.gopayName,
        isDanaActive: paymentSettings.isDanaActive,
        isGopayActive: paymentSettings.isGopayActive,
        instructions: paymentSettings.instructions,
      })
      .from(paymentSettings)
      .where(eq(paymentSettings.id, 1))
      .limit(1);

    res.json({ plans, paymentSettings: paySettings || null });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat paket langganan.' });
  }
});

router.post('/billing/checkout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { planId, method, couponCode } = req.body || {};

    if (!['pro', 'ultra'].includes(planId) || !['dana', 'gopay'].includes(method)) {
      return res.status(400).json({ error: 'Paket atau metode pembayaran tidak valid.' });
    }

    const [paySettings] = await db
      .select()
      .from(paymentSettings)
      .where(eq(paymentSettings.id, 1))
      .limit(1);

    if (method === 'dana' && !paySettings?.isDanaActive) {
      return res.status(400).json({ error: 'Pembayaran DANA belum diaktifkan oleh Owner.' });
    }
    if (method === 'gopay' && !paySettings?.isGopayActive) {
      return res.status(400).json({ error: 'Pembayaran GoPay belum diaktifkan oleh Owner.' });
    }

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, planId))
      .limit(1);
    if (!plan) return res.status(404).json({ error: 'Paket tidak ditemukan.' });

    let finalBasePrice = plan.price;
    let appliedCoupon: string | null = null;

    if (couponCode && String(couponCode).trim()) {
      const codeUpper = String(couponCode).trim().toUpperCase();
      const [coupon] = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.code, codeUpper), eq(coupons.isActive, true)))
        .limit(1);

      if (!coupon) {
        return res.status(400).json({ error: 'Kode kupon tidak ditemukan atau nonaktif.' });
      }
      if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
        return res.status(400).json({ error: 'Kode kupon sudah kedaluwarsa.' });
      }
      if (coupon.usedCount >= coupon.maxUses) {
        return res.status(400).json({ error: 'Kuota penggunaan kupon sudah habis.' });
      }

      if (coupon.discountType === 'percent') {
        finalBasePrice = Math.max(1000, Math.round(plan.price * (1 - coupon.discountValue / 100)));
      } else {
        finalBasePrice = Math.max(1000, plan.price - coupon.discountValue);
      }
      appliedCoupon = coupon.code;
      await db
        .update(coupons)
        .set({ usedCount: sql`${coupons.usedCount} + 1` })
        .where(eq(coupons.id, coupon.id));
    }

    const uniqueCode = Math.floor(100 + Math.random() * 899);
    const amount = finalBasePrice + uniqueCode;

    const [tx] = await db
      .insert(paymentTransactions)
      .values({
        userUid: uid,
        planId,
        method,
        amount,
        uniqueCode,
        couponCode: appliedCoupon,
        status: 'pending',
      })
      .returning();

    res.status(201).json({ transaction: tx });
  } catch (error) {
    console.error('[POST /api/billing/checkout]:', error);
    res.status(500).json({ error: 'Gagal membuat transaksi checkout.' });
  }
});

router.post('/billing/upload-proof', requireAuth, upload.single('proof'), async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { transactionId } = req.body || {};
    if (!req.file || !transactionId) {
      return res.status(400).json({ error: 'File bukti transfer dan ID transaksi wajib diisi.' });
    }

    const [tx] = await db
      .select()
      .from(paymentTransactions)
      .where(and(eq(paymentTransactions.id, transactionId), eq(paymentTransactions.userUid, uid)))
      .limit(1);

    if (!tx) return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    if (tx.status !== 'pending') {
      return res.status(400).json({ error: 'Transaksi sudah diproses.' });
    }

    const buf = req.file.buffer;
    const isPng = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isWebp =
      buf.length >= 12 &&
      buf.slice(0, 4).toString('ascii') === 'RIFF' &&
      buf.slice(8, 12).toString('ascii') === 'WEBP';

    if (!isPng && !isJpg && !isWebp) {
      return res.status(400).json({ error: 'Bukti transfer harus berupa gambar PNG, JPG, atau WebP yang valid.' });
    }

    const ext = isJpg ? '.jpg' : isWebp ? '.webp' : '.png';
    const relPath = path.join(uid, `${transactionId}_${Date.now()}${ext}`);
    const absPath = resolveSafeProofPath(relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buf);

    const [updated] = await db
      .update(paymentTransactions)
      .set({ proofPath: relPath })
      .where(eq(paymentTransactions.id, tx.id))
      .returning();

    res.json({ transaction: updated });
  } catch (error) {
    console.error('[POST /api/billing/upload-proof]:', error);
    res.status(500).json({ error: 'Gagal mengunggah bukti pembayaran.' });
  }
});

router.get('/billing/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.userUid, req.user!.uid))
      .orderBy(desc(paymentTransactions.createdAt));
    res.json({ transactions: rows });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat riwayat transaksi.' });
  }
});

router.get('/billing/proof/:txId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [tx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, req.params.txId))
      .limit(1);

    if (!tx || !tx.proofPath) return res.status(404).json({ error: 'Bukti tidak ditemukan.' });

    const isOwnerOrAdmin = ['owner', 'admin'].includes(req.dbUser?.role || '');
    if (tx.userUid !== req.user!.uid && !isOwnerOrAdmin) {
      return res.status(403).json({ error: 'Akses bukti pembayaran ditolak.' });
    }

    const absPath = resolveSafeProofPath(tx.proofPath);
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: 'Berkas bukti hilang.' });
    res.sendFile(absPath);
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat bukti.' });
  }
});

router.post('/billing/verify', requireAuth, requireAdminOrOwner, async (req: AuthRequest, res) => {
  try {
    const { transactionId, decision } = req.body || {};
    if (!['paid', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Keputusan harus paid atau rejected.' });
    }

    const [tx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, transactionId))
      .limit(1);

    if (!tx) return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    if (tx.status !== 'pending') {
      return res.status(400).json({ error: 'Transaksi sudah diverifikasi sebelumnya.' });
    }

    await db
      .update(paymentTransactions)
      .set({
        status: decision,
        verifiedBy: req.user!.uid,
        verifiedAt: new Date(),
      })
      .where(eq(paymentTransactions.id, tx.id));

    if (decision === 'paid') {
      const [targetUser] = await db.select().from(users).where(eq(users.uid, tx.userUid)).limit(1);
      const baseDate =
        targetUser?.planExpiresAt && new Date(targetUser.planExpiresAt) > new Date()
          ? new Date(targetUser.planExpiresAt)
          : new Date();
      const newExpiry = new Date(baseDate.getTime() + 30 * 86400000);

      await db
        .update(users)
        .set({ plan: tx.planId, planExpiresAt: newExpiry, updatedAt: new Date() })
        .where(eq(users.uid, tx.userUid));
    }

    await db.insert(adminActivityLogs).values({
      adminUid: req.user!.uid,
      adminName: req.dbUser?.username || 'admin',
      action: `verify_payment_${decision}`,
      targetType: 'payment_transaction',
      targetId: tx.id,
      detail: { amount: tx.amount, planId: tx.planId, userUid: tx.userUid },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('[POST /api/billing/verify]:', error);
    res.status(500).json({ error: 'Gagal memverifikasi pembayaran.' });
  }
});

export default router;
