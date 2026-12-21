<?php
// Ejderha Süvarisi — sunucu skor tablosu
// Her skor olayı data/scores.jsonl dosyasına ANLIK bir satır olarak yazılır (JSONL).
// Puanlar sunucuda sabit: halka +5, ağaç +3, kill +20 (istemci puanı yollayamaz).
// GET  -> {"board":[{"name","score"}...]} (isme göre toplam, ilk 8)
// POST {"event":"ring|tree|kill","name":"...","pid":"..."} -> yazar, {"ok","total","board"} döner.
header('Content-Type: application/json');
header('Cache-Control: no-store');

$POINTS = ['ring' => 5, 'tree' => 3, 'kill' => 20];
$dir  = __DIR__ . '/../data';
$file = $dir . '/scores.jsonl';
if (!is_dir($dir)) @mkdir($dir, 0755, true);

function read_board($file) {
    $totals = [];
    if (!is_file($file)) return [];
    $fp = @fopen($file, 'r');
    if (!$fp) return [];
    flock($fp, LOCK_SH);
    while (($line = fgets($fp)) !== false) {
        $e = json_decode(trim($line), true);
        if (!is_array($e) || !isset($e['name']) || !isset($e['points'])) continue;
        $n = (string)$e['name'];
        if ($n === '') continue;
        if (!isset($totals[$n])) $totals[$n] = 0;
        $totals[$n] += (int)$e['points'];
    }
    fclose($fp);
    arsort($totals);
    $board = [];
    foreach ($totals as $n => $s) {
        $board[] = ['name' => (string)$n, 'score' => $s];

    }
    return $board;
}

function clean_name($s) {
    $s = trim((string)$s);
    $s = strip_tags($s);
    if (function_exists('mb_substr')) $s = mb_substr($s, 0, 16);
    else $s = preg_replace('/^(.{0,16}).*$/us', '$1', $s);
    return $s;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $raw = file_get_contents('php://input');
    if (strlen($raw) > 1024) {
        http_response_code(413);
        echo json_encode(['ok' => false]);
        exit;
    }
    $in = json_decode($raw, true);
    $event = (is_array($in) && isset($in['event'])) ? (string)$in['event'] : '';
    $name  = (is_array($in) && isset($in['name'])) ? clean_name($in['name']) : '';
    if (!isset($POINTS[$event]) || $name === '') {
        http_response_code(400);
        echo json_encode(['ok' => false]);
        exit;
    }
    $entry = ['t' => time(), 'event' => $event, 'name' => $name, 'points' => $POINTS[$event]];
    if (is_array($in) && isset($in['pid']) && preg_match('/^[A-Za-z0-9_]{1,32}$/', (string)$in['pid'])) {
        $entry['pid'] = (string)$in['pid'];
    }
    $fp = @fopen($file, 'a');
    if (!$fp) {
        http_response_code(500);
        echo json_encode(['ok' => false]);
        exit;
    }
    flock($fp, LOCK_EX);
    $line = json_encode($entry, JSON_UNESCAPED_UNICODE) . "\n";
    if (fwrite($fp, $line) !== strlen($line) || !fflush($fp)) {
        fclose($fp);
        http_response_code(500);
        echo json_encode(['ok' => false]);
        exit;
    }
    flock($fp, LOCK_UN);
    fclose($fp);

    $board = read_board($file);
    $total = 0;
    foreach ($board as $b) {
        if ($b['name'] === $name) { $total = $b['score']; break; }
    }
    echo json_encode(['ok' => true, 'total' => $total, 'board' => array_slice($board, 0, 8)]);
    exit;
}

echo json_encode(['board' => array_slice(read_board($file), 0, 8)]);
