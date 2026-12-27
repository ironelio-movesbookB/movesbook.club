'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import ClubCreditDisplay from '@/components/club/promocodes/ClubCreditDisplay';
import type { ClubCreditDisplayShape } from '@/lib/club/promocodes/clubApiFetch';

type ValidateOk = {
  valid: true;
  club: { id: string; name: string };
  promocode: {
    id: string;
    code: string;
    validTo: string;
    subscriptionIds: string;
    usableBy: string;
  };
};

type Mode = 'signup' | 'existing';

function ClubJoinInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const clubId = searchParams?.get('clubId') || '';
  const code = searchParams?.get('code') || '';
  const emailHint = searchParams?.get('email') || '';

  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('signup');
  const [info, setInfo] = useState<ValidateOk | null>(null);
  const [validateError, setValidateError] = useState('');
  const [locality, setLocality] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState<{
    role: string;
    ledger: ClubCreditDisplayShape;
  } | null>(null);

  // Signup fields
  const [email, setEmail] = useState(emailHint);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');

  useEffect(() => {
    const t = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    setToken(t);
    if (t) setMode('existing');
  }, []);

  const loadValidate = useCallback(async () => {
    if (!clubId || !code) {
      setValidateError('Missing clubId or promocode in the link.');
      return;
    }
    setValidateError('');
    try {
      const res = await fetch(
        `/api/club/promocodes/validate?clubId=${encodeURIComponent(clubId)}&code=${encodeURIComponent(code)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valid) {
        setInfo(null);
        setValidateError(data.error || 'Invalid promocode');
        return;
      }
      setInfo(data as ValidateOk);
    } catch (e) {
      setValidateError(e instanceof Error ? e.message : 'Validation failed');
    }
  }, [clubId, code]);

  useEffect(() => {
    void loadValidate();
  }, [loadValidate]);

  const persistSession = (nextToken: string, user: Record<string, unknown>) => {
    localStorage.setItem('token', nextToken);
    localStorage.setItem('user', JSON.stringify(user));
    setToken(nextToken);
  };

  const onSignup = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/club/credits/register-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clubId,
          code,
          email: email.trim(),
          username: username.trim(),
          password,
          firstName: firstName.trim(),
          surname: surname.trim(),
          locality: locality.trim() || null,
          subscriptionLabel: info?.promocode.subscriptionIds || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Signup failed');
      }
      if (data.token && data.user) {
        persistSession(data.token, data.user);
      }
      setResult({
        role: String(data.role || ''),
        ledger: data.ledger as ClubCreditDisplayShape,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Signup failed');
    } finally {
      setSubmitting(false);
    }
  };

  const onApplyExisting = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      const next = `/club/join?clubId=${encodeURIComponent(clubId)}&code=${encodeURIComponent(code)}${
        emailHint ? `&email=${encodeURIComponent(emailHint)}` : ''
      }`;
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/club/credits/register', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          clubId,
          code,
          locality: locality.trim() || null,
          subscriptionLabel: info?.promocode.subscriptionIds || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Registration failed');
      }
      setResult({
        role: String(data.role || ''),
        ledger: data.ledger as ClubCreditDisplayShape,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const loginHref = `/login?next=${encodeURIComponent(
    `/club/join?clubId=${encodeURIComponent(clubId)}&code=${encodeURIComponent(code)}${
      emailHint ? `&email=${encodeURIComponent(emailHint)}` : ''
    }`,
  )}`;

  return (
    <div className="w-full min-w-0 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-gray-900">Join club with promocode</h1>
        <p className="mt-1 text-sm text-gray-600">
          Create a Movesbook account or apply the code to an existing account.
        </p>

        {validateError ? (
          <p className="mt-4 text-sm text-red-600">{validateError}</p>
        ) : info ? (
          <div className="mt-4 space-y-1 text-sm text-gray-800">
            <p>
              Club: <strong>{info.club.name}</strong>
            </p>
            <p>
              Code:{' '}
              <code className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-teal-900">
                {info.promocode.code}
              </code>
            </p>
            {info.promocode.subscriptionIds ? (
              <p>Subscription: {info.promocode.subscriptionIds}</p>
            ) : null}
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-500">Checking promocode…</p>
        )}

        {result ? (
          <div className="mt-6 space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-4">
            <p className="text-sm font-medium text-teal-900">
              Registered as <strong>{result.role}</strong>
              {result.role === 'pending'
                ? ' (pending members — no payment yet).'
                : ' (official members).'}
            </p>
            {result.ledger ? (
              <div>
                <p className="mb-1 text-xs text-teal-800">Credits</p>
                <ClubCreditDisplay {...result.ledger} />
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Link
                href={`/club/credits?clubId=${encodeURIComponent(clubId)}`}
                className="text-sm font-medium text-teal-800 underline"
              >
                Open Club Credits
              </Link>
              <Link href="/athlete/dashboard" className="text-sm font-medium text-teal-800 underline">
                Go to dashboard
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 flex gap-2 border-b border-gray-200">
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`px-3 py-2 text-sm font-medium ${
                  mode === 'signup'
                    ? 'border-b-2 border-teal-700 text-teal-800'
                    : 'text-gray-600'
                }`}
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`px-3 py-2 text-sm font-medium ${
                  mode === 'existing'
                    ? 'border-b-2 border-teal-700 text-teal-800'
                    : 'text-gray-600'
                }`}
              >
                I already have an account
              </button>
            </div>

            <form
              onSubmit={mode === 'signup' ? onSignup : onApplyExisting}
              className="mt-4 space-y-3"
            >
              {mode === 'signup' ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-gray-700">First name</span>
                      <input
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-gray-700">Surname</span>
                      <input
                        value={surname}
                        onChange={(e) => setSurname(e.target.value)}
                        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>
                  <label className="block text-sm">
                    <span className="font-medium text-gray-700">Email</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium text-gray-700">Username</span>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium text-gray-700">Password</span>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                </>
              ) : !token ? (
                <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Sign in to apply this promocode.{' '}
                  <Link href={loginHref} className="font-semibold underline">
                    Log in
                  </Link>
                </div>
              ) : (
                <p className="text-sm text-teal-800">You are signed in. Apply the code below.</p>
              )}

              <label className="block text-sm">
                <span className="font-medium text-gray-700">Locality / City</span>
                <input
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                  placeholder="City or area"
                />
              </label>

              <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                You join as <strong>pending</strong> until the club confirms payment or approves
                membership. Credits then move to assigned.
              </p>

              {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

              <button
                type="submit"
                disabled={submitting || !info || (mode === 'existing' && !token)}
                className="rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {submitting
                  ? 'Working…'
                  : mode === 'signup'
                    ? 'Create account & join'
                    : 'Apply promocode'}
              </button>
            </form>
          </>
        )}
    </div>
  );
}

export default function ClubJoinPage() {
  return <ClubJoinInner />;
}
