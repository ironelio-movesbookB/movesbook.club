'use client';

import { useEffect, useRef, useState } from 'react';
import { SUBJECT_DOC_TYPES, type SubjectDocType, type SubjectPairDto } from '@/lib/subjects/subjectConstants';
import { subjectIconSrc, uploadSubjectIcon } from '@/lib/subjects/subjectClient';
import SubjectPairsDropdown from '@/components/subjects/admin/SubjectPairsDropdown';

export type SubjectMetaValues = {
  code: string;
  pairs: SubjectPairDto[];
  iconPath: string | null;
  /** Large picture of the Subject (right side of the editor). */
  picturePath: string | null;
  docType: SubjectDocType;
  url: string;
  title: string;
  subtitle: string;
};

export const EMPTY_SUBJECT_META: SubjectMetaValues = {
  code: '',
  pairs: [],
  iconPath: null,
  picturePath: null,
  docType: 'document',
  url: '',
  title: '',
  subtitle: '',
};

type Props = {
  initial?: SubjectMetaValues;
  /** Receives the values with icon and picture already uploaded. Throw to show an error. */
  onSubmit: (values: SubjectMetaValues) => Promise<void>;
  onCancel: () => void;
  compact?: boolean;
};

const labelCls = 'pt-1.5 text-right text-[15px] text-gray-700';
const inputCls =
  'w-full rounded-sm border border-gray-300 px-2 py-1.5 text-sm text-gray-900 focus:border-blue-400 focus:outline-none';
const pictureBtnCls =
  'rounded border-2 border-red-600 bg-white px-4 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40';

/** Object URL for a chosen file, revoked when it changes. */
function useFilePreview(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url;
}

/**
 * Create a New Subject / Edit Subject form: the FAQ form plus a picture (right side,
 * "Add picture" / "Remove") and several Section - SubSections.
 */
export default function SubjectMetaForm({ initial = EMPTY_SUBJECT_META, onSubmit, onCancel, compact }: Props) {
  const [values, setValues] = useState<SubjectMetaValues>(initial);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [pictureFile, setPictureFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pictureInput = useRef<HTMLInputElement>(null);

  const iconPreview = useFilePreview(iconFile) ?? subjectIconSrc(values.iconPath);
  const picturePreview = useFilePreview(pictureFile) ?? subjectIconSrc(values.picturePath);

  const set = <K extends keyof SubjectMetaValues>(key: K, value: SubjectMetaValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const removePicture = () => {
    setPictureFile(null);
    set('picturePath', null);
    if (pictureInput.current) pictureInput.current.value = '';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!values.code.trim()) return setError('Code is required');
    if (!values.pairs.length) return setError('Select at least one Section - SubSection');
    setSaving(true);
    try {
      const iconPath = iconFile ? await uploadSubjectIcon(iconFile) : values.iconPath;
      const picturePath = pictureFile ? await uploadSubjectIcon(pictureFile) : values.picturePath;
      await onSubmit({ ...values, iconPath, picturePath });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  return (
    <form onSubmit={submit}>
      <div className={`flex flex-col gap-6 ${compact ? '' : 'lg:flex-row lg:items-start'}`}>
        <div className={`grid min-w-0 flex-1 grid-cols-[150px_minmax(0,1fr)] gap-x-6 gap-y-3 ${compact ? '' : 'max-w-3xl'}`}>
          <label htmlFor="subject-code" className={labelCls}>Code</label>
          <input
            id="subject-code"
            className={`${inputCls} bg-[#e8f0fe]`}
            value={values.code}
            maxLength={100}
            onChange={(e) => set('code', e.target.value)}
          />

          <label htmlFor="subject-pair" className={labelCls}>Section - SubSection</label>
          <SubjectPairsDropdown id="subject-pair" value={values.pairs} onChange={(pairs) => set('pairs', pairs)} />

          <label htmlFor="subject-icon" className={labelCls}>Icon</label>
          <div className="flex flex-wrap items-start gap-4">
            <input
              id="subject-icon"
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              className="text-sm"
              onChange={(e) => setIconFile(e.target.files?.[0] ?? null)}
            />
            {iconPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={iconPreview} alt="Icon preview" className="h-24 w-24 rounded border border-gray-200 object-contain" />
            ) : null}
          </div>

          <label htmlFor="subject-doctype" className={labelCls}>Doc Type</label>
          <select
            id="subject-doctype"
            className={inputCls}
            value={values.docType}
            onChange={(e) => set('docType', e.target.value as SubjectDocType)}
          >
            {SUBJECT_DOC_TYPES.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>

          <label htmlFor="subject-url" className={labelCls}>Enter Url</label>
          <input
            id="subject-url"
            className={inputCls}
            value={values.url}
            placeholder="https://movesbook.com"
            maxLength={1000}
            onChange={(e) => set('url', e.target.value)}
          />

          <label htmlFor="subject-title" className={labelCls}>Variable Title</label>
          <input
            id="subject-title"
            className={inputCls}
            value={values.title}
            placeholder="Mypagetitle"
            maxLength={500}
            onChange={(e) => set('title', e.target.value)}
          />

          <label htmlFor="subject-subtitle" className={labelCls}>Variable Subtitle</label>
          <input
            id="subject-subtitle"
            className={inputCls}
            value={values.subtitle}
            placeholder="Mypagesubtitle"
            maxLength={500}
            onChange={(e) => set('subtitle', e.target.value)}
          />
        </div>

        {/* Picture of the Subject (client request: box on the right + Add picture / Remove). */}
        <div className={`flex shrink-0 flex-col items-center gap-3 ${compact ? '' : 'lg:w-[440px]'}`}>
          <div className="flex aspect-[3/2] w-full max-w-[440px] items-center justify-center overflow-hidden border-2 border-red-600 bg-white">
            {picturePreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picturePreview} alt="Subject picture" className="h-full w-full object-contain" />
            ) : (
              <span className="text-sm text-gray-400">No picture</span>
            )}
          </div>
          <input
            ref={pictureInput}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            className="hidden"
            onChange={(e) => setPictureFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex gap-4">
            <button type="button" onClick={() => pictureInput.current?.click()} className={pictureBtnCls}>
              Add picture
            </button>
            <button type="button" onClick={removePicture} disabled={!picturePreview} className={pictureBtnCls}>
              Remove
            </button>
          </div>
        </div>
      </div>

      {error ? <p className="mt-3 text-center text-sm text-red-700">{error}</p> : null}

      <div className="mt-6 flex justify-center gap-5">
        <button
          type="submit"
          disabled={saving}
          className="rounded border border-red-800 bg-[#e53935] px-4 py-1.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-red-800 bg-[#e53935] px-4 py-1.5 text-sm font-bold text-white hover:bg-red-700"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
