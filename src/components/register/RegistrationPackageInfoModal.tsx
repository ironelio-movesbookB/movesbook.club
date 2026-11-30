'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import {
  buildSelectedEntity,
  formatRegistrationPrice,
  getDefaultPackageReviewCategory,
  getPackageReviewRowsForCategory,
  getRegistrationPackageViewMode,
  getUserTypeReviewLabel,
  getVersionColumnsForUserType,
  REGISTRATION_PACKAGE_SECTIONS,
  type RegistrationPackageCategory,
  type RegistrationPackageReviewRow,
  type RegistrationSelectedEntity,
  type RegistrationUserType,
} from '@/lib/registration/waysToGetStarted';
import {
  getDefaultRegistrationPurchaseTab,
  reloadPackageSettingsFromStorage,
  subscribePackageSettingsChanged,
} from '@/lib/admin/packageSettingsMock';
import { PACKAGE_DESCRIPTION_ROW_CHARS } from '@/lib/admin/packageSettingsLang';
import type { PackageViewMode } from '@/types/adminPackageSettings';
import RegistrationPackageEntityDetailPanel, {
  type RegistrationEntityDetailTab,
} from './RegistrationPackageEntityDetailPanel';
import type { ClubPricelistTab } from './RegistrationClubPricelistsPanel';
import {
  formatCountryPrice,
  priceForCountry,
  type CountryPriceInfo,
} from '@/lib/countries/countryPriceFormula';
import { PackageSeparatorIcon } from '@/components/admin/subscriptions/PackageSeparatorIcon';
import { getRegistrationUiLabels } from '@/lib/registration/registrationUiLabels';

type RegistrationPackageInfoModalProps = {
  isOpen: boolean;
  onClose: () => void;
  userType: RegistrationUserType;
  lang: string;
  onPurchaseVersion?: (subscriptionId: number) => void;
  countryPrice?: CountryPriceInfo | null;
};

export default function RegistrationPackageInfoModal({
  isOpen,
  onClose,
  userType,
  lang,
  onPurchaseVersion,
  countryPrice = null,
}: RegistrationPackageInfoModalProps) {
  const formatVersionPrice = (price: number) =>
    countryPrice
      ? formatCountryPrice(priceForCountry(price, countryPrice.factor), countryPrice)
      : formatRegistrationPrice(price);
  const [category, setCategory] = useState<RegistrationPackageCategory>('management');
  const [viewMode, setViewMode] = useState<PackageViewMode>('standard');
  const [settingsTick, setSettingsTick] = useState(0);
  const [detailPackage, setDetailPackage] = useState<RegistrationPackageReviewRow | null>(null);
  const [detailMode, setDetailMode] = useState<'description' | 'overview'>('description');
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<RegistrationSelectedEntity | null>(null);
  const [purchasePanelTab, setPurchasePanelTab] = useState<
    RegistrationEntityDetailTab | undefined
  >();
  const [purchaseClubSubTab, setPurchaseClubSubTab] = useState<ClubPricelistTab>(
    'versions_features',
  );
  const [purchasedTierKey, setPurchasedTierKey] = useState<string | null>(null);
  const [detailScroll, setDetailScroll] = useState(0);
  const detailSectionRef = useRef<HTMLDivElement>(null);
  const reviewScrollRef = useRef<HTMLDivElement>(null);
  const savedReviewScroll = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    // Always re-read Packages Infos so deletes / publish / separators match admin settings.
    reloadPackageSettingsFromStorage();
    setViewMode(getRegistrationPackageViewMode());
    setCategory(getDefaultPackageReviewCategory(userType, lang));
    setSettingsTick((tick) => tick + 1);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const unsubscribe = subscribePackageSettingsChanged(() => {
      reloadPackageSettingsFromStorage();
      setSettingsTick((tick) => tick + 1);
    });
    return () => {
      document.body.style.overflow = prev;
      unsubscribe();
    };
  }, [isOpen, userType, lang]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedEntity(null);
      setCategory('management');
      setViewMode(getRegistrationPackageViewMode());
      setDetailPackage(null);
      setDetailMode('description');
      setPurchasePanelTab(undefined);
      setPurchasedTierKey(null);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedEntity(null);
  }, [userType, category]);

  useEffect(() => {
    if (!isOpen || !selectedEntity || detailScroll === 0) return;
    const node = detailSectionRef.current;
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [isOpen, selectedEntity, detailScroll, purchasePanelTab, purchaseClubSubTab]);

  const packages = useMemo(
    () => getPackageReviewRowsForCategory(userType, lang, category),
    [userType, lang, category, settingsTick],
  );

  if (!isOpen) return null;

  const labels = getRegistrationUiLabels(lang);
  const versionColumns = getVersionColumnsForUserType(userType);
  const userTypeLabel = getUserTypeReviewLabel(userType);
  const black = viewMode === 'black';
  const line = black ? 'border-white/15' : 'border-white/30';
  const shell = black ? 'border-transparent bg-black text-white' : 'border-white/30 bg-[#337ab7] text-white';
  const headerBg = black ? 'bg-black' : 'bg-[#337ab7]';
  const rowAlt = black ? 'bg-black' : 'bg-[#2e6da4]';
  const rowBase = black ? 'bg-black' : 'bg-[#337ab7]';
  const band = black ? 'bg-black' : 'bg-[#2a6496]';
  const highlightedColumn = Math.min(1, Math.max(0, versionColumns.length - 1));
  const highlightCell = black ? 'bg-[#140c1f]' : '';
  const blackCtaLabel = (columnIndex: number, price: number) =>
    columnIndex === 0 || price <= 0 ? labels.startNow : labels.choose;

  const rememberReviewScroll = () => {
    if (selectedEntity) return;
    savedReviewScroll.current = reviewScrollRef.current?.scrollTop ?? 0;
  };

  const handleOtherInfo = (tierKey: string, columnIndex: number) => {
    rememberReviewScroll();
    setPurchasePanelTab(undefined);
    setSelectedEntity(buildSelectedEntity(userType, tierKey, columnIndex));
    setDetailScroll((tick) => tick + 1);
  };

  const handlePurchase = (tierKey: string, columnIndex: number) => {
    const entity = buildSelectedEntity(userType, tierKey, columnIndex);
    setPurchasedTierKey(tierKey);
    // Keep version + price selected on the registration form.
    if (entity.subscriptionId != null) {
      onPurchaseVersion?.(entity.subscriptionId);
    }

    // Club: open Purchase options (Club Pricelists). Tabs respect Other Settings;
    // Versions and features is always available here.
    if (userType === 'club') {
      reloadPackageSettingsFromStorage();
      rememberReviewScroll();
      setPurchaseClubSubTab(getDefaultRegistrationPurchaseTab() as ClubPricelistTab);
      setPurchasePanelTab('club_pricelists');
      setSelectedEntity(entity);
      setDetailScroll((tick) => tick + 1);
      return;
    }

    onClose();
  };

  const closeDetailSection = () => {
    const top = savedReviewScroll.current;
    setSelectedEntity(null);
    setPurchasePanelTab(undefined);
    window.requestAnimationFrame(() => {
      reviewScrollRef.current?.scrollTo({ top, behavior: 'smooth' });
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
        aria-label="Close"
      />

      <div className={`relative z-10 flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg shadow-2xl ${headerBg}`}>
        <div className="flex items-start justify-between gap-4 px-4 sm:px-6 pt-5 pb-3">
          <div className="min-w-0">
            <h2 className="text-2xl sm:text-4xl font-bold italic text-white uppercase tracking-wide">
              Product Review
            </h2>
            <p className="mt-2 text-sm sm:text-base text-white/95 max-w-2xl leading-snug">
              Sign-up today for a free Training Log account and get unprecedented insight into
              your workouts
            </p>
          </div>
          <div className="flex shrink-0 gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="bg-[#444] hover:bg-[#222] text-white text-xs sm:text-sm font-bold px-4 py-2 rounded shadow"
            >
              Back
            </button>
          </div>
        </div>

        <div ref={reviewScrollRef} className="flex-1 overflow-auto px-2 sm:px-4 pb-4 relative">
          {black ? (
            <div className="mb-3 flex flex-wrap gap-2">
              {REGISTRATION_PACKAGE_SECTIONS.map((section) => (
                <button
                  key={section.key}
                  type="button"
                  onClick={() => setCategory(section.key)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                    category === section.key
                      ? 'bg-white text-black'
                      : 'bg-[#1c1c1c] text-white ring-1 ring-white/20 hover:bg-[#2a2a2a]'
                  }`}
                >
                  {section.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className={`min-w-[640px] border ${shell}`}>
            <table className="w-full border-collapse text-white">
              <thead>
                {black ? (
                  <>
                    <tr className={`border-b ${line}`}>
                      <th className="w-[42%] px-3 py-4 text-left align-bottom">
                        <div className="text-xs font-semibold uppercase tracking-wide text-white/50">
                          {userTypeLabel}
                        </div>
                      </th>
                      {versionColumns.map((version, columnIndex) => (
                        <th
                          key={`${version.subscriptionId ?? version.key}-${columnIndex}`}
                          className={`min-w-[110px] px-2 py-4 text-center align-bottom ${
                            columnIndex === highlightedColumn ? highlightCell : ''
                          }`}
                        >
                          <div className="text-sm font-bold text-white">{version.label}</div>
                          <button
                            type="button"
                            onClick={() => handlePurchase(version.key, columnIndex)}
                            className={`mt-3 rounded-full px-4 py-1.5 text-[11px] font-bold shadow ${
                              columnIndex === highlightedColumn
                                ? 'bg-gradient-to-r from-[#7c5cff] to-[#ff4ecd] text-white'
                                : 'bg-white text-black'
                            } ${purchasedTierKey === version.key ? 'ring-2 ring-white' : ''}`}
                          >
                            {blackCtaLabel(columnIndex, version.price)}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOtherInfo(version.key, columnIndex)}
                            className={`mt-2 block w-full text-[10px] font-semibold underline-offset-2 hover:underline ${
                              selectedEntity?.tierKey === version.key
                                ? 'text-white'
                                : 'text-white/55'
                            }`}
                          >
                            {labels.otherInfo}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </>
                ) : (
                  <>
                    <tr className={`border-b ${line}`}>
                      <th
                        rowSpan={2}
                        className={`border-r ${line} px-3 py-3 text-left align-bottom w-[42%]`}
                      >
                        <div className="mb-2 text-sm font-bold uppercase">Package</div>
                        <div className="flex flex-wrap gap-1">
                          {REGISTRATION_PACKAGE_SECTIONS.map((section) => (
                            <button
                              key={section.key}
                              type="button"
                              onClick={() => setCategory(section.key)}
                              className={`rounded px-2 py-1 text-[10px] font-bold sm:text-xs ${
                                category === section.key
                                  ? 'bg-[#444] text-white'
                                  : 'bg-[#666] text-white/90 hover:bg-[#555]'
                              }`}
                            >
                              {section.label}
                            </button>
                          ))}
                        </div>
                      </th>
                      <th
                        colSpan={versionColumns.length}
                        className={`border-b ${line} px-2 py-2 text-center text-sm font-bold uppercase`}
                      >
                        {userTypeLabel}
                      </th>
                    </tr>
                    <tr className={`border-b ${line}`}>
                      {versionColumns.map((version, columnIndex) => (
                        <th
                          key={`${version.subscriptionId ?? version.key}-${columnIndex}`}
                          className={`border-r ${line} last:border-r-0 min-w-[100px] px-2 py-2 text-center align-top`}
                        >
                          <div className="text-[10px] font-bold leading-tight sm:text-xs">
                            {version.label}
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-[#dbeafe] sm:text-xs">
                            {formatVersionPrice(version.price)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-white/90 sm:text-xs">
                            Duration: {version.durationDays} days
                          </div>
                        </th>
                      ))}
                    </tr>
                    <tr className={`border-b ${line} ${band}`}>
                      <td
                        className={`border-r ${line} px-3 py-2 text-xs font-semibold italic text-white/95`}
                      >
                        {labels.otherInfo}
                      </td>
                      {versionColumns.map((version, columnIndex) => (
                        <td
                          key={`other-info-${version.key}`}
                          className={`border-r ${line} last:border-r-0 px-2 py-2 text-center`}
                        >
                          <button
                            type="button"
                            onClick={() => handleOtherInfo(version.key, columnIndex)}
                            className={`rounded bg-[#c0392b] px-2 py-1 text-[10px] font-bold text-white shadow hover:bg-[#962d22] sm:text-xs ${
                              selectedEntity?.tierKey === version.key ? 'ring-2 ring-white' : ''
                            }`}
                          >
                            {labels.otherInfo}
                          </button>
                        </td>
                      ))}
                    </tr>
                    <tr className={`border-b ${line} ${band}`}>
                      <td
                        className={`border-r ${line} px-3 py-2 text-xs font-semibold italic text-white/95`}
                      >
                        {labels.pricesForOneYearAccount}
                      </td>
                      {versionColumns.map((version, columnIndex) => (
                        <td
                          key={`price-${version.key}`}
                          className={`border-r ${line} last:border-r-0 px-2 py-2 text-center`}
                        >
                          <button
                            type="button"
                            onClick={() => handlePurchase(version.key, columnIndex)}
                            className={`rounded bg-[#c0392b] px-2 py-1 text-[10px] font-bold text-white shadow hover:bg-[#962d22] sm:text-xs ${
                              purchasedTierKey === version.key ? 'ring-2 ring-white' : ''
                            }`}
                          >
                            {labels.purchase}
                          </button>
                          <div className="mt-1 text-[10px] font-semibold text-[#dbeafe] sm:text-xs">
                            {formatVersionPrice(version.price)}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr className={`border-b ${line} ${band}`}>
                      <td
                        className={`border-r ${line} px-3 py-2 text-xs font-semibold italic text-white/95`}
                      >
                        {labels.duration}
                      </td>
                      {versionColumns.map((version) => (
                        <td
                          key={`duration-${version.key}`}
                          className={`border-r ${line} last:border-r-0 px-2 py-2 text-center text-xs font-semibold text-[#dbeafe]`}
                        >
                          {version.durationDays} {labels.days}
                        </td>
                      ))}
                    </tr>
                  </>
                )}
              </thead>
              <tbody>
                {packages.length === 0 ? (
                  <tr>
                    <td
                      colSpan={versionColumns.length + 1}
                      className="px-4 py-8 text-center text-sm text-white/90"
                    >
                      No published packages in this section. Publish packages in Packages Infos
                      for this section, or choose another tab (Management / Social / Training /
                      Nutrition).
                    </td>
                  </tr>
                ) : (
                  packages.map((pkg, index) =>
                    pkg.kind === 'separator' ? (
                      black ? (
                        <tr key={pkg.id} className={`border-b ${line} bg-black`}>
                          <td colSpan={versionColumns.length + 1} className="px-3 py-3">
                            <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
                              <PackageSeparatorIcon
                                icon={pkg.icon}
                                className="h-4 w-4"
                                titleColor="#ffffff"
                              />
                              {pkg.title}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        <tr key={pkg.id} style={{ backgroundColor: pkg.backgroundColor }}>
                          <td
                            colSpan={versionColumns.length + 1}
                            className="px-3 py-2"
                            style={{ backgroundColor: pkg.backgroundColor }}
                          >
                            <div
                              className="inline-flex items-center gap-2 text-sm font-bold"
                              style={{ color: pkg.titleColor }}
                            >
                              <PackageSeparatorIcon
                                icon={pkg.icon}
                                className="h-4 w-4"
                                titleColor={pkg.titleColor}
                              />
                              {pkg.title}
                            </div>
                          </td>
                        </tr>
                      )
                    ) : black ? (
                      <tr key={pkg.id} className={`border-b ${line} bg-black`}>
                        <td className="px-3 py-3 align-middle">
                          <button
                            type="button"
                            onClick={() => {
                              setDetailMode('description');
                              setDetailPackage(pkg);
                            }}
                            className="text-left text-sm font-normal text-white hover:underline"
                          >
                            {pkg.title}
                          </button>
                        </td>
                        {versionColumns.map((version, columnIndex) => {
                          const enabled = pkg.tiers[version.key] ?? false;
                          const markText = pkg.publishMarkText?.trim() || null;
                          return (
                            <td
                              key={`${pkg.id}-${version.subscriptionId ?? version.key}-${columnIndex}`}
                              className={`px-2 py-3 text-center align-middle ${
                                columnIndex === highlightedColumn ? highlightCell : ''
                              }`}
                            >
                              {enabled ? (
                                markText ? (
                                  <span
                                    className="mx-auto inline-block max-w-[5.5rem] truncate text-sm font-bold text-[#39ff14]"
                                    title={markText}
                                    aria-label={markText}
                                  >
                                    {markText}
                                  </span>
                                ) : (
                                  <Check
                                    className="mx-auto h-5 w-5 text-[#39ff14] stroke-[3]"
                                    aria-label="Included"
                                  />
                                )
                              ) : (
                                <span className="inline-block h-5 w-5" aria-hidden />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ) : (
                      <tr
                        key={pkg.id}
                        className={`border-b ${line} ${index % 2 === 0 ? rowBase : rowAlt}`}
                      >
                        <td className={`border-r ${line} px-3 py-3 align-middle`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDetailMode('description');
                                setDetailPackage(pkg);
                              }}
                              className="min-w-0 flex-1 text-left text-sm font-bold leading-snug text-white hover:underline"
                            >
                              {pkg.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDetailMode('description');
                                setDetailPackage(pkg);
                              }}
                              className="shrink-0 border border-white/40 bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/20"
                            >
                              Detailed overview
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDetailMode('description');
                              setDetailPackage(pkg);
                            }}
                            style={{
                              width: `${PACKAGE_DESCRIPTION_ROW_CHARS}ch`,
                              minWidth: `${PACKAGE_DESCRIPTION_ROW_CHARS}ch`,
                            }}
                            className="mt-1 block whitespace-pre-wrap text-left text-sm leading-5 text-white/90"
                          >
                            {pkg.description || '—'}
                          </button>
                        </td>
                        {versionColumns.map((version, columnIndex) => {
                          const enabled = pkg.tiers[version.key] ?? false;
                          const markText = pkg.publishMarkText?.trim() || null;
                          return (
                            <td
                              key={`${pkg.id}-${version.subscriptionId ?? version.key}-${columnIndex}`}
                              className={`border-r ${line} last:border-r-0 px-2 py-3 text-center align-middle`}
                            >
                              {enabled ? (
                                markText ? (
                                  <span
                                    className="mx-auto inline-block max-w-[5.5rem] truncate text-sm font-bold text-[#7cfc00]"
                                    title={markText}
                                    aria-label={markText}
                                  >
                                    {markText}
                                  </span>
                                ) : (
                                  <Check
                                    className="mx-auto h-6 w-6 text-[#7cfc00] stroke-[3]"
                                    aria-label="Included"
                                  />
                                )
                              ) : (
                                <span className="inline-block h-6 w-6" aria-hidden />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ),
                  )
                )}
              </tbody>
            </table>
          </div>

          {selectedEntity ? (
            <div ref={detailSectionRef} className="scroll-mt-2">
            <RegistrationPackageEntityDetailPanel
              key={`${selectedEntity.tierKey}-${purchasePanelTab ?? 'info'}-${purchaseClubSubTab}`}
              entity={selectedEntity}
              userType={userType}
              lang={lang}
              category={category}
              flow
              onClose={closeDetailSection}
              initialActiveTab={purchasePanelTab}
              initialClubSubTab={purchaseClubSubTab}
            />
            </div>
          ) : null}
        </div>

          {detailPackage ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4">
              <div className="max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded bg-white p-4 text-gray-900 shadow-2xl">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <h3 className="text-lg font-bold text-black">{detailPackage.title}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailPackage(null);
                      setEnlargedImage(null);
                    }}
                    className="bg-[#444] px-3 py-1 text-xs font-bold text-white"
                  >
                    Close
                  </button>
                </div>
                {/* Title / description click → full description + 3 pics + full overview (scroll). */}
                <p className="whitespace-pre-wrap text-sm leading-6 text-gray-800">
                  {detailPackage.fullDescription || '—'}
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {detailPackage.pictures.map((picture, pictureIndex) =>
                    picture ? (
                      <button
                        key={`${detailPackage.id}-pic-${pictureIndex}`}
                        type="button"
                        onClick={() => setEnlargedImage(picture)}
                        className="block"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={picture}
                          alt=""
                          className="h-28 w-40 border border-gray-300 object-cover"
                        />
                      </button>
                    ) : (
                      <div
                        key={`${detailPackage.id}-empty-${pictureIndex}`}
                        className="flex h-28 w-40 items-center justify-center border border-gray-300 bg-gray-100 text-[10px] font-semibold uppercase text-gray-500"
                      >
                        No image
                      </div>
                    ),
                  )}
                </div>
                {detailPackage.html ? (
                  <div className="mt-6 border-t border-gray-200 pt-4">
                    <div className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                      Full package overview
                    </div>
                    <div
                      className="prose prose-sm max-w-none text-gray-800"
                      dangerouslySetInnerHTML={{ __html: detailPackage.html }}
                    />
                  </div>
                ) : detailMode === 'overview' ? (
                  <p className="mt-6 text-sm text-gray-600">
                    No full package overview HTML for this language yet.
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          {enlargedImage ? (
            <button
              type="button"
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/80"
              onClick={() => setEnlargedImage(null)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={enlargedImage}
                alt=""
                className="max-h-[85vh] max-w-[90vw] border-4 border-white object-contain"
              />
            </button>
          ) : null}

        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 sm:hidden text-white/80 hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>,
    document.body,
  );
}
