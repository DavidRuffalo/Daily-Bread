// The repository's entry point to the local Supabase stack. Every command here is
// local: it takes no extra arguments, so --linked or --remote cannot be passed.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
const cli = 'supabase@3.5.0'
// Docker publishes this network's ports on the loopback address only.
const network = 'daily-bread-loopback'
const bindingOption = 'com.docker.network.bridge.host_binding_ipv4'
const containers = 'name=_daily-bread'

const commands = {
  start: ['start', '--network-id', network],
  status: ['status'],
  reset: ['db', 'reset', '--local', '--network-id', network],
  migrate: ['migration', 'up', '--local'],
  stop: ['stop'],
}

function run(command, args, { capture = false } = {}) {
  const options = { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' }
  // Windows can only start npx through a shell. Every argument here is fixed.
  return process.platform === 'win32' && command === 'npx'
    ? spawnSync([command, ...args].join(' '), { ...options, shell: true })
    : spawnSync(command, args, options)
}

function supabase(args, options) {
  return run('npx', ['--yes', cli, ...args, '--workdir', '.'], options)
}

function docker(...args) {
  return run('docker', args, { capture: true })
}

function ensureNetwork() {
  const existing = docker('network', 'inspect', network, '--format', `{{index .Options "${bindingOption}"}}`)
  if (existing.status === 0) {
    if (existing.stdout.trim() === '127.0.0.1') return
    throw new Error(`Docker network ${network} is not bound to 127.0.0.1. Remove it with \`docker network rm ${network}\`.`)
  }
  const created = docker('network', 'create', '--opt', `${bindingOption}=127.0.0.1`, network)
  if (created.status !== 0) {
    throw new Error(`Could not create the Docker network. Is Docker running?\n${created.error?.message ?? created.stderr}`)
  }
}

// Fails if any container of this stack publishes a port beyond this machine.
function checkExposure() {
  const listed = docker('ps', '--filter', containers, '--format', '{{.Names}}\t{{.Ports}}')
  if (listed.status !== 0 || !listed.stdout.trim()) {
    throw new Error(`Could not find the stack's containers to check their ports. ${listed.stderr}`)
  }
  const exposed = listed.stdout.trim().split('\n').filter((line) =>
    [...line.matchAll(/(\S+)->/g)].some(([, host]) => !host.startsWith('127.0.0.1:')))
  if (exposed.length) {
    throw new Error(`These containers are reachable beyond this machine:\n${exposed.join('\n')}\n`
      + 'Run db:stop, then db:start.')
  }
  console.log('Local stack ports are published on 127.0.0.1 only.')
}

export function isLoopback(address) {
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(address).hostname)
  } catch {
    return false
  }
}

// The running stack's API address and publishable key.
export function localStack() {
  const result = supabase(['status', '--output', 'env'], { capture: true })
  const values = Object.fromEntries([...(result.stdout ?? '').matchAll(/^([A-Z_]+)="?(.*?)"?\r?$/gm)]
    .map(([, name, value]) => [name, value]))
  if (result.status !== 0 || !values.API_URL || !values.PUBLISHABLE_KEY) {
    throw new Error('The local stack is not running. Start it with `npm run db:start --prefix supabase/tests`.')
  }
  if (!isLoopback(values.API_URL)) throw new Error(`Refusing the non-local address ${values.API_URL}.`)
  return { url: values.API_URL, key: values.PUBLISHABLE_KEY }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, ...extra] = process.argv.slice(2)
  try {
    if (!Object.hasOwn(commands, name) || extra.length) {
      throw new Error(`Usage: node scripts/local-stack.mjs ${Object.keys(commands).join('|')} (no other arguments)`)
    }
    if (name === 'start' || name === 'reset') ensureNetwork()
    const result = supabase(commands[name])
    process.exitCode = result.status ?? 1
    if (!process.exitCode && (name === 'start' || name === 'reset')) checkExposure()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
