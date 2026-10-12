<?php
/**
 * Template Name: EoU section
 * Template Post Type: page
 */
if (!defined('ABSPATH')) { exit; }
$section = eou_current_section();
if ($section === 'news' && is_page() && !get_post_meta(get_queried_object_id(), '_eou_section', true)) {
    $slug = get_post_field('post_name', get_queried_object_id());
    $section = array_key_exists($slug, eou_sections()) ? $slug : 'about';
    $GLOBALS['eou_section'] = $section;
}
get_header();
eou_render_page($section);
if (is_page() && !get_query_var('eou_view')) {
    while (have_posts()) {
        the_post();
        if (trim(get_the_content())) {
            echo '<section class="section wrap post-content">';
            the_content();
            wp_link_pages();
            echo '</section>';
        }
    }
}
get_footer();
