<?php
if (!defined('ABSPATH')) { exit; }
get_header();
?>
<section class="section wrap editor-content"><p class="eyebrow">A path less travelled</p><h1><?php esc_html_e('This path leads somewhere else.', 'echoes-of-unity'); ?></h1><p><?php esc_html_e('The page could not be found. Return to the world and begin again.', 'echoes-of-unity'); ?></p><div class="hero-actions"><a class="button" href="<?php echo esc_url(home_url('/')); ?>"><?php esc_html_e('Back to Echoes of Unity', 'echoes-of-unity'); ?><?php echo eou_icon('arrow-right'); ?></a></div></section>
<?php get_footer(); ?>
