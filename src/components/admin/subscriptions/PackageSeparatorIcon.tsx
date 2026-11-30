'use client';

import {
  ExpenseCategoryIcon,
  EXPENSE_ICON_OPTIONS,
  type ExpenseIconName,
} from '@/components/club/expenses/ExpenseCategoryIcon';

export function isPackageExpenseIcon(value: string | null | undefined): value is ExpenseIconName {
  if (!value) return false;
  return EXPENSE_ICON_OPTIONS.some((item) => item.value === value);
}

/** Renders a separator icon (expense picker name or free-text/emoji fallback). */
export function PackageSeparatorIcon({
  icon,
  className = 'h-4 w-4',
  titleColor,
}: {
  icon: string | null | undefined;
  className?: string;
  titleColor?: string;
}) {
  if (!icon) return null;
  if (isPackageExpenseIcon(icon)) {
    return (
      <span className="inline-flex shrink-0 items-center" style={{ color: titleColor }}>
        <ExpenseCategoryIcon name={icon} className={className} />
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center text-sm" style={{ color: titleColor }}>
      {icon}
    </span>
  );
}

export { EXPENSE_ICON_OPTIONS };
export type { ExpenseIconName };
