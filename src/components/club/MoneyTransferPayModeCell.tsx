'use client';

import { isMoneyTransferPayMode } from '@/lib/procedures/moneyTransferShared';
import { payModeLabel } from '@/lib/procedures/payModes';

type Props = {
  payMod: unknown;
  onOpen?: () => void;
};

/** Violet clickable Pay mode cell for Money Transfer archive rows. */
export default function MoneyTransferPayModeCell({ payMod, onOpen }: Props) {
  const label = payMod ? payModeLabel(String(payMod)) || String(payMod) : '-';
  if (!isMoneyTransferPayMode(payMod)) {
    return <span>{label}</span>;
  }
  // Show "Money Transfer" when the stored value is still legacy "Bank transfer".
  const display =
    /bank\s*transfer/i.test(label) || /bank_transfer/i.test(String(payMod ?? ''))
      ? 'Money Transfer'
      : label;

  if (!onOpen) {
    return <span className="font-semibold text-violet-700">{display}</span>;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="font-semibold text-violet-700 underline-offset-2 hover:underline"
      title="View Money Transfer data sent by the member"
    >
      {display}
    </button>
  );
}
