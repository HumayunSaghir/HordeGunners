// Tiny static server for testing on a phone over the local Wi-Fi (never a public host).
// node dev/serve.cjs [port] [folder]   folder defaults to game/; e.g. release/CrazyGames-Basic
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os')
const port = +(process.argv[2] || 8080)
const root = path.resolve(__dirname, '..', process.argv[3] || 'game')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' }
http.createServer((req, res) => {
  let u = decodeURIComponent((req.url || '/').split('?')[0])
  if (u.endsWith('/')) u += 'index.html'
  const f = path.join(root, path.normalize(u))
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('not found') }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream')
  res.setHeader('cache-control', 'no-store')
  fs.createReadStream(f).pipe(res)
}).listen(port, '0.0.0.0', () => {
  console.log('Serving ' + root + ' on port ' + port)
  for (const i of Object.values(os.networkInterfaces()).flat()) if (i && i.family === 'IPv4' && !i.internal) console.log('  open on your phone: http://' + i.address + ':' + port)
})
