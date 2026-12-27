'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  COST_RECOVERY_CASES,
  COST_RECOVERY_TYPES,
  COST_RECOVERY_VERSIONS,
  type CostRecoveryCaseId,
  type CostRecoveryType,
  type CostRecoveryVersion,
} from '@/lib/admin/costRecoveryTypes';

type Props = {
  type: CostRecoveryType;
  sourceVersion: CostRecoveryVersion;
  sourceCase: CostRecoveryCaseId;
  onClose: () => void;
  onConfirm: (target: { version: CostRecoveryVersion; caseId: CostRecoveryCaseId }) => void;
};

export default function CostRecoveryCopyColumnModal({
  type,
  sourceVersion,
  sourceCase,
  onClose,
  onConfirm,
}: Props) {
  const typeMeta = COST_RECOVERY_TYPES.find((t) => t.id === type);
  const sourceVersionLabel = COST_RECOVERY_VERSIONS.find((v) => v.id === sourceVersion)?.label ?? sourceVersion;
  const sourceCaseLabel = COST_RECOVERY_CASES.find((c) => c.id === sourceCase)?.label ?? sourceCase;

  const [targetVersion, setTargetVersion] = useState<CostRecoveryVersion>(() => {
    const other = COST_RECOVERY_VERSIONS.find((v) => v.id !== sourceVersion);
    return other?.id ?? sourceVersion;
  });
  const [targetCase, setTargetCase] = useState<CostRecoveryCaseId>(sourceCase);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sameTarget = targetVersion === sourceVersion && targetCase === sourceCase;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cost-recovery-copy-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-gray-300 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h3 id="cost-recovery-copy-title" className="text-base font-bold text-gray-900">
            Copy column — {typeMeta?.label ?? type}
          </h3>
          <button
            type="button"
            aria-label="Close"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-4 py-4 text-sm text-gray-800">
          <p>
            Copy <b>Cost</b> and all language <b>Plan N°</b> (Plan € recalculates) from{' '}
            <b>
              Version {sourceVersionLabel} · {sourceCaseLabel}
            </b>{' '}
            into:
          </p>

          <label className="block">
            <span className="mb-1 block font-semibold">Target version</span>
            <select
              value={targetVersion}
              onChange={(e) => setTargetVersion(e.target.value as CostRecoveryVersion)}
              className="w-full rounded border border-gray-300 bg-white px-3 py-2"
            >
              {COST_RECOVERY_VERSIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  Version {v.label}
                  {v.id === sourceVersion ? ' (current)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block font-semibold">Target case</span>
            <select
              value={targetCase}
              onChange={(e) => setTargetCase(e.target.value as CostRecoveryCaseId)}
              className="w-full rounded border border-gray-300 bg-white px-3 py-2"
            >
              {COST_RECOVERY_CASES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                  {c.id === sourceCase && targetVersion === sourceVersion ? ' (current)' : ''}
                </option>
              ))}
            </select>
          </label>

          {sameTarget ? (
            <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              Choose a different version and/or case. Copying onto the same grid does nothing.
            </p>
          ) : (
            <p className="rounded border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
              Destination:{' '}
              <b>
                Version {COST_RECOVERY_VERSIONS.find((v) => v.id === targetVersion)?.label} ·{' '}
                {COST_RECOVERY_CASES.find((c) => c.id === targetCase)?.label}
              </b>
              . Real values are not copied.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-200 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-gray-300 bg-white px-4 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={sameTarget}
            onClick={() => onConfirm({ version: targetVersion, caseId: targetCase })}
            className="rounded border border-gray-600 bg-[#3a3a3a] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            Copy
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
