// Previews render the presentational components, so nothing those components
// import, directly or indirectly, may reach the database.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { pathsToDatabase } from '../support/importGraph.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const source = join(root, 'src')
const presentational = [
  'components/group', 'components/checkin', 'components/goals', 'components/widgets', 'components/viz',
  'components/motion', 'components/community', 'components/config', 'lib/preview',
]

test('no presentational code reaches the database', () => {
  const entries = presentational.map((directory) => join(source, directory)).filter((path) => existsSync(path))
    .flatMap((directory) => readdirSync(directory, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file)).map((file) => join(directory, file)))
  assert.deepEqual(pathsToDatabase(source, entries), [])
})

test('the walk follows indirect imports and ignores type imports', () => {
  const directory = mkdtempSync(join(tmpdir(), 'daily-bread-imports-'))
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(directory, path)), { recursive: true })
    writeFileSync(join(directory, path), text)
  }
  try {
    write('lib/supabase.ts', 'export const supabase = 1')
    write('lib/api/index.ts', "import { supabase } from '../supabase'\nexport const api = supabase")
    write('lib/api/errors.ts', 'export const message = 1')
    write('hooks/useData.ts', "import { api } from '../lib/api'\nexport const useData = () => api")
    write('components/goals/Safe.ts',
      "import type { api } from '../../lib/api'\nimport { message } from '../../lib/api/errors'\nexport const a = message")
    write('components/goals/Leaky.ts', "import { useData } from '../../hooks/useData'\nexport const b = useData")
    assert.deepEqual(pathsToDatabase(directory, [join(directory, 'components/goals/Safe.ts')]), [])
    assert.deepEqual(pathsToDatabase(directory, [join(directory, 'components/goals/Leaky.ts')]),
      ['components/goals/Leaky.ts -> hooks/useData.ts -> lib/api/index.ts'])
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('lint refuses a direct import from presentational code', async () => {
  const eslint = new ESLint({ cwd: root })
  const restricted = async (code: string, filePath: string) => {
    const [result] = await eslint.lintText(code, { filePath: join(root, filePath) })
    return result.messages.filter((message) => message.ruleId === '@typescript-eslint/no-restricted-imports').length
  }
  const use = (path: string) => `import { value } from '${path}'\nexport const copy = value\n`
  for (const path of ['../../lib/supabase', '../../lib/api', '../../lib/api/goals.ts', '@supabase/supabase-js']) {
    assert.equal(await restricted(use(path), 'src/components/goals/Probe.ts'), 1, path)
  }
  assert.equal(await restricted(use('../api/create.ts'), 'src/lib/preview/probe.ts'), 1)
  for (const path of ['../../lib/api/errors.ts', '../../lib/config/defaults.ts']) {
    assert.equal(await restricted(use(path), 'src/components/goals/Probe.ts'), 0, path)
  }
  assert.equal(await restricted("import type { Api } from '../../lib/api/create.ts'\nexport type A = Api\n",
    'src/components/goals/Probe.ts'), 0)
  assert.equal(await restricted(use('../lib/api'), 'src/pages/Probe.ts'), 0)
})
