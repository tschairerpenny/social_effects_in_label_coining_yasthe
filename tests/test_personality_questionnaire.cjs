'use strict';

// Run with Node.js. Uses the real questionnaire, experiment timeline and bundled jsPsych CSV writer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EXPERIMENT = path.resolve(__dirname, '../social_effects_in_label_coining-main 2/01_jspsych_main_social');
const read = file => fs.readFileSync(path.join(EXPERIMENT, file), 'utf8');
const HTML = read('main_social_basic.html');
const INLINE = [...HTML.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).join('\n');
const SOURCE = read('resources/personality_questionnaire.js');

// Source: supplied March 2025 manual, printed pp. 41 and 44. Punctuation is intentional.
const EXPECTED_ITEMS = [
    ['e3_72_R', 72, 'Ich leite gerne andere Personen an.'],
    ['e3_132_R', 132, 'Ich habe eine hohe Überzeugungskraft.'],
    ['e3_222_R', 222, 'Es fällt mir leicht, meinen Anliegen Gehör zu verschaffen.'],
    ['e3_252', 252, 'Gerne übernehme ich die Kontrolle'],
    ['e3_312', 312, 'Führung zu übernehmen, ist eine Stärke von mir.'],
    ['e3_342', 342, 'Ich vertrete meine Meinung mit Nachdruck.'],
    ['a4_109_R1', 109, 'Ich widerspreche anderen sehr ungern.'],
    ['a4_169_R1', 169, 'Ich tue alles, um einen Konflikt rasch beizulegen.'],
    ['a4_319_R1', 319, 'Lieber unterdrücke ich meine Unzufriedenheit, als einen Streit zu riskieren.'],
    ['a4_349_R', 349, 'Im Konfliktfall neige ich dazu, die Harmonie wiederherzustellen.'],
    ['a4_379_R', 379, 'In Auseinandersetzungen gebe ich meistens nach.'],
    ['a4_409', 409, 'Kompromisse sind mir lieber, als recht zu behalten.'],
];
const EXPECTED_SCALE = [
    { value: 1, label: 'trifft zu' },
    { value: 2, label: 'trifft eher zu' },
    { value: 3, label: 'neutral' },
    { value: 4, label: 'trifft eher nicht zu' },
    { value: 5, label: 'trifft nicht zu' },
];
const plain = value => JSON.parse(JSON.stringify(value));

function createHarness(role = 'naive') {
    const view = { timeline: null, saves: [], syncCalls: [] };
    const context = vm.createContext({
        URLSearchParams, console, setTimeout, clearTimeout,
        performance: { now: () => 1000 },
        window: { location: { protocol: 'http:', search: '?role=' + role + '&pair=123&test=1' } },
        document: { addEventListener() {}, body: { innerHTML: '' } },
        fetch: (url, options) => {
            if (options?.method === 'POST') {
                view.saves.push({ url, options });
                return Promise.resolve({ ok: true });
            }
            return new Promise(() => {}); // actual stimulus loading is supplied below
        },
        PairSync: new Proxy({}, { get: (_, method) => (...args) => { view.syncCalls.push({ method, args }); } }),
        jsPsychHtmlButtonResponse: {}, jsPsychPairTrial: {}, jsPsychFullscreen: {}, jsPsychPreload: {},
    });
    vm.runInContext(read('jspsych/jspsych.js'), context, { filename: 'jspsych.js' });
    const realInit = context.initJsPsych;
    context.initJsPsych = options => {
        view.jsPsych = realInit({ ...options, use_webaudio: false });
        view.jsPsych.run = timeline => { view.timeline = timeline; };
        return view.jsPsych;
    };
    for (const resource of ['experiment_config.js', 'label_similarity.js', 'personality_questionnaire.js']) {
        vm.runInContext(read('resources/' + resource), context, { filename: resource });
    }
    vm.runInContext(INLINE, context, { filename: 'main_social_basic.html' });
    context.runExperiment(context.parseCSV(read('stimuli/concepts.csv')));
    view.context = context;
    view.questionnaire = context.PersonalityQuestionnaire;
    return view;
}

// Independent CSV parser checks the actual exported data, including JSON commas/quotes and umlauts.
function parseCSV(csv) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < csv.length; i++) {
        const char = csv[i];
        if (char === '"') {
            if (quoted && csv[i + 1] === '"') { field += '"'; i++; }
            else quoted = !quoted;
        } else if (char === ',' && !quoted) {
            row.push(field); field = '';
        } else if ((char === '\r' || char === '\n') && !quoted) {
            if (char === '\r' && csv[i + 1] === '\n') i++;
            row.push(field); rows.push(row); row = []; field = '';
        } else field += char;
    }
    if (row.length || field) { row.push(field); rows.push(row); }
    const [columns, ...values] = rows;
    return values.map(values => Object.fromEntries(columns.map((column, i) => [column, values[i]])));
}

// Small form substitute: submission invokes the actual callback, including its fallback validation.
// Native required-field behavior, keyboard focus and layout still require browser verification.
function renderPage(page) {
    const finished = [], inputs = [];
    const error = { textContent: '' }, button = { disabled: false };
    const form = {
        listeners: {},
        addEventListener(type, callback) { this.listeners[type] = callback; },
        querySelector(selector) {
            if (selector === 'button[type="submit"]') return button;
            const match = /^input\[name="([^"]+)"\](:checked)?$/.exec(selector);
            assert.ok(match, 'unexpected form selector: ' + selector);
            return inputs.find(input => input.name === match[1] && (!match[2] || input.checked)) || null;
        },
        submit() {
            const event = { preventDefault() { this.defaultPrevented = true; } };
            this.listeners.submit(event);
            assert.equal(event.defaultPrevented, true);
        },
    };
    const el = {
        set innerHTML(html) {
            this.html = html;
            for (const match of html.matchAll(/<input\b([^>]*)>/g)) {
                const attrs = Object.fromEntries([...match[1].matchAll(/([\w-]+)(?:="([^"]*)")?/g)]
                    .map(attr => [attr[1], attr[2] ?? '']));
                inputs.push({ ...attrs, checked: Object.hasOwn(attrs, 'checked'),
                    focus() { this.focused = true; } });
            }
        },
        get innerHTML() { return this.html; },
        querySelector(selector) {
            if (selector === '#personality-form') return form;
            if (selector === '#personality-error') return error;
            throw new Error('unexpected display selector: ' + selector);
        },
    };
    page.render(el, { finish: data => finished.push(data) });
    return {
        el, form, inputs, error, button, finished,
        select(code, value) {
            for (const input of inputs.filter(input => input.name === code)) input.checked = input.value === String(value);
        },
    };
}

async function run() {
    const checks = [];
    async function check(name, callback) {
        try { await callback(); checks.push(name); }
        catch (error) { error.message = name + ': ' + error.message; throw error; }
    }
    const participant = createHarness();
    const questionnaire = participant.questionnaire;

    await check('all twelve source identifiers, source numbers and exact wordings are preserved', () => {
        assert.deepEqual(plain(questionnaire.items).map(item => [item.code, item.number, item.text]), EXPECTED_ITEMS);
        assert.deepEqual(plain(questionnaire.items).map(item => item.position), EXPECTED_ITEMS.map((_, i) => i + 1));
        assert.deepEqual(plain(questionnaire.items).map(item => item.facet),
            Array(6).fill('Durchsetzungsvermögen').concat(Array(6).fill('Entgegenkommen')));
        assert.deepEqual(plain(questionnaire.scale), EXPECTED_SCALE);
    });

    await check('questionnaire runs only for the participant, after private naming and before the final save', () => {
        for (const role of ['naive', 'confederate']) {
            const view = role === 'naive' ? participant : createHarness(role);
            const blocks = view.timeline.filter(node => node.timeline?.some(trial => trial.data?.phase === 'personality'));
            assert.equal(blocks.length, 1);
            const block = blocks[0];
            assert.equal(block.conditional_function(), role === 'naive');
            assert.equal(block.timeline.length, 2);
            const index = view.timeline.indexOf(block);
            assert.ok(view.timeline.slice(0, index).some(node => node.timeline?.some(trial => trial.data?.phase === 'phase3')),
                'private naming must precede the questionnaire');
            assert.equal(view.timeline[index + 1].data.phase, 'save');
            assert.equal(view.timeline.at(-1).data.phase, 'end');
        }
        assert.match(HTML, /<script\b[^>]*src="resources\/personality_questionnaire\.js"/);
        assert.match(HTML, /<link\b[^>]*href="resources\/personality_questionnaire\.css"/);
    });

    await check('each page carries its six items and the requested scale direction into data', () => {
        const pages = questionnaire.createTimeline(participant.context.jsPsychPairTrial);
        assert.equal(pages.length, 2);
        pages.forEach((page, index) => {
            assert.equal(page.data.questionnaire, 'IPIP-5F30F-R1');
            assert.equal(page.data.questionnaire_page, index + 1);
            assert.equal(page.data.questionnaire_pages, 2);
            assert.equal(page.data.scale_direction, '1=trifft zu;5=trifft nicht zu');
            assert.deepEqual(JSON.parse(page.data.item_metadata), plain(questionnaire.items).slice(index * 6, index * 6 + 6));
            assert.deepEqual(JSON.parse(page.data.scale_labels), EXPECTED_SCALE);
        });
    });

    await check('both pages require six deliberate choices and render five labelled options without defaults', () => {
        questionnaire.createTimeline(participant.context.jsPsychPairTrial).forEach((page, index) => {
            const frame = renderPage(page);
            const items = questionnaire.items.slice(index * 6, index * 6 + 6);
            assert.equal(frame.inputs.length, 30);
            for (const item of items) {
                const group = frame.inputs.filter(input => input.name === item.code);
                assert.deepEqual(group.map(input => input.value), ['1', '2', '3', '4', '5']);
                assert.ok(group.every(input => Object.hasOwn(input, 'required') && !input.checked));
                assert.ok(group.every(input => input['aria-label'].includes(item.text)));
                frame.select(item.code, 3);
            }
            frame.select(items[items.length - 1].code, null);
            frame.form.submit();
            assert.equal(frame.finished.length, 0, 'partial forms cannot finish the page');
            assert.ok(frame.error.textContent.length > 0);
            assert.equal(frame.form.querySelector('input[name="' + items[items.length - 1].code + '"]').focused, true);
            assert.equal(frame.button.disabled, false, 'validation error permits a correction');
            frame.select(items[items.length - 1].code, 5);
            frame.form.submit();
            assert.equal(frame.finished.length, 1);
            assert.equal(frame.button.disabled, true);
            frame.form.submit();
            assert.equal(frame.finished.length, 1, 'repeated submit cannot duplicate a response');
        });
    });

    await check('invalid numeric answers cannot be recorded by the submit callback', () => {
        const page = questionnaire.createTimeline(participant.context.jsPsychPairTrial)[0];
        for (const invalid of ['0', '6', '1.5', 'NaN']) {
            const frame = renderPage(page);
            for (const item of questionnaire.items.slice(0, 6)) frame.select(item.code, 1);
            frame.inputs.find(input => input.name === 'e3_72_R' && input.checked).value = invalid;
            frame.form.submit();
            assert.equal(frame.finished.length, 0, 'invalid response ' + invalid);
            assert.equal(frame.button.disabled, false);
        }
    });

    await check('all raw answers and source metadata survive real CSV export and the final server save', async () => {
        const pages = questionnaire.createTimeline(participant.context.jsPsychPairTrial);
        const syncBefore = participant.syncCalls.length;
        const answers = {};
        pages.forEach((page, index) => {
            const frame = renderPage(page);
            questionnaire.items.slice(index * 6, index * 6 + 6).forEach((item, offset) => {
                const rawValue = [1, 5, 2, 4, 3, 1][offset];
                frame.select(item.code, rawValue);
                answers[item.code] = rawValue;
            });
            frame.form.submit();
            assert.equal(frame.finished.length, 1);
            const result = frame.finished[0];
            assert.deepEqual(plain(result.response), Object.fromEntries(Object.keys(result.response).map(code => [code, answers[code]])));
            for (const [code, value] of Object.entries(result.response)) {
                assert.equal(typeof value, 'number');
                assert.equal(result[code], value, 'code column agrees with raw response');
                assert.equal(value, answers[code], 'suffixes must not trigger unrequested reverse scoring');
            }
            // Write the callback result through the real jsPsych data merger and serializer.
            participant.jsPsych.getProgress = () => ({ current_trial_global: index });
            participant.jsPsych.getCurrentTrial = () => ({ ...page, type: { info: { name: 'pair-trial' } } });
            participant.jsPsych.getTotalTime = () => 1000 + index;
            participant.jsPsych.getCurrentTimelineNodeID = () => '0.0-' + index;
            participant.jsPsych.data.write(result);
        });
        assert.equal(participant.syncCalls.length, syncBefore, 'answering the questionnaire never contacts the partner');
        const rows = parseCSV(participant.jsPsych.data.get().csv());
        assert.equal(rows.length, 2);
        rows.forEach((row, index) => {
            assert.equal(row.pair_id, '123');
            assert.equal(row.role, 'naive');
            assert.equal(row.test_mode, 'true');
            assert.equal(row.phase, 'personality');
            assert.equal(row.questionnaire_page, String(index + 1));
            assert.deepEqual(JSON.parse(row.item_metadata), plain(questionnaire.items).slice(index * 6, index * 6 + 6));
            assert.deepEqual(JSON.parse(row.scale_labels), EXPECTED_SCALE);
            for (const item of questionnaire.items.slice(index * 6, index * 6 + 6)) {
                assert.equal(Number(row[item.code]), answers[item.code]);
                assert.equal(JSON.parse(row.response)[item.code], answers[item.code]);
            }
        });
        const finalSave = participant.timeline.filter(node => node.data?.phase === 'save').at(-1);
        await new Promise(resolve => finalSave.render({ innerHTML: '' }, { finish: resolve }));
        assert.equal(participant.saves.length, 1);
        assert.equal(participant.saves[0].url, 'save_data_test.php');
        assert.deepEqual(parseCSV(participant.saves[0].options.body.get('filedata')), rows);
    });

    return { passed: checks.length, checks };
}

module.exports = { run };
if (require.main === module) run().then(result => console.log(result)).catch(error => { console.error(error); process.exitCode = 1; });
