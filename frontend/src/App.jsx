import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, LogOut, Plus, Receipt, Server, Sparkles, History } from 'lucide-react';
import { apiFetch, getToken, setToken } from './api';
import LoginModal from './components/LoginModal';
import HostDashboard from './components/HostDashboard';
import VmTable from './components/VmTable';
import CreateVmModal from './components/CreateVmModal';
import BillingPanel from './components/BillingPanel';
import EventLog from './components/EventLog';
import BonusPanel from './components/BonusPanel';

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState('vms');

  const [hosts, setHosts] = useState([]);
  const [params, setParams] = useState(null);
  const [policy, setPolicy] = useState('Best-Fit');
  const [vms, setVms] = useState([]);
  const [events, setEvents] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [asgList, setAsgList] = useState([]);
  const [snapshots, setSnapshots] = useState([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [hostsData, vmsData, eventsData, tenantsData, asgData, utilData] = await Promise.all([
        apiFetch('/api/hosts'),
        apiFetch('/api/vms'),
        apiFetch('/api/events'),
        apiFetch('/api/auth/tenants'),
        apiFetch('/api/admin/asg'),
        apiFetch('/api/hosts/utilization?limit=80'),
      ]);
      setHosts(hostsData.hosts);
      setParams(hostsData.params);
      setPolicy(hostsData.policy);
      setVms(vmsData.vms);
      setEvents(eventsData.events);
      setTenants(tenantsData.tenants);
      setAsgList(asgData.groups);
      setSnapshots(utilData.snapshots);
    } catch (err) {
      setBannerError(err.message);
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    apiFetch('/api/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (user) {
      loadAll();
    }
  }, [user, loadAll]);

  function handleLogout() {
    setToken(null);
    setUser(null);
    setBannerError('');
    setBannerSuccess('');
  }

  async function handleTogglePolicy(newPolicy) {
    setBannerError('');
    try {
      await apiFetch('/api/admin/policy', {
        method: 'PATCH',
        body: JSON.stringify({ policy: newPolicy }),
      });
      setPolicy(newPolicy);
      setBannerSuccess(`Placement policy switched to ${newPolicy}.`);
    } catch (err) {
      setBannerError(err.message);
    }
  }

  async function handleWakeHost(hostId) {
    setBannerError('');
    try {
      await apiFetch(`/api/admin/hosts/${hostId}/power`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'online' }),
      });
      setBannerSuccess(`Host ${hostId} powered back online.`);
      await loadAll();
    } catch (err) {
      setBannerError(err.message);
    }
  }

  async function handleVmAction(vmId, action) {
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiFetch(`/api/vms/${vmId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      if (res.auto_migrated) {
        setBannerSuccess(`VM restarted and auto-migrated to ${res.vm.host_id} because original host was full.`);
      } else {
        setBannerSuccess(`VM action "${action}" completed.`);
      }
      await loadAll();
    } catch (err) {
      setBannerError(err.message);
    }
  }

  async function handleMigrate(vmId, targetHostId) {
    setBannerError('');
    setBannerSuccess('');
    try {
      await apiFetch(`/api/vms/${vmId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'migrate', target_host_id: targetHostId }),
      });
      setBannerSuccess(`Live-migrated VM to ${targetHostId}.`);
      await loadAll();
    } catch (err) {
      setBannerError(err.message);
    }
  }

  async function handleSetLoad(vmId, cpuLoadPct) {
    try {
      await apiFetch(`/api/vms/${vmId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'set_load', cpu_load_pct: cpuLoadPct }),
      });
      setVms((prev) =>
        prev.map((v) => (v.id === vmId ? { ...v, cpu_load_pct: cpuLoadPct } : v))
      );
    } catch (err) {
      setBannerError(err.message);
    }
  }

  if (!authChecked) {
    return <div className="container muted">Loading NimbusLab...</div>;
  }

  if (!user) {
    return <LoginModal onAuthenticated={(u) => setUser(u)} />;
  }

  const isAdmin = user.role === 'admin';

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-badge">
            <Cloud size={17} />
          </span>
          <div>
            <strong style={{ fontSize: '1.05rem' }}>NimbusLab</strong>
            <div className="muted" style={{ fontSize: '0.75rem' }}>
              ABES Mini IaaS · {isAdmin ? 'Admin Console' : `Tenant: ${user.tenantId}`}
            </div>
          </div>
        </div>

        <nav className="nav-tabs">
          <button
            type="button"
            className={`tab-btn ${tab === 'vms' ? 'active' : ''}`}
            onClick={() => setTab('vms')}
          >
            <Server size={15} /> VMs ({vms.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'billing' ? 'active' : ''}`}
            onClick={() => setTab('billing')}
          >
            <Receipt size={15} /> Billing
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'bonus' ? 'active' : ''}`}
            onClick={() => setTab('bonus')}
          >
            <Sparkles size={15} /> Consolidation & ASG
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'events' ? 'active' : ''}`}
            onClick={() => setTab('events')}
          >
            <History size={15} /> Event Log
          </button>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn" onClick={() => setShowCreateModal(true)}>
            <Plus size={16} /> Create VM
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleLogout}>
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      <main className="container">
        {bannerError && <div className="alert-error">{bannerError}</div>}
        {bannerSuccess && <div className="alert-success">{bannerSuccess}</div>}

        <HostDashboard
          hosts={hosts}
          params={params}
          policy={policy}
          isAdmin={isAdmin}
          onTogglePolicy={handleTogglePolicy}
          onWakeHost={handleWakeHost}
        />

        {tab === 'vms' && (
          <VmTable
            vms={vms}
            hosts={hosts}
            isAdmin={isAdmin}
            onAction={handleVmAction}
            onMigrate={handleMigrate}
            onSetLoad={handleSetLoad}
          />
        )}

        {tab === 'billing' && <BillingPanel currentUser={user} tenants={tenants} />}

        {tab === 'bonus' && (
          <BonusPanel
            isAdmin={isAdmin}
            hosts={hosts}
            asgList={asgList}
            snapshots={snapshots}
            osCatalogue={params?.osCatalogue || []}
            tenants={tenants}
            onRefresh={loadAll}
          />
        )}

        {tab === 'events' && <EventLog events={events} />}
      </main>

      {showCreateModal && (
        <CreateVmModal
          osCatalogue={params?.osCatalogue || []}
          tenants={tenants}
          currentUser={user}
          onClose={() => setShowCreateModal(false)}
          onCreated={async (res) => {
            setShowCreateModal(false);
            setBannerSuccess(`VM "${res.vm.name}" placed on ${res.vm.host_id} via ${res.placed_by}.`);
            await loadAll();
          }}
        />
      )}
    </>
  );
}
