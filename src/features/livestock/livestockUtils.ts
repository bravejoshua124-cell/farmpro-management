import type { Animal, AnimalStatus, LivestockSpecies } from './model/livestockTypes'

export const speciesLabels: Record<LivestockSpecies, string> = {
  pig: 'Pig',
  cattle: 'Cattle',
  goat: 'Goat',
  sheep: 'Sheep',
  other: 'Other',
}

export const statusLabels: Record<AnimalStatus, string> = {
  active: 'Active',
  sold: 'Sold',
  dead: 'Deceased',
}

export function animalDisplayName(animal: Animal) {
  return animal.name || animal.tagCode || speciesLabels[animal.species]
}

export function animalParentLabel(animal: Animal | undefined) {
  if (!animal) return 'Not recorded'
  return [animal.name, animal.tagCode, speciesLabels[animal.species]]
    .filter(Boolean)
    .join(' · ')
}

export function formatLivestockDate(value: string | null) {
  if (!value) return 'Not recorded'
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}

export function localDateToday() {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function sortAnimals(animals: Animal[], sortBy: string) {
  return [...animals].sort((left, right) => {
    if (sortBy === 'name') {
      return animalDisplayName(left).localeCompare(animalDisplayName(right))
    }
    if (sortBy === 'oldest') return left.acquiredOn.localeCompare(right.acquiredOn)
    return right.acquiredOn.localeCompare(left.acquiredOn)
      || animalDisplayName(left).localeCompare(animalDisplayName(right))
  })
}
