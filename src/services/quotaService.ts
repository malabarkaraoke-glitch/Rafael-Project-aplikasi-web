import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiUsage, globalSettings, subscriptionPlans, users } from '../db/schema.ts';

export interface QuotaCheckResult {
  allowed: boolean;
  isUnlimited: boolean;
  reason?: string;
  planId: string;
  allowedModels: string[];
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  dailyTokensUsed: number;
  dailyTokenLimit: number;
  monthlyTokensUsed: number;
  monthlyTokenLimit: number;
}

const ALL_OWNER_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
];

export async function checkUserQuota(uid: string): Promise<QuotaCheckResult> {
  const [userRow] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (!userRow) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: 'Profil pengguna tidak ditemukan.',
      planId: 'free',
      allowedModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      dailyRequestsUsed: 0,
      dailyRequestLimit: 30,
      dailyTokensUsed: 0,
      dailyTokenLimit: 50000,
      monthlyTokensUsed: 0,
      monthlyTokenLimit: 500000,
    };
  }

  const isOwner = userRow.role === 'owner';
  let effectivePlanId = isOwner ? 'ultra' : userRow.plan;
  if (
    !isOwner &&
    effectivePlanId !== 'free' &&
    userRow.planExpiresAt &&
    new Date(userRow.planExpiresAt) < new Date()
  ) {
    effectivePlanId = 'free';
    await db
      .update(users)
      .set({ plan: 'free', updatedAt: new Date() })
      .where(eq(users.uid, uid));
  }

  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, effectivePlanId))
    .limit(1);

  const [globalCfg] = await db.select().from(globalSettings).where(eq(globalSettings.id, 1)).limit(1);
  if (globalCfg?.maintenanceMode && !isOwner) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: 'NexCode Studio sedang dalam pemeliharaan sementara oleh Owner.',
      planId: effectivePlanId,
      allowedModels: plan?.allowedModels || ['gemini-4-hydrogen'],
      dailyRequestsUsed: 0,
      dailyRequestLimit: plan?.quotaDailyRequest || 30,
      dailyTokensUsed: 0,
      dailyTokenLimit: plan?.quotaDailyToken || 50000,
      monthlyTokensUsed: 0,
      monthlyTokenLimit: plan?.quotaMonthlyToken || 500000,
    };
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [dailyStats] = await db
    .select({
      reqs: sql<number>`coalesce(sum(${aiUsage.requestCount}), 0)::int`,
      tokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}), 0)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.userUid, uid), gte(aiUsage.createdAt, startOfDay)));

  const [monthlyStats] = await db
    .select({
      tokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}), 0)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.userUid, uid), gte(aiUsage.createdAt, startOfMonth)));

  // Owner never runs out of app quota and can access all features & models freely
  if (isOwner) {
    return {
      allowed: true,
      isUnlimited: true,
      planId: 'owner-unlimited',
      allowedModels: ALL_OWNER_MODELS,
      dailyRequestsUsed: dailyStats.reqs,
      dailyRequestLimit: 0,
      dailyTokensUsed: dailyStats.tokens,
      dailyTokenLimit: 0,
      monthlyTokensUsed: monthlyStats.tokens,
      monthlyTokenLimit: 0,
    };
  }

  const [globalMonthlyCost] = await db
    .select({
      costUsd: sql<number>`coalesce(sum(${aiUsage.estimatedCostUsd}), 0)::float`,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, startOfMonth));

  const dailyReqLimit = plan?.quotaDailyRequest ?? 30;
  const dailyTokLimit = plan?.quotaDailyToken ?? 50000;
  const monthlyTokLimit = plan?.quotaMonthlyToken ?? 500000;
  const globalBudgetUsd = Number(globalCfg?.globalMonthlyBudgetUsd ?? 50);

  if (globalMonthlyCost.costUsd >= globalBudgetUsd) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: 'Batas anggaran AI global bulan ini telah tercapai. Hubungi Owner.',
      planId: effectivePlanId,
      allowedModels: plan?.allowedModels || ['gemini-4-hydrogen'],
      dailyRequestsUsed: dailyStats.reqs,
      dailyRequestLimit: dailyReqLimit,
      dailyTokensUsed: dailyStats.tokens,
      dailyTokenLimit: dailyTokLimit,
      monthlyTokensUsed: monthlyStats.tokens,
      monthlyTokenLimit: monthlyTokLimit,
    };
  }

  if (dailyStats.reqs >= dailyReqLimit) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: `Kuota request harian (${dailyReqLimit}) tercapai. Upgrade paket untuk kuota lebih besar.`,
      planId: effectivePlanId,
      allowedModels: plan?.allowedModels || ['gemini-4-hydrogen'],
      dailyRequestsUsed: dailyStats.reqs,
      dailyRequestLimit: dailyReqLimit,
      dailyTokensUsed: dailyStats.tokens,
      dailyTokenLimit: dailyTokLimit,
      monthlyTokensUsed: monthlyStats.tokens,
      monthlyTokenLimit: monthlyTokLimit,
    };
  }

  if (dailyStats.tokens >= dailyTokLimit) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: `Kuota token harian (${dailyTokLimit.toLocaleString('id-ID')}) tercapai.`,
      planId: effectivePlanId,
      allowedModels: plan?.allowedModels || ['gemini-4-hydrogen'],
      dailyRequestsUsed: dailyStats.reqs,
      dailyRequestLimit: dailyReqLimit,
      dailyTokensUsed: dailyStats.tokens,
      dailyTokenLimit: dailyTokLimit,
      monthlyTokensUsed: monthlyStats.tokens,
      monthlyTokenLimit: monthlyTokLimit,
    };
  }

  if (monthlyStats.tokens >= monthlyTokLimit) {
    return {
      allowed: false,
      isUnlimited: false,
      reason: `Kuota token bulanan (${monthlyTokLimit.toLocaleString('id-ID')}) tercapai.`,
      planId: effectivePlanId,
      allowedModels: plan?.allowedModels || ['gemini-4-hydrogen'],
      dailyRequestsUsed: dailyStats.reqs,
      dailyRequestLimit: dailyReqLimit,
      dailyTokensUsed: dailyStats.tokens,
      dailyTokenLimit: dailyTokLimit,
      monthlyTokensUsed: monthlyStats.tokens,
      monthlyTokenLimit: monthlyTokLimit,
    };
  }

  return {
    allowed: true,
    isUnlimited: false,
    planId: effectivePlanId,
    allowedModels: plan?.allowedModels || ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
    dailyRequestsUsed: dailyStats.reqs,
    dailyRequestLimit: dailyReqLimit,
    dailyTokensUsed: dailyStats.tokens,
    dailyTokenLimit: dailyTokLimit,
    monthlyTokensUsed: monthlyStats.tokens,
    monthlyTokenLimit: monthlyTokLimit,
  };
}

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): string {
  // Approximate per-1M token cost in USD for cost protection tracking
  const isLite = model.includes('lite');
  const isHeavy = model.includes('carbon') || model.includes('neon');
  const inputRate = isLite ? 0.075 : isHeavy ? 1.25 : 0.15;
  const outputRate = isLite ? 0.3 : isHeavy ? 5.0 : 0.6;
  const cost = (inputTokens / 1_000_000) * inputRate + (outputTokens / 1_000_000) * outputRate;
  return cost.toFixed(6);
}
