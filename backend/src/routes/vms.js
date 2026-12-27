const express = require('express');
const crypto = require('crypto');
const SYSTEM_PARAMS = require('../config/systemParams');
const { getPool } = require('../db/pool');
const { recordUtilizationSnapshots } = require('../db/initDb');
const { getHostsWithUsage, getPlacementPolicy } = require('../db/queries');
const { selectHost } = require('../services/placement');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const pool = getPool();
    if (req.user.role === 'admin') {
      const { rows } = await pool.query(
        'SELECT * FROM vms ORDER BY created_at DESC'
      );
      return res.json({ vms: rows });
    }
    const { rows } = await pool.query(
      'SELECT * FROM vms WHERE tenant_id = $1 ORDER BY created_at DESC',
      [req.user.tenantId]
    );
    return res.json({ vms: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { name, tenant, tenant_id, vcpu, ram_gb, os_image } = req.body || {};
  const targetTenant =
    req.user.role === 'admin'
      ? String(tenant || tenant_id || '').trim()
      : req.user.tenantId;

  const vmName = String(name || '').trim();
  const reqVcpu = Number(vcpu);
  const reqRam = Number(ram_gb);
  const osEntry = SYSTEM_PARAMS.osCatalogue.find((o) => o.id === os_image);

  if (!vmName) {
    return res.status(400).json({ error: 'VM name is required' });
  }
  if (!targetTenant) {
    return res.status(400).json({ error: 'Tenant is required' });
  }
  if (!Number.isInteger(reqVcpu) || reqVcpu < 1) {
    return res.status(400).json({ error: 'vCPU must be a positive integer' });
  }
  if (!Number.isInteger(reqRam) || reqRam < 1) {
    return res.status(400).json({ error: 'RAM (GB) must be a positive integer' });
  }
  if (!osEntry) {
    return res.status(400).json({ error: 'Invalid OS image selected from catalogue' });
  }
  if (reqVcpu < osEntry.minVcpu || reqRam < osEntry.minRamGb) {
    return res.status(400).json({
      error: `${osEntry.name} requires at least ${osEntry.minVcpu} vCPU and ${osEntry.minRamGb} GB RAM`,
    });
  }

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const hosts = await getHostsWithUsage(client);
    const policy = await getPlacementPolicy(client);

    const placement = selectHost(hosts, reqVcpu, reqRam, policy);
    if (!placement.host) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: placement.reason });
    }

    if (placement.wokeHost) {
      await client.query(`UPDATE hosts SET status = 'online' WHERE id = $1`, [
        placement.host.id,
      ]);
    }

    const vmId = `vm-${crypto.randomUUID().slice(0, 8)}`;
    const { rows } = await client.query(
      `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Running', 25)
       RETURNING *`,
      [vmId, vmName, targetTenant, placement.host.id, reqVcpu, reqRam, osEntry.id]
    );

    await client.query(
      `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
       VALUES ($1, $2, 'CREATED_RUNNING', NULL, $3, $4, $5)`,
      [
        vmId,
        targetTenant,
        placement.host.id,
        req.user.username,
        `Placed via ${policy} (${reqVcpu} vCPU, ${reqRam} GB RAM, ${osEntry.name})${
          placement.wokeHost ? ' [Auto-woke host]' : ''
        }`,
      ]
    );

    await recordUtilizationSnapshots(client);
    await client.query('COMMIT');
    return res.status(201).json({ vm: rows[0], placed_by: policy });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/:id', async (req, res) => {
  const vmId = req.params.id;
  const { action, target_host_id, cpu_load_pct } = req.body || {};

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const { rows: vmRows } = await client.query('SELECT * FROM vms WHERE id = $1 FOR UPDATE', [
      vmId,
    ]);
    const vm = vmRows[0];
    if (!vm) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'VM not found' });
    }

    if (req.user.role !== 'admin' && vm.tenant_id !== req.user.tenantId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Access denied: VM belongs to another tenant' });
    }

    if (action === 'set_load') {
      const load = Math.max(0, Math.min(100, Math.round(Number(cpu_load_pct) || 0)));
      const { rows: updated } = await client.query(
        `UPDATE vms SET cpu_load_pct = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [load, vmId]
      );
      await client.query('COMMIT');
      return res.json({ vm: updated[0] });
    }

    if (action === 'stop') {
      if (vm.status !== 'Running') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Cannot stop a VM in ${vm.status} state` });
      }
      const { rows: updated } = await client.query(
        `UPDATE vms SET status = 'Stopped', cpu_load_pct = 0, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [vmId]
      );
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
         VALUES ($1, $2, 'STOPPED', $3, $3, $4, 'VM stopped; vCPU and RAM freed on host')`,
        [vmId, vm.tenant_id, vm.host_id, req.user.username]
      );
      await recordUtilizationSnapshots(client);
      await client.query('COMMIT');
      return res.json({ vm: updated[0] });
    }

    if (action === 'start') {
      if (vm.status !== 'Stopped') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Cannot start a VM in ${vm.status} state` });
      }

      const hosts = await getHostsWithUsage(client);
      const currentHost = hosts.find((h) => h.id === vm.host_id);
      let finalHostId = vm.host_id;
      let autoMigrated = false;

      const fitsOnCurrent =
        currentHost &&
        currentHost.status === 'online' &&
        currentHost.free_vcpu >= vm.vcpu &&
        currentHost.free_ram_gb >= vm.ram_gb;

      if (!fitsOnCurrent) {
        const policy = await getPlacementPolicy(client);
        const placement = selectHost(hosts, vm.vcpu, vm.ram_gb, policy);
        if (!placement.host) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            error: `Restart rejected: ${placement.reason}`,
          });
        }
        if (placement.wokeHost) {
          await client.query(`UPDATE hosts SET status = 'online' WHERE id = $1`, [
            placement.host.id,
          ]);
        }
        finalHostId = placement.host.id;
        autoMigrated = finalHostId !== vm.host_id;
      }

      const { rows: updated } = await client.query(
        `UPDATE vms SET status = 'Running', host_id = $1, cpu_load_pct = 25, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [finalHostId, vmId]
      );

      if (autoMigrated) {
        await client.query(
          `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
           VALUES ($1, $2, 'MIGRATED', $3, $4, $5, 'Auto-migrated on restart because original host was full or offline')`,
          [vmId, vm.tenant_id, vm.host_id, finalHostId, req.user.username]
        );
      }

      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
         VALUES ($1, $2, 'STARTED', $3, $3, $4, $5)`,
        [
          vmId,
          vm.tenant_id,
          finalHostId,
          req.user.username,
          autoMigrated ? `Restarted on ${finalHostId} after auto-migration` : 'VM restarted',
        ]
      );

      await recordUtilizationSnapshots(client);
      await client.query('COMMIT');
      return res.json({ vm: updated[0], auto_migrated: autoMigrated });
    }

    if (action === 'terminate') {
      if (vm.status === 'Terminated') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'VM is already Terminated' });
      }
      const { rows: updated } = await client.query(
        `UPDATE vms SET status = 'Terminated', cpu_load_pct = 0, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [vmId]
      );
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
         VALUES ($1, $2, 'TERMINATED', $3, NULL, $4, 'VM permanently terminated')`,
        [vmId, vm.tenant_id, vm.host_id, req.user.username]
      );
      await recordUtilizationSnapshots(client);
      await client.query('COMMIT');
      return res.json({ vm: updated[0] });
    }

    if (action === 'migrate') {
      if (req.user.role !== 'admin') {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'Only admins can perform live migration' });
      }
      if (vm.status !== 'Running') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Only Running VMs can be live-migrated' });
      }
      if (!target_host_id || target_host_id === vm.host_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Select a different target host for migration' });
      }

      const hosts = await getHostsWithUsage(client);
      const target = hosts.find((h) => h.id === target_host_id);
      if (!target) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: `Target host ${target_host_id} not found` });
      }
      if (target.status !== 'online') {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `Migration rejected: ${target.name} is powered off`,
        });
      }
      if (target.free_vcpu < vm.vcpu) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `Migration rejected: ${target.name} only has ${target.free_vcpu} free vCPU (needs ${vm.vcpu})`,
        });
      }
      if (target.free_ram_gb < vm.ram_gb) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `Migration rejected: ${target.name} only has ${target.free_ram_gb} GB free RAM (needs ${vm.ram_gb} GB)`,
        });
      }

      const { rows: updated } = await client.query(
        `UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [target_host_id, vmId]
      );
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details)
         VALUES ($1, $2, 'MIGRATED', $3, $4, $5, $6)`,
        [
          vmId,
          vm.tenant_id,
          vm.host_id,
          target_host_id,
          req.user.username,
          `Live migration from ${vm.host_id} to ${target_host_id}`,
        ]
      );
      await recordUtilizationSnapshots(client);
      await client.query('COMMIT');
      return res.json({ vm: updated[0] });
    }

    await client.query('ROLLBACK');
    return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
