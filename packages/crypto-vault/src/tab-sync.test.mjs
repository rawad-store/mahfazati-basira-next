import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabSync } from './tab-sync.mjs';

function fakeChannel() {
  const handlers = [];
  return {
    sent: [],
    onmessage: null,
    postMessage(msg) { this.sent.push(msg); },
    close() { this.closed = true; },
    deliver(msg) { if (this.onmessage) this.onmessage({ data: msg }); }
  };
}

test('an event from another tab reaches the handler', () => {
  const ch = fakeChannel();
  const seen = [];
  const sync = createTabSync({ channelFactory: () => ch, onEvent: (e) => seen.push(e), clientId: 'me' });
  ch.deliver({ type: 'vault-saved', at: 123, from: 'other' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].type, 'vault-saved');
});

test('our own messages are ignored', () => {
  const ch = fakeChannel();
  const seen = [];
  const sync = createTabSync({ channelFactory: () => ch, onEvent: (e) => seen.push(e), clientId: 'me' });
  sync.send('vault-saved');
  ch.deliver(ch.sent[0]);
  assert.equal(seen.length, 0);
});

test('malformed messages are ignored', () => {
  const ch = fakeChannel();
  const seen = [];
  createTabSync({ channelFactory: () => ch, onEvent: (e) => seen.push(e), clientId: 'me' });
  ch.deliver(null);
  ch.deliver('text');
  ch.deliver({ from: 'other' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].type, '');
});

test('a throwing handler does not break the channel', () => {
  const ch = fakeChannel();
  let calls = 0;
  createTabSync({
    channelFactory: () => ch,
    onEvent: () => { calls += 1; throw new Error('boom'); },
    clientId: 'me'
  });
  ch.deliver({ type: 'x', from: 'a' });
  ch.deliver({ type: 'y', from: 'a' });
  assert.equal(calls, 2);
});

test('close() stops delivery and closes the channel', () => {
  const ch = fakeChannel();
  const seen = [];
  const sync = createTabSync({ channelFactory: () => ch, onEvent: (e) => seen.push(e), clientId: 'me' });
  sync.close();
  ch.deliver({ type: 'late', from: 'other' });
  assert.equal(seen.length, 0);
  assert.equal(ch.closed, true);
  assert.equal(sync.send('x'), false);
});

test('without BroadcastChannel the helper degrades quietly', () => {
  const sync = createTabSync({ channelFactory: () => null, onEvent: () => {}, clientId: 'me' });
  assert.equal(sync.available, false);
  assert.equal(sync.send('vault-saved'), false);
  sync.close();
});

test('a channel factory that throws is handled', () => {
  const sync = createTabSync({ channelFactory: () => { throw new Error('no bc'); }, onEvent: () => {} });
  assert.equal(sync.available, false);
});
