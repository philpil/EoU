# Wild Worlds Entertainment website

Matching WordPress and flat HTML/CSS/JS versions of the Wild Worlds studio designs. Cream panels, dark teal branding, fantasy landscapes and the “Worlds worth getting lost in.” tagline.

Both include **Home, Games, About, News, Careers and Contact**, with responsive navigation, a searchable development notebook and keyboard-accessible concept-art viewer. Echoes of Unity is the featured game. The four original studio mockups informed the layout; the site uses real HTML elements and local artwork rather than embedding mockup screenshots. The scalable double-W mark is a code-native interpretation of the reference branding.

## WordPress

Install `wild-worlds-wordpress-theme.zip` through **Appearance → Themes → Add New → Upload Theme**, then activate it. Select **Appearance → Wild Worlds setup → Create Wild Worlds pages** to create the six pages and set the front page. Existing pages and posts are preserved; setup changes the Reading front-page settings and clears a separate posts-page assignment. Repeating setup reuses existing studio pages.

Use **Appearance → Customize → Wild Worlds Entertainment** for page headings, descriptions, tagline, footer, main artwork, game website, trailer, newsletter, public contact email and social destinations. Add your own navigation through the Primary navigation menu location. Additional section page-editor content appears below the designed content; the landing front page uses Customizer content.

WordPress posts appear on News with pagination; single posts, archives, search, featured images, comments and privacy-page links are supported. Newsletter buttons open your chosen provider. The theme does not collect emails or pretend to submit a contact form. Without configured destinations, visitors can browse useful internal pages.

Declared requirements: WordPress 6.4+, PHP 7.4+. PHP checks used 8.3; a live WordPress installation has not been tested.

## Flat site

Unzip `wild-worlds-flat-site.zip` and open `flat/index.html`. For hosting, upload the **contents** of `flat/` to your web root, keeping all assets. It runs without build tools, external fonts, a CDN or a backend.

Edit HTML, CSS and JS directly, or edit the shared theme presentation and rebuild:

```sh
php tools/build-flat.php
```

Optional link and copy overrides go in `tools/flat-settings.json`, using keys from `ww_defaults()` in `wordpress/wild-worlds/inc/content.php`. Rebuilding replaces flat files; WordPress Customizer changes are stored in its database and are not automatically exported.

The flat News page contains evergreen notebook articles with search/category filters. WordPress uses actual published posts when available and the same notebook when none exist. There are no invented publication dates, job vacancies, team biographies or future game announcements.

## Maintenance

```sh
npm test
php tools/package.php
```

Checks cover six pages, local assets and links, anchors, landmarks, theme routing and escaped settings, Customizer sanitizers, mobile-menu states, news search/category combinations/reset and lightbox navigation. The WordPress fixture checks API contracts; it is not a real installation. JavaScript checks use a DOM fixture; browser visual QA has not been performed.

Packages are written to `dist/`; generated ZIPs are excluded from Git. Source and original artwork are in this folder and installable downloads are supplied separately.

New code is GPL-2.0-or-later; artwork and branding retain their existing owner’s rights. Icon notices are bundled under `assets/icons/LICENSE.txt`.
