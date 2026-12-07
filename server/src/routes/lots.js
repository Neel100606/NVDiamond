import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { buildPacketCode } from '../barcode.js';
import { audit } from '../audit.js';

const router = Router();

// Register an incoming rough lot (kapan).
router.post('/', async (req, res) => {
  const { supplier_id, purchase_date, total_carats, piece_count, notes } = req.body ?? {};

  const { rows: sup } = await pool.query('SELECT name FROM suppliers WHERE id = $1', [Number(supplier_id)]);
  if (!sup[0]) {
    return res.status(400).json({ error: 'pick a supplier (add one under Suppliers first)' });
  }
  const supplier = sup[0].name;
  if (!(Number(total_carats) > 0)) {
    return res.status(400).json({ error: 'total_carats must be greater than 0' });
  }
  if (!Number.isInteger(Number(piece_count)) || Number(piece_count) <= 0) {
    return res.status(400).json({ error: 'piece_count must be a whole number greater than 0' });
  }

  const { rows } = await pool.query(
    `INSERT INTO lots (supplier, supplier_id, purchase_date, total_carats, piece_count, notes)
     VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6)
     RETURNING *`,
    [supplier, Number(supplier_id), purchase_date ?? null, total_carats, piece_count, notes ?? null],
  );
  await audit(null, { action: 'lot.create', entity: 'lot', entityId: rows[0].id, details: { supplier, total_carats, piece_count } });
  res.status(201).json(rows[0]);
});

// List lots with how many carats have already been split into packets.
router.get('/', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT l.id, l.supplier, l.supplier_id, l.purchase_date, l.total_carats, l.piece_count, l.notes, l.created_at,
           COALESCE(SUM(p.carats), 0) AS allocated_carats,
           COUNT(p.id)                AS packet_count
    FROM lots l
    LEFT JOIN packets p ON p.lot_id = l.id
    GROUP BY l.id
    ORDER BY l.created_at DESC
  `);
  res.json(rows);
});

// Create packets inside a lot. Each packet gets its own unique barcode.
// Body: { packets: [{ kind: 'single'|'mix', pieces, carats, quantity }] }
router.post('/:id/packets', async (req, res) => {
  const lotId = Number(req.params.id);
  const specs = req.body?.packets;

  if (!Array.isArray(specs) || specs.length === 0) {
    return res.status(400).json({ error: 'packets must be a non-empty array' });
  }
  for (const s of specs) {
    if (!['single', 'mix'].includes(s.kind)) {
      return res.status(400).json({ error: 'kind must be "single" or "mix"' });
    }
    if (!(Number(s.carats) >= 0) || !Number.isInteger(Number(s.pieces)) || Number(s.pieces) <= 0) {
      return res.status(400).json({ error: 'each packet needs carats >= 0 and pieces > 0' });
    }
    if (!Number.isInteger(Number(s.quantity ?? 1)) || Number(s.quantity ?? 1) <= 0) {
      return res.status(400).json({ error: 'quantity must be a whole number greater than 0' });
    }
  }

  const created = await withTransaction(async (client) => {
    const lot = (await client.query('SELECT * FROM lots WHERE id = $1 FOR UPDATE', [lotId])).rows[0];
    if (!lot) return { notFound: true };

    // Do not allow more carats than the lot contains.
    const allocated = Number(
      (await client.query('SELECT COALESCE(SUM(carats), 0) AS total FROM packets WHERE lot_id = $1', [lotId])).rows[0].total,
    );
    const requested = specs.reduce((sum, s) => sum + Number(s.carats) * Number(s.quantity ?? 1), 0);
    if (allocated + requested > Number(lot.total_carats) + 0.0005) {
      return { overAllocated: true, remaining: Number(lot.total_carats) - allocated };
    }

    const out = [];
    for (const s of specs) {
      for (let i = 0; i < Number(s.quantity ?? 1); i++) {
        const { rows: seqRows } = await client.query("SELECT nextval('packet_code_seq') AS seq");
        const code = buildPacketCode(Number(seqRows[0].seq));
        const { rows } = await client.query(
          `INSERT INTO packets (code, lot_id, kind, pieces, carats)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, code, lot_id, kind, pieces, carats, status, created_at`,
          [code, lotId, s.kind, s.pieces, s.carats],
        );
        out.push(rows[0]);
      }
    }
    await audit(client, {
      action: 'packet.create',
      entity: 'lot',
      entityId: lotId,
      details: { codes: out.map((p) => p.code) },
    });
    return { packets: out };
  });

  if (created.notFound) return res.status(404).json({ error: 'lot not found' });
  if (created.overAllocated) {
    return res.status(409).json({
      error: 'requested carats exceed what is left in this lot',
      remaining_carats: created.remaining,
    });
  }
  res.status(201).json(created.packets);
});

export default router;
