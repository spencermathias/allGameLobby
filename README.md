# allGameLobby
location for the lobby that can open and run all compatible games.

The lobby uses the sibling `allgameplugin` checkout as a local package dependency. Keep both repositories side by side and run `npm install` in this repository before starting the lobby.

## Selecting games

By default, the lobby looks for `serverconfig.js` in every folder under `games/`. To select specific games, create a JSON file with a `gameConfigs` array containing paths to their `serverconfig.js` files. Paths in the array are relative to the JSON file.

For example, copy `allGameLobby.config.example.json` to `allGameLobby.config.json` and edit the list. You can then start the server normally; it will load that file automatically. Or pass another config file explicitly:

```sh
node allGameLobbyServer.js --config ./my-lobby-games.json
```

You can also select a config file with the `ALL_GAME_LOBBY_CONFIG` environment variable. Use the exact folder capitalization in each path, especially on Linux.

Game clients using the shared communication module can request a server acknowledgement with `comms.emit(event, data, callback)`. The game's server handler receives that callback as its second argument and may acknowledge with any serializable result:

```js
socket.on("saveMove", function(move, acknowledge) {
	acknowledge({ ok: true, moveId: move.id });
});
```

Acknowledgements are correlated across the lobby's child-process bridge. They time out after 30 seconds; disconnected clients and stopped game servers have their pending acknowledgements cleared.
