import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ZipArchive } from 'archiver';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  files,
  fileVersions,
  folders,
  indexingJobs,
  projects,
  projectSymbols,
  repositories,
  shareLinks,
  stars,
} from '../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { DEFAULT_CHAT_MODEL, getGeminiClient } from '../services/geminiClient.ts';

const router = express.Router();
const STORAGE_BASE = path.resolve(process.cwd(), 'storage', 'files');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUuid = (v: string) => UUID_RE.test(v);

function resolveSafeFilePath(relPath: string): string {
  const resolved = path.resolve(STORAGE_BASE, relPath);
  if (!resolved.startsWith(STORAGE_BASE + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

function readGitHubFilePreview(absPath: string, language: string, size: number) {
  if (!fs.existsSync(absPath) || language === 'image') {
    return { content: '', totalLines: 0, isLargeFile: false };
  }
  const full = fs.readFileSync(absPath, 'utf-8');
  const lines = full.split('\n');
  const totalLines = lines.length;
  const isLargeFile = size > 250 * 1024 || totalLines > 600;
  return {
    content: isLargeFile ? lines.slice(0, 400).join('\n') : full,
    totalLines,
    isLargeFile,
  };
}

// ==========================================
// PROJECTS & WHOLE PROJECT ANALYSIS
// ==========================================
router.get('/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const projectRows = await db
      .select()
      .from(projects)
      .where(eq(projects.userUid, uid))
      .orderBy(desc(projects.updatedAt));

    const userFiles = await db
      .select()
      .from(files)
      .where(eq(files.userUid, uid))
      .orderBy(desc(files.updatedAt));

    const jobs = await db.select().from(indexingJobs).where(eq(indexingJobs.userUid, uid));
    const jobMap = new Map(jobs.map((j) => [j.fileId, j]));

    const enriched = projectRows.map((p) => ({
      ...p,
      files: userFiles
        .filter((f) => f.projectId === p.id)
        .map((f) => ({ ...f, indexingJob: jobMap.get(f.id) || null })),
    }));

    res.json({ projects: enriched });
  } catch (error) {
    console.error('[GET /api/projects]:', error);
    res.status(500).json({ error: 'Gagal memuat daftar project.' });
  }
});

router.post('/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { name, description = '' } = req.body || {};
    if (!String(name || '').trim()) {
      return res.status(400).json({ error: 'Nama project wajib diisi.' });
    }
    const [created] = await db
      .insert(projects)
      .values({
        userUid: uid,
        name: String(name).trim().slice(0, 100),
        description: String(description).trim().slice(0, 500),
      })
      .returning();

    res.status(201).json({ project: { ...created, files: [] } });
  } catch (error) {
    res.status(500).json({ error: 'Gagal membuat project.' });
  }
});

router.delete('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .delete(projects)
      .where(and(eq(projects.id, req.params.id), eq(projects.userUid, req.user!.uid)));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menghapus project.' });
  }
});

router.get('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, req.params.id), eq(projects.userUid, uid)))
      .limit(1);
    if (!proj) return res.status(404).json({ error: 'Project tidak ditemukan.' });

    const projFiles = await db.select().from(files).where(eq(files.projectId, proj.id));
    const symbols = await db.select().from(projectSymbols).where(eq(projectSymbols.projectId, proj.id));
    const jobs = await db.select().from(indexingJobs).where(eq(indexingJobs.userUid, uid));
    const jobMap = new Map(jobs.map((j) => [j.fileId, j]));

    res.json({
      project: proj,
      files: projFiles.map((f) => ({ ...f, indexingJob: jobMap.get(f.id) || null })),
      symbols,
    });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat detail project.' });
  }
});

router.post('/ai/analyze-project', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { projectId } = req.body || {};
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userUid, uid)))
      .limit(1);
    if (!proj) return res.status(404).json({ error: 'Project tidak ditemukan.' });

    const projFiles = await db.select().from(files).where(eq(files.projectId, proj.id));
    const symbols = await db.select().from(projectSymbols).where(eq(projectSymbols.projectId, proj.id));

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: 'AI belum dikonfigurasi. Set GEMINI_API_KEY.' });
    }

    const fileListText = projFiles.map((f) => `- ${f.name} (${f.size} bytes)`).join('\n') || 'Belum ada file.';
    const symbolListText = symbols
      .slice(0, 120)
      .map((s) => `${s.fileName}:${s.line} -> ${s.symbolType} ${s.symbolName}`)
      .join('\n');

    const response = await ai.models.generateContent({
      model: DEFAULT_CHAT_MODEL,
      contents: `Analisis arsitektur project Roblox Luau "${proj.name}" secara jujur berdasarkan daftar file dan simbol fungsi yang terindeks berikut (jangan klaim membaca isi baris yang tidak tercantum):
      
Daftar File:
${fileListText}

Daftar Simbol & Fungsi Terindeks:
${symbolListText || 'Belum ada fungsi yang terindeks.'}

Berikan ringkasan arsitektur, potensi ketergantungan antar-script, dan rekomendasi perbaikan terstruktur dalam Bahasa Indonesia.`,
    });

    const summaryText = response.text || 'Tidak ada ringkasan yang dihasilkan.';
    await db
      .update(projects)
      .set({ summary: summaryText, updatedAt: new Date() })
      .where(eq(projects.id, proj.id));

    res.json({ summary: summaryText, filesCount: projFiles.length, symbolsCount: symbols.length });
  } catch (error: any) {
    console.error('[POST /api/ai/analyze-project]:', error);
    res.status(500).json({ error: error?.message || 'Gagal menganalisis project.' });
  }
});

// ==========================================
// REPOSITORIES & FOLDERS (GITHUB-STYLE VAULT)
// ==========================================
router.get('/repositories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const repos = await db
      .select()
      .from(repositories)
      .where(eq(repositories.ownerUid, uid))
      .orderBy(desc(repositories.updatedAt));

    const userFiles = await db.select().from(files).where(eq(files.userUid, uid));
    const allFolders = await db.select().from(folders);
    const allShares = await db.select().from(shareLinks);

    const enriched = repos.map((r) => ({
      ...r,
      files: userFiles.filter((f) => f.repositoryId === r.id),
      folders: allFolders.filter((fl) => fl.repositoryId === r.id),
      shareLinks: allShares.filter((sl) => sl.repositoryId === r.id),
    }));

    res.json({ repositories: enriched });
  } catch (error) {
    console.error('[GET /api/repositories]:', error);
    res.status(500).json({ error: 'Gagal memuat repository.' });
  }
});

router.post('/repositories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const username = req.dbUser?.username || 'developer';
    const { name, description = '', isPublic = false, category = 'Systems', tags = [] } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) return res.status(400).json({ error: 'Nama repository wajib diisi.' });

    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `repo-${Date.now()}`;

    const existing = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.ownerUid, uid), eq(repositories.slug, slug)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({ error: 'Anda sudah memiliki repository dengan nama ini.' });
    }

    const [created] = await db
      .insert(repositories)
      .values({
        ownerUid: uid,
        ownerUsername: username,
        name: cleanName.slice(0, 80),
        slug,
        description: String(description).slice(0, 500),
        category: String(category).slice(0, 40),
        tags: Array.isArray(tags) ? tags.slice(0, 6).map(String) : [],
        isPublic: Boolean(isPublic),
      })
      .returning();

    res.status(201).json({ repository: { ...created, files: [], folders: [], shareLinks: [] } });
  } catch (error) {
    console.error('[POST /api/repositories]:', error);
    res.status(500).json({ error: 'Gagal membuat repository.' });
  }
});

router.patch('/repositories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { name, description, isPublic, category } = req.body || {};
    const updates: Partial<typeof repositories.$inferInsert> = { updatedAt: new Date() };
    if (name !== undefined && String(name).trim()) {
      updates.name = String(name).trim().slice(0, 80);
    }
    if (description !== undefined) updates.description = String(description).slice(0, 500);
    if (typeof isPublic === 'boolean') updates.isPublic = isPublic;
    if (category !== undefined) updates.category = String(category).slice(0, 40);

    const [updated] = await db
      .update(repositories)
      .set(updates)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.ownerUid, uid)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Repository tidak ditemukan.' });
    res.json({ repository: updated });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memperbarui repository.' });
  }
});

router.delete('/repositories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .delete(repositories)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.ownerUid, req.user!.uid)));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menghapus repository.' });
  }
});

router.post('/repositories/:id/folders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.ownerUid, uid)))
      .limit(1);
    if (!repo) return res.status(404).json({ error: 'Repository tidak ditemukan.' });

    const name = String(req.body?.name || '').trim().replace(/[^a-zA-Z0-9._-]/g, '');
    if (!name) return res.status(400).json({ error: 'Nama folder tidak valid.' });

    const [folder] = await db
      .insert(folders)
      .values({
        repositoryId: repo.id,
        parentFolderId: req.body?.parentFolderId || null,
        name,
        path: name,
      })
      .returning();
    res.status(201).json({ folder });
  } catch (error) {
    res.status(500).json({ error: 'Gagal membuat folder.' });
  }
});

router.delete('/folders/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [folder] = await db.select().from(folders).where(eq(folders.id, req.params.id)).limit(1);
    if (!folder) return res.status(404).json({ error: 'Folder tidak ditemukan.' });

    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, folder.repositoryId), eq(repositories.ownerUid, req.user!.uid)))
      .limit(1);
    if (!repo) return res.status(403).json({ error: 'Akses ditolak.' });

    await db.delete(folders).where(eq(folders.id, folder.id));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menghapus folder.' });
  }
});

// ==========================================
// SHARING, STARS & FORKS
// ==========================================
router.post('/repositories/:id/share', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.ownerUid, uid)))
      .limit(1);
    if (!repo) return res.status(404).json({ error: 'Repository tidak ditemukan.' });

    const { permission = 'viewer', expiresInDays = 7 } = req.body || {};
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = expiresInDays ? new Date(Date.now() + Number(expiresInDays) * 86400000) : null;

    const [link] = await db
      .insert(shareLinks)
      .values({
        repositoryId: repo.id,
        token,
        permission: permission === 'collaborator' ? 'collaborator' : 'viewer',
        expiresAt,
      })
      .returning();

    res.status(201).json({ shareLink: link });
  } catch (error) {
    res.status(500).json({ error: 'Gagal membuat link berbagi.' });
  }
});

router.delete('/share-links/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [link] = await db.select().from(shareLinks).where(eq(shareLinks.id, req.params.id)).limit(1);
    if (!link) return res.status(404).json({ error: 'Link tidak ditemukan.' });

    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, link.repositoryId), eq(repositories.ownerUid, req.user!.uid)))
      .limit(1);
    if (!repo) return res.status(403).json({ error: 'Akses ditolak.' });

    await db.delete(shareLinks).where(eq(shareLinks.id, link.id));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal mencabut akses link.' });
  }
});

router.get('/shared/token/:token', async (req, res) => {
  try {
    const [link] = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.token, req.params.token))
      .limit(1);

    if (!link) return res.status(404).json({ error: 'Share link tidak valid atau sudah dicabut.' });
    if (link.expiresAt && new Date(link.expiresAt) < new Date()) {
      return res.status(410).json({ error: 'Share link sudah kedaluwarsa.' });
    }

    const [repo] = await db
      .select()
      .from(repositories)
      .where(eq(repositories.id, link.repositoryId))
      .limit(1);
    if (!repo) return res.status(404).json({ error: 'Repository tidak ditemukan.' });

    const repoFiles = await db.select().from(files).where(eq(files.repositoryId, repo.id));
    const filesWithContent = repoFiles.map((f) => {
      try {
        const abs = resolveSafeFilePath(f.storagePath);
        const preview = readGitHubFilePreview(abs, f.language, f.size);
        return { ...f, ...preview };
      } catch {
        return { ...f, content: '', totalLines: 0, isLargeFile: false };
      }
    });

    res.json({ repository: repo, permission: link.permission, files: filesWithContent });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat proyek yang dibagikan.' });
  }
});

router.post('/repositories/:id/star', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [repo] = await db.select().from(repositories).where(eq(repositories.id, req.params.id)).limit(1);
    if (!repo || (!repo.isPublic && repo.ownerUid !== uid)) {
      return res.status(404).json({ error: 'Repository tidak ditemukan.' });
    }

    const existing = await db
      .select()
      .from(stars)
      .where(and(eq(stars.repositoryId, repo.id), eq(stars.userUid, uid)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(stars).where(eq(stars.id, existing[0].id));
      await db
        .update(repositories)
        .set({ starsCount: sql`GREATEST(${repositories.starsCount} - 1, 0)` })
        .where(eq(repositories.id, repo.id));
      return res.json({ starred: false });
    } else {
      await db.insert(stars).values({ repositoryId: repo.id, userUid: uid });
      await db
        .update(repositories)
        .set({ starsCount: sql`${repositories.starsCount} + 1` })
        .where(eq(repositories.id, repo.id));
      return res.json({ starred: true });
    }
  } catch (error) {
    res.status(500).json({ error: 'Gagal memberi bintang.' });
  }
});

router.post('/repositories/:id/fork', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const username = req.dbUser?.username || 'developer';
    const [source] = await db.select().from(repositories).where(eq(repositories.id, req.params.id)).limit(1);
    if (!source || (!source.isPublic && source.ownerUid !== uid)) {
      return res.status(404).json({ error: 'Repository tidak dapat di-fork.' });
    }

    const slug = `${source.slug}-fork-${Date.now().toString().slice(-4)}`;
    const [forked] = await db
      .insert(repositories)
      .values({
        ownerUid: uid,
        ownerUsername: username,
        name: `${source.name} (Fork)`,
        slug,
        description: source.description,
        category: source.category,
        tags: source.tags,
        isPublic: false,
        isForked: true,
        parentId: source.id,
      })
      .returning();

    const sourceFiles = await db.select().from(files).where(eq(files.repositoryId, source.id));
    for (const sf of sourceFiles) {
      const srcAbs = resolveSafeFilePath(sf.storagePath);
      if (!fs.existsSync(srcAbs)) continue;
      const contentBuf = fs.readFileSync(srcAbs);
      const newRel = path.join(uid, `${Date.now()}_${sf.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
      const dstAbs = resolveSafeFilePath(newRel);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      fs.writeFileSync(dstAbs, contentBuf);

      const [newFile] = await db
        .insert(files)
        .values({
          userUid: uid,
          repositoryId: forked.id,
          name: sf.name,
          path: sf.path,
          language: sf.language,
          size: sf.size,
          storagePath: newRel,
          revision: 1,
        })
        .returning();

      if (sf.language !== 'image') {
        await db.insert(fileVersions).values({
          fileId: newFile.id,
          revision: 1,
          contentSnapshot: contentBuf.toString('utf-8'),
          authorUid: uid,
          authorName: username,
          commitMessage: `Forked from ${source.ownerUsername}/${source.slug}`,
        });
      }
    }

    await db
      .update(repositories)
      .set({ forksCount: sql`${repositories.forksCount} + 1` })
      .where(eq(repositories.id, source.id));

    res.status(201).json({ repository: forked });
  } catch (error) {
    console.error('[Fork Error]:', error);
    res.status(500).json({ error: 'Gagal melakukan fork repository.' });
  }
});

// ==========================================
// PUBLIC DISCOVERY & PUBLIC REPOSITORY VIEW
// ==========================================
router.get('/public/explore', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();

    const conditions: any[] = [eq(repositories.isPublic, true)];
    if (q) {
      conditions.push(
        or(
          ilike(repositories.name, `%${q}%`),
          ilike(repositories.ownerUsername, `%${q}%`),
          ilike(repositories.description, `%${q}%`)
        )
      );
    }
    if (category && category !== 'All') {
      conditions.push(eq(repositories.category, category));
    }

    const rows = await db
      .select()
      .from(repositories)
      .where(and(...conditions))
      .orderBy(desc(repositories.starsCount), desc(repositories.updatedAt))
      .limit(40);

    res.json({ repositories: rows });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat Explore.' });
  }
});

router.get('/public/repositories/:username/:slug', async (req, res) => {
  try {
    const [repo] = await db
      .select()
      .from(repositories)
      .where(
        and(
          eq(repositories.ownerUsername, req.params.username),
          eq(repositories.slug, req.params.slug),
          eq(repositories.isPublic, true)
        )
      )
      .limit(1);

    if (!repo) {
      return res.status(404).json({ error: 'Repository tidak ditemukan atau bersifat private.' });
    }

    const repoFiles = await db.select().from(files).where(eq(files.repositoryId, repo.id));
    const filesWithPreview = repoFiles.map((f) => {
      try {
        const abs = resolveSafeFilePath(f.storagePath);
        const preview = readGitHubFilePreview(abs, f.language, f.size);
        return { ...f, ...preview };
      } catch {
        return { ...f, content: '', totalLines: 0, isLargeFile: false };
      }
    });

    res.json({ repository: repo, files: filesWithPreview });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat repository publik.' });
  }
});

router.get('/public/files/:fileId', async (req, res) => {
  try {
    if (!isValidUuid(req.params.fileId)) return res.status(404).json({ error: 'File tidak ditemukan.' });
    const [file] = await db.select().from(files).where(eq(files.id, req.params.fileId)).limit(1);
    if (!file || !file.repositoryId) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, file.repositoryId), eq(repositories.isPublic, true)))
      .limit(1);
    if (!repo) return res.status(403).json({ error: 'Repository bersifat private.' });

    const abs = resolveSafeFilePath(file.storagePath);
    const fullContent = fs.existsSync(abs) && file.language !== 'image' ? fs.readFileSync(abs, 'utf-8') : '';
    const lines = fullContent ? fullContent.split('\n') : [];
    const totalLines = lines.length;
    const startLine = Math.max(1, Number(req.query.startLine || 1) || 1);
    const limit = Math.min(2000, Math.max(50, Number(req.query.limit || 400) || 400));
    const slice = lines.slice(startLine - 1, startLine - 1 + limit);
    const endLine = slice.length > 0 ? startLine + slice.length - 1 : 0;

    res.json({
      file,
      content: slice.join('\n'),
      totalLines,
      startLine,
      endLine,
      isLargeFile: file.size > 250 * 1024 || totalLines > 600,
      hasMore: endLine < totalLines,
    });
  } catch (error) {
    res.status(500).json({ error: 'Gagal membaca file publik.' });
  }
});

router.get('/public/raw/:fileId', async (req, res) => {
  try {
    if (!isValidUuid(req.params.fileId)) return res.status(404).send('File tidak ditemukan.');
    const [file] = await db.select().from(files).where(eq(files.id, req.params.fileId)).limit(1);
    if (!file || !file.repositoryId) return res.status(404).send('File tidak ditemukan.');

    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, file.repositoryId), eq(repositories.isPublic, true)))
      .limit(1);
    if (!repo) return res.status(403).send('Repository bersifat private.');

    const abs = resolveSafeFilePath(file.storagePath);
    if (!fs.existsSync(abs)) return res.status(404).send('File fisik tidak ditemukan.');

    const ext = path.extname(file.name).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : 'text/plain; charset=utf-8';
    res.setHeader('Content-Type', mime);
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`);
    }
    fs.createReadStream(abs).pipe(res);
  } catch (error) {
    res.status(500).send('Gagal membaca raw file.');
  }
});

router.get('/repositories/:id/zip', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(404).json({ error: 'Repository tidak ditemukan.' });
    const uid = req.user!.uid;
    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.ownerUid, uid)))
      .limit(1);
    if (!repo) return res.status(404).json({ error: 'Repository tidak ditemukan.' });

    const repoFiles = await db.select().from(files).where(eq(files.repositoryId, repo.id));
    res.attachment(`${repo.slug}.zip`);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error('[Private ZIP Archive Error]:', err);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    for (const f of repoFiles) {
      const abs = resolveSafeFilePath(f.storagePath);
      if (fs.existsSync(abs)) {
        archive.file(abs, { name: f.name });
      }
    }
    await archive.finalize();
  } catch (error) {
    res.status(500).json({ error: 'Gagal membuat arsip ZIP.' });
  }
});

router.get('/public/repositories/:id/zip', async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(404).json({ error: 'Repository tidak ditemukan atau private.' });
    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, req.params.id), eq(repositories.isPublic, true)))
      .limit(1);

    if (!repo) return res.status(404).json({ error: 'Repository tidak ditemukan atau private.' });

    const repoFiles = await db.select().from(files).where(eq(files.repositoryId, repo.id));
    res.attachment(`${repo.slug}.zip`);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error('[ZIP Archive Error]:', err);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    for (const f of repoFiles) {
      const abs = resolveSafeFilePath(f.storagePath);
      if (fs.existsSync(abs)) {
        archive.file(abs, { name: f.name });
      }
    }
    await archive.finalize();
  } catch (error) {
    res.status(500).json({ error: 'Gagal membuat arsip ZIP.' });
  }
});

export default router;
