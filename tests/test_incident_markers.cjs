// Run with node tests/test_incident_markers.cjs. No requests leave this process.
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname,
    '../social_effects_in_label_coining-main 2/01_jspsych_main_social/resources/incident_log.js'), 'utf8');
const context = { phase: 'phase2', step: 'attempt', screen: 'decision', concept_nr: 17, concept_id: 'lamp', attempt: 2 };
const start = 1730000000000;

class Element extends EventTarget {
    children = [];
    dataset = {};
    append(...children) {
        this.children.push(...children);
        for (const child of children) child.isConnected = true;
    }
    contains(target) { return this === target || this.children.some(child => child.contains(target)); }
    setAttribute(key, value) { this[key] = value; }
    click() { this.dispatchEvent(new Event('click')); }
}

class Storage {
    setItem(key, value) { this[key] = value; }
    getItem(key) { return this[key] ?? null; }
    removeItem(key) { delete this[key]; }
}

function launch({ storage = new Storage(), live = false, pair = 42, sessionStart = start } = {}) {
    const root = new Element();
    const document = Object.assign(new EventTarget(), { createElement: () => new Element() });
    const clock = { elapsed: 123 };
    const timers = new Map();
    const posts = [];
    const sandbox = vm.createContext({
        document, localStorage: storage, location: { pathname: '/main_social_basic.html' },
        crypto: webcrypto, AbortController, URLSearchParams, Date: { now: () => sessionStart + clock.elapsed },
        setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
        clearTimeout(fn) { timers.delete(fn); },
        fetch(url, { method, keepalive, body }) {
            const fields = Object.fromEntries(body);
            return new Promise((resolve, reject) => {
                posts.push({
                    url, method, keepalive, fields, event: JSON.parse(fields.event),
                    async finish(ok = true) {
                        if (ok) resolve({ ok: true, json: async () => ({ ok: true }) });
                        else reject(new Error('offline'));
                        await new Promise(setImmediate);
                    },
                });
            });
        },
    });
    vm.runInContext(source, sandbox, { filename: 'incident_log.js' });
    const log = sandbox.IncidentLog.create({
        test: !live, pair, start: sessionStart, concepts: [],
        jsPsych: { getDisplayContainerElement: () => root, getTotalTime: () => clock.elapsed },
    });
    log.setContext(context);
    const [bar] = root.children;
    const [flag, menu] = bar.children;
    return {
        posts, storage, clock, log, bar, flag, menu, document,
        categorize: category => menu.children.find(button => button.dataset.category === category).click(),
        retry() {
            for (const [fn, ms] of [...timers]) if (ms === 4000) { timers.delete(fn); fn(); }
        },
    };
}

test('first click snapshots the incident; a category after a screen change updates only that ID', async () => {
    const h = launch();
    assert.equal(h.bar.dispatchEvent(new Event('mousedown', { cancelable: true })), false, 'keep label focus');
    h.flag.click();
    assert.equal(h.menu.hidden, false);
    const [first] = h.posts;
    assert.deepEqual([first.url, first.method, first.keepalive, first.fields.action], ['incidents.php', 'POST', true, 'mark']);
    assert.match(first.event.id, /^[0-9a-f]{32}$/);
    assert.deepEqual(first.event, { ...context, timestamp: start + 123, elapsed_ms: 123, id: first.event.id, category: null });
    h.clock.elapsed += 2000;
    h.log.setContext({ ...context, screen: 'feedback', attempt: 3 });
    h.categorize('technical');
    assert.equal(h.menu.hidden, true);
    const second = h.posts[1];
    assert.deepEqual(second.event, { ...first.event, category: 'technical' });
    await second.finish();
    await first.finish();
    assert.equal(h.flag.dataset.status, 'saved');
    assert.deepEqual(Object.keys(h.storage), []);
});

test('outside click closes the menu and retains the uncategorized mark', async () => {
    const h = launch();
    h.flag.click();
    h.document.dispatchEvent(new Event('click'));
    assert.equal(h.menu.hidden, true);
    assert.equal(h.posts.length, 1);
    assert.equal(h.posts[0].event.category, null);
    h.flag.click();
    assert.notEqual(h.posts[0].event.id, h.posts[1].event.id);
    await h.posts[1].finish();
    assert.equal(Object.keys(h.storage).length, 1);
    await h.posts[0].finish();
    assert.equal(Object.keys(h.storage).length, 0);
});

for (const enabled of [true, false]) {
    test('a stale acknowledgement cannot cancel an offline category retry, storage=' + enabled, async () => {
        const h = launch({ storage: enabled ? new Storage() : null });
        h.flag.click();
        h.categorize('interruption');
        await h.posts[1].finish(false);
        await h.posts[0].finish();
        assert.equal(h.flag.dataset.status, 'retry');
        if (enabled) assert.deepEqual(JSON.parse(Object.values(h.storage)[0]).event, h.posts[1].event);
        h.retry();
        assert.equal(h.posts.length, 3);
        assert.deepEqual(h.posts[2].fields, h.posts[1].fields);
        await h.posts[2].finish();
        assert.equal(h.flag.dataset.status, 'saved');
        if (enabled) assert.deepEqual(Object.keys(h.storage), []);
    });
}

test('relaunch recovers the original session only in the matching test or live mode', async () => {
    const storage = new Storage();
    for (const live of [false, true]) {
        const h = launch({ storage, live });
        h.flag.click();
        h.categorize('script');
        await h.posts[0].finish(false);
        await h.posts[1].finish(false);
        assert.equal(h.posts[1].fields.test, live ? '0' : '1');
        assert.equal(launch({ storage, live: !live }).posts.length, 0);
        const recovered = launch({ storage, live, pair: 99, sessionStart: start + 50000 });
        assert.equal(recovered.posts.length, 1);
        assert.deepEqual(recovered.posts[0].fields, h.posts[1].fields);
        await recovered.posts[0].finish();
        assert.deepEqual(Object.keys(storage), []);
    }
});
