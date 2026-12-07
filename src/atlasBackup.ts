import { exportNoteAudio, importNoteAudio } from './noteAudioStorage'
import {
  createWorkspaceStorage, MAX_WORKSPACES, readWorkspaceRegistry, WORKSPACE_DATA_KEY,
  WORKSPACE_STORAGE_KEYS, WORKSPACES_KEY, type WorkspaceRegistry,
} from './workspaceModel'

const type = 'world-atlas-full-backup'
export const MAX_ATLAS_BACKUP_BYTES = 256 * 1024 * 1024
const allowed = new Set(WORKSPACE_STORAGE_KEYS)
type BackupWorkspace = { name: string; entries: Record<string, string> }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

function placesFrom(entries: Record<string, string>) {
  const stored: unknown = JSON.parse(entries[WORKSPACE_DATA_KEY] ?? '{}')
  if (!record(stored)) throw new Error('Invalid workspace data')
  if (stored.places === undefined) return []
  if (!Array.isArray(stored.places) || stored.places.some(place =>
    !record(place) || typeof place.id !== 'string' || typeof place.name !== 'string'
    || !Number.isFinite(place.lon) || !Number.isFinite(place.lat)
    || place.noteHtml !== undefined && typeof place.noteHtml !== 'string')) throw new Error('Invalid places')
  return stored.places as Array<{ noteHtml?: string }>
}

export async function exportAtlasBackup(storage: Storage) {
  const registry = readWorkspaceRegistry(storage)
  const workspaces = registry.items.map(item => {
    const source = createWorkspaceStorage(storage, item.id)
    const entries: Record<string, string> = {}
    for (const key of WORKSPACE_STORAGE_KEYS) {
      const value = source.getItem(key)
      if (value !== null) entries[key] = value
    }
    return { name: item.name, entries }
  })
  return JSON.stringify({
    type, version: 1, workspaces, active: registry.items.findIndex(item => item.id === registry.activeId),
    recordings: await exportNoteAudio(workspaces.flatMap(item => placesFrom(item.entries))),
  })
}

export function readAtlasBackup(text: string) {
  const parsed: unknown = JSON.parse(text)
  if (!record(parsed) || parsed.type !== type || parsed.version !== 1 || !Array.isArray(parsed.workspaces)
    || !parsed.workspaces.length || parsed.workspaces.length > MAX_WORKSPACES) throw new Error('Invalid atlas backup')
  const workspaces: BackupWorkspace[] = parsed.workspaces.map(item => {
    if (!record(item) || typeof item.name !== 'string' || !item.name.trim() || !record(item.entries)) throw new Error('Invalid workspace')
    const entries: Record<string, string> = {}
    for (const [key, value] of Object.entries(item.entries)) {
      if (!allowed.has(key) || typeof value !== 'string') throw new Error('Invalid workspace entry')
      entries[key] = value
    }
    placesFrom(entries)
    return { name: item.name.trim().slice(0, 80), entries }
  })
  if (typeof parsed.active !== 'number' || !Number.isInteger(parsed.active) || parsed.active < 0 || parsed.active >= workspaces.length) throw new Error('Invalid active workspace')
  return { workspaces, active: parsed.active, recordings: parsed.recordings }
}

export async function importAtlasBackup(storage: Storage, backup: ReturnType<typeof readAtlasBackup>) {
  const previousRegistry = storage.getItem(WORKSPACES_KEY)
  const previous = readWorkspaceRegistry(storage)
  // Write into new storage keys. The old registry stays valid until every
  // workspace and its recordings are ready, including on quota failures.
  const items = backup.workspaces.map(item => ({ id: `ws-${crypto.randomUUID()}`, name: item.name, createdAt: new Date().toISOString() }))
  const destinations = items.map(item => createWorkspaceStorage(storage, item.id))
  try {
    backup.workspaces.forEach((item, index) => {
      for (const [key, value] of Object.entries(item.entries)) destinations[index].setItem(key, value)
    })
    await importNoteAudio(backup.recordings, backup.workspaces.flatMap(item => placesFrom(item.entries)), { preserveExisting: true })
    if (storage.getItem(WORKSPACES_KEY) !== previousRegistry) throw new Error('Workspaces changed during restore')
    const next: WorkspaceRegistry = { version: 1, activeId: items[backup.active].id, items, deletedIds: previous.deletedIds }
    storage.setItem(WORKSPACES_KEY, JSON.stringify(next))
  } catch (error) {
    destinations.forEach(destination => destination.clear())
    throw error
  }

  for (const { id } of previous.items) createWorkspaceStorage(storage, id).clear()
}
