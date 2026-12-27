const express = require('express');
const { execSync } = require('child_process');
const { getPool } = require('../db/pool');

const router = express.Router();

let cachedCommit = null;
function resolveCommit() {
  if (cachedCommit) return cachedCommit;
  const envCommit =
    process.env.GIT_COMMIT ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA;
  if (envCommit && envCommit !== 'dev') {
    cachedCommit = envCommit.slice(0, 7);
    return cachedCommit;
  }
  try {
    cachedCommit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    cachedCommit = 'dev';
  }
  return cachedCommit;
}

router.get('/', async (_req, res) => {
  try {
    // Verify DB connectivity for stateless health check
    await getPool().query('SELECT 1');
    return res.json({
      roll_no: process.env.ROLL_NO || '2300320100000',
      problem: Number(process.env.PROBLEM_NUMBER || 1),
      commit: resolveCommit(),
    });
  } catch (err) {
    return res.status(503).json({
      roll_no: process.env.ROLL_NO || '2300320100000',
      problem: Number(process.env.PROBLEM_NUMBER || 1),
      commit: resolveCommit(),
      db_error: err.message,
    });
  }
});

module.exports = router;
