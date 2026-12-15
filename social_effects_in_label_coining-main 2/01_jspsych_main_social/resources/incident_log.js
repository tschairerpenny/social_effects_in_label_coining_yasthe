/* Confederate-only markers live outside the replaceable jsPsych trial display.
 * No calls to PairSync, finishTrial or the response data store. */
var IncidentLog = (function () {
    'use strict';

    // Original 24px line icons. Each category has a short English tooltip and a German report label.
    const categories = [
        ['technical', 'Technical or equipment problem', 'Technische Störung',
            'M14 3h6a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5M12 17v4M8 21h8M13 5l-4 5h6l-4 5'],
        ['interruption', 'External interruption', 'Externe Störung',
            'M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8M10 20a2.5 2.5 0 0 0 4 0M2 8q0-3 2-5M22 8q0-3-2-5'],
        ['script', 'Confederate mistake or script deviation', 'Fehler der eingeweihten Person',
            'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 2h8v5H8zM9 11l6 6M15 11l-6 6'],
        ['suspicion', 'Participant expresses suspicion', 'Verdacht der Versuchsperson',
            'M21 12a9 9 0 1 0-16.7 4.7L3 21l4.3-1.3A9 9 0 0 0 21 12ZM9.5 9.5a2.5 2.5 0 1 1 4 2Q12 12.5 12 14M12 17h.01'],
        ['instructions', 'Participant talks out of turn or ignores instructions', 'Abweichung von der Instruktion',
            'M3 3l18 18M9 5a3 3 0 0 1 6 0v6M9 9v2a3 3 0 0 0 4 2.83M5 10v1a7 7 0 0 0 12 5M19 10v1q0 1-.3 2M12 18v4M9 22h6'],
        ['other', 'Other incident', 'Sonstiges',
            'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12h.1M12 12h.1M16.5 12h.1'],
    ];
    const screens = {
        waiting_for_start: 'Warten auf den Bildstart', label_entry: 'Begriffseingabe',
        waiting_for_label: 'Warten auf den Begriff', discussion: 'Diskussion',
        waiting_for_discussion: 'Warten nach der Diskussion', choice: 'Private Wahl',
        waiting_for_choice: 'Warten auf die Wahl', reveal: 'Anzeige der Wahl',
        waiting_for_instructions: 'Warten nach der Anleitung', decision: 'Richtig oder falsch',
        feedback: 'Rückmeldung', waiting_for_feedback: 'Warten nach der Rückmeldung',
    };

    function eventID() {
        // getRandomValues is also available on the lab's plain HTTP LAN connection.
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }

    async function request(session, action, fields) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch('incidents.php', {
                method: 'POST', cache: 'no-store', signal: controller.signal, keepalive: action === 'mark',
                body: new URLSearchParams(Object.assign({ action }, session, fields)),
            });
            if (!response.ok) throw new Error(String(response.status));
            const data = await response.json();
            if (!data.ok || (action !== 'mark' && !Array.isArray(data.events))) throw new Error('Invalid response');
            return data.events;
        } finally {
            clearTimeout(timeout);
        }
    }

    // Only unacknowledged live markers are cached. Notes and PINs never enter local storage.
    function markerQueue(session, onStatus) {
        const prefix = 'social-marker:' + location.pathname + ':' + session.test + ':';
        const pending = new Map();
        function currentItems() {
            return Array.from(pending.values()).filter(item =>
                item.session.start === session.start && item.session.pair === session.pair);
        }
        async function send(item) {
            const key = prefix + item.event.id;
            try {
                await request(item.session, 'mark', { event: JSON.stringify(item.event) });
            } catch (error) {
                if (pending.get(key) !== item) return;
                if (item.session.start === session.start) onStatus('retry');
                item.retry = setTimeout(() => send(item), 4000);
                return;
            }
            // A category can arrive before the first request finishes. Only the latest
            // version of this ID may remove the backup, including across browser tabs.
            if (pending.get(key) !== item) return;
            pending.delete(key);
            try {
                if (localStorage.getItem(key) === item.stored) localStorage.removeItem(key);
            } catch (_) { /* Browser storage disabled. */ }
            if (item.session.start === session.start && !currentItems().length) onStatus('saved');
        }
        function enqueue(target, event) {
            const key = prefix + event.id;
            const old = pending.get(key);
            if (old) clearTimeout(old.retry);
            const stored = JSON.stringify({ pair: target.pair, start: target.start, event });
            const item = { session: target, event, stored };
            pending.set(key, item);
            try { localStorage.setItem(key, stored); } catch (_) { /* Still retry in memory. */ }
            if (target === session) onStatus('pending');
            send(item);
        }
        // Recover interrupted runs on the next confederate launch in the same mode.
        try {
            for (const key of Object.keys(localStorage)) {
                if (!key.startsWith(prefix)) continue;
                try {
                    const { pair, start, event } = JSON.parse(localStorage.getItem(key));
                    if (key === prefix + event.id) enqueue({ pair, start, test: session.test }, event);
                } catch (_) { /* Ignore corrupt entries without disrupting the experiment. */ }
            }
        } catch (_) { /* Browser storage disabled. */ }
        return {
            mark: event => enqueue(session, event),
            pending: () => currentItems().length > 0,
        };
    }

    function iconButton(path, label) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', label);
        // All paths here are fixed constants, never free text or server values.
        button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
        return button;
    }

    function create({ pair, start, test, concepts, jsPsych }) {
        const session = { pair, start, test: test ? '1' : '0' };
        const bar = document.createElement('div');
        bar.id = 'incident-tools';
        const flag = iconButton('M5 22V4c5-5 9 4 15-1v11c-6 5-10-4-15 1', 'Mark incident');
        flag.id = 'incident-flag';
        flag.setAttribute('aria-controls', 'incident-menu');
        const menu = document.createElement('div');
        menu.id = 'incident-menu';
        bar.append(flag, menu);
        let context, openEvent, flash;
        const queue = markerQueue(session, status => {
            clearTimeout(flash);
            flag.dataset.status = status;
            flag.title = status === 'retry' ? 'Save pending. Retrying automatically.' : 'Mark incident';
            if (status === 'saved') flash = setTimeout(() => { delete flag.dataset.status; }, 850);
        });

        function closeMenu() {
            openEvent = null;
            menu.hidden = true;
            flag.setAttribute('aria-expanded', 'false');
        }
        closeMenu();
        // Mouse clicks keep focus and selection in the label field.
        bar.addEventListener('mousedown', e => e.preventDefault());
        flag.addEventListener('click', () => {
            if (openEvent) return closeMenu();
            openEvent = Object.assign({}, context, {
                timestamp: Date.now(), elapsed_ms: Math.max(0, Math.round(jsPsych.getTotalTime())),
                id: eventID(), category: null,
            });
            queue.mark(openEvent);
            flag.setAttribute('aria-expanded', 'true');
            menu.hidden = false;
        });
        for (const [value, tooltip, , path] of categories) {
            const button = iconButton(path, tooltip);
            button.dataset.category = value;
            button.title = tooltip;
            button.addEventListener('click', () => {
                if (!openEvent) return;
                queue.mark(Object.assign({}, openEvent, { category: value }));
                closeMenu();
            });
            menu.append(button);
        }
        function outside(e) {
            if (openEvent && !bar.contains(e.target)) closeMenu();
        }
        function escape(e) {
            if (e.key === 'Escape') closeMenu();
        }
        function hide() {
            closeMenu();
            bar.remove();
            document.removeEventListener('click', outside, true);
            document.removeEventListener('keydown', escape);
        }
        return {
            setContext(next) {
                context = next;
                // jsPsych builds the display at run(), after this logger is created.
                if (!bar.isConnected) {
                    jsPsych.getDisplayContainerElement().append(bar);
                    document.addEventListener('click', outside, true);
                    document.addEventListener('keydown', escape);
                }
            },
            hide,
            showAccess() {
                hide();
                const access = iconButton('M5 12h.2M12 12h.2M19 12h.2', 'Weitere Optionen');
                access.id = 'session-options';
                access.addEventListener('click', () => unlock(session, concepts, queue));
                jsPsych.getDisplayContainerElement().append(access);
            },
        };
    }

    // The browser may defer a native close event while the tab is in the background.
    function dismiss(dialog) {
        dialog.close();
        dialog.remove();
    }

    // Until the server verifies the PIN, leave the unattended screen and prompt neutral.
    function unlock(session, concepts, queue) {
        const dialog = document.createElement('dialog');
        dialog.className = 'session-dialog';
        dialog.setAttribute('aria-labelledby', 'session-heading');
        dialog.innerHTML =
            '<form autocomplete="off" method="dialog">' +
                '<h2 id="session-heading">Zugangscode eingeben</h2>' +
                '<input type="password" aria-label="Zugangscode" autocomplete="one-time-code" ' +
                    'inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autofocus>' +
                '<p role="alert"></p>' +
                '<footer><button type="button">Abbrechen</button><button type="submit">Bestätigen</button></footer>' +
            '</form>';
        document.body.append(dialog);
        dialog.oncancel = e => { e.preventDefault(); dismiss(dialog); };
        dialog.querySelector('button').onclick = () => dismiss(dialog);
        const field = dialog.querySelector('input');
        const submit = dialog.querySelector('[type=submit]');
        const warning = dialog.querySelector('[role=alert]');
        dialog.querySelector('form').onsubmit = async e => {
            e.preventDefault();
            if (submit.disabled) return;
            if (queue.pending()) {
                warning.textContent = 'Daten werden noch gespeichert. Bitte versuche es gleich erneut.';
                return;
            }
            const pin = field.value;
            field.value = '';
            submit.disabled = true;
            warning.textContent = '';
            try {
                const events = await request(session, 'review', { pin });
                if (dialog.open) showReport(dialog, session, concepts, events, pin);
            } catch (error) {
                warning.textContent = error.message === '403' ? 'Zugangscode ungültig.' :
                    'Der Server ist nicht erreichbar. Bitte versuche es erneut.';
                submit.disabled = false;
                field.focus();
            }
        };
        dialog.showModal();
    }

    function describe(event) {
        if (event.phase === 'instructions') {
            return { intro: 'Einführung', phase1: 'Anleitung zu Teil 1', phase2: 'Anleitung zu Teil 2' }[event.step];
        }
        const items = [];
        if (event.phase === 'phase1') items.push('Teil 1');
        if (event.phase === 'phase2') items.push('Teil 2');
        if (event.concept_nr) items.push('Bild ' + event.concept_nr);
        if (event.attempt) items.push('Versuch ' + event.attempt);
        if (!event.manual) items.push(screens[event.screen] || event.screen);
        return items.join(' · ');
    }

    function eventRow(event, index, concepts, added) {
        const row = document.createElement('article');
        row.innerHTML =
            '<div class="incident-summary"><img hidden alt=""><div><h3></h3><span></span></div></div>' +
            '<div class="incident-fields">' +
                '<label>Kategorie<select name="category"><option value="">Nicht zugeordnet</option></select></label>' +
                '<label>Schwerwiegend?<select name="serious"><option value="">Nicht beurteilt</option>' +
                    '<option value="yes">Ja</option><option value="no">Nein</option></select></label>' +
                '<label><input name="accidental" type="checkbox"> Versehentlich markiert</label>' +
            '</div>' +
            '<details><summary>Anmerkung (optional)</summary>' +
                '<textarea aria-label="Anmerkung" maxlength="2000" rows="3" ' +
                    'placeholder="Was ist passiert? Bitte keine Namen angeben."></textarea></details>';
        const time = new Date(event.timestamp).toLocaleTimeString('de-DE');
        row.querySelector('h3').textContent = 'Vorfall ' + index + ' · ' +
            (event.manual ? 'Nachgetragen um ' : '') + time;
        const thumbnail = row.querySelector('img');
        function displayContext() {
            const concept = concepts.find(c => c.concept_nr === event.concept_nr);
            thumbnail.hidden = !concept;
            if (concept) thumbnail.src = concept.image;
            row.querySelector('.incident-summary span').textContent = describe(event);
        }
        displayContext();
        if (added) {
            // These are recollections. Preserve the time of the report separately from any
            // approximate incident time the confederate describes in the optional note.
            const context = document.createElement('div');
            context.className = 'incident-fields';
            context.innerHTML =
                '<label>Abschnitt<select name="phase"><option value="unknown">Unbekannt</option>' +
                    '<option value="phase1">Teil 1</option><option value="phase2">Teil 2</option></select></label>' +
                '<label>Bild<select name="concept"><option value="">Unbekannt</option></select></label>';
            const picture = context.querySelector('[name=concept]');
            for (const c of concepts) picture.add(new Option('Bild ' + c.concept_nr, c.concept_nr));
            context.onchange = () => {
                const concept = concepts.find(c => c.concept_nr === Number(picture.value));
                event.phase = context.querySelector('[name=phase]').value;
                event.concept_nr = concept ? concept.concept_nr : null;
                event.concept_id = concept ? concept.concept_id : null;
                displayContext();
            };
            row.querySelector('.incident-fields').before(context);
        }
        const category = row.querySelector('[name=category]');
        for (const [value, , label] of categories) category.add(new Option(label, value));
        category.value = event.category || '';
        const serious = row.querySelector('[name=serious]');
        serious.value = event.serious_incident === null ? '' : event.serious_incident ? 'yes' : 'no';
        const accidental = row.querySelector('[name=accidental]');
        accidental.checked = event.accidental;
        const note = row.querySelector('textarea');
        note.value = event.comment;
        row.querySelector('details').open = added || !!event.comment;
        return {
            row,
            read: () => Object.assign({}, event, {
                category: category.value || null, accidental: accidental.checked,
                serious_incident: serious.value ? serious.value === 'yes' : null,
                comment: note.value,
            }),
        };
    }

    function showReport(dialog, session, concepts, events, pin) {
        dialog.classList.add('incident-report');
        dialog.innerHTML =
            '<form autocomplete="off" method="dialog">' +
                '<header><h2 id="session-heading">Versuchsprotokoll</h2><span></span></header>' +
                '<section><p>Keine Vorfälle erfasst.</p></section>' +
                '<p role="alert"></p>' +
                '<footer><button type="button" class="incident-add">+ Vorfall nachtragen</button>' +
                    '<button type="button" class="incident-cancel">Abbrechen</button>' +
                    '<button type="submit">Speichern und abschließen</button></footer>' +
            '</form>';
        const form = dialog.querySelector('form');
        const list = form.querySelector('section');
        const add = form.querySelector('.incident-add');
        const rows = [];
        function append(event, added) {
            const item = eventRow(event, rows.length + 1, concepts, added);
            rows.push(item);
            list.querySelector('p').hidden = true;
            list.append(item.row);
            if (added) item.row.querySelector('select').focus();
        }
        form.querySelector('header span').textContent = 'Paar ' + session.pair +
            (session.test === '1' ? ' · Testmodus' : '');
        events.sort((a, b) => a.timestamp - b.timestamp).forEach(event => append(event, false));
        add.onclick = () => {
            append({
                id: eventID(), timestamp: Date.now(), elapsed_ms: null, manual: true,
                phase: 'unknown', step: 'manual', screen: 'manual', concept_nr: null,
                concept_id: null, attempt: null, category: null, serious_incident: null,
                accidental: false, comment: '',
            }, true);
        };
        form.querySelector('.incident-cancel').onclick = () => dismiss(dialog);
        let saving = false;
        dialog.oncancel = e => {
            e.preventDefault();
            if (!saving) dismiss(dialog);
        };
        form.onsubmit = async e => {
            e.preventDefault();
            if (saving) return;
            saving = true;
            const warning = form.querySelector('[role=alert]');
            warning.textContent = '';
            form.inert = true;
            try {
                await request(session, 'save', { pin, events: JSON.stringify(rows.map(item => item.read())) });
                dismiss(dialog);
            } catch (_) {
                warning.textContent = 'Speichern fehlgeschlagen. Die Eingaben bleiben erhalten. Bitte erneut versuchen.';
                form.inert = false;
                saving = false;
            }
        };
        dialog.querySelector('h2').tabIndex = -1;
        dialog.querySelector('h2').focus();
    }

    return { create };
})();
