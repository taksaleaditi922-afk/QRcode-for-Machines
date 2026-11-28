import express from 'express';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function serveProductionClient(app, { enabled = process.env.NODE_ENV === 'production', directory = fileURLToPath(new URL('../../client/dist/', import.meta.url)) } = {}) {
  if (!enabled) return;
  const index = join(directory, 'index.html');
  if (!existsSync(index)) throw new Error('React production build is missing. Run npm ci --include=dev and npm run build before npm start.');
  app.use(express.static(directory, {
    index: false, dotfiles: 'deny',
    setHeaders(res, path) {
      res.setHeader('Cache-Control', path.includes('/assets/') || path.includes('\\assets\\') ? 'public, max-age=31536000, immutable' : 'no-cache');
    }
  }));
  app.get('*', (req, res, next) => {
    if (['/api','/uploads'].some(prefix => req.path === prefix || req.path.startsWith(prefix + '/')) || extname(req.path) || !req.accepts('html')) return next();
    res.set('Cache-Control', 'no-cache').sendFile(index);
  });
}
