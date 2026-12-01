import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CircleAlert, Info, Save } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLivestock } from './LivestockProvider'
import { livestockFormSchema, type LivestockFormData, type LivestockFormValues } from './model/livestockFormSchema'
import { livestockSpecies, type Animal, type AnimalInput, type LivestockSpecies } from './model/livestockTypes'
import { animalParentLabel, localDateToday, speciesLabels } from './livestockUtils'
import { getLivestockErrorMessage } from './data/livestockApi'

function getDefaultValues(animal: Animal | undefined): LivestockFormValues {
  return animal ? {
    species: animal.species,
    tagCode: animal.tagCode ?? '',
    name: animal.name ?? '',
    sex: animal.sex ?? '',
    birthDate: animal.birthDate ?? '',
    acquiredOn: animal.acquiredOn,
    damId: animal.damId ?? '',
    sireId: animal.sireId ?? '',
  } : {
    species: '',
    tagCode: '',
    name: '',
    sex: '',
    birthDate: '',
    acquiredOn: localDateToday(),
    damId: '',
    sireId: '',
  }
}

function parentChoices(
  animals: Animal[],
  species: LivestockSpecies,
  sex: 'female' | 'male',
  animalId: string | undefined,
  currentParentId: string | null,
) {
  return animals.filter((animal) => (
    animal.id !== animalId
    && (animal.species === species || animal.id === currentParentId)
    && (animal.sex === null || animal.sex === 'unknown' || animal.sex === sex || animal.id === currentParentId)
  ))
}

function AnimalEditor({ animal }: { animal: Animal | undefined }) {
  const { animals, demoMode, pathPrefix, saveAnimal } = useLivestock()
  const navigate = useNavigate()
  const [saveError, setSaveError] = useState<string | null>(null)
  const form = useForm<LivestockFormValues, undefined, LivestockFormData>({
    resolver: zodResolver(livestockFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: getDefaultValues(animal),
  })
  const speciesValue = useWatch({ control: form.control, name: 'species' })
  const species = speciesValue ? livestockSpecies.find((value) => value === speciesValue) : undefined
  const damId = useWatch({ control: form.control, name: 'damId' })
  const sireId = useWatch({ control: form.control, name: 'sireId' })
  const acquiredOn = useWatch({ control: form.control, name: 'acquiredOn' })
  const dams = useMemo(
    () => species ? parentChoices(animals, species, 'female', animal?.id, damId || animal?.damId || null) : [],
    [animal?.damId, animal?.id, animals, damId, species],
  )
  const sires = useMemo(
    () => species ? parentChoices(animals, species, 'male', animal?.id, sireId || animal?.sireId || null) : [],
    [animal?.sireId, animal?.id, animals, sireId, species],
  )
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form

  useEffect(() => {
    setFocus('species')
  }, [setFocus])

  const save: SubmitHandler<LivestockFormData> = async (values) => {
    setSaveError(null)
    const input: AnimalInput = {
      ...values,
      birthDate: values.birthDate,
    }

    try {
      const saved = await saveAnimal(input, animal?.id)
      navigate(`${pathPrefix}/${saved.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getLivestockErrorMessage(cause))
    }
  }

  const listPath = pathPrefix
  const cancelPath = animal ? `${pathPrefix}/${animal.id}` : listPath

  return (
    <div className="livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={cancelPath}><ArrowLeft size={17} aria-hidden="true" /> Back to {animal ? 'animal profile' : 'livestock'}</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>{animal ? 'Edit animal record' : 'Register livestock'}</h2>
          <p>{animal ? 'Update the animal’s identification and husbandry details.' : 'Add an individually identified animal to your farm records.'}</p>
        </div>
      </header>

      {saveError && (
        <div className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p>
        </div>
      )}

      <form className="livestock-form" onSubmit={handleSubmit(save)} noValidate>
        <section className="livestock-form-section" aria-labelledby="animal-details-heading">
          <header>
            <h3 id="animal-details-heading">Animal details</h3>
            <p>Required fields are marked with an asterisk.</p>
          </header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="animal-species">Species <span aria-hidden="true">*</span></label>
              <select id="animal-species" aria-invalid={Boolean(errors.species)} aria-describedby={errors.species ? 'animal-species-error' : undefined} {...register('species')}>
                <option value="">Choose species</option>
                {(Object.keys(speciesLabels) as LivestockSpecies[]).map((value) => (
                  <option value={value} key={value}>{speciesLabels[value]}</option>
                ))}
              </select>
              {errors.species && <span className="livestock-field-error" id="animal-species-error" role="alert">{errors.species.message}</span>}
            </div>

            <div className="livestock-field">
              <label htmlFor="animal-tag">Tag or identification code</label>
              <input id="animal-tag" type="text" autoComplete="off" aria-invalid={Boolean(errors.tagCode)} aria-describedby="animal-tag-help" {...register('tagCode')} />
              {errors.tagCode
                ? <span className="livestock-field-error" role="alert">{errors.tagCode.message}</span>
                : <span className="livestock-field-help" id="animal-tag-help">Optional. Tags must be unique within your farm.</span>}
            </div>

            <div className="livestock-field">
              <label htmlFor="animal-name">Name</label>
              <input id="animal-name" type="text" autoComplete="off" {...register('name')} />
              <span className="livestock-field-help">Optional familiar name.</span>
            </div>

            <div className="livestock-field">
              <label htmlFor="animal-sex">Sex</label>
              <select id="animal-sex" {...register('sex')}>
                <option value="">Not recorded</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
          </div>
        </section>

        <section className="livestock-form-section" aria-labelledby="animal-dates-heading">
          <header>
            <h3 id="animal-dates-heading">Dates</h3>
            <p>Record the dates known for this animal.</p>
          </header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="animal-birth-date">Birth date</label>
              <input
                id="animal-birth-date"
                type="date"
                max={acquiredOn || localDateToday()}
                aria-invalid={Boolean(errors.birthDate)}
                aria-describedby={errors.birthDate ? 'animal-birth-date-error' : 'animal-birth-date-help'}
                {...register('birthDate')}
              />
              {errors.birthDate
                ? <span className="livestock-field-error" id="animal-birth-date-error" role="alert">{errors.birthDate.message}</span>
                : <span className="livestock-field-help" id="animal-birth-date-help">Optional if the exact date is unknown.</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="animal-acquired-date">Acquired on <span aria-hidden="true">*</span></label>
              <input
                id="animal-acquired-date"
                type="date"
                max={localDateToday()}
                aria-invalid={Boolean(errors.acquiredOn)}
                aria-describedby={errors.acquiredOn ? 'animal-acquired-date-error' : 'animal-acquired-date-help'}
                {...register('acquiredOn')}
              />
              {errors.acquiredOn
                ? <span className="livestock-field-error" id="animal-acquired-date-error" role="alert">{errors.acquiredOn.message}</span>
                : <span className="livestock-field-help" id="animal-acquired-date-help">For husbandry records only. No acquisition cost is collected.</span>}
            </div>
          </div>
        </section>

        <section className="livestock-form-section" aria-labelledby="animal-parentage-heading">
          <header>
            <h3 id="animal-parentage-heading">Parentage</h3>
            <p>Optional. Choose a same-species animal when the parent is known.</p>
          </header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="animal-dam">Dam</label>
              <select id="animal-dam" disabled={!species} {...register('damId')}>
                <option value="">Not recorded</option>
                {dams.map((parent) => <option value={parent.id} key={parent.id}>{animalParentLabel(parent)}</option>)}
              </select>
            </div>
            <div className="livestock-field">
              <label htmlFor="animal-sire">Sire</label>
              <select id="animal-sire" disabled={!species} aria-invalid={Boolean(errors.sireId)} aria-describedby={errors.sireId ? 'animal-sire-error' : undefined} {...register('sireId')}>
                <option value="">Not recorded</option>
                {sires.map((parent) => <option value={parent.id} key={parent.id}>{animalParentLabel(parent)}</option>)}
              </select>
              {errors.sireId && <span className="livestock-field-error" id="animal-sire-error" role="alert">{errors.sireId.message}</span>}
            </div>
          </div>
        </section>

        <div className="livestock-form-note">
          <Info size={18} aria-hidden="true" />
          <p>Animal status is calculated from sale and health records. It cannot be edited here. Farm ID and timestamps are managed by FarmPro.</p>
        </div>

        <div className="livestock-form-actions">
          <Link className="button button-secondary" to={cancelPath}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            <Save size={17} aria-hidden="true" /> {isSubmitting ? 'Saving…' : animal ? 'Save changes' : 'Register animal'}
          </button>
        </div>
      </form>
      {!animal && <Link className="livestock-secondary-link" to={listPath}>Return to livestock list</Link>}
    </div>
  )
}

export function AnimalFormPage() {
  const { animalId } = useParams()
  const { animals, status, error, refresh, pathPrefix } = useLivestock()

  if (status === 'loading') {
    return <section className="livestock-loading" aria-label="Loading animal record" aria-live="polite"><span className="livestock-skeleton livestock-skeleton-wide" /></section>
  }

  if (status === 'error') {
    return (
      <section className="livestock-error" role="alert">
        <CircleAlert size={20} aria-hidden="true" />
        <div><h3>Animal record is unavailable</h3><p>{error}</p></div>
        <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
      </section>
    )
  }

  const animal = animalId ? animals.find((entry) => entry.id === animalId) : undefined
  if (animalId && !animal) {
    return <section className="livestock-empty"><h3>Animal not found</h3><p>This record may not belong to your farm or may no longer be available.</p><Link className="button button-secondary" to={pathPrefix}>Back to livestock</Link></section>
  }

  return <AnimalEditor key={animal?.id ?? 'new-animal'} animal={animal} />
}
