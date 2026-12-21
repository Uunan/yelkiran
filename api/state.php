<?php
// Ejderha Süvarisi — HTTP fallback relay (WebRTC kurulamazsa yedek senkron + yan yana spawn)
// POST {"id":"rider_x", ...durum...} -> {"peers":[...digerleri...]}
// Dosya tabanlı, flock kilitli, 15sn'de bayat kayıt temizliği.
header('Content-Type: application/json');
header('Cache-Control: no-store');

$file = sys_get_temp_dir() . '/yelkiran_' . sha1(__DIR__) . '.json';
$now = time();

$rawInput = file_get_contents('php://input');
if (strlen($rawInput) > 4096) {
    http_response_code(413);
    echo json_encode(['peers' => []]);
    exit;
}
$input = json_decode($rawInput, true);

$fp = fopen($file, 'c+');
if (!$fp) {
    echo json_encode(['peers' => []]);
    exit;
}
flock($fp, LOCK_EX);
$raw = stream_get_contents($fp);
$data = json_decode($raw ? $raw : '{}', true);
if (!is_array($data)) $data = [];

// Bayat kayıtları temizle (>15 sn sessiz kalan çıkmış sayılır)
foreach ($data as $k => $v) {
    if (!is_array($v) || !isset($v['ts']) || ($now - (int)$v['ts']) > 15) {
        unset($data[$k]);
    }
}

$self = null;
if (is_array($input) && isset($input['id']) && is_string($input['id']) &&
    preg_match('/^[A-Za-z0-9_]{1,32}$/', $input['id'])) {
    $self = $input['id'];
    // Sadece beklenen alanları sakla (boyut + güvenlik)
    $allowed = ['id','name','gender','colors','x','y','z','pitch','yaw','roll',
                'speed','flapPhase','isBoosting','isFiring','locomotionMode','walkSpeed','score'];
    $clean = [];
    foreach ($allowed as $k) {
        if (array_key_exists($k, $input)) $clean[$k] = $input[$k];
    }
    $clean['id'] = $self;
    $data[$self] = ['ts' => $now, 'd' => $clean];
}

$peers = [];
foreach ($data as $k => $v) {
    if ($k !== $self && isset($v['d'])) $peers[] = $v['d'];
}

ftruncate($fp, 0);
rewind($fp);
fwrite($fp, json_encode($data));
fflush($fp);
flock($fp, LOCK_UN);
fclose($fp);

echo json_encode(['peers' => $peers]);
