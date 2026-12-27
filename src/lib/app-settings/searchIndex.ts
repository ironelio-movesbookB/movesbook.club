import { ENGLISH_STRINGS, I18N_GROUPS } from './i18n';

export type SearchHit = {
  id: string;
  title: string;
  desc: string;
  href: string;
  category: string;
  keywords: string[];
};

const SECTION_HITS: SearchHit[] = [
  {
    id: 'menu-home',
    title: 'Home',
    desc: 'Why choose me, Statistics, Characteristics, FAQ',
    href: '/admin/app-settings/home',
    category: 'Menu',
    keywords: ['home', 'menu'],
  },
  {
    id: 'menu-feature',
    title: 'Feature',
    desc: 'Qualities, Details features, Testimonials, Version details',
    href: '/admin/app-settings/feature',
    category: 'Menu',
    keywords: ['feature', 'menu'],
  },
  {
    id: 'menu-features-titles',
    title: 'Features titles',
    desc: 'Customized plans, 24/7 AI trainer, Progress tracking chips',
    href: '/admin/app-settings/features-titles',
    category: 'Menu',
    keywords: [
      'features titles',
      'customized plans',
      'ai trainer',
      'unlimited workouts',
      'chips',
    ],
  },
  {
    id: 'menu-overview',
    title: 'Overview',
    desc: 'Dashboard status and quick search',
    href: '/admin/app-settings/overview',
    category: 'Menu',
    keywords: ['overview', 'dashboard', 'status', 'menu'],
  },
  {
    id: 'menu-colors',
    title: 'Colors',
    desc: 'Brand palette used across the mobile app',
    href: '/admin/app-settings/colors',
    category: 'Menu',
    keywords: ['colors', 'palette', 'theme', 'menu'],
  },
  {
    id: 'menu-languages',
    title: 'Languages',
    desc: 'Translate strings for all presentation locales',
    href: '/admin/app-settings/languages',
    category: 'Menu',
    keywords: ['languages', 'i18n', 'translate', 'menu'],
  },
  {
    id: 'menu-generals',
    title: 'Generals',
    desc: 'Home content, Paywall, Discount, TRAIN PRO, Images, Videos',
    href: '/admin/app-settings/generals',
    category: 'Menu',
    keywords: ['generals', 'others', 'menu'],
  },
  {
    id: 'why-choose-me',
    title: 'Why choose me',
    desc: 'Results-Driven, Quality Assured, Collaborative cards',
    href: '/admin/app-settings/home/why-choose-me',
    category: 'Home',
    keywords: ['why', 'why choose me', 'results', 'quality', 'collaborative'],
  },
  {
    id: 'statistics',
    title: 'Statistics',
    desc: 'Workouts, calories, hours, satisfaction metrics',
    href: '/admin/app-settings/home/statistics',
    category: 'Home',
    keywords: [
      'statistics',
      'stats',
      'workouts',
      'calories',
      'hours',
      'satisfaction',
    ],
  },
  {
    id: 'characteristics',
    title: 'Characteristics',
    desc: 'Personalized Plans, Track Progress, Coach Function, Nutrition',
    href: '/admin/app-settings/home/characteristics',
    category: 'Home',
    keywords: [
      'characteristics',
      'personalized plans',
      'track progress',
      'coach function',
      'nutrition guidance',
    ],
  },
  {
    id: 'faq',
    title: 'FAQ',
    desc: 'Add/edit FAQ questions and answers',
    href: '/admin/app-settings/home/faq',
    category: 'Home',
    keywords: ['faq', 'question', 'answer', 'help'],
  },
  {
    id: 'qualities',
    title: 'Qualities',
    desc: 'We built it just for you — Strong, Focused, Personalized',
    href: '/admin/app-settings/feature/qualities',
    category: 'Feature',
    keywords: [
      'qualities',
      'built for you',
      'strong',
      'focused',
      'personalized',
      'results-driven',
      'trait',
    ],
  },
  {
    id: 'details-features',
    title: 'Details features',
    desc: 'Unlock everything you need — titles, descriptions, badges',
    href: '/admin/app-settings/feature/details-features',
    category: 'Feature',
    keywords: [
      'unlock',
      'details features',
      'features',
      'badge',
      'hot',
      'vip',
      'coach mode',
      'nutrition',
      'ai workout',
      'exercise videos',
      'progress tracking',
    ],
  },
  {
    id: 'testimonials',
    title: 'Testimonials',
    desc: 'Create/edit reviews, photos, presentation carousel',
    href: '/admin/app-settings/feature/testimonials',
    category: 'Feature',
    keywords: [
      'testimonial',
      'review',
      'love',
      'users love us',
      'carousel',
      'presentation',
      'mike',
      'shaun',
    ],
  },
  {
    id: 'version-details',
    title: 'Version details',
    desc: 'Free / Basic / Premium / Pro plan cards',
    href: '/admin/app-settings/feature/version-details',
    category: 'Feature',
    keywords: [
      'version',
      'plan',
      'subscription',
      'price',
      'currency',
      'eur',
      'usd',
      'premium',
      'pro',
      'free',
      'basic',
    ],
  },
  {
    id: 'features-titles',
    title: 'Features titles',
    desc: 'Customized plans, 24/7 AI trainer, Progress tracking chips',
    href: '/admin/app-settings/features-titles',
    category: 'Features titles',
    keywords: [
      'features titles',
      'customized plans',
      'ai trainer',
      'unlimited workouts',
      'chips',
    ],
  },
  {
    id: 'overview',
    title: 'Overview',
    desc: 'Dashboard status and config version',
    href: '/admin/app-settings/overview',
    category: 'Overview',
    keywords: ['overview', 'dashboard', 'status', 'version'],
  },
  {
    id: 'colors',
    title: 'Colors',
    desc: 'Brand orange, backgrounds, borders, accents',
    href: '/admin/app-settings/colors',
    category: 'Colors',
    keywords: [
      'color',
      'palette',
      'orange',
      'blue',
      'bg',
      'theme',
      'brand',
      'accent',
    ],
  },
  {
    id: 'home-content',
    title: 'Home content',
    desc: 'Brand title, hero video, CTAs',
    href: '/admin/app-settings/generals/home-content',
    category: 'Generals',
    keywords: [
      'home content',
      'hero',
      'video',
      'mp4',
      'upload video',
      'cta',
      'signup',
      'login',
      'confidence',
      'brand',
      'fitai',
    ],
  },
  {
    id: 'languages',
    title: 'Languages',
    desc: 'Translate strings for 12 locales + Apply Translation',
    href: '/admin/app-settings/languages',
    category: 'Languages',
    keywords: [
      'language',
      'i18n',
      'translate',
      'translation',
      'locale',
      'italiano',
      'français',
      'apply translation',
    ],
  },
  {
    id: 'discount',
    title: 'Discount',
    desc: 'Promo CODE, discount %, expiration for Claim discount',
    href: '/admin/app-settings/generals/discount',
    category: 'Generals',
    keywords: [
      'discount',
      'promo',
      'code',
      'coupon',
      'percent',
      'expiration',
      'claim discount',
      'offer',
    ],
  },
  {
    id: 'paywall',
    title: 'Paywall',
    desc: 'Offer tiers, discounts, trial copy, athletes image',
    href: '/admin/app-settings/generals/paywall',
    category: 'Generals',
    keywords: ['paywall', 'trial', 'discount', 'tier', 'offer', 'billing'],
  },
  {
    id: 'train-pro',
    title: 'TRAIN PRO',
    desc: 'Headline, CTAs, guarantee',
    href: '/admin/app-settings/generals/train-pro',
    category: 'Generals',
    keywords: ['train', 'train pro', 'guarantee', 'headline'],
  },
  {
    id: 'images',
    title: 'Images',
    desc: 'Paywall / TRAIN PRO image pools and rotation',
    href: '/admin/app-settings/generals/images',
    category: 'Generals',
    keywords: [
      'image',
      'photo',
      'upload',
      'banner',
      'rotate',
      'gallery',
      'add images',
    ],
  },
  {
    id: 'videos',
    title: 'Videos',
    desc: 'Hero presentation videos by language, visitor type, country, sport',
    href: '/admin/app-settings/generals/videos',
    category: 'Generals',
    keywords: [
      'video',
      'hero',
      'mp4',
      'language',
      'visitor',
      'athlete',
      'coach',
      'playlist',
      'presentation',
    ],
  },
  {
    id: 'marketing',
    title: 'Manage marketing',
    desc: 'Avatars, Reels, Checks — images & videos with targeting',
    href: '/admin/app-settings/marketing',
    category: 'Marketing',
    keywords: [
      'marketing',
      'manage marketing',
      'avatars',
      'reels',
      'checks',
      'promo',
      'campaign',
    ],
  },
  {
    id: 'marketing-avatars',
    title: 'Avatars',
    desc: 'Marketing avatar images and videos',
    href: '/admin/app-settings/marketing/avatars',
    category: 'Marketing',
    keywords: ['avatars', 'avatar', 'marketing images', 'marketing videos'],
  },
  {
    id: 'marketing-reels',
    title: 'Reels',
    desc: 'Marketing reel images and videos',
    href: '/admin/app-settings/marketing/reels',
    category: 'Marketing',
    keywords: ['reels', 'reel', 'short video', 'marketing'],
  },
  {
    id: 'marketing-checks',
    title: 'Checks',
    desc: 'Marketing check images and videos',
    href: '/admin/app-settings/marketing/checks',
    category: 'Marketing',
    keywords: ['checks', 'check', 'marketing'],
  },
];

const COLOR_FIELDS: SearchHit[] = [
  'orange',
  'orangeHot',
  'gold',
  'goldSoft',
  'bg',
  'bgElevated',
  'bgCard',
  'white',
  'whiteMuted',
  'whiteDim',
  'red',
  'border',
  'borderSoft',
  'borderOrange',
  'black',
].map((key) => ({
  id: `color-${key}`,
  title: key,
  desc: `Color token on Colors page`,
  href: '/admin/app-settings/colors',
  category: 'Color',
  keywords: [key, 'color', 'palette'],
}));

function groupForKey(key: string) {
  return (
    I18N_GROUPS.find((g) => g.keys.includes(key))?.id ||
    key.split('.')[0] ||
    'common'
  );
}

function pageForI18nKey(key: string): { href: string; category: string } {
  if (key.startsWith('why.')) {
    return {
      href: '/admin/app-settings/home/why-choose-me',
      category: 'Why choose me field',
    };
  }
  if (key.startsWith('home.')) {
    return {
      href: '/admin/app-settings/generals/home-content',
      category: 'Home field',
    };
  }
  if (key.startsWith('train.faq') || key === 'train.faqTitle') {
    return { href: '/admin/app-settings/home/faq', category: 'FAQ field' };
  }
  if (/^train\.stat\d/.test(key)) {
    return { href: '/admin/app-settings/home/statistics', category: 'Statistics field' };
  }
  if (/^train\.feat\d/.test(key)) {
    return {
      href: '/admin/app-settings/home/characteristics',
      category: 'Characteristics field',
    };
  }
  if (key === 'features.builtFor' || key.startsWith('features.trait')) {
    return { href: '/admin/app-settings/feature/qualities', category: 'Qualities field' };
  }
  if (
    key === 'features.unlockTitle' ||
    key === 'features.unlockSub' ||
    /^features\.unlock\d+(Title|Desc|Badge)$/.test(key)
  ) {
    return {
      href: '/admin/app-settings/feature/details-features',
      category: 'Details features field',
    };
  }
  if (key === 'features.loveSub' || key.startsWith('testimonials.')) {
    return {
      href: '/admin/app-settings/feature/testimonials',
      category: 'Testimonials field',
    };
  }
  if (key.startsWith('train.')) {
    return {
      href: '/admin/app-settings/generals/train-pro',
      category: 'TRAIN PRO field',
    };
  }
  if (/^paywall\.feature\d/.test(key)) {
    return {
      href: '/admin/app-settings/features-titles',
      category: 'Features titles field',
    };
  }
  if (key.startsWith('paywall.')) {
    return { href: '/admin/app-settings/generals/paywall', category: 'Paywall field' };
  }
  if (key.startsWith('plans.')) {
    return {
      href: '/admin/app-settings/feature/version-details',
      category: 'Version details field',
    };
  }
  const group = groupForKey(key);
  return {
    href: `/admin/app-settings/languages?group=${encodeURIComponent(group)}&highlight=${encodeURIComponent(key)}`,
    category: 'Language key',
  };
}

const FIELD_HITS: SearchHit[] = Object.entries(ENGLISH_STRINGS).map(
  ([key, value]) => {
    const page = pageForI18nKey(key);
    const langHref = `/admin/app-settings/languages?group=${encodeURIComponent(
      groupForKey(key)
    )}&highlight=${encodeURIComponent(key)}`;
    return {
      id: `field-${key}`,
      title: key,
      desc: value.slice(0, 120),
      href: page.category === 'Language key' ? page.href : langHref,
      category: page.category,
      keywords: [
        key,
        value,
        key.replace(/\./g, ' '),
        groupForKey(key),
        'edit',
        'field',
        'string',
      ],
    };
  }
);

const ALIAS_HITS: SearchHit[] = [
  {
    id: 'alias-why',
    title: 'Why Choose Me',
    desc: 'Home → Why choose me tab',
    href: '/admin/app-settings/home/why-choose-me',
    category: 'Alias',
    keywords: ['why', 'why choose me', 'results', 'quality', 'collaborative'],
  },
  {
    id: 'alias-hero-image',
    title: 'Home hero image',
    desc: 'Paywall / TRAIN PRO images (hero clips are under Videos)',
    href: '/admin/app-settings/generals/images',
    category: 'Alias',
    keywords: ['hero image', 'break limits', 'banner', 'photo'],
  },
  {
    id: 'alias-hero-video',
    title: 'Home hero video',
    desc: 'Upload presentation videos filtered by language & visitor type',
    href: '/admin/app-settings/generals/videos',
    category: 'Alias',
    keywords: [
      'hero video',
      'presentation video',
      'mp4',
      'language video',
      'visitor video',
    ],
  },

  {
    id: 'alias-apply-translation',
    title: 'Apply Translation',
    desc: 'Fill translations from browser translator / seeds',
    href: '/admin/app-settings/languages',
    category: 'Alias',
    keywords: ['apply translation', 'translate', 'auto translate', 'browser'],
  },
  {
    id: 'alias-plans',
    title: 'Plans',
    desc: 'Feature → Version details tab',
    href: '/admin/app-settings/feature/version-details',
    category: 'Alias',
    keywords: ['plans', 'subscription plans'],
  },
  {
    id: 'alias-unlock',
    title: 'Unlock features',
    desc: 'Feature → Details features tab',
    href: '/admin/app-settings/feature/details-features',
    category: 'Alias',
    keywords: ['unlock features', 'unlock'],
  },
];

export const SEARCH_INDEX: SearchHit[] = [
  ...SECTION_HITS,
  ...COLOR_FIELDS,
  ...FIELD_HITS,
  ...ALIAS_HITS,
];

function normalize(text: string) {
  return text.toLowerCase().normalize('NFKD').replace(/\s+/g, ' ').trim();
}

export function searchDashboard(query: string, limit = 40): SearchHit[] {
  const q = normalize(query);
  if (!q) return SECTION_HITS.filter((h) => h.category === 'Menu');

  const terms = q.split(' ').filter(Boolean);
  const scored = SEARCH_INDEX.map((hit) => {
    const hay = normalize(
      [hit.title, hit.desc, hit.category, ...hit.keywords].join(' ')
    );
    let score = 0;
    if (hay.includes(q)) score += 20;
    if (normalize(hit.title).startsWith(q)) score += 30;
    if (normalize(hit.title) === q) score += 50;
    for (const term of terms) {
      if (hay.includes(term)) score += 8;
      if (normalize(hit.title).includes(term)) score += 12;
    }
    if (
      hit.category === 'Menu' ||
      hit.category === 'Home' ||
      hit.category === 'Feature' ||
      hit.category === 'Features titles' ||
      hit.category === 'Generals'
    ) {
      score += 2;
    }
    return { hit, score };
  })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title));

  return scored.slice(0, limit).map((row) => row.hit);
}
