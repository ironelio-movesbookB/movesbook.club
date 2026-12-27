import { NextRequest, NextResponse } from 'next/server';
import {
  createShareToken,
  fetchPackagesTable,
  getAuthorizedContext,
  setHideUnusedServices,
  text,
  updatePackageOrder,
  updateServiceOrder
} from '@/lib/clubSubscriptionPackages.server';
import { sendIonosEmail } from '@/lib/ionosEmail';

export const dynamic = 'force-dynamic';

/** "All subscription packages" comparison table. Legacy: clubsetting_subscription_packages. */
export async function GET(request: NextRequest) {
  try {
    const context = await getAuthorizedContext(request);
    if ('error' in context) return context.error;
    const { services, packages, hideUnusedTypologyIds } = await fetchPackagesTable(context);
    return NextResponse.json({ club: context.club, services, packages, hideUnusedTypologyIds });
  } catch (error) {
    console.error('GET subscription-packages:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * Column drag & drop: persist service order_position (legacy update_special_service_order).
 * Row drag & drop: `packageOrders` = package ids top to bottom.
 * `{ typologyId, hideUnusedServices }`: hide (also in shared links) the Special Services no package of the course includes.
 */
export async function PUT(request: NextRequest) {
  try {
    const context = await getAuthorizedContext(request);
    if ('error' in context) return context.error;
    const body = await request.json().catch(() => ({}));
    if (typeof body.hideUnusedServices === 'boolean') {
      const typologyId = text(body.typologyId);
      if (!typologyId) {
        return NextResponse.json({ success: false, error: 'Course not specified' }, { status: 400 });
      }
      const saved = await setHideUnusedServices(context, typologyId, body.hideUnusedServices);
      if (!saved) return NextResponse.json({ success: false, error: 'Course not found' }, { status: 404 });
      return NextResponse.json({ success: true });
    }
    if (Array.isArray(body.packageOrders)) {
      const ids = body.packageOrders.map((id: unknown) => text(id)).filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json({ success: false, error: 'No order data provided' }, { status: 400 });
      }
      const count = await updatePackageOrder(context, ids);
      return NextResponse.json({ success: true, count });
    }
    if (!Array.isArray(body.serviceOrders) || body.serviceOrders.length === 0) {
      return NextResponse.json({ success: false, error: 'No order data provided' }, { status: 400 });
    }
    const orders = body.serviceOrders.map((order: Record<string, unknown>) => ({
      id: text(order.id),
      orderPosition: Number(order.orderPosition)
    }));
    const count = await updateServiceOrder(context, orders);
    return NextResponse.json({ success: true, count });
  } catch (error) {
    console.error('PUT subscription-packages:', error);
    return NextResponse.json({ success: false, error: 'Error updating service order' }, { status: 500 });
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * "Get link" / "Share": signed read-only link valid 30 days. Legacy: generate_shareable_link.
 * `action: 'share-mail'` mails a link created here to `email` (Share → Mail).
 */
export async function POST(request: NextRequest) {
  try {
    const context = await getAuthorizedContext(request);
    if ('error' in context) return context.error;
    const body = await request.json().catch(() => ({}));
    const origin = request.headers.get('origin') || request.nextUrl.origin;
    const clubName = context.club?.name?.trim() || '';

    if (body?.action === 'share-mail') {
      const email = text(body.email);
      const link = text(body.link);
      const typologyName = text(body.typologyName).slice(0, 120);
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 191) {
        return NextResponse.json({ success: false, error: 'Enter a valid email address.' }, { status: 400 });
      }
      // Only links of this feature, created on this site, can be mailed.
      if (!link.startsWith(`${origin}/shared/subscription_packages?`) || link.length > 2000) {
        return NextResponse.json({ success: false, error: 'Invalid link.' }, { status: 400 });
      }
      const sender = clubName || 'Movesbook';
      const title = typologyName ? `Special Packages of ${typologyName}` : 'Special Packages';
      try {
        await sendIonosEmail({
          to: email,
          subject: `${sender}: ${title}`,
          text: `${sender}: ${title}. Open this link to see them: ${link}`,
          html: `<p><strong>${escapeHtml(sender)}</strong>: ${escapeHtml(title)}.</p>
<p><a href="${escapeHtml(link)}">Open this link to see them</a></p>
<p style="color:#6b7280;font-size:12px">${escapeHtml(link)}</p>`
        });
      } catch (mailError) {
        console.error('POST subscription-packages share-mail:', mailError);
        return NextResponse.json(
          { success: false, error: 'The mail could not be sent. Choose another channel.' },
          { status: 502 }
        );
      }
      return NextResponse.json({ success: true, emailed: true });
    }

    // "Only the current Special Packages": the course is kept in the signed data.
    const onlyTypologyId = body?.scope === 'current' ? text(body.typologyId).slice(0, 64) : '';
    const { data, token } = createShareToken(context, onlyTypologyId || null);
    const link = `${origin}/shared/subscription_packages?data=${encodeURIComponent(data)}&token=${encodeURIComponent(token)}`;
    return NextResponse.json({ success: true, link, clubName });
  } catch (error) {
    console.error('POST subscription-packages:', error);
    return NextResponse.json({ success: false, error: 'Error generating link' }, { status: 500 });
  }
}
