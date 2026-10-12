<?php
if (!defined('ABSPATH')) { exit; }
$GLOBALS['eou_section'] = 'news';
get_header();
?>
<section class="section wrap editor-content">
<?php while (have_posts()) : the_post(); ?>
    <article <?php post_class(); ?>><p class="eyebrow"><?php echo esc_html(get_the_date()); ?></p><h1><?php the_title(); ?></h1><?php if (has_post_thumbnail()) { the_post_thumbnail('large'); } ?><div class="post-content"><?php the_content(); wp_link_pages(); ?></div></article>
    <div class="post-pagination"><?php the_post_navigation(); ?></div>
    <?php if (comments_open() || get_comments_number()) { comments_template(); } ?>
<?php endwhile; ?>
</section>
<?php get_footer(); ?>
