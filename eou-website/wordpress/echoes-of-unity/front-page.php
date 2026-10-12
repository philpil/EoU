<?php
if (!defined('ABSPATH')) { exit; }
$GLOBALS['eou_section'] = 'home';
get_header();
eou_render_page(eou_current_section());
get_footer();
