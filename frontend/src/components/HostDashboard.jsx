import React from 'react';
import { Cpu, HardDrive, Power, Server } from 'lucide-react';

export default function HostDashboard({ hosts, params, policy, isAdmin, onTogglePolicy, onWakeHost }) {
  const totalVcpu = hosts.reduce((s, h) => s + h.virtual_vcpu, 0);
  const usedVcpu = hosts.reduce((s, h) => s + h.used_vcpu, 0);
  const totalRam = hosts.reduce((s, h) => s + h.ram_gb, 0);
  const usedRam = hosts.reduce((s, h) => s + h.used_ram_gb, 0);

  return (
    <section style={{ marginBottom: 22 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Physical Host Pool ({hosts.length} Nodes)</h2>
          <p className="muted" style={{ margin: 0 }}>
            Cluster: {usedVcpu}/{totalVcpu} vCPU ({params?.cpuOvercommitRatio || 1.5}x overcommit) ·{' '}
            {usedRam}/{totalRam} GB RAM (no overcommit)
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="muted">Placement Policy:</span>
          {isAdmin ? (
            <select
              className="select"
              style={{ width: 'auto' }}
              value={policy}
              onChange={(e) => onTogglePolicy(e.target.value)}
              aria-label="Placement Policy"
            >
              <option value="Best-Fit">Best-Fit (Default)</option>
              <option value="First-Fit">First-Fit</option>
            </select>
          ) : (
            <span className="badge badge-info">{policy}</span>
          )}
        </div>
      </div>

      <div className="grid-4">
        {hosts.map((h) => {
          const vcpuPct = Math.round((h.used_vcpu / h.virtual_vcpu) * 100);
          const ramPct = Math.round((h.used_ram_gb / h.ram_gb) * 100);
          const isOff = h.status === 'powered_off';

          return (
            <div
              key={h.id}
              className="card"
              style={{ opacity: isOff ? 0.65 : 1, position: 'relative' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Server size={17} color="#38bdf8" />
                  <strong>{h.name}</strong>
                  <span className="muted" style={{ fontSize: '0.75rem' }}>({h.id})</span>
                </div>
                <span className={`badge badge-${h.status}`}>
                  {isOff ? 'Powered Off' : 'Online'}
                </span>
              </div>

              <div className="muted" style={{ fontSize: '0.78rem', marginBottom: 10 }}>
                Physical: {h.physical_cores} cores · {h.ram_gb} GB RAM | Virtual: {h.virtual_vcpu} vCPU
              </div>

              <div className="stat-row">
                <span>
                  <Cpu size={13} /> vCPU Used / Free
                </span>
                <strong>
                  {h.used_vcpu} / {h.free_vcpu} free ({h.virtual_vcpu})
                </strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${vcpuPct}%`,
                    background: vcpuPct > 85 ? 'var(--rose)' : vcpuPct > 60 ? 'var(--amber)' : 'var(--emerald)',
                  }}
                />
              </div>

              <div className="stat-row">
                <span>
                  <HardDrive size={13} /> RAM Used / Free
                </span>
                <strong>
                  {h.used_ram_gb} / {h.free_ram_gb} GB free ({h.ram_gb} GB)
                </strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${ramPct}%`,
                    background: ramPct > 85 ? 'var(--rose)' : ramPct > 60 ? 'var(--amber)' : 'var(--sky)',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  {h.running_vms} running · {h.stopped_vms} stopped
                </span>
                {isAdmin && isOff && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onWakeHost(h.id)}
                  >
                    <Power size={13} /> Wake
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
