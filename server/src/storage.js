import './config.js';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const uploadDirectory = resolve(process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads/', import.meta.url)));
