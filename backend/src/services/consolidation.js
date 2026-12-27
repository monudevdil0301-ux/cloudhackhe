const SYSTEM_PARAMS = require('../config/systemParams');

/**
 * Plans VM consolidation across physical hosts using Best-Fit Decreasing.
 * Packs Running VMs onto the fewest hosts, marks empty hosts as powered_off,
 * and computes estimated energy saved.
 *
 * @param {Array} hosts - All host rows { id, name, virtual_vcpu, ram_gb, status }
 * @param {Array} allVms - All VM rows (Running + Stopped)
 */
function planConsolidation(hosts, allVms) {
  const runningVms = allVms.filter((v) => v.status === 'Running');
  const stoppedVms = allVms.filter((v) => v.status === 'Stopped');

  // Sort hosts consistently: host-1, host-2, ...
  const sortedHosts = [...hosts].sort((a, b) => a.id.localeCompare(b.id));

  // Track simulated allocations on target hosts
  const bins = sortedHosts.map((h) => ({
    id: h.id,
    name: h.name,
    virtual_vcpu: h.virtual_vcpu,
    ram_gb: h.ram_gb,
    used_vcpu: 0,
    used_ram_gb: 0,
    assigned_vms: [],
  }));

  // Sort running VMs largest-first (Best-Fit Decreasing)
  const sortedRunning = [...runningVms].sort((a, b) => {
    const scoreA = a.ram_gb / SYSTEM_PARAMS.ramGbPerHost + a.vcpu / SYSTEM_PARAMS.virtualVcpuPerHost;
    const scoreB = b.ram_gb / SYSTEM_PARAMS.ramGbPerHost + b.vcpu / SYSTEM_PARAMS.virtualVcpuPerHost;
    return scoreB - scoreA;
  });

  const migrations = [];
  const finalHostMap = new Map();

  for (const vm of sortedRunning) {
    // Prefer already-used bins (to pack tightly onto fewer hosts) in order
    const usedBins = bins.filter(
      (b) =>
        b.assigned_vms.length > 0 &&
        b.virtual_vcpu - b.used_vcpu >= vm.vcpu &&
        b.ram_gb - b.used_ram_gb >= vm.ram_gb
    );

    let targetBin = null;
    if (usedBins.length > 0) {
      // Best-Fit among already-active bins
      usedBins.sort((a, b) => {
        const remA =
          (a.virtual_vcpu - a.used_vcpu - vm.vcpu) / a.virtual_vcpu +
          (a.ram_gb - a.used_ram_gb - vm.ram_gb) / a.ram_gb;
        const remB =
          (b.virtual_vcpu - b.used_vcpu - vm.vcpu) / b.virtual_vcpu +
          (b.ram_gb - b.used_ram_gb - vm.ram_gb) / b.ram_gb;
        return remA - remB;
      });
      targetBin = usedBins[0];
    } else {
      // Open the first empty bin that fits
      targetBin = bins.find(
        (b) =>
          b.virtual_vcpu - b.used_vcpu >= vm.vcpu && b.ram_gb - b.used_ram_gb >= vm.ram_gb
      );
    }

    if (targetBin) {
      targetBin.used_vcpu += vm.vcpu;
      targetBin.used_ram_gb += vm.ram_gb;
      targetBin.assigned_vms.push(vm.id);
      finalHostMap.set(vm.id, targetBin.id);

      if (targetBin.id !== vm.host_id) {
        migrations.push({
          vm_id: vm.id,
          vm_name: vm.name,
          tenant_id: vm.tenant_id,
          from_host_id: vm.host_id,
          to_host_id: targetBin.id,
        });
      }
    }
  }

  // Hosts with 0 running VMs and 0 stopped VMs? Note: if a host only has Stopped VMs,
  // we only power off hosts with 0 running VMs (or move nothing for stopped VMs,
  // and mark hosts with 0 running VMs as powered_off since stopped VMs use 0 CPU/RAM).
  const hostsToPowerOff = bins
    .filter((b) => b.assigned_vms.length === 0)
    .map((b) => b.id);

  const hostsToPowerOn = bins
    .filter((b) => b.assigned_vms.length > 0)
    .map((b) => b.id);

  const poweredOffCount = hostsToPowerOff.length;
  const wattsSaved = poweredOffCount * SYSTEM_PARAMS.hostIdlePowerWatts;
  const kwhPerDaySaved = Number(((wattsSaved * 24) / 1000).toFixed(2));
  const inrPerDaySaved = Number((kwhPerDaySaved * SYSTEM_PARAMS.electricityCostPerKwh).toFixed(2));

  return {
    migrations,
    hosts_to_power_off: hostsToPowerOff,
    hosts_to_power_on: hostsToPowerOn,
    stopped_vms_untouched: stoppedVms.length,
    energy_saved: {
      powered_off_hosts: poweredOffCount,
      watts_saved: wattsSaved,
      kwh_per_day_saved: kwhPerDaySaved,
      inr_per_day_saved: inrPerDaySaved,
    },
  };
}

module.exports = { planConsolidation };
