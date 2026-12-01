import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, Info, Save } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getInventoryErrorMessage } from './data/inventoryApi'
import { useInventory } from './InventoryProvider'
import {
  inventoryItemFormSchema,
  type InventoryItemFormData,
  type InventoryItemFormValues,
} from './model/inventoryFormSchema'
import { inventoryCategories, inventoryUnits, type InventoryItem } from './model/inventoryTypes'
import { inventoryCategoryLabels } from './inventoryUtils'

const fieldLabels = [
  ['name', 'Item name'],
  ['category', 'Category'],
  ['unit', 'Base unit'],
  ['reorderLevel', 'Minimum stock level'],
] as const

function getDefaultValues(item: InventoryItem | undefined): InventoryItemFormValues {
  return {
    name: item?.name ?? '',
    category: item?.category ?? '',
    unit: item?.unit ?? '',
    reorderLevel: item?.reorderLevel === null || item?.reorderLevel === undefined
      ? ''
      : String(item.reorderLevel),
  }
}

function InventoryItemEditor({
  item,
  classificationEditable,
}: {
  item: InventoryItem | undefined
  classificationEditable: boolean
}) {
  const { demoMode, pathPrefix, saveItem } = useInventory()
  const navigate = useNavigate()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const form = useForm<InventoryItemFormValues, undefined, InventoryItemFormData>({
    resolver: zodResolver(inventoryItemFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: getDefaultValues(item),
  })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form
  const invalidFields = fieldLabels.filter(([field]) => errors[field])

  useEffect(() => setFocus('name'), [setFocus])
  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])

  const save: SubmitHandler<InventoryItemFormData> = async (values) => {
    setSaveError(null)
    setShowErrorSummary(false)
    try {
      const saved = await saveItem(values, item?.id)
      navigate(`${pathPrefix}/${saved.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getInventoryErrorMessage(cause))
    }
  }

  const cancelPath = item ? `${pathPrefix}/${item.id}` : pathPrefix

  return (
    <div className="inventory-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={cancelPath}><ArrowLeft size={17} aria-hidden="true" /> Back to {item ? 'item profile' : 'inventory'}</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>{item ? 'Edit inventory item' : 'Add inventory item'}</h2>
          <p>{item ? 'Update item details without rewriting existing stock history.' : 'Set up an item record. Stock is calculated from its operational records.'}</p>
        </div>
      </header>

      {saveError && (
        <div className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p>
        </div>
      )}

      {showErrorSummary && invalidFields.length > 0 && (
        <div className="poultry-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before saving:</strong>
          <ul>
            {invalidFields.map(([field, label]) => (
              <li key={field}><a href={`#inventory-${field}`}>{label}: {errors[field]?.message}</a></li>
            ))}
          </ul>
        </div>
      )}

      <form className="livestock-form" onSubmit={handleSubmit(save, () => setShowErrorSummary(true))} noValidate>
        <section className="livestock-form-section" aria-labelledby="inventory-item-details-heading">
          <header>
            <h3 id="inventory-item-details-heading">Item details</h3>
            <p>Required fields are marked with an asterisk.</p>
          </header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="inventory-name">Item name <span aria-hidden="true">*</span></label>
              <input
                id="inventory-name"
                type="text"
                maxLength={120}
                autoComplete="off"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'inventory-name-error' : 'inventory-name-help'}
                {...register('name')}
              />
              {errors.name
                ? <span className="livestock-field-error" id="inventory-name-error" role="alert">{errors.name.message}</span>
                : <span className="livestock-field-help" id="inventory-name-help">Unique within this farm; 120 characters maximum.</span>}
            </div>

            {classificationEditable ? (
              <div className="livestock-field">
                <label htmlFor="inventory-category">Category <span aria-hidden="true">*</span></label>
                <select
                  id="inventory-category"
                  aria-invalid={Boolean(errors.category)}
                  aria-describedby={errors.category ? 'inventory-category-error' : undefined}
                  {...register('category')}
                >
                  <option value="">Choose category</option>
                  {inventoryCategories.map((value) => (
                    <option value={value} key={value}>{inventoryCategoryLabels[value]}</option>
                  ))}
                </select>
                {errors.category && <span className="livestock-field-error" id="inventory-category-error" role="alert">{errors.category.message}</span>}
              </div>
            ) : (
              <div className="livestock-field">
                <label htmlFor="inventory-category-readonly">Category</label>
                <input type="hidden" {...register('category')} />
                <input id="inventory-category-readonly" className="inventory-readonly-field" value={item ? inventoryCategoryLabels[item.category] : ''} readOnly aria-readonly="true" />
                <span className="livestock-field-help">Locked because transaction or health history references this item.</span>
              </div>
            )}

            {classificationEditable ? (
              <div className="livestock-field">
                <label htmlFor="inventory-unit">Base unit <span aria-hidden="true">*</span></label>
                <select
                  id="inventory-unit"
                  aria-invalid={Boolean(errors.unit)}
                  aria-describedby={errors.unit ? 'inventory-unit-error' : 'inventory-unit-help'}
                  {...register('unit')}
                >
                  <option value="">Choose base unit</option>
                  {inventoryUnits.map((value) => <option value={value} key={value}>{value}</option>)}
                </select>
                {errors.unit
                  ? <span className="livestock-field-error" id="inventory-unit-error" role="alert">{errors.unit.message}</span>
                  : <span className="livestock-field-help" id="inventory-unit-help">All quantities use this unit.</span>}
              </div>
            ) : (
              <div className="livestock-field">
                <label htmlFor="inventory-unit-readonly">Base unit</label>
                <input type="hidden" {...register('unit')} />
                <input id="inventory-unit-readonly" className="inventory-readonly-field" value={item?.unit ?? ''} readOnly aria-readonly="true" />
                <span className="livestock-field-help">Locked because transaction or health history references this item.</span>
              </div>
            )}

            <div className="livestock-field">
              <label htmlFor="inventory-reorder-level">Minimum stock level</label>
              <input
                id="inventory-reorder-level"
                type="number"
                min="0"
                max="999999999.999"
                step="0.001"
                inputMode="decimal"
                aria-invalid={Boolean(errors.reorderLevel)}
                aria-describedby={errors.reorderLevel ? 'inventory-reorder-level-error' : 'inventory-reorder-level-help'}
                {...register('reorderLevel')}
              />
              {errors.reorderLevel
                ? <span className="livestock-field-error" id="inventory-reorder-level-error" role="alert">{errors.reorderLevel.message}</span>
                : <span className="livestock-field-help" id="inventory-reorder-level-help">Optional. A warning appears when stock falls below this quantity.</span>}
            </div>
          </div>
        </section>

        {item && !item.isActive && (
          <div className="livestock-form-note inventory-form-note" role="note">
            <Info size={19} aria-hidden="true" />
            <p>This item is retired. Its history remains visible, and it cannot be selected in new stock operations.</p>
          </div>
        )}

        <footer className="livestock-form-actions">
          <Link className="button button-secondary" to={cancelPath}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            <Save size={17} aria-hidden="true" /> {isSubmitting ? 'Saving…' : 'Save item'}
          </button>
        </footer>
      </form>
    </div>
  )
}

export function InventoryItemFormPage() {
  const { itemId } = useParams()
  const { items, status, refresh, canChangeClassification, pathPrefix } = useInventory()
  const item = itemId ? items.find((record) => record.id === itemId) : undefined
  const [classificationStatus, setClassificationStatus] = useState<'loading' | 'ready' | 'error'>(itemId ? 'loading' : 'ready')
  const [classificationEditable, setClassificationEditable] = useState(!itemId)
  const [classificationError, setClassificationError] = useState<string | null>(null)
  const [checkKey, setCheckKey] = useState(0)

  useEffect(() => {
    if (!itemId || status !== 'ready' || !item) return
    let active = true
    setClassificationStatus('loading')
    setClassificationError(null)
    void canChangeClassification(itemId)
      .then((editable) => {
        if (!active) return
        setClassificationEditable(editable)
        setClassificationStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setClassificationError(getInventoryErrorMessage(cause))
        setClassificationStatus('error')
      })
    return () => {
      active = false
    }
  }, [canChangeClassification, checkKey, item, itemId, status])

  if (status === 'loading' || (itemId && classificationStatus === 'loading')) {
    return <div className="inventory-page livestock-page"><div className="livestock-loading" aria-label="Loading inventory item"><span className="livestock-skeleton livestock-skeleton-wide" /></div></div>
  }
  if (status === 'error') {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><h3>Inventory could not be loaded</h3><p>Return to inventory and try again.</p></div><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }
  if (itemId && !item) {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This inventory item could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to inventory</Link></div></div>
  }
  if (itemId && classificationStatus === 'error') {
    return (
      <div className="inventory-page livestock-page">
        <Link className="livestock-back-link" to={`${pathPrefix}/${itemId}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
        <div className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Item history could not be checked</h3><p>{classificationError}</p><p>The form stays locked until this check succeeds.</p></div>
          <button className="button button-secondary" type="button" onClick={() => { setClassificationStatus('loading'); setCheckKey((key) => key + 1) }}>Try again</button>
        </div>
      </div>
    )
  }

  return <InventoryItemEditor key={itemId ?? 'new'} item={item} classificationEditable={classificationEditable} />
}
