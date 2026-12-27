require('dotenv').config();
const { createApp } = require('./app');
const { initDb } = require('./db/initDb');

const PORT = Number(process.env.PORT || 4000);

async function main() {
  await initDb();
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`NimbusLab API listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start NimbusLab API:', err);
  process.exit(1);
});
