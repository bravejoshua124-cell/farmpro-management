export const poultrySpecies = ['chicken', 'duck', 'turkey', 'other'] as const
export const poultryPurposes = ['eggs', 'meat', 'breeding', 'mixed'] as const
export const poultryEventTypes = ['death', 'addition', 'adjustment'] as const

export type PoultrySpecies = typeof poultrySpecies[number]
export type PoultryPurpose = typeof poultryPurposes[number]
export type PoultryEventType = typeof poultryEventTypes[number]
export type PoultryBatchStatus = 'in-flock' | 'depleted'

export interface PoultryBatchRecord {
  id: string
  farmId: string
  species: PoultrySpecies
  purpose: PoultryPurpose
  batchName: string | null
  acquiredOn: string
  initialCount: number
  createdAt: string
}

export interface PoultryBatch extends PoultryBatchRecord {
  currentCount: number
}

export interface PoultryBatchInput {
  species: PoultrySpecies
  purpose: PoultryPurpose
  batchName: string | null
  acquiredOn: string
  initialCount: number
}

export interface PoultryBatchEvent {
  id: string
  batchId: string
  eventType: PoultryEventType
  quantityChange: number
  eventDate: string
  reason: string | null
  createdAt: string
}

export interface PoultryHealthRecord {
  id: string
  eventType: string
  recordedOn: string
  description: string
  medicineName: string | null
  notes: string | null
}

export interface PoultryActivityRecord {
  id: string
  type: 'production' | 'consumption' | 'sale'
  date: string
  title: string
  detail: string
}

export interface PoultryBatchHistory {
  events: PoultryBatchEvent[]
  health: PoultryHealthRecord[]
  activity: PoultryActivityRecord[]
  hasInitialCountHistory: boolean
}

export interface PoultryEventInput {
  eventType: PoultryEventType
  quantityChange: number
  eventDate: string
  reason: string | null
}

export interface DemoPoultryStore {
  batches: PoultryBatch[]
  saveBatch: (input: PoultryBatchInput, batchId?: string) => PoultryBatch
  canChangeInitialCount: (batchId: string) => boolean
  getHistory: (batchId: string) => PoultryBatchHistory
  recordEvent: (batchId: string, input: PoultryEventInput, requestId: string) => string
  recordSale: (batchId: string, quantity: number, soldOn: string, reference: string | null, requestId: string) => string
}
