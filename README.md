# Paperwork

A static, local-first browser PDF editor. No backend, sign-in, database, or API key needed.

[Run locally](#run-locally) · [Features and limitations](#features-and-limitations) · [Text replacement](#zoom-and-existing-text-replacement)

## Run locally
Open `index.html` in a modern desktop or mobile browser with internet access (required to fetch the pinned PDF.js and pdf-lib modules). If your browser blocks local file access, run `python -m http.server 8000` in this folder and open http://localhost:8000/.

## Deployment
Push `index.html` and this README to a GitHub repository. Under Settings → Pages, select GitHub Actions as the source. The Paperwork Pages workflow provisions local OCR assets and deploys the static site. For other static hosts, run `node scripts/provision-ocr.mjs` first and publish `index.html` and `vendor/`.

## Features and limitations
Open and merge PDFs, drag to reorder pages, duplicate, rotate, delete and extract pages, add/move/delete text overlays, pen strokes, highlights, rectangles, whiteout, images, and handwritten visual signatures. Undo/redo, zoom, fit and PDF export.

PDF file bytes stay in browser memory; the app fetches its libraries from jsDelivr. Export copies original PDF pages and adds rasterized annotation overlays. Added text is not searchable; original page content is not deliberately rasterized. Whiteout is NOT secure redaction. Existing PDF text cannot be directly edited at the content-stream level; the visual replacement tool is described below. Password-protected PDFs, certificate signatures, forms and advanced PDF features are not guaranteed. Save before closing or refreshing; no persistent storage. Existing digital signatures may become invalid. Do not rely on this version for sensitive/legal records without testing.

## Testing and verification
JavaScript syntax checked using Node. Browser interactions tested with simulated PDF engines, not actual PDF parsing/export. Network restriction prevented fetching actual external libraries during testing.

## Zoom and existing text replacement

- Use the footer percentage field, +/−, Fit page, Fit width, or Actual size. Ctrl/Cmd + wheel or +/− zooms around the document; Ctrl/Cmd + 0 fits the page. Hand mode allows mouse panning and touch scrolling.
- Choose **Edit PDF text** and click a selectable horizontal text run. Change the replacement, size, text color, background cover, and fit-width setting. Leave replacement blank to visually cover the run. Undo and redo are supported.
- This is visual replacement, not native content-stream editing or secure redaction. Original text remains in the exported PDF, and added replacement text is rasterized in the overlay. Complex fonts, vertical/rotated text runs, scans, and patterned backgrounds may not work as expected. Do not use this tool to remove sensitive information.

## Searchable scanned pages

Open Document tools → Reviewed searchable text. Recognize English or enter a manual transcription, review the result and apply it before saving. The invisible text layer is approximate, not word-position matched. OCR runs locally; automatic recognition requires the provisioned assets. Real PDF export and browser recognition still require verification.

## Batch English OCR

Open Document tools → Batch English OCR. Select up to eight pages using numbers or ranges (for example, 1,3-5). Recognition reuses one local worker and skips pages with existing searchable text, annotations or previously applied OCR. Review and explicitly approve each result. Applying approved pages creates one undo checkpoint. Stop requests take effect between pages. Save PDF to export the invisible searchable layers. Full offline operation is not yet supported.
