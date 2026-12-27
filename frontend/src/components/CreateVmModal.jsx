import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';

export default function CreateVmModal({ osCatalogue, tenants, currentUser, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState(
    currentUser.role === 'admin' ? tenants[0]?.tenant_id || 'cs-lab-a' : currentUser.tenantId
  );
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(osCatalogue[0]?.id || 'ubuntu-24.04');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReasoning, setAiReasoning] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleAiSize() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const rec = await apiFetch('/api/ai/recommend', {
        method: 'POST',
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      setName(rec.name);
      setVcpu(rec.vcpu);
      setRamGb(rec.ram_gb);
      setOsImage(rec.os_image);
      setAiReasoning(`${rec.reasoning} [${rec.source}]`);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/vms', {
        method: 'POST',
        body: JSON.stringify({
          name,
          tenant: tenantId,
          vcpu: Number(vcpu),
          ram_gb: Number(ramGb),
          os_image: osImage,
        }),
      });
      onCreated(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Provision New Virtual Machine</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* Optional AI Bonus */}
        <div
          style={{
            background: 'rgba(99, 102, 241, 0.1)',
            border: '1px solid rgba(99, 102, 241, 0.35)',
            borderRadius: 10,
            padding: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 600, marginBottom: 6 }}>
            <Sparkles size={14} color="#a5b4fc" /> AI Sizer (Optional Bonus)
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleAiSize}
              disabled={aiLoading || !aiPrompt.trim()}
            >
              {aiLoading ? '...' : 'Size'}
            </button>
          </div>
          {aiReasoning && (
            <div className="muted" style={{ marginTop: 6, fontSize: '0.78rem', color: '#c7d2fe' }}>
              {aiReasoning}
            </div>
          )}
        </div>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div>
            <label className="muted" htmlFor="vm-name">VM Name</label>
            <input
              id="vm-name"
              className="input"
              placeholder="e.g. python-lab-02"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          {currentUser.role === 'admin' && (
            <div>
              <label className="muted" htmlFor="vm-tenant">Tenant</label>
              <select
                id="vm-tenant"
                className="select"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
              >
                {tenants.map((t) => (
                  <option key={t.tenant_id} value={t.tenant_id}>
                    {t.tenant_id} ({t.display_name})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="muted" htmlFor="vm-vcpu">vCPU (max 24/host)</label>
              <input
                id="vm-vcpu"
                type="number"
                min={1}
                max={48}
                className="input"
                value={vcpu}
                onChange={(e) => setVcpu(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="muted" htmlFor="vm-ram">RAM GB (max 32/host)</label>
              <input
                id="vm-ram"
                type="number"
                min={1}
                max={64}
                className="input"
                value={ramGb}
                onChange={(e) => setRamGb(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className="muted" htmlFor="vm-os">OS Image</label>
            <select
              id="vm-os"
              className="select"
              value={osImage}
              onChange={(e) => setOsImage(e.target.value)}
            >
              {osCatalogue.map((os) => (
                <option key={os.id} value={os.id}>
                  {os.name} ({os.family} · min {os.minVcpu} vCPU / {os.minRamGb} GB)
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={submitting}>
              {submitting ? 'Provisioning...' : 'Launch VM'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
