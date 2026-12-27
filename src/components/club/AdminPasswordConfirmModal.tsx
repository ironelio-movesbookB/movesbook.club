'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import {
  getAdminPasswordConfirmCopy,
  type ManagedEntityKind,
} from '@/lib/entity/entityProfileLabels';

type AdminPasswordConfirmModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onVerified: (password: string) => void;
  adminUsername?: string;
  entityKind?: ManagedEntityKind;
};

export default function AdminPasswordConfirmModal({
  isOpen,
  onClose,
  onVerified,
  adminUsername = 'username',
  entityKind = 'club',
}: AdminPasswordConfirmModalProps) {
  const copy = getAdminPasswordConfirmCopy(entityKind);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setError(null);
    setVerifying(false);
    document.body.dataset.adminPasswordModal = 'open';
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      delete document.body.dataset.adminPasswordModal;
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !mounted) return null;

  const handleVerify = async () => {
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Enter your admin password.');
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      setError('Not signed in.');
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      const res = await fetch('/api/user/verify-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        valid?: boolean;
        error?: string;
      };
      if (!res.ok || !data.valid) {
        setError(data.error || 'Invalid password.');
        return;
      }
      setPassword('');
      onVerified(trimmed);
    } catch {
      setError('Could not verify password. Try again.');
    } finally {
      setVerifying(false);
    }
  };

  return createPortal(
    <>
      <style>{`
        body[data-admin-password-modal="open"] .club-setup-empty-icon {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
        }
      `}</style>
      <div
        className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/70 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-password-confirm-title"
        style={{ isolation: 'isolate' }}
      >
        <div className="relative z-[1] w-full max-w-md isolate overflow-hidden border border-gray-400 bg-[#f3f3f3] shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            disabled={verifying}
            className="absolute right-3 top-3 z-10 rounded p-1 text-white/90 hover:bg-white/10 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>

          <div
            id="admin-password-confirm-title"
            className="bg-[#6b1020] px-4 py-2.5 pr-10 text-sm font-semibold text-white"
          >
            {copy.title}
          </div>

          <div className="relative space-y-4 bg-[#f3f3f3] p-5">
            <p className="text-sm text-gray-700">
              {copy.description(adminUsername)}
            </p>
            <div>
              <label htmlFor="club-admin-retype-password" className="mb-1 block text-sm text-gray-800">
                Admin password
              </label>
              <input
                id="club-admin-retype-password"
                type="password"
                name="club-admin-retype-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !verifying) void handleVerify();
                }}
                autoFocus
                autoComplete="off"
                data-1p-ignore="true"
                data-lpignore="true"
                data-form-type="other"
                disabled={verifying}
                className="relative z-[1] w-full rounded border border-gray-400 bg-white px-3 py-2 text-sm disabled:opacity-60 [&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                placeholder="Retype your password"
              />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="relative z-[1] flex justify-center gap-4 pt-1">
              <button
                type="button"
                disabled={verifying}
                onClick={() => void handleVerify()}
                className="flex items-center justify-center gap-2 rounded-lg border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
              >
                {verifying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  'Continue'
                )}
              </button>
              <button
                type="button"
                disabled={verifying}
                onClick={onClose}
                className="rounded-lg border border-gray-900 bg-gradient-to-b from-gray-700 to-black px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
