import type { PackageSection, PackageTypeId } from '@/types/adminPackageSettings';
import {
  getAthleteAccountPackages,
  getGlobalPackages,
  getPackageTypeConfig,
  migratePackageTiers,
  PACKAGE_TYPE_CONFIGS,
  saveAthleteAccountPackages,
  saveGlobalPackages,
} from '@/lib/admin/packageSettingsMock';

type TierFamily = 'base' | 'prem' | 'pro' | 'trial';

function isPfuTierKey(key: string): boolean {
  return key.includes('pfu');
}

/**
 * Map a tier column key to its family.
 * Trial (and legacy Trail Base / Trail Premium) must NEVER map to Basic/Prem.
 */
function tierFamily(key: string): TierFamily | null {
  if (isPfuTierKey(key)) return null;
  if (key === 'trial' || key === 'trail_base' || key === 'trail_premium' || key === 'trail') {
    return 'trial';
  }
  if (key === 'pro') return 'pro';
  if (key === 'prem' || key === 'premium') return 'prem';
  if (key === 'base' || key === 'basic' || key === 'standard') return 'base';
  return null;
}

/** Prefer the canonical key for a family on the source (trial over legacy trail_*). */
function sourceKeyForFamily(sourceTiers: Record<string, boolean>, family: TierFamily): string | undefined {
  const keys = Object.keys(sourceTiers).filter((k) => tierFamily(k) === family);
  if (keys.length === 0) return undefined;
  if (family === 'trial') {
    return keys.find((k) => k === 'trial') ?? keys[0];
  }
  return keys[0];
}

/** Copy Base / Prem / Pro / Trial tier flags only — never PFU columns; Trial ≠ Basic/Prem. */
export function copyTiersBetweenUserTypes(
  sourceTiers: Record<string, boolean>,
  targetTierKeys: string[],
  targetExisting: Record<string, boolean>,
): Record<string, boolean> {
  const result = { ...targetExisting };
  const families: TierFamily[] = ['base', 'prem', 'pro', 'trial'];

  for (const family of families) {
    const sourceKey = sourceKeyForFamily(sourceTiers, family);
    const targetKey = targetTierKeys.find((k) => tierFamily(k) === family);
    if (sourceKey !== undefined && targetKey !== undefined) {
      result[targetKey] = Boolean(sourceTiers[sourceKey]);
    }
  }

  return result;
}

/** Group (9) is excluded from copy targets. */
export function getPackageCopyTargetOptions(sourceUserTypeId: PackageTypeId) {
  return PACKAGE_TYPE_CONFIGS.filter((c) => c.id !== sourceUserTypeId && c.id !== 9);
}

export function copyAllPackageSettingsToUserType(
  sourceUserTypeId: PackageTypeId,
  targetUserTypeId: PackageTypeId,
): void {
  if (targetUserTypeId === 9) return;
  const targetConfig = getPackageTypeConfig(targetUserTypeId);
  if (!targetConfig) return;

  const targetKeys = targetConfig.tiers.map((t) => t.key);
  const packages = getGlobalPackages().map((pkg) => {
    const sourceTiers = migratePackageTiers(
      sourceUserTypeId,
      pkg.tiersByUserType[sourceUserTypeId],
    );
    const resetTarget = Object.fromEntries(targetKeys.map((key) => [key, false]));
    const merged = copyTiersBetweenUserTypes(sourceTiers, targetKeys, resetTarget);
    return {
      ...pkg,
      tiersByUserType: {
        ...pkg.tiersByUserType,
        [targetUserTypeId]: merged,
      },
    };
  });

  saveGlobalPackages(packages);
}

/** Copy one section’s tier flags from one user type to another (same package rows). */
export function copyPackageSectionBetweenUserTypes(
  section: PackageSection,
  sourceUserTypeId: PackageTypeId,
  targetUserTypeId: PackageTypeId,
): void {
  if (targetUserTypeId === 9) return;
  const targetConfig = getPackageTypeConfig(targetUserTypeId);
  if (!targetConfig) return;

  const targetKeys = targetConfig.tiers.map((t) => t.key);
  const packages = getGlobalPackages().map((pkg) => {
    if (pkg.section !== section) return pkg;
    const sourceTiers = migratePackageTiers(
      sourceUserTypeId,
      pkg.tiersByUserType[sourceUserTypeId],
    );
    const resetTarget = Object.fromEntries(targetKeys.map((key) => [key, false]));
    const merged = copyTiersBetweenUserTypes(sourceTiers, targetKeys, resetTarget);
    return {
      ...pkg,
      tiersByUserType: {
        ...pkg.tiersByUserType,
        [targetUserTypeId]: merged,
      },
    };
  });

  saveGlobalPackages(packages);
}

export function copySinglePackageToUserType(
  sourceUserTypeId: PackageTypeId,
  targetUserTypeId: PackageTypeId,
  itemId: number,
): void {
  if (targetUserTypeId === 9) return;
  const targetConfig = getPackageTypeConfig(targetUserTypeId);
  if (!targetConfig) return;

  const targetKeys = targetConfig.tiers.map((t) => t.key);
  const apply = (packages: ReturnType<typeof getGlobalPackages>) =>
    packages.map((pkg) => {
      if (pkg.id !== itemId) return pkg;
      const sourceTiers = migratePackageTiers(
        sourceUserTypeId,
        pkg.tiersByUserType[sourceUserTypeId],
      );
      // Replace recipient tags so OFF on source clears ON on target.
      const resetTarget = Object.fromEntries(targetKeys.map((key) => [key, false]));
      const merged = copyTiersBetweenUserTypes(sourceTiers, targetKeys, resetTarget);
      return {
        ...pkg,
        tiersByUserType: {
          ...pkg.tiersByUserType,
          [targetUserTypeId]: merged,
        },
      };
    });

  if (getGlobalPackages().some((pkg) => pkg.id === itemId)) {
    saveGlobalPackages(apply(getGlobalPackages()));
    return;
  }
  saveAthleteAccountPackages(apply(getAthleteAccountPackages()));
}

export function buildCopyAllSettingsWarning(
  sourceLabel: string,
  targetLabel: string,
): string {
  return (
    `WARNING: This will RESET and REPLACE all package version settings for "${targetLabel}".\n\n` +
    `All existing tier settings on "${targetLabel}" will be removed and replaced with copies from "${sourceLabel}".\n\n` +
    `Only Base, Premium, Pro and Trial tiers are copied (when they exist on both sides).\n` +
    `Trial is never confused with Basic/Premium. PFU tier data is NEVER copied.\n\n` +
    `Group is excluded from copy.\n\n` +
    `Do you want to continue?`
  );
}

export function buildCopySectionBetweenUserTypesWarning(
  sectionLabel: string,
  sourceLabel: string,
  targetLabel: string,
): string {
  return (
    `Copy the whole "${sectionLabel}" section from "${sourceLabel}" to "${targetLabel}"?\n\n` +
    `Tier flags (Trial / Base / Prem / Pro) for packages in this section will be replaced on "${targetLabel}".\n` +
    `Trial is never confused with Basic/Premium. Group is excluded from copy.\n\n` +
    `Continue?`
  );
}

export function buildCopySinglePackageWarning(
  packageTitle: string,
  sourceLabel: string,
  targetLabel: string,
): string {
  return (
    `Copy version settings for "${packageTitle}" from "${sourceLabel}" to "${targetLabel}"?\n\n` +
    `This package will be merged into the existing packages on "${targetLabel}". ` +
    `Other packages on "${targetLabel}" will not be affected.\n\n` +
    `Only Base, Premium, Pro and Trial tiers are copied (when they exist on both sides).\n` +
    `Trial is never confused with Basic/Premium. PFU tier data is NEVER copied.\n\n` +
    `Continue?`
  );
}
