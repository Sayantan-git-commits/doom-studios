# Doom Studios template library

1,180 editable templates: 100 basics plus 1,080 sectioned templates (added 17 December 2026).

## Sectioned library (`template-library.js`)

45 sections in 7 groups, 24 layouts in every section. Each template is made of editable layers (text, shapes, photo frames), with placeholder words written for its section.

| Group | Sections |
| --- | --- |
| Business | Announcement, Hiring, Product launch, Sale & offers, Testimonial, Tips & how-to, Quote, Thank you & milestone, Coming soon, Webinar & workshop |
| Food & drink | Restaurant, Café & bakery, Food delivery |
| Shops & fashion | Fashion, Beauty & salon, Jewellery, Home & decor |
| Services | Real estate, Fitness & gym, Yoga & wellness, Healthcare & clinic, Education & coaching, Travel, Photography, Wedding & invitation, Tech & apps |
| Festivals & days | Diwali, Holi, Eid, Christmas, New Year, Independence Day, Raksha Bandhan, Ganesh Chaturthi, Navratri & Durga Puja, Valentine's Day, Mother's Day, Birthday |
| Creators | Motivation, Podcast, YouTube & new video, Giveaway & contest, Poll & Q&A, Music & nightlife |
| Causes | Non-profit & cause |

Layouts: Big type, Photo right, Photo left arch, Arch window, Circle photo, Framed, Colour block, Side stripe, Ticket, Sticker burst, Big number, List card, Menu board, Statement, Photo grid, Diagonal band, Polaroid, Minimal centre, Badge seal, Magazine cover, Steps, Wave footer, Card stack, Festive border.

Styles (colour + type pairs): Cream editorial (Playfair Display + Inter); Night neon (Anton + Inter); Pastel pop (Archivo Black + Poppins); Forest calm (Gelasio + Inter); Sunny bold (Archivo Black + Montserrat); Royal festive (Cinzel + Poppins); Ocean clean (Montserrat + Inter); Mono poster (Anton + Inconsolata); Blush luxe (Playfair Display + Montserrat); Midnight gold (Cinzel + Inter); Retro warm (Archivo Black + Gelasio); Mint fresh (Poppins + Poppins); Lavender (Montserrat + Inter); Chalkboard (Caveat + Inter); Terracotta (Gelasio + Montserrat); Electric blue (Archivo Black + Inter); Cinema red (Anton + Montserrat); Peach soda (Poppins + Poppins).

How it is put together: each section has three sets of words, a short list of styles that suit it and its own decorations (diyas and torans for Diwali, hearts for weddings, leaves for food). Every layout measures its words and shrinks the headline until everything fits, so nothing spills or overlaps. The same 24 layouts appear in every section with that section's words, colours and decorations; inside one section all 24 are different.

Ids are `lib-<section>-<01..24>`. In the Templates panel, pick a group chip, then a section, or search ("diwali", "menu", "hiring mint"). Photo frames say "Add your photo": drop a picture on top or replace the frame. Words like "Your brand" and "@yourbrand" are placeholders.

Checks: `node template-checks.cjs` builds all 1,180, validates them, checks text stays inside the canvas, never spills its box and never overlaps other text, and that every layout in a section is different.

## Basics (`templates.js`)

100 original editable SVG compositions, grouped into 25 families with four structural variants each. 27 layouts use banner/background ribbons; 73 are ribbon-free. Applying a template gives it a fresh background seed.

## Research and adaptation

Research date: 2026-11-03. The sources below informed general composition principles and communication formats. No proprietary template files, artwork, photos or exact third-party layouts were copied or distributed.

| Source | Patterns studied | Our application |
| --- | --- | --- |
| [Canva business post gallery](https://www.canva.com/instagram-posts/templates/business/) | Announcements, bold typography, editorial and business content | Original editorial, type-led, split and campaign compositions |
| [Canva visual hierarchy](https://www.canva.com/learn/visual-hierarchy/) | Focal points, contrast, scale and spacing | Clear headings, supporting copy and reserved brand/footer regions |
| [Adobe Express template gallery](https://www.adobe.com/express/templates/) | Social posts, event invitations and announcement formats | Original ticket, date-led and modular showcase layouts |
| [Figma social media examples](https://www.figma.com/resource-library/social-media-examples/) | Reusable social design and brand consistency | Editable reusable shapes, branded layers and structural variants |
| [Figma design principles](https://www.figma.com/resource-library/graphic-design-principles/) | Hierarchy, balance, alignment and proximity | Composition grids, negative space and grouping |
| [Visme template gallery](https://www.visme.co/templates/) | Diagram-led stories, process guides and comparisons | Timeline, steps, checklist, comparison, focus and diagram families |

## How to use

Open Templates, search/filter, click a thumbnail to preview, then use the template. Save favorites for later. Your previous canvas is recoverable with Undo. Replace placeholder content and illustrative diagram marks with approved company information before publishing. Use Elements to add shapes. Use Night mode in the header to change the editor interface without changing artwork.

## Full catalog

| ID | Template | Category | Family | Ribbons |
| --- | --- | --- | --- | --- |
| tpl-001 | Left-led announcement | Company news | Editorial | No |
| tpl-002 | Right-led announcement | Company news | Editorial | Yes |
| tpl-003 | Centered manifesto | Company news | Editorial | No |
| tpl-004 | Side-column dispatch | Company news | Editorial | No |
| tpl-005 | Product right | Product | Split scene | No |
| tpl-006 | Product left | Product | Split scene | Yes |
| tpl-007 | Product above | Product | Split scene | No |
| tpl-008 | Product below | Product | Split scene | No |
| tpl-009 | Orbit headline | Brand | Orbital | No |
| tpl-010 | Satellite message | Brand | Orbital | Yes |
| tpl-011 | Center orbit | Brand | Orbital | No |
| tpl-012 | Offset orbit | Brand | Orbital | No |
| tpl-013 | Twin arches | Culture | Architectural | No |
| tpl-014 | Portrait arch | Culture | Architectural | Yes |
| tpl-015 | Wide gateway | Culture | Architectural | No |
| tpl-016 | Arch mosaic | Culture | Architectural | No |
| tpl-017 | Diagonal reveal | Campaigns | Diagonal | No |
| tpl-018 | Cross-cut message | Campaigns | Diagonal | Yes |
| tpl-019 | Offset banner | Campaigns | Diagonal | No |
| tpl-020 | Slanted spotlight | Campaigns | Diagonal | No |
| tpl-021 | Feature triptych | Product | Modular | No |
| tpl-022 | Four-part feature | Product | Modular | Yes |
| tpl-023 | Asymmetric bento | Product | Modular | No |
| tpl-024 | Two-part feature | Product | Modular | No |
| tpl-025 | Vertical journey | Education | Timeline | No |
| tpl-026 | Horizontal journey | Education | Timeline | Yes |
| tpl-027 | Zigzag roadmap | Education | Timeline | No |
| tpl-028 | Radial journey | Education | Timeline | No |
| tpl-029 | Wide checklist | Education | Checklist | No |
| tpl-030 | Split checklist | Education | Checklist | Yes |
| tpl-031 | Numbered checklist | Education | Checklist | No |
| tpl-032 | Compact checklist | Education | Checklist | No |
| tpl-033 | Side by side | Education | Comparison | No |
| tpl-034 | Before and after | Education | Comparison | Yes |
| tpl-035 | Option spotlight | Education | Comparison | No |
| tpl-036 | Two-lane comparison | Education | Comparison | No |
| tpl-037 | Hero number | Insights | Number story | No |
| tpl-038 | Number rail | Insights | Number story | Yes |
| tpl-039 | Metric pair | Insights | Number story | No |
| tpl-040 | Number grid | Insights | Number story | No |
| tpl-041 | Editorial quote | Culture | Quotation | No |
| tpl-042 | Portrait quote | Culture | Quotation | Yes |
| tpl-043 | Centered quote | Culture | Quotation | No |
| tpl-044 | Quote strip | Culture | Quotation | No |
| tpl-045 | Big question | Engagement | Question-led | No |
| tpl-046 | Question split | Engagement | Question-led | Yes |
| tpl-047 | Question bubbles | Engagement | Question-led | No |
| tpl-048 | Question card | Engagement | Question-led | No |
| tpl-049 | Three-step guide | Education | Process | No |
| tpl-050 | Four-step stack | Education | Process | Yes |
| tpl-051 | Diagonal steps | Education | Process | No |
| tpl-052 | Flowchart guide | Education | Process | No |
| tpl-053 | Stacked message | Brand | Layered | No |
| tpl-054 | Offset paper | Brand | Layered | Yes |
| tpl-055 | Nested frames | Brand | Layered | No |
| tpl-056 | Layered circles | Brand | Layered | No |
| tpl-057 | Showcase window | Product | Window | No |
| tpl-058 | Framed details | Product | Window | Yes |
| tpl-059 | Twin windows | Product | Window | No |
| tpl-060 | Wide-stage showcase | Product | Window | No |
| tpl-061 | Radial reveal | Campaigns | Spotlight | No |
| tpl-062 | Ring spotlight | Campaigns | Spotlight | Yes |
| tpl-063 | Double spotlight | Campaigns | Spotlight | No |
| tpl-064 | Off-center reveal | Campaigns | Spotlight | No |
| tpl-065 | Big date | Events | Date-led | No |
| tpl-066 | Date column | Events | Date-led | Yes |
| tpl-067 | Agenda grid | Events | Date-led | No |
| tpl-068 | Date-and-details | Events | Date-led | No |
| tpl-069 | Event admission | Events | Ticket | No |
| tpl-070 | Wide event ticket | Events | Ticket | Yes |
| tpl-071 | Two-ticket invite | Events | Ticket | No |
| tpl-072 | Vertical invitation | Events | Ticket | No |
| tpl-073 | Concentric focus | Insights | Focus | No |
| tpl-074 | Target split | Insights | Focus | Yes |
| tpl-075 | Quadrant focus | Insights | Focus | No |
| tpl-076 | Focus pointer | Insights | Focus | No |
| tpl-077 | Hub and spokes | Brand | Connections | No |
| tpl-078 | Connected columns | Brand | Connections | Yes |
| tpl-079 | Idea constellation | Brand | Connections | No |
| tpl-080 | Network staircase | Brand | Connections | No |
| tpl-081 | Bar comparison | Insights | Diagram | No |
| tpl-082 | Segmented ring | Insights | Diagram | Yes |
| tpl-083 | Progress lanes | Insights | Diagram | No |
| tpl-084 | Ascending columns | Insights | Diagram | No |
| tpl-085 | Left staircase | Education | Progression | No |
| tpl-086 | Right staircase | Education | Progression | Yes |
| tpl-087 | Ascending cards | Education | Progression | No |
| tpl-088 | Milestone stairs | Education | Progression | No |
| tpl-089 | Oversized word | Brand | Type study | No |
| tpl-090 | Vertical rhythm | Brand | Type study | Yes |
| tpl-091 | Two-font statement | Brand | Type study | No |
| tpl-092 | Bold baseline | Brand | Type study | No |
| tpl-093 | Geometric collage | Culture | Collage | No |
| tpl-094 | Photo-ready collage | Culture | Collage | Yes |
| tpl-095 | Team mosaic | Culture | Collage | No |
| tpl-096 | Mood-board message | Culture | Collage | No |
| tpl-097 | Wave headline | Campaigns | Ribbon story | Yes |
| tpl-098 | Folded launch | Campaigns | Ribbon story | Yes |
| tpl-099 | Corner celebration | Campaigns | Ribbon story | Yes |
| tpl-100 | Ribbon-free wave | Campaigns | Ribbon story | No |
