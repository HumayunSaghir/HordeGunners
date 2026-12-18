// Shared import map for the bake pages (served from the project root by dev/serve.cjs).
document.write('<script type="importmap">' + JSON.stringify({ imports: { three: '/node_modules/three/build/three.module.js', 'three/addons/': '/node_modules/three/examples/jsm/' } }) + '<\/script>')
