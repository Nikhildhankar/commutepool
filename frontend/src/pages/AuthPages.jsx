import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../api/client.js';
import BrandLogo from '../components/BrandLogo.jsx';
import { ErrorBanner, InlineError } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';

function RouteIllustrationBanner() {
  return (
    <div className="rounded-2xl bg-[#efe9dc] border border-[#0f172a]/12 overflow-hidden mb-5">
      <svg viewBox="0 0 360 110" className="w-full h-24" aria-hidden="true">
        <path d="M0 35 H360 M0 75 H360 M80 0 V110 M240 0 V110" stroke="#ffffff" strokeWidth="6" />
        <rect x="210" y="55" width="70" height="32" rx="8" fill="#d9e7d8" />
        <path d="M25 88 Q 140 72 200 50 T 330 22" stroke="#047857" strokeWidth="4.5" fill="none" strokeLinecap="round" />
        <circle cx="95" cy="75" r="7" fill="#0f172a" stroke="#ffffff" strokeWidth="2.5" />
        <rect x="295" y="20" width="12" height="12" rx="2" fill="#0f172a" stroke="#ffffff" strokeWidth="2" />
      </svg>
    </div>
  );
}

/** S1: Welcome & Login (Mobile number or Email + Password) */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(identifier, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf6ef] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-[#0f172a]/15">
        <div className="mb-4">
          <Link to="/" className="inline-block">
            <BrandLogo />
          </Link>
        </div>

        <RouteIllustrationBanner />

        <h1 className="text-2xl font-extrabold tracking-tight text-[#0f172a] leading-tight">
          Same road.
          <br />
          Same time.
          <br />
          <span className="text-[#047857]">Share the ride.</span>
        </h1>
        <p className="sr-only">{strings.auth.loginTitle}</p>
        <p className="mt-1.5 text-sm text-[#475569]">{strings.auth.loginSub}</p>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <ErrorBanner message={error} />
          <div>
            <label htmlFor="login-identifier" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.identifier}
            </label>
            <input
              id="login-identifier"
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.password}
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Signing in…' : strings.auth.signIn}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#475569]">
          New here?{' '}
          <Link to="/register" className="font-bold text-[#047857] hover:underline">
            {strings.auth.createAccount}
          </Link>
        </p>
      </div>
    </div>
  );
}

/** S2: Create Account (Mobile required, Email optional) */
export function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/auth/register', {
        method: 'POST',
        body: {
          name,
          phone,
          email: email.trim() || null,
          password,
        },
        retry: false,
      });
      await login(phone, password);
      navigate('/profile');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf6ef] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-[#0f172a]/15">
        <div className="mb-4">
          <Link to="/" className="inline-block">
            <BrandLogo />
          </Link>
        </div>

        <h1 className="text-2xl font-extrabold text-[#0f172a]">{strings.auth.createAccount}</h1>
        <p className="mt-1 text-xs text-[#475569]">
          Mobile number is required for ride coordination. Email is optional.
        </p>

        <form onSubmit={handleRegister} className="mt-4 space-y-3.5">
          <ErrorBanner message={error} />
          <div>
            <label htmlFor="reg-name" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.name}
            </label>
            <input
              id="reg-name"
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="reg-phone" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.phone} *
            </label>
            <input
              id="reg-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="reg-email" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.email} (optional)
            </label>
            <input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="reg-pw" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.password}
            </label>
            <input
              id="reg-pw"
              type="password"
              required
              minLength={8}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2.5 text-sm"
            />
            {password && password.length < 8 && (
              <InlineError message="At least 8 characters required." />
            )}
          </div>
          <div>
            <label htmlFor="reg-confirm" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              {strings.auth.confirmPassword}
            </label>
            <input
              id="reg-confirm"
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Creating…' : strings.auth.createAccount}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#475569]">
          {strings.auth.haveAccount}{' '}
          <Link to="/login" className="font-bold text-[#047857] hover:underline">
            {strings.auth.signIn}
          </Link>
        </p>
      </div>
    </div>
  );
}
