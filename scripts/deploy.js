// Manual command deploy: npm run deploy
const config = require('../src/config');
const { deployCommands } = require('../src/deploy');
const { loadCommands } = require('../src/handlers/commands');

config.requireToken();

deployCommands(loadCommands(), { force: true })
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
