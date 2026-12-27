const SYSTEM_PARAMS = require('../config/systemParams');

const START_EVENTS = new Set(['CREATED_RUNNING', 'STARTED', 'AUTOSCALED']);
const STOP_EVENTS = new Set(['STOPPED', 'TERMINATED']);

/**
 * Computes a tenant's bill strictly from the VM lifecycle event log,
 * summing the duration of every Running period [start, stop] (never time since creation).
 *
 * @param {Array} vms - Array of VM rows for the tenant
 * @param {Array} events - Array of vm_events rows for the tenant (ordered ASC by created_at, id)
 * @param {Date} now - Evaluation timestamp (defaults to current time)
 */
function computeTenantBill(vms, events, now = new Date()) {
  const eventsByVm = new Map();
  for (const ev of events) {
    if (!eventsByVm.has(ev.vm_id)) {
      eventsByVm.set(ev.vm_id, []);
    }
    eventsByVm.get(ev.vm_id).push(ev);
  }

  let totalRunningHours = 0;
  let totalCpuCost = 0;
  let totalRamCost = 0;

  const vmBills = vms.map((vm) => {
    const vmEvents = (eventsByVm.get(vm.id) || []).slice().sort((a, b) => {
      const diff = new Date(a.created_at) - new Date(b.created_at);
      return diff !== 0 ? diff : (a.id || 0) - (b.id || 0);
    });

    const periods = [];
    let activeStart = null;

    for (const ev of vmEvents) {
      const ts = new Date(ev.created_at);
      if (START_EVENTS.has(ev.event_type)) {
        if (!activeStart) {
          activeStart = ts;
        }
      } else if (STOP_EVENTS.has(ev.event_type)) {
        if (activeStart) {
          periods.push({
            start: activeStart.toISOString(),
            end: ts.toISOString(),
            is_live: false,
            hours: Math.max(0, (ts.getTime() - activeStart.getTime()) / 3600000),
          });
          activeStart = null;
        }
      }
    }

    // If still running, close the live period at `now`
    if (activeStart) {
      periods.push({
        start: activeStart.toISOString(),
        end: now.toISOString(),
        is_live: true,
        hours: Math.max(0, (now.getTime() - activeStart.getTime()) / 3600000),
      });
    }

    const vmHours = periods.reduce((sum, p) => sum + p.hours, 0);
    const cpuCost = vmHours * vm.vcpu * SYSTEM_PARAMS.billingRatePerVcpuHour;
    const ramCost = vmHours * vm.ram_gb * SYSTEM_PARAMS.billingRatePerGbRamHour;
    const vmTotal = cpuCost + ramCost;

    totalRunningHours += vmHours;
    totalCpuCost += cpuCost;
    totalRamCost += ramCost;

    return {
      vm_id: vm.id,
      vm_name: vm.name,
      status: vm.status,
      vcpu: vm.vcpu,
      ram_gb: vm.ram_gb,
      os_image: vm.os_image,
      running_hours: Number(vmHours.toFixed(4)),
      cpu_cost_inr: Number(cpuCost.toFixed(2)),
      ram_cost_inr: Number(ramCost.toFixed(2)),
      total_cost_inr: Number(vmTotal.toFixed(2)),
      periods: periods.map((p) => ({
        ...p,
        hours: Number(p.hours.toFixed(4)),
      })),
    };
  });

  const totalCost = totalCpuCost + totalRamCost;

  return {
    rates: {
      vcpu_per_hour_inr: SYSTEM_PARAMS.billingRatePerVcpuHour,
      ram_gb_per_hour_inr: SYSTEM_PARAMS.billingRatePerGbRamHour,
    },
    generated_at: now.toISOString(),
    total_running_hours: Number(totalRunningHours.toFixed(4)),
    total_cpu_cost_inr: Number(totalCpuCost.toFixed(2)),
    total_ram_cost_inr: Number(totalRamCost.toFixed(2)),
    total_cost_inr: Number(totalCost.toFixed(2)),
    vms: vmBills,
  };
}

module.exports = { computeTenantBill };
