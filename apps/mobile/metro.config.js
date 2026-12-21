// Metro config для монорепо: watch папки packages/* и apps/mobile,
// чтобы shared-код и токены подтягивались без сборки.

const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch корень монорепо (shared-пакет и node_modules)
config.watchFolders = [monorepoRoot];

// 2. Резолв модулей из корня: react и т.п. не дублируются между app'ами
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 3. Убираем дубли react: единый instance
config.resolver.disableHierarchicalLookup = false;

module.exports = config;
