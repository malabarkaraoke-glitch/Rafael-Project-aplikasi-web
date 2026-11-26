import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CreditCard, Upload, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface Plan {
  id: string;
  name: string;
  price: number;
  quotaDailyToken: number;
  quotaMonthlyToken: number;
  quotaDailyRequest: number;
  features: string[];
}

interface PaySettings {
  danaNumber: string;
  danaName: string;
  gopayNumber: string;
  gopayName: string;
  isDanaActive: boolean;
  isGopayActive: boolean;
  instructions: string;
}

interface Transaction {
  id: string;
  planId: string;
  method: string;
  amount: number;
  uniqueCode: number;
  proofPath: string | null;
  status: string;
  createdAt: string;
}

export default function BillingPage() {
  const navigate = useNavigate();
  const { getToken, profile } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paySettings, setPaySettings] = useState<PaySettings | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [method, setMethod] = useState<'dana' | 'gopay'>('dana');
  const [couponCode, setCouponCode] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadData = async () => {
    const token = await getToken();
    const [pRes, tRes] = await Promise.all([
      fetch('/api/billing/plans'),
      token
        ? fetch('/api/billing/transactions', { headers: { Authorization: `Bearer ${token}` } })
        : Promise.resolve(null),
    ]);
    if (pRes.ok) {
      const pd = await pRes.json();
      setPlans(pd.plans || []);
      setPaySettings(pd.paymentSettings || null);
    }
    if (tRes && tRes.ok) {
      const td = await tRes.json();
      setTransactions(td.transactions || []);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCheckout = async (planId: string) => {
    const token = await getToken();
    if (!token) return;
    setMsg('');
    setErrMsg('');
    const res = await fetch('/api/billing/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ planId, method, couponCode }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg(
        `Tagihan dibuat! Silakan transfer tepat Rp ${d.transaction.amount.toLocaleString('id-ID')} via ${method.toUpperCase()}, lalu unggah bukti transfer di bawah.`
      );
      loadData();
    } else {
      setErrMsg(d.error || 'Gagal membuat transaksi.');
    }
  };

  const handleUploadProof = async (txId: string, file?: File) => {
    if (!file) return;
    const token = await getToken();
    if (!token) return;
    const form = new FormData();
    form.append('transactionId', txId);
    form.append('proof', file);
    const res = await fetch('/api/billing/upload-proof', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (res.ok) {
      setMsg('Bukti transfer berhasil diunggah. Menunggu verifikasi Owner.');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      setErrMsg(d.error || 'Gagal mengunggah bukti.');
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-semibold">Langganan &amp; Pembayaran</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="max-w-4xl w-full mx-auto p-4 space-y-6">
        {msg && (
          <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-700 dark:text-cyan-300">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-300">
            {errMsg}
          </div>
        )}

        {/* Payment Method & Coupon */}
        <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['dana', 'gopay'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold uppercase border transition ${
                    method === m
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300'
                      : 'border-neutral-200 dark:border-white/10'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="Kode kupon (opsional)..."
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs outline-none uppercase"
            />
          </div>

          {paySettings && (
            <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1 font-mono">
              <div>
                DANA:{' '}
                {paySettings.isDanaActive && paySettings.danaNumber
                  ? `${paySettings.danaNumber} (${paySettings.danaName})`
                  : 'Belum diaktifkan Owner'}
              </div>
              <div>
                GoPay:{' '}
                {paySettings.isGopayActive && paySettings.gopayNumber
                  ? `${paySettings.gopayNumber} (${paySettings.gopayName})`
                  : 'Belum diaktifkan Owner'}
              </div>
              <div className="text-neutral-500 font-sans pt-1">{paySettings.instructions}</div>
            </div>
          )}
        </div>

        {/* Plans */}
        <div className="grid gap-4 sm:grid-cols-3">
          {plans.map((p) => {
            const isCurrent = profile?.plan === p.id;
            return (
              <div
                key={p.id}
                className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-base">{p.name}</h2>
                    {isCurrent && (
                      <span className="text-xs font-mono text-emerald-500 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Aktif
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                    {p.price === 0 ? 'Gratis' : `Rp ${p.price.toLocaleString('id-ID')}`}
                    {p.price > 0 && <span className="text-xs font-normal text-neutral-500"> / 30 hari</span>}
                  </div>
                  <div className="text-xs text-neutral-500 font-mono tabular-nums">
                    {p.quotaDailyRequest} req/hari · {(p.quotaDailyToken / 1000).toFixed(0)}K token/hari
                  </div>
                  <ul className="pt-2 space-y-1 text-xs text-neutral-600 dark:text-neutral-300">
                    {(p.features || []).map((feat) => (
                      <li key={feat}>· {feat}</li>
                    ))}
                  </ul>
                </div>

                {p.price > 0 && (
                  <button
                    type="button"
                    onClick={() => handleCheckout(p.id)}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Pilih Paket {p.name}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Transaction History */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold">Riwayat Transaksi</h2>
          {transactions.length === 0 ? (
            <div className="p-4 rounded-xl border border-neutral-200 dark:border-white/10 text-xs text-neutral-500">
              Belum ada transaksi langganan.
            </div>
          ) : (
            <div className="space-y-2">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold uppercase font-mono tabular-nums">
                      {tx.planId} · {tx.method} · Rp {tx.amount.toLocaleString('id-ID')}
                    </div>
                    <div className="text-neutral-500 mt-0.5">
                      Status: <span className="capitalize font-medium">{tx.status}</span> ·{' '}
                      {new Date(tx.createdAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                  {tx.status === 'pending' && !tx.proofPath && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-medium cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> Upload Bukti
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleUploadProof(tx.id, e.target.files?.[0])}
                      />
                    </label>
                  )}
                  {tx.proofPath && tx.status === 'pending' && (
                    <span className="text-amber-500 font-medium">Menunggu Verifikasi Owner</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
