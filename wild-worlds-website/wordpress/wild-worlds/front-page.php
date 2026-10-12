<?php
if (!defined('ABSPATH')) { exit; }
$GLOBALS['ww_section'] = 'home';
get_header();
ww_render_page(ww_current_section());
get_footer();
