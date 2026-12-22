const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Allow a local limit without changing the default for the rest of the team.
const workers = Number(process.env.METRO_MAX_WORKERS);
if (Number.isSafeInteger(workers) && workers > 0) {
  config.maxWorkers = workers;
}

module.exports = config;
