import React, { useState } from 'react';
import { ArrowRightLeft, Play, Square, Trash2 } from 'lucide-react';

export default function VmTable({ vms, hosts, isAdmin, onAction, onMigrate, onSetLoad }) {
  const [migrateTargets, setMigrateTargets] = useState({});

  if (vms.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 36 }}>
        <p className="muted">No virtual machines provisioned yet. Click "Create VM" to launch one.</p>
      </div>
    );
  }

  return (
    <div className="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>VM Name</th>
            <th>Tenant</th>
            <th>Host</th>
            <th>Spec</th>
            <th>OS Image</th>
            <th>Status</th>
            <th>Sim CPU %</th>
            <th>Lifecycle & Migration</th>
          </tr>
        </thead>
        <tbody>
          {vms.map((vm) => {
            const otherHosts = hosts.filter((h) => h.id !== vm.host_id);
            const selectedTarget =
              migrateTargets[vm.id] || (otherHosts[0] ? otherHosts[0].id : '');

            return (
              <tr key={vm.id}>
                <td>
                  <strong>{vm.name}</strong>
                  <div className="muted" style={{ fontSize: '0.74rem' }}>{vm.id}</div>
                </td>
                <td>
                  <span className="badge badge-info">{vm.tenant_id}</span>
                </td>
                <td>{vm.host_id}</td>
                <td>
                  {vm.vcpu} vCPU · {vm.ram_gb} GB
                </td>
                <td>{vm.os_image}</td>
                <td>
                  <span className={`badge badge-${vm.status.toLowerCase()}`}>
                    {vm.status}
                  </span>
                </td>
                <td style={{ minWidth: 120 }}>
                  {vm.status === 'Running' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={vm.cpu_load_pct}
                        onChange={(e) => onSetLoad(vm.id, Number(e.target.value))}
                        style={{ width: 68 }}
                        title="Adjust simulated CPU load for Auto-Scaling Group"
                      />
                      <span style={{ fontSize: '0.78rem' }}>{vm.cpu_load_pct}%</span>
                    </div>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {vm.status === 'Stopped' && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        onClick={() => onAction(vm.id, 'start')}
                      >
                        <Play size={12} /> Start
                      </button>
                    )}
                    {vm.status === 'Running' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onAction(vm.id, 'stop')}
                      >
                        <Square size={12} /> Stop
                      </button>
                    )}
                    {vm.status !== 'Terminated' && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => onAction(vm.id, 'terminate')}
                      >
                        <Trash2 size={12} /> Terminate
                      </button>
                    )}

                    {isAdmin && vm.status === 'Running' && otherHosts.length > 0 && (
                      <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginLeft: 4 }}>
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '4px 6px', fontSize: '0.78rem' }}
                          value={selectedTarget}
                          onChange={(e) =>
                            setMigrateTargets((prev) => ({ ...prev, [vm.id]: e.target.value }))
                          }
                          aria-label={`Target host for ${vm.name}`}
                        >
                          {otherHosts.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.id} ({h.free_vcpu}c/{h.free_ram_gb}G)
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onMigrate(vm.id, selectedTarget)}
                          title="Live migrate VM to selected host"
                        >
                          <ArrowRightLeft size={12} /> Migrate
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
