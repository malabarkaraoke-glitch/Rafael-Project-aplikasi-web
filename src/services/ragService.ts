import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { indexingJobs, projectSymbols, scriptChunks } from '../db/schema.ts';
import { EMBEDDING_MODEL, getGeminiClient } from './geminiClient.ts';

export interface CodeChunk {
  chunkIndex: number;
  content: string;
  startLine: number;
  endLine: number;
}

export function chunkLuaCode(text: string, maxChars = 1000, overlapLines = 3): CodeChunk[] {
  const lines = text.split('\n');
  const chunks: CodeChunk[] = [];
  let currentLines: string[] = [];
  let startLine = 1;
  let charCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    currentLines.push(line);
    charCount += line.length + 1;

    if (charCount >= maxChars || i === lines.length - 1) {
      chunks.push({
        chunkIndex: chunks.length,
        content: currentLines.join('\n'),
        startLine,
        endLine: i + 1,
      });

      if (i < lines.length - 1) {
        const overlapStart = Math.max(0, currentLines.length - overlapLines);
        currentLines = currentLines.slice(overlapStart);
        startLine = i + 2 - currentLines.length;
        charCount = currentLines.join('\n').length;
      }
    }
  }
  return chunks;
}

export function extractLuaSymbols(text: string) {
  const symbols: Array<{ symbolName: string; symbolType: string; line: number }> = [];
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    const fnMatch = line.match(/^\s*(local\s+)?function\s+([a-zA-Z0-9_.:]+)/);
    if (fnMatch) {
      symbols.push({
        symbolName: fnMatch[2],
        symbolType: fnMatch[1] ? 'local_function' : 'function',
        line: idx + 1,
      });
      return;
    }
    const moduleReturn = line.match(/^\s*local\s+([A-Z][a-zA-Z0-9_]*)\s*=\s*\{\}/);
    if (moduleReturn) {
      symbols.push({
        symbolName: moduleReturn[1],
        symbolType: 'module_table',
        line: idx + 1,
      });
    }
  });
  return symbols;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function processIndexingJob(
  fileId: string,
  fileName: string,
  userUid: string,
  projectId: string | null,
  content: string
) {
  const ai = getGeminiClient();
  if (!ai) {
    await db
      .update(indexingJobs)
      .set({ status: 'failed', errorMessage: 'GEMINI_API_KEY belum dikonfigurasi.', updatedAt: new Date() })
      .where(eq(indexingJobs.fileId, fileId));
    return;
  }

  try {
    await db
      .update(indexingJobs)
      .set({ status: 'processing', errorMessage: null, updatedAt: new Date() })
      .where(eq(indexingJobs.fileId, fileId));

    const chunks = chunkLuaCode(content).slice(0, 40);
    const symbols = extractLuaSymbols(content);

    await db.delete(scriptChunks).where(eq(scriptChunks.fileId, fileId));
    if (projectId) {
      await db.delete(projectSymbols).where(eq(projectSymbols.fileId, fileId));
      if (symbols.length > 0) {
        await db.insert(projectSymbols).values(
          symbols.map((s) => ({
            projectId,
            fileId,
            fileName,
            symbolName: s.symbolName,
            symbolType: s.symbolType,
            line: s.line,
          }))
        );
      }
    }

    await db
      .update(indexingJobs)
      .set({ status: 'indexing', updatedAt: new Date() })
      .where(eq(indexingJobs.fileId, fileId));

    for (const chunk of chunks) {
      const embRes = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: chunk.content,
      });
      const vector = embRes?.embeddings?.[0]?.values;
      if (!vector || vector.length === 0) {
        throw new Error('Gagal menghasilkan vektor embedding dari Gemini.');
      }

      await db.insert(scriptChunks).values({
        fileId,
        fileName,
        projectId,
        userUid,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        embedding: vector,
      });
    }

    await db
      .update(indexingJobs)
      .set({ status: 'completed', errorMessage: null, updatedAt: new Date() })
      .where(eq(indexingJobs.fileId, fileId));
  } catch (err: any) {
    console.error('[RAG Indexing Error]:', err?.message || err);
    await db
      .update(indexingJobs)
      .set({
        status: 'failed',
        errorMessage: err?.message || 'Gagal melakukan indexing file.',
        updatedAt: new Date(),
      })
      .where(eq(indexingJobs.fileId, fileId));
  }
}

export async function searchRagContext(
  userUid: string,
  queryText: string,
  projectId: string | null = null,
  topK = 5
) {
  const ai = getGeminiClient();
  if (!ai) return [];

  const conditions = [eq(scriptChunks.userUid, userUid)];
  if (projectId) {
    conditions.push(eq(scriptChunks.projectId, projectId));
  }

  const candidates = await db
    .select({
      id: scriptChunks.id,
      fileId: scriptChunks.fileId,
      fileName: scriptChunks.fileName,
      chunkIndex: scriptChunks.chunkIndex,
      content: scriptChunks.content,
      startLine: scriptChunks.startLine,
      endLine: scriptChunks.endLine,
      embedding: scriptChunks.embedding,
    })
    .from(scriptChunks)
    .where(and(...conditions));

  if (candidates.length === 0) return [];

  const embRes = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: queryText,
  });
  const queryVec = embRes?.embeddings?.[0]?.values;
  if (!queryVec) return [];

  const scored = candidates
    .map((c) => ({
      ...c,
      similarity: cosineSimilarity(queryVec, c.embedding || []),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);

  return scored.map(({ embedding: _emb, ...rest }) => rest);
}
