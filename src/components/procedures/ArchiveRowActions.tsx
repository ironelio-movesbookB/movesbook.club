'use client';

import { useCallback, useRef, useState } from 'react';
import { Eye, Pencil, Printer, Trash2 } from 'lucide-react';
import AdminPasswordConfirmModal from '@/components/club/AdminPasswordConfirmModal';

/**
 * Every archive row edit/delete must be re-authenticated with the operator's own
 * password, so the gate holds the pending action until the modal verifies.
 */
export function usePasswordGate() {
  const [isOpen, setIsOpen] = useState(false);
  const pending = useRef<((password: string) => void) | null>(null);

  const request = useCallback((action: (password: string) => void) => {
    pending.current = action;
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    pending.current = null;
    setIsOpen(false);
  }, []);

  const confirm = useCallback((password: string) => {
    const action = pending.current;
    pending.current = null;
    setIsOpen(false);
    action?.(password);
  }, []);

  const modal = (
    <AdminPasswordConfirmModal isOpen={isOpen} onClose={close} onVerified={confirm} />
  );

  return { request, modal };
}

export function EditRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="text-blue-600 hover:text-blue-800"
      title="Edit"
      aria-label="Edit"
    >
      <Pencil className="w-4 h-4" />
    </button>
  );
}

export function DeleteRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="text-red-500 hover:text-red-700"
      title="Delete"
      aria-label="Delete"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
}

export function CancelRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="text-red-700 hover:text-red-900"
      title="Cancel payment"
      aria-label="Cancel payment"
    >
      CANCEL
    </button>
  );
}

/** Opens the receipt PDF in a new tab. */
export function ViewPdfRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="text-teal-700 hover:text-teal-900"
      title="Open the PDF"
      aria-label="Open the PDF"
    >
      <Eye className="w-4 h-4" />
    </button>
  );
}

/** Prints the receipt the recipient of an OUT payment signs for acceptance. */
export function PrintRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="text-gray-700 hover:text-black"
      title="Print receipt for signature"
      aria-label="Print receipt for signature"
    >
      <Printer className="w-4 h-4" />
    </button>
  );
}
