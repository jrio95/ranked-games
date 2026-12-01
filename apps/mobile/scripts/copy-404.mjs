// Static hosts such as Vercel answer unknown paths with 404.html and a 404 status.
// Expo exports that page as +not-found.html, so publish a copy under the expected name.
import { copyFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
copyFileSync(new URL('+not-found.html', dist), new URL('404.html', dist));
