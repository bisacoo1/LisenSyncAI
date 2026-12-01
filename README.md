# Pharmora AI

Pharmora AI is a pharmacy study workspace for BS Pharmacy learners and Pharmacist Licensure Examination (PhLE) candidates. It converts reviewer materials into practice, combines spaced repetition with multiple study modes, tracks performance, and prepares learners for a timed PhLE simulation.

The app uses one Supabase account for both **Study Mode** and **Board Exam Mode**. Learners can switch modes without creating another account or losing study progress.

## Feature overview

### Account and profile

- Email/password registration and sign-in through Supabase Auth.
- Protected workspace routes and per-user study data.
- Public landing, login, registration, onboarding, and workspace layouts.
- Profile setup with:
  - Display name
  - Study track: **Study Mode** or **Board Exam Mode**
  - Pharmacy program
  - Optional target exam date
- Preset avatar selection, uploaded profile photos, and selectable avatar borders.
- Persistent light and dark interface themes.
- Switchable Study Mode and Board Exam Mode using the sidebar mode control.
- XP, level, current streak, longest streak, and daily activity progress stored on the learner profile.

### Reviewer library

- Upload PDF, DOCX, PPT/PPTX, and supported image files: JPG, JPEG, PNG, WebP, HEIC, and HEIF.
- Upload through file selection, camera capture, or photo library.
- Paste study notes directly as text.
- Automatic title suggestions and editable reviewer titles.
- Private 10 MB reviewer uploads with private Supabase Storage and row-level security.
- Automatic source text extraction for supported files and pasted material.
- Scan/image-only PDFs receive only any text that the extraction process can read.
- Create, rename, move, and delete subject folders.
- Move reviewer materials between folders.
- Browse saved reviewers by subject folder or reviewer set.
- Edit reviewer details and deck content.
- Remove reviewers or folders with an undo window.
- Open saved reviewers in a side-by-side document reader.
- Share generated study sets with friends or study groups.
- Shared decks contain generated flashcards and practice items, while private source files and extracted source text remain private.

### AI reviewer generation

AI generation is available when `VITE_GEMINI_API_KEY` is configured. Optionally, configure OpenRouter as a text-only fallback if the configured Gemini models are unavailable.

OpenRouter fallback configuration:

- `VITE_OPENROUTER_API_KEY`: OpenRouter API key
- `VITE_OPENROUTER_MODELS`: comma-separated model IDs to try in order

The fallback receives text prompts only. Uploaded PDFs, DOCX files, and images still require Gemini to extract or read their contents before fallback models can generate study sets.

In **Study Mode**, uploading or saving a course reviewer can generate:

- Flashcards
- Multiple-choice questions
- Pharmaceutical calculation drills
- Enumeration questions
- Identification questions

In **Board Exam Mode**, reviewer upload and generation can produce:

- Flashcards
- Pharmaceutical calculation drills
- PhLE-style situational multiple-choice questions
- Clinical and concept diagnosis prompts
- Priority and sequence questions

The app can also:

- Suggest a reviewer title
- Classify board materials by PhLE module
- Generate or regenerate one selected study set
- Generate pharmaceutical drug-comparison matrices

The core account, reviewer, and progress surfaces remain available when AI is not configured. AI-dependent actions report a clear configuration error.

### Practice and recall

Start practice from My Reviewers, the dashboard, subject folders, or weak-area recommendations.

Available study modes:

- **Flashcards:** Reveal the answer and rate recall as Again, Hard, Good, or Easy.
- **Multiple Choice:** Choose an answer and review exact grading and rationale.
- **Calculations:** Enter a numerical answer for pharmaceutical calculation items.
- **Enumeration:** Recall a required list of items from memory.
- **Identification:** Type the term or concept requested by the prompt.
- **Diagnosis:** Interpret a scenario or clinical concept.
- **Sequence:** Arrange steps or priorities in the correct order.

Before practice, due flashcards are checked where the selected mode requires a completed review queue. Sessions:

- Load material-specific or subject-specific questions
- Support a review-queue filter for missed items
- Save question attempts and flashcard ratings
- Update XP and profile progress
- Track mode completion for a reviewer
- Unlock another available mode after the selected session is complete
- Display session accuracy and weak-card or weak-question feedback

Flashcards use spaced-repetition scheduling with due-card tracking, review quality, ease factor, interval, and repetition counts. Unstudied cards are labeled **New** and do not count as due or block practice. After a card is rated for the first time, its next review is scheduled based on the rating.

#### Question source passages

After checking an answer in practice, **View source** shows matching passages from the learner's saved material, with a document title and an **Open material** link. New PDF uploads preserve physical PDF page indexes when browser text extraction succeeds. Pasted text, legacy extracted text, and OCR fallback use section labels instead of guessed page numbers.

- Generation requests exact quotes and app-assigned section IDs; only quotes found in the sections actually supplied to generation are saved (whitespace differences are allowed).
- Multiple supporting passages are supported. A matching quote establishes provenance, **not answer correctness** or authoritative medical verification.
- Existing questions are not backfilled. Missing and rejected citations have explicit unavailable states; regenerating a study set can add evidence.
- Editing question content, its answer, rationale, or material clears prior evidence through a database trigger.
- Source sections and citations are private and deliberately excluded from reviewer sharing.
- Source panels are available in online practice feedback and, when included in a download, offline practice feedback. They are not shown on flashcards, in-game checkpoints, or mock-exam snapshots. Opening the material does not yet jump to/highlight the passage.

Apply `supabase/migrations/202612010001_question_sources.sql` before deploying this frontend. See [source passage implementation and checks](docs/question-sources.md).


### Dashboard and personalized roadmap

The dashboard summarizes:

- Current streak and personal longest streak
- Daily study goal and items completed today
- Practice accuracy
- XP and level progress
- Due flashcards
- Recent practice activity
- Subject or module performance
- Mock-exam status where applicable
- In-progress and resume-study state

The daily roadmap provides ordered study steps and can be refreshed with Gemini:

- Review due flashcards
- Practice the selected focus subject or weak module
- Reinforce weak areas
- Continue an already started roadmap focus
- Resume the most recent practice session

Roadmap priorities can be based on weak subjects, due work, reviewer coverage, or AI-selected rationale.

### Analytics and weak-area targeting

The Analytics page separates course and board preparation views.

Study Mode analytics include:

- Overall practice accuracy
- Accuracy by user subject
- Recent accuracy changes
- Strongest and weakest subjects
- Practice attempts over the last 7 days
- Accuracy by flashcard, MCQ, calculation, enumeration, and identification mode
- Direct links to practice a weak subject or generated study set

Board Exam Mode analytics include:

- Mock-exam readiness
- Submitted mock scores
- Recent mock-exam history
- Change from the previous submitted exam
- Module/subsubject performance
- Weak PhLE modules
- Separate tracking of ordinary practice attempts

### PhLE mock board exam

Board Exam Mode includes a bundled 30-question timed PhLE practice simulation:

- 5 items from each of 6 PhLE modules
- 30 total questions
- Configurable duration from the current pharmacy program settings
- In-progress exam resume
- Local draft answer persistence
- Server-side answer submission
- Hidden rationales until submission or time expiry
- Automatic submission when the timer expires
- Submission confirmation
- Numeric, MCQ, and sequence-style answer rendering
- Detailed results, module performance, and answer review

The current pass rule requires:

- At least 75% overall
- No module below 50%

Submitted scores contribute to Board Exam readiness analytics and profile XP. An in-progress simulation can be resumed from the dashboard or mock-exam page.

### Rx Runner game

Rx Runner is a 3D arcade study game:

- Three-lane character movement
- Jump and slide actions
- Touch, keyboard, and swipe controls
- Obstacles and collectible items
- Multiple game worlds
- Timed MCQ checkpoints every 50 distance units
- 20-second MCQ answers
- Lives, combo, score, and run distance
- Pause and resume
- Restart after game over
- Generated MCQs as the question source
- Optional mascot question narration
- Toggleable sound effects
- An MCQ material or subject must be available to start the run

### Rx Runner leaderboard rewards

Rx Runner keeps its **arcade score** separate from **leaderboard points**:

- **+10 leaderboard points** per server-verified correct answer.
- **+5 bonus points** on every third consecutive eligible correct answer (3, 6, 9, …).
- Built-in questions and unchanged saved MCQs are eligible. The server snapshots the answer key at the start of the run and checks the displayed question and shuffled lane texts.
- Each question counts only once per run, including an initial wrong attempt. Wrong, repeated, edited/unverifiable, or local-only custom questions reset the reward streak and award no leaderboard points. Obstacle collisions affect the arcade streak, not the answer-only reward streak.
- Stars, distance, dodging, speed, and arcade multipliers never become leaderboard points.
- Awards are written to the existing leaderboard ledger as answers are confirmed, so they contribute to both weekly and monthly standings without changing level XP or practice-set bonuses.

Apply **`supabase/migrations/202612010002_rx_runner_leaderboard.sql`** before deploying. This adds private runner sessions, answer-event records, a canonical built-in question bank, and authenticated RPCs. Existing ledger rows and practice scoring are preserved. Network retries reuse the same event ID; the server locks the run, deduplicates events and questions, and awards answer/streak ledger entries atomically. New runs close older sessions for the same learner; abandoned sessions expire after two hours.

The HUD and run summary show only server-confirmed totals and distinguish saving/saved/unavailable states. Gameplay continues if rewards cannot connect; points are never estimated from arcade score. Pending requests are finished in order before a restart creates the next server session. Keep the page open while rewards are saving. This verifies submitted answers, not physical gameplay or resistance to a modified client; it is not a full anti-cheat system.

### Search study decks

Use **Search study decks** in My Reviewers to find decks by title, filename, academic subject, or subject-folder name. Search includes decks inside folders, updates as you type, and shows the folder alongside each matching deck. Multiple search words can match across these fields. Open a result to choose its study mode; the query is retained when returning to the library. **Clear search** restores the normal library view. Pending-deletion reviewers and folders are excluded from results.

### Download reviewers for offline use

In **My Reviewers**, choose **Download for offline** beside **Add subject** and **Upload materials**. Search across reviewer titles, files, and subjects, then download individual reviewers. The picker includes decks inside subject folders and text-only reviewers. Saved reviewers show **Available offline** and an **Update copy** action for refreshing changed content.

This uses the existing device-local offline cache: it saves the original file when available, extracted text, flashcards, and practice questions in this browser—not a file in the Downloads folder. Use **Open offline review** to access saved content. Downloads require a connection, and clearing browser site data removes saved copies. Downloads run one at a time, with progress and retryable error messages.

### Offline study modes

**Offline review** (`/offline`) uses the normal study-deck and study-session styling, but lists only decks already saved in this browser's offline cache. Search your downloaded decks, open one, and choose a study mode. Only modes with usable content in that download are offered; online-only decks and missing modes are never fetched.

- **Study Mode:** Reveal one flashcard at a time, rate it Forgot / Struggled / Recalled / Instant, or skip it.
- **Exam Mode and practice modes:** Answer one saved question at a time, check it locally, and review the expected answer and rationale. Supports multiple choice, identification, diagnosis, enumeration, sequence ordering, calculations, and recall drills.
- **Session results:** See a score or recall breakdown, restart the set, or retry missed/skipped practice questions.
- **Saved material:** Read extracted text or view supported local files. Saved source passages are available after checking questions when citations were included in the download.

Offline answers and ratings are **session-only**: they do not update XP, streaks, spaced-repetition schedules, leaderboards, or account analytics, and they are not queued for synchronization. AI generation, chat, and voice tools are not offered. Existing authentication and app-shell caching requirements still apply; open Offline review while connected before relying on it offline. Download updated copies from My Reviewers to refresh content. Removing a downloaded copy does not delete the online reviewer.

### Study tools

The Study Tools workspace contains:

- **Calculator:** Evaluate basic pharmacy study expressions.
- **Rx checker:** Review generic-name, dangerous-drug, S-2, look-alike, contraindication, display-name, and intended-use checks.
- **Drug matrix:** Generate and reveal a drug-comparison table from a selected reviewer or topic.
- **Oral revalida:** Run a timed verbal-practice prompt with Dr. Hoot narration and follow-up questions.
- **Block groups:** Create study blocks, join cloud-backed block membership, and merge reviewer decks into a block.
- **Cheat sheets:** Quick-reference lists for antidotes, CYP450 inducers and inhibitors, and Philippine pharmacy laws.
- **Offline pack:** Export saved reviewer text and flashcards as a JSON archive.

The app also has a production service worker that caches the app shell and visited resources. Network-backed study data and authentication still require connectivity.

### Side-by-side reviewer reader

- Paginated document/text reader
- Chat panel beside the reviewer
- Select or highlight document text
- Ask Gemini to explain selected text
- Ask follow-up questions using the selected passage and chat context
- Save highlights to Supabase
- Reopen saved highlights and explanations
- Clear all highlights for a reviewer
- Chat and highlights can be used from desktop or mobile layouts
- Reader chat is session-local and is not stored as a permanent conversation

### Dr. Hoot AI assistant and speech

- Floating **Ask Dr. Hoot** navigation and study-help panel
- Shared Dr. Hoot wardrobe with layered outfits, pharmacy props, and a stethoscope toggle
- Pharmacy-focused AI prompts and navigation guidance
- AI-rationales in practice sessions
- Saved study hints
- Text-to-speech for questions, hints, rationales, oral revalida, and game checkpoints
- Native browser text-to-speech, preferring Microsoft Mark (including Mark Desktop) when installed
- Speech loading, speaking, and mute controls

Speech uses the browser's installed voices and does not require Gemini, a Piper model download, or ONNX/WASM initialization. AI content generation still requires valid Gemini configuration where Gemini is used.

**Demo setup:** Use Microsoft Edge or Chrome on a Windows device with **Microsoft Mark** available in its English speech voices. The app prefers local Mark/Mark Desktop, then an available Mark voice, then a local English voice. It cannot install Mark or force that voice on macOS, Android, iOS, or a browser that does not expose it. Install the voice through the operating system if needed, restart the browser, and test **Read aloud** once before the demo. Click a speech control if the browser blocks automatic audio.

Speech starts without application-side audio generation. If the browser initially reports no voices, discovery waits at most 250 ms before using its default English voice; Mark is selected on later reads once exposed. Actual first-sound latency still depends on the browser/device and installed voice. Speech is queued, cancellable through stop/mute, and reports unsupported or blocked playback instead of silently downloading a model. Warmup/prefetch only requests the browser voice list; it never speaks a sample or downloads audio. Unavailable local voices may cause the browser to use a network voice, so offline behavior depends on the installed voice.

### Friends and group study

- Search public learner profiles
- Send, accept, decline, cancel, or remove friend connections
- View friend requests and accepted friends
- One-to-one chat with unread-message handling
- Create study groups
- Add selected friends to a study group
- Group chat with unread-message handling
- Share a reviewer or subject folder's generated study sets with a friend
- Share multiple reviewers with a study group
- Automatic chat notices after sharing
- Public learner profile details and friend-action controls

Chat and study-group activity use Supabase RPC-backed operations and row-level access controls.

### Leaderboards

- Weekly and monthly leaderboard periods
- Philippine-time calendar period labels
- Current learner rank and points
- Public learner profile modal
- Avatar, level, streak, accuracy, and board-ready profile details
- Friend or request actions from leaderboard profiles

Leaderboards award points for completed study activity and submitted simulations.

### Achievements and rewards

The app includes seven milestone achievements:

- **Study Consistency:** Streak and flashcard-review threshold
- **Review Queue Recovery:** Correct previously missed questions
- **Compounding & Math:** Correct calculation and compounding practice
- **Pharmacology & Micro:** High accuracy in pharmacology, kinetics, or microbiology
- **MedChem & Kinetics:** Perfect accuracy in a qualifying MCQ set
- **Clinical Therapeutics:** Complete clinical pharmacy or therapeutics practice
- **Course Mastery:** Complete every available study mode for each reviewer

Each achievement shows requirement and progress details. Completing milestones triggers the badge-pop celebration and sound where enabled. Unlockable mascot outfit previews are available on the Achievements page.

The app also awards levels and XP, and includes level-up celebration overlays after qualifying practice or mock-exam submissions.

## Main user flow

1. Open the landing page and register or sign in.
2. Complete onboarding and choose a display name, track, optional target date, and profile appearance.
3. Upload or paste a reviewer, or start with an existing subject deck.
4. Choose a flashcard or practice mode and complete a study session.
5. Let due-card scheduling and review ratings determine the next spaced-repetition cycle.
6. Use the dashboard roadmap and Analytics page to identify weak subjects or modules.
7. Use the reviewer reader, Ask Dr. Hoot, hints, study tools, and oral revalida to reinforce difficult concepts.
8. Enter a 30-item timed PhLE mock exam from Board Exam Mode.
9. Share decks or chat with friends and study groups.
10. Earn XP, levels, streaks, leaderboard points, and achievement milestones.

## Application routes

| Route | Purpose |
| --- | --- |
| `/` | Public landing page |
| `/register`, `/login` | Account creation and sign-in |
| `/onboarding` | Initial profile setup |
| `/dashboard` | Course Study Mode overview and daily roadmap |
| `/board-exam` | Board Exam Mode readiness dashboard |
| `/reviewers` | Saved reviewer library, subject folders, and deck editor |
| `/reviewer` | Upload documents, images, camera/photo input, or pasted text |
| `/practice` | Flashcards and track-specific practice modes |
| `/mock` | Timed 30-question PhLE mock exam |
| `/side-by-side`, `/side-by-side/:materialId` | Reviewer reader, AI chat, and highlights |
| `/game` | Rx Runner study game |
| `/study-tools` | Calculator, Rx checker, drug matrix, oral revalida, blocks, and offline tools |
| `/analytics` | Course or PhLE progress and weak-area analysis |
| `/leaderboard` | Weekly and monthly learner rankings |
| `/friends` | Friend connections, direct chat, groups, and reviewer sharing |
| `/achievements` | Achievements, mascot previews, XP, and milestone progress |

Workspace routes require authentication. Public routes exclude authenticated users through `PublicOnly`.

## Technology

- React 18
- TypeScript
- Vite
- React Router
- Tailwind CSS and the app's shared component/CSS system
- Supabase Auth
- Supabase Postgres
- Supabase Storage
- Supabase RPC and row-level security
- Gemini API for reviewer generation and study assistance
- Browser Speech Synthesis API with Microsoft Mark preference and English voice fallback
- Three.js for the 3D Rx Runner game
- Vitest and TypeScript test suites
- Lets Icons SVG icon set

### Icon attribution

Icon artwork is from [Lets Icons by Leonid Tsvetkov](https://github.com/BoogieMonsta/lets-icons), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app controls icon sizing and color.

## Local setup

### Prerequisites

- Node.js and npm
- A Supabase project
- An optional Gemini API key for AI features

### Install

```bash
npm install
```

Copy `.env.example` to `.env`:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_GEMINI_API_KEY=your-gemini-api-key
VITE_GEMINI_MODEL=gemini-3.5-flash-lite
VITE_OPENROUTER_API_KEY=your-openrouter-api-key
VITE_OPENROUTER_MODELS=baidu/ernie-5.5-flash-preview,particle-ai/particle-1,recursive/flint-v1.0
```

`VITE_GEMINI_MODEL`, `VITE_OPENROUTER_API_KEY`, and `VITE_OPENROUTER_MODELS` are optional. Variables prefixed with `VITE_` are included in the browser bundle. Use restricted demo keys and never place privileged server-side keys in `.env`.

### Configure Supabase

1. Create a Supabase project and configure Auth for sign-up and sign-in.
2. For a new database, run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL editor.
3. For an existing database, apply files from [`supabase/migrations/`](./supabase/migrations/) in filename order.
4. Add the project URL and anon/public key to `.env`.
5. Do not use the Supabase service-role key in the browser application.

The consolidated schema creates account, reviewer, flashcard, practice, exam, social, achievement, and progress data plus the private `review-materials` and `profile-avatars` Storage buckets.

### Run

```bash
npm run dev
```

Vite prints the local development URL.

```bash
npm run build
npm run lint
npm test
npm run preview
```

AI features display a configuration error when `VITE_GEMINI_API_KEY` is missing. Authentication and saved data require valid Supabase configuration.

## Project structure

```text
src/
  components/  Layout, navigation, reader, mascot, game, and shared UI
  context/     Authentication and profile state
  hooks/       Reusable React hooks
  lib/         Supabase, AI, analytics, SRS, storage, and study helpers
  pages/       Route-level application screens
  types/       Shared TypeScript types
public/
  manifest.webmanifest
  sw.js
supabase/
  schema.sql
  migrations/
  functions/gemini/
tests/
  Vitest test suites
```
