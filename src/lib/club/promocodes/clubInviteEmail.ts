import { sendIonosEmail } from '@/lib/ionosEmail';
import { coercePublicOrigin } from '@/lib/siteUrl';

export type ClubInviteLang = 'en' | 'it';

/** Default invite body — real product copy (EN). Override via UI when needed. */
export function defaultClubInviteMessage(
  clubName: string,
  code: string,
  lang: ClubInviteLang = 'en',
): string {
  if (lang === 'it') {
    return [
      `Sei invitato a unirti a ${clubName} su Movesbook.`,
      '',
      `Con il codice promozionale ${code} puoi registrarti al club (o collegare il tuo account esistente), ottenere vantaggi sulla sottoscrizione e far guadagnare crediti a chi ti ha invitato.`,
      '',
      'Apri il pulsante qui sotto per creare un account o applicare il codice al tuo profilo Movesbook.',
    ].join('\n');
  }
  return [
    `You are invited to join ${clubName} on Movesbook.`,
    '',
    `With promotional code ${code} you can register for the club (or link your existing account), get subscription advantages, and help the person who invited you earn club credits.`,
    '',
    'Use the button below to create a new Movesbook account or apply the code to the account you already have.',
  ].join('\n');
}

export function clubInviteEmailSubject(clubName: string, lang: ClubInviteLang = 'en'): string {
  return lang === 'it' ? `Invito a ${clubName}` : `Invitation to ${clubName}`;
}

export function buildClubJoinUrl(
  origin: string,
  input: { clubId: string; code: string; email?: string | null },
): string {
  const publicOrigin = coercePublicOrigin(origin);
  const params = new URLSearchParams();
  params.set('clubId', input.clubId);
  params.set('code', input.code);
  if (input.email?.trim()) params.set('email', input.email.trim());
  return `${publicOrigin}/club/join?${params.toString()}`;
}

export function buildClubInviteEmailHtml(input: {
  clubName: string;
  senderName: string;
  code: string;
  message: string;
  joinUrl: string;
  lang?: ClubInviteLang;
}): string {
  const lang = input.lang || 'en';
  const labels =
    lang === 'it'
      ? {
          title: `Suggerisci ${input.clubName}`,
          invitedBy: 'ti ha invitato nel club.',
          code: 'Il tuo codice promozionale',
          cta: `Unisciti a ${input.clubName}`,
          fallback: 'Se il pulsante non funziona, apri:',
        }
      : {
          title: `Suggest ${input.clubName}`,
          invitedBy: 'invited you to the club.',
          code: 'Your promotional code',
          cta: `Join ${input.clubName}`,
          fallback: 'If the button does not work, open:',
        };

  const safeMessage = escapeHtml(input.message).replace(/\n/g, '<br/>');
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/><title>${escapeHtml(labels.title)}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.5;padding:24px;background:#f8fafc;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;">
    <h2 style="color:#0f766e;margin:0 0 12px;">${escapeHtml(labels.title)}</h2>
    <p style="margin:0 0 16px;"><strong>${escapeHtml(input.senderName)}</strong> ${escapeHtml(labels.invitedBy)}</p>
    <div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:8px;padding:16px;margin:0 0 16px;">
      ${safeMessage}
    </div>
    <p style="margin:0 0 8px;">${escapeHtml(labels.code)}:
      <code style="font-size:16px;background:#ecfdf5;padding:2px 8px;border-radius:4px;">${escapeHtml(input.code)}</code>
    </p>
    <p style="margin:24px 0;">
      <a href="${escapeAttr(input.joinUrl)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:600;">
        ${escapeHtml(labels.cta)}
      </a>
    </p>
    <p style="font-size:12px;color:#64748b;margin:0;">${escapeHtml(labels.fallback)}<br/>${escapeHtml(input.joinUrl)}</p>
  </div>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;');
}

export async function sendClubInviteEmail(input: {
  to: string;
  clubName: string;
  senderName: string;
  senderEmail?: string | null;
  code: string;
  message?: string | null;
  origin: string;
  clubId: string;
  lang?: ClubInviteLang;
}): Promise<{ joinUrl: string }> {
  const lang = input.lang || 'en';
  const joinUrl = buildClubJoinUrl(input.origin, {
    clubId: input.clubId,
    code: input.code,
    email: input.to,
  });
  const message =
    (input.message || '').trim() || defaultClubInviteMessage(input.clubName, input.code, lang);
  const html = buildClubInviteEmailHtml({
    clubName: input.clubName,
    senderName: input.senderName,
    code: input.code,
    message,
    joinUrl,
    lang,
  });
  await sendIonosEmail({
    to: input.to,
    subject: clubInviteEmailSubject(input.clubName, lang),
    html,
    text: `${message}\n\n${lang === 'it' ? 'Codice' : 'Code'}: ${input.code}\n${joinUrl}`,
    replyTo: input.senderEmail || undefined,
  });
  return { joinUrl };
}
