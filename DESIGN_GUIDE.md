# Current DOOM content design rules

These rules record the user's latest decisions from 2026-11-03. They override older project instructions where those instructions conflict. Apply them to new work; preserve the approved design when making a bounded revision.

## Original composition

- Use references for direction, then create an original layout. Do not return a copy or near-copy of the supplied reference.
- Use the official DOOM logo; never invent or redraw the brand mark. Keep it proportional, modest in size and in the upper-left corner.
- Build the hierarchy around the offer or main message. Prefer expressive large type with readable supporting copy.
- Decorations may include visible ribbons, folded banner ends, scalloped seals, stars, hand-drawn accents and stickers. Limited offer banners, URL capsules and purposeful feature tiles are allowed. This supersedes the older absolute prohibition on boxes for this campaign.
- A user-requested adjustment to logo size or footer layout supersedes older fixed pixel dimensions. Keep elements aligned and inside safe margins.

## Backgrounds and ribbons

- Every new post gets a fresh background arrangement. Never reuse another post's generated backdrop or its header/footer background strips.
- A background can be created procedurally with SVG; AI image generation is not required. Use a new seed for a new post. Retain its seed for revisions of that same post.
- The background must extend continuously behind header, content and footer. Do not cover header/footer with opaque pale strips.
- Ribbons must be prominent at thumbnail size. Provide deliberate curves, width, folds, color contrast, highlights and layering.
- Save the seed and all ribbon settings in the editable project. For bitmap workflows, record source/hash and owning post. The editor saves the current seed; cross-project uniqueness is a workflow rule, not a global asset-registry guarantee.

## People and illustrations

- Show a coherent activity: a happy person actually testing the phone application, with a notebook or another relevant support element where helpful.
- People must have anatomically coherent poses and a visible support/ground relationship: full chair or stool, feet, table, baseline or contact shadow. No floating half-torso.
- Preserve transparency in imported cutouts. Resize proportionally and inspect at full size and thumbnail size.
- New illustrations can use image generation if requested. Resizing, positioning, ribbon editing and text changes should use editable layers rather than regenerating the complete poster.

## Footer and QR

- Put the official Google Play logo immediately to the left of `Google Play Store & Web`, with clear spacing and vertical alignment.
- Visible website label: **yourwebsite.com**. Make it small, readable and precisely centered in its capsule when using a capsule.
- No illustrated mouse cursor in the final poster. Do not add `/login` to the visible website text unless the user requests it again.
- The supplied QR belongs at the far bottom-right, within safe margins. Place the website label to the left of the QR.
- Keep the QR pattern exact; never ask an image generator to redraw it. Use sharp edges, a white quiet zone and suitable resolution. Verify the decoded destination when a decoder is available. Never claim a scan check that did not run.
- Interactive pages may provide a real link with hover and keyboard-focus states; this is independent from drawing a cursor on the exported graphic.

## Live editor workflow

Open `live-poster-studio/index.html` in a modern browser. The editor runs locally without dependencies, API keys, a server or network access.

1. Start from a template or a blank poster.
2. Choose a palette; adjust ribbon width, curvature, count, direction and highlights. Use **New background** for a new arrangement.
3. Add text, ribbon banners, stickers, or PNG/JPEG/WebP image and QR assets.
4. Select objects on the canvas or in Layers. Drag to reposition. Use Inspector for size, rotation, opacity, fonts, alignment, stacking order, sticker points and ribbon folds.
5. Use undo/redo to revise. Save Project exports the entire composition as JSON, including images. Open restores it.
6. Export PNG at 1200, 2400 or 3600 pixels, or SVG for editable vector artwork. Imported bitmap assets retain their original source resolution.
7. Save the exact final image/caption and review evidence. Publishing remains a separate explicitly requested action.

Browser autosave is best effort. Download a project file for a reliable backup, especially with large uploaded assets. Uploaded files are not sent to a server.

## Verification and honest reporting

- Check text fit, alignment, overlap, brand fidelity, color contrast, export dimensions, QR clarity and ground contact.
- Review the actual export and a thumbnail. Check that selecting an object does not add editor handles to exported files.
- Test fresh-seed behavior, undo/redo, project round trips, asset uploads, dragging and downloads when browser access is available.
- Automated checks and source inspection do not replace browser tests or QR decoding. Record `NOT_RUN` accurately.
- The new editor is an independent browser tool alongside `content_pipeline.py`; it is not yet invoked by the Python orchestrator. Do not claim full integration until it is implemented.
- Do not automatically publish social posts merely because a renderer completed.

## Expanded Studio preferences

- Support multiple ribbon and sticker families as editable SVG, not only one universal seal/banner shape. Keep the style chooser visible in Elements and Inspector.
- Make background ribbons optional, independently from banner layers. Provide Hide, count zero, Delete and Remove all ribbons with undo support.
- The supplied `Neon Doom Studios Logo.png` identifies the editor and is available for insertion from Brand. Preserve the official company logo separately for company posts.
- A company design tool should provide reusable brand assets, company-post templates, stacking, visibility, locking, alignment, resizing and project backups. Describe implemented features accurately; this editor is not a full Canva replacement or collaboration service.
- User-uploaded brand assets remain browser-local. Large images can exceed storage quota; prompt the user to save their project file if autosave or brand-kit storage fails.

## Template library and interface theme

- Provide 100 original editable templates with materially different compositions, not only color or wording changes. Current library: 25 composition families with four structural layouts each; 27 with ribbons and 73 without.
- Express company messages through editorial, split visual, orbital, architectural, diagonal, modular, timeline, checklist, comparison, metric, quote, question, process, layering, showcase, spotlight, date, ticket, focus, connection, diagram, progression, typography, collage and wave layouts.
- Keep a dedicated Templates section with search, category and ribbon filters, favorites, large previews and undoable template application.
- Draw shapes as editable native SVG layers. The library includes rectangles, rounded shapes, circles, triangles, diamonds, hexagons, parallelograms, arches, blobs, rings, semicircles, chevrons, crosses, stars, lines, dot patterns, grids and arcs.
- Research template galleries for composition principles and content patterns; adapt them into original artwork. Keep source links and research notes in TEMPLATES.md. Do not bundle copied third-party template artwork or assert a third party approved our layouts.
- Poster placeholders, quotes, dates and illustrative diagram marks are examples, not verified company facts. Replace them before publication.
- Include persistent Night mode for the Studio interface. Changing UI theme must not recolor the poster, modify its project data, or alter exports.

## Uploaded image editing

Uploaded image layers have a **Remove background** action in Inspector. It calls rembg through the local Doom Studios service on 127.0.0.1 and uses the U2-Net general-use model. First use downloads the weights; processing then stays on the computer. Keep the original recoverable through Undo and review the output before publishing.
