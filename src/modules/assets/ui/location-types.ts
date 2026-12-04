export type TreeFacility = {
  id: string
  name: string
  commonLocations?: string[]
  rooms: { id: string; code: string }[]
}
