export type BoardProgramKey = 'pharmacy'

export type PharmacySubjectIcon = 'flask' | 'leaf' | 'stethoscope' | 'heart-pulse' | 'pill' | 'shield-check'
export type ProfileAvatarBorderId =
  | 'default-circle'
  | 'capsule-specialist'
  | 'prescribing-expert'
  | 'golden-graduate'
  | 'superb-healer'
  | 'lab-wizard'
  | 'academic-scholar'
  | 'master-alchemist'
  | 'mortal-and-pestle-champion'

export interface SubjectDetail {
  name: string
  moduleNumber: string
  moduleCode: string
  description: string
  items: number
  weightPercent: number
  icon: PharmacySubjectIcon
}

export type StudyTrack = 'board' | 'course'

export interface BoardProgram {
  key: BoardProgramKey
  name: string
  shortName: string
  examAcronym: string
  description: string
  subjects: string[]
  subjectDetails: SubjectDetail[]
  tos: TosAllocation[]
  mockDurationMinutes: number
}

export interface TosAllocation {
  subject: string
  items: number
  weightPercent: number
}

export interface Profile {
  id: string
  full_name: string | null
  avatar_id?: string | null
  avatar_path?: string | null
  avatar_border?: ProfileAvatarBorderId | null
  board_program: BoardProgramKey
  target_exam_date: string | null
  xp?: number
  level?: number
  current_streak?: number
  longest_streak?: number
  last_activity_date?: string
  daily_goal?: number
  daily_items_completed?: number
  daily_goal_date?: string
  track?: StudyTrack
  created_at?: string
  updated_at?: string
}

export interface UserSubject {
  id: string
  user_id: string
  name: string
  study_track?: StudyTrack
  created_at?: string
}

export interface SourceSection {
  id: string
  label: string
  text: string
  page?: number
}

export interface SourceCitation {
  sectionId: string
  label: string
  quote: string
  page?: number
}

export interface ReviewMaterial {
  id: string
  user_id: string
  title: string
  board_program: BoardProgramKey
  subject: string
  study_track?: StudyTrack
  subject_folder_id?: string | null
  source_filename: string | null
  file_uri: string | null
  mime_type: string | null
  file_size: number | null
  extracted_text: string | null
  source_sections?: SourceSection[] | null
  created_at: string
}

export interface Flashcard {
  id: string
  user_id: string
  material_id: string | null
  board_program: BoardProgramKey
  subject: string
  study_track?: StudyTrack
  front: string
  back: string
  hint?: string | null
  ease_factor?: number
  interval_minutes?: number
  repetitions?: number
  next_review_at?: string
  last_reviewed_at?: string | null
  last_quality?: number | null
}

export type PracticeType = 'mcq' | 'diagnosis' | 'sequence' | 'flashcard_drill' | 'enumeration' | 'identification' | 'calculation'

export interface EnumerationAnswer { items: string[] }

export interface McqQuestion {
  stem: string
  options: string[]
}
export interface McqAnswer { correctIndex: number }

export interface DiagnosisQuestion {
  scenario: string
  prompt: string
}
export interface DiagnosisAnswer { expected: string; acceptable?: string[] }

export interface SequenceQuestion {
  prompt: string
  items: string[]
}
export interface SequenceAnswer { order: string[] }

export interface CalculationQuestion {
  stem: string
  formula: string
  resultUnit: string
}
export interface CalculationAnswer {
  value: number
  precision: number
}

export interface PracticeItem {
  source_citations?: SourceCitation[] | null
  id: string
  user_id?: string
  material_id: string | null
  board_program: BoardProgramKey
  subject: string
  study_track?: StudyTrack
  type: PracticeType
  question: McqQuestion | DiagnosisQuestion | SequenceQuestion | CalculationQuestion | Record<string, unknown>
  answer: McqAnswer | DiagnosisAnswer | SequenceAnswer | EnumerationAnswer | CalculationAnswer | Record<string, unknown>
  rationale: string | null
  hint?: string | null
  difficulty?: string
}

export interface Attempt {
  id?: string
  user_id: string
  practice_item_id: string | null
  board_program: BoardProgramKey
  subject: string
  study_track?: StudyTrack
  type: PracticeType | string
  user_response: unknown
  is_correct: boolean
  created_at?: string
}

export interface MockExam {
  id: string
  user_id: string
  board_program: BoardProgramKey
  title: string
  duration_minutes: number
  tos: TosAllocation[] | null
  total_items: number
  status: 'in_progress' | 'submitted'
  started_at: string
  submitted_at: string | null
  score: number | null
  passed: boolean | null
}

export interface MockExamItem {
  id: string
  exam_id: string
  practice_item_id: string | null
  subject: string
  type: PracticeType
  question: McqQuestion | DiagnosisQuestion | SequenceQuestion | Record<string, unknown>
  answer: McqAnswer | DiagnosisAnswer | SequenceAnswer | Record<string, unknown>
  rationale: string | null
  user_response: unknown | null
  is_correct: boolean | null
  position: number
}

export interface SubjectStat {
  subject: string
  correct: number
  total: number
  percent: number
  weak: boolean
}

export interface DocumentHighlight {
  id: string
  user_id: string
  material_id: string
  selected_text: string
  explanation: string | null
  ai_model: string | null
  created_at: string
}

export const PASSING_RATE = 75
