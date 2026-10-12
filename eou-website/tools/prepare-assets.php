<?php
define('EOU_RENDER', true);
$root = dirname(__DIR__);
$theme = $root . '/wordpress/echoes-of-unity';
require $theme . '/inc/content.php';
$source = isset($argv[1]) ? $argv[1] : dirname($root) . '/prototype-design';
$destination = $theme . '/assets/images';
if (!is_dir($destination)) { mkdir($destination, 0755, true); }
foreach (eou_image_manifest() as $name => $path) {
    if (!is_file($source . '/' . $path)) { throw new RuntimeException('Missing source art: ' . $path); }
    copy($source . '/' . $path, $destination . '/' . $name);
}
copy($source . '/website-and-mobile/echoes-of-unity-a-world-united-1.png', $theme . '/screenshot.png');
echo 'Prepared ' . count(eou_image_manifest()) . ' unchanged original images.' . PHP_EOL;
