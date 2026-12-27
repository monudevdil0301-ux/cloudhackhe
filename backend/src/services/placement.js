const SYSTEM_PARAMS = require('../config/systemParams');

/**
 * Pure placement algorithm: selects a host for a VM of (vcpu, ramGb)
 * using either 'Best-Fit' or 'First-Fit'.
 *
 * Expects each host object to have:
 *   { id, name, status, virtual_vcpu, ram_gb, used_vcpu, used_ram_gb }
 *
 * Returns:
 *   { host, wokeHost: boolean } on success
 *   { host: null, reason: string } on rejection
 */
function selectHost(hosts, vcpu, ramGb, policy = SYSTEM_PARAMS.defaultPlacementPolicy) {
  if (!Array.isArray(hosts) || hosts.length === 0) {
    return { host: null, reason: 'no physical hosts are registered' };
  }

  if (vcpu > SYSTEM_PARAMS.virtualVcpuPerHost) {
    return {
      host: null,
      reason: `no host has ${vcpu} free vCPU (max ${SYSTEM_PARAMS.virtualVcpuPerHost} vCPU per host)`,
    };
  }

  if (ramGb > SYSTEM_PARAMS.ramGbPerHost) {
    return {
      host: null,
      reason: `no host has ${ramGb} GB free RAM (max ${SYSTEM_PARAMS.ramGbPerHost} GB per host)`,
    };
  }

  const enriched = hosts.map((h) => ({
    ...h,
    free_vcpu: h.virtual_vcpu - h.used_vcpu,
    free_ram_gb: h.ram_gb - h.used_ram_gb,
  }));

  const pickByPolicy = (candidates) => {
    if (candidates.length === 0) return null;
    if (policy === 'First-Fit') {
      return [...candidates].sort((a, b) => a.id.localeCompare(b.id))[0];
    }
    // Default: Best-Fit (smallest normalized remaining free capacity)
    return [...candidates].sort((a, b) => {
      const remA =
        (a.free_vcpu - vcpu) / a.virtual_vcpu + (a.free_ram_gb - ramGb) / a.ram_gb;
      const remB =
        (b.free_vcpu - vcpu) / b.virtual_vcpu + (b.free_ram_gb - ramGb) / b.ram_gb;
      if (Math.abs(remA - remB) > 1e-9) return remA - remB;
      return a.id.localeCompare(b.id);
    })[0];
  };

  // 1. Try already-online hosts first
  const onlineFitting = enriched.filter(
    (h) => h.status === 'online' && h.free_vcpu >= vcpu && h.free_ram_gb >= ramGb
  );
  const chosenOnline = pickByPolicy(onlineFitting);
  if (chosenOnline) {
    return { host: chosenOnline, wokeHost: false };
  }

  // 2. If no online host fits, check if a powered_off host can be woken up
  const offlineFitting = enriched.filter(
    (h) => h.status === 'powered_off' && h.free_vcpu >= vcpu && h.free_ram_gb >= ramGb
  );
  const chosenOffline = pickByPolicy(offlineFitting);
  if (chosenOffline) {
    return { host: chosenOffline, wokeHost: true };
  }

  // 3. No host fits — produce an exact, diagnostic reason
  const anyHasVcpu = enriched.some((h) => h.free_vcpu >= vcpu);
  const anyHasRam = enriched.some((h) => h.free_ram_gb >= ramGb);

  if (!anyHasRam && !anyHasVcpu) {
    return {
      host: null,
      reason: `no host has ${vcpu} free vCPU or ${ramGb} GB free RAM`,
    };
  }
  if (!anyHasRam) {
    return {
      host: null,
      reason: `no host has ${ramGb} GB free RAM`,
    };
  }
  if (!anyHasVcpu) {
    return {
      host: null,
      reason: `no host has ${vcpu} free vCPU`,
    };
  }

  return {
    host: null,
    reason: `no single host has both ${vcpu} free vCPU and ${ramGb} GB free RAM`,
  };
}

module.exports = { selectHost };
