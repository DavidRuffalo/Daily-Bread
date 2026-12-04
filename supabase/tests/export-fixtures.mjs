// Writes what the real database functions return for the 27 acceptance
// scenarios (07 section 8) into browser-tests/fixtures/. Frontend unit and
// mocked browser tests use these shapes. `--check` fails if they have drifted.
//
//   npm run fixtures --prefix supabase/tests
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createFixtureBuilder } from './fixtures/builder.mjs'
import { contracts } from './fixtures/contracts.mjs'
import { scenarios } from './fixtures/scenarios.mjs'
import { createDatabase } from './helpers/database.mjs'

const output = new URL('../../browser-tests/fixtures/', import.meta.url)
const check = process.argv.includes('--check')

const db = await createDatabase()
await db.exec("set timezone = 'UTC'")
const files = new Map()

// Each fixture is built in its own transaction and rolled back.
async function build(run) {
  await db.exec('begin')
  try {
    const fixture = createFixtureBuilder(db)
    await fixture.people()
    return await run(fixture)
  } finally {
    await db.exec('rollback')
  }
}

// Ids the database invents differ on every run, so they are renumbered in order.
function stable(value) {
  const seen = new Map()
  return `${JSON.stringify(value, null, 2)}\n`.replace(
    /(?!ee000000-)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
    (id) => {
      if (!seen.has(id)) seen.set(id, `ff000000-0000-4000-8000-${String(seen.size + 1).padStart(12, '0')}`)
      return seen.get(id)
    })
}

for (const [index, { slug, title, run }] of scenarios.entries()) {
  const number = index + 1
  const result = await build(run)
  files.set(`${String(number).padStart(2, '0')}-${slug}.json`, stable({ scenario: number, title, ...result }))
}
const { results, errors } = await build(contracts)
files.set('contracts.json', stable(results))
files.set('errors.json', stable(errors))
await db.close()

if (check) {
  const committed = (await readdir(output)).filter((name) => name.endsWith('.json'))
  const drifted = [...new Set([...committed, ...files.keys()])].filter((name) => !files.has(name))
  for (const [name, text] of files) {
    const stored = await readFile(new URL(name, output), 'utf8').catch(() => null)
    if (stored?.replaceAll('\r\n', '\n') !== text) drifted.push(name)
  }
  if (drifted.length) {
    console.error(`Fixtures have drifted: ${drifted.sort().join(', ')}\n`
      + 'Run `npm run fixtures --prefix supabase/tests` and review the changes.')
    process.exitCode = 1
  } else {
    console.log(`Fixtures match the database (${files.size} files).`)
  }
} else {
  await mkdir(output, { recursive: true })
  for (const name of await readdir(output)) {
    if (name.endsWith('.json') && !files.has(name)) await rm(new URL(name, output))
  }
  for (const [name, text] of files) await writeFile(new URL(name, output), text)
  console.log(`Wrote ${files.size} fixtures to browser-tests/fixtures/.`)
}
