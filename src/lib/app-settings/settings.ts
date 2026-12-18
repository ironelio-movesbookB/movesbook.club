import { prisma } from '@/lib/prisma';
import { createDefaultSettings } from './defaults';
import seedSettings from './seed/mobile-settings.json';
import { LOCALES, mergeI18n, resolveStrings, type LocaleCode } from './i18n';
import {
  migrateImageSections,
  primaryVideoUrlFromSection,
  syncLegacyImages,
  syncPrimaryUrls,
} from './imageSections';
import type {
  MobileAppSettings,
  RotateDelaySec,
  UnlockAudience,
} from './types';
import { ROTATE_DELAYS, UNLOCK_AUDIENCE_OPTIONS } from './types';
import { DEFAULT_CURRENCIES, normalizePlanPricing } from './currency';
import { ensurePlanMatrix } from './planMatrix';
import { normalizeMarketingSettings } from './marketing';
import { normalizeSports } from './sports';
import { looksLikeVideoUrl } from './mediaUrl';

/**
 * Storage: one row in MySQL `app_settings` (id = SETTINGS_ROW_ID) holding the
 * whole settings object as JSON. The table is created at runtime (listed as an
 * external table in prisma.config.ts so `prisma db push` never touches it).
 * On first use the row is seeded from ./seed/mobile-settings.json — the content
 * of the former standalone app-setting-dashboard.
 */
const SETTINGS_ROW_ID = 'mobile';
let tableEnsured = false;

async function ensureAppSettingsTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_settings (
      id VARCHAR(32) NOT NULL PRIMARY KEY,
      data LONGTEXT NOT NULL,
      version INT NOT NULL DEFAULT 0,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tableEnsured = true;
}

async function loadRow(): Promise<MobileAppSettings | null> {
  await ensureAppSettingsTable();
  const rows = await prisma.$queryRaw<{ data: string }[]>`
    SELECT data FROM app_settings WHERE id = ${SETTINGS_ROW_ID} LIMIT 1
  `;
  if (!rows.length) return null;
  return JSON.parse(rows[0].data) as MobileAppSettings;
}

async function saveRow(settings: MobileAppSettings): Promise<void> {
  await ensureAppSettingsTable();
  const json = JSON.stringify(settings);
  const version = Number(settings.version) || 0;
  await prisma.$executeRaw`
    INSERT INTO app_settings (id, data, version) VALUES (${SETTINGS_ROW_ID}, ${json}, ${version})
    ON DUPLICATE KEY UPDATE data = VALUES(data), version = VALUES(version)
  `;
}

function normalize(settings: MobileAppSettings): MobileAppSettings {
  const defaults = createDefaultSettings();
  const imageSections = migrateImageSections(settings);
  const primary = syncPrimaryUrls(imageSections);
  return {
    ...defaults,
    ...settings,
    defaultLocale: settings.defaultLocale || 'en',
    // Always expose the full canonical locale list (alphabetical by English name).
    locales: [...LOCALES],
    i18n: mergeI18n(settings.i18n),
    colors: { ...defaults.colors, ...(settings.colors || {}) },
    home: {
      ...defaults.home,
      ...(settings.home || {}),
      // Keep empty string if admin cleared video (don't force a sample clip).
      // Legacy: MP4s uploaded into Images → hero landed in heroImageUrl only.
      ...(() => {
        let heroImageUrl = (
          primary.heroImageUrl ||
          settings.home?.heroImageUrl ||
          defaults.home.heroImageUrl ||
          ''
        ).trim();
        let heroVideoUrl =
          typeof settings.home?.heroVideoUrl === 'string'
            ? settings.home.heroVideoUrl.trim()
            : '';
        let heroVideoChosen = Boolean(settings.home?.heroVideoChosen);

        const heroSection = imageSections.find((s) => s.key === 'hero');
        const videoFromImages = primaryVideoUrlFromSection(heroSection);

        // Hero Images column is the video source of truth when it has a clip.
        if (videoFromImages) {
          heroVideoUrl = videoFromImages;
          heroVideoChosen = true;
        } else if (!heroVideoUrl && looksLikeVideoUrl(heroImageUrl)) {
          heroVideoUrl = heroImageUrl;
          heroVideoChosen = true;
        }

        // heroImageUrl must be an image for mobile fallback (never an mp4).
        if (looksLikeVideoUrl(heroImageUrl)) {
          heroImageUrl = '';
        }

        const isBuiltInSample =
          /\/uploads\/(?:app-settings\/)?sample-hero-\d+\.(mp4|webm|mov)(\?|$)/i.test(
            heroVideoUrl
          );
        if (!heroVideoUrl) {
          heroVideoChosen = false;
        } else if (isBuiltInSample && !heroVideoChosen) {
          heroVideoUrl = '';
          heroVideoChosen = false;
        } else if (heroVideoUrl && !isBuiltInSample) {
          heroVideoChosen = true;
        }
        return { heroImageUrl, heroVideoUrl, heroVideoChosen };
      })(),
      heroVideoSamples:
        Array.isArray(settings.home?.heroVideoSamples) &&
        settings.home.heroVideoSamples.length > 0
          ? settings.home.heroVideoSamples.map((sample) => {
              const fresh = defaults.home.heroVideoSamples.find(
                (d) => d.id === sample.id
              );
              // Keep FitAI sample labels/urls in sync for built-in samples
              return fresh ? { ...fresh } : sample;
            })
          : defaults.home.heroVideoSamples,
    },
    whyChooseMe: {
      ...defaults.whyChooseMe,
      ...(settings.whyChooseMe || {}),
      reasons: settings.whyChooseMe?.reasons?.length
        ? settings.whyChooseMe.reasons
        : defaults.whyChooseMe.reasons,
    },
    pricing: (() => {
      const currencies =
        Array.isArray(settings.pricing?.currencies) &&
        settings.pricing.currencies.length > 0
          ? settings.pricing.currencies.map((c) => ({
              code: (c.code || '').trim().toUpperCase(),
              symbol: (c.symbol || c.code || '').trim() || '$',
              label: (c.label || c.code || '').trim() || c.code,
            }))
          : [...DEFAULT_CURRENCIES];
      // Keep currency list for mobile display symbols; CMS amounts are USD.
      return { baseCurrency: 'USD' as const, currencies };
    })(),
    plans: (() => {
      const currencies =
        Array.isArray(settings.pricing?.currencies) &&
        settings.pricing.currencies.length > 0
          ? settings.pricing.currencies
          : DEFAULT_CURRENCIES;
      const source = settings.plans?.length ? settings.plans : defaults.plans;
      return ensurePlanMatrix(source).map((plan) =>
        normalizePlanPricing(plan, currencies)
      );
    })(),
    paywall: {
      ...defaults.paywall,
      ...(settings.paywall || {}),
      features: (settings.paywall?.features?.length
        ? settings.paywall.features
        : defaults.paywall.features
      ).map((f) => ({
        icon: f.icon || 'star-outline',
        label: f.label || '',
        disabled: Boolean(f.disabled),
      })),
      tiers: settings.paywall?.tiers?.length
        ? settings.paywall.tiers
        : defaults.paywall.tiers,
      athletesImageUrl:
        primary.athletesImageUrl || defaults.paywall.athletesImageUrl,
    },
    discount: (() => {
      const d = { ...defaults.discount, ...(settings.discount || {}) };
      const percent = Number(d.percent);
      return {
        code: String(d.code || '').trim().toUpperCase(),
        percent:
          Number.isFinite(percent) && percent >= 0
            ? Math.min(100, Math.round(percent))
            : defaults.discount.percent,
        expiresOn:
          String(d.expiresOn || '').trim() || defaults.discount.expiresOn,
      };
    })(),
    trainPro: {
      ...defaults.trainPro,
      ...(settings.trainPro || {}),
      stats: settings.trainPro?.stats?.length
        ? settings.trainPro.stats
        : defaults.trainPro.stats,
      features: settings.trainPro?.features?.length
        ? settings.trainPro.features
        : defaults.trainPro.features,
      faqTitle:
        settings.trainPro?.faqTitle?.trim() || defaults.trainPro.faqTitle,
      faqs: Array.isArray(settings.trainPro?.faqs)
        ? settings.trainPro.faqs.map((f) => ({
            q: String(f?.q || ''),
            a: String(f?.a || ''),
            audiences: Array.isArray(f?.audiences)
              ? f.audiences
                  .map((a) => String(a).trim().toLowerCase())
                  .filter((a): a is UnlockAudience =>
                    (UNLOCK_AUDIENCE_OPTIONS as readonly string[]).includes(a)
                  )
              : [],
          }))
        : defaults.trainPro.faqs,
      bannerImageUrl:
        primary.bannerImageUrl || defaults.trainPro.bannerImageUrl,
    },
    featuresPage: {
      ...defaults.featuresPage,
      ...(settings.featuresPage || {}),
      unlockTitle:
        settings.featuresPage?.unlockTitle?.trim() ||
        defaults.featuresPage.unlockTitle,
      unlockSub:
        settings.featuresPage?.unlockSub?.trim() ||
        defaults.featuresPage.unlockSub,
      backgroundColor:
        settings.featuresPage?.backgroundColor?.trim() ||
        defaults.featuresPage.backgroundColor,
      textColor:
        settings.featuresPage?.textColor?.trim() ||
        defaults.featuresPage.textColor,
      items: Array.isArray(settings.featuresPage?.items)
        ? settings.featuresPage.items.map((item, i) => ({
            id: item.id || `unlock-${i + 1}`,
            title: item.title || '',
            description: item.description || '',
            badge: item.badge || 'NEW',
            audiences: Array.isArray(item.audiences)
              ? item.audiences
              : undefined,
            disabled: Boolean(item.disabled),
          }))
        : defaults.featuresPage.items,
    },
    sports: normalizeSports(settings.sports),
    testimonials: {
      ...defaults.testimonials,
      ...(settings.testimonials || {}),
      subtitle:
        settings.testimonials?.subtitle?.trim() ||
        defaults.testimonials.subtitle,
      carouselDelaySec: (
        ROTATE_DELAYS as readonly number[]
      ).includes(settings.testimonials?.carouselDelaySec as number)
        ? (settings.testimonials!.carouselDelaySec as RotateDelaySec)
        : defaults.testimonials.carouselDelaySec,
      items: Array.isArray(settings.testimonials?.items)
        ? settings.testimonials.items.map((item, i) => {
            const audiences = Array.isArray(item.audiences)
              ? (item.audiences.filter((a) =>
                  (UNLOCK_AUDIENCE_OPTIONS as readonly string[]).includes(a)
                ) as UnlockAudience[])
              : [];
            const languages = Array.isArray(item.languages)
              ? item.languages
                  .map((l) => String(l).trim().toLowerCase())
                  .filter((l) => (LOCALES as readonly string[]).includes(l))
              : [];
            const countries = Array.isArray(item.countries)
              ? item.countries
                  .map((c) => String(c).trim().toUpperCase())
                  .filter((c) => c.length === 2)
              : [];
            const sports = Array.isArray(item.sports)
              ? item.sports.map((s) => String(s).trim()).filter(Boolean)
              : [];
            return {
              id: item.id || `testimonial-${i + 1}`,
              code: item.code || '',
              pictureUrl: item.pictureUrl || '',
              logoUrl: item.logoUrl || '',
              borderColor: item.borderColor || defaults.colors.orange,
              title: item.title || '',
              description: item.description || '',
              showInPresentation: Boolean(item.showInPresentation),
              showInMenu: Boolean(item.showInMenu),
              countries,
              languages,
              audiences,
              sports,
            };
          })
        : defaults.testimonials.items,
    },
    imageSections,
    images: syncLegacyImages(imageSections),
    marketing: normalizeMarketingSettings(settings.marketing),
  };
}

export async function readSettings(): Promise<MobileAppSettings> {
  const stored = await loadRow();
  if (stored) {
    const normalized = normalize(stored);
    // Persist migration if i18n was missing
    if (!stored.i18n) await saveRow(normalized);
    return normalized;
  }
  let initial: MobileAppSettings;
  try {
    initial = normalize(seedSettings as unknown as MobileAppSettings);
  } catch {
    initial = createDefaultSettings();
  }
  await saveRow(initial);
  return initial;
}

export async function writeSettings(
  next: MobileAppSettings
): Promise<MobileAppSettings> {
  const payload = normalize({
    ...next,
    version: (next.version ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  });
  await saveRow(payload);
  return payload;
}

export async function patchSettings(
  partial: Partial<MobileAppSettings>
): Promise<MobileAppSettings> {
  const current = await readSettings();
  let i18n = current.i18n;
  if (partial.i18n) {
    const merged = { ...current.i18n };
    for (const locale of LOCALES) {
      if (partial.i18n[locale]) {
        merged[locale] = {
          ...(current.i18n[locale] || {}),
          ...partial.i18n[locale],
        };
      }
    }
    i18n = mergeI18n(merged);
  }

  return writeSettings({
    ...current,
    ...partial,
    // Deep-merge nested home so partial hero video fields don't wipe copy.
    home: partial.home
      ? { ...current.home, ...partial.home }
      : current.home,
    paywall: partial.paywall
      ? { ...current.paywall, ...partial.paywall }
      : current.paywall,
    trainPro: partial.trainPro
      ? { ...current.trainPro, ...partial.trainPro }
      : current.trainPro,
    i18n,
    version: current.version,
  });
}

/** Build API payload for a locale: merged strings + localized content overlays. */
export function buildLocalizedConfig(
  settings: MobileAppSettings,
  lang: string
) {
  const strings = resolveStrings(settings.i18n, lang);
  const locale = (LOCALES as readonly string[]).includes(lang)
    ? (lang as LocaleCode)
    : settings.defaultLocale || 'en';

  const s = (key: string, fallback: string) =>
    strings[key]?.trim() ? strings[key] : fallback;

  return {
    ...settings,
    locale,
    dir: locale === 'ar' ? 'rtl' : 'ltr',
    strings,
    plans: settings.plans.map((plan) => {
      const id = plan.id || 'plan';
      return {
        ...plan,
        name: s(`plans.${id}.name`, plan.name),
        subtitle: s(`plans.${id}.subtitle`, plan.subtitle),
        cta: s(`plans.${id}.cta`, plan.cta),
        badge: plan.badge
          ? s(`plans.${id}.badge`, plan.badge)
          : plan.badge,
        audiences: Array.isArray(plan.audiences) ? plan.audiences : [],
        features: (plan.features || []).map((f, i) => ({
          ...f,
          text: s(`plans.${id}.feature${i + 1}`, f.text),
        })),
      };
    }),
    home: {
      ...settings.home,
      brandPrefix: s('home.brandPrefix', settings.home.brandPrefix),
      brandAccent: s('home.brandAccent', settings.home.brandAccent),
      brandSuffix: s('home.brandSuffix', settings.home.brandSuffix),
      subtitle: s('home.subtitle', settings.home.subtitle),
      heroHeadline: s('home.heroHeadline', settings.home.heroHeadline),
      heroCaption: s('home.heroCaption', settings.home.heroCaption),
      featuresCta: s('home.featuresCta', settings.home.featuresCta),
      signupCta: s('home.signupCta', settings.home.signupCta),
      loginPrompt: s('home.loginPrompt', settings.home.loginPrompt),
      loginLink: s('home.loginLink', settings.home.loginLink),
      confidenceText: s('home.confidenceText', settings.home.confidenceText),
    },
    whyChooseMe: {
      title: s('why.title', settings.whyChooseMe.title),
      reasons: settings.whyChooseMe.reasons.map((r, idx) => {
        const keys = [
          ['why.resultsTitle', 'why.resultsBody'],
          ['why.qualityTitle', 'why.qualityBody'],
          ['why.collabTitle', 'why.collabBody'],
        ][idx];
        if (!keys) return r;
        return {
          ...r,
          title: s(keys[0], r.title),
          body: s(keys[1], r.body),
        };
      }),
    },
    paywall: {
      ...settings.paywall,
      brandName: s('paywall.brandName', settings.paywall.brandName),
      brandSub: s('paywall.brandSub', settings.paywall.brandSub),
      claimDiscountLabel: s(
        'paywall.claimDiscount',
        settings.paywall.claimDiscountLabel
      ),
      startTrialLabel: s(
        'paywall.startTrial',
        settings.paywall.startTrialLabel
      ),
      trustLine1: s('paywall.trust1', settings.paywall.trustLine1),
      trustLine2: s('paywall.trust2', settings.paywall.trustLine2),
      features: settings.paywall.features.map((f, i) => ({
        ...f,
        label: s(`paywall.feature${i + 1}`, f.label),
      })),
      tiers: settings.paywall.tiers.map((t) => ({
        ...t,
        label:
          t.id === '1m'
            ? s('paywall.tier1m', t.label)
            : t.id === '3m'
              ? s('paywall.tier3m', t.label)
              : t.id === '12m'
                ? s('paywall.tier12m', t.label)
                : t.label,
      })),
    },
    trainPro: {
      ...settings.trainPro,
      headlineOrange: s('train.headlineOrange', settings.trainPro.headlineOrange),
      headlineWhite: s('train.headlineWhite', settings.trainPro.headlineWhite),
      trialCta: s('train.trialCta', settings.trainPro.trialCta),
      downloadCta: s('train.downloadCta', settings.trainPro.downloadCta),
      guaranteeBest: s('train.guaranteeBest', settings.trainPro.guaranteeBest),
      guaranteeLine: s('train.guaranteeLine', settings.trainPro.guaranteeLine),
      secureText: s('train.secureText', settings.trainPro.secureText),
      stats: settings.trainPro.stats.map((st, i) => ({
        ...st,
        value: s(`train.stat${i + 1}Value`, st.value),
        label: s(`train.stat${i + 1}Label`, st.label),
      })),
      features: settings.trainPro.features.map((f, i) => ({
        ...f,
        title: s(`train.feat${i + 1}Title`, f.title),
        description: s(`train.feat${i + 1}Desc`, f.description),
      })),
      faqTitle: s('train.faqTitle', settings.trainPro.faqTitle),
      faqs: settings.trainPro.faqs.map((f, i) => ({
        q: s(`train.faq${i + 1}Q`, f.q),
        a: s(`train.faq${i + 1}A`, f.a),
        audiences: Array.isArray(f.audiences) ? f.audiences : [],
      })),
    },
    featuresPage: {
      ...settings.featuresPage,
      unlockTitle: s(
        'features.unlockTitle',
        settings.featuresPage.unlockTitle
      ),
      unlockSub: s('features.unlockSub', settings.featuresPage.unlockSub),
      items: settings.featuresPage.items.map((item, i) => ({
        ...item,
        title: s(`features.unlock${i + 1}Title`, item.title),
        description: s(`features.unlock${i + 1}Desc`, item.description),
        badge: s(`features.unlock${i + 1}Badge`, item.badge),
      })),
    },
    testimonials: {
      ...settings.testimonials,
      subtitle: s('features.loveSub', settings.testimonials.subtitle),
      items: settings.testimonials.items.map((item, i) => ({
        ...item,
        code: s(`testimonials.${i + 1}.code`, item.code),
        title: s(`testimonials.${i + 1}.title`, item.title),
        description: s(`testimonials.${i + 1}.description`, item.description),
      })),
    },
  };
}
