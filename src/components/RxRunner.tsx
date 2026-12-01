// @ts-nocheck  — the game engine below is the original Three.js code, kept as-is.
import React, { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { aiConfigured, extractTextFromFile, generatePracticeItemsFromFile, generateMaterialTitle } from "@/lib/ai";
import { assertReviewFile, removeReviewFile, uploadReviewFile } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { getProgram } from "@/lib/syllabus";
import { useMascotLayerSettings } from "@/components/ui";
import drHootImage from "@/assets/mascot/dr-hoot.svg";
import drHootBackSvg from "@/assets/mascot/dr-hoot-back.svg?raw";

/**
 * Rx Runner 3D — Pharmacy Study Game (React + TypeScript)
 * Requirements: Tailwind CSS in your project (the UI uses Tailwind classes).
 * Three.js r128 and the Fredoka/Inter fonts are loaded from CDNs at runtime.
 * Usage:  import RxRunner from "./RxRunner";  <RxRunner />
 */

const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
const FONT_URL =
  "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap";

type RunnerQuestion = {
  q: string;
  options: string[];
  answer: number;
  pearl: string;
  practiceItemId?: string;
  subject?: string;
  materialId?: string;
};
type RunnerDeck = { id: string; title: string; questions: RunnerQuestion[] };
type RunnerSubject = { name: string; questions: RunnerQuestion[]; decks: RunnerDeck[] };
const RX_RUNNER_REVIEW_EVENT = "rx-runner:review-question";
const QUESTION_READING_SECONDS = 10;
const QUESTION_READING_START_Z = -10;
const QUESTION_TEXTURE_SCALE = 2;

function RunnerMascot() {
  const { outfit, plumage, hasStethoscope, hasRegalia, hasCleanroomHood } = useMascotLayerSettings();
  const svgMarkup = useMemo(() => {
    const outfitAttributes = `data-outfit="${outfit}" data-plumage="${plumage}" data-stethoscope="${hasStethoscope}" data-regalia="${hasRegalia}" data-cleanroom-hood="${hasCleanroomHood}"`;
    return drHootBackSvg.replace(
      /<svg\b[^>]*>/,
      `<svg xmlns="http://www.w3.org/2000/svg" id="dr-hoot-back-svg" viewBox="0 0 400 420" class="owl-back-svg" ${outfitAttributes} aria-hidden="true" focusable="false">`,
    );
  }, [outfit, plumage, hasStethoscope, hasRegalia, hasCleanroomHood]);

  return <div className="runner-position rx-runner-mascot" dangerouslySetInnerHTML={{ __html: svgMarkup }} />;
}

async function loadRunnerSubjects(
  userId: string,
  track: "board" | "course" = "board",
  boardProgram = "pharmacy",
): Promise<RunnerSubject[]> {
  const [materialsResult, questionsResult, subjectResult] = await Promise.all([
    supabase.from("review_materials").select("id,title,subject").eq("user_id", userId).eq("study_track", track),
    supabase.from("practice_items").select("id,subject,material_id,question,answer,rationale").eq("user_id", userId).eq("study_track", track).eq("type", "mcq"),
    supabase.from("user_subjects").select("name").eq("user_id", userId).eq("study_track", track),
  ]);
  if (materialsResult.error) throw new Error(materialsResult.error.message);
  if (questionsResult.error) throw new Error(questionsResult.error.message);
  if (subjectResult.error) throw new Error(subjectResult.error.message);

  const materialTitles = new Map((materialsResult.data || []).map((material) => [material.id, material.title]));
  const subjectNames = new Map<string, string>();
  const addSubjectName = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    const name = value.trim();
    const key = name.toLocaleLowerCase();
    if (!subjectNames.has(key)) subjectNames.set(key, name);
  };
  if (track === "course") addSubjectName("General");
  else getProgram(boardProgram).subjects.forEach(addSubjectName);
  for (const subject of subjectResult.data || []) addSubjectName(subject.name);
  for (const material of materialsResult.data || []) addSubjectName(material.subject);
  for (const item of questionsResult.data || []) addSubjectName(item.subject);

  const subjects = new Map<string, { questions: RunnerQuestion[]; decks: Map<string, RunnerDeck> }>();
  for (const name of subjectNames.values()) {
    subjects.set(name, { questions: [], decks: new Map() });
  }

  for (const item of questionsResult.data || []) {
    const subjectName = typeof item.subject === "string" ? item.subject.trim() : "";
    const sourceQuestion = item.question as { stem?: unknown; options?: unknown };
    const sourceAnswer = item.answer as { correctIndex?: unknown };
    if (
      !subjectName ||
      typeof sourceQuestion?.stem !== "string" ||
      !sourceQuestion.stem.trim() ||
      !Array.isArray(sourceQuestion.options) ||
      !Number.isInteger(sourceAnswer?.correctIndex) ||
      sourceAnswer.correctIndex < 0 ||
      sourceAnswer.correctIndex >= sourceQuestion.options.length
    ) continue;

    const correctAnswer = sourceQuestion.options[sourceAnswer.correctIndex];
    const distractors = sourceQuestion.options
      .filter((option, index): option is string => index !== sourceAnswer.correctIndex && typeof option === "string" && option.trim().length > 0)
      .slice(0, 2);
    if (typeof correctAnswer !== "string" || !correctAnswer.trim() || distractors.length < 2) continue;
    const materialId = typeof item.material_id === "string" ? item.material_id : undefined;
    const normalizedSubjectName = subjectNames.get(subjectName.toLocaleLowerCase()) || subjectName;
    const question: RunnerQuestion = {
      q: sourceQuestion.stem,
      options: [correctAnswer, ...distractors],
      answer: 0,
      pearl: typeof item.rationale === "string" ? item.rationale : "",
      practiceItemId: item.id,
      subject: normalizedSubjectName,
      materialId: typeof materialId === "string" ? materialId : undefined,
    };

    let subject = subjects.get(normalizedSubjectName);
    if (!subject) {
      subject = { questions: [], decks: new Map() };
      subjects.set(normalizedSubjectName, subject);
    }
    subject.questions.push(question);

    const title = materialId ? materialTitles.get(materialId) : null;
    if (materialId && title) {
      let deck = subject.decks.get(materialId);
      if (!deck) {
        deck = { id: materialId, title, questions: [] };
        subject.decks.set(materialId, deck);
      }
      deck.questions.push(question);
    }
  }

  return [...subjects.entries()]
    .map(([name, subject]) => ({ name, questions: subject.questions, decks: [...subject.decks.values()] }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const GAME_CSS = `
    .rx-runner-shell,
    .rx-runner-shell * {
      box-sizing: border-box;
      user-select: none;
      -webkit-user-select: none;
    }
    /* Only the playfield captures swipes. Disabling touch actions on every
       ancestor/descendant also blocks native scrolling inside setup dialogs. */
    .hidden {
      display: none !important;
    }
    .fixed {
      position: fixed;
    }
    .inset-0 {
      inset: 0;
    }
    .flex {
      display: flex;
    }
    .flex-col {
      flex-direction: column;
    }
    .items-center {
      align-items: center;
    }
    .items-end {
      align-items: flex-end;
    }
    .justify-center {
      justify-content: center;
    }
    .justify-between {
      justify-content: space-between;
    }
    .text-center {
      text-align: center;
    }
    .w-full {
      width: 100%;
    }
    .pointer-events-none {
      pointer-events: none;
    }
    .pointer-events-auto {
      pointer-events: auto;
    }
    #start-modal,
    #pause-modal,
    #gameover-modal,
    #deck-modal {
      position: fixed;
      inset: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      touch-action: pan-y;
      background: rgba(15, 23, 42, 0.65);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }
    #deck-modal {
      z-index: 40;
    }
    #start-modal.hidden,
    #pause-modal.hidden,
    #gameover-modal.hidden,
    #deck-modal.hidden {
      display: none !important;
    }
    #start-modal {
      --runner-modal-top-gap: max(16px, env(safe-area-inset-top));
      --runner-modal-bottom-gap: max(16px, env(safe-area-inset-bottom));
      padding: var(--runner-modal-top-gap) max(16px, env(safe-area-inset-right)) var(--runner-modal-bottom-gap) max(16px, env(safe-area-inset-left));
    }
    #start-modal > div {
      width: min(448px, calc(100vw - 32px));
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      padding: 24px 28px;
      border: 4px solid #bae6fd;
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.96);
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.32);
      color: #1e293b;
      text-align: center;
    }
    #deck-modal > div {
      width: min(760px, calc(100vw - 32px));
      max-height: min(90dvh, calc(100dvh - 32px));
      display: flex;
      flex-direction: column;
      gap: 14px;
      overflow: hidden;
      padding: 24px;
      border: 1px solid #dfe4dc;
      border-radius: 22px;
      background: #fffefa;
      color: #172a3d;
    }
    #deck-modal > div :is(h1, h2, h3, h4) {
      color: #172a3d;
    }
    #deck-modal > div p:not([role="alert"]),
    #study-source-status {
      color: #5d7081;
    }
    #study-source-error {
      color: #8f2632;
    }
    #pause-modal > div {
      width: min(448px, calc(100vw - 32px));
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      padding: 28px;
      border: 1px solid #dfe4dc;
      border-radius: 20px;
      background: #fffefa;
      color: #172a3d;
      text-align: left;
    }
    #pause-modal .pause-title {
      margin: 0 0 8px;
      color: #172a3d;
      font-size: 28px;
      line-height: 1.15;
    }
    #pause-modal .pause-copy {
      margin: 0 0 20px;
      color: #5d7081;
      font-size: 15px;
      line-height: 1.5;
    }
    #pause-modal .pause-actions {
      gap: 12px;
    }
    #pause-modal button {
      min-height: 44px;
      border-radius: 12px;
    }
    #pause-modal button:focus-visible {
      outline: 3px solid #1d56a8;
      outline-offset: 3px;
    }
    #gameover-modal > div.gameover-card {
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
      align-items: stretch;
      gap: 24px;
      width: min(960px, calc(100vw - 40px));
      max-height: min(680px, calc(100dvh - 40px));
      min-height: 440px;
      overflow: hidden;
      padding: 24px;
      border: 1px solid #ead9aa;
      border-radius: 24px;
      background: #fffefa;
      color: #172a3d;
      text-align: left;
    }
    #gameover-modal > div.gameover-card:not(.has-review) {
      grid-template-columns: minmax(0, 1fr);
      width: min(680px, calc(100vw - 40px));
    }
    .gameover-summary {
      display: flex;
      min-width: 0;
      flex-direction: column;
      justify-content: center;
      padding: 4px;
    }
    .gameover-heading {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .gameover-medal {
      display: grid;
      width: 54px;
      height: 54px;
      flex: 0 0 auto;
      place-items: center;
      border: 1px solid #efd98f;
      border-radius: 50%;
      background: #fff5d6;
      color: #8a5b05;
    }
    .gameover-medal svg {
      width: 28px;
      height: 28px;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.8;
    }
    #gameover-modal .gameover-title {
      margin: 0;
      color: #172a3d;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 30px;
      font-weight: 700;
      line-height: 1.15;
    }
    .gameover-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px 24px;
      margin: 34px 0;
    }
    .gameover-stat {
      min-width: 0;
      padding-top: 10px;
      border-top: 1px solid #e5e3d9;
    }
    .gameover-stat-label {
      display: block;
      color: #596b7b;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.35;
    }
    #gameover-modal .gameover-stat-value {
      display: block;
      margin-top: 4px;
      color: #172a3d;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 25px;
      font-weight: 700;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }
    .gameover-actions {
      display: flex;
      gap: 10px;
      margin-top: auto;
    }
    .gameover-actions button {
      min-height: 48px;
      border: 1px solid transparent;
      border-radius: 12px;
      padding: 10px 16px;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 15px;
      font-weight: 700;
      transition: background-color 140ms ease, transform 140ms ease;
    }
    .gameover-action-secondary {
      flex: 1;
      background: #f2f3ed;
      color: #263b4e;
    }
    .gameover-action-secondary:hover {
      background: #e7ebe3;
    }
    .gameover-action-primary {
      flex: 1.5;
      background: #0f766e;
      color: #fff;
    }
    .gameover-action-primary:hover {
      background: #0c5d56;
    }
    .gameover-actions button:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.38);
      outline-offset: 3px;
    }
    .gameover-review {
      display: flex;
      min-width: 0;
      min-height: 0;
      flex-direction: column;
      gap: 14px;
      padding: 20px;
      border-radius: 16px;
      background: #f6f6f1;
      text-align: left;
    }
    .gameover-review h3 {
      margin: 0;
      color: #172a3d;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.3;
    }
    #missed-list {
      min-height: 0;
      flex: 1;
      max-height: none;
      overflow-y: auto;
      padding-right: 6px;
    }
    .gameover-review-button {
      width: 100%;
      min-height: 48px;
      margin-top: 0;
      border: 1px solid #0f766e;
      border-radius: 10px;
      padding: 8px 12px;
      background: #fff;
      color: #0f625c;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .gameover-review-button:hover {
      background: #e6f6f4;
    }
    .gameover-review-button:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.38);
      outline-offset: 2px;
    }
    @media (max-width: 760px) {
      #gameover-modal > div.gameover-card,
      #gameover-modal > div.gameover-card:not(.has-review) {
        grid-template-columns: minmax(0, 1fr);
        gap: 18px;
        width: min(560px, calc(100vw - 24px));
        min-height: 0;
        max-height: calc(100dvh - 24px);
        overflow-y: auto;
        padding: 20px;
      }
      .gameover-summary {
        padding: 0;
      }
      .gameover-stats {
        gap: 15px 20px;
        margin: 22px 0;
      }
      .gameover-review {
        max-height: 34dvh;
        padding: 16px;
      }
    }
    @media (max-width: 420px) {
      #gameover-modal > div.gameover-card,
      #gameover-modal > div.gameover-card:not(.has-review) {
        padding: 16px;
      }
      .gameover-medal {
        width: 46px;
        height: 46px;
      }
      #gameover-modal .gameover-title {
        font-size: 26px;
      }
      .gameover-stats {
        gap: 14px;
        margin: 18px 0;
      }
      .gameover-actions button {
        padding: 10px 12px;
      }
    }
    button, input {
      font: inherit;
    }
    button {
      cursor: pointer;
    }
    #start-modal h1 {
      margin: 4px 0;
      font-size: clamp(30px, 6vw, 40px);
      line-height: 1.05;
      color: #1e293b;
    }
    #start-modal > div > div:first-child {
      width: 96px;
      height: 96px;
      margin: -56px auto 8px;
      border: 4px solid #fff;
      border-radius: 999px;
      background: linear-gradient(to bottom, #2dd4bf, #0284c7);
      box-shadow: 0 14px 28px rgba(15, 23, 42, 0.22);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    #start-modal > div > div:first-child svg {
      width: 100%;
      height: 100%;
    }
    #start-modal > div > span {
      display: inline-block;
      margin-bottom: 4px;
      padding: 4px 12px;
      border-radius: 999px;
      background: #ccfbf1;
      color: #115e59;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    #start-modal p {
      margin: 8px 0 12px;
      color: #475569;
      font-size: 14px;
      line-height: 1.55;
    }
    #start-subject-picker {
      display: grid;
      gap: 5px;
      margin: 0 0 12px;
      text-align: left;
      color: #475569;
      font-size: 12px;
      font-weight: 600;
    }
    #start-subject-picker select {
      width: 100%;
      min-height: 42px;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      background: #fff;
      padding: 8px 10px;
      color: #1e293b;
      font-size: 14px;
      touch-action: manipulation;
    }
    #start-subject-picker select:focus-visible {
      outline: 3px solid rgba(2, 132, 199, 0.35);
      outline-offset: 2px;
    }
    #start-modal .grid,
    #deck-modal .grid {
      display: grid;
      gap: 8px;
    }
    #start-modal .grid-cols-3,
    #deck-modal .grid-cols-3 {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    #deck-modal .grid-cols-2 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    #start-modal .grid {
      margin: 16px 0;
    }
    #start-modal .grid > div {
      min-width: 0;
      padding: 10px 6px;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      background: #f1f5f9;
      color: #475569;
    }
    #start-modal .grid > div div:first-child {
      color: #334155;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 13px;
      font-weight: 700;
    }
    #start-modal .grid > div div:last-child {
      margin-top: 2px;
      font-size: 11px;
    }
    #start-modal button,
    #pause-modal button,
    #gameover-modal button,
    #deck-modal button {
      border: 0;
    }
    #start-modal button,
    #deck-modal button,
    #pause-modal button,
    #gameover-modal button {
      transition: transform 0.12s ease, filter 0.12s ease;
    }
    #start-modal button[onclick="startGame()"] {
      width: 100%;
      margin: 10px 0 8px;
      padding: 14px 16px;
      border-radius: 16px;
      background: linear-gradient(to right, #10b981, #0d9488);
      color: #fff;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.04em;
      box-shadow: 0 6px 0 rgba(4, 120, 87, 0.55), 0 10px 20px rgba(15, 23, 42, 0.18);
    }
    #start-modal button[onclick="openDeckModal()"] {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 12px;
      border: 2px solid #bae6fd;
      border-radius: 16px;
      background: #f0f9ff;
      color: #0369a1;
      font-size: 14px;
      font-weight: 700;
    }
    #start-modal .diff-btn {
      padding: 7px 10px;
      border: 0;
      border-radius: 12px;
      background: #e2e8f0;
      color: #334155;
      font-size: 12px;
      font-weight: 700;
    }
    #start-modal > div {
      width: min(780px, calc(100vw - 32px));
      min-height: 0;
      max-height: calc(100vh - var(--runner-modal-top-gap) - var(--runner-modal-bottom-gap));
      max-height: calc(100dvh - var(--runner-modal-top-gap) - var(--runner-modal-bottom-gap));
      overflow-y: auto;
      overscroll-behavior-y: contain;
      -webkit-overflow-scrolling: touch;
      padding: 34px;
      border: 0;
      border-radius: 22px;
      background: #fffefa;
      box-shadow: 0 18px 44px rgba(38, 48, 37, 0.18);
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      text-align: left;
    }
    #start-modal .start-panel {
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
      align-items: center;
      gap: 42px;
    }
    #start-mascot {
      display: block;
      width: 126px;
      height: 142px;
      margin: 0 0 16px;
      object-fit: contain;
    }
    #start-modal h1 {
      margin: 0 0 8px;
      color: #172a3d;
      font-family: var(--font-display, 'Figtree Variable', sans-serif);
      font-size: 44px;
      font-weight: 750;
      line-height: 1.04;
      letter-spacing: -0.035em;
    }
    #start-modal .start-intro > p {
      max-width: 34ch;
      margin: 0;
      color: #45596c;
      font-size: 15px;
      line-height: 1.55;
    }
    #start-modal .start-controls {
      margin-top: 28px;
      padding-top: 18px;
      border-top: 1px solid #dfe4dc;
    }
    #start-modal .start-controls h2,
    #start-modal .start-setup h2 {
      margin: 0 0 12px;
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 15px;
      font-weight: 700;
    }
    #start-modal .start-control-row {
      display: grid;
      grid-template-columns: minmax(0, 152px) 1fr;
      align-items: center;
      gap: 10px;
      padding: 7px 0;
      color: #45596c;
      font-size: 13px;
    }
    #start-modal .start-control-row kbd {
      width: fit-content;
      border-radius: 6px;
      background: #e8f1fc;
      padding: 4px 7px;
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    #start-modal .start-setup h2 {
      margin-bottom: 20px;
      font-size: 21px;
      letter-spacing: -0.02em;
    }
    #start-subject-picker {
      display: grid;
      gap: 7px;
      margin: 0;
      color: #45596c;
      font-size: 13px;
      font-weight: 650;
    }
    #start-subject-picker select {
      width: 100%;
      min-height: 48px;
      border: 1px solid #c8d2c8;
      border-radius: 10px;
      background: #fffefa;
      padding: 0 12px;
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 15px;
      touch-action: manipulation;
    }
    #start-subject-picker select:focus-visible,
    #start-modal button:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.32);
      outline-offset: 3px;
    }
    #start-modal .start-pace {
      margin: 22px 0 24px;
    }
    #start-modal .start-pace-label {
      display: block;
      margin-bottom: 8px;
      color: #45596c;
      font-size: 13px;
      font-weight: 650;
    }
    #start-modal .start-pace-options {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }
    #start-modal .diff-btn {
      min-height: 44px;
      border: 1px solid #dfe4dc;
      border-radius: 10px;
      background: #f2f3ed;
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 12px;
      font-weight: 650;
    }
    #start-modal .diff-btn:hover {
      background: #e7ebe3;
    }
    #start-modal .diff-btn[aria-pressed="true"] {
      border-color: #0f766e;
      background: #e6f6f4;
      color: #0c5d56;
      box-shadow: inset 0 0 0 1px #0f766e;
    }
    #start-modal button[onclick="startGame()"] {
      width: 100%;
      min-height: 50px;
      border: 0;
      border-radius: 11px;
      background: #1d56a8;
      color: #fff;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 16px;
      font-weight: 700;
      transition: background-color 160ms ease, transform 160ms ease;
    }
    #start-modal button[onclick="startGame()"]:hover {
      background: #164385;
    }
    #start-modal button[onclick="startGame()"]:active {
      transform: translateY(1px);
    }
    #start-modal button[onclick="openDeckModal()"] {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 10px;
      padding: 12px 8px 2px;
      border: 0;
      border-top: 1px solid #dfe4dc;
      background: transparent;
      color: #1d56a8;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 13px;
      font-weight: 650;
    }
    #start-modal button[onclick="openDeckModal()"]:hover {
      color: #164385;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    #start-modal button[onclick="openDeckModal()"] svg {
      width: 18px;
      height: 18px;
      flex: 0 0 auto;
    }
    #start-modal .start-back-link {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      margin-top: 8px;
      border: 1px solid #dfe4dc;
      border-radius: 10px;
      background: #fffefa;
      padding: 9px 12px;
      color: #31485b;
      font-size: 14px;
      font-weight: 650;
      text-decoration: none;
    }
    #start-modal .start-back-link:hover {
      border-color: #c8d2c8;
      background: #f2f3ed;
      color: #1d56a8;
    }
    #start-modal .start-back-link:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.32);
      outline-offset: 3px;
    }
    #start-modal .start-back-link svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.8;
    }
    #start-modal .start-empty-hint:not(:empty) {
      margin: 10px 0 0;
      color: #8b2f24;
      font-size: 13px;
      line-height: 1.45;
      text-align: left;
    }
    #start-modal .start-upload {
      margin-top: 20px;
      padding-top: 18px;
      border-top: 1px solid #dfe4dc;
      text-align: left;
    }
    #start-modal .start-upload h3 {
      margin: 0 0 6px;
      color: #172a3d;
      font-size: 16px;
      font-weight: 700;
    }
    #start-modal .start-upload-copy {
      margin: 0 0 14px;
      color: #45596c;
      font-size: 13px;
      line-height: 1.5;
    }
    #start-modal .start-upload label {
      display: grid;
      gap: 7px;
      margin-top: 12px;
      color: #31485b;
      font-size: 13px;
      font-weight: 650;
    }
    #start-modal .start-upload select,
    #start-modal .start-upload input[type="file"] {
      width: 100%;
      min-height: 46px;
      border: 1px solid #c8d2c8;
      border-radius: 10px;
      background: #fffefa;
      padding: 9px 10px;
      color: #172a3d;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 16px;
      touch-action: manipulation;
    }
    #start-modal .start-upload input[type="file"]::file-selector-button {
      min-height: 28px;
      margin-right: 10px;
      border: 0;
      border-radius: 7px;
      background: #e8f1fc;
      padding: 4px 8px;
      color: #173f74;
      font: 650 12px var(--font-sans, 'Figtree Variable', sans-serif);
      cursor: pointer;
    }
    #start-modal .start-upload select:focus-visible,
    #start-modal .start-upload input[type="file"]:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.32);
      outline-offset: 3px;
    }
    #start-modal .start-upload-hint {
      margin: 7px 0 0;
      color: #526579;
      font-size: 12px;
      line-height: 1.45;
    }
    #start-modal .start-upload button {
      width: 100%;
      min-height: 46px;
      margin-top: 12px;
      border: 1px solid #9bb9d8;
      border-radius: 10px;
      background: #edf4fb;
      color: #173f74;
      font-family: var(--font-sans, 'Figtree Variable', sans-serif);
      font-size: 14px;
      font-weight: 700;
      transition: background-color 160ms ease;
    }
    #start-modal .start-upload button:hover:not(:disabled) {
      background: #dceafa;
    }
    #start-modal .start-upload-status {
      min-height: 20px;
      margin: 8px 0 0;
      color: #45596c;
      font-size: 12px;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    #start-modal .start-upload-status[data-state="success"] {
      color: #176345;
    }
    #start-modal .start-upload-status[data-state="error"] {
      color: #9b1c1c;
    }
    #deck-list .deck-empty-state {
      margin: 18px 4px;
      color: #45596c;
      font-size: 14px;
      line-height: 1.5;
    }
    #start-modal button:disabled,
    #start-subject-picker select:disabled,
    #start-modal .start-upload select:disabled,
    #start-modal .start-upload input:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }
    #start-modal button:active,
    #deck-modal button:active,
    #pause-modal button:active,
    #gameover-modal button:active {
      transform: translateY(2px);
    }
    #start-modal .flex,
    #deck-modal .flex,
    #pause-modal .flex,
    #gameover-modal .flex {
      display: flex;
    }
    #deck-list {
      flex: 1 1 auto;
      min-height: 80px;
      overflow-y: auto;
      border-top: 1px solid #dfe4dc;
      padding: 2px 6px 2px 0;
      scrollbar-color: #b8c5c3 #f6f6f1;
      scrollbar-width: thin;
    }
    #deck-modal input {
      min-width: 0;
      width: 100%;
      border: 1px solid #c7d2ca;
      border-radius: 10px;
      background: #fffefa;
      padding: 10px 12px;
      color: #172a3d;
      font: inherit;
      font-size: 15px;
    }
    #deck-modal input::placeholder {
      color: #5d7081;
      opacity: 1;
    }
    #deck-modal select {
      min-width: 0;
      width: 100%;
      min-height: 44px;
      border: 1px solid #c7d2ca;
      border-radius: 10px;
      background: #fffefa;
      padding: 10px 12px;
      color: #172a3d;
      font: inherit;
      font-size: 15px;
    }
    #deck-modal .deck-modal-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    #deck-modal .deck-modal-heading {
      min-width: 0;
    }
    #deck-modal .deck-modal-heading h3 {
      margin: 0 0 6px;
      font-family: 'Fredoka', 'Inter', sans-serif;
      font-size: 26px;
      font-weight: 700;
      line-height: 1.2;
    }
    #deck-modal .deck-modal-heading p {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
    }
    #deck-modal .deck-modal-close {
      display: grid;
      flex: 0 0 44px;
      width: 44px;
      height: 44px;
      place-items: center;
      border: 1px solid #dfe4dc;
      border-radius: 12px;
      background: #fffefa;
      color: #42586a;
      cursor: pointer;
    }
    #deck-modal .deck-modal-close:hover {
      background: #f6f6f1;
    }
    #deck-modal .deck-modal-close svg,
    #deck-modal .deck-question-delete svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.8;
    }
    #deck-modal .deck-modal-source {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    #deck-modal .deck-field {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: 6px;
      color: #31485b;
      font-size: 13px;
      font-weight: 700;
      line-height: 1.35;
    }
    #deck-modal .deck-field input,
    #deck-modal .deck-field select {
      min-height: 44px;
    }
    #deck-modal select:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }
    #deck-modal .deck-modal-status {
      min-height: 1em;
      margin: -4px 0 0;
      font-size: 13px;
      line-height: 1.4;
    }
    #deck-modal .deck-modal-error {
      margin: -4px 0 0;
      border: 1px solid #edc9c7;
      border-radius: 10px;
      background: #fff4f3;
      padding: 10px 12px;
      font-size: 14px;
      line-height: 1.45;
    }
    #deck-modal .deck-modal-add {
      display: grid;
      gap: 12px;
      border-radius: 16px;
      background: #f6f6f1;
      padding: 16px;
      text-align: left;
    }
    #deck-modal .deck-modal-add-header h4 {
      margin: 0 0 4px;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.3;
    }
    #deck-modal .deck-modal-add-header p {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
    }
    #deck-modal .deck-modal-options {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }
    #deck-modal .deck-modal-pearl-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: end;
      gap: 12px;
    }
    #deck-modal .deck-field-optional {
      color: #5d7081;
      font-weight: 400;
    }
    #deck-modal .deck-add-question {
      min-height: 44px;
      border-radius: 12px;
      background: #1d56a8;
      padding: 10px 16px;
      color: #fff;
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
    }
    #deck-modal .deck-add-question:hover {
      background: #164385;
    }
    #deck-modal .deck-modal-list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      color: #172a3d;
      font-size: 14px;
      font-weight: 700;
    }
    #deck-modal #reset-current-deck {
      min-height: 44px;
      border-radius: 10px;
      background: transparent;
      padding: 8px 10px;
      color: #1d56a8;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    #deck-modal #reset-current-deck:hover {
      background: #e8f1fc;
    }
    #deck-modal .deck-question {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 44px;
      align-items: start;
      gap: 12px;
      border-bottom: 1px solid #e5e9e3;
      padding: 12px 0;
      text-align: left;
    }
    #deck-modal .deck-question-copy {
      min-width: 0;
    }
    #deck-modal .deck-question-title {
      color: #172a3d;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    #deck-modal .deck-question-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      margin-top: 6px;
      font-size: 14px;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    #deck-modal .deck-answer-correct {
      color: #0f766e;
      font-weight: 700;
    }
    #deck-modal .deck-answer-other {
      color: #5d7081;
    }
    #deck-modal .deck-question-delete {
      display: grid;
      width: 44px;
      height: 44px;
      place-items: center;
      border: 1px solid transparent;
      border-radius: 10px;
      background: transparent;
      color: #be3445;
      cursor: pointer;
    }
    #deck-modal .deck-question-delete:hover {
      border-color: #edc9c7;
      background: #fff4f3;
    }
    #deck-modal .deck-modal-footer {
      display: flex;
      justify-content: flex-end;
    }
    #deck-modal .deck-modal-done {
      min-height: 44px;
      border: 1px solid #c7d2ca;
      border-radius: 12px;
      background: #fffefa;
      padding: 10px 16px;
      color: #172a3d;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    #deck-modal .deck-modal-done:hover {
      background: #f6f6f1;
    }
    #deck-modal :is(input, select, button):focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.42);
      outline-offset: 2px;
    }
    #deck-list:focus-visible {
      outline: 3px solid rgba(29, 86, 168, 0.42);
      outline-offset: 2px;
    }
    @media (max-width: 560px) {
      #deck-modal > div {
        gap: 12px;
        overflow-y: auto;
        padding: 16px;
      }
      #deck-modal .deck-modal-heading h3 {
        font-size: 23px;
      }
      #deck-modal .deck-modal-source {
        grid-template-columns: 1fr;
        gap: 10px;
      }
      #deck-modal .deck-modal-options {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      #deck-modal .deck-field-correct {
        grid-column: 1 / -1;
      }
      #deck-modal .deck-modal-pearl-row {
        grid-template-columns: 1fr;
      }
      #deck-modal .deck-add-question {
        width: 100%;
      }
      #deck-modal .deck-modal-list-header {
        align-items: flex-start;
        flex-wrap: wrap;
      }
      #deck-list {
        flex: 0 0 auto;
        min-height: 0;
        overflow: visible;
        padding-right: 0;
      }
    }
    @media (max-width: 420px) {
      #deck-modal {
        padding: 12px;
      }
      #deck-modal > div {
        width: 100%;
        max-height: calc(100dvh - 24px);
        padding: 14px;
      }
      #deck-modal .deck-modal-add {
        padding: 12px;
      }
    }
    #hud {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 10;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      padding: 12px;
      pointer-events: none;
    }
    #hud button,
    #hearts-container,
    #hud .hud-pill {
      pointer-events: auto;
    }
    #mobile-controls {
      position: fixed;
      bottom: 16px;
      left: 16px;
      right: 16px;
      z-index: 10;
      display: none;
      justify-content: space-between;
      pointer-events: none;
    }
    #feedback-banner {
      position: fixed;
      top: 80px;
      left: 50%;
      z-index: 20;
      width: min(92vw, 512px);
      transform: translateX(-50%);
      text-align: center;
    }
    .question-reading-timer {
      position: fixed;
      top: max(14px, env(safe-area-inset-top));
      left: 50%;
      z-index: 15;
      width: min(250px, calc(100vw - 180px));
      min-width: 174px;
      padding: 9px 12px 10px;
      transform: translateX(-50%);
      border: 1px solid rgba(125, 211, 252, 0.72);
      border-radius: 12px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      pointer-events: none;
    }
    .question-reading-timer-copy {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font: 700 11px/1.2 'Inter', sans-serif;
      letter-spacing: 0.08em;
    }
    .question-reading-timer-copy span {
      color: #bae6fd;
    }
    .question-reading-timer-copy strong {
      color: #67e8f9;
      font-size: 16px;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0;
    }
    .question-reading-timer-copy small {
      margin-left: 2px;
      font-size: 11px;
    }
    .question-reading-track {
      height: 4px;
      margin-top: 8px;
      overflow: hidden;
      border-radius: 999px;
      background: #334155;
    }
    .question-reading-progress {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: inherit;
      background: #67e8f9;
      transition: width 250ms linear;
    }
    @media (max-width: 640px) {
      .question-reading-timer {
        top: max(82px, calc(env(safe-area-inset-top) + 76px));
        width: min(240px, calc(100vw - 32px));
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .question-reading-progress { transition: none; }
    }
    @media (max-width: 640px) {
      #mobile-controls {
        display: flex;
      }
      #start-modal > div { padding: 22px; }
      #start-modal .start-panel {
        grid-template-columns: 1fr;
        gap: 24px;
      }
      #start-mascot {
        width: 96px;
        height: 104px;
        margin-bottom: 10px;
      }
      #start-modal h1 { font-size: 38px; }
      #start-modal .start-controls { margin-top: 18px; padding-top: 14px; }
      #start-modal .start-setup h2 { margin-bottom: 14px; }
    }
    @media (prefers-reduced-motion: reduce) {
      #start-modal .animate-pop,
      #deck-modal .animate-pop { animation: none; }
      #start-modal button,
      #deck-modal button { transition: none; }
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: 'Inter', sans-serif;
      background: #1e293b;
    }
    .font-game {
      font-family: 'Fredoka', sans-serif;
    }
    #game-canvas {
      /* Prevent page gestures here so jump/slide and lane swipes still work. */
      touch-action: none;
      display: block;
      width: 100%;
      height: 100%;
    }
    #runner-owl-overlay {
      position: fixed;
      inset: 0;
      z-index: 1;
      overflow: hidden;
      pointer-events: none;
    }
    .runner-position {
      position: absolute;
      width: 100%;
      max-width: 340px;
      height: auto;
      overflow: visible;
      transform: translate(-50%, -92%);
    }
    .runner-rig {
      transform-box: fill-box;
      transform-origin: 50% 85%;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .dodge-left .runner-rig { transform: translateX(-22px) rotate(-9deg); }
    .dodge-right .runner-rig { transform: translateX(22px) rotate(9deg); }
    .owl-back-svg {
      display: block;
      width: 100%;
      max-width: 340px;
      height: auto;
      overflow: visible;
      --owl-dark: #451a03;
      --owl-mid: #78350f;
      --owl-light: #b45309;
      --owl-belly-top: #fef3c7;
      --owl-belly-bot: #fde68a;
      --owl-bar: #92400e;
      --scrub-main: #0f766e;
      --scrub-shade: #115e59;
    }
    .owl-back-svg[data-plumage="dark-umber"] {
      --owl-dark: #2a160c;
      --owl-mid: #4a2511;
      --owl-light: #754327;
      --owl-belly-top: #ead9bd;
      --owl-belly-bot: #dbc39f;
      --owl-bar: #73583a;
    }
    .owl-back-svg[data-plumage="tawny"] {
      --owl-dark: #7c2d12;
      --owl-mid: #b45309;
      --owl-light: #f59e0b;
      --owl-belly-top: #ffedd5;
      --owl-belly-bot: #fed7aa;
      --owl-bar: #c2410c;
    }
    .owl-back-svg[data-plumage="snowy"] {
      --owl-dark: #64748b;
      --owl-mid: #cbd5e1;
      --owl-light: #f8fafc;
      --owl-belly-top: #fff;
      --owl-belly-bot: #e2e8f0;
      --owl-bar: #94a3b8;
    }
    .owl-back-svg .back-outfit { display: none; }
    .owl-back-svg[data-outfit="lab-gown"] .back-outfit-lab-gown,
    .owl-back-svg[data-outfit="community-polo"] .back-outfit-community-polo,
    .owl-back-svg[data-outfit="navy-scrubs"] .back-outfit-navy-scrubs,
    .owl-back-svg[data-outfit="bunny-suit"] .back-outfit-bunny-suit,
    .owl-back-svg[data-outfit="barong"] .back-outfit-barong,
    .owl-back-svg[data-outfit="scrubs"] .back-outfit-scrubs { display: inline; }
    .owl-back-svg:not([data-outfit="lab-gown"]) .gown-only,
    .owl-back-svg:not([data-outfit="bunny-suit"]) .bunny-only { display: none; }
    .owl-back-svg[data-outfit="bunny-suit"] .standard-feet-group,
    .owl-back-svg[data-stethoscope="false"] #back-layer-stethoscope,
    .owl-back-svg[data-regalia="false"] #back-layer-regalia,
    .owl-back-svg[data-regalia="false"] #back-layer-regalia-cap,
    .owl-back-svg[data-cleanroom-hood="false"] #back-layer-cleanroom-hood { display: none; }
    .runner-body-bob { transform-box: fill-box; transform-origin: 50% 90%; }
    .runner-head-bob { transform-box: fill-box; transform-origin: 50% 85%; }
    .runner-tail { transform-box: fill-box; transform-origin: 50% 10%; }
    .runner-wing-left { transform-box: fill-box; transform-origin: 85% 15%; }
    .runner-wing-right { transform-box: fill-box; transform-origin: 15% 15%; }
    .runner-leg-left, .runner-leg-right { transform-box: fill-box; transform-origin: 50% 10%; }
    .runner-shadow { transform-box: fill-box; transform-origin: center; }
    .state-run .runner-body-bob { animation: run-bob 0.44s ease-in-out infinite; }
    .state-run .runner-head-bob { animation: run-head 0.44s ease-in-out infinite; }
    .state-run .runner-tail { animation: run-tail 0.44s ease-in-out infinite; }
    .state-run .runner-wing-left { animation: run-wing-l 0.44s ease-in-out infinite; }
    .state-run .runner-wing-right { animation: run-wing-r 0.44s ease-in-out infinite; }
    .state-run .runner-leg-left { animation: run-leg-l 0.44s ease-in-out infinite; }
    .state-run .runner-leg-right { animation: run-leg-r 0.44s ease-in-out infinite; }
    .state-run .runner-shadow { animation: run-shadow 0.44s ease-in-out infinite; }
    @keyframes run-bob {
      0%, 100% { transform: translateY(0) rotate(-2.5deg); }
      25%, 75% { transform: translateY(-18px) rotate(0); }
      50% { transform: translateY(0) rotate(2.5deg); }
    }
    @keyframes run-head {
      0%, 100% { transform: translateY(0) rotate(2deg); }
      25%, 75% { transform: translateY(-7px) rotate(0); }
      50% { transform: translateY(0) rotate(-2deg); }
    }
    @keyframes run-tail {
      0%, 100% { transform: rotate(-8deg) translateY(0); }
      50% { transform: rotate(8deg) translateY(-4px); }
    }
    @keyframes run-wing-l {
      0%, 100% { transform: rotate(24deg) translateY(-8px); }
      50% { transform: rotate(-18deg) translateY(5px); }
    }
    @keyframes run-wing-r {
      0%, 100% { transform: rotate(18deg) translateY(5px); }
      50% { transform: rotate(-24deg) translateY(-8px); }
    }
    @keyframes run-leg-l {
      0%, 100% { transform: translateY(-30px) scaleY(0.82); }
      50% { transform: translateY(8px) scaleY(1.08); }
    }
    @keyframes run-leg-r {
      0%, 100% { transform: translateY(8px) scaleY(1.08); }
      50% { transform: translateY(-30px) scaleY(0.82); }
    }
    @keyframes run-shadow {
      0%, 100% { transform: scale(1); opacity: 0.24; }
      25%, 75% { transform: scale(0.68); opacity: 0.1; }
    }
    .state-jump .runner-body-bob { animation: jump-arc 0.72s cubic-bezier(0.25, 0.9, 0.35, 1) infinite; }
    .state-jump .runner-wing-left { animation: jump-flap-l 0.72s ease-in-out infinite; }
    .state-jump .runner-wing-right { animation: jump-flap-r 0.72s ease-in-out infinite; }
    .state-jump .runner-leg-left, .state-jump .runner-leg-right { transform: translateY(-14px) scaleY(0.82); }
    .state-jump .runner-shadow { animation: jump-shadow 0.72s ease-in-out infinite; }
    @keyframes jump-arc {
      0%, 100% { transform: translateY(0px) scaleY(0.95); }
      45% { transform: translateY(-64px) scaleY(1.04); }
    }
    @keyframes jump-flap-l {
      0%, 100% { transform: rotate(12deg); }
      45% { transform: rotate(52deg); }
    }
    @keyframes jump-flap-r {
      0%, 100% { transform: rotate(-12deg); }
      45% { transform: rotate(-52deg); }
    }
    @keyframes jump-shadow {
      0%, 100% { transform: scale(1); opacity: 0.24; }
      45% { transform: scale(0.45); opacity: 0.08; }
    }
    .state-slide .runner-body-bob { transform: translateY(72px) scaleY(0.76) scaleX(1.08) rotate(-6deg); }
    .state-slide .runner-wing-left { transform: rotate(38deg); }
    .state-slide .runner-wing-right { transform: rotate(-38deg); }
    .state-slide .runner-shadow { transform: scaleX(1.25) scaleY(1.1); opacity: 0.28; }
    @media (prefers-reduced-motion: reduce) {
      .runner-rig { transition: none; }
      .dodge-left .runner-rig, .dodge-right .runner-rig { transform: none; }
      .state-run .runner-body-bob { animation: reduced-run-bob 0.75s ease-in-out infinite; }
      .state-run .runner-head-bob { animation: reduced-run-head 0.75s ease-in-out infinite; }
      .state-run .runner-tail { animation: reduced-run-tail 0.75s ease-in-out infinite; }
      .state-run .runner-wing-left { animation: reduced-run-wing-l 0.75s ease-in-out infinite; }
      .state-run .runner-wing-right { animation: reduced-run-wing-r 0.75s ease-in-out infinite; }
      .state-run .runner-leg-left { animation: reduced-run-leg-l 0.75s ease-in-out infinite; }
      .state-run .runner-leg-right { animation: reduced-run-leg-r 0.75s ease-in-out infinite; }
      .state-run .runner-shadow { animation: reduced-run-shadow 0.75s ease-in-out infinite; }
      .state-run .runner-body-bob,
      .state-run .runner-head-bob,
      .state-run .runner-tail,
      .state-run .runner-wing-left,
      .state-run .runner-wing-right,
      .state-run .runner-leg-left,
      .state-run .runner-leg-right,
      .state-run .runner-shadow {
        animation-duration: 0.75s !important;
        animation-iteration-count: infinite !important;
      }
      .state-jump .runner-body-bob,
      .state-jump .runner-wing-left,
      .state-jump .runner-wing-right,
      .state-jump .runner-shadow {
        animation: none;
      }
      .state-jump .runner-body-bob { transform: scaleY(0.95); }
      .state-jump .runner-wing-left { transform: rotate(32deg); }
      .state-jump .runner-wing-right { transform: rotate(-32deg); }
      .state-slide .runner-body-bob { transform: translateY(36px) scaleY(0.86) scaleX(1.04) rotate(-3deg); }
      @keyframes reduced-run-bob {
        0%, 100% { transform: translateY(0) rotate(-1deg); }
        50% { transform: translateY(-9px) rotate(1deg); }
      }
      @keyframes reduced-run-head {
        0%, 100% { transform: translateY(0) rotate(1deg); }
        50% { transform: translateY(-4px) rotate(-1deg); }
      }
      @keyframes reduced-run-tail {
        0%, 100% { transform: rotate(-4deg); }
        50% { transform: rotate(4deg); }
      }
      @keyframes reduced-run-wing-l {
        0%, 100% { transform: rotate(9deg); }
        50% { transform: rotate(-9deg); }
      }
      @keyframes reduced-run-wing-r {
        0%, 100% { transform: rotate(-9deg); }
        50% { transform: rotate(9deg); }
      }
      @keyframes reduced-run-leg-l {
        0%, 100% { transform: translateY(-12px) scaleY(0.92); }
        50% { transform: translateY(6px) scaleY(1.04); }
      }
      @keyframes reduced-run-leg-r {
        0%, 100% { transform: translateY(6px) scaleY(1.04); }
        50% { transform: translateY(-12px) scaleY(0.92); }
      }
      @keyframes reduced-run-shadow {
        0%, 100% { transform: scale(1); opacity: 0.2; }
        50% { transform: scale(0.78); opacity: 0.12; }
      }
    }
    /* Custom subtle glassmorphism and tactile 3D game buttons */
    .hud-pill {
      background: rgba(15, 23, 42, 0.72);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border: 2px solid rgba(255, 255, 255, 0.22);
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
    }
    .btn-3d {
      transition: transform 0.1s ease, box-shadow 0.1s ease, filter 0.15s ease;
      box-shadow: 0 5px 0 rgba(0, 0, 0, 0.28), 0 10px 20px rgba(0, 0, 0, 0.2);
    }
    .btn-3d:hover {
      filter: brightness(1.06);
      transform: translateY(-1px);
    }
    .btn-3d:active {
      transform: translateY(3px);
      box-shadow: 0 2px 0 rgba(0, 0, 0, 0.28), 0 4px 10px rgba(0, 0, 0, 0.15);
    }
    @keyframes floatBob {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-6px); }
    }
    .animate-bob {
      animation: floatBob 2.4s ease-in-out infinite;
    }
    @keyframes popIn {
      0% { transform: scale(0.8); opacity: 0; }
      70% { transform: scale(1.05); opacity: 1; }
      100% { transform: scale(1); opacity: 1; }
    }
    .animate-pop {
      animation: popIn 0.25s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    /* Allow scrolling inside modals */
    .scrollable-area {
      touch-action: pan-y;
      user-select: text;
      -webkit-user-select: text;
    }
  `;

const GAME_MARKUP = `<!-- 3D WebGL Canvas -->
  <canvas id="game-canvas"></canvas>

  <!-- Floating Feedback Toast (Pearl / Combo / Hit Notification) -->
  <div id="feedback-banner" class="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-20 hidden w-[92%] max-w-lg text-center">
    <div id="feedback-card" class="px-5 py-3 rounded-2xl border-2 shadow-xl backdrop-blur-md transition-all">
      <div id="feedback-title" class="font-game text-lg sm:text-xl font-bold tracking-wide"></div>
      <div id="feedback-sub" class="text-xs sm:text-sm font-medium mt-0.5 opacity-95"></div>
    </div>
  </div>

  <!-- Top HUD Overlay (Matches Mockup Layout) -->
  <div id="hud" class="fixed top-0 left-0 right-0 z-10 p-3 sm:p-4 flex items-start justify-between pointer-events-none">
    <!-- Top Left: Hearts -->
    <div class="hud-pill px-3 py-2 rounded-2xl flex items-center gap-1.5 pointer-events-auto" id="hearts-container" title="Lives remaining">
      <!-- Populated dynamically -->
    </div>

    <!-- Top Right: Multiplier, Score & Controls -->
    <div class="flex flex-col items-end gap-2 pointer-events-auto">
      <div class="flex items-center gap-2">
        <!-- Multiplier Badge -->
        <div id="multiplier-badge" class="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-amber-100 shadow-lg flex items-center justify-center font-game font-bold text-slate-900 text-base sm:text-lg">
          x1
        </div>
        <!-- Score Counter -->
        <div class="hud-pill px-4 py-2 rounded-2xl flex items-center gap-2">
          <span class="font-game font-bold text-white text-base sm:text-lg tracking-wide" id="score-display">0</span>
          <span class="text-xs font-semibold text-cyan-300 uppercase tracking-wider">Pts</span>
        </div>
      </div>

      <!-- Action Icon Buttons (Pause, Restart, Sound) -->
      <div class="flex items-center gap-2">
        <button id="btn-sound" onclick="toggleSound()" class="w-10 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 border-2 border-sky-200 text-white flex items-center justify-center btn-3d" title="Toggle Sound">
          <!-- Sound On SVG -->
          <svg id="icon-sound-on" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"/>
          </svg>
          <!-- Sound Off SVG -->
          <svg id="icon-sound-off" class="w-5 h-5 hidden" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"/>
          </svg>
        </button>
        <button id="btn-pause" onclick="togglePause()" class="w-10 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 border-2 border-sky-200 text-white flex items-center justify-center btn-3d" title="Pause Game">
          <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <rect x="6" y="5" width="4" height="14" rx="1.5"/>
            <rect x="14" y="5" width="4" height="14" rx="1.5"/>
          </svg>
        </button>
      </div>
    </div>
  </div>

  <div id="question-reading-timer" class="question-reading-timer hidden" role="timer" aria-live="off" aria-label="Time to read the question">
    <div class="question-reading-timer-copy">
      <span>TIME TO READ</span>
      <strong><span id="question-reading-seconds">10</span><small>s</small></strong>
    </div>
    <div class="question-reading-track" aria-hidden="true">
      <span id="question-reading-progress" class="question-reading-progress"></span>
    </div>
  </div>

  <!-- Mobile Quick-Tap Controls (Bottom corners for optional thumb tapping alongside swipe) -->
  <div id="mobile-controls" class="fixed bottom-4 left-4 right-4 z-10 flex justify-between items-end pointer-events-none sm:hidden">
    <div class="flex gap-2 pointer-events-auto">
      <button onpointerdown="handleAction('left')" class="w-13 h-13 p-3.5 rounded-2xl hud-pill text-white active:scale-90 transition">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
      </button>
      <button onpointerdown="handleAction('right')" class="w-13 h-13 p-3.5 rounded-2xl hud-pill text-white active:scale-90 transition">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div class="flex gap-2 pointer-events-auto">
      <button onpointerdown="handleAction('down')" class="w-13 h-13 p-3.5 rounded-2xl hud-pill text-white active:scale-90 transition">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
      </button>
      <button onpointerdown="handleAction('up')" class="w-13 h-13 p-3.5 rounded-2xl hud-pill text-white active:scale-90 transition">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
      </button>
    </div>
  </div>

  <!-- START SCREEN MODAL -->
  <div id="start-modal" class="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="start-title">
    <div class="start-panel animate-pop">
      <section class="start-intro">
        <a href="/dashboard" class="start-back-link">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M19 12H5m7 7-7-7 7-7"/>
          </svg>
          <span>Back to overview</span>
        </a>
        <img id="start-mascot" src="${drHootImage}" alt="Dr. Hoot, the pharmacy owl mascot" />

        <h1 id="start-title">Rx Runner</h1>
        <p>Help Dr. Hoot dash through the sunny campus park. Dodge giant capsules and books, collect stars, and steer through the right answer gate.</p>

        <div class="start-controls" aria-label="Movement controls">
          <h2>Controls</h2>
          <div class="start-control-row"><kbd>← / → &nbsp; A / D</kbd><span>Move between lanes</span></div>
          <div class="start-control-row"><kbd>↑ &nbsp; W &nbsp; Space</kbd><span>Jump</span></div>
          <div class="start-control-row"><kbd>↓ &nbsp; S</kbd><span>Slide</span></div>
        </div>
      </section>

      <section class="start-setup" aria-labelledby="start-setup-title">
        <h2 id="start-setup-title">Set up your run</h2>
        <label id="start-subject-picker">
          Study subject
          <select id="start-subject-select" aria-label="Choose a study subject"></select>
        </label>

        <p id="start-empty-hint" class="start-empty-hint" role="status" aria-live="polite"></p>

        <div class="start-pace">
          <span class="start-pace-label">Pace</span>
          <div class="start-pace-options" role="group" aria-label="Run pace">
            <button onclick="setDifficulty('relaxed')" id="diff-relaxed" class="diff-btn" aria-pressed="false">Study Pace</button>
            <button onclick="setDifficulty('normal')" id="diff-normal" class="diff-btn" aria-pressed="true">Standard</button>
            <button onclick="setDifficulty('fast')" id="diff-fast" class="diff-btn" aria-pressed="false">Stat!</button>
          </div>
        </div>

        <section id="runner-upload-section" class="start-upload" aria-labelledby="runner-upload-title">
          <h3 id="runner-upload-title">Generate questions from a document</h3>
          <p class="start-upload-copy">Choose a subject and upload your notes or reviewer. AI will create five multiple-choice questions for your run.</p>
          <label for="runner-upload-subject">
            Subject for new questions
            <select id="runner-upload-subject"></select>
          </label>
          <label for="runner-upload-file">
            Choose a document
            <input id="runner-upload-file" type="file" accept=".pdf,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,image/jpeg,image/png,image/webp,image/heic,image/heif" aria-describedby="runner-upload-hint" />
          </label>
          <p id="runner-upload-hint" class="start-upload-hint">PDF, DOCX, PPT/PPTX, or image · 10 MB maximum</p>
          <button id="runner-upload-submit" type="button" disabled>Generate 5 questions</button>
          <p id="runner-upload-status" class="start-upload-status" role="status" aria-live="polite" aria-atomic="true"></p>
        </section>

        <button onclick="startGame()" type="button">Start run</button>

        <button onclick="openDeckModal()" type="button">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/>
          </svg>
          <span id="deck-count-label">Customize Study Deck (16 Questions)</span>
        </button>
      </section>
    </div>
  </div>

  <!-- PAUSE MODAL -->
  <div id="pause-modal" class="fixed inset-0 z-30 hidden flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm">
    <div class="bg-white rounded-3xl max-w-md w-full p-6 text-center animate-pop">
      <h2 class="pause-title font-game font-bold">Study Break</h2>
      <p class="pause-copy">Game paused. Ready to keep running?</p>
      <div class="pause-actions flex flex-col">
        <button onclick="togglePause()" class="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-game font-bold text-lg btn-3d">
          RESUME RUN
        </button>
        <button onclick="openDeckModal()" class="w-full py-2.5 rounded-2xl bg-sky-100 text-sky-800 font-semibold text-sm border border-sky-200">
          Edit Study Questions
        </button>
        <button onclick="resetToMenu()" class="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-sm">
          Quit to Menu
        </button>
      </div>
    </div>
  </div>

  <!-- GAME OVER / STUDY SUMMARY MODAL -->
  <div id="gameover-modal" class="fixed inset-0 z-30 hidden flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
    <div class="gameover-card animate-pop">
      <section class="gameover-summary" aria-labelledby="gameover-title">
        <div class="gameover-heading">
          <span class="gameover-medal" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M8 5h8v4a4 4 0 0 1-8 0V5Z" />
              <path d="M8 7H5a3 3 0 0 0 3 3m8-3h3a3 3 0 0 1-3 3" />
              <path d="M12 13v4m-4 3h8m-7-3h6" />
            </svg>
          </span>
          <h2 id="gameover-title" class="gameover-title">Run complete</h2>
        </div>

        <div class="gameover-stats" role="group" aria-label="Run results">
          <div class="gameover-stat">
            <span class="gameover-stat-label">Score</span>
            <strong id="stat-score" class="gameover-stat-value">0</strong>
          </div>
          <div class="gameover-stat">
            <span class="gameover-stat-label">Accuracy</span>
            <strong id="stat-accuracy" class="gameover-stat-value">0%</strong>
          </div>
          <div class="gameover-stat">
            <span class="gameover-stat-label">Correct answers</span>
            <strong id="stat-questions" class="gameover-stat-value">0 of 0</strong>
          </div>
          <div class="gameover-stat">
            <span class="gameover-stat-label">Best streak</span>
            <strong id="stat-streak" class="gameover-stat-value">0</strong>
          </div>
        </div>

        <div class="gameover-actions">
          <button onclick="resetToMenu()" class="gameover-action-secondary">
            Back to menu
          </button>
          <button onclick="startGame()" class="gameover-action-primary">
            Run again
          </button>
        </div>
      </section>

      <section id="missed-review-section" class="gameover-review hidden" aria-labelledby="missed-review-title">
        <h3 id="missed-review-title">Questions to revisit</h3>
        <div id="missed-list" class="scrollable-area">
          <!-- Populated dynamically -->
        </div>
        <button id="missed-review-button" type="button" class="gameover-review-button" onclick="reviewMissedQuestions()">Study all questions</button>
      </section>
    </div>
  </div>

  <!-- CUSTOM STUDY DECK EDITOR MODAL -->
  <div id="deck-modal" class="fixed inset-0 z-40 hidden flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
    <div class="deck-modal-card animate-pop">
      <header class="deck-modal-header">
        <div class="deck-modal-heading">
          <h3 id="deck-modal-title">Manage game questions</h3>
          <p>Choose a subject and deck, or add your own questions.</p>
        </div>
        <button onclick="closeDeckModal()" aria-label="Close question editor" class="deck-modal-close">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6 6 18"/>
          </svg>
        </button>
      </header>

      <div class="deck-modal-source">
        <label class="deck-field">
          Subject
          <select id="study-subject-select"></select>
        </label>
        <label class="deck-field">
          Deck
          <select id="study-deck-select"></select>
        </label>
      </div>
      <p id="study-source-status" class="deck-modal-status" role="status" aria-live="polite"></p>
      <p id="study-source-error" class="hidden deck-modal-error" role="alert"></p>

      <section class="deck-modal-add" aria-labelledby="deck-add-title">
        <div class="deck-modal-add-header">
          <h4 id="deck-add-title">Add a question</h4>
          <p>Write a question and three answer choices.</p>
        </div>

        <label class="deck-field">
          Question
          <input id="new-q-text" type="text" aria-required="true" placeholder="e.g., Mechanism of action of Metformin?" />
        </label>

        <div class="deck-modal-options">
          <label class="deck-field deck-field-correct">
            Correct answer
            <input id="new-q-correct" type="text" aria-required="true" />
          </label>
          <label class="deck-field">
            Distractor 1
            <input id="new-q-wrong1" type="text" aria-required="true" />
          </label>
          <label class="deck-field">
            Distractor 2
            <input id="new-q-wrong2" type="text" aria-required="true" />
          </label>
        </div>

        <div class="deck-modal-pearl-row">
          <label class="deck-field">
            Explanation or clinical pearl <span class="deck-field-optional">(optional)</span>
            <input id="new-q-pearl" type="text" placeholder="Add a brief explanation" />
          </label>
          <button onclick="addCustomQuestion()" class="deck-add-question">Add question</button>
        </div>
      </section>

      <div class="deck-modal-list-header">
        <span id="deck-modal-count">Active questions (16)</span>
        <button id="reset-current-deck" onclick="resetDefaultDeck()">Reset default pharmacy deck</button>
      </div>
      <div id="deck-list" class="scrollable-area" role="region" aria-label="Questions in selected deck" tabindex="0">
        <!-- Populated dynamically -->
      </div>

      <div class="deck-modal-footer">
        <button onclick="closeDeckModal()" class="deck-modal-done">Done</button>
      </div>
    </div>
  </div>`;

const HANDLERS = ['deleteQuestion', 'addCustomQuestion', 'closeDeckModal', 'generateRunnerQuestions', 'handleAction', 'openDeckModal', 'resetDefaultDeck', 'resetToMenu', 'reviewMissedQuestions', 'setDifficulty', 'startGame', 'togglePause', 'toggleSound'];

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).THREE) return resolve();
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve());
      return;
    }
    const el = document.createElement("script");
    el.src = src;
    el.onload = () => resolve();
    el.onerror = reject;
    document.head.appendChild(el);
  });
}

type Controller = { stopped: boolean; listen: (t: string, fn: any, o?: any) => void; cleanup: () => void };

function initGame(
  THREE: any,
  ctl: Controller,
  studySubjects: RunnerSubject[] = [],
  studyLoadError = "",
  runnerProfile: { id: string; track: "board" | "course"; board_program: string } | null = null,
) {
    const runnerProgram = getProgram(runnerProfile?.board_program);

    /**
     * =========================================================================
     * 1. PHARMACY QUESTION BANK & DECK MANAGEMENT
     * =========================================================================
     */
    const DEFAULT_PHARMACY_QUESTIONS = [
      {
        q: "Which receptor does Albuterol primarily target?",
        options: ["Beta-2", "Alpha-1", "Muscarinic"],
        answer: 0,
        pearl: "Albuterol is a short-acting Beta-2 adrenergic agonist (SABA) causing bronchodilation."
      },
      {
        q: "What is the specific antidote for Acetaminophen overdose?",
        options: ["N-Acetylcysteine", "Naloxone", "Flumazenil"],
        answer: 0,
        pearl: "N-Acetylcysteine (NAC) replenishes hepatic glutathione to detoxify NAPQI."
      },
      {
        q: "Which drug class does Lisinopril belong to?",
        options: ["ACE Inhibitor", "ARB", "Beta Blocker"],
        answer: 0,
        pearl: "Lisinopril inhibits Angiotensin-Converting Enzyme; watch for dry cough & hyperkalemia."
      },
      {
        q: "Warfarin inhibits synthesis of clotting factors dependent on:",
        options: ["Vitamin K", "Vitamin B12", "Calcium"],
        answer: 0,
        pearl: "Warfarin inhibits VKORC1, reducing active Vitamin K for Factors II, VII, IX, and X."
      },
      {
        q: "First-line emergency treatment for acute anaphylaxis?",
        options: ["IM Epinephrine", "IV Diphenhydramine", "Oral Prednisone"],
        answer: 0,
        pearl: "Intramuscular Epinephrine (anterolateral thigh) reverses airway edema & hypotension."
      },
      {
        q: "Which statin can be taken at any time of day due to long half-life?",
        options: ["Atorvastatin", "Simvastatin", "Lovastatin"],
        answer: 0,
        pearl: "Atorvastatin and Rosuvastatin have long half-lives; shorter-acting statins are dosed in the evening."
      },
      {
        q: "What electrolyte abnormality is a classic side effect of Furosemide?",
        options: ["Hypokalemia", "Hyperkalemia", "Hypermagnesemia"],
        answer: 0,
        pearl: "Loop diuretics inhibit Na+/K+/2Cl- cotransporters in the Loop of Henle, wasting K+."
      },
      {
        q: "Which antibiotic carries a black box warning for tendon rupture?",
        options: ["Ciprofloxacin", "Amoxicillin", "Azithromycin"],
        answer: 0,
        pearl: "Fluoroquinolones (e.g., Ciprofloxacin, Levofloxacin) carry risks of tendinitis and tendon rupture."
      },
      {
        q: "Metformin is contraindicated in severe renal impairment due to risk of:",
        options: ["Lactic Acidosis", "Hypoglycemia", "Pancreatitis"],
        answer: 0,
        pearl: "Metformin is renally cleared; eGFR < 30 mL/min/1.73m² is a contraindication."
      },
      {
        q: "Which medication reverses opioid-induced respiratory depression?",
        options: ["Naloxone", "Protamine", "Atropine"],
        answer: 0,
        pearl: "Naloxone is a competitive mu-opioid receptor antagonist."
      },
      {
        q: "Omeprazole reduces gastric acid secretion by inhibiting:",
        options: ["H+/K+ ATPase", "H2 Receptors", "M3 Receptors"],
        answer: 0,
        pearl: "Proton pump inhibitors (PPIs) irreversibly block the gastric parietal cell H+/K+ ATPase."
      },
      {
        q: "Which insulin has NO pronounced peak and lasts ~24 hours?",
        options: ["Insulin Glargine", "Insulin Lispro", "Regular Insulin"],
        answer: 0,
        pearl: "Insulin Glargine (Lantus) is a long-acting basal insulin analog with a flat profile."
      },
      {
        q: "Target INR therapeutic range for most patients on Warfarin (e.g., AFib)?",
        options: ["2.0 – 3.0", "1.0 – 1.5", "4.0 – 5.0"],
        answer: 0,
        pearl: "Standard target INR is 2.0–3.0 (mechanical mitral valves typically require 2.5–3.5)."
      },
      {
        q: "Which antiplatelet agent irreversibly inhibits COX-1?",
        options: ["Aspirin", "Clopidogrel", "Ticagrelor"],
        answer: 0,
        pearl: "Aspirin acetylates platelet COX-1, blocking Thromboxane A2 synthesis for the platelet's lifespan."
      },
      {
        q: "Digoxin toxicity risk increases significantly in the presence of:",
        options: ["Hypokalemia", "Hypernatremia", "Hyperglycemia"],
        answer: 0,
        pearl: "Low serum K+ allows Digoxin to bind more avidly to Na+/K+-ATPase, precipitating toxicity."
      },
      {
        q: "Which medication is used to reverse Unfractionated Heparin?",
        options: ["Protamine Sulfate", "Vitamin K", "Idarucizumab"],
        answer: 0,
        pearl: "Positively charged Protamine binds negatively charged Heparin to form an inactive complex."
      }
    ];

    const DEFAULT_SOURCE = "__rx_runner_builtin__";
    const ALL_SUBJECT_QUESTIONS = "__all__";
    let selectedStudySubject = DEFAULT_SOURCE;
    let selectedStudyDeck = ALL_SUBJECT_QUESTIONS;
    let runnerUploadBusy = false;
    let activeDeckStorageKey = "rx_runner_deck";
    let questionDeck = JSON.parse(localStorage.getItem(activeDeckStorageKey) || 'null') || [...DEFAULT_PHARMACY_QUESTIONS];

    function sourceQuestions(subjectName = selectedStudySubject, deckId = selectedStudyDeck) {
      if (subjectName === DEFAULT_SOURCE) return DEFAULT_PHARMACY_QUESTIONS;
      const subject = studySubjects.find((entry) => entry.name === subjectName);
      if (!subject) return DEFAULT_PHARMACY_QUESTIONS;
      return deckId === ALL_SUBJECT_QUESTIONS
        ? subject.questions
        : subject.decks.find((deck) => deck.id === deckId)?.questions || subject.questions;
    }

    function sourceStorageKey(subjectName, deckId) {
      return subjectName === DEFAULT_SOURCE
        ? "rx_runner_deck"
        : `rx_runner_deck_${encodeURIComponent(subjectName)}_${encodeURIComponent(deckId)}`;
    }

    function escapeHTML(value) {
      return String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]);
    }

    function saveDeck() {
      localStorage.setItem(activeDeckStorageKey, JSON.stringify(questionDeck));
      updateDeckLabels();
    }

    function updateDeckLabels() {
      const count = questionDeck.length;
      const lbl = document.getElementById('deck-count-label');
      const modalLbl = document.getElementById('deck-modal-count');
      const resetLabel = document.getElementById('reset-current-deck');
      const sourceStatus = document.getElementById('study-source-status');
      const startButton = document.querySelector('#start-modal button[onclick="startGame()"]');
      const emptyHint = document.getElementById('start-empty-hint');
      if (lbl) lbl.textContent = `Customize Study Deck (${count} Questions)`;
      if (modalLbl) modalLbl.textContent = `Active questions (${count})`;
      if (resetLabel) resetLabel.textContent = selectedStudySubject === DEFAULT_SOURCE ? "Reset default pharmacy deck" : "Reset selected deck";
      if (startButton) startButton.disabled = count === 0;
      if (emptyHint) {
        emptyHint.textContent = count === 0
          ? "This subject has no questions yet. Generate some from a document or choose another subject."
          : "";
      }
      if (sourceStatus) {
        const subject = studySubjects.find((entry) => entry.name === selectedStudySubject);
        const deck = subject?.decks.find((entry) => entry.id === selectedStudyDeck);
        sourceStatus.textContent = subject
          ? `${deck?.title || `${subject.name} · all decks`} · ${count} questions`
          : `Rx Runner Pharmacy set · ${count} questions`;
      }
    }

    /**
     * =========================================================================
     * 2. WEB AUDIO SYNTHESIZER (ZERO EXTERNAL SOUND FILES REQUIRED)
     * =========================================================================
     */
    const AudioEngine = {
      ctx: null,
      muted: false,
      init() {
        if (!this.ctx) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (AudioContext) this.ctx = new AudioContext();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
      },
      playTone(freq, type, duration, gainVal = 0.15, slideFreq = null, delay = 0) {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideFreq) {
          osc.frequency.exponentialRampToValueAtTime(slideFreq, now + duration);
        }
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
      },
      swipe() {
        this.playTone(280, 'sine', 0.11, 0.12, 460);
      },
      jump() {
        this.playTone(240, 'triangle', 0.22, 0.16, 580);
      },
      duck() {
        this.playTone(340, 'sine', 0.18, 0.14, 150);
      },
      star() {
        this.playTone(880, 'sine', 0.12, 0.14, 1175);
      },
      correct() {
        // Cheerful 3-note arpeggio
        this.playTone(523.25, 'triangle', 0.15, 0.18, null, 0);
        this.playTone(659.25, 'triangle', 0.15, 0.18, null, 0.08);
        this.playTone(783.99, 'triangle', 0.28, 0.22, 1046.5, 0.16);
      },
      wrong() {
        // Low buzz thud
        this.playTone(170, 'sawtooth', 0.25, 0.18, 95, 0);
        this.playTone(130, 'sawtooth', 0.3, 0.18, 75, 0.12);
      }
    };

    function toggleSound() {
      AudioEngine.muted = !AudioEngine.muted;
      document.getElementById('icon-sound-on').classList.toggle('hidden', AudioEngine.muted);
      document.getElementById('icon-sound-off').classList.toggle('hidden', !AudioEngine.muted);
    }

    /**
     * =========================================================================
     * 3. THREE.JS 3D SCENE & PHARMACY ENVIRONMENT SETUP
     * =========================================================================
     */
    const canvas = document.getElementById('game-canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7dd3fc);
    scene.fog = new THREE.Fog(0xbae6fd, 46, 125);

    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 160);
    camera.position.set(0, 5.4, 9.2);
    camera.lookAt(0, 1.8, -10);

    // Lighting — Bright, warm outdoor sunshine & lush grass bounce light
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x4d7c0f, 1.0);
    hemiLight.position.set(0, 35, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
    dirLight.position.set(16, 28, 16);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 85;
    const d = 22;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    scene.add(dirLight);

    // Glowing Sun & Soft Drifting Clouds in the Sky
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    sunDisc.position.set(26, 30, -95);
    scene.add(sunDisc);

    const skyClouds = [];
    function createCloud(x, y, z, scale = 1) {
      const cloudGroup = new THREE.Group();
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        emissive: 0xe0f2fe,
        emissiveIntensity: 0.25
      });
      const puffs = [
        [0, 0, 0, 2.2],
        [-1.8, -0.3, 0.2, 1.6],
        [1.9, -0.25, -0.1, 1.75],
        [-0.7, 0.7, -0.2, 1.5],
        [0.9, 0.65, 0.2, 1.55]
      ];
      puffs.forEach(([px, py, pz, r]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
        puff.position.set(px, py, pz);
        cloudGroup.add(puff);
      });
      cloudGroup.position.set(x, y, z);
      cloudGroup.scale.setScalar(scale);
      scene.add(cloudGroup);
      skyClouds.push(cloudGroup);
    }

    createCloud(-24, 21, -55, 1.2);
    createCloud(22, 24, -70, 1.4);
    createCloud(-12, 26, -90, 1.1);
    createCloud(34, 19, -45, 0.95);
    createCloud(-36, 18, -80, 1.3);

    // Track Constants
    const LANE_WIDTH = 2.6;
    const LANES = [-LANE_WIDTH, 0, LANE_WIDTH];

    // Build 3-Lane Outdoor Paved Campus Pathway + Expansive Lush Green Park Lawns
    const trackGroup = new THREE.Group();
    scene.add(trackGroup);

    // Vast Lush Green Grass Ground Plane
    const grassGeo = new THREE.PlaneGeometry(240, 200);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0x65a30d,
      roughness: 0.88
    });
    const grassGround = new THREE.Mesh(grassGeo, grassMat);
    grassGround.rotation.x = -Math.PI / 2;
    grassGround.position.set(0, -0.02, -65);
    grassGround.receiveShadow = true;
    trackGroup.add(grassGround);

    // Clean Stone / Paved Campus Pathway
    const floorGeo = new THREE.PlaneGeometry(9.2, 180);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.65,
      metalness: 0.02
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -60;
    floor.receiveShadow = true;
    trackGroup.add(floor);
    const tileC = document.createElement('canvas'); tileC.width = tileC.height = 128;
    const tctx = tileC.getContext('2d');
    tctx.fillStyle = '#f1f5f9'; tctx.fillRect(0, 0, 128, 128);
    tctx.strokeStyle = '#cbd5e1'; tctx.lineWidth = 6; tctx.strokeRect(0, 0, 128, 128);
    tctx.fillStyle = 'rgba(148,163,184,0.12)'; tctx.fillRect(10, 10, 52, 52); tctx.fillRect(66, 66, 52, 52);
    const tileTex = new THREE.CanvasTexture(tileC);
    tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.anisotropy = 8;
    tileTex.repeat.set(4, 78);
    floorMat.map = tileTex; floorMat.needsUpdate = true;

    // Pathway Stone Curbs & Subtle Lane Divider Lines
    const stripePositions = [-4.65, -1.3, 1.3, 4.65];
    stripePositions.forEach((xPos, idx) => {
      const isOuter = idx === 0 || idx === 3;
      if (isOuter) {
        const curbGeo = new THREE.BoxGeometry(0.45, 0.22, 180);
        const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(xPos, 0.1, -60);
        curb.receiveShadow = true;
        trackGroup.add(curb);
      } else {
        const stripeGeo = new THREE.PlaneGeometry(0.14, 180);
        const stripeMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(xPos, 0.02, -60);
        trackGroup.add(stripe);
      }
    });

    // Helper Builders for Whimsical Outdoor Park & Giant Pharmacy Landmarks
    function buildParkTree(scale = 1) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.48, 2.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
      );
      trunk.position.y = 1.3;
      trunk.castShadow = true;
      tree.add(trunk);

      const foliageColors = [0x22c55e, 0x16a34a, 0x4ade80];
      const fMat = new THREE.MeshStandardMaterial({
        color: foliageColors[Math.floor(Math.random() * foliageColors.length)],
        roughness: 0.75
      });

      const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.75, 14, 12), fMat);
      crown1.position.set(0, 3.3, 0);
      crown1.castShadow = true;

      const crown2 = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), fMat);
      crown2.position.set(0.95, 2.75, 0.5);

      const crown3 = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 10), fMat);
      crown3.position.set(-0.9, 2.85, -0.4);

      const crown4 = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 10), fMat);
      crown4.position.set(0, 4.45, 0);

      tree.add(crown1, crown2, crown3, crown4);
      tree.scale.setScalar(scale);
      return tree;
    }

    function buildGiantSideCapsule(colorA, colorB) {
      const cap = new THREE.Group();
      const matA = new THREE.MeshStandardMaterial({ color: colorA, roughness: 0.25 });
      const matB = new THREE.MeshStandardMaterial({ color: colorB, roughness: 0.25 });

      const cyl1 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.8, 18), matA);
      cyl1.position.y = 0.9;
      const dome1 = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 14), matA);
      dome1.position.y = 1.8;

      const cyl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.8, 18), matB);
      cyl2.position.y = -0.9;
      const dome2 = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 14), matB);
      dome2.position.y = -1.8;

      cap.add(cyl1, dome1, cyl2, dome2);
      cap.castShadow = true;
      return cap;
    }

    function buildGiantTextbookMonument() {
      const monument = new THREE.Group();
      const colors = [0xef4444, 0x0284c7, 0x10b981, 0xf59e0b];
      const pageMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.6 });

      for (let i = 0; i < 3; i++) {
        const bookGroup = new THREE.Group();
        const coverMat = new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.45 });
        const cover = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 2.5), coverMat);
        const pages = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.56, 2.35), pageMat);
        pages.position.x = 0.12;
        bookGroup.add(cover, pages);
        bookGroup.position.set((Math.random() - 0.5) * 0.4, 0.36 + i * 0.74, 0);
        bookGroup.rotation.y = (Math.random() - 0.5) * 0.35;
        monument.add(bookGroup);
      }

      // Open textbook resting on top
      const openGroup = new THREE.Group();
      const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.1), pageMat);
      leftLeaf.position.set(-0.72, 0.15, 0);
      leftLeaf.rotation.z = 0.22;
      const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.1), pageMat);
      rightLeaf.position.set(0.72, 0.15, 0);
      rightLeaf.rotation.z = -0.22;
      openGroup.add(leftLeaf, rightLeaf);
      openGroup.position.set(0, 2.3, 0);
      monument.add(openGroup);

      return monument;
    }

    function buildGiantMortarPestle() {
      const group = new THREE.Group();
      const bowlMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 0.9, 1.65, 18), bowlMat);
      bowl.position.y = 0.825;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 10, 22), bowlMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.65;

      const pestle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.5, 12), bowlMat);
      pestle.position.set(0.35, 1.85, 0);
      pestle.rotation.z = -0.45;

      group.add(bowl, rim, pestle);
      return group;
    }

    // Outdoor Park Scenery & Giant Pharmacy Landmarks Along Both Sides
    const sceneryItems = [];
    function createOutdoorCluster(sideSign, zPos, index) {
      const group = new THREE.Group();
      const baseX = sideSign * 7.6;

      // 1. Lush Park Tree
      const tree = buildParkTree(0.95 + (index % 3) * 0.18);
      tree.position.set(baseX + sideSign * (1.2 + (index % 2) * 1.8), 0, -1.2);
      group.add(tree);

      // 2. Flower Bushes / Shrubs near pathway edge
      const bushColors = [0x16a34a, 0x22c55e];
      const flowerColors = [0xf43f5e, 0xfacc15, 0xa855f7, 0x38bdf8];
      const bush = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 10, 8),
        new THREE.MeshStandardMaterial({ color: bushColors[index % 2], roughness: 0.8 })
      );
      bush.scale.set(1.3, 0.85, 1.1);
      bush.position.set(sideSign * 5.8, 0.55, 1.5);
      group.add(bush);

      for (let f = 0; f < 4; f++) {
        const flower = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 8, 8),
          new THREE.MeshBasicMaterial({ color: flowerColors[(index + f) % flowerColors.length] })
        );
        flower.position.set(
          sideSign * 5.8 + (Math.random() - 0.5) * 1.1,
          1.15,
          1.5 + (Math.random() - 0.5) * 0.9
        );
        group.add(flower);
      }

      // 3. Alternating Giant Outdoor Pharmacy/Study Sculptures!
      const landmarkType = index % 4;
      if (landmarkType === 0) {
        // Giant Tilted Two-Tone Capsule Planted in the Lawn
        const palette = [
          [0xf43f5e, 0x38bdf8],
          [0x10b981, 0xfbbf24],
          [0x8b5cf6, 0xf472b6]
        ][index % 3];
        const giantCap = buildGiantSideCapsule(palette[0], palette[1]);
        giantCap.position.set(sideSign * 7.4, 1.85, 1.8);
        giantCap.rotation.set(0.25, sideSign * 0.4, sideSign * -0.42);
        group.add(giantCap);
      } else if (landmarkType === 1) {
        // Towering Giant Pharmacology Textbook Stack
        const giantBooks = buildGiantTextbookMonument();
        giantBooks.position.set(sideSign * 7.8, 0, 1.6);
        giantBooks.rotation.y = sideSign * -0.35;
        group.add(giantBooks);
      } else if (landmarkType === 2) {
        // Giant Mortar & Pestle Garden Sculpture + Oversized Tablet Pill
        const mortar = buildGiantMortarPestle();
        mortar.position.set(sideSign * 7.5, 0, 1.5);
        group.add(mortar);
      } else {
        // Second Background Tree + Giant Round Scored Tablet Leaning on Grass
        const backTree = buildParkTree(1.25);
        backTree.position.set(sideSign * 13.5, 0, 1.2);
        group.add(backTree);

        const tablet = new THREE.Mesh(
          new THREE.CylinderGeometry(1.4, 1.4, 0.55, 24),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3 })
        );
        tablet.position.set(sideSign * 7.0, 1.25, 1.6);
        tablet.rotation.set(Math.PI / 2 - 0.25, 0, sideSign * 0.3);
        group.add(tablet);
      }

      // Rolling Green Hills in the Far Background
      if (index % 2 === 0) {
        const hill = new THREE.Mesh(
          new THREE.SphereGeometry(7.5, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 })
        );
        hill.scale.set(1.6, 0.55, 1.4);
        hill.position.set(sideSign * 22, 0.5, 0);
        group.add(hill);
      }

      group.position.set(0, 0, zPos);
      scene.add(group);
      sceneryItems.push(group);
    }

    let clusterIdx = 0;
    for (let z = 10; z > -122; z -= 11) {
      createOutdoorCluster(-1, z, clusterIdx);
      createOutdoorCluster(1, z - 5.5, clusterIdx + 1);
      clusterIdx += 2;
    }

    /**
     * =========================================================================
     * 4. BUILD 3D BACK-VIEW OWL PHARMACIST MASCOT ("LILO")
     * =========================================================================
     */
    const mascot = new THREE.Group();
    scene.add(mascot);

    const mascotBodyGroup = new THREE.Group();
    mascot.add(mascotBodyGroup);

    // Materials matching Dr. Hoot's mascot reference
    const matBrown = new THREE.MeshStandardMaterial({ color: 0x9c6239, roughness: 0.75 });
    const matDarkBrown = new THREE.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.8 });
    const matCream = new THREE.MeshStandardMaterial({ color: 0xf6e3ba, roughness: 0.75 });
    const matLabCoat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const matBlack = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 });
    const matOrange = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });
    const matClipboard = new THREE.MeshStandardMaterial({ color: 0xc2854d, roughness: 0.6 });
    const matPaper = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const matMetal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.25 });

    // 1. White Lab Coat Torso
    const coatGeo = new THREE.CylinderGeometry(0.56, 0.74, 1.15, 18);
    const coat = new THREE.Mesh(coatGeo, matLabCoat);
    coat.position.y = 0.92;
    coat.castShadow = true;
    mascotBodyGroup.add(coat);

    // Center Back Seam on Lab Coat
    const seamGeo = new THREE.BoxGeometry(0.03, 1.1, 0.04);
    const seamMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
    const seam = new THREE.Mesh(seamGeo, seamMat);
    seam.position.set(0, 0.9, 0.65);
    mascotBodyGroup.add(seam);

    // 2. Owl Head (Back View)
    const headGeo = new THREE.SphereGeometry(0.84, 24, 20);
    headGeo.scale(1.12, 0.94, 0.96);
    const head = new THREE.Mesh(headGeo, matBrown);
    head.position.y = 2.02;
    head.castShadow = true;
    mascotBodyGroup.add(head);

    // Cream Chevron Feather Pattern on Back of Head (matches back-view render!)
    const chevronGeo = new THREE.TorusGeometry(0.55, 0.14, 10, 20, Math.PI * 0.85);
    const chevron = new THREE.Mesh(chevronGeo, matCream);
    chevron.position.set(0, 2.08, 0.55);
    chevron.rotation.set(0.35, 0, Math.PI * 1.07);
    mascotBodyGroup.add(chevron);

    // Ear Tufts (Left & Right)
    const earGeo = new THREE.ConeGeometry(0.24, 0.55, 8);
    const leftEar = new THREE.Mesh(earGeo, matDarkBrown);
    leftEar.position.set(-0.68, 2.68, 0.05);
    leftEar.rotation.z = 0.48;
    mascotBodyGroup.add(leftEar);

    const rightEar = new THREE.Mesh(earGeo, matDarkBrown);
    rightEar.position.set(0.68, 2.68, 0.05);
    rightEar.rotation.z = -0.48;
    mascotBodyGroup.add(rightEar);

    // Top Head Feather Tuft
    const topTuft = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 7), matBrown);
    topTuft.position.set(0.05, 2.82, 0);
    topTuft.rotation.z = -0.25;
    mascotBodyGroup.add(topTuft);

    // Glasses Temple Arms Wrapping Around Side of Head
    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 0.65);
    const leftArm = new THREE.Mesh(armGeo, matBlack);
    leftArm.position.set(-0.91, 2.04, -0.15);
    leftArm.rotation.y = -0.18;
    mascotBodyGroup.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, matBlack);
    rightArm.position.set(0.91, 2.04, -0.15);
    rightArm.rotation.y = 0.18;
    mascotBodyGroup.add(rightArm);

    // 3. Stethoscope Collar Around Back of Neck
    const stethGeo = new THREE.TorusGeometry(0.54, 0.065, 10, 24);
    const steth = new THREE.Mesh(stethGeo, matBlack);
    steth.rotation.x = Math.PI / 2 + 0.12;
    steth.position.set(0, 1.46, 0.05);
    mascotBodyGroup.add(steth);

    // 4. Left & Right Lab Coat Sleeves + Owl Wings
    const leftWingGroup = new THREE.Group();
    leftWingGroup.position.set(-0.66, 1.28, 0);
    const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.68, 12), matLabCoat);
    leftSleeve.position.y = -0.26;
    leftSleeve.rotation.z = 0.35;
    leftWingGroup.add(leftSleeve);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), matBrown);
    leftHand.position.set(-0.14, -0.6, 0);
    leftWingGroup.add(leftHand);

    // Brown Clipboard Held in Left Wing (matching mockup!)
    const boardGroup = new THREE.Group();
    const boardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.54), matClipboard);
    boardGroup.add(boardMesh);
    const paperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.6, 0.44), matPaper);
    paperMesh.position.set(-0.01, 0.02, 0);
    boardGroup.add(paperMesh);
    const clipMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.22), matMetal);
    clipMesh.position.set(-0.01, 0.34, 0);
    boardGroup.add(clipMesh);
    boardGroup.position.set(-0.24, -0.45, -0.15);
    boardGroup.rotation.set(0.1, 0.25, 0.25);
    leftWingGroup.add(boardGroup);
    mascotBodyGroup.add(leftWingGroup);

    const rightWingGroup = new THREE.Group();
    rightWingGroup.position.set(0.66, 1.28, 0);
    const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.68, 12), matLabCoat);
    rightSleeve.position.y = -0.26;
    rightSleeve.rotation.z = -0.35;
    rightWingGroup.add(rightSleeve);
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), matBrown);
    rightHand.position.set(0.14, -0.6, 0);
    rightWingGroup.add(rightHand);
    mascotBodyGroup.add(rightWingGroup);

    // 5. Owl Tail Feathers
    const tailGeo = new THREE.ConeGeometry(0.32, 0.5, 8);
    const tail = new THREE.Mesh(tailGeo, matDarkBrown);
    tail.position.set(0, 0.46, 0.55);
    tail.rotation.x = 2.3;
    mascotBodyGroup.add(tail);

    // 6. Orange Feet (Animated Running Cycle)
    const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.46), matOrange);
    leftFoot.position.set(-0.3, 0.1, 0);
    leftFoot.castShadow = true;
    mascot.add(leftFoot);

    const rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.46), matOrange);
    rightFoot.position.set(0.3, 0.1, 0);
    rightFoot.castShadow = true;
    mascot.add(rightFoot);

    mascotBodyGroup.visible = false;
    leftFoot.visible = false;
    rightFoot.visible = false;

    const runnerAvatar = document.getElementById('runner-owl-overlay');
    const runnerPosition = runnerAvatar?.querySelector('.runner-position');
    if (!runnerAvatar || !runnerPosition) throw new Error('Rx Runner mascot SVG is missing.');
    const runnerProjection = {
      anchor: new THREE.Vector3(),
      left: new THREE.Vector3(),
      right: new THREE.Vector3(),
    };

    /**
     * =========================================================================
     * 5. OBSTACLES, COLLECTIBLE STARS & PHARMACY QUIZ GATES
     * =========================================================================
     */
    const activeObjects = []; // { mesh, type, lane, z, heightType, passed, data }
    const particles = [];

    function createPillObstacle(laneIdx, zPos) {
      const group = new THREE.Group();
      const capColors = [
        [0xef4444, 0x38bdf8],
        [0x10b981, 0xfbbf24],
        [0x8b5cf6, 0xf472b6]
      ];
      const pair = capColors[Math.floor(Math.random() * capColors.length)];

      // Giant Two-Tone Capsule (Jumpable low obstacle)
      const capGroup = new THREE.Group();
      const half1 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.75, 16),
        new THREE.MeshStandardMaterial({ color: pair[0], roughness: 0.25 })
      );
      half1.position.y = 0.375;
      const dome1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 16, 12),
        new THREE.MeshStandardMaterial({ color: pair[0], roughness: 0.25 })
      );
      dome1.position.y = 0.75;

      const half2 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.75, 16),
        new THREE.MeshStandardMaterial({ color: pair[1], roughness: 0.25 })
      );
      half2.position.y = -0.375;
      const dome2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 16, 12),
        new THREE.MeshStandardMaterial({ color: pair[1], roughness: 0.25 })
      );
      dome2.position.y = -0.75;

      capGroup.add(half1, dome1, half2, dome2);
      capGroup.rotation.z = Math.PI / 2;
      capGroup.rotation.y = (Math.random() - 0.5) * 0.4;
      capGroup.position.y = 0.46;
      capGroup.castShadow = true;
      group.add(capGroup);

      group.position.set(LANES[laneIdx], 0, zPos);
      scene.add(group);
      activeObjects.push({
        mesh: group,
        type: 'obstacle_low',
        lane: laneIdx,
        z: zPos,
        passed: false
      });
    }

    function createBookStackObstacle(laneIdx, zPos) {
      const group = new THREE.Group();
      const bookColors = [0xdc2626, 0x0284c7, 0x059669];
      for (let i = 0; i < 3; i++) {
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.32, 1.25),
          new THREE.MeshStandardMaterial({ color: bookColors[i], roughness: 0.5 })
        );
        book.position.set((Math.random() - 0.5) * 0.15, 0.16 + i * 0.33, 0);
        book.rotation.y = (Math.random() - 0.5) * 0.2;
        book.castShadow = true;
        group.add(book);
      }
      group.position.set(LANES[laneIdx], 0, zPos);
      scene.add(group);
      activeObjects.push({
        mesh: group,
        type: 'obstacle_low',
        lane: laneIdx,
        z: zPos,
        passed: false
      });
    }

    function createHighScannerObstacle(laneIdx, zPos) {
      // Overhead Floating Giant Capsule Barrier — Duck/Slide under or switch lanes!
      const group = new THREE.Group();
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
      const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.75, 10), pillarMat);
      leftPost.position.set(-1.08, 1.375, 0);
      const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.75, 10), pillarMat);
      rightPost.position.set(1.08, 1.375, 0);

      // Suspended Giant Warning Capsule Beam (leaves 1.25m gap underneath for sliding/ducking)
      const beamCap = buildGiantSideCapsule(0xf43f5e, 0xfbbf24);
      beamCap.scale.set(0.38, 0.48, 0.38);
      beamCap.rotation.z = Math.PI / 2;
      beamCap.position.set(0, 2.18, 0);
      group.add(leftPost, rightPost, beamCap);

      group.position.set(LANES[laneIdx], 0, zPos);
      scene.add(group);
      activeObjects.push({
        mesh: group,
        type: 'obstacle_high',
        lane: laneIdx,
        z: zPos,
        passed: false
      });
    }

    function createStarCollectible(laneIdx, zPos, yHeight = 0.95) {
      const group = new THREE.Group();
      const starGeo = new THREE.OctahedronGeometry(0.42, 0);
      const starMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xca8a04,
        emissiveIntensity: 0.35,
        metalness: 0.4,
        roughness: 0.2
      });
      const star = new THREE.Mesh(starGeo, starMat);
      star.scale.set(1, 1, 0.45);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.035, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55 })
      );
      group.add(halo);
      group.add(star);

      group.position.set(LANES[laneIdx], yHeight, zPos);
      scene.add(group);
      activeObjects.push({
        mesh: group,
        type: 'star',
        lane: laneIdx,
        z: zPos,
        passed: false
      });
    }

    // Helper: Render Crisp Canvas Texture for Overhead Quiz Board & Lane Gate Signs
    function makeQuestionTexture(questionText) {
      const c = document.createElement('canvas');
      c.width = 1024 * QUESTION_TEXTURE_SCALE;
      c.height = 360 * QUESTION_TEXTURE_SCALE;
      const ctx = c.getContext('2d');
      ctx.scale(QUESTION_TEXTURE_SCALE, QUESTION_TEXTURE_SCALE);

      // Deep Navy Digital Display Background
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(12, 12, 1000, 336, 36);
      ctx.fill();

      // Glowing Cyan Border
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      // Header Tag
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 26px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PHARMACY CHECKPOINT', 512, 62);

      // Word-Wrapped Question Text
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px Fredoka, Inter, sans-serif';
      const words = questionText.split(' ');
      const lines = [];
      let current = '';
      for (const w of words) {
        const test = current ? current + ' ' + w : w;
        if (ctx.measureText(test).width > 900) {
          lines.push(current);
          current = w;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);

      const lineHeight = 64;
      const startY = 185 - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 512, startY + idx * lineHeight);
      });

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return tex;
    }

    function makeAnswerGateTexture(optionText) {
      const c = document.createElement('canvas');
      c.width = 512 * QUESTION_TEXTURE_SCALE;
      c.height = 200 * QUESTION_TEXTURE_SCALE;
      const ctx = c.getContext('2d');
      ctx.scale(QUESTION_TEXTURE_SCALE, QUESTION_TEXTURE_SCALE);

      // Pill-shaped Slate Gate Sign
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(10, 10, 492, 180, 30);
      ctx.fill();

      ctx.lineWidth = 8;
      ctx.strokeStyle = '#7dd3fc';
      ctx.stroke();

      // Dynamic font sizing for long drug names
      let fontSize = 68;
      if (optionText.length > 14) fontSize = 56;
      if (optionText.length > 20) fontSize = 44;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${fontSize}px Fredoka, Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Wrap if needed
      if (ctx.measureText(optionText).width > 450 && optionText.includes(' ')) {
        const parts = optionText.split(' ');
        const mid = Math.ceil(parts.length / 2);
        const lineHeight = fontSize * 1.1;
        ctx.fillText(parts.slice(0, mid).join(' '), 256, 100 - lineHeight / 2);
        ctx.fillText(parts.slice(mid).join(' '), 256, 100 + lineHeight / 2);
      } else {
        ctx.fillText(optionText, 256, 102);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return tex;
    }

    function spawnQuizGate(zPos) {
      if (questionDeck.length === 0) return;

      // Pick next question without repeating immediately
      const qObj = questionDeck[gameState.questionCursor % questionDeck.length];
      gameState.questionCursor++;

      // Shuffle the 3 options into lanes 0, 1, 2
      const indices = [0, 1, 2];
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      const correctLane = indices.indexOf(qObj.answer);

      const gateGroup = new THREE.Group();

      // Natural Timber Park Archway Support Pillars
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
      [-4.1, -1.3, 1.3, 4.1].forEach(px => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 10), frameMat);
        post.position.set(px, 2.3, 0);
        post.castShadow = true;
        gateGroup.add(post);
      });

      // Overhead Main Question Billboard
      const qTex = makeQuestionTexture(qObj.q);
      const gateTextures = [qTex];
      const qBoard = new THREE.Mesh(
        new THREE.BoxGeometry(8.4, 2.75, 0.25),
        new THREE.MeshBasicMaterial({ map: qTex })
      );
      qBoard.position.set(0, 5.15, 0);
      gateGroup.add(qBoard);

      // 3 Individual Lane Answer Headers + Translucent Energy Curtains
      const laneMeshes = [];
      for (let lane = 0; lane < 3; lane++) {
        const optText = qObj.options[indices[lane]];
        const optTex = makeAnswerGateTexture(optText);
        gateTextures.push(optTex);
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(2.35, 0.92, 0.22),
          new THREE.MeshBasicMaterial({ map: optTex })
        );
        sign.position.set(LANES[lane], 3.15, 0);
        gateGroup.add(sign);

        // Glowing portal curtain in each lane
        const curtain = new THREE.Mesh(
          new THREE.PlaneGeometry(2.2, 2.6),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide
          })
        );
        curtain.position.set(LANES[lane], 1.35, 0);
        gateGroup.add(curtain);
        laneMeshes.push(curtain);
      }

      gateGroup.position.set(0, 0, zPos);
      scene.add(gateGroup);

      activeObjects.push({
        mesh: gateGroup,
        type: 'quiz_gate',
        z: zPos,
        passed: false,
        correctLane,
        questionData: qObj,
        shuffledOptions: indices.map(i => qObj.options[i]),
        laneMeshes,
        textures: gateTextures,
      });
    }

    function spawnBurstParticles(x, y, z, colorHex) {
      const geo = new THREE.SphereGeometry(0.14, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      for (let i = 0; i < 18; i++) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        scene.add(mesh);
        particles.push({
          mesh,
          vx: (Math.random() - 0.5) * 9,
          vy: Math.random() * 7 + 2,
          vz: (Math.random() - 0.5) * 9,
          life: 0.75
        });
      }
    }

    /**
     * =========================================================================
     * 6. GAME STATE, CONTROLS & CORE LOOP
     * =========================================================================
     */
    const gameState = {
      status: 'menu', // 'menu' | 'playing' | 'paused' | 'gameover'
      difficulty: 'normal',
      baseSpeed: 19,
      currentSpeed: 19,
      score: 0,
      lives: 5,
      maxLives: 5,
      multiplier: 1,
      streak: 0,
      bestStreak: 0,
      questionsAnswered: 0,
      questionsCorrect: 0,
      missedQuestions: [],
      questionCursor: 0,
      questionTimer: 0,
      displayedQuestionSeconds: 0,

      // Mascot physics state
      currentLane: 1, // 0 = left, 1 = center, 2 = right
      targetX: 0,
      y: 0,
      vy: 0,
      isJumping: false,
      duckTimer: 0,
      dodgeDirection: '',
      dodgeTimer: 0,
      runCycle: 0,
      invulnTimer: 0,
      shakeTimer: 0,

      // Spawner timers
      nextWaveZ: -28,
      wavesSinceQuiz: 0
    };

    function setDifficulty(level) {
      gameState.difficulty = level;
      document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.id === `diff-${level}`));
      });
    }

    function updateHUD() {
      // Render 5 Hearts
      const heartsEl = document.getElementById('hearts-container');
      let html = '';
      for (let i = 0; i < gameState.maxLives; i++) {
        const filled = i < gameState.lives;
        html += `<svg class="w-5 h-5 sm:w-6 sm:h-6 ${filled ? 'text-rose-500 scale-100' : 'text-slate-600 scale-90'} transition-all" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
        </svg>`;
      }
      heartsEl.innerHTML = html;

      document.getElementById('score-display').textContent = Math.floor(gameState.score);
      document.getElementById('multiplier-badge').textContent = `x${gameState.multiplier}`;
    }

    function updateQuestionTimer(seconds) {
      const timer = document.getElementById('question-reading-timer');
      const remaining = Math.max(0, Math.ceil(seconds));
      timer.classList.toggle('hidden', remaining === 0);
      if (remaining === 0) return;

      document.getElementById('question-reading-seconds').textContent = String(remaining);
      document.getElementById('question-reading-progress').style.width =
        `${Math.max(0, Math.min(1, seconds / QUESTION_READING_SECONDS)) * 100}%`;
      timer.setAttribute('aria-label', `${remaining} seconds to read the question`);
    }

    let feedbackTimeout = null;
    function showFeedback(title, subtitle, variant = 'success') {
      const banner = document.getElementById('feedback-banner');
      const card = document.getElementById('feedback-card');
      const titleEl = document.getElementById('feedback-title');
      const subEl = document.getElementById('feedback-sub');

      titleEl.textContent = title;
      subEl.textContent = subtitle || '';
      subEl.classList.toggle('hidden', !subtitle);

      if (variant === 'success') {
        card.className = 'px-5 py-3 rounded-2xl border-2 border-emerald-200 bg-emerald-600/95 text-white shadow-xl backdrop-blur-md animate-pop';
      } else {
        card.className = 'px-5 py-3 rounded-2xl border-2 border-rose-200 bg-rose-600/95 text-white shadow-xl backdrop-blur-md animate-pop';
      }

      banner.classList.remove('hidden');
      clearTimeout(feedbackTimeout);
      feedbackTimeout = setTimeout(() => {
        banner.classList.add('hidden');
      }, 3200);
    }

    function clearWorldObjects() {
      for (const obj of activeObjects) {
        scene.remove(obj.mesh);
        if (obj.type === 'quiz_gate') obj.textures.forEach(texture => texture.dispose());
      }
      activeObjects.length = 0;

      for (const p of particles) {
        scene.remove(p.mesh);
      }
      particles.length = 0;
    }

    function startGame() {
      if (!questionDeck.length) {
        showFeedback('No questions in this subject', 'Generate questions from a document or choose another subject.', 'error');
        return;
      }
      AudioEngine.init();
      clearWorldObjects();

      // Shuffle question order each run
      questionDeck.sort(() => Math.random() - 0.5);

      const speedMap = { relaxed: 15, normal: 19.5, fast: 24.5 };
      gameState.baseSpeed = speedMap[gameState.difficulty] || 19.5;
      gameState.currentSpeed = gameState.baseSpeed;
      gameState.status = 'playing';
      gameState.score = 0;
      gameState.lives = 5;
      gameState.multiplier = 1;
      gameState.streak = 0;
      gameState.bestStreak = 0;
      gameState.questionsAnswered = 0;
      gameState.questionsCorrect = 0;
      gameState.missedQuestions = [];
      gameState.questionCursor = 0;
      gameState.questionTimer = 0;
      gameState.displayedQuestionSeconds = 0;
      updateQuestionTimer(0);

      gameState.currentLane = 1;
      gameState.targetX = LANES[1];
      gameState.y = 0;
      gameState.vy = 0;
      gameState.isJumping = false;
      gameState.duckTimer = 0;
      gameState.dodgeDirection = '';
      gameState.dodgeTimer = 0;
      gameState.invulnTimer = 0;
      gameState.wavesSinceQuiz = 0;

      mascot.position.set(0, 0, 0);
      mascotBodyGroup.scale.set(1, 1, 1);
      mascotBodyGroup.visible = false;
      runnerPosition.style.opacity = '1';

      // Pre-populate initial waves & first quiz gate
      let spawnZ = -26;
      for (let i = 0; i < 3; i++) {
        spawnObstacleWave(spawnZ);
        spawnZ -= 18;
      }
      spawnQuizGate(spawnZ - 8);

      updateHUD();
      document.getElementById('start-modal').classList.add('hidden');
      document.getElementById('pause-modal').classList.add('hidden');
      document.getElementById('gameover-modal').classList.add('hidden');
    }

    function togglePause() {
      if (gameState.status === 'playing') {
        gameState.status = 'paused';
        document.getElementById('pause-modal').classList.remove('hidden');
      } else if (gameState.status === 'paused') {
        gameState.status = 'playing';
        document.getElementById('pause-modal').classList.add('hidden');
      }
    }

    function resetToMenu() {
      gameState.status = 'menu';
      gameState.questionTimer = 0;
      updateQuestionTimer(0);
      clearWorldObjects();
      document.getElementById('pause-modal').classList.add('hidden');
      document.getElementById('gameover-modal').classList.add('hidden');
      document.getElementById('start-modal').classList.remove('hidden');
    }

    function triggerGameOver() {
      gameState.status = 'gameover';
      gameState.questionTimer = 0;
      updateQuestionTimer(0);
      document.getElementById('stat-score').textContent = Math.floor(gameState.score);
      const acc = gameState.questionsAnswered > 0
        ? Math.round((gameState.questionsCorrect / gameState.questionsAnswered) * 100)
        : 100;
      document.getElementById('stat-accuracy').textContent = `${acc}%`;
      document.getElementById('stat-questions').textContent = `${gameState.questionsCorrect} of ${gameState.questionsAnswered}`;
      document.getElementById('stat-streak').textContent = gameState.bestStreak;

      const gameoverCard = document.querySelector('#gameover-modal > .gameover-card');
      const missedSection = document.getElementById('missed-review-section');
      const missedList = document.getElementById('missed-list');
      if (gameState.missedQuestions.length > 0) {
        gameoverCard.classList.add('has-review');
        missedSection.classList.remove('hidden');
        missedList.innerHTML = gameState.missedQuestions.map(item => `
          <div class="bg-rose-50 border border-rose-200 rounded-xl p-2.5">
            <div class="font-bold text-slate-800">${escapeHTML(item.q)}</div>
          </div>
        `).join('');
        const missedCount = gameState.missedQuestions.length;
        document.getElementById('missed-review-button').textContent = missedCount === 1
          ? 'Study 1 missed question'
          : `Study all ${missedCount} missed questions`;
      } else {
        gameoverCard.classList.remove('has-review');
        missedSection.classList.add('hidden');
      }

      document.getElementById('gameover-modal').classList.remove('hidden');
    }

    function reviewMissedQuestions() {
      if (gameState.missedQuestions.length === 0) return;
      window.dispatchEvent(new CustomEvent(RX_RUNNER_REVIEW_EVENT, { detail: gameState.missedQuestions }));
    }

    function spawnObstacleWave(zPos) {
      // Choose 1 or 2 lanes to block, leaving at least 1 open or jumpable/duckable lane
      const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
      const obsLane = lanes[0];
      const starLane = lanes[1];

      const r = Math.random();
      if (r < 0.45) {
        createPillObstacle(obsLane, zPos);
      } else if (r < 0.8) {
        createBookStackObstacle(obsLane, zPos);
      } else {
        createHighScannerObstacle(obsLane, zPos);
      }

      // Place a trail of 3 golden stars in an adjacent open lane
      for (let s = 0; s < 3; s++) {
        createStarCollectible(starLane, zPos - s * 2.6, 0.95);
      }
    }

    function handleDamage(reasonTitle, reasonSub) {
      if (gameState.invulnTimer > 0) return;
      AudioEngine.wrong();
      gameState.lives = Math.max(0, gameState.lives - 1);
      gameState.streak = 0;
      gameState.multiplier = 1;
      gameState.invulnTimer = 1.2;
      gameState.shakeTimer = 0.35;
      spawnBurstParticles(mascot.position.x, 1.2, 0, 0xf43f5e);
      showFeedback(reasonTitle, reasonSub, 'error');
      updateHUD();

      if (gameState.lives <= 0) {
        setTimeout(triggerGameOver, 550);
      }
    }

    /**
     * =========================================================================
     * 7. INPUT HANDLING (KEYBOARD + TOUCH SWIPE)
     * =========================================================================
     */
    function handleAction(action) {
      if (gameState.status !== 'playing') return;

      if (action === 'left' && gameState.currentLane > 0) {
        gameState.currentLane--;
        gameState.targetX = LANES[gameState.currentLane];
        gameState.dodgeDirection = 'left';
        gameState.dodgeTimer = 0.32;
        AudioEngine.swipe();
      } else if (action === 'right' && gameState.currentLane < 2) {
        gameState.currentLane++;
        gameState.targetX = LANES[gameState.currentLane];
        gameState.dodgeDirection = 'right';
        gameState.dodgeTimer = 0.32;
        AudioEngine.swipe();
      } else if (action === 'up' && !gameState.isJumping) {
        gameState.isJumping = true;
        gameState.vy = 14.5;
        gameState.duckTimer = 0;
        AudioEngine.jump();
      } else if (action === 'down') {
        gameState.duckTimer = 0.65;
        if (gameState.isJumping) {
          gameState.vy = -18; // Fast-fall slam into slide
        }
        AudioEngine.duck();
      }
    }

    ctl.listen('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') handleAction('left');
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') handleAction('right');
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') handleAction('up');
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') handleAction('down');
      else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (gameState.status === 'playing' || gameState.status === 'paused') togglePause();
      }
    });

    // Touch & Pointer Swipe Detection
    let touchStartX = 0;
    let touchStartY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      touchStartX = e.clientX;
      touchStartY = e.clientY;
    });
    canvas.addEventListener('pointerup', (e) => {
      const dx = e.clientX - touchStartX;
      const dy = e.clientY - touchStartY;
      if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        handleAction(dx < 0 ? 'left' : 'right');
      } else {
        handleAction(dy < 0 ? 'up' : 'down');
      }
    });

    /**
     * =========================================================================
     * 8. CUSTOM STUDY DECK EDITOR MODAL LOGIC
     * =========================================================================
     */
    function updateStudyDeckOptions(subjectName, selectedDeckId = ALL_SUBJECT_QUESTIONS) {
      const deckSelect = document.getElementById('study-deck-select');
      const subject = studySubjects.find((entry) => entry.name === subjectName);
      deckSelect.replaceChildren();
      deckSelect.add(new Option(subject ? `All ${subject.name} questions` : 'Not needed for the default set', ALL_SUBJECT_QUESTIONS));
      subject?.decks.forEach((deck) => deckSelect.add(new Option(deck.title, deck.id)));
      deckSelect.value = subject?.decks.some((deck) => deck.id === selectedDeckId) ? selectedDeckId : ALL_SUBJECT_QUESTIONS;
      deckSelect.disabled = gameState.status !== 'menu' && gameState.status !== 'gameover' || !subject?.decks.length;
    }

    function applyStudySource(subjectName, deckId = ALL_SUBJECT_QUESTIONS) {
      if (gameState.status !== 'menu' && gameState.status !== 'gameover') return;
      const subject = studySubjects.find((entry) => entry.name === subjectName);
      selectedStudySubject = subject ? subject.name : DEFAULT_SOURCE;
      selectedStudyDeck = subject && subject.decks.some((deck) => deck.id === deckId) ? deckId : ALL_SUBJECT_QUESTIONS;
      activeDeckStorageKey = sourceStorageKey(selectedStudySubject, selectedStudyDeck);
      const savedDeck = JSON.parse(localStorage.getItem(activeDeckStorageKey) || 'null');
      questionDeck = Array.isArray(savedDeck) && savedDeck.length
        ? savedDeck
        : [...sourceQuestions(selectedStudySubject, selectedStudyDeck)];
      localStorage.setItem('rx_runner_subject', selectedStudySubject);
      localStorage.setItem('rx_runner_material', selectedStudyDeck);
      const subjectSelect = document.getElementById('study-subject-select');
      const startSubjectSelect = document.getElementById('start-subject-select');
      if (subjectSelect) subjectSelect.value = selectedStudySubject;
      if (startSubjectSelect) startSubjectSelect.value = selectedStudySubject;
      updateStudyDeckOptions(selectedStudySubject, selectedStudyDeck);
      updateDeckLabels();
      renderDeckList();
    }

    function setupStudySourceControls() {
      const subjectSelect = document.getElementById('study-subject-select');
      const startSubjectSelect = document.getElementById('start-subject-select');
      const deckSelect = document.getElementById('study-deck-select');
      const error = document.getElementById('study-source-error');
      subjectSelect.replaceChildren();
      startSubjectSelect.replaceChildren();
      const subjectOptions = [
        new Option('Rx Runner Pharmacy set', DEFAULT_SOURCE),
        ...studySubjects.map((subject) => new Option(subject.name, subject.name)),
      ];
      subjectOptions.forEach((option) => {
        subjectSelect.add(option.cloneNode(true));
        startSubjectSelect.add(option);
      });
      if (studyLoadError) {
        error.textContent = `Your saved study subjects and questions could not be loaded: ${studyLoadError}. The built-in Pharmacy set is still available.`;
        error.classList.remove('hidden');
      } else {
        error.classList.add('hidden');
      }

      const savedSubject = localStorage.getItem('rx_runner_subject');
      const selectedSubject = studySubjects.some((subject) => subject.name === savedSubject) ? savedSubject : DEFAULT_SOURCE;
      const savedDeck = localStorage.getItem('rx_runner_material') || ALL_SUBJECT_QUESTIONS;
      subjectSelect.value = selectedSubject;
      updateStudyDeckOptions(selectedSubject, savedDeck);
      deckSelect.onchange = () => applyStudySource(subjectSelect.value, deckSelect.value);
      subjectSelect.onchange = () => {
        updateStudyDeckOptions(subjectSelect.value);
        applyStudySource(subjectSelect.value, ALL_SUBJECT_QUESTIONS);
      };
      startSubjectSelect.onchange = () => applyStudySource(startSubjectSelect.value, ALL_SUBJECT_QUESTIONS);
      applyStudySource(selectedSubject, deckSelect.value);
    }

    function setRunnerUploadStatus(message, state = "info") {
      const status = document.getElementById('runner-upload-status');
      if (!status) return;
      status.textContent = message;
      status.dataset.state = state;
      status.setAttribute('role', state === "error" ? "alert" : "status");
      status.setAttribute('aria-live', state === "error" ? "assertive" : "polite");
    }

    function setupRunnerUploadControls() {
      const section = document.getElementById('runner-upload-section');
      const subjectSelect = document.getElementById('runner-upload-subject');
      const fileInput = document.getElementById('runner-upload-file');
      const uploadButton = document.getElementById('runner-upload-submit');
      if (!section || !subjectSelect || !fileInput || !uploadButton) return;
      if (!runnerProfile) {
        section.classList.add('hidden');
        return;
      }

      subjectSelect.replaceChildren(...studySubjects.map((subject) => new Option(subject.name, subject.name)));
      const preferredSubject = selectedStudySubject !== DEFAULT_SOURCE
        && studySubjects.some((subject) => subject.name === selectedStudySubject)
        ? selectedStudySubject
        : studySubjects[0]?.name;
      if (preferredSubject) subjectSelect.value = preferredSubject;

      let uploadFileValid = false;
      const refreshUploadButton = () => {
        const file = fileInput.files?.[0];
        uploadButton.disabled = runnerUploadBusy || !file || !uploadFileValid || !aiConfigured();
      };
      const validateSelectedFile = () => {
        const file = fileInput.files?.[0];
        uploadFileValid = false;
        if (!file) {
          setRunnerUploadStatus(aiConfigured()
            ? "Choose a document to generate five questions."
            : "AI question generation is not configured. Ask your administrator to enable it.");
        } else {
          try {
            assertReviewFile(file);
            uploadFileValid = true;
            setRunnerUploadStatus(`${file.name} is ready. Generate five questions when you are ready.`, "success");
          } catch (error) {
            setRunnerUploadStatus(error instanceof Error ? error.message : "This file cannot be used. Choose a supported document.", "error");
          }
        }
        refreshUploadButton();
      };
      fileInput.onchange = validateSelectedFile;
      uploadButton.onclick = generateRunnerQuestions;
      validateSelectedFile();
    }

    async function generateRunnerQuestions() {
      const subjectSelect = document.getElementById('runner-upload-subject');
      const fileInput = document.getElementById('runner-upload-file');
      const uploadButton = document.getElementById('runner-upload-submit');
      const file = fileInput?.files?.[0];
      if (!runnerProfile || !subjectSelect || !fileInput || !uploadButton) return;

      const subjectName = subjectSelect.value;
      const subject = studySubjects.find((entry) => entry.name === subjectName);
      if (!subject) {
        setRunnerUploadStatus("Choose a study subject before generating questions.", "error");
        return;
      }
      if (!file) {
        setRunnerUploadStatus("Choose a document before generating questions.", "error");
        return;
      }
      if (!aiConfigured()) {
        setRunnerUploadStatus("AI question generation is not configured. Ask your administrator to enable it.", "error");
        return;
      }

      let storagePath = "";
      let materialId = "";
      let questionsSaved = false;
      runnerUploadBusy = true;
      fileInput.disabled = true;
      uploadButton.disabled = true;
      setRunnerUploadStatus("Uploading your document…");
      try {
        assertReviewFile(file);
        storagePath = await uploadReviewFile(runnerProfile.id, file);
        setRunnerUploadStatus("Reading the text in your document…");
        const extractedText = await extractTextFromFile({ storagePath, mimeType: file.type });
        if (!extractedText.trim()) throw new Error("No readable text was found. Try a clearer or more complete document.");
        setRunnerUploadStatus("Generating five multiple-choice questions…");
        const source = { documentText: extractedText };
        const [title, items] = await Promise.all([
          generateMaterialTitle(source),
          generatePracticeItemsFromFile({
            ...source,
            subject: subjectName,
            program: runnerProgram.key,
            track: runnerProfile.track,
            type: "mcq",
            count: 5,
          }),
        ]);
        if (!items.length) throw new Error("No questions could be generated from this document. Try a clearer or more complete file.");

        let subjectFolderId: string | null = null;
        if (runnerProfile.track === "course") {
          const { error: folderUpsertError } = await supabase.from("user_subjects").upsert(
            { user_id: runnerProfile.id, name: subjectName, study_track: runnerProfile.track },
            { onConflict: "user_id,name,study_track", ignoreDuplicates: true },
          );
          if (folderUpsertError) throw folderUpsertError;
          const { data: folder, error: folderError } = await supabase
            .from("user_subjects")
            .select("id")
            .eq("user_id", runnerProfile.id)
            .eq("name", subjectName)
            .eq("study_track", runnerProfile.track)
            .single();
          if (folderError) throw folderError;
          subjectFolderId = folder.id;
        }

        const { data: material, error: materialError } = await supabase.from("review_materials").insert({
          user_id: runnerProfile.id,
          title,
          board_program: runnerProgram.key,
          subject: subjectName,
          study_track: runnerProfile.track || "board",
          subject_folder_id: subjectFolderId,
          source_filename: file.name,
          file_uri: storagePath,
          mime_type: file.type,
          file_size: file.size,
          extracted_text: extractedText,
        }).select("id").single();
        if (materialError) throw materialError;
        materialId = material.id;

        const practiceRows = items.map((item) => ({
          user_id: runnerProfile.id,
          material_id: materialId,
          board_program: runnerProgram.key,
          subject: subjectName,
          study_track: runnerProfile.track || "board",
          type: "mcq",
          question: item.question,
          answer: item.answer,
          rationale: item.rationale,
          source_citations: item.source_citations || [],
        }));
        const { data: savedItems, error: practiceItemsError } = await supabase
          .from("practice_items")
          .insert(practiceRows)
          .select("id");
        if (practiceItemsError) throw practiceItemsError;
        questionsSaved = true;

        const runnerQuestions: RunnerQuestion[] = items.map((item, index) => {
          const question = item.question as { stem: string; options: string[] };
          const answer = item.answer as { correctIndex: number };
          const correctAnswer = question.options[answer.correctIndex];
          const distractors = question.options.filter((_, optionIndex) => optionIndex !== answer.correctIndex).slice(0, 2);
          return {
            q: question.stem,
            options: [correctAnswer, ...distractors],
            answer: 0,
            pearl: item.rationale || "",
            practiceItemId: savedItems?.[index]?.id,
            subject: subjectName,
            materialId,
          };
        });
        subject.questions.push(...runnerQuestions);
        subject.decks.unshift({ id: materialId, title, questions: runnerQuestions });
        localStorage.removeItem(sourceStorageKey(subjectName, ALL_SUBJECT_QUESTIONS));
        applyStudySource(subjectName, ALL_SUBJECT_QUESTIONS);
        fileInput.value = "";
        setRunnerUploadStatus(`Saved "${title}" and added ${runnerQuestions.length} questions to ${subjectName}. Your run is ready.`, "success");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Question generation failed. Please try again.";
        if (questionsSaved) {
          setRunnerUploadStatus(`Your questions were saved, but the setup could not refresh: ${message}`, "error");
          return;
        }

        const cleanupErrors: string[] = [];
        if (materialId) {
          try {
            const { error: deleteError } = await supabase
              .from("review_materials")
              .delete()
              .eq("id", materialId)
              .eq("user_id", runnerProfile.id);
            if (deleteError) cleanupErrors.push(`Saved reviewer cleanup failed: ${deleteError.message}`);
            else materialId = "";
          } catch (cleanupError) {
            cleanupErrors.push(`Saved reviewer cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : "unknown error"}`);
          }
        }
        if (storagePath && !materialId) {
          try {
            await removeReviewFile(storagePath);
          } catch (cleanupError) {
            cleanupErrors.push(`Uploaded file cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : "unknown error"}`);
          }
        }
        setRunnerUploadStatus([message, ...cleanupErrors].join(" "), "error");
      } finally {
        runnerUploadBusy = false;
        fileInput.disabled = false;
        uploadButton.disabled = !fileInput.files?.[0] || !aiConfigured();
      }
    }

    function updateStudySourceControls() {
      const disabled = gameState.status !== 'menu' && gameState.status !== 'gameover';
      document.getElementById('study-subject-select').disabled = disabled;
      document.getElementById('start-subject-select').disabled = disabled;
      updateStudyDeckOptions(selectedStudySubject, selectedStudyDeck);
    }

    function openDeckModal() {
      updateStudySourceControls();
      renderDeckList();
      document.getElementById('deck-modal').classList.remove('hidden');
    }

    function closeDeckModal() {
      document.getElementById('deck-modal').classList.add('hidden');
    }

    function renderDeckList() {
      updateDeckLabels();
      const listEl = document.getElementById('deck-list');
      listEl.innerHTML = questionDeck.length ? questionDeck.map((item, idx) => `
        <article class="deck-question">
          <div class="deck-question-copy">
            <div class="deck-question-title">${idx + 1}. ${escapeHTML(item.q)}</div>
            <div class="deck-question-meta">
              <span class="deck-answer-correct">Correct: ${escapeHTML(item.options[item.answer])}</span>
              <span class="deck-answer-other">Other options: ${item.options.filter((_, i) => i !== item.answer).map(escapeHTML).join(' · ')}</span>
            </div>
          </div>
          ${questionDeck.length > 1 ? `<button onclick="deleteQuestion(${idx})" aria-label="Delete question ${idx + 1}" class="deck-question-delete"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button>` : ''}
        </article>
      `).join('') : '<p class="deck-empty-state">No questions in this subject yet. Generate a set from a document or choose another subject.</p>';
    }

    function addCustomQuestion() {
      const q = document.getElementById('new-q-text').value.trim();
      const correct = document.getElementById('new-q-correct').value.trim();
      const w1 = document.getElementById('new-q-wrong1').value.trim();
      const w2 = document.getElementById('new-q-wrong2').value.trim();
      const pearl = document.getElementById('new-q-pearl').value.trim();

      if (!q || !correct || !w1 || !w2) {
        showFeedback('Complete required fields', 'Enter a question, its correct answer, and both distractors.', 'error');
        return;
      }

      questionDeck.unshift({
        q,
        options: [correct, w1, w2],
        answer: 0,
        pearl: pearl || `Correct answer: ${correct}`
      });
      saveDeck();
      renderDeckList();

      document.getElementById('new-q-text').value = '';
      document.getElementById('new-q-correct').value = '';
      document.getElementById('new-q-wrong1').value = '';
      document.getElementById('new-q-wrong2').value = '';
      document.getElementById('new-q-pearl').value = '';
    }

    function deleteQuestion(idx) {
      if (questionDeck.length <= 1) return;
      questionDeck.splice(idx, 1);
      saveDeck();
      renderDeckList();
    }

    function resetDefaultDeck() {
      questionDeck = [...sourceQuestions()];
      saveDeck();
      renderDeckList();
    }

    /**
     * =========================================================================
     * 9. MAIN ANIMATION & SIMULATION LOOP
     * =========================================================================
     */
    const clock = new THREE.Clock();
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---- 3D polish: speed lines, dust trail, contact shadow, dynamic camera ----
    const speedLines = [];
    const slGeo = new THREE.BoxGeometry(0.035, 0.035, 2.6);
    const slMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(slGeo, slMat);
      m.position.set((Math.random() - 0.5) * 20, 0.4 + Math.random() * 7, -Math.random() * 70 + 8);
      scene.add(m); speedLines.push(m);
    }
    const dust = [];
    const dustGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.6 });
    let dustTimer = 0;

    function postFrame(dt) {
      const playing = gameState.status === 'playing';
      const readingQuestion = gameState.questionTimer > 0;
      const spd = playing && !readingQuestion ? gameState.currentSpeed : 0;
      const visualSpeed = playing ? gameState.currentSpeed : 0;
      tileTex.offset.y += (spd * dt) / 2.31;
      const targetStreakOpacity = spd > 0
        ? Math.min(0.4, 0.12 + (spd - gameState.baseSpeed) * 0.04)
        : 0;
      slMat.opacity += (targetStreakOpacity - slMat.opacity) * Math.min(1, dt * 4);
      for (const m of speedLines) {
        m.position.z += spd * 1.5 * dt;
        if (m.position.z > 12) { m.position.z -= 80; m.position.x = (Math.random() - 0.5) * 20; m.position.y = 0.4 + Math.random() * 7; }
      }
      if (playing && !readingQuestion) {
        dustTimer -= dt;
        if (dustTimer <= 0 && !gameState.isJumping) {
          dustTimer = 0.07;
          const p = new THREE.Mesh(dustGeo, dustMat);
          p.position.set(mascot.position.x + (Math.random() - 0.5) * 0.5, 0.15, 0.5);
          scene.add(p); dust.push({ mesh: p, life: 0.5 });
        }
        const targetFov = 58 + Math.min(14, (visualSpeed - gameState.baseSpeed) * 1.6);
        if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
        camera.rotation.z += ((-(gameState.targetX - mascot.position.x) * 0.03) - camera.rotation.z) * Math.min(1, dt * 6);
      }
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i]; d.life -= dt;
        d.mesh.position.z += spd * dt; d.mesh.position.y += dt * 0.6;
        d.mesh.scale.setScalar(Math.max(0.01, d.life * 2));
        if (d.life <= 0) { scene.remove(d.mesh); dust.splice(i, 1); }
      }
    }

    function syncRunnerMascot(dt) {
      gameState.dodgeTimer = Math.max(0, gameState.dodgeTimer - dt);

      const motionState = gameState.status !== 'playing'
        ? ''
        : gameState.duckTimer > 0
          ? 'state-slide'
          : gameState.isJumping
            ? 'state-jump'
            : 'state-run';
      const motionStates = ['state-run', 'state-jump', 'state-slide'];
      if (runnerAvatar.dataset.motionState !== motionState) {
        runnerAvatar.classList.remove(...motionStates);
        if (motionState) runnerAvatar.classList.add(motionState);
        runnerAvatar.dataset.motionState = motionState;
      }
      runnerAvatar.classList.toggle('dodge-left', gameState.dodgeTimer > 0 && gameState.dodgeDirection === 'left');
      runnerAvatar.classList.toggle('dodge-right', gameState.dodgeTimer > 0 && gameState.dodgeDirection === 'right');

      camera.updateMatrixWorld();
      runnerProjection.anchor.set(mascot.position.x, mascot.position.y, mascot.position.z).project(camera);
      runnerProjection.left.set(mascot.position.x - 1.21, mascot.position.y, mascot.position.z).project(camera);
      runnerProjection.right.set(mascot.position.x + 1.21, mascot.position.y, mascot.position.z).project(camera);

      const x = (runnerProjection.anchor.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-runnerProjection.anchor.y * 0.5 + 0.5) * window.innerHeight;
      const projectedWidth = Math.abs(runnerProjection.right.x - runnerProjection.left.x) * window.innerWidth * 0.5;
      runnerPosition.style.left = `${x}px`;
      runnerPosition.style.top = `${y}px`;
      runnerPosition.style.width = `${Math.min(340, projectedWidth)}px`;
    }

    function animate() {
      if (ctl.stopped) return;
      requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);

      if (gameState.status === 'playing') {
        const questionGate = activeObjects.find(obj => obj.type === 'quiz_gate' && !obj.passed);
        if (questionGate && !questionGate.readingTimerStarted && questionGate.z >= QUESTION_READING_START_Z) {
          questionGate.readingTimerStarted = true;
          gameState.questionTimer = QUESTION_READING_SECONDS;
          gameState.displayedQuestionSeconds = QUESTION_READING_SECONDS;
          updateQuestionTimer(gameState.questionTimer);
        }
        const readingQuestion = gameState.questionTimer > 0;
        if (readingQuestion) {
          gameState.questionTimer = Math.max(0, gameState.questionTimer - dt);
          const displayedSeconds = Math.ceil(gameState.questionTimer);
          if (displayedSeconds !== gameState.displayedQuestionSeconds) {
            gameState.displayedQuestionSeconds = displayedSeconds;
            updateQuestionTimer(gameState.questionTimer);
          }
          if (gameState.questionTimer === 0) updateQuestionTimer(0);
        }

        // Gradually ramp speed slightly for excitement
        if (!readingQuestion) {
          gameState.currentSpeed = Math.min(gameState.baseSpeed + 8, gameState.currentSpeed + dt * 0.14);
        }
        const moveDist = readingQuestion ? 0 : gameState.currentSpeed * dt;

        // Scroll Outdoor Park Scenery & Drift Sky Clouds
        if (!readingQuestion) {
          for (const item of sceneryItems) {
            item.position.z += moveDist;
            if (item.position.z > 16) {
              item.position.z -= 132;
            }
          }
          for (const cloud of skyClouds) {
            cloud.position.x += dt * 0.45;
            if (cloud.position.x > 46) cloud.position.x = -46;
          }
        }

        // Smooth Horizontal Lane Interpolation + Banking Tilt
        const dx = gameState.targetX - mascot.position.x;
        mascot.position.x += dx * Math.min(1, dt * 15);

        // Vertical Jump Arc Physics
        if (gameState.isJumping) {
          gameState.y += gameState.vy * dt;
          gameState.vy -= 38 * dt; // Gravity
          if (gameState.y <= 0) {
            gameState.y = 0;
            gameState.vy = 0;
            gameState.isJumping = false;
          }
        }
        mascot.position.y = gameState.y;

        // Duck / Slide Squash Animation
        if (gameState.duckTimer > 0) {
          gameState.duckTimer -= dt;
          mascotBodyGroup.scale.set(1.16, 0.54, 1.16);
        } else {
          mascotBodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 16));
        }

        // Running Stride & Wing Bobbing
        const animationSpeed = readingQuestion
          ? (prefersReducedMotion ? 0.08 : 0.16)
          : 1;
        gameState.runCycle += dt * (gameState.currentSpeed * 0.85) * animationSpeed;
        if (!gameState.isJumping) {
          leftFoot.position.z = Math.sin(gameState.runCycle) * 0.34;
          leftFoot.position.y = 0.1 + Math.max(0, Math.cos(gameState.runCycle)) * 0.14;
          rightFoot.position.z = Math.sin(gameState.runCycle + Math.PI) * 0.34;
          rightFoot.position.y = 0.1 + Math.max(0, Math.cos(gameState.runCycle + Math.PI)) * 0.14;
          mascotBodyGroup.position.y = Math.abs(Math.sin(gameState.runCycle)) * 0.08;
        }
        rightWingGroup.rotation.x = Math.sin(gameState.runCycle) * 0.32;
        leftWingGroup.rotation.x = Math.sin(gameState.runCycle + Math.PI) * 0.18;

        // Invulnerability Blinking
        if (gameState.invulnTimer > 0) {
          gameState.invulnTimer -= dt;
          mascotBodyGroup.visible = false;
          if (prefersReducedMotion) {
            runnerPosition.style.opacity = '0.82';
          } else {
            const gracePulse = 0.48 + Math.sin(gameState.invulnTimer * 10) * 0.32;
            runnerPosition.style.opacity = String(Math.max(0.28, gracePulse));
          }
        } else {
          mascotBodyGroup.visible = false;
          runnerPosition.style.opacity = '1';
        }

        // Camera Shake on Hit
        if (gameState.shakeTimer > 0) {
          gameState.shakeTimer -= dt;
          camera.position.x = (Math.random() - 0.5) * 0.35;
          camera.position.y = 5.4 + (Math.random() - 0.5) * 0.25;
        } else {
          camera.position.x += (mascot.position.x * 0.35 - camera.position.x) * Math.min(1, dt * 6);
          camera.position.y += (5.4 - camera.position.y) * Math.min(1, dt * 6);
        }

        // Move & Check Collisions for Active Objects
        let furthestZ = 0;
        for (let i = activeObjects.length - 1; i >= 0; i--) {
          const obj = activeObjects[i];
          obj.z += moveDist;
          obj.mesh.position.z = obj.z;
          if (obj.z < furthestZ) furthestZ = obj.z;

          if (obj.type === 'star') {
            obj.mesh.rotation.y += dt * 3.2;
            if (obj.baseY === undefined) obj.baseY = obj.mesh.position.y;
            obj.mesh.position.y = obj.baseY + Math.sin(performance.now() * 0.006 + obj.z) * 0.14;
            // Star Collection Check
            if (!obj.passed && Math.abs(obj.z) < 1.1 && obj.lane === gameState.currentLane && gameState.y < 1.8) {
              obj.passed = true;
              obj.mesh.visible = false;
              gameState.score += 25 * gameState.multiplier;
              AudioEngine.star();
              spawnBurstParticles(LANES[obj.lane], 1.1, obj.z, 0xfacc15);
              updateHUD();
            }
          } else if (obj.type === 'obstacle_low') {
            // Must jump (y > 0.85) or be in another lane
            if (!obj.passed && Math.abs(obj.z) < 0.85 && obj.lane === gameState.currentLane) {
              if (gameState.y < 0.85) {
                obj.passed = true;
                handleDamage('Watch Your Step!', 'Jump (▲ / Swipe Up) over pills and books!');
              }
            }
          } else if (obj.type === 'obstacle_high') {
            // Must duck/slide (duckTimer > 0) or be in another lane
            if (!obj.passed && Math.abs(obj.z) < 0.85 && obj.lane === gameState.currentLane) {
              if (gameState.duckTimer <= 0) {
                obj.passed = true;
                handleDamage('Heads Up!', 'Duck (▼ / Swipe Down) under overhead capsules!');
              }
            }
          } else if (obj.type === 'quiz_gate') {
            // Player passes through the Quiz Gate plane at z ≈ 0
            if (!obj.passed && obj.z >= -0.3) {
              obj.passed = true;
              gameState.questionsAnswered++;
              const chosenLane = gameState.currentLane;

              if (chosenLane === obj.correctLane) {
                // Correct Answer!
                gameState.questionsCorrect++;
                gameState.streak++;
                gameState.bestStreak = Math.max(gameState.bestStreak, gameState.streak);
                gameState.multiplier = Math.min(5, 1 + Math.floor(gameState.streak / 2));
                const bonus = 250 * gameState.multiplier;
                gameState.score += bonus;

                obj.laneMeshes[chosenLane].material.color.setHex(0x10b981);
                obj.laneMeshes[chosenLane].material.opacity = 0.45;
                AudioEngine.correct();
                spawnBurstParticles(LANES[chosenLane], 1.6, 0, 0x10b981);
                showFeedback(`Correct! +${bonus} Pts`, obj.questionData.pearl, 'success');
                updateHUD();
              } else {
                // Wrong Answer
                obj.laneMeshes[chosenLane].material.color.setHex(0xf43f5e);
                obj.laneMeshes[chosenLane].material.opacity = 0.45;
                obj.laneMeshes[obj.correctLane].material.color.setHex(0x10b981);
                obj.laneMeshes[obj.correctLane].material.opacity = 0.45;

                gameState.missedQuestions.push(obj.questionData);
                const rightText = obj.shuffledOptions[obj.correctLane];
                handleDamage(`Incorrect — Correct: ${rightText}`, obj.questionData.pearl);
              }
            }
          }

          // Despawn objects well behind camera
          if (obj.z > 14) {
            scene.remove(obj.mesh);
            if (obj.type === 'quiz_gate') obj.textures.forEach(texture => texture.dispose());
            activeObjects.splice(i, 1);
          }
        }

        // Continuously Spawn New Obstacle Waves & Quiz Gates
        if (!readingQuestion && furthestZ > -78) {
          const spawnZ = furthestZ - 19;
          if (gameState.wavesSinceQuiz >= 3) {
            spawnQuizGate(spawnZ - 6);
            gameState.wavesSinceQuiz = 0;
          } else {
            spawnObstacleWave(spawnZ);
            gameState.wavesSinceQuiz++;
          }
        }
      } else if (gameState.status === 'menu') {
        // Gentle idle breathing & head look on start screen
        const t = clock.getElapsedTime();
        mascotBodyGroup.position.y = Math.sin(t * 3) * 0.06;
        mascotBodyGroup.rotation.y = Math.sin(t * 1.2) * 0.18;
        mascotBodyGroup.visible = false;
      }

      // Update Burst Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 18 * dt;
        p.mesh.scale.setScalar(Math.max(0.01, p.life));
        if (p.life <= 0) {
          scene.remove(p.mesh);
          particles.splice(i, 1);
        }
      }

      postFrame(dt);
      syncRunnerMascot(dt);
      renderer.render(scene, camera);
    }

    // Responsive Resize Handler
    ctl.listen('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Initialize HUD & Start Loop on Window Load
    setupStudySourceControls();
    setupRunnerUploadControls();
    (function () {
      updateHUD();
      updateDeckLabels();
      animate();
    })();
  // Expose handlers used by the inline onclick attributes in the markup
  Object.assign(window as any, { deleteQuestion, addCustomQuestion, closeDeckModal, generateRunnerQuestions, handleAction, openDeckModal, resetDefaultDeck, resetToMenu, reviewMissedQuestions, setDifficulty, startGame, togglePause, toggleSound });
}

export default function RxRunner() {
  const rootRef = useRef<HTMLDivElement>(null);
  const { profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authLoading) return;
    const listeners: Array<[string, any, any]> = [];
    const ctl: Controller = {
      stopped: false,
      listen: (t, fn, o) => { window.addEventListener(t, fn, o); listeners.push([t, fn, o]); },
      cleanup: () => { listeners.forEach(([t, fn, o]) => window.removeEventListener(t, fn, o)); },
    };
    ctl.listen(RX_RUNNER_REVIEW_EVENT, (event: CustomEvent<RunnerQuestion[]>) => {
      const questions = event.detail;
      const params = new URLSearchParams({
        mode: "mcq",
        subject: questions[0]?.subject || "Rx Runner",
      });
      if (questions[0]?.materialId) params.set("material", questions[0].materialId);
      navigate(`/practice?${params.toString()}`, { state: { rxRunnerQuestions: questions } });
    });

    if (!document.querySelector(`link[href="${FONT_URL}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_URL;
      document.head.appendChild(link);
    }

    loadScript(THREE_URL).then(async () => {
      if (ctl.stopped) return;
      let studySubjects: RunnerSubject[] = [];
      let studyLoadError = "";
      const runnerProfile = profile?.id
        ? {
            id: profile.id,
            track: profile.track === "course" ? "course" as const : "board" as const,
            board_program: profile.board_program || "pharmacy",
          }
        : null;
      if (runnerProfile) {
        try {
          studySubjects = await loadRunnerSubjects(runnerProfile.id, runnerProfile.track, runnerProfile.board_program);
        } catch (error) {
          studyLoadError = error instanceof Error ? error.message : "Could not load your saved study questions.";
          studySubjects = runnerProfile.track === "course"
            ? [{ name: "General", questions: [], decks: [] }]
            : getProgram(runnerProfile.board_program).subjects.map((name) => ({ name, questions: [], decks: [] }));
        }
      }
      if (!ctl.stopped) initGame((window as any).THREE, ctl, studySubjects, studyLoadError, runnerProfile);
    });

    return () => {
      ctl.stopped = true;
      ctl.cleanup();
      HANDLERS.forEach((h) => delete (window as any)[h]);
    };
  }, [authLoading, profile?.id, profile?.track, profile?.board_program, navigate]);

  return (
    <div className="rx-runner-shell fixed inset-0 overflow-hidden bg-slate-800">
      <style>{GAME_CSS}</style>
      <div
        ref={rootRef}
        className="relative w-full h-full overflow-hidden"
        dangerouslySetInnerHTML={{ __html: GAME_MARKUP }}
      />
      <div id="runner-owl-overlay" aria-hidden="true">
        <RunnerMascot />
      </div>
    </div>
  );
}
