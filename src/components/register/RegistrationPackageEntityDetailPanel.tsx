'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import SubscriptionMembershipSharingDisplay, {
  getSubscriptionSharingDaysValue,
} from '@/components/admin/subscriptions/SubscriptionMembershipSharingDisplay';
import RegistrationVersionLastNewsBlock from './RegistrationVersionLastNewsBlock';
import { getSubscriptionEditData } from '@/lib/admin/subscriptionSettingsMock';
import {
  getDetailedOverviewForEntity,
  getEntityDisplayTitle,
  getOverviewFeaturesForEntity,
  getSubscriptionRowForEntity,
  REGISTRATION_USER_TYPE_TABS,
  type RegistrationPackageCategory,
  type RegistrationSelectedEntity,
  type RegistrationUserType,
} from '@/lib/registration/waysToGetStarted';
import RegistrationClubPricelistsPanel, {
  type ClubPricelistTab,
} from './RegistrationClubPricelistsPanel';
import { PackageSeparatorIcon } from '@/components/admin/subscriptions/PackageSeparatorIcon';
import { getRegistrationUiLabels } from '@/lib/registration/registrationUiLabels';
import { PACKAGE_DESCRIPTION_ROW_CHARS } from '@/lib/admin/packageSettingsLang';

type EntityDetailTab =
  | 'overview'
  | 'detailed_overview'
  | 'availability_shares'
  | 'last_news'
  | 'club_pricelists';

export type RegistrationEntityDetailTab = EntityDetailTab;

const ENTITY_TABS: { key: EntityDetailTab; labelKey: 'generalOverview' | 'availabilityShares' | 'lastNews' | 'clubPricelists'; clubOnly?: boolean }[] = [
  { key: 'overview', labelKey: 'generalOverview' },
  { key: 'availability_shares', labelKey: 'availabilityShares' },
  { key: 'last_news', labelKey: 'lastNews' },
  { key: 'club_pricelists', labelKey: 'clubPricelists', clubOnly: true },
];

type RegistrationPackageEntityDetailPanelProps = {
  entity: RegistrationSelectedEntity;
  userType: RegistrationUserType;
  lang: string;
  category: RegistrationPackageCategory;
  onClose?: () => void;
  /** When true, renders inline (dashboard) instead of as a modal overlay. */
  embedded?: boolean;
  /** When true, sits under the comparison table instead of covering it. */
  flow?: boolean;
  initialActiveTab?: EntityDetailTab;
  initialClubSubTab?: ClubPricelistTab;
};

function NoImagePlaceholder() {
  return (
    <div className="flex h-16 w-16 items-center justify-center border border-gray-300 bg-gray-100 text-[9px] font-semibold uppercase text-gray-500 text-center leading-tight">
      No image available
    </div>
  );
}

function FeatureImage({
  src,
  onClick,
}: {
  src: string;
  onClick?: () => void;
}) {
  if (!src) return <NoImagePlaceholder />;
  return (
    <button
      type="button"
      onClick={onClick}
      className="block cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#337ab7]"
      aria-label="View enlarged image"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-16 w-16 border border-gray-300 object-cover bg-white" />
    </button>
  );
}

function EnlargedImageModal({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enlarged package image"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-[#444] p-2 text-white hover:bg-black"
        aria-label="Close enlarged image"
      >
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="max-h-[85vh] max-w-[90vw] border-4 border-white bg-white object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>,
    document.body,
  );
}

function OverviewTab({
  entity,
  userType,
  lang,
  category,
}: {
  entity: RegistrationSelectedEntity;
  userType: RegistrationUserType;
  lang: string;
  category: RegistrationPackageCategory;
}) {
  const labels = getRegistrationUiLabels(lang);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [expandedDescIds, setExpandedDescIds] = useState<Set<number>>(new Set());
  const [overviewFocusId, setOverviewFocusId] = useState<number | null>(null);

  const features = useMemo(
    () => getOverviewFeaturesForEntity(userType, entity.tierKey, lang, category),
    [userType, entity.tierKey, lang, category],
  );

  const packageFeatures = useMemo(
    () => features.filter((f) => f.kind !== 'separator'),
    [features],
  );

  useEffect(() => {
    setCarouselIndex(0);
    setOverviewFocusId(null);
    setExpandedDescIds(new Set());
  }, [userType, entity.tierKey, lang, category]);

  const title = getEntityDisplayTitle(userType, entity.versionLabel);
  const focused =
    overviewFocusId != null
      ? packageFeatures.find((f) => f.id === overviewFocusId) ?? null
      : packageFeatures[carouselIndex] ?? null;
  const focusIndex =
    focused == null ? -1 : packageFeatures.findIndex((f) => f.id === focused.id);

  const toggleDesc = (id: number, full: string, preview: string) => {
    if (!full || full === preview) return;
    setExpandedDescIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex h-full min-h-[320px] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-300 bg-white px-3 py-2">
        <div className="bg-[#337ab7] px-3 py-1.5 text-sm font-bold text-white">{title}</div>
        <span className="bg-[#444] px-3 py-1.5 text-xs font-bold text-white">
          {labels.generalOverview}
        </span>
      </div>

      {enlargedImage ? (
        <EnlargedImageModal src={enlargedImage} onClose={() => setEnlargedImage(null)} />
      ) : null}

      {focused && overviewFocusId != null ? (
        <div className="flex flex-1 flex-col overflow-hidden bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-[#f9f9f9] px-3 py-2">
            <button
              type="button"
              disabled={focusIndex <= 0}
              onClick={() => {
                const prev = packageFeatures[focusIndex - 1];
                if (prev) {
                  setOverviewFocusId(prev.id);
                  setCarouselIndex(focusIndex - 1);
                }
              }}
              className="border border-gray-300 bg-white px-3 py-1 text-xs font-bold disabled:opacity-40"
            >
              {labels.previous}
            </button>
            <span className="text-xs text-gray-700">
              {labels.packageOf(focusIndex + 1, packageFeatures.length)}
            </span>
            <button
              type="button"
              disabled={focusIndex < 0 || focusIndex >= packageFeatures.length - 1}
              onClick={() => {
                const next = packageFeatures[focusIndex + 1];
                if (next) {
                  setOverviewFocusId(next.id);
                  setCarouselIndex(focusIndex + 1);
                }
              }}
              className="border border-gray-300 bg-white px-3 py-1 text-xs font-bold disabled:opacity-40"
            >
              {labels.next}
            </button>
            <button
              type="button"
              onClick={() => setOverviewFocusId(null)}
              className="ml-auto border border-gray-400 bg-[#eee] px-3 py-1 text-xs font-bold"
            >
              {labels.back}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <h3 className="text-lg font-bold text-black">{focused.title}</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-800">
              {focused.fullDescription || focused.description || '—'}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {focused.pictures.map((picture, pictureIndex) => (
                <FeatureImage
                  key={`${focused.id}-focus-pic-${pictureIndex}`}
                  src={picture}
                  onClick={picture ? () => setEnlargedImage(picture) : undefined}
                />
              ))}
            </div>
            {focused.html ? (
              <div className="mt-6 border-t border-gray-200 pt-4">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                  {labels.fullPackageOverview}
                </div>
                <div
                  className="prose prose-sm max-w-none text-gray-800"
                  dangerouslySetInnerHTML={{ __html: focused.html }}
                />
              </div>
            ) : (
              <p className="mt-6 text-sm text-gray-600">{labels.noFeatures}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto bg-white">
          {features.length === 0 ? (
            <p className="p-6 text-sm text-gray-600">{labels.noFeatures}</p>
          ) : (
            features.map((feature) =>
              feature.kind === 'separator' ? (
                <div
                  key={feature.id}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold"
                  style={{ backgroundColor: feature.backgroundColor, color: feature.titleColor }}
                >
                  <PackageSeparatorIcon
                    icon={feature.icon}
                    className="h-4 w-4"
                    titleColor={feature.titleColor}
                  />
                  {feature.title}
                </div>
              ) : (
                <div
                  key={feature.id}
                  className="flex flex-wrap items-start gap-3 border-b border-gray-200 px-4 py-4"
                >
                  <div className="flex gap-2">
                    {feature.pictures.map((picture, pictureIndex) => (
                      <FeatureImage
                        key={`${feature.id}-pic-${pictureIndex}`}
                        src={picture}
                        onClick={picture ? () => setEnlargedImage(picture) : undefined}
                      />
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#5cb85c] stroke-[3]" />
                      <span className="font-bold text-black">{feature.title}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const idx = packageFeatures.findIndex((f) => f.id === feature.id);
                          if (idx >= 0) setCarouselIndex(idx);
                          setOverviewFocusId(feature.id);
                        }}
                        className="ml-auto shrink-0 border border-gray-800 bg-[#333] px-2 py-1 text-[11px] font-bold text-white hover:bg-black"
                      >
                        {labels.overviewDetails}
                      </button>
                    </div>
                    {feature.description || feature.fullDescription ? (
                      <button
                        type="button"
                        onClick={() =>
                          toggleDesc(feature.id, feature.fullDescription, feature.description)
                        }
                        style={{ width: `${PACKAGE_DESCRIPTION_ROW_CHARS}ch` }}
                        className="mt-1 block max-w-full whitespace-pre-wrap text-left text-sm leading-6 text-gray-800"
                      >
                        {expandedDescIds.has(feature.id)
                          ? feature.fullDescription || feature.description
                          : feature.description || feature.fullDescription}
                        {!expandedDescIds.has(feature.id) &&
                        feature.fullDescription &&
                        feature.fullDescription !== feature.description ? (
                          <span className="ml-1 text-[#337ab7]">{labels.seeMore}</span>
                        ) : null}
                      </button>
                    ) : null}
                  </div>
                </div>
              ),
            )
          )}
        </div>
      )}
    </div>
  );
}

function DetailedOverviewTab({
  entity,
  userType,
  lang,
  category,
}: {
  entity: RegistrationSelectedEntity;
  userType: RegistrationUserType;
  lang: string;
  category: RegistrationPackageCategory;
}) {
  const items = useMemo(
    () => getDetailedOverviewForEntity(userType, entity.tierKey, lang, category),
    [userType, entity.tierKey, lang, category],
  );
  const title = getEntityDisplayTitle(userType, entity.versionLabel);

  if (items.length === 0) {
    return (
      <p className="p-6 text-sm text-gray-600">
        No detailed overviews available for enabled packages in this version.
      </p>
    );
  }

  return (
    <div className="overflow-y-auto p-4">
      <h3 className="mb-4 text-base font-bold text-gray-800">{title}</h3>
      <div className="space-y-6">
        {items.map((item) => (
          <section key={item.id} className="border border-gray-300 bg-white">
            <div className="border-b border-gray-300 bg-[#7eb8da] px-4 py-2 text-sm font-bold text-gray-900">
              {item.title}
            </div>
            <div
              className="prose prose-sm max-w-none p-4 text-gray-800"
              dangerouslySetInnerHTML={{ __html: item.html }}
            />
          </section>
        ))}
      </div>
    </div>
  );
}

function AvailabilitySharesTab({
  entity,
  userType,
  lang,
}: {
  entity: RegistrationSelectedEntity;
  userType: RegistrationUserType;
  lang: string;
}) {
  const row = getSubscriptionRowForEntity(entity);
  const editData = entity.subscriptionId ? getSubscriptionEditData(entity.subscriptionId, false) : null;

  if (!row || !editData) {
    return (
      <p className="p-6 text-sm text-gray-600">
        Availability settings are not available for this version.
      </p>
    );
  }

  const subscriptionUserType = REGISTRATION_USER_TYPE_TABS.find((t) => t.key === userType)
    ?.subscriptionType ?? 'athlete';

  return (
    <div className="overflow-y-auto p-4">
      <SubscriptionMembershipSharingDisplay
        settings={editData.settings}
        userType={subscriptionUserType}
        daysValue={getSubscriptionSharingDaysValue(row.days1, row.days2)}
        mode="registration"
        lang={lang}
      />
    </div>
  );
}

function LastNewsTab({ entity, lang }: { entity: RegistrationSelectedEntity; lang: string }) {
  const editData = entity.subscriptionId ? getSubscriptionEditData(entity.subscriptionId, false) : null;

  if (!editData) {
    return (
      <p className="p-6 text-sm text-gray-600">Last news is not available for this version.</p>
    );
  }

  return (
    <RegistrationVersionLastNewsBlock
      lastNewsByLang={editData.settings.lastNewsByLang}
      lang={lang}
      variant="tab"
    />
  );
}

export default function RegistrationPackageEntityDetailPanel({
  entity,
  userType,
  lang,
  category,
  onClose,
  embedded = false,
  flow = false,
  initialActiveTab,
  initialClubSubTab = 'versions_features',
}: RegistrationPackageEntityDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<EntityDetailTab>(initialActiveTab ?? 'overview');
  const [clubSubTab, setClubSubTab] = useState<ClubPricelistTab>(initialClubSubTab);
  const [showClubSubNav, setShowClubSubNav] = useState(
    initialActiveTab === 'club_pricelists',
  );

  const labels = getRegistrationUiLabels(lang);
  const visibleTabs = ENTITY_TABS.filter((tab) => !tab.clubOnly || userType === 'club');

  const handleTabClick = (tab: EntityDetailTab) => {
    if (tab === 'club_pricelists') {
      setShowClubSubNav(true);
      setActiveTab(tab);
      return;
    }
    setShowClubSubNav(false);
    setActiveTab(tab);
  };

  const handleClubBack = () => {
    setShowClubSubNav(false);
    setActiveTab('overview');
  };

  const containerClass = flow
    ? 'relative mt-4 flex h-[520px] w-full flex-col overflow-hidden rounded-md border border-gray-300 bg-white'
    : embedded
      ? 'absolute inset-0 z-10 flex flex-col overflow-hidden bg-white'
      : 'absolute inset-x-2 bottom-2 top-24 z-20 flex flex-col overflow-hidden rounded-md border-2 border-gray-400 bg-white shadow-2xl sm:inset-x-4';

  return (
    <div className={containerClass}>
      {!embedded && onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 z-30 rounded-full bg-[#444] p-1 text-white hover:bg-black"
          aria-label="Close details"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}

      {!showClubSubNav ? (
        <div
          className={`flex flex-wrap border-b border-gray-300 bg-[#f0f0f0] ${embedded ? '' : 'pr-10'}`}
        >
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabClick(tab.key)}
                className={`px-3 py-2 text-xs sm:text-sm font-bold border-r border-gray-300 transition-colors ${
                  isActive
                    ? 'bg-[#555] text-white'
                    : tab.clubOnly
                      ? 'bg-[#ddd] text-[#c71585] hover:bg-[#ccc]'
                      : 'bg-[#ddd] text-gray-800 hover:bg-[#ccc]'
                }`}
              >
                {labels[tab.labelKey]}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex-1 overflow-hidden">
        {showClubSubNav && activeTab === 'club_pricelists' ? (
          <RegistrationClubPricelistsPanel
            lang={lang}
            activeSubTab={clubSubTab}
            onSubTabChange={setClubSubTab}
            onBack={handleClubBack}
          />
        ) : activeTab === 'overview' ? (
          <OverviewTab entity={entity} userType={userType} lang={lang} category={category} />
        ) : activeTab === 'detailed_overview' ? (
          <DetailedOverviewTab
            entity={entity}
            userType={userType}
            lang={lang}
            category={category}
          />
        ) : activeTab === 'availability_shares' ? (
          <AvailabilitySharesTab entity={entity} userType={userType} lang={lang} />
        ) : activeTab === 'last_news' ? (
          <LastNewsTab entity={entity} lang={lang} />
        ) : null}
      </div>
    </div>
  );
}
