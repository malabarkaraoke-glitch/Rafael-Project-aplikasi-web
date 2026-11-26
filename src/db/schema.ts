import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uuid,
  jsonb,
  numeric,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  username: text('username').notNull(),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('user'), // 'owner' | 'admin' | 'user'
  plan: text('plan').notNull().default('free'), // 'free' | 'pro' | 'ultra'
  planExpiresAt: timestamp('plan_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  userUid: text('user_uid').primaryKey(),
  theme: text('theme').notNull().default('dark'),
  displayName: text('display_name').default(''),
  webSearchEnabled: boolean('web_search_enabled').notNull().default(false),
  ttsEnabled: boolean('tts_enabled').notNull().default(false),
  preferredModel: text('preferred_model').notNull().default('gemini-4-hydrogen'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chats = pgTable('chats', {
  id: uuid('id').defaultRandom().primaryKey(),
  userUid: text('user_uid').notNull(),
  title: text('title').notNull().default('New Chat'),
  projectId: uuid('project_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  chatId: uuid('chat_id')
    .notNull()
    .references(() => chats.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  sourcesJson: jsonb('sources_json').$type<Array<{ title: string; url?: string; file?: string; lines?: string }>>(),
  attachmentName: text('attachment_name'),
  tokensInput: integer('tokens_input').notNull().default(0),
  tokensOutput: integer('tokens_output').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  userUid: text('user_uid').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  summary: text('summary').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const repositories = pgTable('repositories', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  ownerUsername: text('owner_username').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Systems'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  isPublic: boolean('is_public').notNull().default(false),
  isForked: boolean('is_forked').notNull().default(false),
  parentId: uuid('parent_id'),
  starsCount: integer('stars_count').notNull().default(0),
  forksCount: integer('forks_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const folders = pgTable('folders', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id')
    .notNull()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  parentFolderId: uuid('parent_folder_id'),
  name: text('name').notNull(),
  path: text('path').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const files = pgTable('files', {
  id: uuid('id').defaultRandom().primaryKey(),
  userUid: text('user_uid').notNull(),
  repositoryId: uuid('repository_id').references(() => repositories.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  path: text('path').notNull(),
  language: text('language').notNull().default('lua'),
  size: integer('size').notNull().default(0),
  storagePath: text('storage_path').notNull(),
  revision: integer('revision').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const fileVersions = pgTable('file_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  fileId: uuid('file_id')
    .notNull()
    .references(() => files.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  contentSnapshot: text('content_snapshot').notNull(),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  commitMessage: text('commit_message').notNull().default('Update file'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scriptChunks = pgTable('script_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  fileId: uuid('file_id')
    .notNull()
    .references(() => files.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  userUid: text('user_uid').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  startLine: integer('start_line').notNull(),
  endLine: integer('end_line').notNull(),
  embedding: jsonb('embedding').$type<number[]>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectSymbols = pgTable('project_symbols', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id')
    .notNull()
    .references(() => files.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  symbolName: text('symbol_name').notNull(),
  symbolType: text('symbol_type').notNull(),
  line: integer('line').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const indexingJobs = pgTable('indexing_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  fileId: uuid('file_id')
    .notNull()
    .unique()
    .references(() => files.id, { onDelete: 'cascade' }),
  userUid: text('user_uid').notNull(),
  status: text('status').notNull().default('waiting'), // waiting | uploading | processing | indexing | completed | failed
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const shareLinks = pgTable('share_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id')
    .notNull()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  permission: text('permission').notNull().default('viewer'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stars = pgTable('stars', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id')
    .notNull()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  userUid: text('user_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiUsage = pgTable('ai_usage', {
  id: uuid('id').defaultRandom().primaryKey(),
  userUid: text('user_uid').notNull(),
  model: text('model').notNull(),
  requestCount: integer('request_count').notNull().default(1),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  estimatedCostUsd: numeric('estimated_cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: text('id').primaryKey(), // free | pro | ultra
  name: text('name').notNull(),
  price: integer('price').notNull().default(0),
  quotaDailyToken: integer('quota_daily_token').notNull().default(50000),
  quotaMonthlyToken: integer('quota_monthly_token').notNull().default(500000),
  quotaDailyRequest: integer('quota_daily_request').notNull().default(30),
  allowedModels: jsonb('allowed_models').$type<string[]>().notNull().default(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentSettings = pgTable('payment_settings', {
  id: integer('id').primaryKey().default(1),
  danaNumber: text('dana_number').notNull().default(''),
  danaName: text('dana_name').notNull().default(''),
  gopayNumber: text('gopay_number').notNull().default(''),
  gopayName: text('gopay_name').notNull().default(''),
  isDanaActive: boolean('is_dana_active').notNull().default(false),
  isGopayActive: boolean('is_gopay_active').notNull().default(false),
  instructions: text('instructions').notNull().default('Transfer sesuai nominal unik lalu unggah bukti transfer.'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const paymentTransactions = pgTable('payment_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userUid: text('user_uid').notNull(),
  planId: text('plan_id').notNull(),
  method: text('method').notNull(),
  amount: integer('amount').notNull(),
  uniqueCode: integer('unique_code').notNull(),
  couponCode: text('coupon_code'),
  proofPath: text('proof_path'),
  status: text('status').notNull().default('pending'), // pending | paid | rejected
  verifiedBy: text('verified_by'),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const coupons = pgTable('coupons', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').notNull(), // percent | fixed
  discountValue: integer('discount_value').notNull(),
  maxUses: integer('max_uses').notNull().default(100),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminActivityLogs = pgTable('admin_activity_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  adminUid: text('admin_uid').notNull(),
  adminName: text('admin_name').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  detail: jsonb('detail').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const globalSettings = pgTable('global_settings', {
  id: integer('id').primaryKey().default(1),
  globalMonthlyBudgetUsd: numeric('global_monthly_budget_usd', { precision: 10, scale: 2 }).notNull().default('50.00'),
  operationalCostIdr: integer('operational_cost_idr').notNull().default(0),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  announcement: text('announcement').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
