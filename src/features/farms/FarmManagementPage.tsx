import { useState } from 'react'
import { ArrowRight, Building2, Check, CircleAlert, CircleHelp, Clock3, PencilLine, Sprout } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { useFarm } from '../../app/providers/FarmProvider'
import { useDemoFarmManagement } from '../dashboard/demo/DemoFarmProvider'
import { createFarm, updateFarm } from './data/farmsApi'
import { FarmEditor } from './components/FarmEditor'
import type { FarmDetails, FarmEditableFields } from './model/farmTypes'
import './farms.css'

export function FarmManagementPage({ onboarding = false }: { onboarding?: boolean }) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const { farm, status, error, refresh, acceptSavedFarm } = useFarm()
  const demoOperations = useDemoFarmManagement()
  const [editing, setEditing] = useState(onboarding)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [timezoneError, setTimezoneError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const saveFarm = async (values: FarmEditableFields) => {
    setSaveError(null)
    setTimezoneError(null)
    setSuccessMessage(null)

    try {
      let savedFarm: FarmDetails | null
      if (demoOperations) {
        savedFarm = farm ? demoOperations.updateFarm(values) : demoOperations.createFarm(values)
      } else if (client) {
        savedFarm = farm
          ? await updateFarm(client, farm.id, values)
          : await createFarm(client, values)
        refresh()
      } else {
        throw new Error('Farm setup is unavailable. Sign in again and retry.')
      }

      if (!savedFarm) throw new Error('A farm is already linked to this account.')
      acceptSavedFarm(savedFarm)
      setSuccessMessage(demoOperations
        ? 'Saved in this development preview only. It will reset when the preview reloads.'
        : 'Your farm details have been saved.')
      setEditing(false)
      if (onboarding) {
        navigate(demoOperations ? '/dashboard-demo' : '/dashboard', { replace: true })
      }
    } catch (cause) {
      const message = cause instanceof Error
        ? cause.message
        : typeof cause === 'object' && cause !== null && 'message' in cause
          ? String(cause.message)
          : 'Farm details could not be saved.'
      if (/timezone/i.test(message)) {
        setTimezoneError('Enter a timezone recognized by the server, such as Africa/Kampala or UTC.')
      } else if (/farms_owner_id_unique|already linked|duplicate key/i.test(message)) {
        setSaveError('This account already has a farm. Edit the existing farm instead.')
      } else {
        setSaveError(message)
      }
    }
  }

  return (
    <div className="farm-management-content">
      {demoOperations && (
        <div className="farm-demo-notice" role="note">
          <span className="farm-demo-notice-icon" aria-hidden="true"><CircleAlert size={16} /></span>
          <p><strong>Development demo data.</strong> Farm details are fictional. Changes stay in memory and are not sent to Supabase.</p>
        </div>
      )}

      <header className="farm-page-heading">
        <div>
          <p className="eyebrow">Your workspace</p>
          <h2>Farm Management</h2>
          <p>Set up and maintain the farm connected to your account.</p>
        </div>
        {farm && !editing && status === 'ready' && (
          <button className="button button-secondary" type="button" onClick={() => setEditing(true)}>
            <PencilLine size={16} aria-hidden="true" /> Edit farm details
          </button>
        )}
      </header>

      {successMessage && <div className="farm-success-notice" role="status" aria-live="polite"><Check size={17} aria-hidden="true" /><span>{successMessage}</span></div>}
      {saveError && <div className="farm-error-notice" role="alert"><CircleHelp size={17} aria-hidden="true" /><span>{saveError}</span></div>}

      {status === 'loading' ? (
        <section className="farm-state-card content-card" aria-live="polite">
          <span className="spinner" aria-hidden="true" /><div><p className="eyebrow">Farm details</p><h3>Loading your farm</h3></div>
        </section>
      ) : status === 'error' ? (
        <section className="farm-state-card content-card" aria-labelledby="farm-load-error-heading">
          <span className="farm-state-icon farm-state-icon-error"><CircleHelp size={22} aria-hidden="true" /></span>
          <div className="farm-state-copy"><p className="eyebrow">Farm unavailable</p><h3 id="farm-load-error-heading">We couldn’t load your farm.</h3><p role="alert">{error}</p><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div>
        </section>
      ) : editing ? (
        <FarmEditor
          key={farm?.id ?? 'farm-setup'}
          farm={farm}
          timezoneError={timezoneError}
          onSubmit={saveFarm}
          onCancel={() => setEditing(false)}
        />
      ) : farm ? (
        <section className="farm-profile-card content-card" aria-labelledby="farm-profile-heading">
          <div className="farm-profile-top">
            <span className="farm-profile-icon" aria-hidden="true"><Building2 size={22} /></span>
            <div>
              <p className="eyebrow">Your farm</p>
              <h3 id="farm-profile-heading">{farm.name}</h3>
            </div>
          </div>
          <dl className="farm-profile-details">
            <div><dt>Currency</dt><dd>{farm.currencyCode}</dd></div>
            <div><dt>Timezone</dt><dd><Clock3 size={15} aria-hidden="true" />{farm.timezone}</dd></div>
          </dl>
        </section>
      ) : (
        <section className="farm-setup-card content-card" aria-labelledby="farm-setup-heading">
          <span className="farm-setup-icon" aria-hidden="true"><Sprout size={24} /></span>
          <p className="eyebrow">First-time setup</p>
          <h3 id="farm-setup-heading">Set up your farm workspace</h3>
          <p>Enter the farm name, currency, and timezone used for your records and reports. FarmPro links this farm to your account.</p>
          <button className="button button-primary" type="button" onClick={() => setEditing(true)}>
            Start setup <ArrowRight size={16} aria-hidden="true" />
          </button>
        </section>
      )}
    </div>
  )
}
