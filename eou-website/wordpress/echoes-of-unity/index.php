<?php
if (!defined('ABSPATH')) { exit; }
$GLOBALS['eou_section'] = 'news';
get_header();
?>
<section class="section wrap editor-content">
    <h1><?php if (is_search()) { printf(esc_html__('Search results for: %s', 'echoes-of-unity'), esc_html(get_search_query())); } elseif (is_archive()) { the_archive_title(); } else { esc_html_e('Development journal', 'echoes-of-unity'); } ?></h1>
    <?php if (have_posts()) : ?>
        <?php while (have_posts()) : the_post(); ?>
            <article <?php post_class('news-card'); ?>>
                <div><p class="post-meta"><?php echo esc_html(get_the_date()); ?></p><h2><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2><?php the_excerpt(); ?><a class="text-link" href="<?php the_permalink(); ?>"><?php esc_html_e('Read more', 'echoes-of-unity'); ?><?php echo eou_icon('arrow-right'); ?></a></div>
            </article>
        <?php endwhile; the_posts_pagination(); ?>
    <?php else : ?><p><?php esc_html_e('No posts found.', 'echoes-of-unity'); ?></p><?php get_search_form(); endif; ?>
</section>
<?php get_footer(); ?>
