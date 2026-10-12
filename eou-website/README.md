# Echoes of Unity Website

Two matching versions of the original EoU website design: a self-contained classic WordPress theme and a buildless HTML/CSS/JS website.

**Different by nature. United by bond.**

## Versions

| Version | Entry point | Use |
| --- | --- | --- |
| Flat HTML/CSS/JS | `flat/index.html` | Open locally, or upload the entire `flat/` directory to any static host. |
| WordPress theme | `wordpress/echoes-of-unity/` | Install as a theme on an existing WordPress site. |

Both versions include Home, The World, Kinari, Gameplay, Media, News and About. The original artwork is bundled locally. Neither version depends on GitHub image URLs, a CDN, JavaScript packages or external fonts at runtime.

## WordPress Installation

1. Zip **only** the `wordpress/echoes-of-unity` directory, with `echoes-of-unity/` as the ZIP's top-level folder. The repository ZIP is not itself an installable theme.
2. In WordPress, choose **Appearance > Themes > Add New > Upload Theme**, upload the theme ZIP, then activate **Echoes of Unity**.
3. Open **Appearance > EoU setup** and select **Create EoU pages**.
4. Open **Appearance > Customize > Echoes of Unity** to change headings, introductions, the tagline, footer, main artwork and destination links.
5. Publish development updates through **Posts**. They appear on the EoU News page; featured images, single posts, archives, search, pagination and comments are supported.

The setup action is explicit, administrator-only and nonce-protected. It creates missing EoU pages, uses their assigned section templates and sets EoU Home as the front page. It also clears the separate posts-page setting so the EoU News layout can list posts. Existing pages, posts, menu assignments and content are not deleted or overwritten. Repeating setup reuses existing published EoU pages. Any changed front-page settings can be restored under **Settings > Reading**.

Before page setup, navigation uses `?eou_view=world` and equivalent section routes. Once pages exist it uses their WordPress permalinks. A custom menu can replace the built-in navigation through the **Primary navigation** location; only top-level links are rendered.

Headings and hero text are editable in the Customizer. Section artwork, roster data and default card copy are in `inc/content.php` and `inc/view.php`. Additional blocks entered in an EoU section page's editor appear below that section's designed content. The theme's landing front page is controlled through the Customizer rather than its page-editor content.

Minimum declared compatibility: WordPress 6.4 and PHP 7.4. Validation in this delivery used PHP 8.3; it did not include a live WordPress installation or browser visual QA.

## Flat Version

Open `flat/index.html` directly. All seven pages, local images, CSS and JavaScript work without a build step or server. To host it, upload the **contents** of `flat/` to your web root, preserving the `assets/` directory.

- Responsive navigation, keyboard-accessible image viewing, reduced-motion styles and a no-JavaScript navigation fallback.
- World regions expand to show their descriptions.
- Kinari regional rosters can be searched and filtered.
- Media can be filtered, opened full-size and navigated with arrow keys.
- Pages and image links remain usable without JavaScript; enhanced filters and the modal require JavaScript.

Directly edit the generated HTML/CSS/JS for one-off changes. To keep both versions matched, edit the theme's shared presentation/content, then rebuild the flat export:

```sh
cd eou-website
php tools/build-flat.php
```

Flat-version destination links and optional copy overrides can be placed in `tools/flat-settings.json`, using the keys in `eou_defaults()` in `inc/content.php`. Rebuilding replaces the generated HTML, CSS, JS and assets in `flat/`, so it overwrites manual edits to those files. WordPress Customizer settings are stored in your WordPress database and are not automatically exported to the flat version.

## Links and Signup

No Steam listing, trailer, social account, contact address or newsletter endpoint was provided, so none is fabricated. Unset wishlist/trailer/signup controls lead to useful internal pages. Configured links open their real destinations. Newsletter signup links to your chosen provider; this theme does not pretend to submit or collect email addresses. No analytics or tracking scripts are included.

For a production launch, configure the real destinations and a privacy page as appropriate to any services you add. WordPress displays its configured privacy-policy link automatically.

## Artwork and Content

Design reference: `../prototype-design/website-and-mobile/echoes-of-unity-a-world-united-1.png`, plus the other EoU section mockups. Art comes from the existing EoU archive and is copied unchanged. The concept screenshot is retained as the WordPress admin theme preview, not embedded as the website.

The visual direction is preserved: the compass/circle brand, bright fantasy landscape, serif title treatment, rounded navigation and gold actions. The implementation uses semantic HTML rather than one large mockup image. Concept art is labelled as concept art. Gameplay copy follows the newer real-time combat direction in `../docs/gameplay-systems/README.md`, not the older turn-based wording in some artwork. Older decorative text within the original roster/map art has not been treated as a rule change.

Source-to-asset mapping lives in `eou_image_manifest()` in `inc/content.php`. Restore the bundled images from a full repo checkout with:

```sh
php tools/prepare-assets.php
```

## Validation and Packaging

```sh
npm test
```

The tests check all seven flat pages, local links and fragments, assets, accessible landmarks and navigation, theme API-contract smoke rendering, escaped content, Customizer sanitizers, safe section routing and JavaScript interaction states. The theme smoke fixture is **not** a real WordPress installation, and the interaction fixture is **not** a browser rendering test.

PHP and Node are needed only for maintenance/testing; they are not needed to run the flat site. Shipped icons are already generated. To regenerate them, install the pinned Lucide development dependency and run `npm run icons`.

Create downloadable packages locally (requires `zip`):

```sh
php tools/package.php
```

This writes `dist/echoes-of-unity-wordpress-theme.zip` and `dist/echoes-of-unity-flat-site.zip`. Generated ZIPs are not committed, keeping binary archives out of source history.

## Rights

New theme/site code is GPL-2.0-or-later; see `LICENSE.txt`. EoU artwork and branding retain their existing owner's rights and are not relicensed by the code license. Lucide/Feather icons retain their ISC/MIT notices in `assets/icons/LICENSE.txt` in each version.
