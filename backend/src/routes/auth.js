const express = require('express');
const bcrypt = require('bcryptjs');
const { getPool } = require('../db/pool');
const { signUserToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const { rows } = await getPool().query(
      'SELECT id, username, password_hash, role, tenant_id, display_name FROM users WHERE username = $1',
      [String(username).trim()]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = signUserToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        tenantId: user.tenant_id,
        displayName: user.display_name,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { username, password, displayName } = req.body || {};
    const cleanUser = String(username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-');
    if (!cleanUser || !password || String(password).length < 4) {
      return res
        .status(400)
        .json({ error: 'Valid username and password (min 4 chars) are required' });
    }

    const hash = await bcrypt.hash(String(password), 10);
    const { rows } = await getPool().query(
      `INSERT INTO users (username, password_hash, role, tenant_id, display_name)
       VALUES ($1, $2, 'tenant', $1, $3)
       RETURNING id, username, role, tenant_id, display_name`,
      [cleanUser, hash, String(displayName || cleanUser).trim()]
    );
    const user = rows[0];
    const token = signUserToken(user);
    return res.status(201).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        tenantId: user.tenant_id,
        displayName: user.display_name,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username already exists' });
    }
    return res.status(500).json({ error: err.message });
  }
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.get('/tenants', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      const { rows } = await getPool().query(
        `SELECT tenant_id, display_name, username FROM users WHERE role = 'tenant' ORDER BY tenant_id ASC`
      );
      return res.json({ tenants: rows });
    }
    return res.json({
      tenants: [
        {
          tenant_id: req.user.tenantId,
          display_name: req.user.displayName,
          username: req.user.username,
        },
      ],
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
