'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  CLUB_OTHERS_VERSIONS,
  getClubAccountPackRows,
  getClubOptionalModuleRowsForVersion,
  getClubVersionSubscriptionRows,
  type ClubOthersVersionData,
} from '@/lib/registration/clubPricelistsMock';
import { getClubIdentificationCardsDisplay } from '@/lib/admin/clubIdentificationCardPricing';
import ClubAccountPackPricingSections from '@/components/club/ClubAccountPackPricingSections';
import ClubIdentificationCardPricingSections from '@/components/club/ClubIdentificationCardPricingSections';
import {
  getDefaultRegistrationPurchaseTab,
  isRegistrationPurchaseTabVisible,
  reloadPackageSettingsFromStorage,
  subscribePackageSettingsChanged,
} from '@/lib/admin/packageSettingsMock';
import { getRegistrationUiLabels } from '@/lib/registration/registrationUiLabels';

export type ClubPricelistTab =
  | 'versions_features'
  | 'optional_modules'
  | 'account_pricelist'
  | 'identification_devices'
  | 'others';

const CLUB_PRICELIST_TABS: { key: ClubPricelistTab; label: string }[] = [
  { key: 'versions_features', label: 'Versions and features' },
  { key: 'optional_modules', label: 'Optional Modules' },
  { key: 'account_pricelist', label: 'Account pricelist' },
  { key: 'identification_devices', label: 'Identification devices' },
  { key: 'others', label: 'Others' },
];

function PricelistTabButton({
  active,
  onClick,
  children,
  vertical = false,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  vertical?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        vertical
          ? `w-full px-3 py-2 text-left text-xs font-bold border border-gray-400 rounded transition-colors ${
              active
                ? 'bg-black text-white'
                : 'bg-gradient-to-b from-[#e8e8e8] to-[#c8c8c8] text-gray-900 hover:from-[#ddd] hover:to-[#bbb]'
            }`
          : `px-3 py-1.5 text-xs font-bold border border-gray-400 border-b-0 rounded-t ${
              active
                ? 'bg-black text-white'
                : 'bg-gradient-to-b from-[#e8e8e8] to-[#c8c8c8] text-gray-900 hover:from-[#ddd] hover:to-[#bbb]'
            }`
      }
    >
      {children}
    </button>
  );
}

function VersionsFeaturesView({
  selectedVersionId,
  onSelectVersion,
}: {
  selectedVersionId: number | null;
  onSelectVersion: (id: number) => void;
}) {
  const rows = getClubVersionSubscriptionRows();

  return (
    <div className="flex justify-center p-6">
      <table className="w-full max-w-2xl border-collapse border border-gray-300 text-sm">
        <thead>
          <tr className="bg-[#008b8b] text-white">
            <th className="border border-gray-300 px-4 py-2 text-center font-bold w-16">Select</th>
            <th className="border border-gray-300 px-4 py-2 text-left font-bold">Code</th>
            <th className="border border-gray-300 px-4 py-2 text-left font-bold">Name Subscription</th>
            <th className="border border-gray-300 px-4 py-2 text-right font-bold">Price</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="bg-white">
              <td className="border border-gray-300 px-4 py-2 text-center">
                <input
                  type="radio"
                  name="club-version-purchase"
                  checked={selectedVersionId === row.id}
                  onChange={() => onSelectVersion(row.id)}
                  className="h-4 w-4 cursor-pointer"
                  aria-label={`Select ${row.name}`}
                />
              </td>
              <td className="border border-gray-300 px-4 py-2">{row.code}</td>
              <td className="border border-gray-300 px-4 py-2">{row.name}</td>
              <td className="border border-gray-300 px-4 py-2 text-right">
                EUR {row.price}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OptionalModulesView({
  lang,
  selectedModuleIds,
  onToggleModule,
  versionKey,
}: {
  lang: string;
  selectedModuleIds: Set<number>;
  onToggleModule: (id: number) => void;
  versionKey: 'basic' | 'premium' | 'pro' | null;
}) {
  const labels = getRegistrationUiLabels(lang);
  const rows = getClubOptionalModuleRowsForVersion(lang, versionKey);

  return (
    <div className="flex justify-center p-6">
      <table className="w-full max-w-3xl border-collapse border border-gray-400 text-sm bg-[#e8e8e8]">
        <thead>
          <tr className="bg-[#d0d0d0]">
            <th className="border border-gray-400 px-3 py-2 text-center font-bold w-16">Select</th>
            <th className="border border-gray-400 px-3 py-2 text-left font-bold w-16">Sr. no</th>
            <th className="border border-gray-400 px-3 py-2 text-left font-bold">List of features</th>
            <th className="border border-gray-400 px-3 py-2 text-center font-bold" colSpan={2}>
              Optionals
            </th>
          </tr>
          <tr className="bg-[#d0d0d0]">
            <th className="border border-gray-400" colSpan={3} />
            <th className="border border-gray-400 px-3 py-1 text-center text-xs font-bold">No limit</th>
            <th className="border border-gray-400 px-3 py-1 text-center text-xs font-bold">1 year</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id} className="bg-[#ececec]">
              <td className="border border-gray-400 px-3 py-2 text-center">
                {row.includedInVersion ? (
                  <span className="text-[10px] font-bold uppercase text-[#2e7d32]">{labels.free}</span>
                ) : (
                  <input
                    type="checkbox"
                    checked={selectedModuleIds.has(row.id)}
                    onChange={() => onToggleModule(row.id)}
                    className="h-4 w-4 cursor-pointer"
                    aria-label={`Select ${row.name}`}
                  />
                )}
              </td>
              <td className="border border-gray-400 px-3 py-2 text-center">{index + 1}</td>
              <td className="border border-gray-400 px-3 py-2">{row.name}</td>
              <td className="border border-gray-400 px-3 py-2 text-center">
                {row.includedInVersion ? (
                  <span className="font-bold uppercase text-[#2e7d32]">{labels.free}</span>
                ) : (
                  <input
                    readOnly
                    value={row.priceNoLimit}
                    className="w-16 border border-gray-400 bg-white px-2 py-1 text-center text-sm"
                  />
                )}
              </td>
              <td className="border border-gray-400 px-3 py-2 text-center">
                {row.includedInVersion ? (
                  <span className="font-bold uppercase text-[#2e7d32]">{labels.free}</span>
                ) : (
                  <input
                    readOnly
                    value={row.priceOneYear}
                    className="w-16 border border-gray-400 bg-white px-2 py-1 text-center text-sm"
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CLUB_VERSION_TO_OTHERS_KEY: Record<number, 'base' | 'premium' | 'pro'> = {
  15: 'base',
  16: 'premium',
  17: 'pro',
};

const CLUB_VERSION_TO_OPTIONAL_KEY: Record<number, 'basic' | 'premium' | 'pro'> = {
  15: 'basic',
  16: 'premium',
  17: 'pro',
};

function AccountPricelistView() {
  const packs = getClubAccountPackRows();
  return (
    <div className="p-4 max-w-3xl mx-auto">
      <ClubAccountPackPricingSections packs={packs} mode="review" />
    </div>
  );
}

function IdentificationDevicesView({ lang }: { lang: string }) {
  const display = getClubIdentificationCardsDisplay();
  void lang;

  return (
    <div className="space-y-3 p-3 text-sm [&_.text-lg]:text-2xl [&_input]:text-base [&_.font-bold]:text-[1.15em]">
      {/* Top reference / third-party messages removed per product review feedback */}
      <ClubIdentificationCardPricingSections
        thirdPartyPricelists={display.thirdPartyPricelists}
        deviceSections={display.deviceSections}
        deviceTabLabels={display.deviceTabLabels}
        styleTabLabels={display.styleTabLabels}
        mode="review"
      />
    </div>
  );
}

function OthersVersionPanel({
  data,
  lang,
}: {
  data: ClubOthersVersionData;
  lang: string;
}) {
  const labels = getRegistrationUiLabels(lang);
  return (
    <div className="grid grid-cols-1 gap-4 p-4 lg:max-w-xl">
      {/* Available sharing / Exceeded the free amounts removed — keep only Access Control costs */}
      <div className="border border-gray-400 bg-[#e8e8e8]">
        <div className="bg-[#337ab7] px-3 py-2 text-white text-sm font-bold">
          {labels.costAdditionalPermissions}
        </div>
        <div className="p-4 space-y-3 text-sm">
          <p className="text-xs font-semibold text-gray-800">
            {labels.yearlyCostForEachUnitAdded}
          </p>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0">Exceeded the:</span>
            <input
              readOnly
              value={data.exceededDevice}
              className="w-12 border border-gray-400 bg-white px-2 py-1 text-center"
            />
            <span>th device</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0">Price:</span>
            <span>€</span>
            <span>{data.exceededPrice}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0">Days durations:</span>
            <input
              readOnly
              value={data.daysDuration}
              className="w-16 border border-gray-400 bg-white px-2 py-1 text-center"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function OthersView({
  selectedVersionId,
  lang,
}: {
  selectedVersionId: number | null;
  lang: string;
}) {
  const mappedKey = selectedVersionId ? CLUB_VERSION_TO_OTHERS_KEY[selectedVersionId] : null;
  const [versionTab, setVersionTab] = useState<'base' | 'premium' | 'pro'>(mappedKey ?? 'base');

  useEffect(() => {
    if (mappedKey) setVersionTab(mappedKey);
  }, [mappedKey]);

  const active = CLUB_OTHERS_VERSIONS.find((v) => v.key === versionTab) ?? CLUB_OTHERS_VERSIONS[0];
  const selectedVersionName = selectedVersionId
    ? getClubVersionSubscriptionRows().find((row) => row.id === selectedVersionId)?.name
    : null;

  return (
    <div>
      {selectedVersionName ? (
        <p className="border-b border-gray-300 bg-sky-50 px-4 py-2 text-xs text-sky-950">
          Showing limits and costs for <strong>{selectedVersionName}</strong> (from your version
          selection).
        </p>
      ) : (
        <div className="flex flex-wrap gap-1 px-4 pt-3 border-b border-gray-300 bg-[#f5f5f5]">
          {CLUB_OTHERS_VERSIONS.map((version) => (
            <PricelistTabButton
              key={version.key}
              active={versionTab === version.key}
              onClick={() => setVersionTab(version.key)}
            >
              {version.label}
            </PricelistTabButton>
          ))}
        </div>
      )}
      <OthersVersionPanel data={active} lang={lang} />
    </div>
  );
}

type RegistrationClubPricelistsPanelProps = {
  lang: string;
  activeSubTab: ClubPricelistTab;
  onSubTabChange: (tab: ClubPricelistTab) => void;
  onBack: () => void;
};

export default function RegistrationClubPricelistsPanel({
  lang,
  activeSubTab,
  onSubTabChange,
  onBack,
}: RegistrationClubPricelistsPanelProps) {
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);
  const [selectedOptionalModules, setSelectedOptionalModules] = useState<Set<number>>(new Set());
  const [visibilityTick, setVisibilityTick] = useState(0);

  useEffect(() => {
    reloadPackageSettingsFromStorage();
    setVisibilityTick((tick) => tick + 1);
    return subscribePackageSettingsChanged(() => {
      reloadPackageSettingsFromStorage();
      setVisibilityTick((tick) => tick + 1);
    });
  }, []);

  const showAccountPricelist = isRegistrationPurchaseTabVisible('account_pricelist');
  // Account pricelist content sits atop Versions when ON — never as its own sidebar item.
  const sidebarTabs = CLUB_PRICELIST_TABS.filter(
    (tab) =>
      tab.key !== 'account_pricelist' && isRegistrationPurchaseTabVisible(tab.key),
  );
  void visibilityTick;

  useEffect(() => {
    const allowed =
      activeSubTab === 'account_pricelist'
        ? showAccountPricelist
        : isRegistrationPurchaseTabVisible(activeSubTab);
    if (!allowed) {
      onSubTabChange(getDefaultRegistrationPurchaseTab() as ClubPricelistTab);
    }
  }, [activeSubTab, onSubTabChange, showAccountPricelist, visibilityTick]);

  const toggleOptionalModule = (id: number) => {
    setSelectedOptionalModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const labels = getRegistrationUiLabels(lang);
  const optionalVersionKey = selectedVersionId
    ? CLUB_VERSION_TO_OPTIONAL_KEY[selectedVersionId] ?? null
    : null;

  const renderContent = () => {
    if (
      activeSubTab !== 'versions_features' &&
      activeSubTab !== 'account_pricelist' &&
      !isRegistrationPurchaseTabVisible(activeSubTab)
    ) {
      return null;
    }
    if (activeSubTab === 'account_pricelist' && !showAccountPricelist) {
      return null;
    }

    switch (activeSubTab) {
      case 'versions_features':
        return (
          <div className="space-y-4">
            {showAccountPricelist ? <AccountPricelistView /> : null}
            <VersionsFeaturesView
              selectedVersionId={selectedVersionId}
              onSelectVersion={setSelectedVersionId}
            />
          </div>
        );
      case 'optional_modules':
        return (
          <OptionalModulesView
            lang={lang}
            selectedModuleIds={selectedOptionalModules}
            onToggleModule={toggleOptionalModule}
            versionKey={optionalVersionKey}
          />
        );
      case 'account_pricelist':
        return showAccountPricelist ? <AccountPricelistView /> : null;
      case 'identification_devices':
        return <IdentificationDevicesView lang={lang} />;
      case 'others':
        return <OthersView selectedVersionId={selectedVersionId} lang={lang} />;
      default:
        return null;
    }
  };

  const tabLabels: Record<ClubPricelistTab, string> = {
    versions_features: labels.versionsAndFeatures,
    optional_modules: labels.optionalModules,
    account_pricelist: labels.accountPricelist,
    identification_devices: labels.identificationDevices,
    others: labels.others,
  };

  return (
    <div className="flex h-full min-h-[320px] flex-col bg-[#eef6fc]">
      <div className="shrink-0 bg-[#7294c1] px-4 py-2.5 text-center text-sm font-bold text-white">
        {labels.clubPricelists}
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-44 shrink-0 flex-col gap-1 border-r border-black bg-[#f0f0f0] p-2">
          <button
            type="button"
            onClick={onBack}
            className="w-full rounded border border-gray-400 bg-[#ddd] px-3 py-2 text-left text-xs font-bold text-gray-800 hover:bg-[#ccc]"
          >
            {labels.back}
          </button>
          {sidebarTabs.map((tab) => (
            <PricelistTabButton
              key={tab.key}
              active={activeSubTab === tab.key}
              onClick={() => onSubTabChange(tab.key)}
              vertical
            >
              {tabLabels[tab.key]}
            </PricelistTabButton>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-y-auto bg-[#eef6fc]">{renderContent()}</div>
      </div>
    </div>
  );
}

export { CLUB_PRICELIST_TABS };
