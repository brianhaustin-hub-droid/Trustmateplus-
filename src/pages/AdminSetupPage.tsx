import React, { useEffect, useState } from 'react';
import { ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/ui/BrandMark';
import { invokeEdgeFunction } from '../services/apiClient';
import { passwordPolicyError, signInWithEmail } from '../services/authService';

const OWNER_EMAIL = 'brianhaustin360@gmail.com';

const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => {
  const { navigate } = useApp();
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 bg-[#FAFAFA]">
      <div className="w-full max-w-md bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-8 space-y-6">
        <div className="space-y-3">
          <button type="button" onClick={() => navigate('/')} className="focus-visible:outline-offset-4">
            <BrandMark compact />
          </button>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#262626]">{title}</h1>
            <p className="text-sm text-[#737373] mt-1 leading-relaxed">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
};

const ErrorNotice: React.FC<{ message: string }> = ({ message }) =>
  message ? (
    <div role="alert" className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5 leading-relaxed">
      {message}
    </div>
  ) : null;

const PasswordInput: React.FC<{
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  label?: string;
}> = ({ id, value, onChange, autoComplete, label }) => {
  const [show, setShow] = useState(false);
  return (
    <div>
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-[#262626] mb-1">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
          className="w-full px-3.5 py-2.5 pr-11 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        />
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-[#737373] hover:text-[#262626]"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};

export const AdminSetupPage: React.FC = () => {
  const { navigate, refreshAuth, pushToast } = useApp();
  const [checking, setChecking] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    const query = hash.split('?')[1] || '';
    const params = new URLSearchParams(query);
    setSetupToken(params.get('token') || '');
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await invokeEdgeFunction<{ initialized: boolean }>('admin-bootstrap-owner', {
        action: 'status',
      });
      if (!active) return;
      if (res.ok && res.data?.initialized) {
        setInitialized(true);
        navigate('/admin/login');
      } else {
        setInitialized(false);
      }
      setChecking(false);
    })();
    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const policyError = passwordPolicyError(password);
    if (policyError) {
      setError(policyError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!setupToken.trim()) {
      setError('This setup link is missing or invalid.');
      return;
    }
    setBusy(true);
    const res = await invokeEdgeFunction<{ userId: string; email: string }>('admin-bootstrap-owner', {
      action: 'bootstrap',
      email: OWNER_EMAIL,
      password,
      setupToken: setupToken.trim(),
    });
    if (!res.ok) {
      setBusy(false);
      setError(res.error.message);
      return;
    }
    const signIn = await signInWithEmail(OWNER_EMAIL, password, true);
    setBusy(false);
    if (!signIn.ok) {
      setError(signIn.error.message);
      return;
    }
    await refreshAuth();
    pushToast('success', 'Welcome, administrator', 'Your owner administrator account is ready.');
    navigate('/admin');
  };

  if (checking) {
    return (
      <AuthShell title="Administrator setup" subtitle="Checking initialization status…">
        <div className="text-sm text-[#737373]">Please wait…</div>
      </AuthShell>
    );
  }

  if (initialized) {
    return (
      <AuthShell title="Administrator setup" subtitle="Setup has already been completed.">
        <button
          type="button"
          onClick={() => navigate('/admin/login')}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
        >
          Go to administrator login
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="One-time administrator setup"
      subtitle="Create the sole owner administrator account for TrustMatePlus. This page closes permanently after success."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNotice message={error} />

        <div>
          <label htmlFor="setup-email" className="block text-xs font-semibold text-[#262626] mb-1">
            Administrator email (fixed)
          </label>
          <input
            id="setup-email"
            type="email"
            value={OWNER_EMAIL}
            readOnly
            disabled
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#F3F3F3] text-[#737373]"
          />
          <p className="text-[11px] text-[#737373] mt-1">This email cannot be changed.</p>
        </div>

        <PasswordInput
          id="setup-pw"
          label="Create password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        <PasswordInput
          id="setup-cpw"
          label="Confirm password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        <p className="text-[11px] text-[#737373]">Use at least 10 characters with a letter and a number.</p>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 disabled:opacity-60"
        >
          {busy ? 'Creating administrator…' : 'Create administrator account'}
        </button>
      </form>

      <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-[#262626] shrink-0 mt-0.5" />
        <p>
          This setup can run only once. After success, use #/admin/login with your email and password.
        </p>
      </div>
    </AuthShell>
  );
};