import { useEffect, useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { Check, X } from 'lucide-react'
import type { FarmDetails, FarmEditableFields } from '../model/farmTypes'
import {
  createFarmFormSchema,
  getBrowserTimezoneSuggestion,
  getCurrencyOptions,
  getTimezoneOptions,
  type FarmFormValues,
} from '../model/farmFormSchema'

interface FarmEditorProps {
  farm: FarmDetails | null
  timezoneError?: string | null
  onSubmit: (values: FarmEditableFields) => void | Promise<void>
  onCancel: () => void
}

export function FarmEditor({ farm, timezoneError, onSubmit, onCancel }: FarmEditorProps) {
  const schema = useMemo(() => createFarmFormSchema(), [])
  const currencyOptions = useMemo(() => getCurrencyOptions(), [])
  const timezoneOptions = useMemo(() => getTimezoneOptions(farm?.timezone), [farm?.timezone])
  const form = useForm<FarmFormValues>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: farm
      ? { name: farm.name, currencyCode: farm.currencyCode, timezone: farm.timezone }
      : { name: '', currencyCode: '', timezone: getBrowserTimezoneSuggestion() },
  })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form
  const save: SubmitHandler<FarmFormValues> = (values) => onSubmit(values)

  useEffect(() => {
    setFocus('name')
  }, [setFocus])

  return (
    <section className="farm-editor-panel" aria-labelledby="farm-editor-title">
      <header className="farm-editor-heading">
        <div>
          <p className="eyebrow">{farm ? 'Update farm details' : 'Farm setup'}</p>
          <h3 id="farm-editor-title">{farm ? 'Edit farm details' : 'Set up your farm'}</h3>
        </div>
        <button className="icon-button farm-editor-close" type="button" onClick={onCancel} aria-label="Close farm form">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <p className="farm-editor-intro">
        {farm ? 'Update the defaults used throughout your workspace.' : 'Choose the farm name, currency, and timezone for your records and reports.'}
      </p>

      <form className="farm-form" onSubmit={handleSubmit(save)} noValidate>
        <div className="farm-form-field">
          <label className="field-label" htmlFor="farm-name">Farm name <span aria-hidden="true">*</span></label>
          <input
            id="farm-name"
            className="farm-input"
            type="text"
            autoComplete="organization"
            maxLength={120}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'farm-name-error' : 'farm-name-help'}
            {...register('name')}
          />
          {errors.name
            ? <span className="farm-field-error" id="farm-name-error" role="alert">{errors.name.message}</span>
            : <span className="farm-field-help" id="farm-name-help">Use 1 to 120 characters. Leading and trailing spaces are removed.</span>}
        </div>

        <div className="farm-form-field">
          <label className="field-label" htmlFor="farm-currency">Currency <span aria-hidden="true">*</span></label>
          <select
            id="farm-currency"
            className="farm-select"
            aria-invalid={Boolean(errors.currencyCode)}
            aria-describedby={errors.currencyCode ? 'farm-currency-error' : 'farm-currency-help'}
            {...register('currencyCode')}
          >
            <option value="">Choose a currency</option>
            {currencyOptions.map((currency) => (
              <option value={currency.code} key={currency.code}>{currency.code} · {currency.label}</option>
            ))}
          </select>
          {errors.currencyCode
            ? <span className="farm-field-error" id="farm-currency-error" role="alert">{errors.currencyCode.message}</span>
            : <span className="farm-field-help" id="farm-currency-help">Choose an ISO 4217 currency code. FarmPro uses whole currency units.</span>}
        </div>

        <div className="farm-form-field">
          <label className="field-label" htmlFor="farm-timezone">Timezone <span aria-hidden="true">*</span></label>
          <input
            id="farm-timezone"
            className="farm-select"
            type="text"
            list="farm-timezones"
            aria-invalid={Boolean(errors.timezone || timezoneError)}
            aria-describedby={errors.timezone || timezoneError ? 'farm-timezone-error' : 'farm-timezone-help'}
            {...register('timezone')}
          />
          <datalist id="farm-timezones">
            {timezoneOptions.map((timezone) => <option value={timezone} key={timezone} />)}
          </datalist>
          {timezoneError
            ? <span className="farm-field-error" id="farm-timezone-error" role="alert">{timezoneError}</span>
            : errors.timezone
            ? <span className="farm-field-error" id="farm-timezone-error" role="alert">{errors.timezone.message}</span>
            : <span className="farm-field-help" id="farm-timezone-help">
                {getBrowserTimezoneSuggestion()
                  ? `Suggested from this browser: ${getBrowserTimezoneSuggestion()}. Confirm it matches your farm.`
                  : 'Choose a valid IANA timezone for this farm.'}
              </span>}
        </div>

        <div className="farm-managed-fields-note">
          <span className="managed-fields-check" aria-hidden="true"><Check size={15} /></span>
          <p>Farm ID, owner, and creation and update timestamps are managed by FarmPro.</p>
        </div>

        <div className="farm-form-actions">
          <button className="button button-secondary" type="button" onClick={onCancel}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : farm ? 'Save changes' : 'Create farm'}
          </button>
        </div>
      </form>
    </section>
  )
}
