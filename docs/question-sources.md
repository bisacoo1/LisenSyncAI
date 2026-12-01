# Question source passages

## Deployment

Apply all existing Supabase migrations, including `202612010001_question_sources.sql`, before releasing this frontend. It adds nullable JSONB `review_materials.source_sections` and `practice_items.source_citations` fields, checks their array shape, and installs a trigger invalidating evidence when a question's content changes. Existing row-level security on both tables continues to apply. No new public storage or access grants are introduced.

This migration has not been applied to a remote database from the development sandbox. Use the project's normal Supabase migration deployment process. No environment credentials are included in this change.

## Data flow

1. Reviewer PDF uploads attempt browser PDF.js text extraction. Each section records an app-generated ID, label, extracted text, and a physical PDF page index. Extraction uses the existing utility's limit of 40 pages and 30,000 source characters. Large pages are divided into overlapping sections. The utility requires its existing PDF.js CDN and worker to be accessible.
2. For an unreadable/scanned PDF or other supported file, the existing AI extraction path remains available. Its text gets numbered sections, without page/slide claims. OCR and source text can themselves contain mistakes. Mixed text/image PDFs may omit image-only content when browser text extraction succeeds.
3. New pasted material saves numbered text sections. Legacy material with extracted text gets deterministic numbered sections at generation time; no page number is inferred.
4. Generation receives bounded, identified text sections and requests `source_citations: [{ sourceSectionId, sourceQuote }]` for each item. The section-text budget is 30,000 characters, including overlaps. Only these supplied sections can validate evidence. File-only generation without locatable text receives no citations.
5. Question structure is validated as before. Separately, the app accepts at most five citation candidates, requiring an existing section ID and an exact, case-sensitive substring match after whitespace normalization. Quotes must be 20–2,000 characters. Locations and labels come from saved app metadata, not from model-generated page numbers. Invalid evidence is discarded without breaking the generated study set. Duplicates are removed.
6. Reviewer and Rx Runner upload paths persist validated evidence in its own top-level practice-item column. The practice feedback panels reveal a collapsed **View source** control only after checking an answer. The panel shows the quote(s), location(s), fetched document details, and a link to the existing reader in a separate tab. Rx Runner saved questions carry evidence when opened in practice; the game checkpoint UI itself is unchanged.

The quote's presence does not establish that it logically supports the answer. The UI explicitly warns that provenance is not independent verification. There is no confidence percentage, instructor-reviewed claim, or medical certification.

## Privacy and lifecycle

- Existing `share_reviewer_with_friend` uses explicit column lists that omit both new fields. Private files, extracted text, source sections, and citation quotes are not copied to recipients. Keep that allowlist intact in future sharing migrations.
- `NULL` evidence means none was saved (older/manual/shared items). An empty array means no valid citation was available during generation. Both receive honest fallback messages; no citations are fabricated for old questions.
- A database trigger clears evidence if question, answer, rationale, or material association changes, including edits through `update_review_practice_item`. Hint-only edits retain evidence.
- Subject-only practice sessions use each item's own material ID for document details, rather than the currently selected reviewer title.
- Opening the material currently opens the reader normally. Exact-passage highlighting, original-PDF page navigation, mock-exam snapshots, flashcards, offline feedback, and in-game source panels are follow-up work.

## Checks

Automated: `npm run lint`, `npm run build`, and `npm test -- tests/questionSources.test.ts tests/practiceItemValidation.test.ts`.

Manual smoke checks with configured Supabase/AI:

1. Apply the migration. Upload a text-based PDF with a known passage on page 2, generate an MCQ set, and answer a question. Source evidence must not be visible before checking the answer.
2. Expand **View source**. Compare each quote with the material; confirm its physical PDF page label, document title, and new-tab reader link. Closing/reopening should retain the panel's details; advancing questions should reset the panel to collapsed.
3. Generate from pasted text and from legacy material. Verify section labels without fabricated pages. For scanned/image extraction, compare the original document as well as OCR text.
4. Test malformed, missing, mismatched, and hallucinated citations using a mocked model response. Confirm unavailable messaging and otherwise usable practice questions.
5. Edit an answered question's rationale or answer in the deck editor. Reload practice; the old evidence must no longer appear. Hint-only edits should not discard it.
6. Share a reviewer to a friend. Confirm that the recipient's `source_sections` and `source_citations` are NULL and that no source quote or original file is exposed through this feature.
7. Use keyboard navigation and a narrow mobile viewport. Expand/collapse the panel, follow the link, and confirm long quotes wrap without horizontal overflow.

Live Supabase/AI smoke checks require deployment configuration; the sandbox does not include a configured project or AI keys.
