import { cp, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const stores = ['Local Storage', 'IndexedDB']

// Copy Chromium stores before opening the app window. A failed copy never
// replaces a previous complete backup or touches the live profile.
export async function saveProfileBackup(profile) {
  const existing = []
  for (const name of stores) {
    const info = await stat(join(profile, name)).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (info?.isDirectory()) existing.push(name)
  }
  if (!existing.length) return
  const root = join(profile, 'Backups')
  await mkdir(root, { recursive: true })
  const id = randomUUID()
  const stage = join(root, `.pending-${id}`)
  const created = new Date().toISOString().replaceAll(':', '-')
  try {
    await mkdir(stage)
    for (const name of existing) await cp(join(profile, name), join(stage, name), { recursive: true })
    await rename(stage, join(root, `atlas-${created}-${id}`))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
  const backups = (await readdir(root)).filter(name => /^atlas-[\dTZ.-]+-[a-f\d-]{36}$/.test(name)).sort()
  for (const name of backups.slice(0, -3)) await rm(join(root, name), { recursive: true, force: true })
}
