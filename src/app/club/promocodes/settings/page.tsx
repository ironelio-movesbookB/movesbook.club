'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  authFetch,
  useClubPromoClubId,
  type ClubCreditSettingsRow,
} from '@/lib/club/promocodes/clubApiFetch';

const empty: ClubCreditSettingsRow = {
  id: '',
  clubId: '',
  creditMode: 'percent_discount',
  percentEveryCredits: 100,
  percentDiscountValue: 0,
  moneyPerCredit: 0,
  creditSenderOnRegister: 60,
  creditReceiverOnRegister: 60,
  creditSenderOnFriendOfFriend: 20,
  creditMembership: 20,
  creditSubscription: 50,
  subscriptionTiersJson: '[]',
  useForMembership: true,
  useForSubscriptions: true,
  useForServices: true,
  useForProducts: true,
  useForSpecialAccounts: false,
};

export default function ClubCreditSettingsPage() {
  const clubId = useClubPromoClubId();
  const [form, setForm] = useState<ClubCreditSettingsRow>(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    if (!clubId) {
      setLoading(false);
      setError('Select a club.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authFetch<{ settings: ClubCreditSettingsRow }>(
        '/api/club/credits/settings',
        {},
        clubId,
      );
      setForm({ ...empty, ...res.settings });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const setNum = (key: keyof ClubCreditSettingsRow, value: string) => {
    const n = Number(value);
    setForm((f) => ({ ...f, [key]: Number.isFinite(n) ? n : 0 }));
  };

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setOk('');
    try {
      const res = await authFetch<{ settings: ClubCreditSettingsRow }>(
        '/api/club/credits/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            creditMode: form.creditMode,
            percentEveryCredits: form.percentEveryCredits,
            percentDiscountValue: form.percentDiscountValue,
            moneyPerCredit: form.moneyPerCredit,
            creditSenderOnRegister: form.creditSenderOnRegister,
            creditReceiverOnRegister: form.creditReceiverOnRegister,
            creditSenderOnFriendOfFriend: form.creditSenderOnFriendOfFriend,
            creditMembership: form.creditMembership,
            creditSubscription: form.creditSubscription,
            subscriptionTiersJson: form.subscriptionTiersJson || '[]',
            useForMembership: form.useForMembership,
            useForSubscriptions: form.useForSubscriptions,
            useForServices: form.useForServices,
            useForProducts: form.useForProducts,
            useForSpecialAccounts: form.useForSpecialAccounts,
          }),
        },
        clubId,
      );
      setForm({ ...empty, ...res.settings });
      setOk('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-500 text-sm py-8">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading settings…
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <h2 className="text-base font-semibold text-gray-900 mb-1">Club Credit Settings</h2>
      <p className="text-sm text-gray-600 mb-4">
        How credits are earned and where they can be spent for this club. Assigned credits
        discount member pay links (% every X credits, or money per credit) for the categories
        enabled below.
      </p>
      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}
      {ok ? <p className="text-sm text-green-700 mb-3">{ok}</p> : null}

      <form onSubmit={onSave} className="w-full max-w-3xl space-y-6">
        <fieldset className="border border-gray-200 rounded-lg p-4">
          <legend className="px-1 text-sm font-semibold text-gray-800">Credit value</legend>
          <div className="flex flex-wrap gap-4 mb-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="creditMode"
                checked={form.creditMode === 'percent_discount'}
                onChange={() => setForm((f) => ({ ...f, creditMode: 'percent_discount' }))}
              />
              % discount every X credits
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="creditMode"
                checked={form.creditMode === 'money_voucher'}
                onChange={() => setForm((f) => ({ ...f, creditMode: 'money_voucher' }))}
              />
              Money vouchers
            </label>
          </div>
          {form.creditMode === 'percent_discount' ? (
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-sm">
                Every (credits)
                <input
                  type="number"
                  value={form.percentEveryCredits}
                  onChange={(e) => setNum('percentEveryCredits', e.target.value)}
                  className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
                />
              </label>
              <label className="text-sm">
                Discount %
                <input
                  type="number"
                  step="0.01"
                  value={form.percentDiscountValue}
                  onChange={(e) => setNum('percentDiscountValue', e.target.value)}
                  className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
                />
              </label>
            </div>
          ) : (
            <label className="text-sm block">
              Money per credit
              <input
                type="number"
                step="0.01"
                value={form.moneyPerCredit}
                onChange={(e) => setNum('moneyPerCredit', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
          )}
        </fieldset>

        <fieldset className="border border-gray-200 rounded-lg p-4">
          <legend className="px-1 text-sm font-semibold text-gray-800">Earn rules</legend>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-sm">
              Credits to invite sender on registration
              <input
                type="number"
                value={form.creditSenderOnRegister}
                onChange={(e) => setNum('creditSenderOnRegister', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
            <label className="text-sm">
              Credits to registering member
              <input
                type="number"
                value={form.creditReceiverOnRegister}
                onChange={(e) => setNum('creditReceiverOnRegister', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
            <label className="text-sm">
              Credits to sender on friend-of-friend
              <input
                type="number"
                value={form.creditSenderOnFriendOfFriend}
                onChange={(e) => setNum('creditSenderOnFriendOfFriend', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
            <label className="text-sm">
              Membership credits
              <input
                type="number"
                value={form.creditMembership}
                onChange={(e) => setNum('creditMembership', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
            <label className="text-sm sm:col-span-2">
              Subscription / course credits
              <input
                type="number"
                value={form.creditSubscription}
                onChange={(e) => setNum('creditSubscription', e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2"
              />
            </label>
            <label className="text-sm sm:col-span-2">
              Subscription day tiers (JSON)
              <span className="block text-xs text-gray-500 font-normal mb-1">
                Example: [{`{"days":30,"credits":20}`}, {`{"days":90,"credits":50}`}]
              </span>
              <textarea
                value={form.subscriptionTiersJson}
                onChange={(e) => setForm((f) => ({ ...f, subscriptionTiersJson: e.target.value }))}
                rows={3}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>
        </fieldset>

        <fieldset className="border border-gray-200 rounded-lg p-4">
          <legend className="px-1 text-sm font-semibold text-gray-800">Spend credits on</legend>
          <div className="grid sm:grid-cols-2 gap-2">
            {(
              [
                ['useForMembership', 'Membership'],
                ['useForSubscriptions', 'Subscriptions'],
                ['useForServices', 'Services'],
                ['useForProducts', 'Products'],
                ['useForSpecialAccounts', 'Special Accounts / ID cards'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-800">
                <input
                  type="checkbox"
                  checked={Boolean(form[key])}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-medium rounded bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </div>
  );
}
