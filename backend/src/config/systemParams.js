/**
 * NimbusLab System Parameters (Page 1 of Problem Statement)
 * All core simulation constants live in this single config file so they are
 * easy to locate, audit, and modify (e.g. during live viva).
 */

const SYSTEM_PARAMS = {
  // Physical infrastructure
  physicalHosts: 4,
  physicalCoresPerHost: 16,
  ramGbPerHost: 32,

  // Overcommit ratios
  cpuOvercommitRatio: 1.5, // 16 * 1.5 = 24 vCPU per host
  ramOvercommitRatio: 1.0, // RAM is never overcommitted (32 GB per host)

  get virtualVcpuPerHost() {
    return Math.floor(this.physicalCoresPerHost * this.cpuOvercommitRatio);
  },

  // Placement policy
  defaultPlacementPolicy: 'Best-Fit', // 'Best-Fit' | 'First-Fit'
  supportedPlacementPolicies: ['Best-Fit', 'First-Fit'],

  // Billing rates (INR)
  billingRatePerVcpuHour: 3.0, // ₹3 per vCPU-hour
  billingRatePerGbRamHour: 0.5, // ₹0.50 per GB-hour of RAM

  // Host power model (for consolidation energy-saved bonus)
  hostIdlePowerWatts: 150, // Watts saved per powered-off empty host
  electricityCostPerKwh: 8.0, // ₹8 per kWh (campus rate)

  // OS Image Catalogue (at least 4 required)
  osCatalogue: [
    {
      id: 'ubuntu-24.04',
      name: 'Ubuntu 24.04 LTS',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'General-purpose lab & Python/Node development image',
    },
    {
      id: 'debian-12',
      name: 'Debian 12 Bookworm',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Lightweight stable Linux server for web & DB labs',
    },
    {
      id: 'rocky-9',
      name: 'Rocky Linux 9',
      family: 'Linux',
      minVcpu: 2,
      minRamGb: 2,
      description: 'Enterprise RHEL-compatible image for systems & cloud labs',
    },
    {
      id: 'alpine-3.20',
      name: 'Alpine Linux 3.20',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Minimal container-friendly Linux (5 MB base)',
    },
    {
      id: 'windows-server-2022',
      name: 'Windows Server 2022',
      family: 'Windows',
      minVcpu: 2,
      minRamGb: 4,
      description: 'GUI desktop & .NET / SQL Server lab environment',
    },
  ],
};

module.exports = SYSTEM_PARAMS;
