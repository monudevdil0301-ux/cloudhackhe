import React, { useEffect, useState } from 'react';
import { Receipt, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api';

export default function BillingPanel({ currentUser, tenants }) {
  const [selectedTenant, setSelectedTenant] = useState(
    currentUser.role === 'admin' ? tenants[0]?.tenant_id || 'cs-lab-a' : currentUser.tenantId
  );
  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadBill(tId) {
    if (!tId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/api/tenants/${encodeURIComponent(tId)}/bill`);
      setBill(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBill(selectedTenant);
  }, [selectedTenant]);

  return (
    <div className="card">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Receipt size={18} color="#10b981" /> Event-Log Metered Billing
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Calculated strictly from Running periods in the event log (₹3/vCPU-hr + ₹0.50/GB-hr)
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {currentUser.role === 'admin' ? (
            <select
              className="select"
              style={{ width: 'auto' }}
              value={selectedTenant}
              onChange={(e) => setSelectedTenant(e.target.value)}
            >
              {tenants.map((t) => (
                <option key={t.tenant_id} value={t.tenant_id}>
                  {t.tenant_id}
                </option>
              ))}
            </select>
          ) : (
            <span className="badge badge-info">Tenant: {selectedTenant}</span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadBill(selectedTenant)}
            disabled={loading}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {bill && (
        <>
          <div className="grid-4" style={{ marginBottom: 18 }}>
            <div className="card" style={{ background: 'var(--surface-2)' }}>
              <div className="muted">Total Running Hours</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{bill.total_running_hours} hrs</div>
            </div>
            <div className="card" style={{ background: 'var(--surface-2)' }}>
              <div className="muted">vCPU Charge (₹3/hr)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>₹{bill.total_cpu_cost_inr.toFixed(2)}</div>
            </div>
            <div className="card" style={{ background: 'var(--surface-2)' }}>
              <div className="muted">RAM Charge (₹0.50/GB-hr)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>₹{bill.total_ram_cost_inr.toFixed(2)}</div>
            </div>
            <div className="card" style={{ background: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(16, 185, 129, 0.4)' }}>
              <div className="muted">Total Bill Due</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#6ee7b7' }}>
                ₹{bill.total_cost_inr.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>VM</th>
                  <th>Spec</th>
                  <th>Status</th>
                  <th>Running Periods (Event Log)</th>
                  <th>Total Hours</th>
                  <th>Cost (₹)</th>
                </tr>
              </thead>
              <tbody>
                {bill.vms.map((v) => (
                  <tr key={v.vm_id}>
                    <td>
                      <strong>{v.vm_name}</strong>
                      <div className="muted" style={{ fontSize: '0.74rem' }}>{v.vm_id}</div>
                    </td>
                    <td>{v.vcpu} vCPU · {v.ram_gb} GB</td>
                    <td>
                      <span className={`badge badge-${v.status.toLowerCase()}`}>{v.status}</span>
                    </td>
                    <td>
                      {v.periods.length === 0 ? (
                        <span className="muted">No running periods</span>
                      ) : (
                        <div style={{ display: 'grid', gap: 4 }}>
                          {v.periods.map((p, idx) => (
                            <div key={idx} style={{ fontSize: '0.78rem' }}>
                              {new Date(p.start).toLocaleTimeString()} →{' '}
                              {p.is_live ? (
                                <span style={{ color: '#6ee7b7' }}>Now (live)</span>
                              ) : (
                                new Date(p.end).toLocaleTimeString()
                              )}{' '}
                              <span className="muted">({p.hours}h)</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>{v.running_hours}h</td>
                    <td><strong>₹{v.total_cost_inr.toFixed(2)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
