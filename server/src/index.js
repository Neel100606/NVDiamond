import express from 'express';
import cors from 'cors';
import lotsRouter from './routes/lots.js';
import packetsRouter from './routes/packets.js';

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/lots', lotsRouter);
app.use('/api/packets', packetsRouter);

// Last-resort error handler: keeps the server alive and returns JSON.
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));

export default app;
