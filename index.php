<?php
// Review page: replaces editing the "decision" column of the n8n data table.
// Lists tenders the rules could not classify and lets you set include / exclude.
// Login: ADMIN_SALT + ADMIN_PASSWORD_SHA256 (sha256 of salt.password) in <data dir>/.env
declare(strict_types=1);
session_set_cookie_params(['httponly' => true, 'secure' => true, 'samesite' => 'Strict']);
session_start();
header('X-Frame-Options: DENY'); header('Cache-Control: no-store');
$dir = getenv('TENDER_DATA_DIR') ?: '/home/u613607494/tender-monitor-data';
$env = [];
foreach (@file($dir . '/.env', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $l) {
  if (preg_match('/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/', $l, $m)) $env[$m[1]] = trim($m[2], "\"' ");
}
$salt = $env['ADMIN_SALT'] ?? '';
$hash = $env['ADMIN_PASSWORD_SHA256'] ?? '';
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
function page($body) { echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hike Tender Register</title><style>body{font-family:Calibri,Arial,sans-serif;margin:24px;max-width:1100px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #c9d1d6;padding:6px 8px;vertical-align:top;font-size:14px}th{background:#f1f3f4;text-align:left}button{margin-right:4px}</style>' . $body; exit; }

if (isset($_POST['logout'])) { session_destroy(); header('Location: ./'); exit; }
if (empty($_SESSION['ok'])) {
  if ($hash && isset($_POST['password'])) {
    usleep(500000);
    if (hash_equals($hash, hash('sha256', $salt . $_POST['password']))) { session_regenerate_id(true); $_SESSION['ok'] = 1; $_SESSION['csrf'] = bin2hex(random_bytes(16)); header('Location: ./'); exit; }
    $err = 'Wrong password.';
  }
  page('<h2>Hike Tender Register</h2><form method="post"><p>' . $h($err ?? '') . '</p><input type="password" name="password" autofocus placeholder="Password"> <button>Sign in</button></form>');
}
$file = $dir . '/register.json';
$rows = is_readable($file) ? json_decode(file_get_contents($file), true) : [];
$msg = '';
if (isset($_POST['key'], $_POST['decision'])) {
  if (!hash_equals($_SESSION['csrf'], (string)($_POST['csrf'] ?? ''))) { http_response_code(400); exit('bad token'); }
  if (!in_array($_POST['decision'], ['include', 'exclude', 'review'], true)) { http_response_code(400); exit('bad decision'); }
  foreach ($rows as &$r) if ($r['key'] === $_POST['key']) { $r['decision'] = $_POST['decision']; $msg = 'Saved ' . $r['key']; }
  unset($r);
  $tmp = $file . '.tmp-web';
  file_put_contents($tmp, json_encode($rows, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
  rename($tmp, $file);
}
$pending = array_values(array_filter($rows, fn($r) => ($r['decision'] ?? '') === 'review' && ($r['status'] ?? '') !== 'closed'));
usort($pending, fn($a, $b) => strcmp($a['closing'] ?? '', $b['closing'] ?? ''));
ob_start();
echo '<h2>Needs manual review (' . count($pending) . ')</h2><p>' . $h($msg) . '</p>';
echo '<p>Set <b>include</b> to add a tender to the daily report, or <b>exclude</b> to stop seeing it. Takes effect on the next run.</p>';
echo '<table><tr><th>Tender</th><th>Agency</th><th>Closing</th><th>Why flagged</th><th>Decision</th></tr>';
foreach ($pending as $r) {
  $t = $h($r['short'] ?: strtok($r['title_text'], "\n"));
  echo '<tr><td><a href="' . $h($r['detail_url']) . '" target="_blank" rel="noopener">' . $t . '</a><br>' . $h(strtok($r['ref_text'], "\n")) . '</td><td>' . $h($r['agency']) . '</td><td>' . $h($r['closing'] . ' ' . $r['closing_time']) . '</td><td>' . $h($r['reason']) . '</td><td><form method="post">'
     . '<input type="hidden" name="csrf" value="' . $h($_SESSION['csrf']) . '"><input type="hidden" name="key" value="' . $h($r['key']) . '">'
     . '<button name="decision" value="include">include</button><button name="decision" value="exclude">exclude</button></form></td></tr>';
}
echo '</table><form method="post"><p><button name="logout" value="1">Sign out</button></p></form>';
page(ob_get_clean());
