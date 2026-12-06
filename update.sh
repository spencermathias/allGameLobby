#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

git -C "$ROOT" pull --ff-only

node - "$ROOT/allGameLobby.config.json" <<'NODE'
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const configPath = path.resolve(process.argv[2]);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
if (!config || !Array.isArray(config.gameConfigs)) {
	throw new Error('Lobby config must contain a gameConfigs array: ' + configPath);
}

for (const game of config.gameConfigs) {
	const directory = typeof game === 'string'
		? (game.trim() ? path.dirname(game) : '')
		: game && game.directory;
	if (typeof directory !== 'string' || directory.trim() === '') {
		throw new Error('Each game config must provide a directory.');
	}

	const gameDirectory = path.resolve(path.dirname(configPath), directory);
	if (!fs.existsSync(path.join(gameDirectory, '.git'))) {
		throw new Error('Configured game directory is not a Git checkout: ' + gameDirectory);
	}

	const name = game && typeof game.name === 'string' ? game.name : path.basename(gameDirectory);
	console.log('Updating ' + name + ' (' + gameDirectory + ')');
	execFileSync('git', ['-C', gameDirectory, 'pull', '--ff-only'], { stdio: 'inherit' });
}
NODE

npm --prefix "$ROOT" install --package-lock-only --save-exact allgameplugin@latest
npm --prefix "$ROOT" ci

npm --prefix "$ROOT" start