import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../../app/providers/AuthProvider'
import { useFarm } from '../../app/providers/FarmProvider'
import {
  createAnimal,
  getAnimalHistory,
  getAnimals,
  recordAnimalDeath,
  updateAnimal,
} from './data/livestockApi'
import { useDemoLivestock } from './demo/DemoLivestockProvider'
import type {
  Animal,
  AnimalHistory,
  AnimalInput,
} from './model/livestockTypes'

type LivestockLoadStatus = 'loading' | 'ready' | 'error'

interface LivestockContextValue {
  animals: Animal[]
  status: LivestockLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  saveAnimal: (input: AnimalInput, animalId?: string) => Promise<Animal>
  getHistory: (animalId: string) => Promise<AnimalHistory>
  markDead: (
    animalId: string,
    requestId: string,
    recordedOn: string,
    description: string,
  ) => Promise<void>
}

const LivestockContext = createContext<LivestockContextValue | null>(null)

export function LivestockProvider({
  children,
  demoMode = false,
  pathPrefix = '/livestock',
}: {
  children: ReactNode
  demoMode?: boolean
  pathPrefix?: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoLivestock()
  const [animals, setAnimals] = useState<Animal[]>([])
  const [status, setStatus] = useState<LivestockLoadStatus>(demoMode ? 'ready' : 'loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (demoMode) {
      setStatus('ready')
      setError(null)
      return
    }

    if (!client || !farm) {
      setStatus('error')
      setError('Your farm connection is unavailable. Return to the dashboard and try again.')
      return
    }

    let active = true
    setStatus('loading')
    setError(null)
    void getAnimals(client, farm.id)
      .then((records) => {
        if (!active) return
        setAnimals(records)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'Livestock records could not be loaded.')
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, farm, demoMode, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const save = useCallback(async (input: AnimalInput, animalId?: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local livestock preview is unavailable.')
      return demo.saveAnimal(input, animalId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')

    const currentAnimal = animalId ? animals.find((animal) => animal.id === animalId) : undefined
    if (animalId && !currentAnimal) throw new Error('This animal could not be found. Refresh the list and retry.')
    const saved = currentAnimal
      ? await updateAnimal(client, farm.id, currentAnimal.id, input, currentAnimal.status)
      : await createAnimal(client, farm.id, input)

    setAnimals((current) => currentAnimal
      ? current.map((animal) => animal.id === saved.id ? saved : animal)
      : [saved, ...current])
    return saved
  }, [animals, client, demo, demoMode, farm])

  const loadHistory = useCallback(async (animalId: string) => {
    const animal = (demoMode ? demo?.animals : animals)?.find((entry) => entry.id === animalId)
    if (!animal) throw new Error('This animal could not be found in your farm records.')
    if (demoMode) {
      if (!demo) throw new Error('The local livestock preview is unavailable.')
      return demo.getHistory(animalId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getAnimalHistory(client, farm.id, animal, animals)
  }, [animals, client, demo, demoMode, farm])

  const markDead = useCallback(async (
    animalId: string,
    requestId: string,
    recordedOn: string,
    description: string,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local livestock preview is unavailable.')
      demo.markDead(animalId, recordedOn, description)
      return
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    await recordAnimalDeath(client, farm.id, animalId, requestId, recordedOn, description)
    setAnimals((current) => current.map((animal) => (
      animal.id === animalId ? { ...animal, status: 'dead' } : animal
    )))
    refresh()
  }, [client, demo, demoMode, farm, refresh])

  const value = useMemo<LivestockContextValue>(() => ({
    animals: demoMode ? demo?.animals ?? [] : animals,
    status: demoMode ? 'ready' : status,
    error,
    demoMode,
    pathPrefix,
    refresh,
    saveAnimal: save,
    getHistory: loadHistory,
    markDead,
  }), [animals, demo?.animals, demoMode, error, loadHistory, markDead, pathPrefix, refresh, save, status])

  return <LivestockContext.Provider value={value}>{children}</LivestockContext.Provider>
}

export function useLivestock() {
  const context = useContext(LivestockContext)
  if (!context) throw new Error('useLivestock must be used inside LivestockProvider')
  return context
}
