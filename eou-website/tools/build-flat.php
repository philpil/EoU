<?php
/** Generate buildless pages from the same presentation templates used by WordPress. */
define('EOU_RENDER', true);
$root = dirname(__DIR__);
$theme = $root . '/wordpress/echoes-of-unity';
require $theme . '/inc/content.php';
require $theme . '/inc/view.php';
$settings = json_decode(file_get_contents(__DIR__ . '/flat-settings.json'), true, 512, JSON_THROW_ON_ERROR);
if (!is_array($settings)) { throw new RuntimeException('Flat settings must be a JSON object.'); }
foreach ($settings as $key => $value) {
    if (!is_string($value)) { throw new RuntimeException('Setting ' . $key . ' must be a string.'); }
    if (substr($key, -4) === '_url' || substr($key, -6) === '_image') {
        if ($value && !preg_match('~^https?://~i', $value)) { throw new RuntimeException('Setting ' . $key . ' needs an HTTP(S) URL.'); }
    }
    if ($key === 'contact_email' && $value && !filter_var($value, FILTER_VALIDATE_EMAIL)) { throw new RuntimeException('Invalid contact email.'); }
}
function eou_setting($key) {
    global $settings;
    $defaults = eou_defaults();
    return isset($settings[$key]) ? $settings[$key] : (isset($defaults[$key]) ? $defaults[$key] : '');
}
function eou_asset($file) { return 'assets/images/' . basename($file); }
function eou_url($section) { return $section === 'home' ? 'index.html' : $section . '.html'; }
function eou_copy_directory($source, $target) {
    if (!is_dir($target)) { mkdir($target, 0755, true); }
    foreach (new DirectoryIterator($source) as $item) {
        if ($item->isDot()) { continue; }
        $destination = $target . '/' . $item->getFilename();
        if ($item->isDir()) { eou_copy_directory($item->getPathname(), $destination); }
        else { copy($item->getPathname(), $destination); }
    }
}
$flat = $root . '/flat';
if (!is_dir($flat)) { mkdir($flat, 0755, true); }
eou_copy_directory($theme . '/assets', $flat . '/assets');
if (!is_dir($flat . '/assets/css')) { mkdir($flat . '/assets/css', 0755, true); }
copy($theme . '/style.css', $flat . '/assets/css/site.css');
copy($theme . '/LICENSE.txt', $flat . '/LICENSE.txt');
copy(__DIR__ . '/flat-readme.txt', $flat . '/README.txt');
// The CSS is one level deeper in the flat export.
$css = file_get_contents($flat . '/assets/css/site.css');
file_put_contents($flat . '/assets/css/site.css', str_replace("url('assets/images/", "url('../images/", $css));
foreach (eou_sections() as $section => $label) {
    ob_start();
    ?><!doctype html>
<html lang="en-GB">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?php echo eou_h(($section === 'home' ? '' : $label . ' | ') . 'Echoes of Unity'); ?></title>
    <meta name="description" content="<?php echo eou_h(eou_setting($section . '_intro')); ?>">
    <meta name="theme-color" content="#126d7d">
    <meta property="og:title" content="<?php echo eou_h(($section === 'home' ? '' : $label . ' | ') . 'Echoes of Unity'); ?>">
    <meta property="og:description" content="<?php echo eou_h(eou_setting($section . '_intro')); ?>">
    <meta property="og:type" content="website">
    <link rel="icon" href="assets/images/crest.png">
    <link rel="stylesheet" href="assets/css/site.css">
    <script src="assets/js/site.js" defer></script>
</head>
<body>
    <?php eou_navigation($section); ?>
    <main id="main"><?php eou_render_page($section); ?></main>
    <?php eou_site_footer(); ?>
</body>
</html>
<?php
    file_put_contents($flat . '/' . ($section === 'home' ? 'index' : $section) . '.html', ob_get_clean());
    echo 'Built ' . $section . PHP_EOL;
}
