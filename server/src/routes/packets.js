import { Router } from 'express';
import { pool } from '../db.js';
import { barcodeSvg, isValidPacketCode } from '../barcode.js';

const router = Router();

// List packets. ?unlabeled=1 shows packets whose label was never printed.
router.get('/', async (req, res) => {
  const where = req.query.unlabeled === '1' ? 'WHERE p.label_printed_at IS NULL' : '';
  const { rows } = await pool.query(`
    SELECT p.*, l.supplier
    FROM packets p
    JOIN lots l ON l.id = p.lot_id
    ${where}
    ORDER BY p.id DESC
    LIMIT 500
  `);
  res.json(rows);
});

// Look up a packet by its barcode value (what the scanner sends).
router.get('/by-code/:code', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) {
    return res.status(400).json({ error: 'not a valid packet code (check digit failed)' });
  }
  const { rows } = await pool.query(
    `SELECT p.*, l.supplier FROM packets p JOIN lots l ON l.id = p.lot_id WHERE p.code = $1`,
    [code],
  );
  if (!rows[0]) return res.status(404).json({ error: 'packet not found' });
  res.json(rows[0]);
});

// Barcode image for one packet, as SVG. Used on the print page.
router.get('/by-code/:code/label.svg', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).send('invalid code');
  res.type('image/svg+xml').send(barcodeSvg(code));
});

// Record that a label was printed (so unlabeled packets can be found later).
router.post('/by-code/:code/label-printed', async (req, res) => {
  const code = req.params.code.toUpperCase();
  const { rowCount } = await pool.query(
    'UPDATE packets SET label_printed_at = COALESCE(label_printed_at, now()) WHERE code = $1',
    [code],
  );
  if (rowCount === 0) return res.status(404).json({ error: 'packet not found' });
  res.json({ ok: true });
});

export default router;
