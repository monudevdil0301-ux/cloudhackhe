const express = require('express');
const crypto = require('crypto');
const SYSTEM_PARAMS = require('../config/systemParams');
const { getPool } = require('../db/pool');
const { recordUtilizationSnapshots } = require('../db/initDb');
const { getHostsWithUsage, getPlacementPolicy } = require('../db/queries');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { planConsolidation } = require('../services/consolidation');
const { selectHost } = require('../services/placement');
const { recommendVmFromPrompt } = require('../services/aiSizer');

const router = express.Router();

router.use(requireAuth);

// Event log (tenant-isolated for tenants, full for admin)
router.get('/events', async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
    const pool = getPool();
    if (req.user.role === 'admin') {
      const { rows } = await pool.query(
        `SELECT e.*, v.name AS vm_name
         FROM vm_events e
         LEFT JOIN vms v ON v.id = e.vm_id
         ORDER BY e.created_at DESC, e.id DESC
         LIMIT $1`,
        [limit]
      );
      return res.json({ events: rows });
    }
    const { rows } = await pool.query(
      `SELECT e.*, v.name AS vm_name
       FROM vm_events e
       LEFT JOIN vms v ON v.id = e.vm_id
       WHERE e.tenant_id = $1
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT $2`,
      [req.user.tenantId, limit]
    );
    return res.json({ events: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Switch placement policy (Admin only)
router.patch('/admin/policy', requireAdmin, async (req, res) => {
  const { policy } = req.body || {};
  if (!SYSTEM_PARAMS.supportedPlacementPolicies.includes(policy)) {
    return res.status(400).json({
      error: `Policy must be one of: ${SYSTEM_PARAMS.supportedPlacementPolicies.join(', ')}`,
    });
  }
  try {
    await getPool().query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('placement_policy', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [policy]
    );
    return res.json({ policy });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Bonus 1: Consolidation (pack VMs onto fewer hosts, power off empty hosts, compute energy saved)
router.post('/admin/consolidate', requireAdmin, async (req, res) => {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const hosts = await getHostsWithUsage(client);
    const { rows: allVms } = await client.query('SELECT * FROM vms');

    const plan = planConsolidation(hosts, allVms);

    for (const mig of plan.migrations) {
      await client.query(
        `UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2`,
        [mig.to_host_id, mig.vm_id]
      );
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
         VALUES ($1, $2, 'MIGRATED', $3, $4, $5, 'Consolidation bin-packing migration')`,
        [mig.vm_id, mig.tenant_id, mig.from_host_id, mig.to_host_id, req.user.username]
      );
    }

    for (const hId of plan.hosts_to_power_on) {
      await client.query(`UPDATE hosts SET status = 'online' WHERE id = $1`, [hId]);
    }
    for (const hId of plan.hosts_to_power_off) {
      await client.query(`UPDATE hosts SET status = 'powered_off' WHERE id = $1`, [hId]);
    }

    await recordUtilizationSnapshots(client);
    await client.query('COMMIT');
    return res.json(plan);
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Power on a host manually (Admin)
router.patch('/admin/hosts/:id/power', requireAdmin, async (req, res) => {
  const { status } = req.body || {};
  if (!['online', 'powered_off'].includes(status)) {
    return res.status(400).json({ error: 'Status must be online or powered_off' });
  }
  try {
    const { rows } = await getPool().query(
      `UPDATE hosts SET status = $1 WHERE id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Host not found' });
    return res.json({ host: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Bonus 2: Auto-Scaling Groups
router.get('/admin/asg', async (req, res) => {
  try {
    const pool = getPool();
    const { rows: groups } =
      req.user.role === 'admin'
        ? await pool.query('SELECT * FROM autoscaling_groups ORDER BY created_at DESC')
        : await pool.query(
            'SELECT * FROM autoscaling_groups WHERE tenant_id = $1 ORDER BY created_at DESC',
            [req.user.tenantId]
          );

    const enriched = [];
    for (const g of groups) {
      const { rows: members } = await pool.query(
        `SELECT id, name, status, cpu_load_pct, host_id FROM vms WHERE asg_id = $1 AND status = 'Running'`,
        [g.id]
      );
      const avgCpu =
        members.length > 0
          ? Math.round(members.reduce((s, m) => s + m.cpu_load_pct, 0) / members.length)
          : 0;
      enriched.push({
        ...g,
        running_count: members.length,
        avg_cpu_pct: avgCpu,
        members,
      });
    }
    return res.json({ groups: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/admin/asg', requireAdmin, async (req, res) => {
  const { name, tenant_id, os_image, vcpu, ram_gb, cpu_threshold_pct, max_instances } =
    req.body || {};
  if (!name || !tenant_id || !os_image) {
    return res.status(400).json({ error: 'name, tenant_id, and os_image are required' });
  }
  try {
    const id = `asg-${crypto.randomUUID().slice(0, 6)}`;
    const { rows } = await getPool().query(
      `INSERT INTO autoscaling_groups (id, name, tenant_id, os_image, vcpu, ram_gb, cpu_threshold_pct, min_instances, max_instances)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8)
       RETURNING *`,
      [
        id,
        String(name).trim(),
        String(tenant_id).trim(),
        os_image,
        Number(vcpu) || 2,
        Number(ram_gb) || 4,
        Number(cpu_threshold_pct) || 75,
        Number(max_instances) || 5,
      ]
    );
    return res.status(201).json({ group: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/admin/asg/:id/evaluate', requireAdmin, async (req, res) => {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const { rows: grpRows } = await client.query(
      'SELECT * FROM autoscaling_groups WHERE id = $1',
      [req.params.id]
    );
    const group = grpRows[0];
    if (!group) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Auto-scaling group not found' });
    }

    const { rows: members } = await client.query(
      `SELECT * FROM vms WHERE asg_id = $1 AND status = 'Running'`,
      [group.id]
    );
    const avgCpu =
      members.length > 0
        ? Math.round(members.reduce((s, m) => s + m.cpu_load_pct, 0) / members.length)
        : 0;

    if (avgCpu <= group.cpu_threshold_pct) {
      await client.query('ROLLBACK');
      return res.json({
        scaled: false,
        avg_cpu_pct: avgCpu,
        threshold_pct: group.cpu_threshold_pct,
        message: `Average CPU (${avgCpu}%) is within threshold (${group.cpu_threshold_pct}%). No scale-out needed.`,
      });
    }

    if (members.length >= group.max_instances) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        scaled: false,
        error: `Average CPU (${avgCpu}%) exceeded ${group.cpu_threshold_pct}%, but ASG is already at max_instances (${group.max_instances}).`,
      });
    }

    const hosts = await getHostsWithUsage(client);
    const policy = await getPlacementPolicy(client);
    const placement = selectHost(hosts, group.vcpu, group.ram_gb, policy);
    if (!placement.host) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        scaled: false,
        error: `Auto-scale triggered (avg CPU ${avgCpu}% > ${group.cpu_threshold_pct}%), but placement failed: ${placement.reason}`,
      });
    }

    if (placement.wokeHost) {
      await client.query(`UPDATE hosts SET status = 'online' WHERE id = $1`, [
        placement.host.id,
      ]);
    }

    const vmId = `vm-${crypto.randomUUID().slice(0, 8)}`;
    const vmName = `${group.name}-${members.length + 1}`;
    const { rows: newVmRows } = await client.query(
      `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, asg_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Running', 30, $8)
       RETURNING *`,
      [
        vmId,
        vmName,
        group.tenant_id,
        placement.host.id,
        group.vcpu,
        group.ram_gb,
        group.os_image,
        group.id,
      ]
    );

    await client.query(
      `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
       VALUES ($1, $2, 'AUTOSCALED', NULL, $3, 'autoscaler', $4)`,
      [
        vmId,
        group.tenant_id,
        placement.host.id,
        `ASG ${group.name} scaled out: avg CPU ${avgCpu}% > ${group.cpu_threshold_pct}%`,
      ]
    );

    await recordUtilizationSnapshots(client);
    await client.query('COMMIT');
    return res.status(201).json({
      scaled: true,
      avg_cpu_pct: avgCpu,
      threshold_pct: group.cpu_threshold_pct,
      vm: newVmRows[0],
      message: `Scaled out! Provisioned ${vmName} on ${placement.host.id}.`,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Optional AI Bonus: Plain-English VM sizer
router.post('/ai/recommend', async (req, res) => {
  try {
    const { prompt } = req.body || {};
    const recommendation = await recommendVmFromPrompt(prompt);
    return res.json(recommendation);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

module.exports = router;
