import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  X,
  BarChart3,
  Users,
  Shield,
  CreditCard,
  Wallet,
  Ticket,
  Settings,
  FileText,
  Cpu,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';

type TabKey =
  | 'overview'
  | 'users'
  | 'payments'
  | 'payment_settings'
  | 'plans'
  | 'coupons'
  | 'global'
  | 'logs';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const { getToken, profile } = useAuth();
  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [plans, setPlans] = useState<any[]>([]);
  const [paySettings, setPaySettings] = useState<any>(null);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [globalCfg, setGlobalCfg] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [newCoupon, setNewCoupon] = useState({ code: '', discountType: 'percent', discountValue: 20 });
  const [feedback, setFeedback] = useState('');
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');

  const loadAll = async () => {
    const token = await getToken();
    if (!token) return;
    const headers = { Authorization: `Bearer ${token}` };

    const [oR, uR, plR, psR, cR, gR, lR] = await Promise.all([
      fetch('/api/admin/overview', { headers }),
      fetch('/api/admin/users', { headers }),
      fetch('/api/admin/plans', { headers }),
      fetch('/api/admin/payment-settings', { headers }),
      fetch('/api/admin/coupons', { headers }),
      fetch('/api/admin/global-settings', { headers }),
      fetch('/api/admin/logs', { headers }),
    ]);

    if (oR.ok) setOverview(await oR.json());
    if (uR.ok) setUsers((await uR.json()).users || []);
    if (plR.ok) setPlans((await plR.json()).plans || []);
    if (psR.ok) setPaySettings((await psR.json()).paymentSettings);
    if (cR.ok) setCoupons((await cR.json()).coupons || []);
    if (gR.ok) setGlobalCfg((await gR.json()).globalSettings);
    if (lR.ok) setLogs((await lR.json()).logs || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (profile && !['owner', 'admin'].includes(profile.role)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-[#0a0a0a] p-4 space-y-3">
        <p className="text-sm text-red-500">Akses ditolak. Halaman ini khusus Owner / Admin.</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs"
        >
          Kembali ke Chat
        </button>
      </div>
    );
  }

  const verifyPayment = async (transactionId: string, decision: 'paid' | 'rejected') => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/billing/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ transactionId, decision }),
    });
    if (res.ok) {
      setFeedback(`Transaksi ditandai sebagai ${decision}.`);
      loadAll();
    }
  };

  const viewProof = async (txId: string) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/billing/proof/${txId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const blob = await res.blob();
      setProofPreviewUrl(URL.createObjectURL(blob));
    }
  };

  const updateUserRolePlan = async (uid: string, role: string, plan: string) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/admin/users/${uid}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role, plan }),
    });
    if (res.ok) {
      setFeedback('Role/Plan user diperbarui.');
      loadAll();
    }
  };

  const savePaySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/admin/payment-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(paySettings),
    });
    if (res.ok) setFeedback('Pengaturan DANA/GoPay disimpan.');
  };

  const savePlan = async (p: any) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/admin/plans/${p.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(p),
    });
    if (res.ok) setFeedback(`Paket ${p.name} disimpan.`);
  };

  const createCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newCoupon),
    });
    if (res.ok) {
      setNewCoupon({ code: '', discountType: 'percent', discountValue: 20 });
      loadAll();
    }
  };

  const saveGlobalCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/admin/global-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(globalCfg),
    });
    if (res.ok) setFeedback('Pengaturan global & kuota disimpan.');
  };

  const navItems: Array<{ key: TabKey; label: string; icon: any }> = [
    { key: 'overview', label: 'Overview & Revenue', icon: BarChart3 },
    { key: 'payments', label: 'Payment Verification', icon: CreditCard },
    { key: 'payment_settings', label: 'DANA & GoPay', icon: Wallet },
    { key: 'users', label: 'Users & Admins', icon: Users },
    { key: 'plans', label: 'Plans & Models', icon: Cpu },
    { key: 'coupons', label: 'Coupons', icon: Ticket },
    { key: 'global', label: 'Global Quota & Broadcast', icon: Settings },
    { key: 'logs', label: 'System & Security Logs', icon: FileText },
  ];

  const filteredUsers = users.filter(
    (u) =>
      u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-500" /> Owner &amp; Admin Console
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto p-4 grid gap-6 lg:grid-cols-[240px_1fr]">
        {/* Admin Sidebar */}
        <aside className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition ${
                  tab === item.key
                    ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Panel */}
        <div className="space-y-6 min-w-0">
          {feedback && (
            <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-600 dark:text-cyan-300 flex justify-between">
              <span>{feedback}</span>
              <button type="button" onClick={() => setFeedback('')} className="underline">
                Tutup
              </button>
            </div>
          )}

          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 font-mono tabular-nums">
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10">
                  <div className="text-xs font-sans text-neutral-500">Total Users (Pro / Ultra)</div>
                  <div className="text-2xl font-bold mt-1">
                    {overview.stats.totalUsers}{' '}
                    <span className="text-xs font-normal text-cyan-500">
                      ({overview.stats.proUsers}P / {overview.stats.ultraUsers}U)
                    </span>
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10">
                  <div className="text-xs font-sans text-neutral-500">Pendapatan Kotor</div>
                  <div className="text-2xl font-bold text-emerald-500 mt-1">
                    Rp {overview.stats.totalRevenueIdr.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10">
                  <div className="text-xs font-sans text-neutral-500">Estimasi Biaya Gemini API</div>
                  <div className="text-2xl font-bold text-amber-500 mt-1">
                    Rp {overview.stats.totalAiCostIdr.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10">
                  <div className="text-xs font-sans text-neutral-500">Estimasi Profit Bersih</div>
                  <div className="text-2xl font-bold text-cyan-500 mt-1">
                    Rp {overview.stats.netProfitIdr.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3">
                <h3 className="text-sm font-semibold">Aktivitas 7 Hari Terakhir (Pendapatan &amp; Token)</h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={overview.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="revenue" name="Revenue (Rp)" stroke="#10b981" fill="#10b98133" />
                      <Area type="monotone" dataKey="tokens" name="AI Tokens" stroke="#06b6d4" fill="#06b6d433" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {tab === 'payments' && overview && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold">
                Transaksi Pending ({overview.pendingTransactions.length})
              </h2>
              {overview.pendingTransactions.length === 0 ? (
                <div className="p-6 rounded-xl border border-neutral-200 dark:border-white/10 text-xs text-neutral-500">
                  Tidak ada transaksi pending yang perlu diverifikasi.
                </div>
              ) : (
                overview.pendingTransactions.map((tx: any) => (
                  <div
                    key={tx.id}
                    className="p-4 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold">
                        {tx.username} ({tx.email})
                      </div>
                      <div className="text-neutral-500 font-mono tabular-nums mt-0.5 uppercase">
                        {tx.planId} · {tx.method} · Rp {tx.amount.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {tx.proofPath && (
                        <button
                          type="button"
                          onClick={() => viewProof(tx.id)}
                          className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-white/10 hover:bg-neutral-100 dark:hover:bg-white/10"
                        >
                          Lihat Bukti
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => verifyPayment(tx.id, 'paid')}
                        className="p-2 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                        title="Setujui (Paid)"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyPayment(tx.id, 'rejected')}
                        className="p-2 rounded-lg bg-red-500/15 text-red-500 hover:bg-red-500/25"
                        title="Tolak"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'payment_settings' && paySettings && (
            <form
              onSubmit={savePaySettings}
              className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-4 max-w-xl"
            >
              <h2 className="text-sm font-semibold">Pengaturan Nomor Penerima DANA &amp; GoPay</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={paySettings.danaNumber}
                  onChange={(e) => setPaySettings({ ...paySettings, danaNumber: e.target.value })}
                  placeholder="Nomor DANA"
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
                />
                <input
                  value={paySettings.danaName}
                  onChange={(e) => setPaySettings({ ...paySettings, danaName: e.target.value })}
                  placeholder="Nama Penerima DANA"
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={paySettings.isDanaActive}
                  onChange={(e) => setPaySettings({ ...paySettings, isDanaActive: e.target.checked })}
                />
                Aktifkan Pembayaran DANA
              </label>

              <div className="grid gap-3 sm:grid-cols-2 pt-2">
                <input
                  value={paySettings.gopayNumber}
                  onChange={(e) => setPaySettings({ ...paySettings, gopayNumber: e.target.value })}
                  placeholder="Nomor GoPay"
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
                />
                <input
                  value={paySettings.gopayName}
                  onChange={(e) => setPaySettings({ ...paySettings, gopayName: e.target.value })}
                  placeholder="Nama Penerima GoPay"
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={paySettings.isGopayActive}
                  onChange={(e) => setPaySettings({ ...paySettings, isGopayActive: e.target.checked })}
                />
                Aktifkan Pembayaran GoPay
              </label>

              <textarea
                rows={3}
                value={paySettings.instructions}
                onChange={(e) => setPaySettings({ ...paySettings, instructions: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium">
                Simpan Pengaturan Pembayaran
              </button>
            </form>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari username atau email..."
                className="w-full max-w-sm px-3.5 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs"
              />
              <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-[#141414] border-b border-neutral-200 dark:border-white/10">
                    <tr>
                      <th className="p-3">User</th>
                      <th className="p-3">Email</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Plan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                    {filteredUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="p-3 font-medium">{u.username}</td>
                        <td className="p-3 text-neutral-500">{u.email}</td>
                        <td className="p-3">
                          <select
                            value={u.role}
                            disabled={profile?.role !== 'owner'}
                            onChange={(e) => updateUserRolePlan(u.uid, e.target.value, u.plan)}
                            className="bg-transparent border border-neutral-200 dark:border-white/10 rounded-lg px-2 py-1"
                          >
                            <option value="user">user</option>
                            <option value="admin">admin</option>
                            <option value="owner">owner</option>
                          </select>
                        </td>
                        <td className="p-3">
                          <select
                            value={u.plan}
                            disabled={profile?.role !== 'owner'}
                            onChange={(e) => updateUserRolePlan(u.uid, u.role, e.target.value)}
                            className="bg-transparent border border-neutral-200 dark:border-white/10 rounded-lg px-2 py-1"
                          >
                            <option value="free">free</option>
                            <option value="pro">pro</option>
                            <option value="ultra">ultra</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'plans' && (
            <div className="grid gap-4 sm:grid-cols-3">
              {plans.map((p, idx) => (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3 text-xs"
                >
                  <div className="font-semibold text-sm">{p.name}</div>
                  <div>
                    <label className="text-neutral-500">Harga (Rp)</label>
                    <input
                      type="number"
                      value={p.price}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx].price = Number(e.target.value);
                        setPlans(copy);
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-500">Request / Hari</label>
                    <input
                      type="number"
                      value={p.quotaDailyRequest}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx].quotaDailyRequest = Number(e.target.value);
                        setPlans(copy);
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-500">Token / Hari</label>
                    <input
                      type="number"
                      value={p.quotaDailyToken}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx].quotaDailyToken = Number(e.target.value);
                        setPlans(copy);
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => savePlan(p)}
                    className="w-full py-2 rounded-xl bg-blue-600 text-white font-medium"
                  >
                    Simpan Paket
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'coupons' && (
            <div className="space-y-4 max-w-xl">
              <form onSubmit={createCoupon} className="flex flex-wrap gap-2">
                <input
                  value={newCoupon.code}
                  onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                  placeholder="KODEKUPON"
                  className="px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs uppercase"
                />
                <select
                  value={newCoupon.discountType}
                  onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs"
                >
                  <option value="percent">Persen (%)</option>
                  <option value="fixed">Nominal (Rp)</option>
                </select>
                <input
                  type="number"
                  value={newCoupon.discountValue}
                  onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: Number(e.target.value) })}
                  className="w-24 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs font-mono"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium">
                  Buat Kupon
                </button>
              </form>
              <div className="space-y-2">
                {coupons.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex justify-between text-xs font-mono"
                  >
                    <span>
                      {c.code} · {c.discountType === 'percent' ? `${c.discountValue}%` : `Rp ${c.discountValue}`}
                    </span>
                    <span className="text-neutral-500">
                      Dipakai {c.usedCount}/{c.maxUses}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'global' && globalCfg && (
            <form
              onSubmit={saveGlobalCfg}
              className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-4 max-w-xl text-xs"
            >
              <div>
                <label className="text-neutral-500">Batas Anggaran AI Global / Bulan (USD)</label>
                <input
                  type="number"
                  step="0.5"
                  value={globalCfg.globalMonthlyBudgetUsd}
                  onChange={(e) => setGlobalCfg({ ...globalCfg, globalMonthlyBudgetUsd: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 font-mono"
                />
              </div>
              <div>
                <label className="text-neutral-500">Biaya Operasional Bulanan (Rp)</label>
                <input
                  type="number"
                  value={globalCfg.operationalCostIdr}
                  onChange={(e) => setGlobalCfg({ ...globalCfg, operationalCostIdr: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 font-mono"
                />
              </div>
              <div>
                <label className="text-neutral-500">Pengumuman Broadcast (tampil di atas chat semua user)</label>
                <input
                  value={globalCfg.announcement}
                  onChange={(e) => setGlobalCfg({ ...globalCfg, announcement: e.target.value })}
                  placeholder="Kosongkan jika tidak ada pengumuman..."
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10"
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={globalCfg.maintenanceMode}
                  onChange={(e) => setGlobalCfg({ ...globalCfg, maintenanceMode: e.target.checked })}
                />
                <span>Mode Maintenance (blokir request AI non-owner)</span>
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white font-medium">
                Simpan Konfigurasi Global
              </button>
            </form>
          )}

          {tab === 'logs' && (
            <div className="space-y-2">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs font-mono"
                >
                  <span className="text-cyan-500">{l.adminName}</span> · {l.action} · {l.targetType} ·{' '}
                  <span className="text-neutral-500">
                    {new Date(l.createdAt).toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {proofPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setProofPreviewUrl('')}>
          <div className="max-w-lg w-full rounded-2xl bg-[#141414] p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center text-xs text-white">
              <span>Bukti Transfer Pengguna</span>
              <button type="button" onClick={() => setProofPreviewUrl('')} className="underline">
                Tutup
              </button>
            </div>
            <img src={proofPreviewUrl} alt="Bukti transfer" className="w-full max-h-[70vh] object-contain rounded-xl" />
          </div>
        </div>
      )}
    </div>
  );
}
