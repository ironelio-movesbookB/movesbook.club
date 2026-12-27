'use client';

import {
  EXPENSE_ICON_OPTIONS,
  type ExpenseIconName,
  isPackageExpenseIcon,
} from '@/components/admin/subscriptions/PackageSeparatorIcon';

type PackageSeparatorIconPickerProps = {
  value: string;
  onChange: (icon: string) => void;
};

export function PackageSeparatorIconPicker({
  value,
  onChange,
}: PackageSeparatorIconPickerProps) {
  const selectedIcon = isPackageExpenseIcon(value) ? value : null;
  const selectedOption = EXPENSE_ICON_OPTIONS.find((item) => item.value === selectedIcon);

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 block text-sm text-gray-700">Icon</legend>
      <div className="grid max-h-56 grid-cols-8 gap-2 overflow-y-auto rounded border border-gray-300 bg-white p-2">
        {EXPENSE_ICON_OPTIONS.map(({ value: iconValue, label, Icon }) => {
          const selected = selectedIcon === iconValue;
          return (
            <button
              key={iconValue}
              type="button"
              onClick={() => onChange(iconValue)}
              aria-label={label}
              aria-pressed={selected}
              title={label}
              className={`flex aspect-square min-w-0 items-center justify-center rounded-md border transition ${
                selected
                  ? 'border-gray-900 bg-gray-900 text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
              }`}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </button>
          );
        })}
      </div>
      <div className="flex min-h-5 items-center justify-between gap-3">
        <span className="text-xs text-gray-500">
          {selectedOption ? `${selectedOption.label} selected` : 'No icon selected'}
        </span>
        {selectedIcon ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-xs font-semibold text-gray-600 hover:text-gray-950"
          >
            Clear
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}

export type { ExpenseIconName };
