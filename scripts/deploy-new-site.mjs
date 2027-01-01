// Run with Node 22+ and an authenticated Firebase CLI on PATH.
// This command creates a fresh Hosting site on each successful run.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const root = fileURLToPath(new URL('../', import.meta.url))
const project = 'coastalline-gt'
const site = 'coastline-gt-' + randomUUID().slice(0, 8)
const url = 'https://' + site + '.web.app/'
const dir = mkdtempSync(join(tmpdir(), 'coastline-hosting-'))
const buildEnv = { ...process.env }
delete buildEnv.FIREBASE_TOKEN
delete buildEnv.GOOGLE_APPLICATION_CREDENTIALS

function cli(...args) {
  return execFileSync('firebase', [...args, '--non-interactive', '--json'], {
    encoding: 'utf8',
    cwd: dir,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
}

try {
  const projects = JSON.parse(cli('projects:list')).result
  if (!projects.some((p) => p.projectId === project)) {
    throw new Error('No access to the exact Firebase project ID ' + project)
  }
  for (const args of [['ci'], ['test'], ['run', 'build']]) {
    execFileSync('npm', args, { cwd: root, env: buildEnv, stdio: 'inherit' })
  }

  // Deploy only a copy of the build, isolated from the checkout's default site.
  cpSync(join(root, 'dist'), join(dir, 'dist'), { recursive: true })
  const html = readFileSync(join(dir, 'dist/index.html'), 'utf8')
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  if (!script) throw new Error('Missing built game script')
  const config = join(dir, 'firebase.json')
  writeFileSync(config, JSON.stringify({ hosting: { site, public: 'dist' } }))
  if (site === 'coastline-gt' || site === project) throw new Error('Refusing default site')

  // A collision or a permission error aborts before the release command.
  const creation = JSON.parse(cli('hosting:sites:create', site, '--project', project))
  if (creation.status !== 'success') throw new Error('Site creation failed')
  console.log('Created new Hosting site', site)
  const release = JSON.parse(cli('deploy', '--project', project, '--config', config, '--only', 'hosting'))
  if (release.status !== 'success') throw new Error('Hosting release failed')

  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const options = { redirect: 'error', signal: AbortSignal.timeout(15000) }
      const page = await fetch(url, options)
      if (page.ok && (await page.text()).includes(script)) {
        const bundle = await fetch(new URL(script, url), options)
        if (bundle.ok && Buffer.from(await bundle.arrayBuffer()).equals(readFileSync(join(dir, 'dist', script)))) {
          console.log('Verified live game', url)
          break
        }
      }
    } catch {
      // Allow time for initial DNS and TLS provisioning.
    }
    if (attempt === 11) throw new Error('Release submitted but verification failed at ' + url)
    await sleep(5000)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
