import React, { useState } from 'react';
import { Activity, Layers, Zap } from 'lucide-react';
import { apiFetch } from '../api';

function heatColor(pct) {
  if (pct <= 0) return '#151e38';
  if (pct < 35) return '#065f46';
  if (pct < 65) return '#10b981';
  if (pct < 85) return '#d97706';
  return '#e11d48';
}

export default function BonusPanel({
  isAdmin,
  hosts,
  asgList,
  snapshots,
  osCatalogue,
  tenants,
  onRefresh,
}) {
  const [consolidationResult, setConsolidationResult] = useState(null);
  const [asgMsg, setAsgMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Create ASG form state
  const [asgName, setAsgName] = useState('web-lab-asg');
  const [asgTenant, setAsgTenant] = useState(tenants[0]?.tenant_id || 'cs-lab-a');
  const [asgOs, setAsgOs] = useState(osCatalogue[0]?.id || 'ubuntu-24.04');
  const [asgVcpu, setAsgVcpu] = useState(2);
  const [asgRam, setAsgRam] = useState(4);
  const [asgThreshold, setAsgThreshold] = useState(75);
  const [asgMax, setAsgMax] = useState(5);

  async function handleConsolidate() {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/admin/consolidate', { method: 'POST' });
      setConsolidationResult(res);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleEvaluateAsg(id) {
    setBusy(true);
    setError('');
    setAsgMsg('');
    try {
      const res = await apiFetch(`/api/admin/asg/${id}/evaluate`, { method: 'POST' });
      setAsgMsg(res.message);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAsg(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/admin/asg', {
        method: 'POST',
        body: JSON.stringify({
          name: asgName,
          tenant_id: asgTenant,
          os_image: asgOs,
          vcpu: Number(asgVcpu),
          ram_gb: Number(asgRam),
          cpu_threshold_pct: Number(asgThreshold),
          max_instances: Number(asgMax),
        }),
      });
      setAsgMsg(`Created Auto-Scaling Group "${asgName}".`);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Group snapshots by host_id for heatmap
  const snapshotsByHost = new Map();
  for (const h of hosts) {
    snapshotsByHost.set(h.id, []);
  }
  for (const s of snapshots) {
    if (snapshotsByHost.has(s.host_id)) {
      snapshotsByHost.get(s.host_id).push(s);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && <div className="alert-error">{error}</div>}
      {asgMsg && <div className="alert-success">{asgMsg}</div>}

      <div className="grid-2">
        {/* Bonus 1: Consolidation */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Zap size={18} color="#f59e0b" /> Server Consolidation
            </h3>
            {isAdmin && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleConsolidate}
                disabled={busy}
              >
                Consolidate VMs
              </button>
            )}
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Packs Running VMs onto fewer physical hosts via Best-Fit Decreasing, powers off empty hosts, and calculates energy saved.
          </p>

          {!isAdmin && (
            <div className="muted">Sign in as Admin to trigger cluster-wide VM consolidation.</div>
          )}

          {consolidationResult && (
            <div
              style={{
                background: 'var(--surface-2)',
                borderRadius: 10,
                padding: 12,
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ fontWeight: 700, color: '#6ee7b7', marginBottom: 6 }}>
                Energy Saved: {consolidationResult.energy_saved.watts_saved} W (
                {consolidationResult.energy_saved.kwh_per_day_saved} kWh/day · ₹
                {consolidationResult.energy_saved.inr_per_day_saved}/day)
              </div>
              <div className="muted">
                Powered off hosts: {consolidationResult.hosts_to_power_off.join(', ') || 'None'}
              </div>
              <div className="muted">
                Migrations executed: {consolidationResult.migrations.length}
              </div>
            </div>
          )}
        </div>

        {/* Bonus 2: Auto-Scaling Groups */}
        <div className="card">
          <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={18} color="#38bdf8" /> Auto-Scaling Groups
          </h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Adjust VM "Sim CPU %" in the VMs tab above 75%, then evaluate to auto-provision a new VM from the group template.
          </p>

          {asgList.map((g) => (
            <div
              key={g.id}
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 12,
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{g.name}</strong>{' '}
                  <span className="badge badge-info">{g.tenant_id}</span>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleEvaluateAsg(g.id)}
                    disabled={busy}
                  >
                    Evaluate & Scale
                  </button>
                )}
              </div>
              <div className="muted" style={{ marginTop: 6, fontSize: '0.8rem' }}>
                Template: {g.vcpu} vCPU, {g.ram_gb} GB, {g.os_image} · Running: {g.running_count}/
                {g.max_instances} · Avg CPU:{' '}
                <strong style={{ color: g.avg_cpu_pct > g.cpu_threshold_pct ? '#fda4af' : '#6ee7b7' }}>
                  {g.avg_cpu_pct}%
                </strong>{' '}
                (Threshold: {g.cpu_threshold_pct}%)
              </div>
            </div>
          ))}

          {isAdmin && (
            <form onSubmit={handleCreateAsg} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 10 }}>
              <input
                className="input"
                value={asgName}
                onChange={(e) => setAsgName(e.target.value)}
                placeholder="ASG Name"
                required
              />
              <select className="select" value={asgTenant} onChange={(e) => setAsgTenant(e.target.value)}>
                {tenants.map((t) => (
                  <option key={t.tenant_id} value={t.tenant_id}>{t.tenant_id}</option>
                ))}
              </select>
              <select className="select" value={asgOs} onChange={(e) => setAsgOs(e.target.value)}>
                {osCatalogue.map((o) => (
                  <option key={o.id} value={o.id}>{o.id}</option>
                ))}
              </select>
              <input
                type="number"
                className="input"
                min={1}
                value={asgVcpu}
                onChange={(e) => setAsgVcpu(e.target.value)}
                title="vCPU"
              />
              <input
                type="number"
                className="input"
                min={1}
                value={asgRam}
                onChange={(e) => setAsgRam(e.target.value)}
                title="RAM GB"
              />
              <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>
                + Add ASG
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Bonus 3: Host Utilisation Heatmap */}
      <div className="card">
        <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={18} color="#10b981" /> Host Utilisation Heatmap Over Time
        </h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Each cell shows peak utilization (max of vCPU % and RAM %) recorded across cluster events.
        </p>

        <div className="heatmap-grid">
          {hosts.map((h) => {
            const cells = snapshotsByHost.get(h.id) || [];
            return (
              <div key={h.id} className="heatmap-row">
                <div className="heatmap-label">{h.name}</div>
                {cells.length === 0 ? (
                  <span className="muted" style={{ fontSize: '0.78rem' }}>No snapshots yet</span>
                ) : (
                  cells.map((c) => {
                    const vPct = Math.round((c.used_vcpu / c.virtual_vcpu) * 100);
                    const rPct = Math.round((c.used_ram_gb / c.total_ram_gb) * 100);
                    const peak = Math.max(vPct, rPct);
                    return (
                      <div
                        key={c.id}
                        className="heatmap-cell"
                        style={{ background: heatColor(peak) }}
                        title={`${h.id} @ ${new Date(c.recorded_at).toLocaleTimeString()}: ${c.used_vcpu}/${c.virtual_vcpu} vCPU (${vPct}%), ${c.used_ram_gb}/${c.total_ram_gb} GB (${rPct}%)`}
                      />
                    );
                  })
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 14, marginTop: 12, fontSize: '0.76rem', color: 'var(--muted)' }}>
          <span>Legend:</span>
          <span>■ 0% Idle</span>
          <span style={{ color: '#10b981' }}>■ 1–64% Healthy</span>
          <span style={{ color: '#f59e0b' }}>■ 65–84% High</span>
          <span style={{ color: '#f43f5e' }}>■ 85–100% Critical</span>
        </div>
      </div>
    </div>
  );
}
