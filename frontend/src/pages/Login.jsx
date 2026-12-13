import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Moon, Phone, ShieldCheck, Sun, Truck } from 'lucide-react';
import axios from 'axios';
import { BRAND } from '../config/brand';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [phone, setPhone] = useState(() => searchParams.get('phone') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('cargoproof_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('cargoproof_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [isDark]);

  if (!loading && user) {
    return <Navigate to={user.role === 'driver' ? '/driver' : '/admin'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPhone = phone.replace(/[\s-]/g, '').trim();
    if (!cleanPhone || !password) {
      setError('Enter both your phone number and password.');
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(cleanPhone, password);
      navigate(loggedInUser.role === 'driver' ? '/driver' : '/admin', { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (!err.response) {
          setError('Cannot reach the dispatch server. Check that your backend API is running.');
        } else {
          setError(err.response.data?.error || 'Invalid phone number or password.');
        }
      } else {
        setError('Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#070b12] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-6 sm:px-8 transition-colors">
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {BRAND.productName}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {BRAND.companyName} Workspace
          </span>
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d131f] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <div className="hidden lg:block lg:col-span-6 space-y-6 pr-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {BRAND.companyName} · Fleet Control
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight text-balance">
              Dispatch precision and verified cargo accountability.
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md">
              Track every shipment from warehouse pickup to signed client delivery, verify timestamped driver proof photos, and handle route exceptions before clients ask.
            </p>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-5 grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                01. Dispatch
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Assign trucks &amp; message drivers via WhatsApp
              </p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Capture
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Pickup &amp; delivery piece-count photo proof
              </p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                03. Audit
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Full timeline trail &amp; instant client notices
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto">
          <div className="bg-white dark:bg-[#0d131f] border border-slate-200/90 dark:border-slate-800 rounded-lg p-6 sm:p-8">
            <div className="mb-6 pb-5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Sign in to {BRAND.productName}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enter your registered phone number and password to open your portal.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Phone number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-10 pl-9 pr-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 mt-1 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{submitting ? 'Signing in...' : 'Sign in to workspace'}</span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>Role-scoped access for dispatchers, admins, and field drivers</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
        <span>{BRAND.productName} · {BRAND.companyName}</span>
        <span>Shipment Tracking &amp; Proof of Delivery</span>
      </footer>
    </div>
  );
}
