// The sign-in commands of all three stand-ins. The file out.<name> means nobody is signed in. A sign-in ends when the test writes done.<name>, and fails with fail.<name>.
const fs = require('fs')
module.exports = (name, what, say) => {
  fs.appendFileSync('account.log', JSON.stringify([name, what, ...process.argv.filter(a => a.startsWith('--') && a !== '--status')]) + '\n')
  const out = `out.${name}`
  if (what === 'logout') { fs.writeFileSync(out, ''); return }
  if (what !== 'login') return fs.existsSync(out) ? say.out() : say.in()
  console.log('Opening your browser to sign in…\nIf it does not open, visit: https://example.com/?state=secret-state')
  fs.writeFileSync(`login.${name}`, String(process.pid))
  setInterval(() => {
    if (fs.existsSync(`fail.${name}`)) { fs.rmSync(`fail.${name}`); console.error('Error: access denied'); process.exit(1) }
    if (fs.existsSync(`done.${name}`)) { fs.rmSync(`done.${name}`); fs.rmSync(out, { force: true }); process.exit(0) }
  }, 20)
}
