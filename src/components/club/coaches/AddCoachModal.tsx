'use client';

import { useState } from 'react';
import { UserPlus, UserCheck, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { notifyClubCoachesChanged } from '@/lib/club/clubCoach.constants';
import { notifyClubStaffChanged } from '@/lib/club/clubStaff.constants';

type ListTarget = 'coaches' | 'instructors';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** Navigate to create-from-scratch form. */
  onCreateNew: () => void;
  /** Called after an existing account was linked successfully. */
  onAdded?: () => void;
};

const LIST_OPTIONS: { value: ListTarget; label: string }[] = [
  { value: 'coaches', label: 'In the list of Personal Trainers & Coaches' },
  { value: 'instructors', label: 'In the list of Instructors' },
];

/**
 * Same choice pattern as Archive of Users → Add a new member:
 * from scratch, or existing Movesbook coach (username + password + list).
 */
export default function AddCoachModal({ isOpen, onClose, onCreateNew, onAdded }: Props) {
  const [activeOption, setActiveOption] = useState<'menu' | 'existing'>('menu');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [listTarget, setListTarget] = useState<ListTarget | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const reset = () => {
    setActiveOption('menu');
    setUsername('');
    setPassword('');
    setListTarget(null);
    setShowPassword(false);
    setSubmitting(false);
    setError('');
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const submitExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!listTarget) {
      setError('Please choose which list to put the new Coach or Instructor in.');
      return;
    }
    setSubmitting(true);
    try {
      await clubApiFetch('/api/club/coaches/add-existing', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          password,
          listTarget,
        }),
      });
      if (listTarget === 'coaches') notifyClubCoachesChanged();
      notifyClubStaffChanged();
      reset();
      onClose();
      onAdded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add Coach or Instructor');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50">
      <div className="mx-4 w-full max-w-md overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-red-700 px-6 py-4">
          <h2 className="text-lg font-bold text-white">Add a new Coach or Instructor</h2>
          <ArrowRight className="h-5 w-5 text-white" />
        </div>

        {activeOption === 'menu' ? (
          <div className="space-y-3 p-6">
            <button
              type="button"
              onClick={() => {
                reset();
                onClose();
                onCreateNew();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gray-800 px-6 py-4 font-medium text-white transition-colors hover:bg-gray-700"
            >
              <UserPlus className="h-5 w-5" />
              <span>Add a new coach from scratch</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setActiveOption('existing');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gray-800 px-6 py-4 font-medium text-white transition-colors hover:bg-gray-700"
            >
              <UserCheck className="h-5 w-5" />
              <span>Add an existing user of Movesbook</span>
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-lg bg-gray-800 px-6 py-4 font-medium text-white transition-colors hover:bg-gray-700"
            >
              Cancel
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submitExisting(e)} className="space-y-4 p-6">
            <p className="text-sm text-gray-600">
              Enter the Movesbook username and password of the user to add as a Coach or Instructor.
              Only Coaches (ID6) can be added.
            </p>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-transparent focus:ring-2 focus:ring-blue-500"
                placeholder="Type his/her username"
                autoComplete="username"
                required
                disabled={submitting}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 pr-10 focus:border-transparent focus:ring-2 focus:ring-blue-500"
                  placeholder="Type his/her password"
                  autoComplete="current-password"
                  required
                  disabled={submitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <fieldset className="space-y-2 rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-semibold text-gray-800">
                Put the new Coach or Instructor in which list?
              </legend>
              {LIST_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-start gap-2 text-sm text-gray-800"
                >
                  <input
                    type="radio"
                    name="coachOrInstructorList"
                    value={opt.value}
                    checked={listTarget === opt.value}
                    onChange={() => setListTarget(opt.value)}
                    className="mt-0.5"
                    required
                    disabled={submitting}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </fieldset>

            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveOption('menu');
                  setError('');
                  setListTarget(null);
                }}
                disabled={submitting}
                className="flex-1 rounded-lg bg-gray-200 px-6 py-3 font-medium text-gray-800 hover:bg-gray-300 disabled:opacity-60"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-lg bg-gray-800 px-6 py-3 font-medium text-white hover:bg-gray-700 disabled:opacity-60"
              >
                {submitting ? 'Adding…' : 'OK'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="w-full rounded-lg bg-gray-800 px-6 py-3 font-medium text-white hover:bg-gray-700 disabled:opacity-60"
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
