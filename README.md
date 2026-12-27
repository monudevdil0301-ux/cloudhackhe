# NimbusLab — Mini IaaS Console

## 1. Project Overview
- **Project Name:** NimbusLab
- **Name:** `Naveen Kumar Tiwari`
- **University Roll Number:** `2500321530124`
- **Problem Chosen:** Problem 1 · NimbusLab (A mini IaaS console)
- **Summary:** A stateless multi-tenant mini IaaS console simulating VM placement, lifecycle, live migration, and billing.

---

## 2. System Parameters
All system parameters from Page 1 are centralized in a single configuration file: [`backend/src/config/systemParams.js`](backend/src/config/systemParams.js).

| Parameter | Value | Config Key |
|---|---|---|
| Physical hosts | `4` | `physicalHosts` |
| Each host | `16` physical cores and `32` GB RAM | `physicalCoresPerHost`, `ramGbPerHost` |
| CPU overcommit | `1.5` (`24` vCPU per host); RAM never overcommitted | `cpuOvercommitRatio`, `ramOvercommitRatio` |
| Default placement | `Best-Fit` (Admin can switch to `First-Fit`) | `defaultPlacementPolicy` |
| Billing rate | `₹3` per vCPU-hour and `₹0.50` per GB-hour of RAM | `billingRatePerVcpuHour`, `billingRatePerGbRamHour` |
| OS catalogue | 5 images (Ubuntu 24.04, Debian 12, Rocky 9, Alpine 3.20, Windows Server 2022) | `osCatalogue` |

---

## 3. Technical Architecture

![NimbusLab Architecture](docs/architecture.svg)

| Layer | Technology & Platform | Service Model | Why this model & platform |
|---|---|---|---|
| **Frontend (UI)** | React 19 + Vite SPA on **Vercel Hobby** | **PaaS** (Managed Static/Edge Hosting) | Zero-config Git deployments, global CDN, and automatic HTTPS without managing web servers. |
| **Backend (API)** | Node.js (Express) REST API on **Render Free** | **PaaS** (Platform as a Service) | Runs the stateless Express server from GitHub with managed TLS, env vars, and zero OS patching. |
| **Database** | PostgreSQL on **Neon Free** (or **Supabase Free**) | **DBaaS / SaaS** | Persistent cloud PostgreSQL that survives Render restarts/redeploys; stores hosts, VMs, users, and the event log. |
| **Optional AI Sizer** | Hugging Face Inference API (with local NLP fallback) | **SaaS** (Managed AI API) | Converts plain-English lab requests into VM specs without provisioning GPU infrastructure. |
| **Object Storage** | Not needed | — | All state is relational data in PostgreSQL. |

---

## 4. Proof of Zero Cost
- **Vercel Hobby (Free Plan):** Personal, non-commercial deployment for the React frontend (100 GB bandwidth/month).
- **Render Free (Free Web Service):** Hosts the Node.js/Express API (750 instance hours/month, sleeps when idle).
- **Neon Free / Supabase Free:** Hosts the persistent PostgreSQL database (1 GB / 500 MB free tier).
- **GitHub Public Repository:** Hosts source code and commit history for free.
- **Hugging Face Free Inference API (Optional):** Card-free API tier with automatic local fallback.
- **Confirmation:** **No credit or debit card was entered on any platform, and no paid plan or paid trial was started.**

---

## 5. Scaling to 800 Users
- **What happens if all 800 students use the app at once:**
  - Static frontend assets on Vercel's edge CDN easily absorb 800 concurrent loads.
  - **What fails first:** The single **Render Free** backend instance (0.1 CPU / 512 MB RAM, plus cold-start wake time) and the **PostgreSQL connection pool** (`max: 10` connections on free-tier DBs) will saturate first under 800 simultaneous `POST /api/vms` transactions.
- **How elasticity handles it:**
  - Because the Express backend is **completely stateless** (all state lives in PostgreSQL, JWTs are verified without server sessions), we can horizontally scale behind a load balancer (multiple API instances or serverless functions) and enable **connection pooling** (e.g., Neon PgBouncer / Supabase Transaction Pooler) so 800 concurrent requests share pooled DB connections without exhausting database memory.

---

## 6. Setup and API

### Run Locally
```bash
# 1. Backend
cd backend
cp ../.env.example .env   # Fill in DATABASE_URL, JWT_SECRET, ROLL_NO
npm install
npm test                  # Runs unit tests (placement, billing, consolidation, AI sizer)
npm run dev               # Starts API on http://localhost:4000

# 2. Frontend (in a second terminal)
cd frontend
npm install
npm run dev               # Starts UI on http://localhost:5173
```

### Environment Variables (`.env.example`)
- `PORT` — Backend HTTP port (default `4000`)
- `DATABASE_URL` — PostgreSQL connection string (Neon / Supabase)
- `JWT_SECRET` — Secret key for signing JWT auth tokens
- `CORS_ORIGIN` — Allowed frontend origin (e.g., Vercel URL or `http://localhost:5173`)
- `ROLL_NO` — Student university roll number returned by `GET /health`
- `PROBLEM_NUMBER` — Problem number (`1`) returned by `GET /health`
- `GIT_COMMIT` — Short commit SHA (auto-detected from Render/Vercel/git if omitted)
- `HF_TOKEN` — Optional free Hugging Face API token for AI VM sizing
- `HF_MODEL` — Optional Hugging Face model ID (default `Qwen/Qwen2.5-7B-Instruct`)
- `VITE_API_URL` — Frontend env var pointing to the deployed backend URL

### REST API Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Returns `{ roll_no, problem, commit }` and verifies DB connectivity |
| `POST` | `/api/auth/login` | Public | Authenticate as admin or tenant; returns JWT |
| `POST` | `/api/auth/register` | Public | Register a new tenant account |
| `GET` | `/api/auth/me` | Bearer | Current authenticated user profile |
| `GET` | `/api/auth/tenants` | Bearer | List tenants (Admin sees all; Tenant sees self) |
| `GET` | `/api/hosts` | Public | List all physical hosts, live used/free vCPU & RAM, active policy, and system params |
| `GET` | `/api/hosts/utilization` | Public | Recent host utilization snapshots for the heatmap |
| `GET` | `/api/vms` | Bearer | List VMs (Admin sees all; Tenant sees own VMs only) |
| `POST` | `/api/vms` | Bearer | Create & place a VM using active policy; returns exact rejection reason on `409` |
| `PATCH` | `/api/vms/:id` | Bearer | Lifecycle actions: `start`, `stop`, `terminate`, `migrate` (Admin), `set_load` |
| `GET` | `/api/tenants/:id/bill` | Bearer | Event-log metered bill for tenant `:id` (Running periods only) |
| `GET` | `/api/events` | Bearer | Lifecycle & migration event log (tenant-isolated) |
| `PATCH` | `/api/admin/policy` | Admin | Switch placement policy (`Best-Fit` or `First-Fit`) |
| `POST` | `/api/admin/consolidate` | Admin | Bin-pack Running VMs onto fewer hosts, power off empty hosts, return energy saved |
| `PATCH` | `/api/admin/hosts/:id/power` | Admin | Power a host `online` or `powered_off` |
| `GET` | `/api/admin/asg` | Bearer | List Auto-Scaling Groups with live average CPU |
| `POST` | `/api/admin/asg` | Admin | Create an Auto-Scaling Group template |
| `POST` | `/api/admin/asg/:id/evaluate` | Admin | Evaluate ASG average CPU vs threshold and scale out if exceeded |
| `POST` | `/api/ai/recommend` | Bearer | Plain-English VM sizing recommendation |

---

## 7. Important Links
- **Live Frontend Demo:** https://cloudhackhe.vercel.app
- **Backend `/health`:** https://nimbuslab-api-7lgb.onrender.com/health
- **Public GitHub Repository:** https://github.com/monudevdil0301-ux/cloudhackhe
- **Demo Video (2–3 min):** `<YOUR_YOUTUBE_OR_DRIVE_URL>`

---

## 8. Declaration
I declare that this project is my own individual work completed within the 48-hour hackathon window, and I can explain every file and make live changes during the viva.

**AI Tools Used:** Antigravity AI coding assistant was used to scaffold the Express/React boilerplate, PostgreSQL schema, and unit tests; all architecture, system parameters, and deployment steps were reviewed and verified by me.
