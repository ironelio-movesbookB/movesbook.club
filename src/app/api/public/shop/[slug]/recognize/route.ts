import { NextRequest, NextResponse } from 'next/server';
import {
  recognizePublicShopMember,
  recognizePublicShopMemberByCredentials,
} from '@/lib/shop/service';

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  try {
    const slug = typeof params?.slug === 'string' ? params.slug : '';
    const taxCode = request.nextUrl.searchParams.get('taxCode') ?? '';
    if (!taxCode.trim()) {
      return NextResponse.json({ error: 'Enter your tax code.' }, { status: 400 });
    }
    const member = await recognizePublicShopMember(slug, taxCode);
    if (!member) {
      return NextResponse.json({ error: 'No member matches this tax code.' }, { status: 404 });
    }
    return NextResponse.json({ member });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not recognize this member.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  try {
    const slug = typeof params?.slug === 'string' ? params.slug : '';
    const body = (await request.json().catch(() => ({}))) as {
      mode?: string;
      taxCode?: string;
      username?: string;
      password?: string;
    };
    const mode = body.mode === 'credentials' ? 'credentials' : 'fiscal';

    if (mode === 'credentials') {
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      if (!username || !password) {
        return NextResponse.json(
          { error: 'Enter your username and password.' },
          { status: 400 },
        );
      }
      const member = await recognizePublicShopMemberByCredentials(slug, username, password);
      if (!member) {
        return NextResponse.json(
          { error: 'No member matches this username and password.' },
          { status: 404 },
        );
      }
      return NextResponse.json({ member });
    }

    const taxCode = String(body.taxCode ?? '').trim();
    if (!taxCode) {
      return NextResponse.json({ error: 'Enter your tax code.' }, { status: 400 });
    }
    const member = await recognizePublicShopMember(slug, taxCode);
    if (!member) {
      return NextResponse.json({ error: 'No member matches this tax code.' }, { status: 404 });
    }
    return NextResponse.json({ member });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not recognize this member.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
