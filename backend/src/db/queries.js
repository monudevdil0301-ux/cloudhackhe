const { getPool } = require('../db/pool');
const SYSTEM_PARAMS = require('../config/systemParams');

async function getHostsWithUsage(client = getPool()) {
  const { rows } = await client.query(`
    SELECT
      h.id,
      h.name,
      h.physical_cores,
      h.ram_gb,
      h.virtual_vcpu,
      h.status,
      COALESCE(SUM(CASE WHEN v.status = 'Running' THEN v.vcpu ELSE 0 END), 0)::int AS used_vcpu,
      COALESCE(SUM(CASE WHEN v.status = 'Running' THEN v.ram_gb ELSE 0 END), 0)::int AS used_ram_gb,
      COUNT(CASE WHEN v.status = 'Running' THEN 1 END)::int AS running_vms,
      COUNT(CASE WHEN v.status = 'Stopped' THEN 1 END)::int AS stopped_vms
    FROM hosts h
    LEFT JOIN vms v ON v.host_id = h.id
    GROUP BY h.id, h.name, h.physical_cores, h.ram_gb, h.virtual_vcpu, h.status
    ORDER BY h.id ASC
  `);

  return rows.map((h) => ({
    ...h,
    free_vcpu: h.virtual_vcpu - h.used_vcpu,
    free_ram_gb: h.ram_gb - h.used_ram_gb,
  }));
}

async function getPlacementPolicy(client = getPool()) {
  const { rows } = await client.query(
    `SELECT value FROM system_settings WHERE key = 'placement_policy'`
  );
  return rows[0]?.value || SYSTEM_PARAMS.defaultPlacementPolicy;
}

module.exports = { getHostsWithUsage, getPlacementPolicy };
