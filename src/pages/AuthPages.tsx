import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, AlertCircle, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/ui/BrandMark';
import { GoogleIcon } from '../components/ui/Icons';
import { KENYAN_CITIES } from '../services/storage';
import {
  AUTH_CONFIGURED,
  AUTH_UNAVAILABLE_MESSAGE,
  GOOGLE_AUTH_SOON_MESSAGE,
} from '../config/runtime';
import {
  EMAIL_PATTERN,
  changePassword,
  finishPasswordReset,
  passwordPolicyError,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signInWithUsername,
  signOut,
  signUpWithEmail,
  startGoogleOAuth,
} from '../services/authService';
import type { User } from '../types';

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
  required?: boolean;
}> = ({ id, value, onChange, autoComplete, label, required = true }) => {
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
          required={required}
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

export function dashboardRouteForRole(user: Pick<User, 'role'>): string {
  if (user.role === 'admin') return '/admin';
  if (user.role === 'provider') return '/dashboard/provider';
  return '/';
}

export const LoginPage: React.FC = () => {
  const { navigate, consumeAuthReturnTo, refreshAuth } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const value = identifier.trim();
    if (!value || !password) {
      setError('Enter your email or username and your password.');
      return;
    }
    setBusy(true);
    const result = value.includes('@')
      ? await signInWithEmail(value, password, remember)
      : await signInWithUsername(value, password, remember);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    await refreshAuth();
    if (result.data.mustChangePassword) {
      navigate('/auth/change-password');
      return;
    }
    const returnTo = consumeAuthReturnTo();
    if (returnTo) navigate(returnTo);
    else navigate(dashboardRouteForRole(result.data));
  };

  return (
    <AuthShell
      title="Sign in to TrustMatePlus"
      subtitle="Optional for customers — required when publishing provider listings or accessing account dashboards."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNotice message={error} />

        <div>
          <label htmlFor="login-identifier" className="block text-xs font-semibold text-[#262626] mb-1">
            Email or username
          </label>
          <input
            id="login-identifier"
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="name@example.com or provider username"
            autoComplete="username"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
          <p className="text-[11px] text-[#737373] mt-1">
            Customers and providers use their email. Administrator-created provider accounts use their username.
          </p>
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
          <PasswordInput
            id="login-password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-[#737373] cursor-pointer">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="accent-[#262626]"
          />
          <span>Remember my session on this device</span>
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <div className="relative flex items-center justify-center">
        <div className="border-t border-[#DBDBDB] w-full" />
        <span className="bg-white px-3 text-xs text-[#737373] whitespace-nowrap">or</span>
        <div className="border-t border-[#DBDBDB] w-full" />
      </div>

      <button
        type="button"
        onClick={() => navigate('/auth/google')}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] hover:border-[#262626]/35 text-sm font-semibold text-[#262626] transition-colors"
      >
        <GoogleIcon className="w-4 h-4" />
        <span>Continue with Google</span>
      </button>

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
  const { navigate, consumeAuthReturnTo, refreshAuth } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Nairobi');
  const [accountType, setAccountType] = useState<'customer' | 'provider_applicant'>('customer');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resent, setResent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    const policyError = passwordPolicyError(password);
    if (policyError) {
      setError(policyError);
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
    if (!consentAccepted) {
      setError('Please accept the Terms and Privacy Policy to create an account.');
      return;
    }
    setBusy(true);
    const res = await signUpWithEmail({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      city,
      accountType,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    if (res.data.needsEmailVerification) {
      setNeedsVerification(true);
      return;
    }
    // Email confirmation is disabled in the Supabase project: session is active.
    await refreshAuth();
    const returnTo = consumeAuthReturnTo();
    if (returnTo) navigate(returnTo);
    else navigate(accountType === 'provider_applicant' ? '/become-a-provider' : '/');
  };

  if (needsVerification) {
    return (
      <AuthShell
        title="Check your email"
        subtitle="We sent a verification link to confirm your TrustMatePlus account."
      >
        <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-4 text-sm text-[#262626] leading-relaxed">
          <CheckCircle2 className="w-5 h-5 text-[#16864A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Verify {email.trim().toLowerCase()}</p>
            <p className="text-xs text-[#737373]">
              Open the link in that email to verify your address. The link returns you to TrustMatePlus and signs you in.
            </p>
            {accountType === 'provider_applicant' && (
              <p className="text-xs text-[#737373]">
                New accounts start as customers. After verification, submit your provider application for administrator review.
              </p>
            )}
          </div>
        </div>
        {resent && (
          <p className="text-xs text-[#16864A]">If that address needs verification, a new email has been sent.</p>
        )}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={async () => {
              await resendVerificationEmail(email);
              setResent(true);
            }}
            className="w-full py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
          >
            Resend verification email
          </button>
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
          >
            Go to sign in
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join as a customer or submit a provider application for administrator review."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <ErrorNotice message={error} />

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
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as 'customer' | 'provider_applicant')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="customer">Customer</option>
              <option value="provider_applicant">Provider applicant</option>
            </select>
          </div>
        </div>
        {accountType === 'provider_applicant' && (
          <p className="text-[11px] text-[#737373] leading-relaxed">
            Provider accounts start with the customer role. Submit a provider application after registration; an administrator must approve it before your provider dashboard opens.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <PasswordInput
            id="reg-pw"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />
          <PasswordInput
            id="reg-cpw"
            label="Confirm password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
          />
        </div>
        <p className="text-[11px] text-[#737373]">Use at least 10 characters with a letter and a number.</p>

        <label className="flex items-start gap-2 text-xs text-[#737373] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={adultConfirmed}
            onChange={(e) => setAdultConfirmed(e.target.checked)}
            className="mt-0.5 accent-[#262626]"
          />
          <span>I confirm I am aged 18 or older and agree to the non-sexual marketplace rules.</span>
        </label>
        <label className="flex items-start gap-2 text-xs text-[#737373] cursor-pointer">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={(e) => setConsentAccepted(e.target.checked)}
            className="mt-0.5 accent-[#262626]"
          />
          <span>
            I agree to the{' '}
            <button type="button" onClick={() => navigate('/terms')} className="underline text-[#262626]">Terms</button>
            {' '}and{' '}
            <button type="button" onClick={() => navigate('/privacy')} className="underline text-[#262626]">Privacy Policy</button>.
          </span>
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 disabled:opacity-60"
        >
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => navigate('/auth/google')}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] hover:border-[#262626]/35 text-sm font-semibold text-[#262626]"
      >
        <GoogleIcon className="w-4 h-4" />
        <span>Sign up with Google</span>
      </button>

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
  const { navigate } = useApp();
  const [notice, setNotice] = useState('');

  return (
    <AuthShell
      title="Continue with Google"
      subtitle="Google sign-in is prepared and will activate when Google credentials are added in Supabase Auth settings."
    >
      <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-4 text-sm text-[#262626] leading-relaxed">
        <GoogleIcon className="w-6 h-6 shrink-0" />
        <p className="font-semibold">{GOOGLE_AUTH_SOON_MESSAGE}</p>
      </div>
      {notice && <ErrorNotice message={notice} />}
      <button
        type="button"
        onClick={async () => {
          const res = await startGoogleOAuth();
          if (!res.ok) setNotice(res.error.message);
          else window.location.assign(res.data.authorizationUrl);
        }}
        className="w-full py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
      >
        Continue with Google
      </button>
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
  const [sent, setSent] = useState(false);

  return (
    <AuthShell
      title="Password recovery"
      subtitle="Enter your account email to receive a secure password reset link."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      {sent ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-4 text-sm text-[#262626] leading-relaxed">
            <CheckCircle2 className="w-5 h-5 text-[#16864A] shrink-0 mt-0.5" />
            <p>If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.</p>
          </div>
          <div className="text-xs text-[#737373] leading-relaxed border border-[#DBDBDB] rounded-lg p-3">
            Administrator-created provider accounts that use a username and phone number have no email login. Ask an administrator to reset your temporary password from the Admin Portal.
          </div>
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
          >
            Back to sign in
          </button>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            if (!email.trim()) {
              setError('Please enter your email address.');
              return;
            }
            const res = await requestPasswordReset(email);
            if (!res.ok) {
              setError(res.error.message);
              return;
            }
            setSent(true);
          }}
          className="space-y-4"
        >
          <ErrorNotice message={error} />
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
      )}
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const { navigate, currentUser, authReady, refreshAuth } = useApp();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <AuthShell title="Password updated" subtitle="Your new password is active.">
        <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-4 text-sm text-[#262626]">
          <CheckCircle2 className="w-5 h-5 text-[#16864A] shrink-0 mt-0.5" />
          <p>You can now sign in with your new password.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
        >
          Go to sign in
        </button>
      </AuthShell>
    );
  }

  if (!AUTH_CONFIGURED) {
    return (
      <AuthShell title="Reset password" subtitle="Password recovery is not configured yet.">
        <AuthUnavailableNotice />
      </AuthShell>
    );
  }

  if (authReady && !currentUser) {
    return (
      <AuthShell title="Reset password" subtitle="Open the latest password reset link from your email to continue.">
        <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-4 text-xs text-[#737373] leading-relaxed">
          <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
          <p>No active recovery session was found. Reset links expire and can only be used once.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/auth/forgot-password')}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
        >
          Request a new reset link
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="Enter and confirm your new password.">
      <form
        onSubmit={async (e) => {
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
          setBusy(true);
          const res = await finishPasswordReset(password);
          setBusy(false);
          if (!res.ok) {
            setError(res.error.message);
            return;
          }
          await refreshAuth();
          setDone(true);
        }}
        className="space-y-4"
      >
        <ErrorNotice message={error} />
        <PasswordInput id="rp-pw" label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
        <PasswordInput id="rp-cpw" label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        <p className="text-[11px] text-[#737373]">Use at least 10 characters with a letter and a number.</p>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white disabled:opacity-60"
        >
          {busy ? 'Updating password…' : 'Update password'}
        </button>
      </form>
    </AuthShell>
  );
};

export const ChangePasswordPage: React.FC = () => {
  const { navigate, currentUser, mustChangePassword, refreshAuth, logout, pushToast } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!currentUser) {
    return (
      <AuthShell title="Change password" subtitle="Sign in to change your password.">
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
        >
          Sign in
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={mustChangePassword ? 'Change your temporary password' : 'Change password'}
      subtitle={
        mustChangePassword
          ? 'This account was created by an administrator. Change the temporary password before opening your dashboard.'
          : 'Enter your current password and choose a new one.'
      }
    >
      {mustChangePassword && (
        <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#262626] shrink-0 mt-0.5" />
          <p>Dashboard access stays locked until your password change is confirmed by the server.</p>
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          const policyError = passwordPolicyError(newPassword);
          if (policyError) {
            setError(policyError);
            return;
          }
          if (newPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
          }
          if (currentPassword === newPassword) {
            setError('Choose a password that is different from your temporary password.');
            return;
          }
          setBusy(true);
          const res = await changePassword(currentPassword, newPassword);
          setBusy(false);
          if (!res.ok) {
            setError(res.error.message);
            return;
          }
          await refreshAuth();
          pushToast('success', 'Password updated', 'Your account is ready.');
          navigate(dashboardRouteForRole(currentUser));
        }}
        className="space-y-4"
      >
        <ErrorNotice message={error} />
        <PasswordInput
          id="cp-current"
          label="Current / temporary password"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
        />
        <PasswordInput id="cp-new" label="New password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
        <PasswordInput id="cp-confirm" label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        <p className="text-[11px] text-[#737373]">Use at least 10 characters with a letter and a number.</p>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white disabled:opacity-60"
        >
          {busy ? 'Updating password…' : 'Save new password'}
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full py-2 text-xs font-semibold text-[#737373] hover:text-[#262626]"
        >
          Sign out
        </button>
      </form>
    </AuthShell>
  );
};

export const AuthCallbackPage: React.FC = () => {
  const { navigate } = useApp();
  return (
    <AuthShell title="Finishing sign-in" subtitle="TrustMatePlus is completing your secure sign-in link.">
      <div className="text-sm text-[#737373] leading-relaxed space-y-3">
        <p>If this page stays open, the link may have expired. Return to sign in and request a new link.</p>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white"
        >
          Go to sign in
        </button>
      </div>
    </AuthShell>
  );
};

export const CreatorLoginPage: React.FC = () => {
  const { navigate, refreshAuth } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Enter your creator username and password.');
      return;
    }
    setBusy(true);
    const res = await signInWithUsername(username, password, true);
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    if (res.data.role !== 'provider') {
      await signOut('local');
      await refreshAuth();
      setError('This account does not have creator access.');
      return;
    }
    await refreshAuth();
    if (res.data.mustChangePassword) {
      navigate('/auth/change-password');
      return;
    }
    navigate('/dashboard/provider');
  };

  return (
    <AuthShell
      title="Creator portal"
      subtitle="Administrator-created provider accounts sign in with a username and password."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNotice message={error} />
        <div>
          <label htmlFor="creator-username" className="block text-xs font-semibold text-[#262626] mb-1">
            Username
          </label>
          <input
            id="creator-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="provider.username"
            autoComplete="username"
            required
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>
        <div>
          <label htmlFor="creator-pw" className="block text-xs font-semibold text-[#262626] mb-1">
            Password
          </label>
          <PasswordInput id="creator-pw" value={password} onChange={setPassword} autoComplete="current-password" />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in to Creator Portal'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => navigate('/admin/login')}
        className="inline-flex items-center gap-1.5 text-xs text-[#737373] hover:text-[#262626]"
      >
        Administrator login
      </button>
    </AuthShell>
  );
};

export const AdminLoginPage: React.FC = () => {
  const { navigate, refreshAuth } = useApp();
  const [email, setEmail] = useState('brianhaustin360@gmail.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your administrator email and password.');
      return;
    }
    setBusy(true);
    const res = await signInWithEmail(email, password, true);
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    if (res.data.role !== 'admin') {
      await signOut('local');
      await refreshAuth();
      setError('This account does not have administrator access.');
      return;
    }
    await refreshAuth();
    navigate('/admin');
  };

  return (
    <AuthShell
      title="Administrator portal"
      subtitle="Restricted TrustMatePlus owner access. Administrator roles are verified from the protected user_roles table."
    >
      {!AUTH_CONFIGURED && <AuthUnavailableNotice />}

      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNotice message={error} />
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
          <PasswordInput id="adm-pw" value={password} onChange={setPassword} autoComplete="current-password" />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in to Admin Portal'}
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
