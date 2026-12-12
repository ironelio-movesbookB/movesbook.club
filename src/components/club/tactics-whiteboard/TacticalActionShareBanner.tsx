'use client';

import { useEffect, useRef, useState } from 'react';
import LinkChannelModal from '@/components/club/LinkChannelModal';
import { useLanguage } from '@/contexts/LanguageContext';
import PublicLinkBanner from '@/components/club/sponsors/PublicLinkBanner';
import type { TacticalShareDetails, TacticalShareRecipient } from '@/lib/club/tacticalActionShareMessage';
import { tacticalShareMessage } from '@/lib/club/tacticalActionShareMessage';
import { isValidShareEmail } from '@/lib/shareEmail';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { inSelectedWorkspace, tacticalActionEndpoint } from './tacticalActionClient';
import { secondaryAction } from './WhiteboardLayout';

const TEXT = {
  en: {
    title: 'Send the Tactical Plan link',
    question: (name: string) => `How would you like to share “${name}”?`,
    email: 'Email (Mail)',
    phone: 'Phone (WhatsApp, SMS)',
    invalidEmail: 'Enter a valid email address for Mail.',
    mailFailed: 'No emails were sent. Check the recipient addresses or try again.',
    mailed: (recipient: string) => `Tactical Plan link emailed to ${recipient}.`,
    mailResult: (sent: number, failed: number, skipped: number) =>
      `Sent: ${sent}. Failed: ${failed}. Skipped (invalid email): ${skipped}.`,
    sentBy: (channel: string) => `Opened ${channel} to share the Tactical Plan link.`,
    failed: 'Could not send the Tactical Plan link.',
    creating: 'Preparing to share…',
    group: 'Group',
    chooseGroup: 'Choose an archive group',
    athletes: 'Athletes',
    loadingAthletes: 'Loading athletes…',
    noAthletes: 'There are no current members in this group.',
    membersFailed: 'Could not load the athletes.',
    chooseAthletes: 'Select one or more athletes.',
    multiMailOnly: 'For multiple athletes, use Mail. Each athlete gets a separate, personalized message.',
    close: 'Close',
    footer: 'The recipient can open the link to view the Tactical Plan without signing in.',
  },
  it: {
    title: 'Invia il link del piano tattico',
    question: (name: string) => `Come vuoi condividere “${name}”?`,
    email: 'Email (Mail)',
    phone: 'Telefono (WhatsApp, SMS)',
    invalidEmail: 'Inserisci un indirizzo email valido per Mail.',
    mailFailed: 'Nessuna email inviata. Controlla gli indirizzi dei destinatari o riprova.',
    mailed: (recipient: string) => `Link del piano tattico inviato a ${recipient}.`,
    mailResult: (sent: number, failed: number, skipped: number) =>
      `Inviate: ${sent}. Non riuscite: ${failed}. Saltate (email non valida): ${skipped}.`,
    sentBy: (channel: string) => `Aperto ${channel} per condividere il link del piano tattico.`,
    failed: 'Impossibile inviare il link del piano tattico.',
    creating: 'Preparazione della condivisione…',
    group: 'Gruppo',
    chooseGroup: 'Seleziona un gruppo dell’archivio',
    athletes: 'Atleti',
    loadingAthletes: 'Caricamento degli atleti…',
    noAthletes: 'Non ci sono membri attivi in questo gruppo.',
    membersFailed: 'Impossibile caricare gli atleti.',
    chooseAthletes: 'Seleziona uno o più atleti.',
    multiMailOnly: 'Per più atleti, usa Mail. Ogni atleta riceve un messaggio personalizzato.',
    close: 'Chiudi',
    footer: 'Il destinatario può aprire il link per vedere il piano tattico senza accedere.',
  },
};

export default function TacticalActionShareBanner({ id, name, workspaceId, onClose }: {
  id: string;
  name: string;
  workspaceId?: string | null;
  onClose: () => void;
}) {
  const banner = useRef<HTMLElement>(null);
  const { currentLanguage } = useLanguage();
  const t = TEXT[currentLanguage === 'it' ? 'it' : 'en'];
  const [shareUrl, setShareUrl] = useState('');
  const [notice, setNotice] = useState('');
  const [path, setPath] = useState('');
  const [error, setError] = useState('');
  const [share, setShare] = useState<TacticalShareDetails>();
  const [groupId, setGroupId] = useState('');
  const [members, setMembers] = useState<TacticalShareRecipient[]>();
  const [memberError, setMemberError] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const shareEndpoint = `${tacticalActionEndpoint(id)}/share`;
  const shareOpen = Boolean(shareUrl);

  useEffect(() => {
    const trigger = document.activeElement;
    banner.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPath('');
    setShareUrl('');
    setError('');
    void clubApiFetch<{ path: string; share: TacticalShareDetails }>(inSelectedWorkspace(shareEndpoint, workspaceId), {
      method: 'POST',
      signal: controller.signal,
    })
      .then(({ path, share }) => {
        if (controller.signal.aborted) return;
        setPath(path);
        setShare(share);
        setGroupId(share.defaultGroupId);
        setShareUrl(new URL(path, window.location.origin).href);
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [shareEndpoint, workspaceId]);

  useEffect(() => {
    if (!shareOpen || !groupId) return;
    const controller = new AbortController();
    setMembers(undefined);
    setMemberError('');
    const endpoint = `${shareEndpoint}?groupId=${encodeURIComponent(groupId)}`;
    void clubApiFetch<{ members: TacticalShareRecipient[] }>(inSelectedWorkspace(endpoint, workspaceId), {
      signal: controller.signal,
    })
      .then(({ members }) => { if (!controller.signal.aborted) setMembers(members); })
      .catch(() => { if (!controller.signal.aborted) setMemberError(t.membersFailed); });
    return () => controller.abort();
  }, [groupId, shareOpen, shareEndpoint, workspaceId, t.membersFailed]);

  function chooseGroup(nextId: string) {
    setMembers(undefined);
    setMemberError('');
    setSelectedIds([]);
    setGroupId(nextId);
  }

  const selected = members?.filter(({ id }) => selectedIds.includes(id)) ?? [];
  const single = selected.length === 1 ? selected[0] : undefined;
  const emails = selected.map(({ email }) => email).filter(isValidShareEmail);
  const inputClass = 'mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900';

  return (
    <section ref={banner} tabIndex={-1} id="tactical-action-share" aria-label="Share Tactical Action" className="mb-4 space-y-2">
      {path ? (
        <PublicLinkBanner
          title="Share Tactical Action"
          description={`Anyone with this link can watch “${name}” and view its saved frames and tactical document.`}
          path={path}
          qrFileName="tactical-action-qr"
          localQr
          onShare={(url) => {
            setNotice('');
            chooseGroup(share?.defaultGroupId ?? '');
            setShareUrl(url);
          }}
        />
      ) : error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : (
        <p role="status" className="text-sm text-slate-600">Preparing share link…</p>
      )}
      {notice && <p role="status" className="text-sm text-slate-700">{notice}</p>}
      <button type="button" className={secondaryAction} onClick={onClose}>Close sharing</button>
      {share && (
        <LinkChannelModal
          open={shareOpen}
          copy={{ ...t, question: t.question(name) }}
          initialPhone={single?.phone}
          selectedRecipients={groupId ? { count: selected.length, emails } : undefined}
          onClose={() => setShareUrl('')}
          onSent={(message) => { setShareUrl(''); setNotice(message); }}
          recipientPicker={share.groups.length > 0 && (
            <div className="mt-4 space-y-2">
              <label className="block text-xs font-semibold text-gray-700">
                {t.group}
                <select
                  className={inputClass}
                  value={groupId}
                  onChange={(event) => chooseGroup(event.target.value)}
                >
                  <option value="">{t.chooseGroup}</option>
                  {share.groups.map(({ id, name, memberCount }) => (
                    <option key={id} value={id}>{name} ({memberCount})</option>
                  ))}
                </select>
              </label>
              {groupId && (
                memberError ? <p role="alert" className="text-xs text-red-600">{memberError}</p>
                  : !members ? <p role="status" className="text-xs text-gray-600">{t.loadingAthletes}</p>
                  : members.length === 0 ? <p className="text-xs text-gray-600">{t.noAthletes}</p>
                  : (
                    <fieldset className="min-w-0">
                      <legend className="mb-1 text-xs font-semibold text-gray-700">{t.athletes}</legend>
                      <div className="max-h-36 space-y-1 overflow-y-auto rounded border border-gray-300 p-2">
                        {members.map((person) => (
                          <label key={person.id} className="flex items-center gap-2 text-sm text-gray-800">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(person.id)}
                              onChange={(event) => {
                                const checked = event.target.checked;
                                setSelectedIds((ids) => checked ? [...ids, person.id] : ids.filter((id) => id !== person.id));
                              }}
                            />
                            {person.name}
                          </label>
                        ))}
                      </div>
                      {selected.length === 0 && <p className="mt-1 text-xs text-gray-600">{t.chooseAthletes}</p>}
                      {selected.length > 1 && <p className="mt-1 text-xs text-gray-600">{t.multiMailOnly}</p>}
                    </fieldset>
                  )
              )}
            </div>
          )}
          sendLink={async (channel, email) => {
            const message = tacticalShareMessage(share.language, share.coachName, single?.firstName ?? '', shareUrl);
            if (channel !== 'mail') return { url: shareUrl, message };
            const result = await clubApiFetch<{ sent: number; failed: number; skipped: number }>(
              inSelectedWorkspace(shareEndpoint, workspaceId), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(groupId ? { groupId, memberIds: selected.map(({ id }) => id) } : { email }),
              },
            );
            if (!result.sent) throw new Error(t.mailFailed);
            return {
              url: shareUrl,
              message,
              emailed: true,
              notice: groupId ? t.mailResult(result.sent, result.failed, result.skipped) : undefined,
            };
          }}
        />
      )}
    </section>
  );
}
