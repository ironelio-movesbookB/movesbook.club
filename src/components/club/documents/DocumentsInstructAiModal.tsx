'use client';

import { Sparkles, X } from 'lucide-react';

type DocRef = { id: string; title: string };

type Props = {
  open: boolean;
  docs: DocRef[];
  instruction: string;
  saving?: boolean;
  error?: string;
  onInstructionChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
};

/** Instruct AI for a selected set of documents (admin or public shared page). */
export default function DocumentsInstructAiModal({
  open,
  docs,
  instruction,
  saving = false,
  error = '',
  onInstructionChange,
  onClose,
  onSave,
}: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="documents-instruct-ai-title"
        className="relative w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="absolute right-3 top-3 text-gray-400 hover:text-black disabled:opacity-50"
          aria-label="Close"
        >
          <X size={18} />
        </button>
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-red-700" />
          <h2 id="documents-instruct-ai-title" className="text-lg font-semibold text-gray-900">
            Instruct AI
          </h2>
        </div>
        <p className="mb-3 text-sm text-gray-600">
          Movesbook AI will use only the documents listed below when answering about this club.
        </p>
        {docs.length === 0 ? (
          <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Select one or more documents first.
          </p>
        ) : (
          <ul className="mb-3 max-h-40 list-disc space-y-1 overflow-y-auto rounded border border-gray-200 bg-gray-50 px-5 py-2 text-sm text-gray-800">
            {docs.map((doc) => (
              <li key={doc.id}>{doc.title}</li>
            ))}
          </ul>
        )}
        <label className="mb-1 block text-sm font-medium text-gray-700">
          Instruction for AI
        </label>
        <textarea
          value={instruction}
          onChange={(e) => onInstructionChange(e.target.value)}
          rows={5}
          disabled={saving || docs.length === 0}
          placeholder="Example: Prefer these documents when members ask about club rules and prices."
          className="mb-3 w-full resize-none rounded border border-gray-400 px-3 py-2 text-sm text-gray-900 disabled:bg-gray-100"
        />
        {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded border border-gray-400 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || docs.length === 0 || !instruction.trim()}
            className="rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save instruction'}
          </button>
        </div>
      </div>
    </div>
  );
}
