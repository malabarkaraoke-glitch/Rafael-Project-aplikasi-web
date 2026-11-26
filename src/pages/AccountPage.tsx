import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CreditCard, LogOut, User, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import PWAInstallButton from '../components/PWAInstallButton';

export default function AccountPage() {
  const navigate = useNavigate();
  const { user, profile, quota, signOut, getToken, refreshProfile } = useAuth();
  const [username, setUsername] = useState(profile?.username || '');
  const [statusMsg, setStatusMsg] = useState('');

  const handleUpdateUsername = async () => {
    const token = await getToken();
    if (!token || !username.trim()) return;
    const res = await fetch('/api/auth/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ username }),
    });
    const d = await res.json();
    if (res.ok) {
      await refreshProfile();
      setStatusMsg('Username diperbarui.');
    } else {
      setStatusMsg(d.error || 'Gagal memperbarui username.');
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-semibold">Account</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="max-w-xl w-full mx-auto p-4 space-y-5">
        <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex items-center gap-4">
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.username}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-neutral-200 dark:border-white/10 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
              <User className="w-6 h-6 text-cyan-500" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-semibold truncate">{profile?.username || 'Developer'}</div>
            <div className="text-xs text-neutral-500 truncate">{user?.email}</div>
            <div className="text-xs text-cyan-600 dark:text-cyan-400 mt-1 font-mono capitalize">
              Role: {profile?.role || 'user'} · Plan: {profile?.plan || 'free'}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3">
          <div className="text-xs font-medium text-neutral-500">Ubah Username Publik (untuk URL /r/username)</div>
          <div className="flex gap-2">
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none"
            />
            <button
              type="button"
              onClick={handleUpdateUsername}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Simpan
            </button>
          </div>
          {statusMsg && <div className="text-xs text-cyan-500">{statusMsg}</div>}
        </div>

        {quota && (
          <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">
                {quota.isUnlimited || profile?.role === 'owner' ? 'Akses Owner (Tanpa Batas)' : 'Kuota AI Anda'}
              </span>
              {!(quota.isUnlimited || profile?.role === 'owner') && (
                <button
                  type="button"
                  onClick={() => navigate('/billing')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
                >
                  <CreditCard className="w-3.5 h-3.5" /> Upgrade / Billing
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="p-3 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10">
                <div className="text-neutral-500">Request Hari Ini</div>
                <div className="text-base font-semibold mt-0.5">
                  {quota.isUnlimited || profile?.role === 'owner'
                    ? `${quota.dailyRequestsUsed} / ∞`
                    : `${quota.dailyRequestsUsed} / ${quota.dailyRequestLimit}`}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10">
                <div className="text-neutral-500">Token Hari Ini</div>
                <div className="text-base font-semibold mt-0.5">
                  {quota.isUnlimited || profile?.role === 'owner'
                    ? `${quota.dailyTokensUsed.toLocaleString('id-ID')} / ∞`
                    : `${quota.dailyTokensUsed.toLocaleString('id-ID')} / ${quota.dailyTokenLimit.toLocaleString('id-ID')}`}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-2">
          <div className="text-sm font-medium">Aplikasi Perangkat (PWA)</div>
          <p className="text-xs text-neutral-500">
            Pasang NexCode Studio ke layar utama agar dapat diakses cepat seperti aplikasi native.
          </p>
          <div className="pt-1">
            <PWAInstallButton />
          </div>
        </div>

        <button
          type="button"
          onClick={signOut}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 text-sm font-medium"
        >
          <LogOut className="w-4 h-4" /> Keluar (Logout)
        </button>
      </div>
    </div>
  );
}
