<?php
$root = dirname(__DIR__);
$dist = $root . '/dist';
if (!is_dir($dist)) { mkdir($dist, 0755, true); }
foreach (array(
    array($root . '/wordpress', 'wild-worlds', 'wild-worlds-wordpress-theme.zip'),
    array($root, 'flat', 'wild-worlds-flat-site.zip'),
) as $package) {
    $destination = $dist . '/' . $package[2];
    if (is_file($destination)) { unlink($destination); }
    $command = 'cd ' . escapeshellarg($package[0]) . ' && zip -q -r ' . escapeshellarg($destination) . ' ' . escapeshellarg($package[1]);
    passthru($command, $status);
    if ($status !== 0) { throw new RuntimeException('Packaging failed for ' . $package[2]); }
    echo $destination . PHP_EOL;
}
