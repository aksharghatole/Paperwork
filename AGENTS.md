# Paperwork development guide

Local-first static browser PDF editor. Preserve document privacy, existing editing workflows and mobile support. No backend, paid API or document uploads. Main implementation is index.html; OCR assets are provisioned by scripts/provision-ocr.mjs.

## Each development run
Read open issues and PRs; prioritize P0 then P1, P2, P3. Verify an issue is still needed against main and existing PRs. Fix failed checks first; after an eligible merge continue with one scoped implementation. Use branches and PRs; never bypass required checks or reviews. Link the issue and actual test results. Avoid duplicate work and documentation-only filler.

## Validation
Serve locally with `python -m http.server 8000`. Inspect current CI workflows for exact dependency and test commands; use real PDF parsing/export tests for document changes and browser tests for UI. Test cancellation, malformed inputs and mobile interactions where relevant. Distinguish visual whiteout from image-only redacted-copy export; never claim certified redaction. Preserve original document bytes and explicit OCR review. Do not claim tests passed without evidence.
