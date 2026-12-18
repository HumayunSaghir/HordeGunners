// Screenshot a bake/viewer page: node dev/bake/shot.cjs <path?query> <out.png> [WxH]
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path')
const [page, out, size = '1600x1000'] = process.argv.slice(2), [W, H] = size.split('x').map(Number)
;(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'serve.cjs'), '8791', '.'], { stdio: 'ignore' })
  await new Promise(r => setTimeout(r, 600))
  const b = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED ? true : false, args: process.env.HEADED ? ['--use-angle=d3d11'] : [] })
  const p = await b.newPage({ viewport: { width: W, height: H } })
  p.on('console', m => console.log('[page]', m.text())); p.on('pageerror', e => console.log('[err]', e.message))
  await p.goto('http://localhost:8791/dev/bake/' + page)
  await p.waitForFunction(() => document.title === 'done', null, { timeout: 300000 })
  await p.screenshot({ path: out, fullPage: true })
  await b.close(); srv.kill()
})()
