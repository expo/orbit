#!/usr/bin/env node
// Exports the web bundle that the Electron app loads, with Expo's tree shaking. Without it, the
// bundle keeps every icon of `@fluentui/react-icons`: 13 of its 16 MB, which the popover parses on
// each launch. Tree shaking needs the graph optimization too.
//
// The variables are set here, not in the package.json script, because Windows `cmd` has no
// `VAR=value command` syntax.
const { spawnSync } = require('child_process');
const path = require('path');

const { status } = spawnSync(
  process.execPath,
  [
    require.resolve('expo/bin/cli'),
    'export',
    '--platform',
    'web',
    '--output-dir',
    'electron/dist',
    ...process.argv.slice(2),
  ],
  {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
    env: {
      ...process.env,
      EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: '1',
      EXPO_UNSTABLE_TREE_SHAKING: '1',
    },
  }
);
process.exit(status ?? 1);
