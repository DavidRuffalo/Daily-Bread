// Runs the concurrency tests against a throwaway PostgreSQL container that this
// script creates and removes. It never connects to any other database.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const image = 'postgres:17'
const name = `daily-bread-test-pg-${process.pid}`
const password = randomUUID()

function docker(...args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`docker ${args[0]} failed: ${result.error?.message ?? result.stderr.trim()}`)
  }
  return result.stdout.trim()
}

try {
  docker('run', '--detach', '--rm', '--name', name, '--env', `POSTGRES_PASSWORD=${password}`,
    '--publish', '127.0.0.1::5432', image)
  try {
    // The image accepts TCP only after its one-time setup restart.
    for (let attempt = 0; ; attempt += 1) {
      if (spawnSync('docker', ['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status === 0) break
      if (attempt >= 120) throw new Error('PostgreSQL did not become ready.')
      await setTimeout(500)
    }
    const port = docker('port', name, '5432/tcp').split('\n')[0].split(':').pop()
    console.log(`Testing against disposable container ${name} on 127.0.0.1:${port}.`)
    const test = spawnSync(process.execPath,
      [fileURLToPath(new URL('run-concurrency.mjs', import.meta.url))], {
        stdio: 'inherit',
        env: {
          ...process.env,
          DAILY_BREAD_TEST_DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
        },
      })
    process.exitCode = test.status ?? 1
  } finally {
    docker('rm', '--force', name)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
