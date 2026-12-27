const express = require('express');
const { getPool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { computeTenantBill } = require('../services/billing');

const router = express.Router();

router.get('/:id/bill', requireAuth, async (req, res) => {
  const tenantId = req.params.id;
  if (req.user.role !== 'admin' && req.user.tenantId !== tenantId) {
    return res.status(403).json({ error: 'Access denied: cannot view another tenant bill' });
  }

  try {
    const pool = getPool();
    const [{ rows: vms }, { rows: events }] = await Promise.all([
      pool.query('SELECT * FROM vms WHERE tenant_id = $1 ORDER BY created_at DESC', [tenantId]),
      pool.query(
        'SELECT * FROM vm_events WHERE tenant_id = $1 ORDER BY created_at ASC, id ASC',
        [tenantId]
      ),
    ]);

    const bill = computeTenantBill(vms, events, new Date());
    return res.json({ tenant_id: tenantId, ...bill });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
