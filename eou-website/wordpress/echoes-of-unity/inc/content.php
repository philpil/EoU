<?php
/** Shared content for the WordPress theme and the flat export. */
if (!defined('EOU_RENDER')) {
    exit;
}

function eou_sections() {
    return array('home' => 'Home', 'world' => 'The World', 'kinari' => 'Kinari', 'gameplay' => 'Gameplay', 'media' => 'Media', 'news' => 'News', 'about' => 'About');
}

function eou_defaults() {
    return array(
        'tagline' => 'Different by nature. United by bond.',
        'home_heading' => 'Echoes of Unity',
        'home_subheading' => 'Explore a world divided. Unite it through bond.',
        'home_intro' => 'An open-world adventure RPG about extraordinary Kinari, eight distinct regions and the bonds that bring a fractured land together.',
        'world_heading' => 'The World',
        'world_subheading' => 'Eight unique regions. One shared future.',
        'world_intro' => 'From ancient forests to islands above the clouds, every region has its own culture, Kinari and stories. At the heart of it all is Crosshaven, where their paths meet.',
        'kinari_heading' => 'Meet the Kinari',
        'kinari_subheading' => 'Extraordinary by nature. Companions by choice.',
        'kinari_intro' => 'Discover the creatures that call this world home. Learn their behaviour, earn their trust and grow together through the journey.',
        'gameplay_heading' => 'Your Journey',
        'gameplay_subheading' => 'Explore. Bond. Restore. Together.',
        'gameplay_intro' => 'Discover wild Kinari, travel with a companion and help the regions reconnect. The journey grows through experience, bond and essence, not just levels.',
        'media_heading' => 'A World of Wonders',
        'media_subheading' => 'A glimpse of the journey ahead.',
        'media_intro' => 'Explore the concept art behind Echoes of Unity: its landscapes, companions and moments of connection. These are development concepts, not final gameplay captures.',
        'news_heading' => 'From the Journey',
        'news_subheading' => 'Inside the world of Echoes of Unity.',
        'news_intro' => 'Explore the ideas shaping the adventure and follow development as the world comes together.',
        'about_heading' => 'A Shared Future',
        'about_subheading' => 'A brighter tomorrow is a kinder world.',
        'about_intro' => 'Echoes of Unity is a Wild Worlds project built around a simple idea: differences make a world richer, and meaningful bonds make it stronger.',
        'footer_heading' => 'A world worth exploring together.',
        'footer_intro' => 'Different regions. Different Kinari. A shared future.',
        'wishlist_url' => '', 'trailer_url' => '', 'newsletter_url' => '',
        'contact_email' => '', 'youtube_url' => '', 'instagram_url' => '', 'discord_url' => '',
        'hero_image' => '', 'logo_image' => '', 'world_image' => '', 'kinari_image' => '', 'gameplay_image' => '', 'about_image' => '',
    );
}

function eou_image_manifest() {
    return array(
        'hero.png' => 'story-and-key-art/sunrise-over-crosshaven.png',
        'crest.png' => 'branding/fantasy-compass-crest-emblem.png',
        'logo.png' => 'branding/echoes-of-unity-fantasy-emblem.png',
        'bond.png' => 'story-and-key-art/first-bond-in-greenhollow.png',
        'tide.png' => 'story-and-key-art/azure-reach-with-a-tidebound-kinari.png',
        'flight.png' => 'story-and-key-art/kinari-soars-toward-skyridge.png',
        'ember.png' => 'story-and-key-art/restore-embercrag-with-a-tide-kinari.png',
        'storm.png' => 'story-and-key-art/stormvale-ruins-under-violet-lightning.png',
        'sanctuary.png' => 'story-and-key-art/kinari-welcome-in-the-sanctuary-garden.png',
        'guardian.png' => 'story-and-key-art/kinari-stand-against-the-guardian.png',
        'world-map.png' => 'world-and-regions/echoes-of-unity-fantasy-world-map.png',
        'unity-band.png' => 'unity-band-and-trials/unity-band-eight-essences-one-world.png',
        'ember-roster.png' => 'kinari-and-characters/embercrag-kinari-evolution-roster.png',
        'tide-roster.png' => 'kinari-and-characters/azure-reach-kinari-creature-roster.png',
        'verdant-roster.png' => 'kinari-and-characters/greenhollow-kinari-creature-roster.png',
        'storm-roster.png' => 'kinari-and-characters/stormvale-kinari-creature-roster.png',
        'stone-roster.png' => 'kinari-and-characters/stonefall-kinari-creature-roster.png',
        'frost-roster.png' => 'kinari-and-characters/frostmere-kinari-evolution-roster.png',
        'gale-roster.png' => 'kinari-and-characters/skyridge-kinari-gale-creature-roster.png',
        'umbral-roster.png' => 'kinari-and-characters/duskmire-kinari-twilight-marsh-roster.png',
    );
}

function eou_regions() {
    return array(
        array('slug' => 'embercrag', 'name' => 'Embercrag', 'affinity' => 'Ember', 'icon' => 'flame', 'colour' => 'ember', 'image' => 'ember.png', 'roster' => 'ember-roster.png', 'intro' => 'Volcanic peaks, molten rivers and resilient Kinari.', 'detail' => 'A land shaped by fire. Explore volcanic landscapes and settlements built to endure, and discover the Kinari adapted to their warmth.'),
        array('slug' => 'azure-reach', 'name' => 'Azure Reach', 'affinity' => 'Tide', 'icon' => 'waves', 'colour' => 'tide', 'image' => 'tide.png', 'roster' => 'tide-roster.png', 'intro' => 'Coastal shores, bright waters and playful Kinari.', 'detail' => 'Follow the coast through island settlements and shimmering waterways. Here, life and culture move with the water.'),
        array('slug' => 'greenhollow', 'name' => 'Greenhollow', 'affinity' => 'Verdant', 'icon' => 'sprout', 'colour' => 'verdant', 'image' => 'bond.png', 'roster' => 'verdant-roster.png', 'intro' => 'Ancient forests, living canopies and gentle Kinari.', 'detail' => 'Winding paths lead beneath great forest canopies. Take your time, notice the small things and meet the creatures that thrive among the trees.'),
        array('slug' => 'stormvale', 'name' => 'Stormvale', 'affinity' => 'Storm', 'icon' => 'zap', 'colour' => 'storm', 'image' => 'storm.png', 'roster' => 'storm-roster.png', 'intro' => 'Storm-swept highlands and bold Kinari.', 'detail' => 'Violet lightning illuminates old ruins and rugged highlands. The landscape holds traces of the past and the creatures that weather its storms.'),
        array('slug' => 'stonefall', 'name' => 'Stonefall', 'affinity' => 'Stone', 'icon' => 'mountain', 'colour' => 'stone', 'image' => 'world-map.png', 'roster' => 'stone-roster.png', 'intro' => 'Rugged cliffs, deep caverns and steadfast Kinari.', 'detail' => 'A region of stone, dramatic cliffs and enduring settlements. Seek out its hidden paths and meet the Kinari shaped by this rocky home.'),
        array('slug' => 'frostmere', 'name' => 'Frostmere', 'affinity' => 'Frost', 'icon' => 'snowflake', 'colour' => 'frost', 'image' => 'world-map.png', 'roster' => 'frost-roster.png', 'intro' => 'Frozen plains, icy peaks and enduring Kinari.', 'detail' => 'Explore a wintry landscape of snow-covered peaks and ice. Its creatures and communities have their own ways of flourishing in the cold.'),
        array('slug' => 'skyridge', 'name' => 'Skyridge', 'affinity' => 'Gale', 'icon' => 'feather', 'colour' => 'gale', 'image' => 'flight.png', 'roster' => 'gale-roster.png', 'intro' => 'Towering highlands, floating islands and soaring Kinari.', 'detail' => 'Look beyond the clouds to highland settlements and islands in the sky. Some companions can open new ways to travel as your bond grows.'),
        array('slug' => 'duskmire', 'name' => 'Duskmire', 'affinity' => 'Umbral', 'icon' => 'moon', 'colour' => 'umbral', 'image' => 'world-map.png', 'roster' => 'umbral-roster.png', 'intro' => 'Misty swamps, glowing bogs and mysterious Kinari.', 'detail' => 'A twilight marsh full of quiet mysteries. Glowing plants and ancient places reward those who venture deeper into the mist.'),
    );
}

function eou_gallery() {
    return array(
        array('image' => 'hero.png', 'title' => 'A brighter tomorrow', 'category' => 'world', 'alt' => 'An explorer and an Ember Kinari overlook Crosshaven and the eight regions at sunrise.'),
        array('image' => 'bond.png', 'title' => 'First bond in Greenhollow', 'category' => 'kinari', 'alt' => 'An explorer offers a hand to a leaf-covered Kinari in a sunlit forest.'),
        array('image' => 'tide.png', 'title' => 'A Tidebound companion', 'category' => 'kinari', 'alt' => 'A young explorer walks beside a Tide Kinari floating in a water bubble by the coast.'),
        array('image' => 'flight.png', 'title' => 'Toward Skyridge', 'category' => 'world', 'alt' => 'An explorer rides a winged Kinari above clouds and floating islands.'),
        array('image' => 'ember.png', 'title' => 'Restore Embercrag', 'category' => 'world', 'alt' => 'An explorer and a Tide Kinari work together in a volcanic landscape.'),
        array('image' => 'storm.png', 'title' => 'Stormvale ruins', 'category' => 'world', 'alt' => 'Ancient ruins stand beneath violet lightning in Stormvale.'),
        array('image' => 'sanctuary.png', 'title' => 'A place to belong', 'category' => 'kinari', 'alt' => 'Kinari and an explorer gather in a green sanctuary garden.'),
        array('image' => 'guardian.png', 'title' => 'Stand together', 'category' => 'kinari', 'alt' => 'An explorer and Kinari face a towering guardian together.'),
        array('image' => 'world-map.png', 'title' => 'Eight regions, one journey', 'category' => 'world', 'alt' => 'Illustrated concept map showing Crosshaven surrounded by all eight regions.'),
    );
}
