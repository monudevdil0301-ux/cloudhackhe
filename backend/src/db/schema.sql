-- NimbusLab PostgreSQL Schema (Neon / Supabase compatible)

CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  physical_cores INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  virtual_vcpu INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'powered_off'))
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'tenant')),
  tenant_id TEXT,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS autoscaling_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  os_image TEXT NOT NULL,
  vcpu INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  cpu_threshold_pct INTEGER NOT NULL DEFAULT 75,
  min_instances INTEGER NOT NULL DEFAULT 1,
  max_instances INTEGER NOT NULL DEFAULT 5,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  host_id TEXT NOT NULL REFERENCES hosts(id),
  vcpu INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  os_image TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Running', 'Stopped', 'Terminated')),
  cpu_load_pct INTEGER NOT NULL DEFAULT 25,
  asg_id TEXT REFERENCES autoscaling_groups(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vm_events (
  id SERIAL PRIMARY KEY,
  vm_id TEXT NOT NULL REFERENCES vms(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('CREATED_RUNNING', 'STARTED', 'STOPPED', 'TERMINATED', 'MIGRATED', 'AUTOSCALED')
  ),
  from_host_id TEXT,
  to_host_id TEXT,
  actor TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vm_events_vm_id ON vm_events(vm_id, created_at);
CREATE INDEX IF NOT EXISTS idx_vm_events_tenant_id ON vm_events(tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_vms_tenant_id ON vms(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vms_host_id ON vms(host_id);

CREATE TABLE IF NOT EXISTS host_utilization_snapshots (
  id SERIAL PRIMARY KEY,
  host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
  used_vcpu INTEGER NOT NULL,
  virtual_vcpu INTEGER NOT NULL,
  used_ram_gb INTEGER NOT NULL,
  total_ram_gb INTEGER NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_snapshots_recorded_at ON host_utilization_snapshots(recorded_at DESC);
