import { useEffect, useRef, useState } from 'react'
import achievementBadgePopSound from '@/assets/achievement-badge-pop.mp3'
import puyatSurvivorBadge from '@/assets/achievements/puyat-survivor-crest.png'
import scantronReadyBadge from '@/assets/achievements/scantron-ready-gold-pencil-badge.png'
import blockSectionHeroBadge from '@/assets/achievements/block-section-hero-badge.png'
import clinicalWardRphBadge from '@/assets/achievements/clinical-ward-rph-badge.png'
import zeroDefectQaBadge from '@/assets/achievements/zero-defect-qa-lab-crest.png'
import cumLaudeGrindBadge from '@/assets/achievements/cum-laude-grind-heraldic-crest.png'
import panunumpaReadyBadge from '@/assets/achievements/panunumpa-ready-heraldic-crest.png'
import futureTopnotcherBadge from '@/assets/achievements/future-topnotcher-rose-gold-crest.png'
import outfitBarong from '@/assets/mascot/catalog/outfit_barong.png'
import propRphPin from '@/assets/mascot/catalog/prop_rph_pin.png'
import headSablay from '@/assets/mascot/catalog/head_sablay.png'
import outfitScrubs from '@/assets/mascot/catalog/outfit_scrubs.png'
import outfitCleanroom from '@/assets/mascot/catalog/outfit_cleanroom.png'
import propMongoPencil from '@/assets/mascot/catalog/prop_mongo_pencil.png'
import propTranses from '@/assets/mascot/catalog/prop_transes.png'
import { useAuth } from '@/context/AuthContext'
import { WorkspacePageHeader } from '@/components/WorkspacePageHeader'
import { Badge, Icon, Modal, ProgressBar, setMascotLayerSettings, TtsMascot, useMascotLayerSettings } from '@/components/ui'
import { calculateAchievementProgress, type AchievementProgress, type AchievementProgressId } from '@/lib/achievementProgress'
import { gameSound } from '@/lib/gameSound'
import { supabase } from '@/lib/supabase'
import type { Attempt, Flashcard, PracticeItem, ReviewMaterial, UserSubject } from '@/types'

const ATTEMPT_PAGE_SIZE = 1000

const wardrobeRewardUnlocks: AchievementProgressId[][] = [
  ['cum-laude-grind', 'panunumpa-ready'],
  ['future-topnotcher'],
  ['cum-laude-grind'],
  ['clinical-ward-rph'],
  ['zero-defect-qa'],
  ['scantron-ready'],
  ['puyat-survivor'],
  ['block-section-hero'],
]

async function loadAllAttempts(userId: string): Promise<Pick<Attempt, 'practice_item_id' | 'subject' | 'is_correct' | 'created_at'>[]> {
  const attempts: Pick<Attempt, 'practice_item_id' | 'subject' | 'is_correct' | 'created_at'>[] = []
  for (let from = 0; ; from += ATTEMPT_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('attempts')
      .select('practice_item_id,subject,is_correct,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .range(from, from + ATTEMPT_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data as Pick<Attempt, 'practice_item_id' | 'subject' | 'is_correct' | 'created_at'>[] | null) || []
    attempts.push(...page)
    if (page.length < ATTEMPT_PAGE_SIZE) return attempts
  }
}

const achievements: {
  id: AchievementProgressId
  title: string
  tier: string
  reward: string
  layer: string
  rewardImages: string[]
  rewardProp?: 'spanish-latte'
  badgeImage?: string
  requirement: string
}[] = [
  {
    id: 'puyat-survivor',
    title: 'Puyat Survivor',
    tier: 'Daily Grind',
    reward: 'Glossy 3AM Iced Spanish Latte',
    layer: 'prop · Hand',
    rewardImages: [],
    rewardProp: 'spanish-latte',
    badgeImage: puyatSurvivorBadge,
    requirement: 'Complete any roadmap node or quiz session between 12:00 AM and 4:00 AM.'
  },
  {
    id: 'scantron-ready',
    title: 'Scantron Ready',
    tier: 'Daily Grind',
    reward: 'Lucky Mongo Glossy Pencil Sticker',
    layer: 'prop · Hand / Badge',
    rewardImages: [propMongoPencil],
    badgeImage: scantronReadyBadge,
    requirement: 'Finish your first timed 100-item mock quiz without quitting early.'
  },
  {
    id: 'block-section-hero',
    title: 'Block Section Hero',
    tier: 'Social Flex',
    reward: 'Highlighted Transcript Stack',
    layer: 'prop · Hand',
    rewardImages: [propTranses],
    badgeImage: blockSectionHeroBadge,
    requirement: 'Share 3 different uploaded reviewers with friends.'
  },
  {
    id: 'clinical-ward-rph',
    title: 'Clinical Ward RPh',
    tier: 'Internship Arc',
    reward: 'Dr. Hoot’s Navy Pharmacist Scrubs Set',
    layer: 'outfit · Body',
    rewardImages: [outfitScrubs],
    badgeImage: clinicalWardRphBadge,
    requirement: 'Score ≥85% on 5 quizzes tagged under Pharmacology or Clinical Pharmacy.'
  },
  {
    id: 'zero-defect-qa',
    title: 'Zero-Defect QA',
    tier: 'Internship Arc',
    reward: 'Cute cGMP Cleanroom Bunny Suit',
    layer: 'outfit · Body',
    rewardImages: [outfitCleanroom],
    badgeImage: zeroDefectQaBadge,
    requirement: 'Answer 50 questions correctly under Pharmaceutical Analysis, QC/QA, or Manufacturing.'
  },
  {
    id: 'cum-laude-grind',
    title: 'Cum Laude Grind',
    tier: 'Board Prestige',
    reward: 'Owl Mascot Graduation Regalia Set',
    layer: 'outfit + head',
    rewardImages: [outfitBarong, headSablay],
    badgeImage: cumLaudeGrindBadge,
    requirement: 'Complete 10 full study roadmaps (or maintain a 30-day study streak).'
  },
  {
    id: 'panunumpa-ready',
    title: 'Panunumpa Ready',
    tier: 'Board Prestige',
    reward: 'Ivory Barong with Golden Embroidery',
    layer: 'outfit · Body',
    rewardImages: [outfitBarong],
    badgeImage: panunumpaReadyBadge,
    requirement: 'Pass a full PhLE Mock Exam Simulation (≥75% general average with no module below 50%).'
  },
  {
    id: 'future-topnotcher',
    title: 'Future Topnotcher',
    tier: 'Board Prestige',
    reward: 'Glossy Gold RPh Pharmacy Medallion',
    layer: 'prop · Chest Pin',
    rewardImages: [propRphPin],
    badgeImage: futureTopnotcherBadge,
    requirement: 'Reach Mastered status on 1,000 flashcards across all subjects (can be worn on top of the Barong or Scrubs!).'
  }
]

const achievementTiers = [
  { title: 'Daily Grind', subtitle: 'Early Unlocks' },
  { title: 'Social Flex', subtitle: 'Viral Loop' },
  { title: 'Internship Arc', subtitle: 'Skill Mastery' },
  { title: 'Board Prestige', subtitle: 'End-Game' },
]

export default function AchievementsPage() {
  const { profile } = useAuth()
  const achievementAudio = useRef<HTMLAudioElement | null>(null)
  const [achievementProgress, setAchievementProgress] = useState<Record<AchievementProgressId, AchievementProgress> | null>(null)
  const [progressLoading, setProgressLoading] = useState(true)
  const [progressError, setProgressError] = useState<string | null>(null)
  const [selectedAchievement, setSelectedAchievement] = useState<(typeof achievements)[number] | null>(null)
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  const mascotLayers = useMascotLayerSettings()
  const rewardControlState = (achievementId?: AchievementProgressId) => {
    if (!achievementId) return { disabled: false, status: '', title: undefined as string | undefined }
    if (progressLoading) return { disabled: true, status: 'Checking', title: 'Checking achievement status.' }

    const progress = achievementProgress?.[achievementId]
    if (!progress?.trackingAvailable) {
      return {
        disabled: true,
        status: 'Unavailable',
        title: progress?.detail || progressError || 'Achievement status is unavailable.',
      }
    }
    if (progress.unlocked) return { disabled: false, status: '', title: undefined }

    const achievementTitle = achievements.find(achievement => achievement.id === achievementId)?.title || 'the achievement'
    return { disabled: true, status: 'Locked', title: `Earn ${achievementTitle} to unlock.` }
  }
  const unlockedWardrobeCount = wardrobeRewardUnlocks.filter(achievementIds =>
    achievementIds.some(id => achievementProgress?.[id]?.unlocked),
  ).length

  useEffect(() => {
    const userId = profile?.id
    if (!userId) {
      setProgressLoading(false)
      return
    }

    let active = true
    setProgressLoading(true)
    setProgressError(null)
    setAchievementProgress(null)

    void (async () => {
      try {
        const [attempts, flashcardResult, practiceItemResult, practiceSessionResult, reviewerShareResult, materialResult, subjectResult, mockExamResult] = await Promise.all([
          loadAllAttempts(userId),
          supabase.from('flashcards').select('material_id,last_quality,repetitions').eq('user_id', userId),
          supabase.from('practice_items').select('id,material_id,subject').eq('user_id', userId),
          supabase.from('practice_sessions').select('practice_item_ids,completed_at,score').eq('user_id', userId).not('completed_at', 'is', null),
          supabase.from('reviewer_shares').select('source_material_id').eq('sender_id', userId),
          supabase.from('review_materials').select('id,title,subject,subject_folder_id').eq('user_id', userId),
          supabase.from('user_subjects').select('id,name').eq('user_id', userId).eq('study_track', profile.track || 'board'),
          supabase.from('mock_exams').select('id,total_items,duration_minutes,status,score').eq('user_id', userId),
        ])
        const error = flashcardResult.error || practiceItemResult.error || materialResult.error || subjectResult.error || mockExamResult.error
        if (error) throw new Error(error.message)

        const flashcards = (flashcardResult.data as Pick<Flashcard, 'material_id' | 'last_quality' | 'repetitions'>[] | null) || []
        const practiceItems = (practiceItemResult.data as Pick<PracticeItem, 'id' | 'material_id' | 'subject'>[] | null) || []
        const practiceSessions = (practiceSessionResult.data as {
          practice_item_ids: string[]
          completed_at: string | null
          score: number | null
        }[] | null) || []
        const sharedReviewerIds = ((reviewerShareResult.data as { source_material_id: string }[] | null) || [])
          .map(share => share.source_material_id)
        const reviewMaterials = (materialResult.data as Pick<ReviewMaterial, 'id' | 'title' | 'subject' | 'subject_folder_id'>[] | null) || []
        const subjects = (subjectResult.data as Pick<UserSubject, 'id' | 'name'>[] | null) || []
        const mockExams = (mockExamResult.data as {
          id: string
          total_items: number
          duration_minutes: number
          status: string
          score: number | null
        }[] | null) || []
        const examIds = mockExams.map(exam => exam.id)
        const mockExamItemsResult = examIds.length
          ? await supabase.from('mock_exam_items').select('exam_id,subject,is_correct').in('exam_id', examIds)
          : { data: [], error: null }
        if (mockExamItemsResult.error) throw new Error(mockExamItemsResult.error.message)

        const nextProgress = calculateAchievementProgress({
          attempts,
          flashcards,
          practiceItems,
          practiceSessions,
          practiceSessionsAvailable: !practiceSessionResult.error,
          practiceSessionsError: practiceSessionResult.error?.message,
          sharedReviewerIds,
          sharedReviewersAvailable: !reviewerShareResult.error,
          sharedReviewersError: reviewerShareResult.error?.message,
          reviewMaterials,
          subjects,
          mockExams,
          mockExamItems: mockExamItemsResult.data || [],
          currentStreakDays: profile?.longest_streak ?? profile?.current_streak ?? 0,
        })
        if (active) setAchievementProgress(nextProgress)
      } catch (error) {
        if (active) setProgressError(error instanceof Error ? error.message : 'Could not load your study records.')
      } finally {
        if (active) setProgressLoading(false)
      }
    })()

    return () => { active = false }
  }, [profile?.id, profile?.current_streak, profile?.longest_streak])

  const openAchievement = (achievement: (typeof achievements)[number]) => {
    setSelectedAchievement(achievement)
    if (!gameSound.isEnabled) return

    if (!achievementAudio.current) {
      achievementAudio.current = new Audio(achievementBadgePopSound)
      achievementAudio.current.volume = 0.7
    }

    achievementAudio.current.currentTime = 0
    void achievementAudio.current.play()
      .catch((error: unknown) => {
        console.warn('Could not play the achievement sound.', error)
      })
  }

  return (
    <div className="container workspace-page achievements-page">
      <WorkspacePageHeader
        eyebrow="MILESTONE ROADMAP"
        index="06"
        title={<>Your <em>achievements.</em></>}
        description="Build consistent study habits and celebrate milestones across your pharmacy courses and PhLE review."
        action={
          <Badge variant="primary" size="lg">
            <Icon name="trophy" size={15} />
            {achievements.length} milestones
          </Badge>
        }
      />

      <button
        className="mascot-wardrobe-card"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setWardrobeOpen(true)}
      >
        <span>
          <strong>Dr. Hoot’s Wardrobe</strong>
          <small>Dress Dr. Hoot with outfits, props, and accessories</small>
        </span>
        <span className="mascot-wardrobe-count">
          {progressLoading
            ? 'Loading rewards'
            : progressError
              ? 'Rewards unavailable'
              : `${unlockedWardrobeCount} earned`}
        </span>
        <Icon name="chevron-right" size={20} aria-hidden="true" />
      </button>

      <Modal
        open={wardrobeOpen}
        onClose={() => setWardrobeOpen(false)}
        title="Dr. Hoot’s Wardrobe"
        description="Choose a clinical outfit, study prop, accessory, or achievement reward."
        size="lg"
      >
        <div className="mascot-wardrobe">
          <div className="mascot-wardrobe-preview">
            <div className="mascot-outfit-preview">
              <TtsMascot
                size={140}
                variant="square"
                label="Dr. Hoot wearing the selected outfit and prop"
                outfit={mascotLayers.outfit}
                prop={mascotLayers.prop}
                hasStethoscope={mascotLayers.hasStethoscope}
                hasRegalia={mascotLayers.hasRegalia}
                hasMedallion={mascotLayers.hasMedallion}
                hasCleanroomHood={mascotLayers.hasCleanroomHood}
                plumage={mascotLayers.plumage}
              />
            </div>
            <p>Changes appear across Dr. Hoot appearances.</p>
          </div>
          <section className="mascot-customizer" aria-label="Dr. Hoot outfit and prop">
            <div className="mascot-customizer-control">
              <span>Clinical and formal attire</span>
              <div role="group" aria-label="Choose Dr. Hoot’s attire">
                {([
                  ['lab-gown', 'Lab gown'],
                  ['scrubs', 'Teal scrubs'],
                  ['community-polo', 'Community Rx polo'],
                  ['navy-scrubs', 'Navy scrubs', 'clinical-ward-rph'],
                  ['bunny-suit', 'cGMP cleanroom suit', 'zero-defect-qa'],
                  ['barong', 'Ivory barong', 'panunumpa-ready'],
                  ['none', 'No coat'],
                ] as const).map(([outfit, label, achievementId]) => {
                  const control = rewardControlState(achievementId)
                  return (
                    <button
                      key={outfit}
                      type="button"
                      disabled={control.disabled}
                      title={control.title}
                      aria-pressed={mascotLayers.outfit === outfit}
                      onClick={() => {
                        const cleanroomSuit = outfit === 'bunny-suit'
                        setMascotLayerSettings({
                          ...mascotLayers,
                          outfit,
                          hasCleanroomHood: cleanroomSuit,
                          hasRegalia: cleanroomSuit ? false : mascotLayers.hasRegalia,
                        })
                      }}
                    >
                      {label}{control.status && <span className="mascot-option-status">{control.status}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="mascot-customizer-control">
              <span>Pharmacy prop</span>
              <div role="group" aria-label="Choose Dr. Hoot’s pharmacy prop">
                {([
                  ['clipboard', 'Clipboard'],
                  ['mortar', 'Mortar & pestle'],
                  ['pill-bottle', 'Pill bottle'],
                  ['flask', 'Flask'],
                  ['transcript', 'Highlighted transcript', 'block-section-hero'],
                  ['spanish-latte', '3AM iced latte', 'puyat-survivor'],
                  ['lucky-pencil', 'Lucky Mongo pencil', 'scantron-ready'],
                  ['none', 'None'],
                ] as const).map(([prop, label, achievementId]) => {
                  const control = rewardControlState(achievementId)
                  return (
                    <button
                      key={prop}
                      type="button"
                      disabled={control.disabled}
                      title={control.title}
                      aria-pressed={mascotLayers.prop === prop}
                      onClick={() => setMascotLayerSettings({ ...mascotLayers, prop })}
                    >
                      {label}{control.status && <span className="mascot-option-status">{control.status}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
            <button
              className="mascot-customizer-stethoscope"
              type="button"
              aria-pressed={mascotLayers.hasStethoscope}
              onClick={() => setMascotLayerSettings({ ...mascotLayers, hasStethoscope: !mascotLayers.hasStethoscope })}
            >
              Stethoscope <span>{mascotLayers.hasStethoscope ? 'On' : 'Off'}</span>
            </button>
            <div className="mascot-customizer-control">
              <span>Accessories</span>
              <div role="group" aria-label="Choose Dr. Hoot’s accessories">
                {([
                  ['Graduation cap & stole', 'cum-laude-grind', mascotLayers.hasRegalia, () => {
                    const hasRegalia = !mascotLayers.hasRegalia
                    setMascotLayerSettings({
                      ...mascotLayers,
                      hasRegalia,
                      hasCleanroomHood: hasRegalia ? false : mascotLayers.hasCleanroomHood,
                    })
                  }],
                  ['RPh medallion', 'future-topnotcher', mascotLayers.hasMedallion, () => {
                    setMascotLayerSettings({ ...mascotLayers, hasMedallion: !mascotLayers.hasMedallion })
                  }],
                  ['Cleanroom hood', 'zero-defect-qa', mascotLayers.hasCleanroomHood, () => {
                    const hasCleanroomHood = !mascotLayers.hasCleanroomHood
                    setMascotLayerSettings({
                      ...mascotLayers,
                      hasCleanroomHood,
                      hasRegalia: hasCleanroomHood ? false : mascotLayers.hasRegalia,
                    })
                  }],
                ] as const).map(([label, achievementId, pressed, onClick]) => {
                  const control = rewardControlState(achievementId)
                  return (
                    <button
                      key={achievementId}
                      type="button"
                      disabled={control.disabled}
                      title={control.title}
                      aria-pressed={pressed}
                      onClick={onClick}
                    >
                      {label}{control.status && <span className="mascot-option-status">{control.status}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="mascot-customizer-control">
              <span>Plumage</span>
              <div role="group" aria-label="Choose Dr. Hoot’s plumage">
                {([
                  ['chestnut', 'Chestnut brown', '#b45309'],
                  ['dark-umber', 'Dark umber', '#4a2511'],
                  ['tawny', 'Tawny gold', '#d97706'],
                  ['snowy', 'Snowy owl', '#cbd5e1'],
                ] as const).map(([plumage, label, color]) => (
                  <button
                    key={plumage}
                    className="mascot-plumage-swatch"
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={mascotLayers.plumage === plumage}
                    style={{ backgroundColor: color }}
                    onClick={() => setMascotLayerSettings({ ...mascotLayers, plumage })}
                  />
                ))}
              </div>
            </div>
          </section>
        </div>
      </Modal>

      {achievementTiers.map(tier => (
        <section className="achievement-tier" key={tier.title} aria-labelledby={`achievement-tier-${tier.title}`}>
          <header className="achievement-tier-heading">
            <h2 id={`achievement-tier-${tier.title}`}>{tier.title}</h2>
            <p>{tier.subtitle}</p>
          </header>
          <div className="achievement-grid" aria-label={`${tier.title} achievements`}>
            {achievements.filter(achievement => achievement.tier === tier.title).map((achievement, index) => {
              const progress = achievementProgress?.[achievement.id]
              return (
                <article className="achievement-card" key={achievement.id}>
                  <div className="achievement-card-top">
                    {achievement.badgeImage ? (
                      <img
                        className="achievement-badge-image"
                        src={achievement.badgeImage}
                        alt={`${achievement.title} achievement badge`}
                      />
                    ) : (
                      <div className="achievement-reward-images" aria-hidden="true">
                        {achievement.rewardImages.map((image, imageIndex) => (
                          <img key={`${achievement.id}-${imageIndex}`} src={image} alt="" />
                        ))}
                      </div>
                    )}
                    <span className="achievement-number" aria-label={`${tier.title} achievement ${index + 1}`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="achievement-card-content">
                    <div className="achievement-category">{achievement.layer}</div>
                    <h2>{achievement.title}</h2>
                    <div className="achievement-progress">
                      {progressLoading ? (
                        <p className="achievement-progress-message">Loading task progress…</p>
                      ) : progressError ? (
                        <p className="achievement-progress-message" role="alert">
                          Progress unavailable: {progressError}
                        </p>
                      ) : progress?.trackingAvailable ? (
                        <>
                          <div className="achievement-progress-label">
                            <span>{progress.unlocked ? 'Unlocked' : 'Task completion'}</span>
                            <strong>{progress.unlocked ? 'Done' : `${progress.percentage}%`}</strong>
                            <Icon name="chevron-right" size={15} />
                          </div>
                          <ProgressBar
                            value={progress.percentage ?? 0}
                            max={100}
                            size="sm"
                            ariaLabel={`${achievement.title} task completion`}
                          />
                        </>
                      ) : (
                        <p className="achievement-progress-message">
                          {progress?.trackingAvailable === false ? progress.detail : 'Progress not loaded'}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="achievement-card-trigger"
                    aria-haspopup="dialog"
                    aria-label={`View ${achievement.title} task details`}
                    onClick={() => openAchievement(achievement)}
                  />
                </article>
              )
            })}
          </div>
        </section>
      ))}
      <Modal
        open={selectedAchievement !== null}
        onClose={() => setSelectedAchievement(null)}
        title={selectedAchievement?.title || 'Achievement details'}
        description={selectedAchievement ? `${selectedAchievement.tier} achievement` : undefined}
        size="sm"
      >
        {selectedAchievement && (
          <div className="achievement-task-modal">
            <div className="achievement-reward-detail">
              <div className="achievement-reward-detail-images" aria-hidden="true">
                {selectedAchievement.rewardProp ? (
                  <TtsMascot size={92} variant="square" prop={selectedAchievement.rewardProp} motionEnabled={false} />
                ) : (
                  selectedAchievement.rewardImages.map((image, index) => (
                    <img key={`${selectedAchievement.id}-detail-${index}`} src={image} alt="" />
                  ))
                )}
              </div>
              <div>
                <small>Reward</small>
                <strong>{selectedAchievement.reward}</strong>
                <span>
                  {progressLoading
                    ? 'Checking unlock status…'
                    : progressError
                      ? 'Unlock status unavailable'
                      : achievementProgress?.[selectedAchievement.id].trackingAvailable
                        ? achievementProgress[selectedAchievement.id].unlocked
                          ? selectedAchievement.id === 'puyat-survivor'
                            ? 'Unlocked · Choose the latte in Dr. Hoot’s wardrobe to equip.'
                            : 'Unlocked.'
                          : 'Locked · Complete the task to unlock this reward.'
                        : 'Unlock status is not tracked yet.'}
                </span>
              </div>
            </div>
            <div className="achievement-task-detail">
              <small>Task</small>
              <p>{selectedAchievement.requirement}</p>
            </div>
            {progressLoading ? (
              <p role="status">Loading task progress…</p>
            ) : progressError ? (
              <p role="alert">Progress unavailable: {progressError}</p>
            ) : achievementProgress?.[selectedAchievement.id].trackingAvailable ? (
              <>
                <div className="achievement-progress-label">
                  <span>{achievementProgress[selectedAchievement.id].unlocked ? 'Unlocked' : 'Task completion'}</span>
                  <strong>
                    {achievementProgress[selectedAchievement.id].unlocked
                      ? 'Done'
                      : `${achievementProgress[selectedAchievement.id].percentage}%`}
                  </strong>
                </div>
                <ProgressBar
                  value={achievementProgress[selectedAchievement.id].percentage ?? 0}
                  max={100}
                  size="sm"
                  ariaLabel={`${selectedAchievement.title} task completion`}
                />
                <p className="achievement-progress-detail">
                  {achievementProgress[selectedAchievement.id].detail}
                </p>
              </>
            ) : (
              <p className="achievement-progress-detail">
                {achievementProgress?.[selectedAchievement.id].detail || 'Progress is not available yet.'}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
