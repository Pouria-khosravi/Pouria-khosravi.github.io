import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

// The public site reads only local files. Rebuild the two library bundles after
// changing src/ or upgrading dependencies. All other modules are served as-is.
const bundles = [
  ['src/three.js', 'assets/three.min.js', ['three']],
  ['src/field.jsx', 'assets/field.min.js', ['react', 'react-dom', 'scheduler']]
]
for (const [entry, outfile, modules] of bundles) {
  const licenses = await Promise.all(modules.map(async name => {
    const dir = 'node_modules/' + name + '/'
    const pkg = JSON.parse(await readFile(dir + 'package.json', 'utf8'))
    return name + ' ' + pkg.version + '\n' + await readFile(dir + 'LICENSE', 'utf8')
  }))
  const notice = outfile.replace('.min.js', '-license.txt')
  await writeFile(notice, licenses.join('\n\n'))
  await build({
    entryPoints: [entry],
    outfile, minify: true, bundle: true, format: 'esm', target: 'es2022',
    jsx: 'automatic', legalComments: 'none',
    // Escape newlines in embedded GLSL so editors cannot reformat the shaders.
    supported: { 'template-literal': false },
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: '/*! License notices in ' + notice.slice(7) + ' */' }
  })
}
