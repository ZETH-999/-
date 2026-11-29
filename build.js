// Bundles the React app (src/main.jsx) into public/app.js. Run: npm run build
import { build, context } from 'esbuild';

const opts = {
  entryPoints: { app: 'src/main.jsx' }, bundle: true, splitting: true, minify: true, sourcemap: false,
  outdir: 'public', entryNames: '[name]', chunkNames: 'assets/[name]-[hash]', format: 'esm', target: ['es2020'], jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'info',
};

if (process.argv.includes('--watch')) { const c = await context(opts); await c.watch(); }
else await build(opts);
