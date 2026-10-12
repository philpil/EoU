<?php
if (!defined('EOU_RENDER')) {
    exit;
}

function eou_h($value) {
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function eou_icon($name) {
    if (!preg_match('/^[a-z-]+$/', $name)) {
        return '';
    }
    $path = dirname(__DIR__) . '/assets/icons/' . $name . '.svg';
    return is_file($path) ? file_get_contents($path) : '';
}

function eou_picture($file, $alt, $class = '', $eager = false) {
    $size = getimagesize(dirname(__DIR__) . '/assets/images/' . basename($file));
    $dimensions = $size ? ' width="' . $size[0] . '" height="' . $size[1] . '"' : '';
    echo '<img class="' . eou_h($class) . '" src="' . eou_h(eou_asset($file)) . '" alt="' . eou_h($alt) . '"' . $dimensions . ' loading="' . ($eager ? 'eager' : 'lazy') . '" decoding="async"' . ($eager ? ' fetchpriority="high"' : '') . '>';
}

function eou_brand() {
    ?><a class="brand" href="<?php echo eou_h(eou_url('home')); ?>" aria-label="Echoes of Unity home">
        <img class="brand-crest" src="<?php echo eou_h(eou_setting('logo_image') ?: eou_asset('crest.png')); ?>" alt="" width="52" height="52">
        <span><strong>Echoes <small>of</small> Unity</strong><em><?php echo eou_h(eou_setting('tagline')); ?></em></span>
    </a><?php
}

function eou_navigation($section) {
    ?><a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
        <div class="header-inner">
            <?php eou_brand(); ?>
            <button class="menu-toggle icon-button" type="button" aria-label="Open menu" aria-controls="primary-nav" aria-expanded="false"><?php echo eou_icon('menu'); ?></button>
            <nav id="primary-nav" class="primary-nav" aria-label="Main navigation"><?php if (!function_exists('eou_custom_nav') || !eou_custom_nav()) : ?><ul>
                <?php foreach (eou_sections() as $slug => $label) : ?>
                    <li><a href="<?php echo eou_h(eou_url($slug)); ?>"<?php echo $slug === $section ? ' aria-current="page"' : ''; ?>><?php echo eou_h($label); ?></a></li>
                <?php endforeach; ?>
            </ul><?php endif; ?></nav>
            <a class="button header-action" href="<?php echo eou_h(eou_setting('wishlist_url') ?: eou_url('news')); ?>"><?php echo eou_icon(eou_setting('wishlist_url') ? 'heart' : 'compass'); ?><?php echo eou_setting('wishlist_url') ? 'Wishlist now' : 'Follow the journey'; ?></a>
        </div>
    </header><?php
}

function eou_hero($section) {
    $images = array('home' => 'hero.png', 'world' => 'hero.png', 'kinari' => 'bond.png', 'gameplay' => 'flight.png', 'media' => 'hero.png', 'news' => 'sanctuary.png', 'about' => 'bond.png');
    $image = $images[$section];
    $override = eou_setting($section === 'home' ? 'hero_image' : $section . '_image');
    ?><section class="hero <?php echo $section === 'home' ? 'hero-home' : 'hero-inner'; ?> hero-<?php echo eou_h($section); ?>" aria-labelledby="hero-title">
        <img class="hero-art" src="<?php echo eou_h($override ?: eou_asset($image)); ?>" alt="" fetchpriority="high" decoding="async">
        <div class="hero-wash"></div>
        <div class="hero-content wrap">
            <p class="eyebrow"><?php echo $section === 'home' ? 'An adventure in the making' : 'Echoes of Unity'; ?></p>
            <h1 id="hero-title"><?php echo eou_h(eou_setting($section . '_heading')); ?></h1>
            <p class="hero-subtitle"><?php echo eou_h(eou_setting($section . '_subheading')); ?></p>
            <p class="hero-description"><?php echo eou_h(eou_setting($section . '_intro')); ?></p>
            <div class="hero-actions">
                <a class="button" href="<?php echo eou_h($section === 'home' ? eou_url('world') : '#discover'); ?>"><?php echo eou_icon('compass'); ?><?php echo $section === 'home' ? 'Explore the world' : 'Discover more'; ?></a>
                <?php if (eou_setting('trailer_url')) : ?><a class="text-link" href="<?php echo eou_h(eou_setting('trailer_url')); ?>"><?php echo eou_icon('play'); ?>Watch trailer</a><?php else : ?><a class="text-link" href="<?php echo eou_h(eou_url('media')); ?>"><?php echo eou_icon('image'); ?>View concept art</a><?php endif; ?>
            </div>
        </div>
        <p class="hero-note">Different lands.<br>Different Kinari.<br>A shared future.</p>
        <span class="art-label">Concept art · In development</span>
    </section><?php
}

function eou_feature_strip() {
    $items = array(
        array('compass', 'A living world', 'Eight regions, each with its own culture and stories.'),
        array('paw-print', 'Unique Kinari', 'Different by nature. United by bond.'),
        array('gem', 'Meaningful growth', 'Experience, bond and essence shape your journey.'),
        array('house', 'A growing home', 'Reconnect regions and watch Crosshaven evolve.'),
        array('globe', 'A shared future', 'Restore balance without losing what makes each place unique.'),
    );
    ?><section class="feature-strip" aria-label="At a glance"><div class="wrap feature-grid"><?php foreach ($items as $item) : ?><div class="feature"><span class="feature-icon"><?php echo eou_icon($item[0]); ?></span><div><h2><?php echo eou_h($item[1]); ?></h2><p><?php echo eou_h($item[2]); ?></p></div></div><?php endforeach; ?></div></section><?php
}

function eou_card($image, $title, $text, $section, $label) {
    ?><article class="story-card"><?php eou_picture($image, $title, 'card-art'); ?><div class="card-copy"><h2><?php echo eou_h($title); ?></h2><p><?php echo eou_h($text); ?></p><a class="text-link" href="<?php echo eou_h(eou_url($section)); ?>"><?php echo eou_h($label); ?><?php echo eou_icon('arrow-right'); ?></a></div></article><?php
}

function eou_home() {
    eou_feature_strip();
    ?><section id="discover" class="section wrap" aria-label="Discover Echoes of Unity"><div class="story-grid">
        <?php eou_card('bond.png', 'Meet the Kinari', 'From playful companions to majestic mounts, every Kinari has its own habitat, behaviour and way to bond.', 'kinari', 'Explore Kinari'); ?>
        <?php eou_card('hero.png', 'Explore eight regions', 'Vibrant landscapes, distinct cultures and hidden paths. Each region has a part to play in uniting the world.', 'world', 'Discover the world'); ?>
        <?php eou_card('tide.png', 'Your journey', 'Explore. Learn. Befriend. Help restore balance and uncover the truth behind the Severance.', 'gameplay', 'See gameplay'); ?>
    </div></section>
    <section class="journey-band"><div class="wrap journey-band-content"><p class="eyebrow">More than a companion</p><h2>A bond that changes<br>the way you explore.</h2><p>Travel beside your Kinari. Grow through shared experiences. Find new ways forward, together.</p><a class="button button-light" href="<?php echo eou_h(eou_url('gameplay')); ?>">Discover your journey<?php echo eou_icon('arrow-right'); ?></a></div><?php eou_picture('flight.png', '', 'band-art'); ?></section>
    <section class="section wrap"><div class="section-heading"><div><p class="eyebrow">A closer look</p><h2>Moments from the world</h2></div><a class="text-link" href="<?php echo eou_h(eou_url('media')); ?>">All concept art<?php echo eou_icon('arrow-right'); ?></a></div><?php eou_gallery_grid(array_slice(eou_gallery(), 1, 3)); ?></section><?php
}

function eou_world() {
    ?><section id="discover" class="section wrap"><div class="section-heading"><div><p class="eyebrow">Different lands. A stronger tomorrow.</p><h2>The eight regions</h2></div><a class="text-link" href="#world-map">View world map<?php echo eou_icon('map'); ?></a></div>
    <div class="region-grid"><?php foreach (eou_regions() as $region) : ?><article class="region-card <?php echo eou_h($region['colour']); ?>" id="<?php echo eou_h($region['slug']); ?>">
        <div class="region-preview"><?php if ($region['image'] === 'world-map.png') : ?><span class="map-window map-<?php echo eou_h($region['slug']); ?>" role="img" aria-label="<?php echo eou_h($region['name'] . ' on the illustrated world map'); ?>"></span><?php else : eou_picture($region['image'], $region['name'] . ' concept art'); endif; ?></div>
        <div class="region-copy"><span class="affinity"><?php echo eou_icon($region['icon']); ?><?php echo eou_h($region['affinity']); ?></span><h3><?php echo eou_h($region['name']); ?></h3><p><?php echo eou_h($region['intro']); ?></p><details><summary>Explore region<?php echo eou_icon('plus'); ?></summary><p><?php echo eou_h($region['detail']); ?></p><a href="<?php echo eou_h(eou_url('kinari') . '#' . $region['slug']); ?>">Meet its Kinari<?php echo eou_icon('arrow-right'); ?></a></details></div>
    </article><?php endforeach; ?></div></section>
    <section class="crosshaven-band section"><div class="wrap two-column"><div><p class="eyebrow">At the heart of it all</p><h2>Crosshaven</h2><p class="lead">A city for a brighter tomorrow.</p><p>A shared home where people from every region meet, trade and plan for the future. As regions reconnect, Crosshaven grows with them.</p><p>Connection does not mean becoming the same. Each region keeps the culture and identity that make it special.</p></div><?php eou_picture('hero.png', 'Crosshaven surrounded by rivers, mountains and the eight regions.', 'wide-art'); ?></div></section>
    <section id="world-map" class="section wrap"><div class="section-heading"><div><p class="eyebrow">Many paths. One tomorrow.</p><h2>A world to explore</h2></div></div><figure class="world-map"><?php eou_picture('world-map.png', 'Concept map of Embercrag, Azure Reach, Greenhollow, Stormvale, Stonefall, Frostmere, Skyridge and Duskmire around Crosshaven.'); ?><figcaption>World map concept. Names and layouts may evolve during development.</figcaption></figure></section><?php
}

function eou_kinari() {
    ?><section id="discover" class="section wrap"><div class="section-heading"><div><p class="eyebrow">Every bond begins with curiosity</p><h2>Kinari of the eight regions</h2><p>Explore the regional concept rosters.</p></div></div>
    <form class="filter-bar" data-kinari-filters role="search"><label class="search-field"><?php echo eou_icon('search'); ?><span class="sr-only">Search regional Kinari</span><input type="search" name="search" placeholder="Search region or affinity" autocomplete="off"></label><label class="select-field"><span>Region</span><select name="region"><option value="all">All regions</option><?php foreach (eou_regions() as $region) : ?><option value="<?php echo eou_h($region['slug']); ?>"><?php echo eou_h($region['name']); ?></option><?php endforeach; ?></select></label><p class="filter-count" data-count aria-live="polite">8 regional rosters</p></form>
    <div class="kinari-grid"><?php foreach (eou_regions() as $region) : ?><article class="kinari-card <?php echo eou_h($region['colour']); ?>" id="<?php echo eou_h($region['slug']); ?>" data-region="<?php echo eou_h($region['slug']); ?>" data-search="<?php echo eou_h(strtolower($region['name'] . ' ' . $region['affinity'] . ' ' . $region['intro'])); ?>"><a class="roster-image" href="<?php echo eou_h(eou_asset($region['roster'])); ?>" data-lightbox data-caption="<?php echo eou_h($region['name'] . ' Kinari concept roster'); ?>"><?php eou_picture($region['roster'], $region['name'] . ' Kinari concept roster with creature designs and evolution studies.'); ?><span class="image-open"><?php echo eou_icon('expand'); ?><span class="sr-only">View full roster</span></span></a><div class="kinari-copy"><span class="affinity"><?php echo eou_icon($region['icon']); ?><?php echo eou_h($region['affinity']); ?></span><h3><?php echo eou_h($region['name']); ?></h3><p><?php echo eou_h($region['intro']); ?></p><a class="text-link" href="<?php echo eou_h(eou_url('world') . '#' . $region['slug']); ?>">Explore their home<?php echo eou_icon('arrow-right'); ?></a></div></article><?php endforeach; ?></div><p class="empty-state" data-empty hidden>No matching rosters. Try another region or search.</p></section>
    <section class="section tinted"><div class="wrap two-column"><?php eou_picture('bond.png', 'An explorer earns the trust of a forest Kinari.', 'wide-art'); ?><div><p class="eyebrow">Different by nature. United by bond.</p><h2>Trust is part of the adventure.</h2><p>Learn how a Kinari lives before you approach. Shared experiences, care and time together help a bond grow.</p><p>Your active companion travels beside you. Eligible species can help you traverse the world as your bond develops.</p><a class="text-link" href="<?php echo eou_h(eou_url('gameplay')); ?>">How your journey grows<?php echo eou_icon('arrow-right'); ?></a></div></div></section><?php
}

function eou_gameplay() {
    $features = array(
        array('hero.png', 'Explore a living world', 'Discover towns, sanctuaries, ancient places and landscapes shaped by eight distinct regions. Follow the paths that catch your curiosity.'),
        array('bond.png', 'Meet and bond with Kinari', 'Observe wild Kinari and learn their behaviour. Build trust through shared experiences, care and the journey you take together.'),
        array('guardian.png', 'Real-time battles', 'Use three moves with independent reuse cooldowns. Read the moment, choose your timing and grow your Kinari through experience.'),
        array('tide.png', 'Your active companion', 'A Kinari travels beside you, helping you explore and interact with the world. Companionship and shared activities build your bond.'),
        array('flight.png', 'Mounts and traversal', 'Riding belongs to your active companion. Eligible species and a strong bond can open new ways through the landscape.'),
        array('sanctuary.png', 'Sanctuaries and care', 'Sanctuaries give Kinari a place to belong. Help with regional work, care for your companions and support the people you meet.'),
    );
    ?><section id="discover" class="section wrap"><div class="section-heading"><div><p class="eyebrow">Adventure with purpose</p><h2>Explore. Bond. Restore.</h2></div></div><div class="gameplay-grid"><?php foreach ($features as $feature) : ?><article class="gameplay-card"><?php eou_picture($feature[0], $feature[1] . ' concept art'); ?><div><h3><?php echo eou_h($feature[1]); ?></h3><p><?php echo eou_h($feature[2]); ?></p></div></article><?php endforeach; ?></div></section>
    <section class="section tinted"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">Three connected paths</p><h2>Meaningful progression</h2><p>Growth is more than a single level.</p></div></div><div class="growth-grid"><article><?php echo eou_icon('swords'); ?><h3>Experience</h3><p>Build Power and attacks through your journey and battles.</p></article><article><?php echo eou_icon('heart'); ?><h3>Bond</h3><p>Shared experiences unlock world talents and deepen companionship.</p></article><article><?php echo eou_icon('gem'); ?><h3>Essence</h3><p>Support eligible evolution and your Kinari's continued growth.</p></article></div></div></section>
    <section class="section wrap"><div class="two-column"><div><p class="eyebrow">Reconnect a fractured land</p><h2>The Unity Band</h2><p>Your journey draws the regions back together. Restore sanctuaries, support communities and uncover the threat behind the Severance.</p><p>As new connections form, Crosshaven changes and new opportunities emerge.</p></div><?php eou_picture('unity-band.png', 'Unity Band concept showing its connections to eight regional essences.', 'contained-art'); ?></div><div class="gameplay-loop" aria-label="The gameplay loop"><?php foreach (array('Explore', 'Learn', 'Bond', 'Grow', 'Restore', 'Discover more') as $i => $step) : ?><div><span><?php echo $i + 1; ?></span><strong><?php echo eou_h($step); ?></strong></div><?php endforeach; ?></div><p class="development-note">Features describe the current design direction. Art and mechanics may change during development.</p></section><?php
}

function eou_gallery_grid($items) {
    ?><div class="gallery-grid"><?php foreach ($items as $item) : ?><figure data-category="<?php echo eou_h($item['category']); ?>"><a href="<?php echo eou_h(eou_asset($item['image'])); ?>" data-lightbox data-caption="<?php echo eou_h($item['title']); ?>"><?php eou_picture($item['image'], $item['alt']); ?><span class="image-open"><?php echo eou_icon('expand'); ?><span class="sr-only">View image</span></span></a><figcaption><strong><?php echo eou_h($item['title']); ?></strong><span>Concept art</span></figcaption></figure><?php endforeach; ?></div><?php
}

function eou_media() {
    ?><section id="discover" class="section wrap"><div class="section-heading"><div><p class="eyebrow">The art of the adventure</p><h2>Concept gallery</h2></div><div class="segmented" role="group" aria-label="Filter concept art"><button type="button" data-gallery-filter="all" aria-pressed="true">All art</button><button type="button" data-gallery-filter="world" aria-pressed="false">The world</button><button type="button" data-gallery-filter="kinari" aria-pressed="false">Kinari &amp; bonds</button></div></div><?php eou_gallery_grid(eou_gallery()); ?><p class="development-note">All images are development concept art. They are not a claim of released or final gameplay.</p></section><?php
}

function eou_design_notes() {
    ?><div class="news-grid"><article class="news-card"><?php eou_picture('hero.png', 'The eight regions around Crosshaven.'); ?><div><p class="eyebrow">Design notebook</p><h3>Eight regions. One shared future.</h3><p>Reconnection preserves each region's identity. Their differences are what make the world worth exploring.</p><a class="text-link" href="<?php echo eou_h(eou_url('world')); ?>">Explore the world<?php echo eou_icon('arrow-right'); ?></a></div></article><article class="news-card"><?php eou_picture('bond.png', 'A first encounter with a forest Kinari.'); ?><div><p class="eyebrow">Design notebook</p><h3>More than collecting creatures</h3><p>The Kinari are companions with their own homes and behaviours. A meaningful bond takes shared experience.</p><a class="text-link" href="<?php echo eou_h(eou_url('kinari')); ?>">Meet the Kinari<?php echo eou_icon('arrow-right'); ?></a></div></article><article class="news-card"><?php eou_picture('flight.png', 'A Kinari carries an explorer toward a floating settlement.'); ?><div><p class="eyebrow">Design notebook</p><h3>Growing through the journey</h3><p>Experience, bond and essence shape growth. Companions can open up new ways to explore.</p><a class="text-link" href="<?php echo eou_h(eou_url('gameplay')); ?>">Discover gameplay<?php echo eou_icon('arrow-right'); ?></a></div></article></div><?php
}

function eou_news() {
    ?><section id="discover" class="section wrap"><div class="section-heading"><div><p class="eyebrow">Inside Echoes of Unity</p><h2>Development journal</h2></div></div><?php
    if (function_exists('eou_posts') && eou_posts()) {
        // WordPress supplies published posts here; the flat export keeps evergreen design notes.
    } else {
        ?><p class="journal-empty">Development announcements will appear here. In the meantime, explore the design notebook.</p><?php eou_design_notes();
    }
    ?></section><section class="section tinted"><div class="wrap follow-section"><p class="eyebrow">Join the journey</p><h2>Stay connected to the world.</h2><p>Follow the project as its regions, stories and Kinari take shape.</p><div class="hero-actions"><?php eou_social_links(); ?><?php if (eou_setting('newsletter_url')) : ?><a class="button" href="<?php echo eou_h(eou_setting('newsletter_url')); ?>">Sign up for updates<?php echo eou_icon('arrow-right'); ?></a><?php else : ?><a class="button" href="<?php echo eou_h(eou_url('about')); ?>">About the project<?php echo eou_icon('arrow-right'); ?></a><?php endif; ?></div></div></section><?php
}

function eou_about() {
    ?><section id="discover" class="section wrap"><div class="two-column"><div><p class="eyebrow">Wild Worlds · Echoes of Unity</p><h2>Different by nature.<br>United by bond.</h2><p class="lead">An adventure about finding connection without losing what makes you different.</p><p>Echoes of Unity brings exploration, creature companionship and regional restoration into a shared journey. At its centre are the Kinari and the cultures that make each region their home.</p><p>Help a fractured land reconnect, grow alongside a companion and find the stories waiting beyond the next path.</p></div><?php eou_picture('sanctuary.png', 'Kinari and people share a peaceful sanctuary garden.', 'wide-art'); ?></div></section>
    <section class="section tinted"><div class="wrap values-grid"><article><?php echo eou_icon('compass'); ?><h3>Curiosity</h3><p>A world full of places, creatures and stories worth discovering.</p></article><article><?php echo eou_icon('heart'); ?><h3>Connection</h3><p>Companionship grows through care and shared experiences.</p></article><article><?php echo eou_icon('sprout'); ?><h3>Restoration</h3><p>A brighter future built by helping communities flourish together.</p></article></div></section>
    <section class="section wrap about-contact"><p class="eyebrow">A world in the making</p><h2>Follow the adventure</h2><p>The game is in development. Explore the concept gallery and design notes for a closer look.</p><div class="hero-actions"><a class="button" href="<?php echo eou_h(eou_url('news')); ?>">Development journal<?php echo eou_icon('arrow-right'); ?></a><?php if (eou_setting('contact_email')) : ?><a class="text-link" href="mailto:<?php echo eou_h(eou_setting('contact_email')); ?>">Contact Wild Worlds<?php echo eou_icon('mail'); ?></a><?php endif; ?></div></section><?php
}

function eou_render_page($section) {
    if (!array_key_exists($section, eou_sections())) {
        $section = 'home';
    }
    eou_hero($section);
    $render = 'eou_' . $section;
    $render();
}

function eou_social_links() {
    foreach (array('youtube' => 'YouTube', 'instagram' => 'Instagram', 'discord' => 'Discord') as $key => $label) {
        if (eou_setting($key . '_url')) {
            echo '<a class="text-link" href="' . eou_h(eou_setting($key . '_url')) . '">' . eou_h($label) . eou_icon('arrow-up-right') . '</a>';
        }
    }
}

function eou_site_footer() {
    ?><footer class="site-footer"><div class="wrap footer-top"><div><p class="eyebrow">Echoes of Unity</p><h2><?php echo eou_h(eou_setting('footer_heading')); ?></h2><p><?php echo eou_h(eou_setting('footer_intro')); ?></p></div><div class="footer-follow"><h3>Join the journey</h3><p><?php echo eou_h(eou_setting('tagline')); ?></p><?php if (eou_setting('newsletter_url')) : ?><a class="button" href="<?php echo eou_h(eou_setting('newsletter_url')); ?>">Sign up for updates<?php echo eou_icon('arrow-right'); ?></a><?php else : ?><a class="button" href="<?php echo eou_h(eou_url('news')); ?>">Development journal<?php echo eou_icon('arrow-right'); ?></a><?php endif; ?></div></div><div class="wrap footer-bottom"><p>&copy; <?php echo date('Y'); ?> Wild Worlds. Echoes of Unity.</p><div class="footer-links"><?php eou_social_links(); ?><a href="<?php echo eou_h(eou_url('about')); ?>">About</a><?php if (function_exists('get_privacy_policy_url') && get_privacy_policy_url()) : ?><a href="<?php echo eou_h(get_privacy_policy_url()); ?>">Privacy</a><?php endif; ?></div><p>In development · Concept art</p></div></footer>
    <dialog class="lightbox" aria-labelledby="lightbox-caption"><button class="icon-button lightbox-close" type="button" aria-label="Close image"><?php echo eou_icon('x'); ?></button><img alt=""><p id="lightbox-caption"></p><div class="lightbox-controls"><button type="button" class="icon-button" data-lightbox-prev aria-label="Previous image"><?php echo eou_icon('arrow-left'); ?></button><a class="icon-button" data-lightbox-original aria-label="Open original image" target="_blank" rel="noopener"><?php echo eou_icon('external-link'); ?></a><button type="button" class="icon-button" data-lightbox-next aria-label="Next image"><?php echo eou_icon('arrow-right'); ?></button></div></dialog><?php
}
