import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { files, fileVersions, indexingJobs, repositories } from '../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { processIndexingJob } from '../services/ragService.ts';

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUuid = (v: string) => UUID_RE.test(v);

const STORAGE_BASE = path.resolve(process.cwd(), 'storage', 'files');
fs.mkdirSync(STORAGE_BASE, { recursive: true });

function resolveSafeFilePath(relPath: string): string {
  const resolved = path.resolve(STORAGE_BASE, relPath);
  if (!resolved.startsWith(STORAGE_BASE + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

const TEXT_EXT = ['.lua', '.luau', '.txt', '.md', '.json', '.js', '.ts', '.tsx', '.html', '.css', '.xml', '.csv'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_EXT = [...TEXT_EXT, ...IMAGE_EXT];

function detectLanguage(ext: string): string {
  switch (ext) {
    case '.lua':
    case '.luau':
      return 'lua';
    case '.md':
      return 'markdown';
    case '.json':
      return 'json';
    case '.js':
      return 'javascript';
    case '.ts':
    case '.tsx':
      return 'typescript';
    case '.html':
      return 'html';
    case '.css':
      return 'css';
    case '.xml':
      return 'xml';
    case '.csv':
      return 'csv';
    case '.jpg':
    case '.jpeg':
    case '.png':
    case '.webp':
      return 'image';
    default:
      return 'plaintext';
  }
}

function getMimeType(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.md':
      return 'text/markdown; charset=utf-8';
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    default:
      return 'text/plain; charset=utf-8';
  }
}

function validateFileContent(ext: string, buf: Buffer): boolean {
  if (ext === '.png') {
    return buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.webp') {
    return buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  }
  // Sample first 64KB for null bytes on text files so 50MB checks stay instant
  return !buf.subarray(0, 65536).includes(0x00);
}

router.post('/files/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File tidak ditemukan.' });

    const uid = req.user!.uid;
    const originalName = path.basename(req.file.originalname);
    const ext = path.extname(originalName).toLowerCase();

    if (!ALLOWED_EXT.includes(ext)) {
      return res.status(400).json({
        error: `Format file tidak didukung. Gunakan: ${ALLOWED_EXT.join(', ')}.`,
      });
    }
    if (!validateFileContent(ext, req.file.buffer)) {
      return res.status(400).json({ error: 'Isi file tidak sesuai dengan ekstensi yang dipilih.' });
    }

    const repositoryId = req.body.repositoryId || null;
    const projectId = req.body.projectId || null;
    const folderId = req.body.folderId || null;

    if (repositoryId) {
      const [repo] = await db
        .select()
        .from(repositories)
        .where(and(eq(repositories.id, repositoryId), eq(repositories.ownerUid, uid)))
        .limit(1);
      if (!repo) return res.status(403).json({ error: 'Anda tidak memiliki akses ke repository ini.' });
    }

    const safeName = `${Date.now()}_${originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const relPath = path.join(uid, safeName);
    const absPath = resolveSafeFilePath(relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, req.file.buffer);

    const language = detectLanguage(ext);

    let createdFile;
    try {
      const [inserted] = await db
        .insert(files)
        .values({
          userUid: uid,
          repositoryId,
          projectId,
          folderId,
          name: originalName,
          path: originalName,
          language,
          size: req.file.size,
          storagePath: relPath,
          revision: 1,
        })
        .returning();
      createdFile = inserted;
    } catch (dbErr) {
      if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
      throw dbErr;
    }

    if (TEXT_EXT.includes(ext)) {
      const textContent = req.file.buffer.toString('utf-8');
      const snapshotText =
        req.file.size <= 2 * 1024 * 1024
          ? textContent
          : `${textContent.slice(0, 50000)}\n\n-- [Snapshot dipotong untuk DB: ukuran penuh ${(req.file.size / (1024 * 1024)).toFixed(2)} MB tersimpan aman di disk]`;

      await db.insert(fileVersions).values({
        fileId: createdFile.id,
        revision: 1,
        contentSnapshot: snapshotText,
        authorUid: uid,
        authorName: req.dbUser?.username || 'developer',
        commitMessage: 'Initial upload',
      });

      await db.insert(indexingJobs).values({
        fileId: createdFile.id,
        userUid: uid,
        status: 'waiting',
      });

      setImmediate(() => {
        processIndexingJob(createdFile.id, createdFile.name, uid, projectId, textContent.slice(0, 200000));
      });
    }

    res.status(201).json({ file: createdFile });
  } catch (error: any) {
    console.error('[POST /api/files/upload]:', error);
    res.status(500).json({ error: error?.message || 'Gagal mengunggah file.' });
  }
});

router.post('/files/create', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { name, content = '-- Roblox Luau Script\n', repositoryId = null, projectId = null, folderId = null } = req.body || {};
    const cleanName = path.basename(String(name || '').trim());
    if (!cleanName) return res.status(400).json({ error: 'Nama file wajib diisi.' });

    if (repositoryId) {
      const [repo] = await db
        .select()
        .from(repositories)
        .where(and(eq(repositories.id, repositoryId), eq(repositories.ownerUid, uid)))
        .limit(1);
      if (!repo) return res.status(403).json({ error: 'Akses repository ditolak.' });
    }

    const buf = Buffer.from(String(content), 'utf-8');
    const safeName = `${Date.now()}_${cleanName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const relPath = path.join(uid, safeName);
    const absPath = resolveSafeFilePath(relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buf);

    const ext = path.extname(cleanName).toLowerCase();
    const language = detectLanguage(ext);

    const [created] = await db
      .insert(files)
      .values({
        userUid: uid,
        repositoryId,
        projectId,
        folderId,
        name: cleanName,
        path: cleanName,
        language,
        size: buf.length,
        storagePath: relPath,
        revision: 1,
      })
      .returning();

    await db.insert(fileVersions).values({
      fileId: created.id,
      revision: 1,
      contentSnapshot: String(content),
      authorUid: uid,
      authorName: req.dbUser?.username || 'developer',
      commitMessage: 'Create file',
    });

    res.status(201).json({ file: created });
  } catch (error) {
    console.error('[POST /api/files/create]:', error);
    res.status(500).json({ error: 'Gagal membuat file baru.' });
  }
});

router.get('/files/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(404).json({ error: 'File tidak ditemukan.' });
    const uid = req.user!.uid;
    const [file] = await db.select().from(files).where(eq(files.id, req.params.id)).limit(1);
    if (!file) return res.status(404).json({ error: 'File tidak ditemukan.' });

    let allowed = file.userUid === uid;
    if (!allowed && file.repositoryId) {
      const [repo] = await db
        .select()
        .from(repositories)
        .where(eq(repositories.id, file.repositoryId))
        .limit(1);
      if (repo?.isPublic) allowed = true;
    }

    if (!allowed) return res.status(403).json({ error: 'Akses file ditolak.' });

    const absPath = resolveSafeFilePath(file.storagePath);
    const [job] = await db.select().from(indexingJobs).where(eq(indexingJobs.fileId, file.id)).limit(1);

    if (file.language === 'image') {
      return res.json({
        file,
        content: '',
        isImage: true,
        totalLines: 0,
        startLine: 1,
        endLine: 0,
        isLargeFile: false,
        hasMore: false,
        indexingJob: job || null,
      });
    }

    const fullContent = fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf-8') : '';
    const lines = fullContent.split('\n');
    const totalLines = lines.length;
    const requestedStart = Math.max(1, Number(req.query.startLine || 1) || 1);
    const hasExplicitPagination = req.query.startLine !== undefined || req.query.limit !== undefined;
    const isLargeFile = file.size > 250 * 1024 || totalLines > 800;
    const pageLimit = Math.min(2000, Math.max(50, Number(req.query.limit || (isLargeFile ? 400 : totalLines)) || 400));

    let content = fullContent;
    let startLine = 1;
    let endLine = totalLines;

    if (hasExplicitPagination || isLargeFile) {
      startLine = Math.min(requestedStart, Math.max(1, totalLines));
      const slice = lines.slice(startLine - 1, startLine - 1 + pageLimit);
      endLine = startLine + slice.length - 1;
      content = slice.join('\n');
    }

    res.json({
      file,
      content,
      isImage: false,
      totalLines,
      startLine,
      endLine,
      isLargeFile,
      hasMore: endLine < totalLines,
      indexingJob: job || null,
    });
  } catch (error) {
    console.error('[GET /api/files/:id]:', error);
    res.status(500).json({ error: 'Gagal membaca file.' });
  }
});

router.get('/files/:id/raw', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(404).send('File tidak ditemukan.');
    const uid = req.user!.uid;
    const [file] = await db.select().from(files).where(eq(files.id, req.params.id)).limit(1);
    if (!file) return res.status(404).send('File tidak ditemukan.');

    let allowed = file.userUid === uid;
    if (!allowed && file.repositoryId) {
      const [repo] = await db
        .select()
        .from(repositories)
        .where(eq(repositories.id, file.repositoryId))
        .limit(1);
      if (repo?.isPublic) allowed = true;
    }
    if (!allowed) return res.status(403).send('Akses file ditolak.');

    const absPath = resolveSafeFilePath(file.storagePath);
    if (!fs.existsSync(absPath)) return res.status(404).send('Berkas fisik tidak ditemukan.');

    const ext = path.extname(file.name).toLowerCase();
    res.setHeader('Content-Type', getMimeType(ext));
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`);
    }
    fs.createReadStream(absPath).pipe(res);
  } catch (error) {
    console.error('[GET /api/files/:id/raw]:', error);
    res.status(500).send('Gagal membaca raw file.');
  }
});

router.put('/files/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { content, expectedRevision, commitMessage = 'Update file' } = req.body || {};

    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, req.params.id), eq(files.userUid, uid)))
      .limit(1);

    if (!file) return res.status(404).json({ error: 'File tidak ditemukan.' });
    if (expectedRevision !== undefined && file.revision !== Number(expectedRevision)) {
      return res.status(409).json({
        error: 'Konflik revisi: file telah diperbarui di sesi lain. Muat ulang versi terbaru.',
      });
    }

    const textStr = String(content ?? '');
    const buf = Buffer.from(textStr, 'utf-8');
    const absPath = resolveSafeFilePath(file.storagePath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buf);

    const snapshotText =
      buf.length <= 2 * 1024 * 1024
        ? textStr
        : `${textStr.slice(0, 50000)}\n\n-- [Snapshot dipotong untuk DB: ukuran penuh ${(buf.length / (1024 * 1024)).toFixed(2)} MB tersimpan aman di disk]`;

    const nextRevision = file.revision + 1;
    await db.insert(fileVersions).values({
      fileId: file.id,
      revision: nextRevision,
      contentSnapshot: snapshotText,
      authorUid: uid,
      authorName: req.dbUser?.username || 'developer',
      commitMessage: String(commitMessage).trim().slice(0, 200) || 'Update file',
    });

    const [updated] = await db
      .update(files)
      .set({ revision: nextRevision, size: buf.length, updatedAt: new Date() })
      .where(eq(files.id, file.id))
      .returning();

    if (file.projectId) {
      setImmediate(() => {
        processIndexingJob(file.id, file.name, uid, file.projectId, textStr.slice(0, 200000));
      });
    }

    res.json({ file: updated });
  } catch (error) {
    console.error('[PUT /api/files/:id]:', error);
    res.status(500).json({ error: 'Gagal menyimpan file.' });
  }
});

router.delete('/files/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, req.params.id), eq(files.userUid, uid)))
      .limit(1);
    if (!file) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const absPath = resolveSafeFilePath(file.storagePath);
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);

    await db.delete(files).where(eq(files.id, file.id));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menghapus file.' });
  }
});

router.get('/files/:id/versions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [file] = await db.select().from(files).where(eq(files.id, req.params.id)).limit(1);
    if (!file || file.userUid !== uid) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const versions = await db
      .select()
      .from(fileVersions)
      .where(eq(fileVersions.fileId, file.id))
      .orderBy(desc(fileVersions.revision));

    res.json({ versions });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat riwayat versi.' });
  }
});

router.post('/files/:id/restore', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { versionId } = req.body || {};
    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, req.params.id), eq(files.userUid, uid)))
      .limit(1);
    if (!file) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const [version] = await db
      .select()
      .from(fileVersions)
      .where(and(eq(fileVersions.id, versionId), eq(fileVersions.fileId, file.id)))
      .limit(1);
    if (!version) return res.status(404).json({ error: 'Versi tidak ditemukan.' });

    const buf = Buffer.from(version.contentSnapshot, 'utf-8');
    const absPath = resolveSafeFilePath(file.storagePath);
    fs.writeFileSync(absPath, buf);

    const nextRev = file.revision + 1;
    await db.insert(fileVersions).values({
      fileId: file.id,
      revision: nextRev,
      contentSnapshot: version.contentSnapshot,
      authorUid: uid,
      authorName: req.dbUser?.username || 'developer',
      commitMessage: `Restore ke revisi v${version.revision}`,
    });

    const [updated] = await db
      .update(files)
      .set({ revision: nextRev, size: buf.length, updatedAt: new Date() })
      .where(eq(files.id, file.id))
      .returning();

    res.json({ file: updated, content: version.contentSnapshot });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memulihkan versi.' });
  }
});

router.post('/files/:id/index', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, req.params.id), eq(files.userUid, uid)))
      .limit(1);
    if (!file) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const absPath = resolveSafeFilePath(file.storagePath);
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: 'Berkas fisik tidak ditemukan.' });

    const text = fs.readFileSync(absPath, 'utf-8');
    await db
      .insert(indexingJobs)
      .values({ fileId: file.id, userUid: uid, status: 'waiting' })
      .onConflictDoUpdate({
        target: indexingJobs.fileId,
        set: { status: 'waiting', errorMessage: null, updatedAt: new Date() },
      });

    setImmediate(() => {
      processIndexingJob(file.id, file.name, uid, file.projectId, text.slice(0, 200000));
    });

    res.json({ message: 'Re-indexing dimulai.' });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memulai ulang indexing.' });
  }
});

export default router;
