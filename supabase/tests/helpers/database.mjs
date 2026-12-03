// A disposable in-memory database with Auth fixtures, the migrations, and the
// SQL test helpers, for the Node checks that run the real functions.
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const tests = new URL('../', import.meta.url)
const migrations = new URL('../migrations/', tests)

// `beforeMigration` runs once, just before the first file at or after that name.
export async function createDatabase({ beforeMigration, run } = {}) {
  const db = await PGlite.create('memory://')
  const exec = async (url) => db.exec(await readFile(url, 'utf8'))
  await exec(new URL('auth_fixture.sql', tests))
  const files = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
  let pending = beforeMigration
  for (const file of files) {
    if (pending && file >= pending) {
      pending = undefined
      await run(db)
    }
    await exec(new URL(file, migrations))
  }
  await exec(new URL('helpers/redesign.sql', tests))
  return db
}

export const testId = (n) => `ee000000-0000-4000-8000-${String(n).padStart(12, '0')}`
