import { z } from 'zod'

export function getSupportedCurrencyCodes() {
  return typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('currency')
    : []
}

export function getSupportedTimeZones() {
  return typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : []
}

export function getBrowserTimezoneSuggestion() {
  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return getSupportedTimeZones().includes(browserTimezone) ? browserTimezone : ''
}

export function createFarmFormSchema() {
  const supportedCurrencies = new Set(getSupportedCurrencyCodes())

  return z.object({
    name: z.string()
      .trim()
      .min(1, 'Enter a farm name.')
      .max(120, 'Farm names can be up to 120 characters.'),
    currencyCode: z.string()
      .min(1, 'Choose a currency.')
      .refine((code) => supportedCurrencies.has(code), 'Choose a supported ISO 4217 currency.'),
    timezone: z.string()
      .trim()
      .min(1, 'Choose a timezone.')
  })
}

export type FarmFormValues = z.infer<ReturnType<typeof createFarmFormSchema>>

export function getCurrencyOptions() {
  const displayNames = new Intl.DisplayNames(['en-UG'], { type: 'currency' })
  return getSupportedCurrencyCodes()
    .map((code) => ({ code, label: displayNames.of(code) ?? code }))
    .sort((left, right) => left.label.localeCompare(right.label))
}

export function getTimezoneOptions(currentTimezone?: string) {
  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return [...new Set([
    browserTimezone,
    currentTimezone,
    ...getSupportedTimeZones(),
  ].filter((timezone): timezone is string => Boolean(timezone)))]
    .sort((left, right) => left.localeCompare(right))
}
