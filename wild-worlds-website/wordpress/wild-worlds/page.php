<?php
if (!defined('ABSPATH')) { exit; }
get_header();
?>
<section class="section wrap editor-content">
<?php while (have_posts()) : the_post(); ?>
    <article <?php post_class(); ?>><h1><?php the_title(); ?></h1><div class="post-content"><?php the_content(); wp_link_pages(); ?></div></article>
    <?php if (comments_open() || get_comments_number()) { comments_template(); } ?>
<?php endwhile; ?>
</section>
<?php get_footer(); ?>
