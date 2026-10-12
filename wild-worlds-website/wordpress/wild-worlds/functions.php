<?php
if (!defined('ABSPATH')) {
    exit;
}
define('WW_RENDER', true);
require_once get_template_directory() . '/inc/content.php';
require_once get_template_directory() . '/inc/view.php';

function ww_setup() {
    load_theme_textdomain('wild-worlds', get_template_directory() . '/languages');
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
    add_theme_support('automatic-feed-links');
    add_theme_support('responsive-embeds');
    add_theme_support('align-wide');
    add_theme_support('editor-styles');
    add_theme_support('html5', array('search-form', 'comment-form', 'comment-list', 'gallery', 'caption', 'style', 'script'));
    add_editor_style('style.css');
    register_nav_menus(array('primary' => __('Primary navigation', 'wild-worlds')));
}
add_action('after_setup_theme', 'ww_setup');

function ww_enqueue() {
    $version = wp_get_theme()->get('Version');
    wp_enqueue_style('ww-site', get_stylesheet_uri(), array(), $version);
    wp_enqueue_script('ww-site', get_template_directory_uri() . '/assets/js/site.js', array(), $version, true);
    if (is_singular() && comments_open() && get_option('thread_comments')) {
        wp_enqueue_script('comment-reply');
    }
}
add_action('wp_enqueue_scripts', 'ww_enqueue');

function ww_setting($key) {
    $defaults = ww_defaults();
    return get_theme_mod($key, isset($defaults[$key]) ? $defaults[$key] : '');
}

function ww_asset($file) {
    return get_template_directory_uri() . '/assets/images/' . basename($file);
}

function ww_url($section) {
    if ($section === 'home') {
        return home_url('/');
    }
    $pages = get_posts(array('post_type' => 'page', 'post_status' => 'publish', 'numberposts' => 1, 'meta_key' => '_ww_section', 'meta_value' => $section));
    return $pages ? get_permalink($pages[0]) : add_query_arg('ww_view', $section, home_url('/'));
}

function ww_current_section() {
    if (isset($GLOBALS['ww_section'])) {
        return $GLOBALS['ww_section'];
    }
    $view = get_query_var('ww_view');
    if (is_string($view) && array_key_exists($view, ww_sections())) {
        return $view;
    }
    if (is_front_page()) {
        return 'home';
    }
    $section = is_page() ? get_post_meta(get_queried_object_id(), '_ww_section', true) : '';
    return array_key_exists($section, ww_sections()) ? $section : 'news';
}

function ww_query_vars($vars) {
    $vars[] = 'ww_view';
    return $vars;
}
add_filter('query_vars', 'ww_query_vars');

function ww_template($template) {
    $section = get_query_var('ww_view');
    if (is_string($section) && array_key_exists($section, ww_sections())) {
        $GLOBALS['ww_section'] = $section;
        return get_template_directory() . '/templates/section.php';
    }
    return $template;
}
add_filter('template_include', 'ww_template');

function ww_query_title($parts) {
    $view = get_query_var('ww_view');
    if (is_string($view) && array_key_exists($view, ww_sections())) {
        $parts['title'] = ww_sections()[$view] . ' - Wild Worlds Entertainment';
    }
    return $parts;
}
add_filter('document_title_parts', 'ww_query_title');

function ww_custom_nav() {
    if (!has_nav_menu('primary')) {
        return false;
    }
    wp_nav_menu(array('theme_location' => 'primary', 'container' => false, 'fallback_cb' => false, 'depth' => 1));
    return true;
}

function ww_posts() {
    $posts = new WP_Query(array('post_type' => 'post', 'post_status' => 'publish', 'posts_per_page' => 9, 'paged' => max(1, get_query_var('paged'), get_query_var('page')), 'ignore_sticky_posts' => true));
    if (!$posts->have_posts()) {
        return false;
    }
    echo '<div class="news-grid">';
    while ($posts->have_posts()) {
        $posts->the_post();
        ?><article class="news-card"><a href="<?php the_permalink(); ?>"><?php if (has_post_thumbnail()) : the_post_thumbnail('large'); else : ww_picture('hero.png', 'Wild Worlds Entertainment concept art'); endif; ?></a><div><p class="eyebrow"><?php echo esc_html(get_the_date()); ?></p><h3><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h3><p><?php echo esc_html(wp_trim_words(get_the_excerpt(), 30)); ?></p><a class="text-link" href="<?php the_permalink(); ?>"><?php esc_html_e('Read update', 'wild-worlds'); ?><?php echo ww_icon('arrow-right'); ?></a></div></article><?php
    }
    echo '</div><div class="post-pagination">';
    echo wp_kses_post(paginate_links(array('total' => $posts->max_num_pages, 'current' => max(1, get_query_var('paged'), get_query_var('page')))));
    echo '</div>';
    wp_reset_postdata();
    return true;
}

function ww_sanitize_url($value) {
    return esc_url_raw($value, array('http', 'https'));
}

function ww_customize($customizer) {
    $defaults = ww_defaults();
    $customizer->add_panel('ww_content', array('title' => __('Wild Worlds Entertainment', 'wild-worlds'), 'priority' => 30));
    $customizer->add_section('ww_brand', array('title' => __('Brand and footer', 'wild-worlds'), 'panel' => 'ww_content'));
    foreach (array('tagline' => 'Tagline', 'footer_heading' => 'Footer heading', 'footer_intro' => 'Footer description') as $key => $label) {
        $customizer->add_setting($key, array('default' => $defaults[$key], 'sanitize_callback' => 'sanitize_text_field'));
        $customizer->add_control($key, array('label' => $label, 'section' => 'ww_brand', 'type' => 'text'));
    }
    foreach (ww_sections() as $section => $label) {
        $customizer->add_section('ww_' . $section, array('title' => $label . ' content', 'panel' => 'ww_content'));
        foreach (array('heading' => 'Heading', 'subheading' => 'Supporting heading', 'intro' => 'Introduction') as $suffix => $control_label) {
            $key = $section . '_' . $suffix;
            $customizer->add_setting($key, array('default' => $defaults[$key], 'sanitize_callback' => $suffix === 'intro' ? 'sanitize_textarea_field' : 'sanitize_text_field'));
            $customizer->add_control($key, array('label' => $control_label, 'section' => 'ww_' . $section, 'type' => $suffix === 'intro' ? 'textarea' : 'text'));
        }
    }
    $customizer->add_section('ww_links', array('title' => __('Links and contact', 'wild-worlds'), 'panel' => 'ww_content', 'description' => __('Leave unset links blank. No email addresses are collected by this theme; the signup link opens your chosen newsletter service.', 'wild-worlds')));
    foreach (array('game_url' => 'Echoes of Unity website URL', 'trailer_url' => 'Trailer URL', 'newsletter_url' => 'Newsletter signup URL', 'youtube_url' => 'YouTube URL', 'instagram_url' => 'Instagram URL', 'discord_url' => 'Discord invite URL') as $key => $label) {
        $customizer->add_setting($key, array('default' => '', 'sanitize_callback' => 'ww_sanitize_url'));
        $customizer->add_control($key, array('label' => $label, 'section' => 'ww_links', 'type' => 'url'));
    }
    $customizer->add_setting('contact_email', array('default' => '', 'sanitize_callback' => 'sanitize_email'));
    $customizer->add_control('contact_email', array('label' => __('Contact email', 'wild-worlds'), 'section' => 'ww_links', 'type' => 'email'));
    $customizer->add_section('ww_images', array('title' => __('Main artwork', 'wild-worlds'), 'panel' => 'ww_content'));
    foreach (array('hero_image' => 'Home hero', 'games_image' => 'Games hero', 'news_image' => 'News hero', 'careers_image' => 'Careers hero', 'contact_image' => 'Contact hero', 'about_image' => 'About hero', 'logo_image' => 'Navigation crest') as $key => $label) {
        $customizer->add_setting($key, array('default' => '', 'sanitize_callback' => 'ww_sanitize_url'));
        $customizer->add_control(new WP_Customize_Image_Control($customizer, $key, array('label' => $label, 'section' => 'ww_images')));
    }
}
add_action('customize_register', 'ww_customize');

function ww_admin_menu() {
    add_theme_page(__('Wild Worlds setup', 'wild-worlds'), __('Wild Worlds setup', 'wild-worlds'), 'manage_options', 'ww-setup', 'ww_setup_screen');
}
add_action('admin_menu', 'ww_admin_menu');

function ww_setup_screen() {
    if (!current_user_can('manage_options')) {
        return;
    }
    ?><div class="wrap"><h1><?php esc_html_e('Wild Worlds Entertainment setup', 'wild-worlds'); ?></h1><?php if (isset($_GET['ww_created'])) : ?><div class="notice notice-success"><p><?php esc_html_e('The Wild Worlds pages are ready. Edit the headings, artwork and links in Appearance > Customize > Wild Worlds Entertainment.', 'wild-worlds'); ?></p></div><?php endif; ?><p><?php esc_html_e('Create Home, Games, About, News, Careers and Contact. This sets the Wild Worlds Home page as the front page and clears the separate posts-page setting so the Wild Worlds News layout can list posts. Existing content is not deleted or overwritten. You can change these settings later in Settings > Reading.', 'wild-worlds'); ?></p><form action="<?php echo esc_url(admin_url('admin-post.php')); ?>" method="post"><input type="hidden" name="action" value="ww_create_pages"><?php wp_nonce_field('ww_create_pages'); submit_button(__('Create Wild Worlds pages', 'wild-worlds')); ?></form><p><a href="<?php echo esc_url(admin_url('customize.php')); ?>"><?php esc_html_e('Customize the theme', 'wild-worlds'); ?></a></p></div><?php
}

function ww_create_pages() {
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You cannot change these settings.', 'wild-worlds'));
    }
    check_admin_referer('ww_create_pages');
    $home_id = 0;
    foreach (ww_sections() as $section => $title) {
        $existing = get_posts(array('post_type' => 'page', 'post_status' => 'publish', 'numberposts' => 1, 'meta_key' => '_ww_section', 'meta_value' => $section));
        if ($existing) {
            $id = $existing[0]->ID;
        } else {
            $id = wp_insert_post(array('post_title' => $title, 'post_name' => $section === 'home' ? 'ww-home' : $section, 'post_type' => 'page', 'post_status' => 'publish', 'meta_input' => array('_ww_section' => $section, '_wp_page_template' => 'templates/section.php')), true);
            if (is_wp_error($id)) {
                wp_die(esc_html($id->get_error_message()));
            }
        }
        if ($section === 'home') {
            $home_id = $id;
        }
    }
    update_option('show_on_front', 'page');
    update_option('page_on_front', $home_id);
    update_option('page_for_posts', 0);
    wp_safe_redirect(add_query_arg('ww_created', '1', admin_url('themes.php?page=ww-setup')));
    exit;
}
add_action('admin_post_ww_create_pages', 'ww_create_pages');
