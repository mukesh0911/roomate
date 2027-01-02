const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { once } = require('node:events');
const { frameResponses } = require('./storage-runtime-lines.cjs');

const permit = {result:{permit:true}, id:32, status:'ok'};
const lookup = {context:{path:'/databases/(default)/documents/chatRooms/e___f'},
  action:'fetch_firestore_document', server_request_id:33};

async function replay(chunks) {
  const stream = new PassThrough();
  const results = [];
  stream.on('data', chunk => results.push(JSON.parse(chunk.toString('utf8').trim())));
  frameResponses(stream);
  const done = once(stream, 'end');
  for (const chunk of chunks) stream.write(chunk);
  stream.end();
  await done;
  return results;
}

test('routes both the permit decision and Firestore lookup in a single pipe read', async () => {
  const chunk = [permit, lookup].map(record => JSON.stringify(record) + '\n').join('');
  assert.throws(() => JSON.parse(chunk.trim()), SyntaxError);
  assert.deepEqual(await replay([chunk]), [permit, lookup]);
});

test('preserves split UTF-8, CRLF and a final denial without a trailing newline', async () => {
  const deny = {id:34, status:'ok', result:{permit:false}, message:'மறுப்பு'};
  const bytes = Buffer.from(JSON.stringify(lookup) + '\r\n' + JSON.stringify(deny));
  assert.deepEqual(await replay([...bytes].map(byte => Buffer.from([byte]))), [lookup, deny]);
});
