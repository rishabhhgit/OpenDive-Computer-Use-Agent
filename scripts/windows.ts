import { execFileSync, type ExecFileSyncOptions } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Makes the Windows app: npm run windows. The result is an installer in windows/dist/out.
 * On Windows it needs Node.js and the .NET SDK. It also works on a Mac, except that the files Microsoft's C++ programs need are then missing, which the speech model uses.
 * npm run windows folder: only the app in its folder, without an installer.
 */
const ROOT = join(import.meta.dirname, '..'), HERE = join(ROOT, 'windows'), OUT = join(HERE, 'dist'), APP = join(OUT, 'app'), HANDS = join(OUT, 'hands'), WIN = process.platform === 'win32'
const { version, updates } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string; updates: { from: string; key: string } }
const run = (cmd: string, args: string[], o: ExecFileSyncOptions = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...o })
/** On Windows npm is a batch file, so it is started through Node itself. */
const npm = (args: string[], cwd: string) => { const cli = join(process.execPath, '../node_modules/npm/bin/npm-cli.js'); if (WIN && existsSync(cli)) run(process.execPath, [cli, ...args], { cwd }); else run(WIN ? 'npm.cmd' : 'npm', args, { cwd, shell: WIN }) }
const tool = (dir: string, file: string, ...args: string[]) => run(process.execPath, [join(dir, 'node_modules', file), ...args])

if (!existsSync(join(ROOT, 'node_modules/typescript'))) npm(['ci', '--no-audit', '--no-fund'], ROOT)
if (!existsSync(join(HERE, 'node_modules/electron-builder'))) npm(['ci', '--no-audit', '--no-fund'], HERE)
rmSync(OUT, { recursive: true, force: true }); mkdirSync(APP, { recursive: true })

console.log('Building the app.')
tool(ROOT, 'typescript/bin/tsc', '-p', join(HERE, 'tsconfig.json'), '--outDir', APP)
rmSync(join(APP, 'test'), { recursive: true, force: true })
for (const f of readdirSync(join(HERE, 'ui')).filter(f => /\.(html|css)$/.test(f))) cpSync(join(HERE, 'ui', f), join(APP, 'windows/ui', f))
cpSync(join(ROOT, 'art'), join(APP, 'windows/ui/art'), { recursive: true }); cpSync(join(HERE, 'icon.png'), join(APP, 'windows/ui/art/icon.png')); cpSync(join(ROOT, 'LICENSE'), join(APP, 'LICENSE'))
const { dependencies } = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
writeFileSync(join(APP, 'package.json'), JSON.stringify({ name: 'opendive', productName: 'OpenDive', version, description: 'Does on your PC what you say or type', author: 'OpenDive contributors', license: 'MIT', type: 'module', main: 'windows/app/main.js', updates: { from: updates.from, key: updates.key }, dependencies }, null, 2))

console.log('Getting what it needs at run time.')
const parts = join(OUT, 'parts')
mkdirSync(parts); for (const f of ['package.json', 'package-lock.json']) cpSync(join(HERE, f), join(parts, f))
npm(['ci', '--omit=dev', '--os=win32', '--cpu=x64', '--ignore-scripts', '--no-audit', '--no-fund'], parts)
cpSync(join(parts, 'node_modules'), join(APP, 'node_modules'), { recursive: true }); rmSync(parts, { recursive: true })
runtime()

console.log('Building its hands and eyes.')
run('dotnet', ['build', join(HERE, 'hands'), '-c', 'Release', '-o', HANDS, '--artifacts-path', join(OUT, 'hands-build'), '-nologo', '-v', 'quiet'])

console.log('Packing.')
tool(HERE, 'electron-builder/cli.js', ...(process.argv[2] === 'folder' ? ['--dir'] : []), '--win', '--x64', '--projectDir', APP, '--config', join(HERE, 'builder.json'), '--publish', 'never')
const made = readdirSync(join(OUT, 'out')).filter(f => f.endsWith('.exe'))
console.log(made.length ? `The installer is ${join(OUT, 'out', made[0])}` : `The app is in ${join(OUT, 'out/win-unpacked')}`)

/** The speech library needs a newer C++ runtime than many PCs have, and crashes with an old one. Microsoft allows apps to bring these files along, next to the library. */
function runtime() {
  const libs = join(APP, 'node_modules/@transcribe-cpp'), to = existsSync(libs) ? readdirSync(libs).map(d => join(libs, d)).flatMap(d => [d, join(d, 'lib'), join(d, 'bin')]).filter(d => existsSync(d) && readdirSync(d).some(f => f.endsWith('.dll'))) : []
  if (!to.length) throw new Error('The speech library for Windows is missing.')
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(d => !!d).map(d => join(d!, 'Microsoft Visual Studio')).filter(existsSync)
  const below = (d: string) => (existsSync(d) ? readdirSync(d).map(f => join(d, f)) : [])
  const found = roots.flatMap(below).flatMap(below).map(d => join(d, 'VC/Redist/MSVC')).flatMap(below).map(d => ({ d, v: /[\\/]14\.(\d+)\./.exec(d)?.[1] })).filter(x => Number(x.v) >= 40).sort((a, b) => Number(b.v) - Number(a.v)).flatMap(x => below(join(x.d, 'x64'))).find(d => /Microsoft\.VC\d+\.CRT$/.test(d))
  if (!found) return console.warn('Visual Studio’s redistributable files were not found, so speech will only work on PCs that have the Visual C++ runtime 14.40 or newer.')
  for (const d of to) for (const f of readdirSync(found).filter(f => f.endsWith('.dll'))) cpSync(join(found, f), join(d, f))
}
