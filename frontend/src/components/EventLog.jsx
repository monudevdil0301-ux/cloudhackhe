import React from 'react';
import { History } from 'lucide-react';

export default function EventLog({ events }) {
  return (
    <div className="card">
      <h3 style={{ margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <History size={18} color="#38bdf8" /> Lifecycle & Migration Event Log
      </h3>

      {events.length === 0 ? (
        <p className="muted">No events recorded yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Event</th>
                <th>VM</th>
                <th>Tenant</th>
                <th>From → To</th>
                <th>Actor</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                    {new Date(ev.created_at).toLocaleString()}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        ev.event_type === 'TERMINATED'
                          ? 'badge-terminated'
                          : ev.event_type === 'STOPPED'
                          ? 'badge-stopped'
                          : ev.event_type === 'MIGRATED' || ev.event_type === 'AUTOSCALED'
                          ? 'badge-info'
                          : 'badge-running'
                      }`}
                    >
                      {ev.event_type}
                    </span>
                  </td>
                  <td>{ev.vm_name || ev.vm_id}</td>
                  <td>{ev.tenant_id}</td>
                  <td>
                    {ev.from_host_id || '—'} → {ev.to_host_id || '—'}
                  </td>
                  <td>{ev.actor}</td>
                  <td className="muted" style={{ fontSize: '0.8rem' }}>{ev.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
