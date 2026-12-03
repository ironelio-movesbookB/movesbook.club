'use client';

import type { SubscriptionGeneralSettings } from '@/types/adminSubscriptionSettings';
import {
  getScenarioPricing,
  getTripleSubscriptionPricing,
  type SubscriptionPricingScenario,
} from '@/lib/admin/subscriptionPricingPresentation';
import {
  formatCountryPrice,
  priceForCountry,
  type CountryPriceInfo,
} from '@/lib/countries/countryPriceFormula';
import RegistrationMonthlyCostLine from './RegistrationMonthlyCostLine';

export type RegistrationPricingChoice = 'first' | 'triple';

type RegistrationSubscriptionPricingBlockProps = {
  general: SubscriptionGeneralSettings;
  scenario?: SubscriptionPricingScenario;
  showTripleOption?: boolean;
  countryPrice?: CountryPriceInfo | null;
  /** Selected plan: standard first period or triple. */
  selectedChoice?: RegistrationPricingChoice;
  onChoiceChange?: (choice: RegistrationPricingChoice) => void;
};

export default function RegistrationSubscriptionPricingBlock({
  general,
  scenario = 'first',
  showTripleOption = true,
  countryPrice = null,
  selectedChoice = 'first',
  onChoiceChange,
}: RegistrationSubscriptionPricingBlockProps) {
  const factor = countryPrice?.factor ?? 1;
  const scale = (price: number) => priceForCountry(price, factor);
  const formatSubscriptionPrice = (price: number) => formatCountryPrice(price, countryPrice);
  const baseStandard = getScenarioPricing(general, scenario);
  const baseTriple = getTripleSubscriptionPricing(general, scenario);
  const standard = {
    ...baseStandard,
    price: scale(baseStandard.price),
    priceAfterPromo: scale(baseStandard.priceAfterPromo),
  };
  const triple = {
    ...baseTriple,
    price: scale(baseTriple.price),
    priceAfterPromo: scale(baseTriple.priceAfterPromo),
    standardTriplePrice: scale(baseTriple.standardTriplePrice),
  };

  const selectable = typeof onChoiceChange === 'function';
  const choice = selectedChoice === 'triple' && showTripleOption ? 'triple' : 'first';

  const selectFirst = () => onChoiceChange?.('first');
  const selectTriple = () => onChoiceChange?.('triple');

  return (
    <div className="space-y-3 rounded-md border border-[#7a1f2e]/30 bg-white p-3">
      <label
        className={`block rounded-md border p-3 transition-colors ${
          selectable ? 'cursor-pointer hover:bg-[#faf7f7]' : ''
        } ${
          choice === 'first'
            ? 'border-[#7a1f2e] bg-[#fff8f8] ring-1 ring-[#7a1f2e]/40'
            : 'border-transparent'
        }`}
      >
        <div className="flex items-start gap-2">
          {selectable ? (
            <input
              type="radio"
              name="registration-pricing-choice"
              className="mt-1 h-4 w-4 shrink-0 accent-[#7a1f2e]"
              checked={choice === 'first'}
              onChange={selectFirst}
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold uppercase tracking-wide text-[#7a1f2e]">
              {scenario === 'first' ? 'First subscription' : 'Renewal subscription'}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-xl font-bold text-gray-900">
                {formatSubscriptionPrice(standard.price)}
              </span>
              <span className="text-sm font-medium text-gray-700">
                Duration: {standard.days} days
              </span>
              <RegistrationMonthlyCostLine price={standard.price} durationDays={standard.days} />
              {standard.promoDiscount > 0 ? (
                <span className="text-sm text-green-700">
                  With promocode: {formatSubscriptionPrice(standard.priceAfterPromo)} (
                  {standard.promoDiscount}% off)
                  <RegistrationMonthlyCostLine
                    price={standard.priceAfterPromo}
                    durationDays={standard.days}
                    className="ml-2 inline"
                  />
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </label>

      {showTripleOption ? (
        <label
          className={`block rounded-md border border-t border-gray-200 p-3 pt-3 transition-colors ${
            selectable ? 'cursor-pointer hover:bg-[#f5f9fc]' : ''
          } ${
            choice === 'triple'
              ? 'border-[#337ab7] bg-[#f3f8fc] ring-1 ring-[#337ab7]/40'
              : 'border-transparent border-t-gray-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {selectable ? (
              <input
                type="radio"
                name="registration-pricing-choice"
                className="mt-1 h-4 w-4 shrink-0 accent-[#337ab7]"
                checked={choice === 'triple'}
                onChange={selectTriple}
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wide text-[#337ab7]">
                Triple subscription
              </div>
              <p className="mt-1 text-xs text-gray-600">
                Extended duration with extra discount — click to proceed with this cost and
                duration
              </p>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="text-lg font-bold text-gray-900">
                  {formatSubscriptionPrice(triple.price)}
                </span>
                <span className="text-sm font-medium text-gray-700">
                  Duration: {triple.days} days
                </span>
                <RegistrationMonthlyCostLine price={triple.price} durationDays={triple.days} />
                <span className="text-sm font-semibold text-green-700">
                  {triple.discountPercent}% triple discount
                </span>
                {standard.promoDiscount > 0 ? (
                  <span className="text-sm text-green-700">
                    With promocode: {formatSubscriptionPrice(triple.priceAfterPromo)}
                    <RegistrationMonthlyCostLine
                      price={triple.priceAfterPromo}
                      durationDays={triple.days}
                      className="ml-2 inline"
                    />
                  </span>
                ) : null}
              </div>
              {triple.standardTriplePrice > triple.price ? (
                <p className="mt-1 text-xs text-green-800">
                  Save {formatSubscriptionPrice(triple.standardTriplePrice - triple.price)} compared
                  to buying 3× the standard period
                </p>
              ) : null}
            </div>
          </div>
        </label>
      ) : null}
    </div>
  );
}
