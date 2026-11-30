# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React, TypeScript, Vite, Supabase, and Gemini API.

## Users

Primary users are BS Pharmacy students and Pharmacist Licensure Examination (PhLE) candidates. They use the product to study more easily and make learning more enjoyable and effective.

## Product Purpose

Pharmora AI turns uploaded study materials into practice material, helps learners study and track progress, and provides a timed PhLE board-exam simulation.

## Positioning

Pharmora aims to make pharmacy study easier, more enjoyable, and easier to use while combining reviewer generation, practice, progress tracking, AI help, and board-exam preparation in one study workspace.

## Operating Context

Learners create or sign in to a protected account, configure an initial study profile, upload or paste study materials, organize reviewers, practice in several study modes, and review progress and weak areas. Study tracks currently affect course and board-exam workflows, with a planned single-account direction for one consolidated study workspace.

## Capabilities and Constraints

- Support account creation, sign-in, protected study data, and profile setup.
- Accept PDF, DOCX, PPT/PPTX, and supported image materials, plus pasted text and camera/photo input.
- Generate flashcards and practice questions from saved study material when AI generation is configured.
- Provide study, exam, diagnosis, sequence, identification, enumeration, game, analytics, and board-exam practice workflows.
- Persist progress, streaks, achievements, reviewer sharing, friendships, and leaderboards.
- Use Supabase for Auth, Postgres, Storage, and row-level security.
- Use a browser-exposed Gemini API key only when the user has appropriately restricted it; AI configuration errors must not block the rest of the app.
- Preserve private source files and extracted text when sharing generated reviewer sets.
- Reviewer uploads are limited to 10 MB and profile avatars to 5 MB.
- Use one account and one sign-in experience. The PhLE mock exam is intended to remain available inside the consolidated Course Mode workspace rather than as a separate PhLE account.

## Brand Commitments

- Product name: Pharmora AI.
- The mascot is Dr. Hoot, the pharmacy-study owl used for AI and navigation help.
- Preserve the Pharmora AI product name and pharmacy-study terminology.

## Evidence on Hand

- README documents the product, workflows, routes, and technical setup.
- The existing implementation includes landing, account, onboarding, dashboard, reviewer, practice, mock-exam, reader, game, analytics, social, and achievement surfaces.
- Routes and major feature areas are implemented under `src/pages/`.
- Supabase schema and migrations provide the current account and study-data constraints.
- No testimonials, external customer proof, or independent performance benchmarks are confirmed in repository evidence.

## Product Principles

1. Make the next study action obvious and easy to begin.
2. Turn existing pharmacy materials into useful, varied practice.
3. Keep progress and weak-area feedback connected to the learner's next step.
4. Preserve one-account simplicity while supporting both course study and PhLE preparation.
5. Keep AI enhancement additive: core study workflows remain usable when AI is unavailable.

## Accessibility & Inclusion

- Use accessible form, navigation, and feedback patterns across the protected workspace.
- Preserve light and dark workspace themes.
