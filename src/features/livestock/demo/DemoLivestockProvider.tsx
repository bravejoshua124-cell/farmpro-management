import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type {
  Animal,
  AnimalHistory,
  AnimalInput,
  DemoLivestockStore,
} from '../model/livestockTypes'
import { demoFarmId } from '../../farms/demo/farmDemoData'
import { demoAnimals, demoAnimalHistory, getDemoAnimalHistory } from './livestockDemoData'

const DemoLivestockContext = createContext<DemoLivestockStore | null>(null)

export function DemoLivestockProvider({ children }: { children: ReactNode }) {
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-livestock'
  const [animals, setAnimals] = useState<Animal[]>(() => emptyScenario ? [] : demoAnimals.map((animal) => ({ ...animal })))
  const [histories, setHistories] = useState<Record<string, AnimalHistory>>(() => ({
    ...demoAnimalHistory,
  }))

  const saveAnimal = useCallback((input: AnimalInput, animalId?: string) => {
    const existing = animals.find((animal) => animal.id === animalId)
    const now = new Date().toISOString()
    const savedAnimal: Animal = {
      id: existing?.id ?? `demo-animal-${window.crypto.randomUUID()}`,
      farmId: existing?.farmId ?? demoFarmId,
      ...input,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      status: existing?.status ?? 'active',
    }
    setAnimals((current) => existing
      ? current.map((animal) => animal.id === existing.id ? savedAnimal : animal)
      : [savedAnimal, ...current])
    return savedAnimal
  }, [animals])

  const getHistory = useCallback((animalId: string) => (
    histories[animalId] ?? getDemoAnimalHistory(animalId)
  ), [histories])

  const markDead = useCallback((animalId: string, recordedOn: string, description: string) => {
    const animal = animals.find((entry) => entry.id === animalId)
    if (!animal || animal.status !== 'active') {
      throw new Error('Only active animals can be marked as deceased.')
    }

    setAnimals((current) => current.map((entry) => (
      entry.id === animalId ? { ...entry, status: 'dead', updatedAt: new Date().toISOString() } : entry
    )))
    setHistories((current) => {
      const existing = current[animalId] ?? getDemoAnimalHistory(animalId)
      return {
        ...current,
        [animalId]: {
          ...existing,
          health: [{
            id: `demo-health-${window.crypto.randomUUID()}`,
            eventType: 'death',
            recordedOn,
            description,
            medicineName: null,
            notes: null,
          }, ...existing.health],
        },
      }
    })
  }, [animals])

  const recordSale = useCallback((
    animalId: string,
    soldOn: string,
    reference: string | null,
    customerName: string | null,
    saleId: string,
    amount: string,
  ) => {
    const animal = animals.find((entry) => entry.id === animalId)
    if (!animal || animal.status !== 'active') {
      throw new Error('Only active animals can be sold.')
    }
    setAnimals((current) => current.map((entry) => (
      entry.id === animalId ? { ...entry, status: 'sold', updatedAt: new Date().toISOString() } : entry
    )))
    setHistories((current) => {
      const existing = current[animalId] ?? getDemoAnimalHistory(animalId)
      return {
        ...current,
        [animalId]: {
          ...existing,
          activity: [{
            id: `demo-sale-${saleId}`,
            type: 'sale',
            date: soldOn,
            title: 'Animal sale recorded',
            detail: `${reference || 'Walk-in sale'} · ${customerName || 'Walk-in customer'}`,
            amount,
          }, ...existing.activity],
        },
      }
    })
  }, [animals])

  const value = useMemo(() => ({ animals, saveAnimal, getHistory, markDead, recordSale }), [
    animals,
    saveAnimal,
    getHistory,
    markDead,
    recordSale,
  ])

  return <DemoLivestockContext.Provider value={value}>{children}</DemoLivestockContext.Provider>
}

export function useDemoLivestock() {
  return useContext(DemoLivestockContext)
}
