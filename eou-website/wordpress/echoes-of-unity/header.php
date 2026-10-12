<?php if (!defined('ABSPATH')) { exit; } ?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
    <meta charset="<?php bloginfo('charset'); ?>">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <?php if (is_front_page() || is_page_template('templates/section.php') || get_query_var('eou_view')) : ?>
    <meta name="description" content="<?php echo esc_attr(eou_setting(eou_current_section() . '_intro')); ?>">
    <?php endif; ?>
    <?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); eou_navigation(eou_current_section()); ?>
<main id="main">
