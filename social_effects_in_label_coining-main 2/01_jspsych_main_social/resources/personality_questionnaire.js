/* Selected IPIP-5F30F-R1 facets. Wording and identifiers: March 2025 manual,
   appendix A3, printed pp. 41 and 44 (PDF pp. 45 and 48).
   The requested response direction is the reverse of the manual's printed p. 8.
   Store raw responses only. _R / _R1 remain part of the original item identifiers.
*/
var PersonalityQuestionnaire = (function () {
    'use strict';

    var items = [
        { code: 'e3_72_R', number: 72, position: 1, facet: 'Durchsetzungsvermögen', text: 'Ich leite gerne andere Personen an.' },
        { code: 'e3_132_R', number: 132, position: 2, facet: 'Durchsetzungsvermögen', text: 'Ich habe eine hohe Überzeugungskraft.' },
        { code: 'e3_222_R', number: 222, position: 3, facet: 'Durchsetzungsvermögen', text: 'Es fällt mir leicht, meinen Anliegen Gehör zu verschaffen.' },
        { code: 'e3_252', number: 252, position: 4, facet: 'Durchsetzungsvermögen', text: 'Gerne übernehme ich die Kontrolle' },
        { code: 'e3_312', number: 312, position: 5, facet: 'Durchsetzungsvermögen', text: 'Führung zu übernehmen, ist eine Stärke von mir.' },
        { code: 'e3_342', number: 342, position: 6, facet: 'Durchsetzungsvermögen', text: 'Ich vertrete meine Meinung mit Nachdruck.' },
        { code: 'a4_109_R1', number: 109, position: 7, facet: 'Entgegenkommen', text: 'Ich widerspreche anderen sehr ungern.' },
        { code: 'a4_169_R1', number: 169, position: 8, facet: 'Entgegenkommen', text: 'Ich tue alles, um einen Konflikt rasch beizulegen.' },
        { code: 'a4_319_R1', number: 319, position: 9, facet: 'Entgegenkommen', text: 'Lieber unterdrücke ich meine Unzufriedenheit, als einen Streit zu riskieren.' },
        { code: 'a4_349_R', number: 349, position: 10, facet: 'Entgegenkommen', text: 'Im Konfliktfall neige ich dazu, die Harmonie wiederherzustellen.' },
        { code: 'a4_379_R', number: 379, position: 11, facet: 'Entgegenkommen', text: 'In Auseinandersetzungen gebe ich meistens nach.' },
        { code: 'a4_409', number: 409, position: 12, facet: 'Entgegenkommen', text: 'Kompromisse sind mir lieber, als recht zu behalten.' },
    ].map(function (item) { return Object.freeze(item); });
    var scale = [
        { value: 1, label: 'trifft zu' },
        { value: 2, label: 'trifft eher zu' },
        { value: 3, label: 'neutral' },
        { value: 4, label: 'trifft eher nicht zu' },
        { value: 5, label: 'trifft nicht zu' },
    ].map(function (option) { return Object.freeze(option); });
    Object.freeze(items);
    Object.freeze(scale);

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function pageHTML(pageItems, pageNumber) {
        return '<section class="personality-questionnaire" aria-labelledby="personality-title">' +
            '<div class="personality-heading"><h2 id="personality-title">Fragen zu deiner Person</h2>' +
            '<span class="personality-page">Seite ' + pageNumber + ' von 2</span></div>' +
            '<p class="personality-instructions">Wie gut treffen die folgenden Aussagen auf dich zu?<br>' +
            'Bitte wähle für jede Aussage eine Antwort.</p>' +
            '<form id="personality-form">' +
            '<table class="personality-table"><caption class="personality-sr-only">' +
            'Aussagen mit einer Antwortskala von 1 (trifft zu) bis 5 (trifft nicht zu)</caption>' +
            '<thead><tr><th scope="col" class="personality-statement-heading">Aussage</th>' +
            scale.map(function (option) {
                return '<th scope="col"><span class="personality-scale-number">' + option.value + '</span>' +
                    '<span class="personality-scale-label">' + option.label + '</span></th>';
            }).join('') + '</tr></thead><tbody>' +
            pageItems.map(function (item) {
                return '<tr><th scope="row" id="personality-item-' + item.code + '">' +
                    '<span class="personality-item-number">' + item.position + '.</span> ' +
                    escapeHTML(item.text) + '</th>' +
                    scale.map(function (option) {
                        return '<td><label class="personality-option">' +
                            '<input type="radio" name="' + item.code + '" value="' + option.value + '" required ' +
                            'aria-label="' + escapeHTML(item.text + ' – ' + option.value + ': ' + option.label) + '">' +
                            '<span class="personality-mobile-label" aria-hidden="true">' + option.value +
                            '<span>' + option.label + '</span></span></label></td>';
                    }).join('') + '</tr>';
            }).join('') + '</tbody></table>' +
            '<div class="personality-footer"><p id="personality-error" role="alert"></p>' +
            '<button type="submit" class="jspsych-btn personality-next">Weiter</button></div>' +
            '</form></section>';
    }

    function createIntroduction(pluginType) {
        return {
            type: pluginType,
            data: { phase: 'instructions', step: 'personality_intro', questionnaire: 'IPIP-5F30F-R1' },
            render: function (el, ctx) {
                el.innerHTML = '<section class="personality-questionnaire personality-introduction" aria-labelledby="personality-intro-title">' +
                    '<h2 id="personality-intro-title">Kurzer Persönlichkeitsfragebogen</h2>' +
                    '<p>Zum Abschluss füllst du einen kurzen Persönlichkeitsfragebogen aus.</p>' +
                    '<p>Auf den folgenden Seiten findest du eine Liste mit Aussagen, die mehr oder weniger auf dich zutreffen können. ' +
                    'Es gibt <strong>keine</strong> richtigen oder falschen Antworten. ' +
                    'Bitte gib an, inwiefern die einzelnen Aussagen auf dich zutreffen.</p>' +
                    '<p>Dafür stehen dir die folgenden Antwortmöglichkeiten zur Verfügung:</p>' +
                    '<ol>' + scale.map(function (option) { return '<li>' + option.label + '</li>'; }).join('') + '</ol>' +
                    '<p>Bitte beantworte jede Aussage, auch wenn du dir bei deiner Antwort nicht ganz sicher bist.</p>' +
                    '<div class="personality-footer"><span></span>' +
                    '<button type="button" class="jspsych-btn personality-next" id="personality-intro-next">Weiter</button></div></section>';
                el.querySelector('#personality-intro-next').addEventListener('click', function () { ctx.finish(); });
            },
        };
    }

    function createTimeline(pluginType) {
        return [items.slice(0, 6), items.slice(6)].map(function (pageItems, index) {
            return {
                type: pluginType,
                data: {
                    phase: 'personality',
                    step: 'questionnaire',
                    questionnaire: 'IPIP-5F30F-R1',
                    questionnaire_version: 'selected-12-v1',
                    questionnaire_page: index + 1,
                    questionnaire_pages: 2,
                    item_metadata: JSON.stringify(pageItems),
                    scale_labels: JSON.stringify(scale),
                    scale_direction: '1=trifft zu;5=trifft nicht zu',
                },
                render: function (el, ctx) {
                    var submitted = false;
                    el.innerHTML = pageHTML(pageItems, index + 1);
                    var form = el.querySelector('#personality-form');
                    form.addEventListener('submit', function (event) {
                        event.preventDefault();
                        if (submitted) return;
                        var response = {};
                        for (var i = 0; i < pageItems.length; i++) {
                            var item = pageItems[i];
                            var checked = form.querySelector('input[name="' + item.code + '"]:checked');
                            var value = checked ? Number(checked.value) : NaN;
                            if (!Number.isInteger(value) || value < 1 || value > 5) {
                                el.querySelector('#personality-error').textContent = 'Bitte beantworte jede Aussage, bevor du fortfährst.';
                                form.querySelector('input[name="' + item.code + '"]').focus();
                                return;
                            }
                            response[item.code] = value;
                        }
                        submitted = true;
                        form.querySelector('button[type="submit"]').disabled = true;
                        // Code-named CSV columns simplify analysis; response retains the page mapping.
                        ctx.finish(Object.assign({ response: response }, response));
                    });
                },
            };
        });
    }

    return Object.freeze({ items: items, scale: scale, createIntroduction: createIntroduction, createTimeline: createTimeline });
})();
