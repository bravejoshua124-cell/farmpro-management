export const livestockSpecies = ['pig', 'cattle', 'goat', 'sheep', 'other'] as const
export type LivestockSpecies = typeof livestockSpecies[number]

export type AnimalSex = 'female' | 'male' | 'unknown'
export type AnimalStatus = 'active' | 'sold' | 'dead'

export interface Animal {
  id: string
  farmId: string
  species: LivestockSpecies
  tagCode: string | null
  name: string | null
  sex: AnimalSex | null
  birthDate: string | null
  acquiredOn: string
  damId: string | null
  sireId: string | null
  createdAt: string
  updatedAt: string
  status: AnimalStatus
}

export interface AnimalInput {
  species: LivestockSpecies
  tagCode: string | null
  name: string | null
  sex: AnimalSex | null
  birthDate: string | null
  acquiredOn: string
  damId: string | null
  sireId: string | null
}

export interface HealthHistoryRecord {
  id: string
  eventType: string
  recordedOn: string
  description: string
  medicineName: string | null
  notes: string | null
}

export interface BreedingHistoryRecord {
  id: string
  eventType: string
  eventDate: string
  role: 'dam' | 'sire'
  otherParent: string | null
  result: string | null
  expectedDueDate: string | null
  notes: string | null
}

export interface ActivityHistoryRecord {
  id: string
  type: 'production' | 'medicine' | 'sale'
  date: string
  title: string
  detail: string
  amount?: number | string
}

export interface AnimalHistory {
  health: HealthHistoryRecord[]
  breeding: BreedingHistoryRecord[]
  activity: ActivityHistoryRecord[]
}

export interface DemoLivestockStore {
  animals: Animal[]
  saveAnimal: (input: AnimalInput, animalId?: string) => Animal
  getHistory: (animalId: string) => AnimalHistory
  markDead: (animalId: string, recordedOn: string, description: string) => void
  recordSale: (
    animalId: string,
    soldOn: string,
    reference: string | null,
    customerName: string | null,
    saleId: string,
    amount: string,
  ) => void
}
