import express from 'express';
import cors from 'cors';
import lotsRouter from './routes/lots.js';
import packetsRouter from './routes/packets.js';
import stagesRouter from './routes/stages.js';
import workersRouter from './routes/workers.js';
import handoversRouter from './routes/handovers.js';
import suppliersRouter from './routes/suppliers.js';
import dashboardRouter from './routes/dashboard.js';
import auditRouter from './routes/audit.js';
import authRouter from './routes/auth.js';
import usersRouter from './routes/users.js';
import assignmentsRouter from './routes/assignments.js';
import { authenticate, policy } from './auth.js';
import { RuleError } from './movements.js';

const app = express();
// Behind Render's proxy, trust one hop so Express sees HTTPS correctly.
app.set('trust proxy', 1);
// Local development uses the Vite address. On a host, set CORS_ORIGIN to the frontend address.
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json());

// Public: health check and login.
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);

// Everything below needs a login. The policy decides what managers may not do.
app.use('/api', authenticate, policy);
app.use('/api/lots', lotsRouter);
app.use('/api/packets', packetsRouter);
app.use('/api/stages', stagesRouter);
app.use('/api/workers', workersRouter);
app.use('/api/handovers', handoversRouter);
app.use('/api/suppliers', suppliersRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/audit', auditRouter);
app.use('/api/users', usersRouter);
app.use('/api/assignments', assignmentsRouter);

// Business-rule failures (wrong state, wrong PIN, loss alert) return their own status and message.
// Anything else is a server error.
app.use((err, _req, res, _next) => {
  if (err instanceof RuleError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));

export default app;
