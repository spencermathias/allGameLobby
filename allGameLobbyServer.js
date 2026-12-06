const { fork } = require('child_process');
const http = require('http');
const { Server } = require('socket.io');
var express = require('express'); // for serving webpages
const fs = require('fs');// for geting file system
const path = require('path');
//var conDB=require('./mysqlConfig/databaseLogin.js')
var app = express();
var uid =require( 'uid').uid;
var port=8080
var gameCommandAckTimeoutMs = 30000

function readGameConfigs(){
	let configFile=process.env.ALL_GAME_LOBBY_CONFIG
	let configArgument=process.argv.indexOf('--config')
	if(configArgument!==-1){
		if(!process.argv[configArgument+1]){
			throw new Error('Expected a file path after --config.')
		}
		configFile=process.argv[configArgument+1]
	}
	if(!configFile){
		let defaultConfigFile=path.join(__dirname,'allGameLobby.config.json')
		if(fs.existsSync(defaultConfigFile)){
			configFile=defaultConfigFile
		}
	}
	if(!configFile){
		return null
	}
	let resolvedConfigFile=path.resolve(configFile)
	let config=JSON.parse(fs.readFileSync(resolvedConfigFile,'utf8'))
	if(!config||!Array.isArray(config.gameConfigs)){
		throw new Error('Lobby config must contain a gameConfigs array: '+resolvedConfigFile)
	}
	let configDirectory=path.dirname(resolvedConfigFile)
	return config.gameConfigs.map((gameConfig,index)=>{
		if(typeof gameConfig==='string'){
			if(gameConfig.trim()===''){
				throw new Error('Invalid game config path at gameConfigs['+index+'] in '+resolvedConfigFile)
			}
			let configPath=path.resolve(configDirectory,gameConfig)
			if(!fs.existsSync(configPath)){
				throw new Error('Game config file does not exist: '+configPath)
			}
			return {configPath:configPath,gameDirectory:path.dirname(configPath)}
		}
		if(!gameConfig||typeof gameConfig!=='object'||Array.isArray(gameConfig)){
			throw new Error('Invalid game config at gameConfigs['+index+'] in '+resolvedConfigFile)
		}
		if(typeof gameConfig.name!=='string'||gameConfig.name.trim()===''){
			throw new Error('Game config at gameConfigs['+index+'] must have a name.')
		}
		if(typeof gameConfig.directory!=='string'||gameConfig.directory.trim()===''){
			throw new Error('Game config at gameConfigs['+index+'] must have a directory.')
		}
		if(typeof gameConfig.serverPath!=='string'||gameConfig.serverPath.trim()===''){
			throw new Error('Game config at gameConfigs['+index+'] must have a serverPath.')
		}
		if(gameConfig.keepSockets!==undefined&&typeof gameConfig.keepSockets!=='boolean'){
			throw new Error('Game config keepSockets at gameConfigs['+index+'] must be a boolean.')
		}
		if(gameConfig.useWithParent!==undefined&&typeof gameConfig.useWithParent!=='boolean'){
			throw new Error('Game config useWithParent at gameConfigs['+index+'] must be a boolean.')
		}
		if(gameConfig.standAlonePort!==undefined&&(!Number.isInteger(gameConfig.standAlonePort)||gameConfig.standAlonePort<1||gameConfig.standAlonePort>65535)){
			throw new Error('Game config standAlonePort at gameConfigs['+index+'] must be a valid port number.')
		}
		let gameDirectory=path.resolve(configDirectory,gameConfig.directory)
		let serverPath=path.resolve(gameDirectory,gameConfig.serverPath)
		if(!fs.existsSync(serverPath)){
			throw new Error('Game server file does not exist: '+serverPath)
		}
		let gameSettings=Object.assign({},gameConfig)
		delete gameSettings.directory
		return {
			configPath:serverPath,
			gameDirectory:gameDirectory,
			gameConfig:gameSettings
		}
	})
}
var configuredGameConfigs=readGameConfigs()

var server = http.createServer(app).listen(port,"0.0.0.0",511,function(){console.log(__line,"Server connected to socket: "+port);});//Server listens on the port 8124
console.log('server started')
const io = new Server(server);

app.use(express.static('./IPconfiguration'))
app.use(express.static('./gameHelperFunctions'))
var novelCount=0
var IDs={}
var socketIDs

var allClients={}
var gameStatus=1
var serverColor='#000000'
var chatColor = "#ffffff";
var allforked={}
var room=-1


function defaultUserData(gameID){
	if(gameID==undefined){
		return {}
	}
	return {
		userName: "player"+gameID.slice(11),
		childProcessName:'',
		myIDinGame:gameID
	}
}

function clearPendingAcknowledgements(forked, playerID, error){
	if(!forked.pendingAcknowledgements){
		return
	}
	for(let [acknowledgementID,pending] of forked.pendingAcknowledgements){
		if(playerID!==undefined&&pending.playerID!==playerID){
			continue
		}
		clearTimeout(pending.timer)
		forked.pendingAcknowledgements.delete(acknowledgementID)
		if(error&&pending.socket.connected){
			pending.callback({ok:false,error:error})
		}
	}
}

//to make lobbies work
var activeGames = [];
var avalibleGames = {}
/*
conDB.connect(function(err) {
  if (err) throw err;
});
function getGameIDCallBack(err, result, fields) {
  //console.log(__line,"aaaaaaaaaaaaaaaaa", err, result);
  if (err) throw err;
   activeGames = result;
}
let queryReadyGames = " SELECT ID, type FROM allGames WHERE Status = 'ready' ORDER BY id DESC";
conDB.query(queryReadyGames, getGameIDCallBack)
setInterval(()=>conDB.query(queryReadyGames, getGameIDCallBack),10000)
*/
app.use('/lobbies',  function (req, res){
	res.send(activeGames);
	//res.send(q);
});
app.use('/avalibleGames',  function (req, res){
	getGames()
	res.send(Object.keys(avalibleGames));
	//res.send(q);
});

//connections to lobby
io.sockets.on("connection", function(socket) {
	socket.userData={}
	console.log(__line, "lobby Connection with client " + socket.id +" established in room: lobby");
	
	socket.on('sendUsername', function (data, callback) {
		console.log('Socket (server-side): received message:', data);
		let gameID=uid()+novelCount++
		IDs[gameID]=gameID
		if(IDs[data.ID]){
			IDs[gameID]=IDs[data.ID]
			delete IDs[data.ID]
		}
		var responseData = IDs[gameID]
		socket.userData={myIDinGame:IDs[gameID]}
		
		console.log('connection data:', );
		
		callback(responseData);
	});
	message(socket, "Connection established!", serverColor)

    console.log(__line, "Socket.io Connection with client " + socket.id +" established");

    socket.on("disconnect",function() {
		message( io.sockets, "" + socket.userData.userName + " has left.", serverColor);
		message( io.sockets, "Type 'kick' to kick disconnected players", serverColor);
        console.log(__line,"disconnected: " + socket.userData.userName + ": " + socket.id);
    });
	

    socket.on("message",function(data) {
        /*This event is triggered at the server side when client sends the data using socket.send() method */
        data = JSON.parse(data);

        console.log(__line, "data: ", data);
        /*Printing the data */
		message( socket, "You: " + data.message, chatColor);
		message( socket.broadcast, "" + socket.userData.userName + ": " + data.message, chatColor);
        /*Sending the Acknowledgement back to the client , this will trigger "message" event on the clients side*/
    });


    socket.on('newgame',(type)=>{
		console.log(type)
		let newgame=''
		getGames()
		//TODO
		
		if(type in avalibleGames){
			console.log('valid game')
			room+=1
			//socket.userData.myIDinGame=socket.id
			//new forked
			let forked = fork(path.resolve(avalibleGames[type].dirName,avalibleGames[type].serverPath),[],{execArgv:['--inspect=7000']});
			forked.pendingAcknowledgements=new Map()
			forked.nextAcknowledgementID=0
			//forked.send({ID:socket.userData.myIDinGame,command:'addPlayer'})
			forked.room=type+room
			
			forked.connectorSocket=avalibleGames[type].connect
			
			forked.disconnectedPlayers=[]
			let namespace='/'+type+'Connect'
			forked.on('message', (msg)=>{
				if(msg.acknowledgementID!==undefined){
					let pending=forked.pendingAcknowledgements.get(msg.acknowledgementID)
					if(pending){
						clearTimeout(pending.timer)
						forked.pendingAcknowledgements.delete(msg.acknowledgementID)
						pending.callback(msg.acknowledgementResult)
					}
					return
				}
				let playerID=msg.playerID
				let command=msg.command
				let data=msg.data
				if(playerID!=undefined){
					if(playerID=="first comunication"){
						console.log("connected to "+forked.room)
						socket.emit('forward to room',forkedURL)
					}else if(playerID=='all'){
						console.log(__line,'child to all:');
						console.log('msg',msg)
						console.log('room',forked.room)
						forked.connectorSocket.in(forked.room).emit('gameCommands',{command:command,data:data})
					}else if(playerID=='use'){
						let fullpath=path.resolve(avalibleGames[type].dirName,msg.path)
						console.log(fullpath)
						app.use(namespace,express.static(fullpath))
					}else if(playerID.from!=undefined){
						allClients[playerID.from].broadcast.emit('gameCommands',{command:command,data:data})
					}else if(allClients[playerID]!=undefined){
						//debugger
						console.log(__line,'child to '+playerID)
						console.log(msg)
						allClients[playerID].emit('gameCommands',{command:command,data:data})
					}else{
						console.log('could not process message')
					}
				}
			});
			forked.on('exit', function(code) {
				clearPendingAcknowledgements(
					forked,
					undefined,
					'Game server exited before acknowledging the action.'
				)
				console.log(`About to exit ${forked.room} with code ${code}`);
				forked.connectorSocket.in(forked.room).emit('forward to room','/')
				delete allforked[forked.room]
				activeGames=[]
				for(game in allforked){activeGames.push({name:game,URL:allforked[game].URL})}
			});
				
			let forkedURL='/'+type+'Connect/'+'?ID='+forked.room
			forked.URL=forkedURL
			forked.type=type
			
			
			//load game files

			allforked[forked.room]=forked
			activeGames=[]
			for(game in allforked){activeGames.push({name:game,URL:allforked[game].URL})}
		}
    });
    socket.on('test',()=>{console.log('tested parent')});
    //socket.on('pass2game',(name,gamecomand)=>{})
});



function getGames(){
	const testFolder = path.join(__dirname,'games');
	const gameConfigs=configuredGameConfigs||fs.readdirSync(testFolder).map(file=>{
		let gameDirectory=path.join(testFolder,file)
		return {
			configPath:path.join(gameDirectory,'serverconfig.js'),
			gameDirectory:gameDirectory
		}
	})
	gameConfigs.forEach(gameConfigEntry => {
		let configPath=gameConfigEntry.configPath
		try{
			let temp=gameConfigEntry.gameConfig||require(configPath)
			if(!temp||typeof temp!=='object'||typeof temp.serverPath!=='string'){
				throw new Error('Game config must export an object with a serverPath.')
			}
			let gameDirectory=gameConfigEntry.gameDirectory
			let name=''
			temp.dirName=gameDirectory+path.sep
			if(temp.name==undefined){
				name=path.basename(gameDirectory)
			}else{
				name=temp.name
			}
			if(temp.useWithParent==undefined||temp.useWithParent===true){
				if(avalibleGames[name]==undefined || !avalibleGames[name].folderExposed){
					avalibleGames[name]=temp
					//app.use(namespace,express.static(avalibleGames[name].dirName+'/'+avalibleGames[name].clientFolder))
					folderExposed=true
					if(avalibleGames[name].connect==undefined){
						let namespace='/'+name+'Connect'
						avalibleGames[name].connect=io.of(namespace+'/').on('connection',connectionFunction)
					}
				}else{
					let currentGame=avalibleGames[name]
					if(currentGame.clientFolder!=temp.clientFolder){
						app.use(namespace,express.static(avalibleGames[name].dirName+'/'+avalibleGames[name].clientFolder))
					}
					for(key of Object.keys(temp)){
						if(key!="connect"){
							currentGame[key]=temp[key]
						}
					}
				}
			}
		}catch(err){
			console.log('did not succesfuly import ',configPath)
			console.log(configPath,' err ',err)
		}
	});
	console.log(avalibleGames)
}

function message(socket, message, color){
	var messageObj = {
		data: "" + message,
		color: color
	};
	socket.emit('message',JSON.stringify(messageObj));
}
function connectionFunction(socket){
	//join room
	//socket.userData={}
	let gameID=uid()+novelCount++
	IDs[gameID]=gameID
	let roomname=socket.conn.request._query.ID
	console.log(__line, "Connection with client " + socket.id +" established in room: "+roomname);
	socket.join(roomname)
	
	socket.on('sendUsername', function (data, callback) {
		if(allforked[roomname]){
			console.log('Socket (server-side): received message:', data);
			let type=allforked[roomname].type
			if(avalibleGames[type].keepSockets ){
				if(IDs[data.ID]){
					IDs[gameID]=IDs[data.ID]
					delete IDs[data.ID]
				}
			}
			//socketIDs[gameID]=socket.id
			
			var responseData = IDs[gameID]
			socket.userData={myIDinGame:IDs[gameID]}
			let message2server={gameID:IDs[gameID],data:data}
			console.log('connection data:', message2server);
			if(allforked[roomname]!=undefined){
				allforked[roomname].send(message2server)
			}else{
				message( socket, 'room dosenot exist forwarding to lobby', serverColor);
				socket.emit('forward to room','/')
			}
			allClients[IDs[gameID]]=socket
		}else{
			responseData='return'
		}
		callback(responseData);
	});
	
	socket.on('gameCommands',(mes, acknowledge)=>{
		if(allforked[roomname]!=undefined){
			let message2server={gameID:IDs[gameID],data:mes}
			let isEndMessage=false
			if(mes.command=='message'){
				if(JSON.parse(mes.data).message==='end'){
					isEndMessage=true
					console.log(__line,''+socket.userData.username+" forced close");
					message2server={closeout:true,ID:socket.userData.myIDinGame}
				}
			}
			console.log('sending comand to ',roomname,'and ID:',IDs[gameID])
			//message2server.gameID=IDs[gameID] socket.userData.myIDinGame
			console.log(message2server)
			if(isEndMessage){
				if(typeof acknowledge==='function'){
					acknowledge({ok:true})
				}
				allforked[roomname].send(message2server)
			}else{
				let forked=allforked[roomname]
				if(typeof acknowledge==='function'){
					forked.nextAcknowledgementID+=1
					let acknowledgementID=forked.nextAcknowledgementID
					let pending={
						playerID:IDs[gameID],
						socket:socket,
						callback:acknowledge
					}
					pending.timer=setTimeout(()=>{
						forked.pendingAcknowledgements.delete(acknowledgementID)
						if(socket.connected){
							acknowledge({
								ok:false,
								error:'Timed out waiting for the game server acknowledgement.'
							})
						}
					},gameCommandAckTimeoutMs)
					forked.pendingAcknowledgements.set(acknowledgementID,pending)
					message2server.acknowledgementID=acknowledgementID
				}
				forked.send(message2server)
			}
		}else{
			message( socket, 'room dosenot exist forwarding to lobby', serverColor);
			if(typeof acknowledge==='function'){
				acknowledge({ok:false,error:'The game room no longer exists.'})
			}
			//socket.emit('forward to room','/')
			console.log( socket.ID, 'room dosenot exist forwarding to lobby',gameID);
		} 
	});
	
	socket.on("disconnect",function() {
		console.log(__line,"disconnected: " + gameID + ": " + socket.id);
		let message2server={gameID:IDs[gameID],data:{command:'disconnect'}}
		console.log('sending comand to ',roomname,'and ID:',IDs[gameID])
		console.log(message2server)
		if(allforked[roomname]){
			clearPendingAcknowledgements(allforked[roomname],IDs[gameID])
			allforked[roomname].send(message2server)
		}
		delete allClients[IDs[gameID]]
	});
	

}
app.use('/',express.static('./Lobby'))
//app.use('/test',express.static('./testConnection'))




//const second = fork('child.js');
/*for(i=0;i<2;i++){
	let forked = fork('child.js');
	forked.on('message', (msg) => {
		console.log('Message from child:', msg);
	});
	allforked.push(forked)
}
console.log(allforked)
*/
//allforked[0].send({ port: 'world1' });
//allforked[1].send({ port: 'world2' });
//second.send({ port: 'rage' });



//captures stack? to find and return line number
Object.defineProperty(global, '__stack', {
  get: function(){
    var orig = Error.prepareStackTrace;
    Error.prepareStackTrace = function(_, stack){ return stack; };
    var err = new Error;
    Error.captureStackTrace(err, arguments.callee);
    var stack = err.stack;
    Error.prepareStackTrace = orig;
    return stack;
  }
});
//allows to print line numbers to console
Object.defineProperty(global, '__line', {
  get: function(){
    return __stack[1].getLineNumber();
  }
});
var stdin = process.openStdin();
stdin.addListener("data", function(d) {
    // note:  d is an object, and when converted to a string it will
    // end with a linefeed.  so we (rather crudely) account for that  
    // with toString() and then trim() 
	var input = d.toString().trim();
    console.log('you entered: [' + input + ']');
	if(input.charAt(0)=='#'){
		let game=avalibleGames[input.substr(1)]
		if(game){
			game.folderExposed=false
			console.log(game+" reloaded")
		}
	}else if(input.includes('$') && !input.includes('$$')){
		sinput=input.split('$')
		console.log(sinput)
		if(sinput.length==2){
			if(sinput[1] in allforked){
				console.log('feching '+sinput[0]+' from '+sinput[1])
				allforked[sinput[1]].send({debug:true,input:sinput[0]})
			}else{console.log(''+sinput[1]+ ' is not in allforked')}
		}else{console.log('input has been broken into to many pieces',sinput)}
	}else{
		try{
			eval("console.log("+input+")");
		} catch (err) {
			console.log("invalid command");
		}
	}
  });