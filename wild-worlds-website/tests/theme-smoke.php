<?php
/** Fast API-contract smoke tests, not a substitute for a live WordPress install. */
define('ABSPATH', __DIR__);
$actions = array(); $filters = array(); $mods = array(); $query = ''; $front = true;
function get_template_directory() { return dirname(__DIR__) . '/wordpress/wild-worlds'; }
function get_template_directory_uri() { return 'https://example.test/wp-content/themes/wild-worlds'; }
function get_theme_mod($key, $default) { global $mods; return isset($mods[$key]) ? $mods[$key] : $default; }
function add_action($hook, $callback) { global $actions; $actions[$hook] = $callback; }
function add_filter($hook, $callback) { global $filters; $filters[$hook] = $callback; }
function __($text, $domain = '') { return $text; }
function get_query_var($key) { global $query; return $key === 'ww_view' ? $query : ''; }
function is_front_page() { global $front; return $front; }
function is_page() { return false; }
function get_posts($arguments) { return array(); }
function home_url($path) { return 'https://example.test' . $path; }
function add_query_arg($key, $value, $url) { return $url . '?' . $key . '=' . $value; }
function has_nav_menu($location) { return false; }
class WP_Query { public function __construct($args) {} public function have_posts() { return false; } }
class WP_Customize_Image_Control { public function __construct($manager, $key, $options) {} }
class TestCustomizer {
    public $settings = array(); public $controls = array();
    public function add_panel($id, $options) {}
    public function add_section($id, $options) {}
    public function add_setting($id, $options) { $this->settings[$id] = $options; }
    public function add_control($id, $options = array()) { $this->controls[] = $id; }
}
function verify($value, $message) { if (!$value) { throw new RuntimeException($message); } }
require get_template_directory() . '/functions.php';
verify(isset($actions['customize_register'], $actions['admin_post_ww_create_pages'], $filters['template_include']), 'Theme hooks registered');
verify(ww_current_section() === 'home', 'Home selection');
$query = 'games'; verify(ww_current_section() === 'games', 'Fallback games route');
verify(ww_template('/index.php') === get_template_directory() . '/templates/section.php', 'Fallback section template');
unset($GLOBALS['ww_section']);
$query = array('games'); verify(ww_current_section() === 'home', 'Array query is rejected without PHP error');
verify(ww_template('/index.php') === '/index.php', 'Invalid query keeps original template');
$query = 'nonexistent'; verify(ww_template('/index.php') === '/index.php', 'Unknown section is ignored');
$query = '';
$mods['home_heading'] = '<script>alert(1)</script>';
ob_start(); ww_render_page('home'); $html = ob_get_clean();
verify(strpos($html, '<script>alert') === false && strpos($html, '&lt;script&gt;') !== false, 'User content escaped');
$mods = array();
foreach (array_keys(ww_sections()) as $section) {
    ob_start(); ww_navigation($section); ww_render_page($section); ww_site_footer(); $html = ob_get_clean();
    verify(strpos($html, 'https://example.test/wp-content/themes/wild-worlds/assets/images/') !== false, 'Self-contained theme artwork for ' . $section);
    verify(substr_count($html, '<h1 ') === 1, 'Section heading for ' . $section);
}
$manager = new TestCustomizer(); ww_customize($manager);
verify(count($manager->settings) >= 30, 'Editable theme settings');
foreach ($manager->settings as $key => $setting) { verify(!empty($setting['sanitize_callback']), 'Sanitizer for ' . $key); }
verify(strpos(ww_url('games'), '?ww_view=games') !== false, 'Working navigation before page setup');
echo 'PASS: 6 theme section renders, sanitized editing settings, escaped content, routes and hooks.' . PHP_EOL;
