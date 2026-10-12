<?php
$root = dirname(__DIR__) . '/flat';
$pages = array('index', 'world', 'kinari', 'gameplay', 'media', 'news', 'about');
$documents = array();
libxml_use_internal_errors(true);
function check($value, $message) {
    if (!$value) { throw new RuntimeException($message); }
}
foreach ($pages as $page) {
    $dom = new DOMDocument();
    $dom->loadHTML(file_get_contents($root . '/' . $page . '.html'), LIBXML_NONET);
    $xpath = new DOMXPath($dom);
    check($xpath->query('//h1')->length === 1, $page . ': exactly one H1');
    check($xpath->query('//main[@id="main"]')->length === 1, $page . ': main landmark');
    check($xpath->query('//nav[@aria-label="Main navigation"]//a')->length === 7, $page . ': seven navigation links');
    check($xpath->query('//nav//a[@aria-current="page"]')->length === 1, $page . ': active navigation state');
    $ids = array();
    foreach ($xpath->query('//*[@id]') as $node) {
        $id = $node->getAttribute('id');
        check(!isset($ids[$id]), $page . ': duplicate ID ' . $id);
        $ids[$id] = true;
    }
    foreach ($xpath->query('//img') as $img) {
        check($img->hasAttribute('alt'), $page . ': every image needs alt text');
    }
    $documents[$page . '.html'] = array($dom, $ids);
}
$references = 0;
foreach ($documents as $filename => $document) {
    $xpath = new DOMXPath($document[0]);
    foreach ($xpath->query('//*[@href or @src]') as $node) {
        foreach (array('href', 'src') as $attribute) {
            $url = $node->getAttribute($attribute);
            if (!$url || preg_match('~^(https?://|mailto:|tel:)~', $url)) { continue; }
            check(!preg_match('~^[a-z][a-z0-9+.-]*:~i', $url), 'Unexpected protocol: ' . $url);
            $parts = explode('#', $url, 2);
            $target = $parts[0] ?: $filename;
            check(is_file($root . '/' . $target), $filename . ': missing ' . $target);
            if (isset($parts[1]) && isset($documents[$target])) {
                check(isset($documents[$target][1][$parts[1]]), $filename . ': broken anchor ' . $url);
            }
            $references++;
        }
    }
}
$css = file_get_contents($root . '/assets/css/site.css');
preg_match_all('~url\([\'"]?([^\'"\)]+)~', $css, $matches);
foreach ($matches[1] as $path) {
    check(is_file($root . '/assets/css/' . $path), 'CSS asset missing: ' . $path);
}
check(strpos($css, 'prefers-reduced-motion') !== false, 'Reduced motion styles');
check(strpos($css, 'html:not(.js) .primary-nav') !== false, 'No-JS mobile navigation');
check(strpos(file_get_contents($root . '/gameplay.html'), 'Real-time battles') !== false, 'Current combat wording');
check(stripos(file_get_contents($root . '/gameplay.html'), 'turn-based') === false, 'No obsolete turn-based claim');
echo 'PASS: 7 pages, ' . $references . ' local references, anchors, images, navigation, metadata and CSS assets.' . PHP_EOL;
