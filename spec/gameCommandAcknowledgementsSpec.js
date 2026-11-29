var fs = require("fs");
var path = require("path");
var vm = require("vm");
var withParent = require("../games/template files for games/comunicationModuleWithParent");
var clientCommsSource = fs.readFileSync(path.join(
    __dirname,
    "../games/template files for games/clientComms/clientcomunicationModule.js"
), "utf8");

describe("game command acknowledgements", function() {
    var playerID = "acknowledgement-test-player";

    afterEach(function() {
        delete withParent.struct.sockets[playerID];
    });

    it("passes client acknowledgements through the shared communication module", function() {
        var emitted;
        var socket = {
            on: function() { return this; },
            emit: function() {
                emitted = Array.prototype.slice.call(arguments);
                return "socket emit result";
            }
        };
        var context = {
            io: function() { return socket; },
            window: { location: { href: "http://localhost/game" } },
            localStorage: {},
            console: { log: function() {} }
        };
        var acknowledge = function() {};
        vm.runInNewContext(clientCommsSource + "\nthis.createClientComms = comms;", context);
        var comms = context.createClientComms();

        expect(comms.emit("saveMove", { id: 7 }, acknowledge))
            .toBe("socket emit result");
        expect(emitted[0]).toBe("gameCommands");
        expect(emitted[1]).toEqual({
            command: "saveMove",
            data: { id: 7 }
        });
        expect(emitted[2]).toBe(acknowledge);
    });

    it("passes child game handler results back to the lobby bridge", function() {
        var move = { id: 7 };
        var result = { ok: true, moveId: 7 };
        withParent.struct.sockets[playerID] = {
            saveMove: function(receivedMove, acknowledge) {
                expect(receivedMove).toBe(move);
                acknowledge(result);
            }
        };
        spyOn(console, "log");

        var acknowledgement;
        withParent.runGameCommand(playerID, {
            command: "saveMove",
            data: move
        }, function(value) {
            acknowledgement = value;
        });

        expect(acknowledgement).toBe(result);
    });

    it("returns an explicit error when a game command throws", function() {
        withParent.struct.sockets[playerID] = {
            saveMove: function() {
                throw new Error("move rejected");
            }
        };
        spyOn(console, "log");

        var acknowledgement;
        withParent.runGameCommand(playerID, {
            command: "saveMove",
            data: {}
        }, function(value) {
            acknowledgement = value;
        });

        expect(acknowledgement).toEqual({ ok: false, error: "move rejected" });
    });
});
