# Paperwork

A static, local-first browser PDF editor. No backend, sign-in, database, or API key needed.

[Run locally](#run-locally) · [Features and limitations](#features-and-limitations) · [Text replacement](#zoom-and-existing-text-replacement)

## Run locally
Open `index.html` in a modern desktop or mobile browser with internet access (required to fetch the pinned PDF.js and pdf-lib modules). If your browser blocks local file access, run `python -m http.server 8000` in this folder and open http://localhost:8000/.

## Deployment
Push `index.html` and this README to a GitHub repository. Under Settings → Pages, select GitHub Actions as the source. The Paperwork Pages workflow provisions local OCR assets and deploys the static site. For other static hosts, run `node scripts/provision-ocr.mjs` first and publish `index.html` and `vendor/`.

## Features and limitations
Open and merge PDFs, drag to reorder pages, duplicate, rotate, delete and extract pages, add/move/delete text overlays, pen strokes, highlights, rectangles, whiteout, images, and handwritten visual signatures. Undo/redo, zoom, fit and PDF export.

PDF file bytes stay in browser memory; the app fetches its libraries from jsDelivr. Export copies original PDF pages and adds rasterized annotation overlays. Added text is not searchable; original page content is not deliberately rasterized. Whiteout and visual text replacement are not secure redaction: they preserve the underlying source content. Existing PDF text cannot be directly edited at the content-stream level; the visual replacement tool is described below. Password-protected PDFs, certificate signatures, forms and advanced PDF features are not guaranteed. Save before closing or refreshing; no persistent storage. Existing digital signatures may become invalid. Do not rely on this version for sensitive/legal records without testing.

## Testing and verification
JavaScript syntax checked using Node. Browser interactions tested with simulated PDF engines, not actual PDF parsing/export. Network restriction prevented fetching actual external libraries during testing.

## Zoom and existing text replacement

- Use the footer percentage field, +/−, Fit page, Fit width, or Actual size. Ctrl/Cmd + wheel or +/− zooms around the document; Ctrl/Cmd + 0 fits the page. Hand mode allows mouse panning and touch scrolling.
- Choose **Edit PDF text** and click a selectable horizontal text run. Change the replacement, size, text color, background cover, and fit-width setting. Leave replacement blank to visually cover the run. Undo and redo are supported.
- This is visual replacement, not native content-stream editing or secure redaction. Original text remains in the exported PDF, and added replacement text is rasterized in the overlay. Complex fonts, vertical/rotated text runs, scans, and patterned backgrounds may not work as expected. Do not use this tool to remove sensitive information.

## Redacted-copy export

Use **Redact area** and **Export redacted copy** for a separate, image-only copy with the marked regions baked into page pixels. This export does not copy the source PDF's text/OCR layers, links, forms, attachments, or metadata; it also loses searchable text and vector detail. The original file is left unchanged. Ordinary PDF export, whiteout, and visual text replacement remain separate workflows and do not remove underlying source content.

Review every exported page before sharing it. Only the marked areas are covered, so sensitive content outside those marks remains visible. Keep in mind that other copies, browser downloads, and file history are outside this tool's control. This is a cautious export workflow, not a security certification; verify the actual output for your needs.

## Searchable scanned pages

Open Document tools → Reviewed searchable text. Recognize English or enter a manual transcription, review the result and apply it before saving. The invisible text layer is approximate, not word-position matched. OCR runs locally; automatic recognition requires the provisioned assets. Real PDF export and browser recognition still require verification.

## Batch English OCR

Open Document tools → Batch English OCR. Select up to eight pages using numbers or ranges (for example, 1,3-5). Recognition reuses one local worker and skips pages with existing searchable text, annotations or previously applied OCR. Review and explicitly approve each result. Applying approved pages creates one undo checkpoint. Stop requests preserve completed review rows; unfinished or failed pages can be retried without repeating completed or skipped pages. The page range stays locked while results are visible; use Discard results and change range to reset explicitly. Escape does not discard reviewed text. Save PDF to export the invisible searchable layers. Full offline operation is not yet supported.

