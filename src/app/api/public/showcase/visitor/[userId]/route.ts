import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  listPcuVipScopes,
  readPcuSettingsForScope,
} from '@/lib/admin/userPcuSettings';
import {
  getBannerUrlFromEntityDescription,
  getLogoUrlFromEntityDescription,
} from '@/lib/entity/entityLogo';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { readAdminReferences } from '@/lib/admin/userProfilePanelSettings';

export const dynamic = 'force-dynamic';

type RouteParams = { params: { userId: string } };

/**
 * Public VIP visitor payload for homepage banner actions
 * (profile popup / references / mail). Only fields allowed by PCU VIP settings.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const userId = params.userId?.trim();
    if (!userId) {
      return NextResponse.json({ error: 'User id is required' }, { status: 400 });
    }

    const entityId = request.nextUrl.searchParams.get('entityId')?.trim() || null;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        userType: true,
        country: true,
        firstName: true,
        surname: true,
        gender: true,
        birthdate: true,
        image: true,
        profileBanner: true,
        telegramAccount: true,
        settings: { select: { adminSettings: true } },
        profileExtras: {
          select: {
            referencesHtml: true,
            referencesLevel: true,
            ownerJson: true,
            contactsJson: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const scopes = listPcuVipScopes(user.settings?.adminSettings);
    const scope =
      scopes.find((s) => (entityId ? s.entityId === entityId : !s.entityId)) ||
      scopes.find((s) => !s.entityId) ||
      scopes[0];
    const vip =
      scope?.vip ||
      readPcuSettingsForScope(user.settings?.adminSettings, entityId)?.vip;

    const curated = await prisma.showcaseUserEntry.findFirst({
      where: {
        userId,
        enabled: true,
        OR: [{ kind: 'banner' }, { kind: 'both' }, { kind: 'reference' }],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });

    const vipPublic =
      Boolean(vip) &&
      vip!.enabled !== false &&
      (vip!.showInBanner || vip!.showInReferenceList);
    if (!vipPublic && !curated) {
      return NextResponse.json({ error: 'VIP profile is not public' }, { status: 404 });
    }

    const allowProfile =
      vipPublic ? vip!.allowVisitors?.profile !== false : true;
    const allowBiography =
      vipPublic ? vip!.allowVisitors?.biography !== false : true;
    const allowMail = vipPublic ? vip!.allowVisitors?.mail !== false : true;
    // Summary panel can still open when all actions are off (shows greyed options).

    const resolvedEntityId = scope?.entityId || entityId;
    let entity: {
      kind: 'club' | 'team';
      officialName: string;
      country: string | null;
      location: string | null;
      logoUrl: string | null;
      bannerUrl: string | null;
    } | null = null;

    if (resolvedEntityId) {
      const [club, team] = await Promise.all([
        prisma.club.findUnique({
          where: { id: resolvedEntityId },
          select: {
            name: true,
            description: true,
            location: true,
            admin: { select: { country: true, email: true, telegramAccount: true } },
          },
        }),
        prisma.team.findUnique({
          where: { id: resolvedEntityId },
          select: {
            name: true,
            description: true,
            admin: { select: { country: true, email: true, telegramAccount: true } },
          },
        }),
      ]);
      if (club) {
        entity = {
          kind: 'club',
          officialName: club.name,
          country: club.admin?.country || null,
          location: club.location,
          logoUrl: getLogoUrlFromEntityDescription(club.description),
          bannerUrl: getBannerUrlFromEntityDescription(club.description),
        };
      } else if (team) {
        entity = {
          kind: 'team',
          officialName: team.name,
          country: team.admin?.country || null,
          location: null,
          logoUrl: getLogoUrlFromEntityDescription(team.description),
          bannerUrl: getBannerUrlFromEntityDescription(team.description),
        };
      }
    }

    const birth = user.birthdate ? new Date(user.birthdate) : null;
    const userType = String(user.userType || '').toUpperCase();
    const kind = entity?.kind
      ? entity.kind
      : userType.includes('CLUB')
        ? 'club'
        : userType.includes('TEAM')
          ? 'team'
          : userType.includes('COACH')
            ? 'coach'
            : 'athlete';

    const adminRefs = readAdminReferences(user.settings?.adminSettings);
    const referencesHtml =
      (vip?.referencesHtmlByLang &&
        (vip.referencesHtmlByLang.en ||
          Object.values(vip.referencesHtmlByLang).find((v) => Boolean(v?.trim())))) ||
      user.profileExtras?.referencesHtml ||
      adminRefs.referencesHtml ||
      '';

    let contacts: { city?: string; zipCode?: string; phone?: string; telegram?: string } = {};
    try {
      contacts = user.profileExtras?.contactsJson
        ? (JSON.parse(user.profileExtras.contactsJson) as typeof contacts)
        : {};
    } catch {
      contacts = {};
    }

    const sportRaw = await prisma.userMainSport.findFirst({
      where: { userId: user.id },
      orderBy: { order: 'asc' },
      select: { sport: true },
    });

    const displayName =
      (vip?.usernameEnabled && vip.username?.trim()) ||
      curated?.displayName ||
      entity?.officialName ||
      user.name ||
      user.username;
    const fullName = entity
      ? entity.officialName
      : [user.firstName, user.surname].filter(Boolean).join(' ') || user.name || user.username;
    const country = curated?.country || entity?.country || user.country;
    const locality = curated?.locality || entity?.location || contacts.city || null;
    const sport = curated?.sport || sportRaw?.sport || null;
    const linkUrl =
      curated?.linkUrl ||
      (vip?.youtubeEnabled && vip.youtubeUrl?.trim() ? vip.youtubeUrl.trim() : null);

    return NextResponse.json({
      ok: true,
      allowVisitors: {
        profile: allowProfile,
        biography: allowBiography,
        friendship: false,
        mail: allowMail,
      },
      kind,
      displayName,
      photoUrl: resolvePublicImageUrl(
        curated?.photoUrl || entity?.logoUrl || user.image || null,
      ),
      bannerUrl: resolvePublicImageUrl(
        curated?.bannerUrl ||
          vip?.bannerImage ||
          entity?.bannerUrl ||
          user.profileBanner ||
          null,
      ),
      summary: {
        username: user.username,
        fullName,
        country,
        locality,
        sport,
        linkUrl,
        referencesPreview: referencesHtml
          ? {
              title:
                kind === 'club'
                  ? 'References of the club'
                  : kind === 'team'
                    ? 'References of the team'
                    : 'References',
              html: referencesHtml,
              level:
                user.profileExtras?.referencesLevel ||
                adminRefs.referencesLevel ||
                vip?.priorityLevel ||
                null,
            }
          : null,
      },
      profile: allowProfile
        ? entity
          ? {
              mode: 'entity' as const,
              username: user.username,
              officialName: entity.officialName,
              email: user.email,
              country: entity.country,
              city: entity.location || contacts.city || '',
              zipCode: contacts.zipCode || '',
              phone: contacts.phone || user.telegramAccount || '',
              telegram: contacts.telegram || user.telegramAccount || '',
            }
          : {
              mode: 'person' as const,
              username: user.username,
              firstName: user.firstName || user.name?.split(' ')[0] || '',
              surname: user.surname || '',
              email: user.email,
              country: user.country,
              city: contacts.city || '',
              zipCode: contacts.zipCode || '',
              phone: contacts.phone || user.telegramAccount || '',
              gender: user.gender,
              birthDay: birth ? String(birth.getUTCDate()) : '',
              birthMonth: birth ? String(birth.getUTCMonth() + 1) : '',
              birthYear: birth ? String(birth.getUTCFullYear()) : '',
              userType: user.userType,
              occupation: '',
              skills: '',
              employer: '',
            }
        : null,
      references: allowBiography
        ? {
            title:
              kind === 'club'
                ? 'References of the club'
                : kind === 'team'
                  ? 'References of the team'
                  : 'References',
            html: referencesHtml,
            level:
              user.profileExtras?.referencesLevel ||
              adminRefs.referencesLevel ||
              vip?.priorityLevel ||
              null,
          }
        : null,
      mail: allowMail
        ? {
            to: user.email || '',
          }
        : null,
    });
  } catch (error) {
    console.error('showcase visitor GET', error);
    return NextResponse.json({ error: 'Failed to load visitor profile' }, { status: 500 });
  }
}
