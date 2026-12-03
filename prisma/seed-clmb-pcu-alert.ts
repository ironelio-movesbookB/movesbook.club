/**
 * Seed CLMB club-admin test account with a My Companies club + Alert msg
 * (login/logout popup) for local testing.
 *
 *   npx ts-node -r tsconfig-paths/register --transpile-only -P prisma/tsconfig.seed.json prisma/seed-clmb-pcu-alert.ts
 *
 * Login: CLMB / 123456
 * Then: My Companies → CLMB Demo Club → expect Alert msg popup.
 */
import { PrismaClient, UserType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { mergePcuSettingsForScope } from '../src/lib/admin/userPcuSettings';

const prisma = new PrismaClient();

const USERNAME = 'CLMB';
const PASSWORD = '123456';
/** Official club name (right side of My Companies label). */
const CLUB_NAME = 'CLMB Garden';
/** Club username handle (left side of My Companies label). */
const CLUB_HANDLE = 'CLMB Club';

const ALERT_HTML_EN = `
<h3>Get your plank on</h3>
<p><img src="https://cache.sporttracks.mobi/blog/images/2017/06/strength-training-male-plank-photo.jpg" alt="Plank exercise" width="900" height="322"></p>
<p>Seeded Alert msg for <strong>CLMB Club (CLMB Garden)</strong>. This should appear when you open this company (login trigger) and when you log out while it is selected.</p>
<ul>
  <li>Activated for testing</li>
  <li>Show at Login + Logout</li>
  <li>Date range covers today</li>
</ul>
`.trim();

const ALERT_HTML_IT = `
<h3>Inizia il plank</h3>
<p>Messaggio Alert di prova per <strong>CLMB Club (CLMB Garden)</strong>. Deve apparire aprendo questa company e al logout se è selezionata.</p>
`.trim();

function todayYmd(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayYmd(d);
}

function clubDescriptionMeta(): string {
  return JSON.stringify({
    createdViaForm: true,
    username: CLUB_HANDLE,
    directAccess: 'clmbclub',
    category: 'Fitness Club',
    country: 'Italy',
    mail: 'clmb-demo@movesbook.test',
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const user = await prisma.user.upsert({
    where: { username: USERNAME },
    create: {
      username: USERNAME,
      email: 'clmb@movesbook.test',
      name: 'CLMB Admin',
      password: passwordHash,
      userType: UserType.CLUB,
    },
    update: {
      password: passwordHash,
      userType: UserType.CLUB,
      email: 'clmb@movesbook.test',
      name: 'CLMB Admin',
    },
    select: { id: true, username: true },
  });

  console.log(`✅ User ${user.username} (${user.id}) password = ${PASSWORD}`);

  let club = await prisma.club.findFirst({
    where: { adminId: user.id, name: CLUB_NAME },
    select: { id: true, name: true, description: true },
  });

  if (!club) {
    // Prefer upgrading an existing form club if present
    const formClub = await prisma.club.findFirst({
      where: {
        adminId: user.id,
        description: { contains: '"createdViaForm":true' },
      },
      select: { id: true, name: true, description: true },
      orderBy: { createdAt: 'asc' },
    });
    if (formClub) {
      club = await prisma.club.update({
        where: { id: formClub.id },
        data: {
          name: CLUB_NAME,
          description: clubDescriptionMeta(),
          location: 'Test City, Italy',
        },
        select: { id: true, name: true, description: true },
      });
      console.log(`✅ Renamed existing form club → ${club.name} (${club.id})`);
    } else {
      club = await prisma.club.create({
        data: {
          adminId: user.id,
          name: CLUB_NAME,
          description: clubDescriptionMeta(),
          location: 'Test City, Italy',
        },
        select: { id: true, name: true, description: true },
      });
      console.log(`✅ Created club ${club.name} (${club.id})`);
    }
  } else {
    club = await prisma.club.update({
      where: { id: club.id },
      data: {
        description: clubDescriptionMeta(),
        location: 'Test City, Italy',
      },
      select: { id: true, name: true, description: true },
    });
    console.log(`✅ Updated club ${club.name} (${club.id})`);
  }

  const existingSettings = await prisma.userSettings.findUnique({
    where: { userId: user.id },
    select: { adminSettings: true, language: true },
  });

  const alertMsg = {
    activated: true,
    enableFrom: addDaysYmd(-7),
    enableTo: addDaysYmd(60),
    showAt: { login: true, logout: true },
    htmlByLang: {
      en: ALERT_HTML_EN,
      it: ALERT_HTML_IT,
    },
  };

  const adminSettings = mergePcuSettingsForScope(
    existingSettings?.adminSettings ?? null,
    club.id,
    { alertMsg },
  );

  if (existingSettings) {
    await prisma.userSettings.update({
      where: { userId: user.id },
      data: { adminSettings },
    });
  } else {
    await prisma.userSettings.create({
      data: {
        userId: user.id,
        language: 'en',
        adminSettings,
        widgetArrangement: '{}',
      },
    });
  }

  console.log(`✅ Seeded entity Alert msg for club ${club.id}`);
  console.log('');
  console.log('How to test:');
  console.log(`  1. Log in as ${USERNAME} / ${PASSWORD}`);
  console.log(`  2. My Page → My Companies → click "${CLUB_HANDLE} (${CLUB_NAME})"`);
  console.log('  3. Expect Alert popup: "Get your plank on"');
  console.log('  4. Log out while that club is selected → same Alert on logout');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
