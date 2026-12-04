import { useEffect, useId, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { Info } from 'lucide-react';
import { EDIT_PITCH_HELP_KEY, EDIT_PITCH_HELP_LABELS, EDIT_PITCH_HELP_TEXT } from '@/constants/editPitchHelpLongText';
import { useLanguage } from '@/contexts/LanguageContext';
import { getAuthHeaders, getAuthToken, getUserInfo } from '@/utils/auth.utils';
import { longTextDisplayHtml } from '@/utils/richTextTranslation';
import { normalizeToolsLanguage } from '@/utils/toolsProfileLanguage';
import { secondaryAction } from './WhiteboardLayout';

export default function EditPitchHelp() {
  const { currentLanguage } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [profileLanguage, setProfileLanguage] = useState<string>();
  const [translation, setTranslation] = useState<{ language: string; text: string }>();
  const language = normalizeToolsLanguage(profileLanguage || currentLanguage);
  const labels = EDIT_PITCH_HELP_LABELS[language];
  const body = translation?.language === language ? translation.text : EDIT_PITCH_HELP_TEXT[language];

  useEffect(() => {
    if (!open || !getAuthToken()) return;
    const controller = new AbortController();
    void fetch('/api/user/profile', { headers: getAuthHeaders(), signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as { settings?: { language?: string } } : null)
      .then((profile) => {
        if (profile?.settings?.language && !controller.signal.aborted) {
          setProfileLanguage(profile.settings.language);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch(`/api/translations?lang=${encodeURIComponent(language)}`, { signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as {
        strings?: Record<string, Record<string, string>>;
      } : null)
      .then((data) => {
        if (!controller.signal.aborted) {
          const text = data?.strings?.[language]?.[EDIT_PITCH_HELP_KEY]?.trim();
          setTranslation(text ? { language, text } : undefined);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [language, open]);

  function openHelp() {
    const user = getUserInfo() as { language?: string } | null;
    setProfileLanguage(typeof user?.language === 'string' ? user.language : undefined);
    dialog.current?.showModal();
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        aria-label={labels.title}
        aria-haspopup="dialog"
        title={labels.title}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-violet-800 hover:bg-violet-100"
        onClick={openHelp}
      >
        <Info size={19} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        lang={language}
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        className="max-h-[85vh] w-[min(92vw,34rem)] rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-bold">{labels.title}</h2>
          <button type="button" className={secondaryAction} onClick={() => dialog.current?.close()}>
            {labels.close}
          </button>
        </div>
        {open && (
          <div
            className="space-y-3 text-sm leading-relaxed text-slate-700 [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5"
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(longTextDisplayHtml(body)) }}
          />
        )}
      </dialog>
    </>
  );
}
