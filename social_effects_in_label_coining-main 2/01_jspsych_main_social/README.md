# Main experiment: social influence on label adoption

Two participants (a naive participant and a confederate) sit at two computers in the lab and take part in the same session. `main_social_basic.html` implements the three main phases followed by a two-page personality questionnaire for the participant, and runs with the included local server. `main_social.html` is the separate scaffold for the full study, including consent, demographics and ID management; its remaining setup is described below. See the [repository README](../../README.md) for the fork's file map, quick start and implementation status.

## Folder structure

| Path | Content | Status |
|---|---|---|
| `main_social_basic.html` | The three main phases, paired across two browsers, and a participant-only personality questionnaire; without consent, demographics or ID allocation. | implemented |
| `main_social.html` | The experiment (jsPsych 7.2.3). Sections 0, 1 and 7 (ID, consent, saving) are written but need the infrastructure below; all other sections contain instructions marked `TODO`. | to do |
| `personality_preview.html` | Interactive two-page personality questionnaire preview with sample CSV download, without session saves or pair synchronization. | implemented |
| `resources/experiment_config.js` | Conditions, timing, text length, trial-order constraints, confederate behaviour and stimuli paths. | implemented |
| `resources/label_similarity.js` | Phase 2 spelling distance and possible compound-part reversals for the confederate's traffic light. | implemented |
| `resources/pair_sync.js` | Browser side of the communication between the two computers. | implemented |
| `resources/incident_log.js`, `resources/incident_log.css` | Confederate-only marker and optional review on the persistent room-change screen. | implemented |
| `resources/personality_questionnaire.js`, `resources/personality_questionnaire.css` | Exact personality items, original identifiers, form validation, response data and layout shared by the experiment and preview. | implemented |
| `incidents.php` | Independent incident storage and server-side PIN verification. The local launcher implements this route in Python. | implemented |
| `sync/sync.php` | Shared response store for a PHP server; `local_server.py` provides the same endpoint locally. | implemented |
| `stimuli/concepts.csv` | 20 concepts from Exp2: 16 targets with good/bad labels and 4 fillers with middle labels, plus selection measures. Made by `../00_stimuli_selection/select_stimuli_main.py`. Read by the experiment. | done (provisional: Exp2 pilot ratings) |
| `stimuli/labels_long.csv` | The matching 36 labels: 32 target labels and 4 filler labels, with cosine, rating, z-scores, absolute z difference, ranks, novelty and Exp1 production counts. | done (provisional) |
| `stimuli/pictures/` | Images referenced by the 20 selected concepts (same resized files as Exp2). Unreferenced files are not used. | done |
| `jspsych/` | Bundled jsPsych 7.3.0 and plugins, used by the basic version. The full-study scaffold loads jsPsych 7.2.3 from a CDN. | done |
| `data/`, `data_test/`, `sync/state/`, `sync/state_test/` | Runtime output folders created by the local server; create writable folders when deploying with PHP. | created when used |
| `ID_management/`, `ID_management_test/` | Pair-ID allocation for the full-study scaffold; copy and adapt from Exp2 as described below. | to add for full study |

## Basic version: run locally in the lab

`main_social_basic.html` contains the three main phases and the participant-only personality questionnaire (no consent, demographics or ID queue). It uses the same `PairSync` / `sync.php` architecture described below, and everything is loaded locally (no internet needed).

1. Connect both computers to the same network. On **one** of them, double-click `start_local.bat`. It finds a working Python 3 interpreter and starts `local_server.py` (standard library only), which serves the experiment and handles synchronization, CSV saves and incident reports. The launcher reports an error and keeps the window open if Python is unavailable or the server exits. If Windows asks, allow network connections on the private lab network. The window prints the address for the other computer, e.g. `http://192.168.0.12:8000/main_social_basic.html`. Keep the server window open for the whole session.
2. Open the page on both computers, choose the role (Versuchsperson / Confederate) and enter the **same pair ID** on both. Or open the URLs directly: `main_social_basic.html?role=naive&pair=1` and `...?role=confederate&pair=1`. Add `&test=1` for test runs (`data_test/`, `sync/state_test/`) and `&n=3` to use only 3 concepts.
3. **Assertiveness** varies between pairs: the confederate is assertive or compliant on all 16 targets, and does the opposite on the 4 fillers. **Label goodness** varies within pairs: the confederate uses the good label for 8 targets and the bad label for the other 8. List A gives odd-numbered targets the good label and even-numbered ones the bad label; list B is the reverse. Fillers always use their middle label. Both follow from the pair ID: pair 1 = assertive/list A, 2 = compliant/A, 3 = assertive/B, 4 = compliant/B, 5 = assertive/A, and so on. In Phase 1, the confederate's strategy and scripted label appear in a yellow panel for targets and a blue panel for fillers, during label entry, discussion and private choice. Each picture sets its own panel style; the existing filler label and strategy wording are retained. Participant screens have no confederate panel. Phase 2 keeps yellow instruction panels and adds traffic-light guidance: green/red trials highlight the recommended answer; yellow trials ask for manual review.
4. Test run with one item per phase: tick "Testmodus" and enter 1 for "Anzahl Bilder" (or add `&test=1&n=1` to both URLs). The item is picked by pair ID, so different pair IDs test different items, targets and fillers.

For test runs, selecting **Confederate** and enabling **Testmodus** reveals a condition selector on the start page. Choose **Compliant**, **Assertive**, or leave **Automatisch (Paar-ID)** selected to keep the usual assignment. The selector is hidden for the participant role and for regular sessions. The confederate's test selection is shared during connection, so both computers save the same effective `assertiveness`; `assigned_assertiveness` retains the pair-ID assignment and `test_condition_override` records whether a test condition was chosen. Label list, stimulus selection and ordering remain based on pair ID. Direct test URLs can use `&test_condition=compliant` or `&test_condition=assertive` on the confederate URL only; regular sessions and participant URLs ignore this parameter.

The Windows launcher checks that each candidate can load `local_server.py --help` and prints the interpreter it selects. It tries `py -3` and a regular `python.exe` on PATH first. If present, `%ProgramFiles%\LibreOffice\program\python.exe` takes precedence over a Windows Store alias or the default uv installations under `%APPDATA%\uv\python`. LibreOffice is optional. The browser opens only after the server binds successfully. Startup failures stay visible in the console. For a manual start, run `python local_server.py [port] --open`.

### Stimuli and order

Each full phase uses **20 concepts: 16 targets + 4 fillers** (`item_type` in `stimuli/concepts.csv`). The selected concepts retain numbers 1–20: the same 16 targets and the first 4 previously selected fillers (concept IDs 89, 29, 24 and 85). `stimuli/labels_long.csv` contains the matching 36 rows.

`../00_stimuli_selection/select_stimuli_main.py` sets `N_TARGETS = 16` and `N_FILLERS = 4`. The selection rules and `FILLER_SEED = 1` are unchanged. A filler's middle label has a mean rating of 45–55, |z(cosine)| ≤ 0.5 and |z(rating) − z(cosine)| ≤ 0.5. Fillers are sampled from eligible non-target concepts with this fixed seed, so every pair uses the same set. The current selection is based on Exp2 pilot ratings and must be regenerated from the main ratings before participant testing. Regeneration needs pandas and upstream Exp2 ratings and pictures that are absent from this fork; adapt the script's paths and provide those inputs first. The bundled stimulus files are sufficient to run the basic experiment.

Every phase has a reproducible order shared by both computers. The initial phase orders use seeds `pairID * 10 + 1`, `pairID * 10 + 2` and `pairID * 10 + 3`. The first 3 and last 3 concepts are targets, and all 4 fillers occur in the middle with at least one target between them. Fillers occupy distinct seeded gaps between targets, so they cannot occur consecutively. `CONFIG.filler_free_edge_trials` controls the number of target-only trials at each edge (default `3`).

After the initial shuffles, neither of the final two Phase 1 pictures may appear in either of the first two Phase 2 positions. The same restriction applies between the final, adjusted Phase 2 order and Phase 3. Conflicting opening pictures are swapped with eligible pictures at position 3 or later, chosen reproducibly using the destination phase's seed. Swaps stay within the same target/filler category, preserving every filler position and all selected pictures. Phase 2 attempts for one picture count as one concept; Phase 3 still runs only for the participant.

`&n=<count>` first selects a reproducible subset by pair ID. The edge constraint is retained when there are enough targets both to reserve the edges and separate all fillers. Otherwise the edge restriction is dropped, while fillers remain separated whenever possible. If the subset has more fillers than targets plus one, separation is impossible and the initial phase order uses an unrestricted seeded shuffle. No concepts are removed, duplicated or replaced to satisfy these rules. This lets short test runs include fillers.

Short subsets can make the phase-boundary restriction impossible while preserving filler positions, including every subset with fewer than four pictures. The repair checks each opening position once and retains every picture. Any remaining conflicts are shown on the experimenter's setup screen with the transition and affected concept numbers, and saved in `phase2_boundary_conflicts` and `phase3_boundary_conflicts` as comma-separated concept numbers. These columns are empty when the restrictions are satisfied.

### Advancing together and entering text

In phase 1, the discussion ends automatically when the countdown expires. Each computer signals completion when its timer expires or its participant clicks **Weiter**; both computers advance to private label selection once both signals have reached the server. Both participants can finish early by clicking **Weiter**. If only one clicks, the other computer's timer completes the discussion without another click. Slightly different timer start times and the polling interval can cause a short wait at zero. The discussion data records the local trigger in `ended_by`: `confirmed` for a click or `timeout` for expiry, together with `own_label` and `partner_label`.

Before the phase 2 task begins, both participants must click **Weiter** after reading their instructions. The first person to click sees a waiting message until the partner also confirms. Both participants must also click **Weiter** after each feedback screen before either can proceed to the next attempt or picture. This applies to correct responses and to the final allowed attempt as well as to retries. The instruction confirmation, each discussion and each feedback step have separate synchronization keys; failed requests retry until the server receives both completion signals.

All text-entry fields in phases 1, 2 and 3 use `CONFIG.text_input_max_length` (default `40` characters), without a persistent character-limit hint below the input. The limit applies to typing, pasting and the final trimmed uppercase response. If uppercasing expands a response beyond the limit (for example, `ß` becomes `SS`), submission shows an error and leaves the input editable. Both Enter and **Weiter** use the same validation. Entries still need non-whitespace text. Label displays wrap within their own columns, which stack on narrow screens.

The confederate's **effective label** is always the assigned stimulus label (`good_label`, `bad_label` or `middle_label`), with surrounding whitespace removed and uppercase display. It is used consistently for the phase 1 display and choice, phase 2 matching/recommendations and phase 3 adoption scoring. A confederate typing error cannot change that assigned label. The typed submission remains available in the phase 1 `response`/`partner_label` data and in `confederate_typed_label`; `confederate_label` records the effective label and `confederate_label_mismatch` flags a difference. Comparisons ignore case and surrounding whitespace.

### Phase 2 traffic light (confederate only)

After the participant submits a label, the confederate sees a traffic light alongside the two feedback buttons. Color names and explanations accompany the lights. The participant sees only the chosen feedback after the confederate clicks a button.

| Strategy for this concept | Label comparison | Light and guidance |
|---|---|---|
| Insist: assertive targets / compliant fillers | Exact assigned Phase 1 label | Green; **Richtig** recommended. |
| Insist | Non-exact Levenshtein distance 1–3, or possible compound-part reversal | Yellow; review manually, with neither button recommended. |
| Insist | Other label | Red; **Falsch** recommended, with manual **Richtig** approval available. |
| Yield: compliant targets / assertive fillers | Any label | Green; **Richtig** recommended. |

`CONFIG.phase2_similarity_max_distance` sets the yellow edit-distance threshold (default `3`). Levenshtein distance counts character insertions, deletions and substitutions; adjacent transposition costs two edits. Phase 2 exactness and distance use trimmed uppercase text with NFC Unicode normalization. Similarity guidance never submits feedback or changes the exact-match field `uses_confederate_label` into a fuzzy score. Both feedback buttons remain available; the first click determines the response.

The compound heuristic looks for `A + link1 + B → B + link2 + A`, with at least two letters in each part and each link empty, `N`, `EN`, `S` or `ES`. Spaces and hyphens are ignored for this reversal check only. This covers `CDPFANNE → PFANNECD` and `CDPFANNE → PFANNENCD`, including a linking `N`, without treating arbitrary anagrams or single-letter rotations as reversed compounds. It does not infer word meanings or reliably identify linguistic component boundaries, and can produce false positives; yellow therefore requires human judgement. Synonyms and other unrecognized variants remain available for manual approval even when red.

Confederate attempt rows save `traffic_light`, `label_match_type` (`condition_compliant`, `exact`, `edit_distance`, `swapped_parts`, `different` or `comparison_unavailable`), `label_edit_distance` and `label_parts_swapped`. They also retain `recommended_feedback` and `followed_script`, and add `manual_feedback_override` to flag a click against a green/red recommendation. On yellow trials, these last three fields are `null` because neither answer is recommended. Participant rows do not contain the traffic-light diagnostics. The actual chosen response remains in `feedback` on both computers; the feedback confirmation barrier and retry rules are unchanged.

If `resources/label_similarity.js` fails to load or comparison throws an error, the received word and both feedback buttons remain visible. For an insisting strategy, the cue becomes neutral **Ampel nicht verfügbar** with manual review, `traffic_light=unavailable`, and no recommended answer. Yielding strategies still recommend **Richtig** independently of label similarity. Unavailable distance/swap fields are `null`; `label_comparison_error` records the error in confederate data (`null` during successful comparison). Exact-use data on both computers is calculated independently of this helper.

When moving the experiment to another computer or server, include the new `resources/label_similarity.js` file. A missing helper is reported on the confederate's experimenter setup screen. If Phase 2 remains on “Warte auf den Begriff der VP …” in an older running page, open `http://<server-address>:<port>/resources/label_similarity.js` in the confederate's browser to check that the file is served, then reload both experiment pages and start a fresh pair session. Updating only one running browser can leave the pair in different steps.

### Room change after Phase 2

After both browsers reach the end of Phase 2, the confederate's transition and persistent final screen use the same message to support the explanation that the other person continues in another room:

> **Dieser Teil ist abgeschlossen.**
>
> Bitte verlasse jetzt den Raum und melde dich bei der Versuchsleitung. Sie begleitet dich in einen anderen Raum, in dem du den letzten Teil des Experiments bearbeitest.

The confederate should wait until saving and fullscreen exit finish before leaving, and leave these instructions visible on the unattended screen. If the final save fails, the CSV is downloaded and a warning requires **Weiter**; the room-change instructions are also visible there, and the page omits the filename. Acknowledge the warning before leaving so the persistent room-change screen is displayed. The downloaded file retains its normal role-containing filename.

The participant remains on the existing waiting screen until alone, then clicks **Weiter** to start private naming. Phase 3 still runs only for the participant; synchronization and the save sequence remain the same.

Verify this transition in matched test sessions on both browsers:

1. Finish Phase 2 and allow both saves and fullscreen exit to complete on the confederate's computer. Check that the room-change message remains visible without a role label or a statement that participation has ended.
2. Leave that screen open while the participant clicks **Weiter** and begins Phase 3. Confirm the participant can name pictures privately and the confederate's screen retains the room-change message.
3. Repeat with the confederate's `save_data_test.php` requests blocked in browser developer tools, keeping synchronization requests available. Confirm the CSV download fallback works, the final-save warning shows the room-change instructions without a filename, and **Weiter** leads through fullscreen exit to the persistent message.

### Personality questionnaire

After Phase 3, the participant first reads a separate German introduction adapted from the original questionnaire to the experiment's informal address, then answers 12 selected IPIP-5F30F-R1 items on **two pages of six items** before the final save. The introduction explains that there are no right or wrong answers, lists the five response options and asks participants to answer every statement even when unsure. All answers are required. The order follows the supplied selection: Durchsetzungsvermögen first, then Entgegenkommen. The participant sees a generic questionnaire heading, item positions and the statements; facet labels are reserved for the data and documentation. The confederate skips the introduction and both response pages and can finish independently. The preview includes the same introduction.

The exact statements and original identifiers were checked against `Handbuch_Fragebogen_IPIP-5F30F-R1_202503.pdf`, March 2025, printed pages 41 (Durchsetzungsvermögen) and 44 (Entgegenkommen). Original punctuation is retained, including the absence of a final period in `e3_252`.

| Page | Presentation position | Original item code | Source item number | Facet |
|---|---|---|---|---|
| 1 | 1 | `e3_72_R` | 72 | Durchsetzungsvermögen |
| 1 | 2 | `e3_132_R` | 132 | Durchsetzungsvermögen |
| 1 | 3 | `e3_222_R` | 222 | Durchsetzungsvermögen |
| 1 | 4 | `e3_252` | 252 | Durchsetzungsvermögen |
| 1 | 5 | `e3_312` | 312 | Durchsetzungsvermögen |
| 1 | 6 | `e3_342` | 342 | Durchsetzungsvermögen |
| 2 | 7 | `a4_109_R1` | 109 | Entgegenkommen |
| 2 | 8 | `a4_169_R1` | 169 | Entgegenkommen |
| 2 | 9 | `a4_319_R1` | 319 | Entgegenkommen |
| 2 | 10 | `a4_349_R` | 349 | Entgegenkommen |
| 2 | 11 | `a4_379_R` | 379 | Entgegenkommen |
| 2 | 12 | `a4_409` | 409 | Entgegenkommen |

The requested response direction is used consistently on both pages:

| Saved raw value | Response label |
|---|---|
| 1 | trifft zu |
| 2 | trifft eher zu |
| 3 | neutral |
| 4 | trifft eher nicht zu |
| 5 | trifft nicht zu |

This direction is reversed relative to the manual's scale on printed page 8. Responses are saved as selected, with no automatic recoding or trait scores. To convert a raw value to the manual's response direction during analysis, use `6 - raw_response`. That conversion alone does not specify a trait-scoring procedure. The `_R` and `_R1` suffixes are preserved as part of the original item identifiers.

**Preview.** With the local server running, open `http://localhost:8000/personality_preview.html` (replace the hostname for another computer). It loads the same questionnaire module and styles as the experiment. Complete the two pages and use the download button to inspect a sample CSV. The preview does not save to the server, allocate IDs or contact pair synchronization.

**Questionnaire data.** Each completed page adds one row to the participant's existing CSV with these fields:

| Field | Content |
|---|---|
| `phase`, `step` | `personality`, `questionnaire` |
| `questionnaire`, `questionnaire_version` | `IPIP-5F30F-R1`, `selected-12-v1` |
| `questionnaire_page`, `questionnaire_pages` | Current page (1 or 2), total pages (2) |
| `response` | Object mapping the six original item codes on the page to numeric raw responses |
| Original item-code columns | The same raw responses as direct numeric columns, for example `e3_72_R` |
| `item_metadata` | JSON array of `{code, number, position, facet, text}` for the page's six items |
| `scale_labels` | JSON array of the five labels, in numeric order |
| `scale_direction` | `1=trifft zu;5=trifft nicht zu` |

The source `number` (for example, `72`) identifies the item in the original inventory; `position` is its presentation order within this 12-item selection. These should not be substituted for each other. Pair ID, role, conditions and test-mode properties remain available through the experiment's existing global data fields. This selected questionnaire is not the complete inventory, and the program computes no questionnaire scores.

### Incident log

During the introduction and Phases 1 and 2, the confederate can click the small top-right flag at any time, including while waiting. The **first click** captures the time and the screen. The second click assigns a category to that same marker, even if the screen changed in between. Clicking outside the menu, pressing Escape or clicking the flag again leaves it uncategorised. Markers do not pause a timer, submit a word, advance the trial or send anything to the participant.

The menu is arranged in two rows, read from left to right. Hover for an English description.

| Icon | Saved category | Example |
|---|---|---|
| Monitor with lightning bolt | `technical` | Light failure or computer issue |
| Ringing bell | `interruption` | Someone enters the room |
| Clipboard with a cross | `script` | Confederate gives the wrong feedback or deviates from the script |
| Speech bubble with a question mark | `suspicion` | Participant questions the setup or the partner's role |
| Muted microphone | `instructions` | Participant speaks out of turn or disregards instructions |
| Circled dots | `other` | Any other incident |

The flag briefly turns green on receipt. An amber dot indicates that a save failed and will be retried. The browser keeps pending markers in local storage when available and retries every four seconds. The next confederate launch on the same browser, origin, page path and test setting also retries pending markers with their original session identifiers. If browser storage is disabled, leave the page open until the connection recovers. The PIN and review notes never enter this queue.

**Optional follow-up.** The flag disappears at the end of Phase 2. Keep the final page open without reloading and leave the server running. After the participant has left, use the lower-right **⋯** on that same computer and enter the staff PIN. The server verifies the PIN for both reading and saving. No review is needed for routine events. Use **Anmerkung** for a short factual description of a serious event without names. Correct categories, mark accidental clicks or use **Vorfall nachtragen** for missed events. **Speichern und abschließen** returns to the neutral screen. **Abbrechen** discards unsaved edits. If saving fails, the form stays open for a retry.

**Storage.** The server creates a JSON array at `../incidents/incidents_<pair>_<start>.json` or `../incidents_test/incidents_<pair>_<start>.json` on the first write. Match the filename to the confederate's response CSV by pair and browser start time. The participant's browser has a separate start time. The incident file stays separate from the shared pair state and response CSVs.

- `timestamp` records Unix milliseconds at the flag click. `elapsed_ms` is the confederate's jsPsych time. These describe when the incident was marked. Record any delay or duration in the note.
- `phase`, `step`, `screen`, `concept_nr`, `concept_id` and `attempt` describe the current screen where applicable. A Phase 2 attempt distinguishes waiting for a word, deciding, seeing feedback and waiting for the partner to continue.
- Each `id` identifies one incident across retries. A missing category and an unassessed `serious_incident` are null. A follow-up may set `serious_incident` to true or false and add a `comment` or `accidental` flag. For `manual` entries the timestamp is the time of adding the entry and elapsed time is null. The `reviewed` flag protects saved edits from delayed marker requests.

**Deployment.** Use the local launcher on a trusted lab network. The four-digit PIN is a safeguard for the unattended screen. The local HTTP connection is unencrypted. For PHP hosting, deploy the study files over HTTPS, keep Python sources and tests off the public server and provide a writable private directory outside the web root. The default parent is the directory above `01_jspsych_main_social`. If that directory is inside the web root, configure the PHP environment variable `INCIDENT_DATA_ROOT` to point to a private directory. Test marking and reopening a report with `test=1` before collecting data.

### Saved data

Data: `data/social_<pair>_<role>_<start time>.csv`, saved after phase 1, phase 2 and at the end, overwriting the same file each time. If saving fails, the file is downloaded in the browser instead.

## Setting up the infrastructure (copy from Exp2)

The following notes apply to the unfinished `main_social.html` scaffold. The upstream Exp2 pre-study, `02_pre_study_goodness_ratings/01_jspsych_Exp2_goodness_ratings/`, is not included in this fork. Supply the missing files from that project, then adapt them as described. Read each file while you do it: `main_social.html` expects exactly these paths and names.

| Copy from Exp2 | Put here as | Adapt |
|---|---|---|
| `resources/informed-consent.js`, `resources/browserCheck.js` | `resources/` | nothing |
| `resources/humboldt_logo.png` (missing in Exp2 - take it from Exp1, `01_jspsych_Exp1_labels/resources/`) | `resources/` | nothing |
| `resources/informedconsent_ratings_de.html` | `resources/informedconsent_social_de.html` | procedure, duration and payment for the lab study; replace the Prolific ID parts in the data-protection section by the pair code; do not reveal the confederate. Keep the radio buttons and the `start` button. |
| `save_data.php`, `save_data_test.php` | already included in this fork | retain the existing scripts; integrate with full-study ID cleanup when that infrastructure is added |
| `ID_management/manageID_ratings.php`, `cleanupID_ratings.php`, `IDs_ratings.txt` | `ID_management/manageID_social.php`, `cleanupID_social.php`, `IDs_social.txt` | file name `IDs_social.txt` inside both scripts; in `cleanupID_social.php` look for `../data/social_<ID>_naive_*.csv` (only the naive participant frees the ID); one line per **pair** in `IDs_social.txt` |
| `ID_management_test/` | `ID_management_test/` | in `cleanupID_test.php` look for `../data_test/TEST_social_<ID>_naive_*.csv` |
| `start_local_test.bat` | same name | open `main_social.html?role=naive&test=1` instead of `test.html`; it needs PHP (the Python fallback cannot run the PHP scripts) |
| `.vscode/settings.json` | same name (optional) | nothing |

`jspsych/` already contains the plugins. Create the required folders when setting up the full study. The repository-root `.gitignore` excludes test data and test sync state, but ordinary `data/` and `sync/state/` output is not ignored and some session files are already tracked.

The scaffold also still calls `PairSync.join(pairID, role)` without its test-mode argument and has no connection-handshake trial. Integrate `PairSync.join(pairID, role, TEST_MODE)` and the fresh-session connection flow when implementing its task timeline. The scaffold instructions below describe the intended setup, not a working full-study entry point.

## Starting the experiment

The experimenter opens one page on each computer:

- naive participant: `main_social.html?role=naive`. This page draws the next **pair ID** from `ID_management/IDs_social.txt` and shows it on the first screen.
- confederate: `main_social.html?role=confederate&pair=<that pair ID>`

Add `&test=1` to both URLs for test runs. The data then goes into `data_test/` and the test ID queue is used, so test runs never mix with real data.

The **condition** follows from the pair ID (`getCondition()` in `experiment_config.js`). Every row of the data contains `pair_id`, `role`, `condition` and `test_mode`. Each participant gets their own file, `data/social_<pair>_<role>_<timestamp>.csv`; merge the two files by `pair_id` in the analysis.

## Architecture: how the two browsers communicate

```
Browser A (jsPsych)  <->  resources/pair_sync.js  <->  sync/sync.php  <->  sync/state/pair_<ID>.json
Browser B (jsPsych)  <->  resources/pair_sync.js  <->        "         <->          "
```

The two browsers never talk to each other directly. Each one writes its responses to a shared JSON file per pair on the server, and reads the partner's responses from it:

1. Participant A enters a label, and `PairSync.sendValue('phase1_label_c1', 'Kreuzhahn')` sends it to `sync.php`, which stores it with a server timestamp.
2. Browser B calls `PairSync.getPartnerValue('phase1_label_c1', ...)`. It asks `sync.php` every 0.5 s ("polling") until the value is there, then continues with exactly that label.
3. Wherever both have to be finished before continuing, both call `PairSync.waitForPartner('<step name>', ...)`. Each browser marks the step as reached and waits until the partner has reached it too.

**Why PHP with polling instead of WebSockets, Firebase or Supabase:**

- It runs on the HU server we already use for the pre-studies, with the same upload workflow. Participants need nothing but a normal browser.
- WebSockets need a server program (e.g. Node.js) that runs permanently, which normal PHP web hosting does not allow.
- Firebase and Supabase store the data with an external (US) company. That causes data-protection problems and requires changing the consent form.
- With two participants and a few exchanges per minute, a 0.5 s delay is not noticeable in the lab, so real-time push is not needed.

**Separation of logic.** `main_social.html` contains only the experimental logic and calls only the four `PairSync` functions. `pair_sync.js` and `sync.php` contain only the communication. All parameters live in `experiment_config.js`. Changing concepts, timing, trial numbers or confederate behaviour should never require touching the sync code.

## Before the first real session

- Create the folders `data/`, `data_test/`, `sync/state/` and `sync/state_test/` on the server and make them writable, as for the pre-studies.
- Set the number of IDs in `ID_management/IDs_social.txt` to the planned number of pairs.
- Replace all `TODO` placeholders in the consent form and the final screen.
- Run at least one full test session on the two real lab computers.

Automated regression checks and their scope are documented in [tests/README.md](../../tests/README.md).
