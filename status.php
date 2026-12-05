<?php
// Public heartbeat: date of the last successful report (no tender data). Used by the GitHub Actions fallback.
header('Content-Type: application/json'); header('Cache-Control: no-store');
$dir = getenv('TENDER_DATA_DIR') ?: '/home/u613607494/tender-monitor-data';
$f = $dir . '/status.json';
echo is_readable($f) ? file_get_contents($f) : json_encode(['lastSuccessDatePkt' => null]);
