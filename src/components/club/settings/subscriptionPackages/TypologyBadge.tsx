/** Name of the typology (course) of the list price, shown next to the page title. */
export default function TypologyBadge({ name }: { name?: string | null }) {
  const label = name?.trim();
  if (!label) return null;
  return (
    <span
      className="inline-flex max-w-full items-center truncate rounded-md bg-green-800 px-3 py-1 text-lg font-bold text-white shadow-sm"
      title={`Typology / course: ${label}`}
    >
      {label}
    </span>
  );
}
