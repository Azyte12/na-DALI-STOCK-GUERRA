/*
    MIT License
    
    Copyright (c) 2025 Christian I. Cabrera || XianFire Framework
    Mindoro State University - Philippines

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.
    */

import express from 'express';
import path from 'path';
import session from 'express-session';
import flash from 'connect-flash';
import router from './routes/index.js';
import fs from 'fs';
import hbs from 'hbs';
import './config/env.js';
import { DatabaseSessionStore } from './services/sessionStore.js';
import api from './routes/api.js';
import integration from './routes/integration.js';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api/integration/v1', integration);
app.use(express.static(path.join(process.cwd(), 'public')));

app.use(
  session({
    name: 'dalistock.sid',
    secret:
      process.env.SESSION_SECRET ||
      (process.env.NODE_ENV === 'production'
        ? (() => {
            throw new Error('SESSION_SECRET is required in production.');
          })()
        : 'dalistock-local-development-change-before-deploy'),
    store: new DatabaseSessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE
        ? process.env.COOKIE_SECURE === 'true'
        : process.env.NODE_ENV === 'production',
      maxAge: 8 * 60 * 60 * 1000,
    },
  }),
);
app.use(flash());

app.engine('xian', async (filePath, options, callback) => {
  try {
    const originalPartialsDir = hbs.partialsDir;
    hbs.partialsDir = path.join(__dirname, 'views');

    const result = await new Promise((resolve, reject) => {
      hbs.__express(filePath, options, (err, html) => {
        if (err) return reject(err);
        resolve(html);
      });
    });

    hbs.partialsDir = originalPartialsDir;
    callback(null, result);
  } catch (err) {
    callback(err);
  }
});
app.use((req, res, next) => {
  res.locals.success_msg = req.flash('success_msg');
  res.locals.error_msg = req.flash('error_msg');
  next();
});

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'xian');
const partialsDir = path.join(__dirname, 'views/partials');
fs.readdir(partialsDir, (err, files) => {
  if (err) {
    console.error('❌ Could not read partials directory:', err);
    return;
  }

  files
    .filter((file) => file.endsWith('.xian'))
    .forEach((file) => {
      const partialName = file.replace('.xian', '');
      const fullPath = path.join(partialsDir, file);

      fs.readFile(fullPath, 'utf8', (err, content) => {
        if (err) {
          console.error(`❌ Failed to read partial: ${file}`, err);
          return;
        }
        hbs.registerPartial(partialName, content);
      });
    });
});

app.use('/api', api);
app.use('/', router);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const databaseError =
    error.name?.includes('Connection') ||
    ['ECONNREFUSED', 'ER_NO_SUCH_TABLE', 'ER_BAD_DB_ERROR'].includes(error.original?.code);
  const duplicate = error.name === 'SequelizeUniqueConstraintError';
  const status = error.status || (duplicate ? 409 : databaseError ? 503 : 500);
  const message = error.status
    ? error.message
    : duplicate
      ? 'That record already exists. Refresh and try again.'
      : databaseError
        ? 'Database unavailable. Start MySQL and run npm run migrate.'
        : 'Unable to save this change. Please try again.';
  console.error('Request failed:', error.name, error.original?.code || error.status || '');
  if (req.originalUrl.startsWith('/api/integration/v1')) {
    return res.status(status).json({
      error: {
        code:
          status === 400 ? 'INVALID_JSON' : status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR',
        message:
          status === 400
            ? 'Send a valid JSON request body.'
            : status === 413
              ? 'Request body is too large.'
              : 'The request could not be completed.',
      },
    });
  }
  if (req.originalUrl.startsWith('/api')) return res.status(status).json({ error: message });
  res.status(status).render('error', { title: 'DALIStock', message });
});

export default app;

// Start the HTTP server; resolves once the server is listening.
// Exported so the Electron main process can control startup itself.
export const startServer = (port = PORT) => {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      console.log(`🔥 XianFire running at http://localhost:${port}`);
      resolve(server);
    });
    server.on('error', reject);
  });
};

// Auto-start only when executed directly (node index.js).
// When imported by electron/main.js, Electron manages the server lifecycle.
const isDirectRun =
  (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) ||
  (process.env.pm_exec_path && import.meta.url === pathToFileURL(process.env.pm_exec_path).href);

if (isDirectRun && !process.env.XIAN_ELECTRON) {
  startServer();
}
