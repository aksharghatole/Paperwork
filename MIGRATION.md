# Standalone Paperwork migration

Keep the existing standalone editor and StrangeUtility version available until verified parity. Source comparison: standalone index.html (~41 KB) versus suite apps/paperwork/index.html (~108 KB).

## Migration order
- [ ] Mobile page drawer and workspace tools, preserving existing editing and zoom.
- [ ] Explicit image-only redacted export; verify original text and metadata are absent with real PDF fixtures. Whiteout remains non-secure.
- [ ] Page and batch OCR, pinned local assets and searchable text handling.
- [ ] Scanner integration and searchable scanner output.
- [ ] Word conversion with explicit upload consent and capability checks.
- [ ] Poster printing and page-range export.
- [ ] DeviceBridge file exchange and Blind palette report, using standalone origins and explicit review.
- [ ] Real PDF browser regression tests, mobile testing, deployment and legacy URL review.

Do not copy suite-relative URLs blindly or replace standalone source wholesale. Keep PDF bytes local except explicitly authorized transfer/conversion. Do not remove suite code or change its live links until verification. Existing signatures, forms and complex PDF features need separate compatibility checks.
