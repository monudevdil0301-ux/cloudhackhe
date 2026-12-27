const express = require('express');
const SYSTEM_PARAMS = require('../config/systemParams');
const { getPool } = require('../db/pool');
const { getHostsWithUsage, getPlacementPolicy } = require('../db/queries');

const router = express.Router();

router.get('/', async (_req, res) => {
  try {
    const [hosts, policy] = await Promise.all([getHostsWithUsage(), getPlacementPolicy()]);
    return res.json({
      policy,
      params: {
        physicalHosts: SYSTEM_PARAMS.physicalHosts,
        physicalCoresPerHost: SYSTEM_PARAMS.physicalCoresPerHost,
        ramGbPerHost: SYSTEM_PARAMS.ramGbPerHost,
        cpuOvercommitRatio: SYSTEM_PARAMS.cpuOvercommitRatio,
        virtualVcpuPerHost: SYSTEM_PARAMS.virtualVcpuPerHost,
        billingRatePerVcpuHour: SYSTEM_PARAMS.billingRatePerVcpuHour,
        billingRatePerGbRamHour: SYSTEM_PARAMS.billingRatePerGbRamHour,
        osCatalogue: SYSTEM_PARAMS.osCatalogue,
      },
      hosts,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/utilization', async (req, res) => {
  try {
    const limit = Math.min(120, Math.max(12, Number(req.query.limit) || 48));
    const { rows } = await getPool().query(
      `SELECT id, host_id, used_vcpu, virtual_vcpu, used_ram_gb, total_ram_gb, recorded_at
       FROM host_utilization_snapshots
       ORDER BY recorded_at DESC, id DESC
       LIMIT $1`,
      [limit]
    );
    return res.json({ snapshots: rows.reverse() });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
