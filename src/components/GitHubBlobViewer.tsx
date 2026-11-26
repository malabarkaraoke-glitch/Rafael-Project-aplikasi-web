import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  History,
  Image as ImageIcon,
} from 'lucide-react';

export interface GitHubBlobViewerProps {
  fileName: string;
  repoPath?: string;
  language: string;
  size: number;
  revision: number;
  content: string;
  totalLines: number;
  startLine: number;
  endLine: number;
  isLargeFile: boolean;
  isImage?: boolean;
  imageUrl?: string;
  loading?: boolean;
  onPageChange?: (nextStartLine: number) => void;
  onOpenRaw?: () => void;
  onDownload?: () => void;
  onOpenEditor?: () => void;
  onOpenVersions?: () => void;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

export default function GitHubBlobViewer({
  fileName,
  repoPath,
  language,
  size,
  revision,
  content,
  totalLines,
  startLine,
  endLine,
  isLargeFile,
  isImage = false,
  imageUrl,
  loading = false,
  onPageChange,
  onOpenRaw,
  onDownload,
  onOpenEditor,
  onOpenVersions,
}: GitHubBlobViewerProps) {
  const [copied, setCopied] = useState(false);
  const pageSize = 400;
  const lines = content ? content.split('\n') : [];

  const handleCopy = async () => {
    if (!content) return;
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-[#30363d] bg-white dark:bg-[#0d1117] overflow-hidden shadow-sm">
      {/* GitHub-style Blob Header */}
      <div className="px-4 py-2.5 bg-neutral-100 dark:bg-[#161b22] border-b border-neutral-200 dark:border-[#30363d] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {isImage ? (
            <ImageIcon className="w-4 h-4 text-cyan-500 shrink-0" />
          ) : (
            <FileCode2 className="w-4 h-4 text-cyan-500 shrink-0" />
          )}
          <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 truncate">
            {repoPath ? `${repoPath} / ${fileName}` : fileName}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-neutral-200/70 dark:bg-[#21262d] text-neutral-600 dark:text-neutral-300 font-mono text-[11px] shrink-0">
            v{revision}
          </span>
          <span className="text-neutral-500 dark:text-neutral-400 font-mono tabular-nums hidden sm:inline shrink-0">
            {isImage
              ? formatFileSize(size)
              : `${totalLines.toLocaleString('id-ID')} baris · ${formatFileSize(size)} · ${language}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isImage && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-300 dark:border-[#30363d] bg-white dark:bg-[#21262d] hover:bg-neutral-50 dark:hover:bg-[#30363d] text-neutral-700 dark:text-neutral-200 transition"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Disalin' : 'Copy'}</span>
            </button>
          )}
          {onOpenRaw && (
            <button
              type="button"
              onClick={onOpenRaw}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-300 dark:border-[#30363d] bg-white dark:bg-[#21262d] hover:bg-neutral-50 dark:hover:bg-[#30363d] text-neutral-700 dark:text-neutral-200 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Raw</span>
            </button>
          )}
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-300 dark:border-[#30363d] bg-white dark:bg-[#21262d] hover:bg-neutral-50 dark:hover:bg-[#30363d] text-neutral-700 dark:text-neutral-200 transition"
            >
              <Download className="w-3.5 h-3.5 text-cyan-500" />
              <span>Unduh</span>
            </button>
          )}
          {onOpenEditor && !isImage && (
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white transition"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          )}
          {onOpenVersions && (
            <button
              type="button"
              onClick={onOpenVersions}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-300 dark:border-[#30363d] bg-white dark:bg-[#21262d] hover:bg-neutral-50 dark:hover:bg-[#30363d] text-neutral-700 dark:text-neutral-200 transition"
            >
              <History className="w-3.5 h-3.5" />
              <span>Riwayat</span>
            </button>
          )}
        </div>
      </div>

      {/* Large File Notice & Pagination Bar */}
      {isLargeFile && !isImage && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300">
          <span>
            File berukuran besar ({formatFileSize(size)}) — menampilkan baris{' '}
            <strong className="font-mono">{startLine}–{endLine}</strong> dari{' '}
            <strong className="font-mono">{totalLines.toLocaleString('id-ID')}</strong> baris agar tetap cepat.
          </span>
          {onPageChange && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loading || startLine <= 1}
                onClick={() => onPageChange(Math.max(1, startLine - pageSize))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/80 dark:bg-[#21262d] border border-amber-500/30 disabled:opacity-40 text-neutral-800 dark:text-neutral-100"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Sebelumnya
              </button>
              <button
                type="button"
                disabled={loading || endLine >= totalLines}
                onClick={() => onPageChange(endLine + 1)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/80 dark:bg-[#21262d] border border-amber-500/30 disabled:opacity-40 text-neutral-800 dark:text-neutral-100"
              >
                Berikutnya <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="p-8 text-center text-xs text-neutral-500 font-mono">
          Memuat isi file...
        </div>
      ) : isImage ? (
        <div className="p-6 flex items-center justify-center bg-neutral-50 dark:bg-[#0d1117]">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={fileName}
              className="max-w-full max-h-[520px] rounded-lg border border-neutral-200 dark:border-[#30363d] object-contain"
            />
          ) : (
            <div className="text-xs text-neutral-500">Pratinjau gambar tidak tersedia.</div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto font-mono text-xs leading-5">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr
                  key={idx}
                  className="hover:bg-neutral-100/70 dark:hover:bg-[#161b22]/80"
                >
                  <td className="w-12 px-3 py-0.5 text-right select-none text-neutral-400 dark:text-neutral-500 border-r border-neutral-200 dark:border-[#21262d] tabular-nums align-top">
                    {startLine + idx}
                  </td>
                  <td className="px-4 py-0.5 whitespace-pre text-neutral-800 dark:text-neutral-200">
                    {line || ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
