import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the registered listeners without a browser or a live backend.
const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
async function setup() {
    const events = new Map();
    const calls = [];
    const context = { onlineStatus: 'connected' };
    let ready;
    runInNewContext(source.replace(/^import .*;$/gm, '') + `
        addSettingsUI = async () => {};
        getFaviconLink = () => {};
        startLoading = () => calls.push('spin');
        showDone = () => calls.push('done');
        restoreFavicon = () => calls.push('restore');
    `, {
        calls, structuredClone, extension_settings: {},
        document: { addEventListener() {} },
        jQuery: fn => { ready = Promise.resolve().then(fn); },
        SillyTavern: { getContext: () => ({ ...context }) },
        event_types: new Proxy({}, { get: (_, name) => name }),
        eventSource: { on: (name, listener) => events.set(name, listener) },
    });
    await ready;
    const emit = (event, dry = false) => events.get('GENERATION_' + event)?.('normal', {}, dry);
    return { emit, context, calls };
}

test('slash command without generation never spins', async () => {
    const { emit, calls } = await setup();
    emit('STARTED');
    assert.deepEqual(calls, []);
});

test('offline early return, then reconnect and complete', async () => {
    const { emit, context, calls } = await setup();
    context.onlineStatus = 'no_connection';
    emit('STARTED');
    emit('AFTER_COMMANDS');
    assert.deepEqual(calls, []);
    context.onlineStatus = 'connected';
    emit('STARTED');
    emit('AFTER_COMMANDS');
    emit('ENDED');
    assert.deepEqual(calls, ['spin', 'done']);
});

test('dry run stays idle; stopping a real generation restores the icon', async () => {
    const { emit, calls } = await setup();
    emit('AFTER_COMMANDS', true);
    assert.deepEqual(calls, []);
    emit('AFTER_COMMANDS');
    emit('STOPPED');
    assert.deepEqual(calls, ['spin', 'restore']);
});
