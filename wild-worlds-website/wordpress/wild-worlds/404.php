<?php
if (!defined('ABSPATH')) { exit; }
get_header();
?>
<section class="section wrap editor-content"><p class="eyebrow">A path less travelled</p><h1><?php esc_html_e('This path leads somewhere else.', 'wild-worlds'); ?></h1><p><?php esc_html_e('The page could not be found. Return to the world and begin again.', 'wild-worlds'); ?></p><div class="hero-actions"><a class="button" href="<?php echo esc_url(home_url('/')); ?>"><?php esc_html_e('Back to Wild Worlds Entertainment', 'wild-worlds'); ?><?php echo ww_icon('arrow-right'); ?></a></div></section>
<?php get_footer(); ?>
