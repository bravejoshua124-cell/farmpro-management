import type { Animal, AnimalHistory } from '../model/livestockTypes'
import { demoFarmId } from '../../farms/demo/farmDemoData'

const createdAt = '2026-03-01T10:00:00.000Z'

export const demoAnimals: Animal[] = [
  {
    id: 'demo-animal-malaika',
    farmId: demoFarmId,
    species: 'goat',
    tagCode: 'G-014',
    name: 'Malaika',
    sex: 'female',
    birthDate: '2024-02-18',
    acquiredOn: '2024-02-18',
    damId: 'demo-animal-nia',
    sireId: 'demo-animal-mzee',
    createdAt,
    updatedAt: createdAt,
    status: 'active',
  },
  {
    id: 'demo-animal-nia',
    farmId: demoFarmId,
    species: 'goat',
    tagCode: 'G-008',
    name: 'Nia',
    sex: 'female',
    birthDate: '2022-10-04',
    acquiredOn: '2022-10-04',
    damId: null,
    sireId: null,
    createdAt,
    updatedAt: createdAt,
    status: 'active',
  },
  {
    id: 'demo-animal-mzee',
    farmId: demoFarmId,
    species: 'goat',
    tagCode: 'G-003',
    name: 'Mzee',
    sex: 'male',
    birthDate: '2021-08-12',
    acquiredOn: '2021-08-12',
    damId: null,
    sireId: null,
    createdAt,
    updatedAt: createdAt,
    status: 'active',
  },
  {
    id: 'demo-animal-copper',
    farmId: demoFarmId,
    species: 'pig',
    tagCode: 'P-011',
    name: 'Copper',
    sex: 'male',
    birthDate: '2023-06-02',
    acquiredOn: '2023-06-02',
    damId: null,
    sireId: null,
    createdAt,
    updatedAt: createdAt,
    status: 'sold',
  },
  {
    id: 'demo-animal-bibi',
    farmId: demoFarmId,
    species: 'sheep',
    tagCode: 'S-002',
    name: 'Bibi',
    sex: 'female',
    birthDate: '2022-01-20',
    acquiredOn: '2022-01-20',
    damId: null,
    sireId: null,
    createdAt,
    updatedAt: createdAt,
    status: 'dead',
  },
]

export const demoAnimalHistory: Record<string, AnimalHistory> = {
  'demo-animal-malaika': {
    health: [{
      id: 'demo-health-malaika',
      eventType: 'checkup',
      recordedOn: '2026-10-03',
      description: 'Routine health check',
      medicineName: null,
      notes: 'Good condition.',
    }],
    breeding: [{
      id: 'demo-breeding-malaika',
      eventType: 'mating',
      eventDate: '2026-09-10',
      role: 'dam',
      otherParent: 'Mzee',
      result: null,
      expectedDueDate: '2027-02-05',
      notes: null,
    }],
    activity: [
      {
        id: 'demo-production-malaika',
        type: 'production',
        date: '2026-11-18',
        title: 'Production recorded · Goat milk',
        detail: '3.5 l',
      },
      {
        id: 'demo-medicine-malaika',
        type: 'medicine',
        date: '2026-10-03',
        title: 'Dewormer used',
        detail: '5 ml',
      },
    ],
  },
  'demo-animal-copper': {
    health: [],
    breeding: [],
    activity: [{
      id: 'demo-sale-copper',
      type: 'sale',
      date: '2026-05-22',
      title: 'Animal sale recorded',
      detail: 'SP-024 · Amina Farm Shop',
      amount: 850_000,
    }],
  },
  'demo-animal-bibi': {
    health: [{
      id: 'demo-health-bibi',
      eventType: 'death',
      recordedOn: '2026-08-16',
      description: 'Natural causes',
      medicineName: null,
      notes: null,
    }],
    breeding: [],
    activity: [],
  },
}

export function getDemoAnimalHistory(animalId: string): AnimalHistory {
  return demoAnimalHistory[animalId] ?? { health: [], breeding: [], activity: [] }
}
