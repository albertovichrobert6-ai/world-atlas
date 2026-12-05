export type CountryProfile = {
  code: string
  summary?: string
  article?: { title: string; url: string; language: string }
  capitals: string[]
  languages: string[]
  currencies: string[]
  areaKm2?: number
  areaSource?: string
  population?: { value: number; year: number; url: string }
  entityUrl?: string
  factsRevision?: string
  partial: boolean
}
