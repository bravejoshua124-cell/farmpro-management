import { demoFarmId } from '../../farms/demo/farmDemoData'
import type {
  PoultryActivityRecord,
  PoultryBatchEvent,
  PoultryBatchRecord,
  PoultryHealthRecord,
} from '../model/poultryTypes'

const createdAt = '2026-03-01T10:00:00.000Z'

export interface DemoPoultrySale {
  id: string
  batchId: string
  quantity: number
  soldOn: string
  reference: string
}

export const demoPoultryBatches: PoultryBatchRecord[] = [
  {
    id: 'demo-poultry-layers-04',
    farmId: demoFarmId,
    species: 'chicken',
    purpose: 'eggs',
    batchName: 'Layer house · Cycle 04',
    acquiredOn: '2025-08-12',
    initialCount: 250,
    createdAt,
  },
  {
    id: 'demo-poultry-meat-07',
    farmId: demoFarmId,
    species: 'chicken',
    purpose: 'meat',
    batchName: 'Meat flock · Cycle 07',
    acquiredOn: '2026-07-03',
    initialCount: 140,
    createdAt,
  },
]

export const demoPoultryEvents: PoultryBatchEvent[] = [
  {
    id: 'demo-poultry-event-layer-loss',
    batchId: 'demo-poultry-layers-04',
    eventType: 'death',
    quantityChange: -1,
    eventDate: '2026-11-18',
    reason: 'Found during morning inspection',
    createdAt,
  },
  {
    id: 'demo-poultry-event-meat-addition',
    batchId: 'demo-poultry-meat-07',
    eventType: 'addition',
    quantityChange: 2,
    eventDate: '2026-08-15',
    reason: 'Transferred from brooder',
    createdAt,
  },
  {
    id: 'demo-poultry-event-meat-loss',
    batchId: 'demo-poultry-meat-07',
    eventType: 'death',
    quantityChange: -1,
    eventDate: '2026-08-20',
    reason: 'Found during morning inspection',
    createdAt,
  },
]

export const demoPoultrySales: DemoPoultrySale[] = [
  {
    id: 'demo-poultry-sale-layer',
    batchId: 'demo-poultry-layers-04',
    quantity: 1,
    soldOn: '2026-11-20',
    reference: 'SP-031',
  },
  {
    id: 'demo-poultry-sale-meat',
    batchId: 'demo-poultry-meat-07',
    quantity: 3,
    soldOn: '2026-09-10',
    reference: 'SP-027',
  },
]

export const demoPoultryHealth: Record<string, PoultryHealthRecord[]> = {
  'demo-poultry-layers-04': [{
    id: 'demo-poultry-health-layer',
    eventType: 'checkup',
    recordedOn: '2026-11-12',
    description: 'Routine flock health check',
    medicineName: null,
    notes: 'Birds in good condition.',
  }],
  'demo-poultry-meat-07': [],
}

export const demoPoultryActivity: Record<string, PoultryActivityRecord[]> = {
  'demo-poultry-layers-04': [
    {
      id: 'demo-poultry-production-layer',
      type: 'production',
      date: '2026-11-21',
      title: 'Production recorded · Eggs',
      detail: '14 trays',
    },
    {
      id: 'demo-poultry-consumption-layer',
      type: 'consumption',
      date: '2026-11-19',
      title: 'Layer feed used',
      detail: '42 kg',
    },
  ],
  'demo-poultry-meat-07': [],
}
