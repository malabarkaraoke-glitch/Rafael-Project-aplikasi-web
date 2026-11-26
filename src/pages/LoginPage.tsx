import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Code2, LogIn } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import PWAInstallButton from '../components/PWAInstallButton';

export default function LoginPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Gagal masuk dengan Google. Pastikan pop-up diizinkan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-[#0a0a0a] px-4 py-8">
      <div className="w-full max-w-md p-8 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
            <Code2 className="w-6 h-6 text-cyan-500" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-white tracking-tight">
              NexCode Studio
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              AI Roblox Luau Developer &amp; Cloud Workspace
            </p>
          </div>
        </div>

        <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Masuk untuk mengakses asisten AI Roblox Luau, penyimpanan script bergaya GitHub, Monaco Editor, dan RAG analisis project.
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={submitting || loading}
          className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium transition min-h-[44px]"
        >
          <LogIn className="w-4 h-4" />
          <span>{submitting ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
        </button>

        <div className="pt-2 border-t border-neutral-200 dark:border-white/10">
          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
}
