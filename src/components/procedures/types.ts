import React from 'react';
import type { Member, Column } from '@/types/clubTable';
import type { TaxDocumentFormValues } from './TaxDocumentModal';

export type { Member, Column };

export type ProcedureTab = {
  id: string;
  label: string;
  href?: string;
  /** When set, renders as a button (e.g. Pay deadlines selected). */
  onClick?: () => void;
  disabled?: boolean;
};

export type ProcedureArchiveShellProps = {
  title: string;
  activeTab: string;
  tabs: ProcedureTab[];
  headerAction?: React.ReactNode;
  /** Extra content on the right of the tabs row (e.g. Display also paid). */
  tabsTrailing?: React.ReactNode;
  /** Renders instead of the `tabs` list when the tab row needs custom buttons/handlers. */
  tabActions?: React.ReactNode;
  error?: string;
  footerHint?: string;
  children: React.ReactNode;
  pagination?: React.ReactNode;
  /** Optional member info to display in the header. */
  member?: {
    name: string;
    image?: string | null;
  };
};

export type PaymentFormValues = {
  amountPaid: number;
  paymentDate: string;
  notes: string;
  createReceipt: boolean;
  receiptNumber: string;
  payMode?: string;
  operatorId?: string;
  operatorPassword?: string;
  taxDocument?: TaxDocumentFormValues;
};

export type PaymentFormProps = {
  maxAmount: number;
  memberName: string;
  totalAmount: number;
  disabled?: boolean;
  saving?: boolean;
  error?: string;
  success?: string;
  /** Return false when the payment was not saved (keep Payment IN / receipt draft). */
  onSubmit: (values: PaymentFormValues) => Promise<boolean | void>;
  /**
   * Product selling: PayPal / Stripe / bank transfer etc. open the send-link
   * module instead of archiving the payment immediately.
   */
  onRequestSendLink?: (values: PaymentFormValues) => void;
  onCancel?: () => void;
  cancelLabel?: string;
  /** Product selling: payment mode, operator password and the receipt popup. */
  sellingPayment?: {
    memberName: string;
    operators: { id: string; name: string }[];
    defaultOperatorId?: string | null;
    passwordRequired?: boolean;
  };
};
