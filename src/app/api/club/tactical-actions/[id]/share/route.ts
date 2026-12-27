import { NextRequest, NextResponse } from 'next/server';
import { TacticalActionError, withTacticalActionAccess } from '@/lib/club/tacticalActions';
import { tacticalActionSharePath } from '@/lib/club/tacticalActionSharing';
import { getTacticalShareDetails, listTacticalShareRecipients } from '@/lib/club/tacticalActionRecipients';
import { tacticalShareMessage } from '@/lib/club/tacticalActionShareMessage';
import { sendIonosEmail } from '@/lib/ionosEmail';
import { escapeHtml, isValidShareEmail } from '@/lib/shareEmail';
import { resolvePublicOrigin } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };

export function GET(request: NextRequest, { params }: { params: { id: string } }) {
  return withTacticalActionAccess(request, params.id, async (action, assignedCoach, workspace) => {
    const groupId = request.nextUrl.searchParams.get('groupId');
    if (!groupId) throw new TacticalActionError('Choose an archive group.', 400);
    const share = await getTacticalShareDetails(action, workspace, assignedCoach);
    const members = await listTacticalShareRecipients(workspace, share, groupId);
    return NextResponse.json({ members }, { headers });
  });
}

function validEmail(email: string) {
  return email.length <= 254 && !/[<>,;]/.test(email) && isValidShareEmail(email);
}

export function POST(request: NextRequest, { params }: { params: { id: string } }) {
  return withTacticalActionAccess(request, params.id, async (action, assignedCoach, workspace) => {
    const path = tacticalActionSharePath(action.id);
    if (!path) throw new TacticalActionError('Sharing is unavailable on this server.', 503);
    const share = await getTacticalShareDetails(action, workspace, assignedCoach);
    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ path, share }, { headers });

    const url = new URL(path, resolvePublicOrigin(request)).href;
    let recipients: { email: string; firstName: string }[];
    if (typeof body.groupId === 'string' && body.groupId) {
      if (!Array.isArray(body.memberIds) || !body.memberIds.length
        || body.memberIds.some((id: unknown) => typeof id !== 'string' || !id)) {
        throw new TacticalActionError('Select at least one athlete.', 400);
      }
      const ids = [...new Set<string>(body.memberIds)];
      recipients = await listTacticalShareRecipients(workspace, share, body.groupId, ids);
    } else {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      if (!validEmail(email)) throw new TacticalActionError('A valid recipient email is required.', 400);
      recipients = [{ email, firstName: '' }];
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    for (const { email, firstName } of recipients) {
      if (!validEmail(email)) {
        skipped++;
        continue;
      }
      const text = tacticalShareMessage(share.language, share.coachName, firstName, url);
      const html = text.split('\n').map((line) => line === url
        ? '<a href="' + escapeHtml(url) + '">' + escapeHtml(url) + '</a>'
        : escapeHtml(line)).join('<br>');
      try {
        await sendIonosEmail({
          to: email,
          subject: action.name,
          html: '<p lang="' + share.language + '" dir="auto">' + html + '</p>',
          text,
        });
        sent++;
      } catch {
        failed++;
      }
    }
    return NextResponse.json({ sent, failed, skipped }, { headers });
  });
}
