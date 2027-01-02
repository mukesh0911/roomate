// Local workflow tests only. firebase-tools 15.15.0 parses each stdout chunk
// as one JSON response. A pipe can split UTF-8 records or deliver several at
// once. Keep the CLI's original request handling and all rule checks intact.
const { createInterface } = require('node:readline');
const path = require('node:path');

function frameResponses(stream) {
  const listeners = stream.listeners('data');
  if (listeners.length !== 1) throw Error('Unexpected Storage CLI stdout handlers');
  const [receive] = listeners;
  stream.off('data', receive);
  const reader = createInterface({ input: stream, crlfDelay: Infinity });
  reader.on('line', line => receive.call(stream, Buffer.from(line)));
}

function install(cli) {
  const root = path.resolve(path.dirname(cli), '../..');
  if (require(path.join(root, 'package.json')).version !== '15.15.0') return;
  const { StorageRulesRuntime } = require(path.join(root, 'lib/emulator/storage/rules/runtime.js'));
  const original = StorageRulesRuntime.prototype.start;
  StorageRulesRuntime.prototype.start = async function (...args) {
    if (this.alive) return original.apply(this, args);
    const ready = original.apply(this, args);
    // With the cached JAR the child is available synchronously, before
    // its first data event. A first-time download may defer creation.
    if (this._childprocess) frameResponses(this._childprocess.stdout);
    else {
      await ready;
      frameResponses(this._childprocess.stdout);
    }
    return ready;
  };
}

if (path.basename(process.argv[1] || '') === 'firebase.js') install(process.argv[1]);
module.exports = { frameResponses };
