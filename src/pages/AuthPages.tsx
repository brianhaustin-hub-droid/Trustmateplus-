import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/ui/BrandMark';
import { GoogleIcon } from '../components/ui/Icons';
import { KENYAN_CITIES } from '../services/storage';
import { AUTH_CONFIGURED, AUTH_UNAVAILABLE_MESSAGE } from '../config/runtime';

const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => {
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

const AuthUnavailableNotice: React.FC = () => (
  <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
    <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
    <p>{AUTH_UNAVAILABLE_MESSAGE}</p>
  </div>
);

export const LoginPage: React.FC = () => {
  const { loginWithEmailDemo, navigate, consumeAuthReturnTo } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter your email and password.');
      return;
    }
    const res = loginWithEmailDemo(email, password, 'any');
    if (!res.ok) {
      setError(res.error || AUTH_UNAVAILABLE_MESSAGE);
      return;
    }
    const returnTo = consumeAuthReturnTo();
    if (returnTo) navigate(returnTo);
    else if (res.user?.role === 'admin') navigate('/admin');
    else if (res.user?.role === 'provider') navigate('/dashboard/provider');
    else navigate('/dashboard/customer');
  };

  return (
    <AuthShell
      title="Sign in to TrustMatePlus"
      subtitle="Optional for customers — required when publishing provider listings or accessing account dashboards."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <button
        type="button"
        onClick={() => navigate('/auth/google')}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] hover:border-[#262626]/35 text-sm font-semibold text-[#262626] transition-colors"
      >
        <GoogleIcon className="w-4 h-4" />
        <span>Continue with Google</span>
      </button>

      <div className="relative flex items-center justify-center">
        <div className="border-t border-[#DBDBDB] w-full" />
        <span className="bg-white px-3 text-xs text-[#737373] whitespace-nowrap">or sign in with email</span>
        <div className="border-t border-[#DBDBDB] w-full" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold text-[#262626] mb-1">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            autoComplete="email"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="login-password" className="text-xs font-semibold text-[#262626]">
              Password
            </label>
            <button
              type="button"
              onClick={() => navigate('/auth/forgot-password')}
              className="text-xs text-[#E1306C] hover:underline"
            >
              Forgot password?
            </button>
          </div>
          <input
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors"
        >
          Sign in
        </button>
      </form>

      <div className="flex items-center justify-between text-xs text-[#737373] pt-2 border-t border-[#DBDBDB]">
        <button
          type="button"
          onClick={() => navigate('/auth/register')}
          className="text-[#262626] font-semibold hover:underline"
        >
          Create account
        </button>
        <button
          type="button"
          onClick={() => navigate('/admin/login')}
          className="hover:text-[#262626]"
        >
          Admin login
        </button>
      </div>
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { registerWithEmailDemo, navigate, consumeAuthReturnTo } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Nairobi');
  const [role, setRole] = useState<'customer' | 'provider'>('customer');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setError('Please enter your full name and email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!adultConfirmed) {
      setError('Please confirm that you are 18 years or older.');
      return;
    }
    const res = registerWithEmailDemo({ fullName, email, city, role });
    if (!res.ok) {
      setError(res.error || AUTH_UNAVAILABLE_MESSAGE);
      return;
    }
    const returnTo = consumeAuthReturnTo();
    if (returnTo) navigate(returnTo);
    else navigate(role === 'provider' ? '/become-a-provider' : '/dashboard/customer');
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join voluntarily as a customer or prepare to publish a provider listing once authentication is live."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <button
        type="button"
        onClick={() => navigate('/auth/google')}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] hover:border-[#262626]/35 text-sm font-semibold text-[#262626]"
      >
        <GoogleIcon className="w-4 h-4" />
        <span>Sign up with Google</span>
      </button>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="reg-name" className="block text-xs font-semibold text-[#262626] mb-1">
            Full name
          </label>
          <input
            id="reg-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="name"
            required
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-semibold text-[#262626] mb-1">
            Email address
          </label>
          <input
            id="reg-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-city" className="block text-xs font-semibold text-[#262626] mb-1">
              City
            </label>
            <select
              id="reg-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              {KENYAN_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="reg-role" className="block text-xs font-semibold text-[#262626] mb-1">
              Account type
            </label>
            <select
              id="reg-role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'customer' | 'provider')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="customer">Customer</option>
              <option value="provider">Provider applicant</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-pw" className="block text-xs font-semibold text-[#262626] mb-1">
              Password
            </label>
            <input
              id="reg-pw"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="reg-cpw" className="block text-xs font-semibold text-[#262626] mb-1">
              Confirm password
            </label>
            <input
              id="reg-cpw"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
        </div>

        <label className="flex items-start gap-2 text-xs text-[#737373] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={adultConfirmed}
            onChange={(e) => setAdultConfirmed(e.target.checked)}
            className="mt-0.5 accent-[#262626]"
          />
          <span>I confirm I am aged 18 or older and agree to non-sexual marketplace rules.</span>
        </label>

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Create account
        </button>
      </form>

      <p className="text-xs text-center text-[#737373]">
        Already have an account?{' '}
        <button type="button" onClick={() => navigate('/auth/login')} className="text-[#262626] font-semibold hover:underline">
          Sign in
        </button>
      </p>
    </AuthShell>
  );
};

export const GoogleAuthDemoPage: React.FC = () => {
  const { loginWithGoogleDemo, navigate } = useApp();
  const [error, setError] = useState('');

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    const user = loginWithGoogleDemo({ fullName: '', email: '', role: 'customer' });
    if (!user) {
      setError(AUTH_UNAVAILABLE_MESSAGE);
    }
  };

  return (
    <AuthShell
      title="Continue with Google"
      subtitle="Google OAuth will be enabled once secure server-side authentication is configured."
    >
      <AuthUnavailableNotice />

      <form onSubmit={handleContinue} className="space-y-4">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB]">
          <GoogleIcon className="w-6 h-6 shrink-0" />
          <p className="text-xs text-[#737373] leading-relaxed">
            No OAuth tokens are requested or stored while authentication setup is in progress.
          </p>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Continue with Google
        </button>
      </form>

      <button
        type="button"
        onClick={() => navigate('/auth/login')}
        className="inline-flex items-center gap-1.5 text-xs text-[#737373] hover:text-[#262626]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to sign in</span>
      </button>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { navigate } = useApp();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  return (
    <AuthShell
      title="Password recovery"
      subtitle="Enter your account email to request a password reset once authentication is live."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!email.trim()) {
            setError('Please enter your email address.');
            return;
          }
          setError(AUTH_UNAVAILABLE_MESSAGE);
        }}
        className="space-y-4"
      >
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="fp-email" className="block text-xs font-semibold text-[#262626] mb-1">
            Email address
          </label>
          <input
            id="fp-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            autoComplete="email"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>
        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Send reset link
        </button>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="inline-flex items-center gap-1.5 text-xs text-[#737373] hover:text-[#262626]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>
      </form>
    </AuthShell>
  );
};

export const AdminLoginPage: React.FC = () => {
  const { loginWithEmailDemo, navigate } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loginWithEmailDemo(email, password, 'admin');
    if (!res.ok) {
      setError(res.error || AUTH_UNAVAILABLE_MESSAGE);
      return;
    }
    navigate('/admin');
  };

  return (
    <AuthShell
      title="Administrator portal"
      subtitle="Restricted TrustMatePlus owner access for managing listings, applications, categories, content, and settings."
    >
      <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-[#262626] shrink-0 mt-0.5" />
        <p>{AUTH_UNAVAILABLE_MESSAGE}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="adm-email" className="block text-xs font-semibold text-[#262626] mb-1">
            Administrator email
          </label>
          <input
            id="adm-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@yourdomain.com"
            autoComplete="email"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>
        <div>
          <label htmlFor="adm-pw" className="block text-xs font-semibold text-[#262626] mb-1">
            Password
          </label>
          <input
            id="adm-pw"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>
        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Sign in to Admin Portal
        </button>
      </form>

      <button
        type="button"
        onClick={() => navigate('/')}
        className="inline-flex items-center gap-1.5 text-xs text-[#737373] hover:text-[#262626]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to homepage</span>
      </button>
    </AuthShell>
  );
};
