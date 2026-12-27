const test = require('node:test');
const assert = require('node:assert/strict');
const SYSTEM_PARAMS = require('../src/config/systemParams');
const { selectHost } = require('../src/services/placement');
const { computeTenantBill } = require('../src/services/billing');
const { planConsolidation } = require('../src/services/consolidation');
const { deterministicNlpSizer } = require('../src/services/aiSizer');

function makeHosts(overrides = []) {
  const base = [
    { id: 'host-1', name: 'ABES-Node-01', status: 'online', virtual_vcpu: 24, ram_gb: 32, used_vcpu: 0, used_ram_gb: 0 },
    { id: 'host-2', name: 'ABES-Node-02', status: 'online', virtual_vcpu: 24, ram_gb: 32, used_vcpu: 0, used_ram_gb: 0 },
    { id: 'host-3', name: 'ABES-Node-03', status: 'online', virtual_vcpu: 24, ram_gb: 32, used_vcpu: 0, used_ram_gb: 0 },
    { id: 'host-4', name: 'ABES-Node-04', status: 'online', virtual_vcpu: 24, ram_gb: 32, used_vcpu: 0, used_ram_gb: 0 },
  ];
  for (const ov of overrides) {
    const idx = base.findIndex((h) => h.id === ov.id);
    if (idx !== -1) Object.assign(base[idx], ov);
  }
  return base;
}

test('System parameters match Page 1 specification', () => {
  assert.equal(SYSTEM_PARAMS.physicalHosts, 4);
  assert.equal(SYSTEM_PARAMS.physicalCoresPerHost, 16);
  assert.equal(SYSTEM_PARAMS.ramGbPerHost, 32);
  assert.equal(SYSTEM_PARAMS.cpuOvercommitRatio, 1.5);
  assert.equal(SYSTEM_PARAMS.virtualVcpuPerHost, 24);
  assert.equal(SYSTEM_PARAMS.defaultPlacementPolicy, 'Best-Fit');
  assert.equal(SYSTEM_PARAMS.billingRatePerVcpuHour, 3.0);
  assert.equal(SYSTEM_PARAMS.billingRatePerGbRamHour, 0.5);
  assert.ok(SYSTEM_PARAMS.osCatalogue.length >= 4);
});

test('Best-Fit picks tightest fitting host; First-Fit picks lowest host ID', () => {
  const hosts = makeHosts([
    { id: 'host-1', used_vcpu: 4, used_ram_gb: 8 },   // 20 vCPU, 24 GB free
    { id: 'host-2', used_vcpu: 18, used_ram_gb: 24 }, // 6 vCPU, 8 GB free (tightest!)
  ]);

  const best = selectHost(hosts, 4, 8, 'Best-Fit');
  assert.equal(best.host.id, 'host-2');

  const first = selectHost(hosts, 4, 8, 'First-Fit');
  assert.equal(first.host.id, 'host-1');
});

test('Placement rejects with exact reason when no host has enough RAM or vCPU', () => {
  const hosts = makeHosts([
    { id: 'host-1', used_vcpu: 12, used_ram_gb: 24 }, // 8 GB free
    { id: 'host-2', used_vcpu: 12, used_ram_gb: 24 }, // 8 GB free
    { id: 'host-3', used_vcpu: 12, used_ram_gb: 24 }, // 8 GB free
    { id: 'host-4', used_vcpu: 12, used_ram_gb: 24 }, // 8 GB free
  ]);

  const resRam = selectHost(hosts, 2, 12, 'Best-Fit');
  assert.equal(resRam.host, null);
  assert.equal(resRam.reason, 'no host has 12 GB free RAM');

  const resCpu = selectHost(hosts, 16, 4, 'Best-Fit');
  assert.equal(resCpu.host, null);
  assert.equal(resCpu.reason, 'no host has 16 free vCPU');
});

test('Billing computes strictly from Running intervals in event log, never time since creation', () => {
  const t0 = new Date('2026-12-25T10:00:00Z');
  const t1 = new Date('2026-12-25T12:00:00Z'); // 2h running
  const t2 = new Date('2026-12-25T15:00:00Z'); // 3h stopped (must NOT be billed!)
  const t3 = new Date('2026-12-25T16:00:00Z'); // 1h running

  const vms = [
    { id: 'vm-1', name: 'lab-1', vcpu: 4, ram_gb: 8, os_image: 'ubuntu-24.04', status: 'Running', created_at: t0 },
  ];
  const events = [
    { id: 1, vm_id: 'vm-1', event_type: 'CREATED_RUNNING', created_at: t0 },
    { id: 2, vm_id: 'vm-1', event_type: 'STOPPED', created_at: t1 },
    { id: 3, vm_id: 'vm-1', event_type: 'STARTED', created_at: t2 },
  ];

  const bill = computeTenantBill(vms, events, t3);
  // Total running = 2h + 1h = 3h (not 6h since creation!)
  // Cost = 3 * (4 * 3 + 8 * 0.5) = 3 * (12 + 4) = ₹48.00
  assert.equal(bill.total_running_hours, 3);
  assert.equal(bill.total_cpu_cost_inr, 36);
  assert.equal(bill.total_ram_cost_inr, 12);
  assert.equal(bill.total_cost_inr, 48);
  assert.equal(bill.vms[0].periods.length, 2);
});

test('Consolidation packs spread VMs onto fewer hosts and calculates energy saved', () => {
  const hosts = makeHosts();
  const vms = [
    { id: 'vm-1', name: 'a', tenant_id: 't1', host_id: 'host-1', vcpu: 4, ram_gb: 8, status: 'Running' },
    { id: 'vm-2', name: 'b', tenant_id: 't1', host_id: 'host-2', vcpu: 4, ram_gb: 8, status: 'Running' },
    { id: 'vm-3', name: 'c', tenant_id: 't1', host_id: 'host-3', vcpu: 4, ram_gb: 8, status: 'Running' },
    { id: 'vm-4', name: 'd', tenant_id: 't1', host_id: 'host-4', vcpu: 4, ram_gb: 8, status: 'Running' },
  ];

  const plan = planConsolidation(hosts, vms);
  // 4 VMs of (4 vCPU, 8 GB) fit onto 1 host (24 vCPU, 32 GB) -> 3 hosts powered off!
  assert.equal(plan.hosts_to_power_on.length, 1);
  assert.equal(plan.hosts_to_power_off.length, 3);
  assert.equal(plan.energy_saved.powered_off_hosts, 3);
  assert.equal(plan.energy_saved.watts_saved, 450);
});

test('AI sizer fallback produces valid VM sizing from plain English', () => {
  const rec = deterministicNlpSizer('a Linux machine for a Python lab of 40 students');
  assert.ok(rec.vcpu >= 8);
  assert.ok(rec.ram_gb >= 16);
  assert.equal(rec.os_image, 'ubuntu-24.04');
});
