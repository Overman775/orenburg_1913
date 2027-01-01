import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {defineConfig, loadEnv} from 'vite';

// Optional private collection for the editor. Only project IDs can be served,
// and only "vite dev" can install this middleware. Never copy scans to dist.
function localAlbum(dir, ids) {
  return {
    name: 'orenburg-local-album',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/album', async (req, res, next) => {
        const id = /^\/(S\d{4})\.jpg$/.exec(req.url)?.[1];
        if (!ids.has(id) || !['GET','HEAD'].includes(req.method)) return next();
        try {
          const file = await readFile(join(dir, id + '.jpg'));
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'private, no-cache');
          res.end(file);
        } catch { res.writeHead(404).end(); }
      });
    },
  };
}

export default defineConfig(({command, mode, isPreview}) => {
  const local = command === 'serve' && !isPreview;
  const album = local && loadEnv(mode, process.cwd(), 'ORENBURG_').ORENBURG_ALBUM;
  const ids = new Set(Object.keys(JSON.parse(readFileSync('./src/photo-index.json', 'utf8'))));
  // A returning visitor can have the previous block layout in the HTTP cache.
  const revision = createHash('sha256').update(readFileSync('./public/project.json')).digest('hex').slice(0,16);
  const enabled = Boolean(album && Array.from(ids).every(id => existsSync(resolve(album, id + '.jpg'))));
  if (album && !enabled) console.warn('Неполный альбом. В карточках останутся ссылки на архивы.');
  return {
    base: './',
    plugins: enabled ? [localAlbum(resolve(album), ids)] : [],
    define: {
      'import.meta.env.VITE_HAS_ALBUM': JSON.stringify(enabled),
      'import.meta.env.VITE_PROJECT_REV': JSON.stringify(revision),
    },
    server: {host: '127.0.0.1', port: 4175, strictPort: true},
    preview: {host: '127.0.0.1', port: 4173},
    build: {
      target: 'es2022',
      rolldownOptions: {
        output: {codeSplitting: {includeDependenciesRecursively: false, groups: [
          {name: 'three-gl', priority: 20, test: /three\.module\.js$/},
          {name: 'three-gpu', priority: 20, test: /[\\/]three[\\/]build[\\/]three\.(webgpu|tsl|nodes)/},
          {name: 'three', test: /[\\/]node_modules[\\/]three[\\/](src|build)[\\/]/},
        ]}},
      },
      chunkSizeWarningLimit: 850,
    },
  };
});
