# allGameLobby
location for the lobby that can open and run all compatible games.

The lobby uses the sibling `allgameplugin` checkout as a local package dependency. Keep both repositories side by side and run `npm install` in this repository before starting the lobby.

Game clients using the shared communication module can request a server acknowledgement with `comms.emit(event, data, callback)`. The game's server handler receives that callback as its second argument and may acknowledge with any serializable result:

```js
socket.on("saveMove", function(move, acknowledge) {
	acknowledge({ ok: true, moveId: move.id });
});
```

Acknowledgements are correlated across the lobby's child-process bridge. They time out after 30 seconds; disconnected clients and stopped game servers have their pending acknowledgements cleared.
