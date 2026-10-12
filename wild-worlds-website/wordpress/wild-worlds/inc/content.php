<?php
/** Studio content shared by WordPress and the buildless export. */
if (!defined('WW_RENDER')) { exit; }
function ww_sections() {
    return array('home'=>'Home', 'games'=>'Games', 'about'=>'About', 'news'=>'News', 'careers'=>'Careers', 'contact'=>'Contact');
}
function ww_defaults() {
    $defaults = array(
        'tagline'=>'Worlds worth getting lost in.',
        'footer_heading'=>'There’s so much more to explore.',
        'footer_intro'=>'Follow the worlds, characters and adventures we’re creating.',
        'wishlist_url'=>'', 'trailer_url'=>'', 'newsletter_url'=>'', 'game_url'=>'',
        'contact_email'=>'', 'youtube_url'=>'', 'instagram_url'=>'', 'discord_url'=>'',
        'hero_image'=>'', 'games_image'=>'', 'news_image'=>'', 'about_image'=>'', 'careers_image'=>'', 'contact_image'=>'', 'logo_image'=>''
    );
    $pages = array(
        'home'=>array('Wild Worlds', 'Entertainment', 'We create games that bring people to vibrant worlds, memorable characters and adventures that stay with you.'),
        'games'=>array('Our Games', 'Distinctive worlds. Memorable characters.', 'Our journey begins with Echoes of Unity: an adventure about extraordinary creatures, distinct lands and meaningful bonds.'),
        'about'=>array('About Us', 'People. Worlds. Possibilities.', 'Wild Worlds Entertainment is an independent game studio creating distinctive worlds, memorable characters and adventures that stay with you.'),
        'news'=>array('News', 'Stories from our journey.', 'Behind the scenes, development ideas and artwork from the worlds we’re creating.'),
        'careers'=>array('Create with us', 'Curiosity. Creativity. Care.', 'Discover the values behind Wild Worlds and follow our journey as the studio grows.'),
        'contact'=>array('Let’s connect', 'Every adventure starts with a conversation.', 'Find our official contact and community links as they become available.')
    );
    foreach ($pages as $key=>$copy) { foreach (array('heading','subheading','intro') as $i=>$suffix) { $defaults[$key.'_'.$suffix]=$copy[$i]; } }
    return $defaults;
}
function ww_notes() {
    return array(
        array('id'=>'kinari','title'=>'A first look at the Kinari','category'=>'art','label'=>'Art & design','image'=>'bond.png','copy'=>'Companions with their own homes, behaviours and ways to bond. Kinari are at the heart of Echoes of Unity.','body'=>'A meaningful encounter begins with curiosity. The Kinari inhabit eight distinct regions, each shaped by its own affinity. Their concept designs explore the relationship between a creature and its home, from gentle forest companions to creatures adapted to coastlines and volcanic terrain.'),
        array('id'=>'world','title'=>'Building a living world','category'=>'development','label'=>'Development','image'=>'hero.png','copy'=>'Eight distinctive regions and a shared home in Crosshaven.','body'=>'Echoes of Unity begins in a divided world. Exploration and restoration gradually bring its regions back into contact. Crosshaven grows through those connections, while each region keeps the culture and identity that make it worth discovering.'),
        array('id'=>'journey','title'=>'Our journey begins','category'=>'studio','label'=>'Studio notebook','image'=>'sanctuary.png','copy'=>'A first world built around curiosity, connection and a brighter future.','body'=>'Wild Worlds begins with Echoes of Unity. Our focus is a world full of character and adventures with purpose. This notebook shares the ideas and concept art shaping that journey, while development announcements will be published as the project progresses.'),
        array('id'=>'travel','title'=>'Travelling together','category'=>'development','label'=>'Development','image'=>'flight.png','copy'=>'Shared adventures can open new ways to explore.','body'=>'Companionship is part of the journey. Eligible Kinari species can support traversal as bonds grow. The designs explore how a companion’s nature can change the player’s relationship with a landscape, from moving over water to reaching the highlands.')
    );
}
