const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const SYSTEM_PARAMS = require('../config/systemParams');
const { getPool } = require('./pool');

async function recordUtilizationSnapshots(client) {
  const { rows: hosts } = await client.query(`
    SELECT
      h.id AS host_id,
      h.virtual_vcpu,
      h.ram_gb AS total_ram_gb,
      COALESCE(SUM(CASE WHEN v.status = 'Running' THEN v.vcpu ELSE 0 END), 0)::int AS used_vcpu,
      COALESCE(SUM(CASE WHEN v.status = 'Running' THEN v.ram_gb ELSE 0 END), 0)::int AS used_ram_gb
    FROM hosts h
    LEFT JOIN vms v ON v.host_id = h.id
    GROUP BY h.id, h.virtual_vcpu, h.ram_gb
    ORDER BY h.id ASC
  `);

  for (const h of hosts) {
    await client.query(
      `INSERT INTO host_utilization_snapshots (host_id, used_vcpu, virtual_vcpu, used_ram_gb, total_ram_gb)
       VALUES ($1, $2, $3, $4, $5)`,
      [h.host_id, h.used_vcpu, h.virtual_vcpu, h.used_ram_gb, h.total_ram_gb]
    );
  }
}

async function initDb() {
  const pool = getPool();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const client = await pool.connect();
  try {
    await client.query(schemaSql);

    // Sync physical hosts from SYSTEM_PARAMS
    for (let i = 1; i <= SYSTEM_PARAMS.physicalHosts; i++) {
      const hostId = `host-${i}`;
      await client.query(
        `INSERT INTO hosts (id, name, physical_cores, ram_gb, virtual_vcpu, status)
         VALUES ($1, $2, $3, $4, $5, 'online')
         ON CONFLICT (id) DO UPDATE SET
           physical_cores = EXCLUDED.physical_cores,
           ram_gb = EXCLUDED.ram_gb,
           virtual_vcpu = EXCLUDED.virtual_vcpu`,
        [
          hostId,
          `ABES-Node-0${i}`,
          SYSTEM_PARAMS.physicalCoresPerHost,
          SYSTEM_PARAMS.ramGbPerHost,
          SYSTEM_PARAMS.virtualVcpuPerHost,
        ]
      );
    }

    // Ensure default placement policy exists
    await client.query(
      `INSERT INTO system_settings (key, value)
       VALUES ('placement_policy', $1)
       ON CONFLICT (key) DO NOTHING`,
      [SYSTEM_PARAMS.defaultPlacementPolicy]
    );

    // Seed demo users if none exist
    const { rows: userCountRows } = await client.query('SELECT COUNT(*)::int AS cnt FROM users');
    if (userCountRows[0].cnt === 0) {
      const adminHash = await bcrypt.hash('admin123', 10);
      const tenantHash = await bcrypt.hash('tenant123', 10);

      const seedUsers = [
        ['admin', adminHash, 'admin', null, 'ABES Cloud Admin'],
        ['cs-lab-a', tenantHash, 'tenant', 'cs-lab-a', 'CS Lab Batch A'],
        ['project-alpha', tenantHash, 'tenant', 'project-alpha', 'Project Group Alpha'],
        ['aiml-batch', tenantHash, 'tenant', 'aiml-batch', 'AIML 2nd Year Batch'],
      ];

      for (const [username, hash, role, tenantId, displayName] of seedUsers) {
        await client.query(
          `INSERT INTO users (username, password_hash, role, tenant_id, display_name)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (username) DO NOTHING`,
          [username, hash, role, tenantId, displayName]
        );
      }
    }

    // Seed initial sample VMs & ASG if database is completely fresh
    const { rows: vmCountRows } = await client.query('SELECT COUNT(*)::int AS cnt FROM vms');
    if (vmCountRows[0].cnt === 0) {
      await client.query(
        `INSERT INTO autoscaling_groups (id, name, tenant_id, os_image, vcpu, ram_gb, cpu_threshold_pct, min_instances, max_instances, enabled)
         VALUES ('asg-python-lab', 'python-lab-autoscale', 'cs-lab-a', 'ubuntu-24.04', 2, 4, 75, 1, 5, TRUE)
         ON CONFLICT (id) DO NOTHING`
      );

      const now = new Date();
      const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000);
      const oneHourAgo = new Date(now.getTime() - 1 * 3600 * 1000);

      const seedVms = [
        ['vm-seed-1', 'python-lab-01', 'cs-lab-a', 'host-1', 4, 8, 'ubuntu-24.04', 'Running', 42, 'asg-python-lab', twoHoursAgo],
        ['vm-seed-2', 'web-dev-node', 'project-alpha', 'host-1', 2, 4, 'debian-12', 'Running', 28, null, oneHourAgo],
        ['vm-seed-3', 'ml-notebook', 'aiml-batch', 'host-2', 8, 16, 'rocky-9', 'Running', 65, null, twoHoursAgo],
        ['vm-seed-4', 'db-sandbox', 'project-alpha', 'host-3', 4, 8, 'alpine-3.20', 'Stopped', 0, null, twoHoursAgo],
      ];

      for (const [id, name, tenant, hostId, vcpu, ram, os, status, load, asgId, createdAt] of seedVms) {
        await client.query(
          `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, asg_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
          [id, name, tenant, hostId, vcpu, ram, os, status, load, asgId, createdAt]
        );
      }

      // Seed lifecycle events matching the VMs
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor, details, created_at) VALUES
         ('vm-seed-1', 'cs-lab-a', 'CREATED_RUNNING', NULL, 'host-1', 'cs-lab-a', 'Initial provision (4 vCPU, 8 GB RAM)', $1),
         ('vm-seed-2', 'project-alpha', 'CREATED_RUNNING', NULL, 'host-1', 'project-alpha', 'Initial provision (2 vCPU, 4 GB RAM)', $2),
         ('vm-seed-3', 'aiml-batch', 'CREATED_RUNNING', NULL, 'host-2', 'aiml-batch', 'Initial provision (8 vCPU, 16 GB RAM)', $1),
         ('vm-seed-4', 'project-alpha', 'CREATED_RUNNING', NULL, 'host-3', 'project-alpha', 'Initial provision (4 vCPU, 8 GB RAM)', $1),
         ('vm-seed-4', 'project-alpha', 'STOPPED', 'host-3', 'host-3', 'project-alpha', 'Stopped by tenant; resources freed', $2)`,
        [twoHoursAgo, oneHourAgo]
      );

      await recordUtilizationSnapshots(client);
    }
  } finally {
    client.release();
  }
}

module.exports = { initDb, recordUtilizationSnapshots };
