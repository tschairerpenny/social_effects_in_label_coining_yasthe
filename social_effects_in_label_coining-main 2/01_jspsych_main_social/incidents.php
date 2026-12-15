<?php
// Private log for main_social_basic.html. Keep the protocol in sync with local_server.py.
// Markers can be posted during the task. Only a PIN-verified review can read or edit notes.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
ini_set('display_errors', '0');

const REVIEW_PIN_SHA256 = '4e893a5e600e9e6d353b97ebf9fe435808664c11a539baae96799d80eccc7a72';
const MAX_EVENTS = 256;
const EDITABLE = ['category', 'comment', 'serious_incident', 'accidental'];

function fail($status, $message) {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message]);
    exit;
}

function formField($name) {
    return isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
}

function validText($text, $max) {
    return is_string($text) && preg_match('/\A[^\x00]{0,' . $max . '}\z/u', $text);
}

function validNumber($value, $min = 1) {
    return is_int($value) && $value >= $min && $value <= 9007199254740991;
}

function parseEvent($item, $review, $error = 400) {
    if (!is_object($item)) fail($error, 'invalid event');
    $fields = ['id', 'timestamp', 'elapsed_ms', 'phase', 'step', 'screen', 'concept_nr',
               'concept_id', 'attempt', 'category'];
    $event = [];
    if ($review) {
        $fields = array_merge($fields, ['comment', 'serious_incident', 'accidental', 'manual']);
    } else {
        $event = ['comment' => '', 'serious_incident' => null, 'accidental' => false, 'manual' => false];
    }
    foreach ($fields as $key) {
        if (!property_exists($item, $key)) fail($error, 'missing field');
        $event[$key] = $item->$key;
    }
    if (!is_string($event['id']) || !preg_match('/\A[a-f0-9]{16,64}\z/', $event['id'])
        || !validNumber($event['timestamp'], 1000000000000) || $event['timestamp'] >= 10000000000000
        || !validText($event['phase'], 128) || !validText($event['step'], 128) || !validText($event['screen'], 128)
        || ($event['concept_id'] !== null && !validText($event['concept_id'], 128))
        || ($event['concept_nr'] !== null && !validNumber($event['concept_nr']))
        || ($event['attempt'] !== null && !validNumber($event['attempt']))
        || !in_array($event['category'], [null, 'technical', 'interruption', 'script', 'suspicion', 'instructions', 'other'], true)
        || !validText($event['comment'], 2000)
        || ($event['serious_incident'] !== null && !is_bool($event['serious_incident']))
        || !is_bool($event['accidental']) || !is_bool($event['manual'])
        || ($event['manual'] ? $event['elapsed_ms'] !== null : !validNumber($event['elapsed_ms'], 0))) {
        fail($error, 'invalid event');
    }
    return $event;
}

function parseList($items, $stored = false) {
    $error = $stored ? 500 : 400;
    if (!is_array($items) || count($items) > MAX_EVENTS) fail($error, 'invalid list');
    $events = [];
    foreach ($items as $item) {
        $event = parseEvent($item, true, $error);
        if (isset($events[$event['id']])) fail($error, 'duplicate event ID');
        if ($stored) {
            if (!isset($item->reviewed) || !is_bool($item->reviewed)) fail(500, 'invalid stored event');
            $event['reviewed'] = $item->reviewed;
        }
        $events[$event['id']] = $event;
    }
    return $events;
}

// Only use a private path. For a study hosted in a public subdirectory, configure
// INCIDENT_DATA_ROOT to an existing writable directory outside DOCUMENT_ROOT.
function incidentDirectory($test) {
    $root = realpath($_SERVER['DOCUMENT_ROOT']);
    $base = realpath(getenv('INCIDENT_DATA_ROOT') ?: dirname(__DIR__));
    if (!$base || !$root) fail(500, 'private storage unavailable');
    $dir = $base . ($test === '1' ? '/incidents_test' : '/incidents');
    if (!is_dir($dir) && !mkdir($dir, 0700) && !is_dir($dir)) fail(500, 'private storage unavailable');
    $dir = realpath($dir);
    $public = rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
    if (!$dir || stripos($dir . DIRECTORY_SEPARATOR, $public) === 0) fail(500, 'private storage required');
    return $dir;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'POST required');
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 8388608) fail(413, 'request too large');
$action = formField('action');
$pair = formField('pair');
$start = formField('start');
$test = formField('test');
if (!in_array($action, ['mark', 'review', 'save'], true) || !in_array($test, ['0', '1'], true)
    || !preg_match('/\A[1-9][0-9]{0,5}\z/', $pair) || !preg_match('/\A[1-9][0-9]{12}\z/', $start)) {
    fail(400, 'invalid session');
}
if ($action !== 'mark' && !hash_equals(REVIEW_PIN_SHA256, hash('sha256', formField('pin')))) {
    fail(403, 'invalid PIN');
}
$changes = [];
if ($action === 'mark') $changes[] = parseEvent(json_decode(formField('event')), false);
if ($action === 'save') $changes = parseList(json_decode(formField('events')));

$dir = incidentDirectory($test);
$file = $dir . '/incidents_' . $pair . '_' . $start . '.json';
// A separate lock remains valid when the data file is atomically replaced.
$lock = fopen($dir . '/.incident.lock', 'c');
if (!$lock || !flock($lock, $action === 'review' ? LOCK_SH : LOCK_EX)) fail(500, 'cannot lock log');
$events = file_exists($file) ? parseList(json_decode(file_get_contents($file)), true) : [];
$changed = false;
foreach ($changes as $event) {
    $id = $event['id'];
    if (!isset($events[$id])) {
        if ($action === 'save' && !$event['manual']) fail(400, 'unknown event');
        if (count($events) >= MAX_EVENTS) fail(400, 'too many events');
        $event['reviewed'] = $action === 'save';
        $events[$id] = $event;
        $changed = true;
    } elseif ($action === 'save') {
        foreach (EDITABLE as $key) $events[$id][$key] = $event[$key];
        $events[$id]['reviewed'] = true;
        $changed = true;
    } elseif (!$events[$id]['reviewed'] && $events[$id]['category'] === null && $event['category'] !== null) {
        // Category and initial mark may reach the server in either order.
        $events[$id]['category'] = $event['category'];
        $changed = true;
    }
}
if ($changed) {
    $encoded = json_encode(array_values($events), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    $tmp = tempnam($dir, 'event');
    if ($encoded === false || !$tmp || dirname($tmp) !== $dir ||
        file_put_contents($tmp, $encoded) !== strlen($encoded) || !rename($tmp, $file)) {
        if ($tmp) unlink($tmp);
        fail(500, 'cannot save log');
    }
}
flock($lock, LOCK_UN);
fclose($lock);
$result = ['ok' => true];
if ($action !== 'mark') {
    $result['events'] = [];
    foreach ($events as $event) {
        unset($event['reviewed']);
        $result['events'][] = $event;
    }
}
echo json_encode($result, JSON_UNESCAPED_UNICODE);
