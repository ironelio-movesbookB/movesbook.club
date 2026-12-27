'use client';

/** What a shared link of the Subscription Packages table shows. */
export type ShareScope = 'current' | 'all';

/** Title of the shared Special Packages, for messages and mails. */
export function shareScopeTitle(scope: ShareScope, courseName: string): string {
  if (scope === 'all') return 'Special Packages of all the courses';
  return courseName ? `Special Packages of ${courseName}` : 'Special Packages';
}

/** "Share" / "Get link": share only the course shown or all the courses with Special Packages. */
export default function ShareScopeChoice({
  value,
  onChange,
  courseName,
  coursesCount,
  disabled = false
}: {
  value: ShareScope;
  onChange: (scope: ShareScope) => void;
  courseName: string;
  coursesCount: number;
  disabled?: boolean;
}) {
  const option = (scope: ShareScope, label: string, hint: string) => (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${
        value === scope ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'
      } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
    >
      <input
        type="radio"
        name="share-scope"
        className="mt-0.5 h-4 w-4 accent-blue-600"
        checked={value === scope}
        disabled={disabled}
        onChange={() => onChange(scope)}
      />
      <span>
        <span className="block font-semibold text-gray-900">{label}</span>
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
    </label>
  );

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">The link must include</legend>
      {option(
        'current',
        'Only the current Special Packages',
        courseName ? `The Special Packages of "${courseName}" shown now` : 'The Special Packages shown now'
      )}
      {option(
        'all',
        'All the Special Packages of all the courses',
        `${coursesCount} ${coursesCount === 1 ? 'course' : 'courses'} with Special Packages, browsed with the arrows`
      )}
    </fieldset>
  );
}
