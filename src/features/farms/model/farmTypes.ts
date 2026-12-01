export interface FarmEditableFields {
  name: string
  currencyCode: string
  timezone: string
}

export interface FarmDetails extends FarmEditableFields {
  id: string
}
