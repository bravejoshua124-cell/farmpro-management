import { formatLivestockDate } from '../livestock/livestockUtils'
import type {
  PoultryBatch,
  PoultryBatchStatus,
  PoultryEventInput,
  PoultryEventType,
  PoultryPurpose,
  PoultrySpecies,
} from './model/poultryTypes'

export const poultrySpeciesLabels: Record<PoultrySpecies, string> = {
  chicken: 'Chicken',
  duck: 'Duck',
  turkey: 'Turkey',
  other: 'Other',
}

export const poultryPurposeLabels: Record<PoultryPurpose, string> = {
  eggs: 'Eggs',
  meat: 'Meat',
  breeding: 'Breeding',
  mixed: 'Mixed',
}

export const poultryEventLabels: Record<PoultryEventType, string> = {
  death: 'Birds lost',
  addition: 'Birds added',
  adjustment: 'Count adjustment',
}

export function getPoultryStatus(currentCount: number): PoultryBatchStatus {
  return currentCount > 0 ? 'in-flock' : 'depleted'
}

export function poultryStatusLabel(status: PoultryBatchStatus) {
  return status === 'in-flock' ? 'In flock' : 'Depleted'
}

export function displayBatchName(batch: PoultryBatch) {
  return batch.batchName || `${poultrySpeciesLabels[batch.species]} · ${poultryPurposeLabels[batch.purpose]}`
}

export function formatBirdCount(count: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(count)
}

export function formatPoultryDate(date: string) {
  return formatLivestockDate(date)
}

export function deriveCurrentBirdCount(
  initialCount: number,
  eventChanges: number[],
  soldCount: number,
) {
  const currentCount = initialCount + eventChanges.reduce((sum, change) => sum + change, 0) - soldCount
  if (!Number.isSafeInteger(currentCount) || currentCount < 0) {
    throw new Error('Poultry history produces an invalid bird count.')
  }
  return currentCount
}

export function poultryEventInput(
  values: {
    eventType: PoultryEventType
    quantity: number
    direction: 'increase' | 'decrease'
    eventDate: string
    reason: string
  },
): PoultryEventInput {
  const quantityChange = values.eventType === 'death' || (
    values.eventType === 'adjustment' && values.direction === 'decrease'
  ) ? -values.quantity : values.quantity

  return {
    eventType: values.eventType,
    quantityChange,
    eventDate: values.eventDate,
    reason: values.reason.trim() || null,
  }
}

export type PoultrySort = 'recent' | 'oldest' | 'count-high' | 'name'

export function sortPoultryBatches(batches: PoultryBatch[], sortBy: PoultrySort) {
  return [...batches].sort((left, right) => {
    if (sortBy === 'oldest') return left.acquiredOn.localeCompare(right.acquiredOn)
    if (sortBy === 'count-high') return right.currentCount - left.currentCount
    if (sortBy === 'name') return displayBatchName(left).localeCompare(displayBatchName(right))
    return right.acquiredOn.localeCompare(left.acquiredOn)
  })
}
