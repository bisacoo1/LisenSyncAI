import type { McqAnswer, McqQuestion, TosAllocation } from '@/types'

export interface SeededMockExamQuestion {
  subject: string
  question: McqQuestion
  answer: McqAnswer
  rationale: string
}

export const PHLE_MOCK_QUESTIONS: SeededMockExamQuestion[] = [
  {
    subject: 'Pharmaceutical Chemistry',
    question: {
      stem: 'In the USP limit test for chloride, which reagent produces the turbidity that is compared against the standard?',
      options: ['Barium chloride TS', 'Silver nitrate TS', 'Ammonium oxalate TS', 'Thioglycolic acid'],
    },
    answer: { correctIndex: 1 },
    rationale: 'Silver nitrate in dilute nitric acid precipitates chloride as white, opalescent AgCl.',
  },
  {
    subject: 'Pharmaceutical Chemistry',
    question: {
      stem: 'A drug molecule has three distinct chiral centers and no internal plane of symmetry. What is the maximum number of possible stereoisomers?',
      options: ['3', '6', '8', '9'],
    },
    answer: { correctIndex: 2 },
    rationale: 'The maximum is 2ⁿ, so 2³ = 8.',
  },
  {
    subject: 'Pharmaceutical Chemistry',
    question: {
      stem: 'Penicillinase (β-lactamase) inactivates penicillins by hydrolyzing which structural feature?',
      options: ['Thiazolidine ring', 'Free carboxylic acid', 'Acylamino side chain', 'β-lactam ring'],
    },
    answer: { correctIndex: 3 },
    rationale: 'Cleavage of the strained four-membered β-lactam amide bond yields inactive penicilloic acid.',
  },
  {
    subject: 'Pharmaceutical Chemistry',
    question: {
      stem: 'Which compound is used as a radiopaque contrast agent for GI tract X-ray studies?',
      options: ['Barium sulfate', 'Barium chloride', 'Barium carbonate', 'Calcium sulfate'],
    },
    answer: { correctIndex: 0 },
    rationale: 'Barium sulfate is practically insoluble, so little toxic Ba²⁺ is absorbed.',
  },
  {
    subject: 'Pharmaceutical Chemistry',
    question: {
      stem: 'An aqueous solution of aspirin powder gives an immediate violet color with ferric chloride TS. This indicates the presence of:',
      options: ['Acetic acid', 'Free salicylic acid', 'Intact acetylsalicylic acid', 'Salicylamide'],
    },
    answer: { correctIndex: 1 },
    rationale: 'Intact aspirin has no free phenolic OH. Salicylic acid, formed by hydrolysis, gives a violet complex with Fe³⁺.',
  },
  {
    subject: 'Pharmacognosy',
    question: {
      stem: 'The commercial source of the cardiac glycoside digoxin is:',
      options: ['Digitalis lanata', 'Digitalis purpurea', 'Strophanthus kombe', 'Convallaria majalis'],
    },
    answer: { correctIndex: 0 },
    rationale: 'Digoxin is obtained from the leaves of D. lanata.',
  },
  {
    subject: 'Pharmacognosy',
    question: {
      stem: "A positive Mayer's test for alkaloids is indicated by:",
      options: ['An orange-red precipitate', 'A blue color', 'A red-pink color in the alkaline layer', 'A creamy-white precipitate'],
    },
    answer: { correctIndex: 3 },
    rationale: "Mayer's reagent gives a cream or white precipitate. Dragendorff's gives the orange-red one.",
  },
  {
    subject: 'Pharmacognosy',
    question: {
      stem: 'The principal constituent of eucalyptus oil is:',
      options: ['Menthol', '1,8-Cineole (eucalyptol)', 'Eugenol', 'Thymol'],
    },
    answer: { correctIndex: 1 },
    rationale: 'Menthol is from peppermint, eugenol from clove, and thymol from thyme.',
  },
  {
    subject: 'Pharmacognosy',
    question: {
      stem: 'Sambong (Blumea balsamifera), one of the DOH-endorsed medicinal plants, is used as:',
      options: ['An antitussive', 'An anthelmintic', 'A diuretic and adjunct for urolithiasis', 'An antifungal'],
    },
    answer: { correctIndex: 2 },
    rationale: 'Sambong is endorsed as a diuretic and as an adjunct for kidney stones.',
  },
  {
    subject: 'Pharmacognosy',
    question: {
      stem: "Borntrager's test is used to detect:",
      options: ['Anthraquinone glycosides', 'Cardiac glycosides', 'Saponin glycosides', 'Cyanogenic glycosides'],
    },
    answer: { correctIndex: 0 },
    rationale: 'Anthraquinones give a pink to red color in the ammoniacal layer (senna, cascara).',
  },
  {
    subject: 'Practice of Pharmacy',
    question: {
      stem: 'Using the Cockcroft-Gault equation, estimate the creatinine clearance of a 60-year-old male weighing 70 kg with a serum creatinine of 1.0 mg/dL.',
      options: ['66.1 mL/min', '77.8 mL/min', '85.6 mL/min', '98.0 mL/min'],
    },
    answer: { correctIndex: 1 },
    rationale: 'CrCl = [(140 − 60) × 70] / (72 × 1.0) = 5600/72 ≈ 77.8 mL/min.',
  },
  {
    subject: 'Practice of Pharmacy',
    question: {
      stem: 'A patient presents a prescription showing only a brand name. Under RA 6675 and RA 9502, the pharmacist should:',
      options: [
        'Dispense the cheapest product without informing the patient',
        'Refuse to dispense until the prescriber rewrites the prescription',
        'Inform the patient of the generic equivalent and lower-priced alternatives, then dispense the one the patient chooses',
        'Dispense only the brand written, as substitution is never allowed',
      ],
    },
    answer: { correctIndex: 2 },
    rationale: 'Pharmacists must inform the buyer of generic equivalents and price differences, and the patient chooses.',
  },
  {
    subject: 'Practice of Pharmacy',
    question: {
      stem: 'Which is the most appropriate counseling for a patient starting alendronate 70 mg once weekly?',
      options: [
        'Take at bedtime with a glass of milk',
        'Take with breakfast to reduce stomach upset',
        'Lie down for 30 minutes after the dose to aid absorption',
        'Take on an empty stomach with a full glass of plain water and stay upright for at least 30 minutes',
      ],
    },
    answer: { correctIndex: 3 },
    rationale: 'Food, milk, and calcium impair absorption, and staying upright reduces the risk of esophagitis.',
  },
  {
    subject: 'Practice of Pharmacy',
    question: {
      stem: 'How many grams of 10% salicylic acid ointment are needed to prepare 400 g of a 2% salicylic acid ointment, using white petrolatum (0%) as the diluent?',
      options: ['40 g', '320 g', '80 g', '200 g'],
    },
    answer: { correctIndex: 2 },
    rationale: 'By alligation, the parts are 2 of the 10% ointment and 8 of petrolatum (10 total), so 2/10 × 400 g = 80 g. Check: 80 g × 10% = 8 g, which is 2% of 400 g.',
  },
  {
    subject: 'Practice of Pharmacy',
    question: {
      stem: 'Which presenting complaint requires immediate referral rather than self-medication?',
      options: [
        'Sudden, severe "worst headache of my life"',
        'A mild headache relieved by rest',
        'A tension-type headache at the end of a stressful workday',
        'A headache that responds to paracetamol',
      ],
    },
    answer: { correctIndex: 0 },
    rationale: 'A thunderclap headache is a red flag for subarachnoid hemorrhage.',
  },
  {
    subject: 'Pharmacology-Pharmacokinetics',
    question: {
      stem: 'A drug follows first-order elimination with k = 0.0693 h⁻¹. How long will it take for 87.5% of the dose to be eliminated?',
      options: ['10 hours', '20 hours', '30 hours', '60 hours'],
    },
    answer: { correctIndex: 2 },
    rationale: 't½ = 0.693/0.0693 = 10 h. Having 87.5% eliminated leaves 1/8, which is 3 half-lives, so 30 h.',
  },
  {
    subject: 'Pharmacology-Pharmacokinetics',
    question: {
      stem: 'A patient on enalapril develops a persistent dry cough. The most likely mechanism is:',
      options: ['Direct histamine release', 'Accumulation of bradykinin', 'Increased angiotensin II levels', 'Cholinergic stimulation of the bronchi'],
    },
    answer: { correctIndex: 1 },
    rationale: 'ACE also degrades bradykinin, so inhibition lets it accumulate and causes cough.',
  },
  {
    subject: 'Pharmacology-Pharmacokinetics',
    question: {
      stem: 'Rifampicin reduces the efficacy of combined oral contraceptives mainly because it:',
      options: [
        'Inhibits CYP3A4',
        'Displaces ethinylestradiol from plasma proteins',
        'Increases renal tubular reabsorption of estrogen',
        'Induces CYP3A4, increasing estrogen metabolism',
      ],
    },
    answer: { correctIndex: 3 },
    rationale: 'Rifampicin is a potent CYP3A4 inducer, so it lowers ethinylestradiol levels.',
  },
  {
    subject: 'Pharmacology-Pharmacokinetics',
    question: {
      stem: 'What is the antidote for paracetamol overdose?',
      options: ['N-acetylcysteine', 'Flumazenil', 'Naloxone', 'Atropine'],
    },
    answer: { correctIndex: 0 },
    rationale: 'N-acetylcysteine replenishes glutathione and detoxifies the toxic metabolite NAPQI.',
  },
  {
    subject: 'Pharmacology-Pharmacokinetics',
    question: {
      stem: 'What IV bolus loading dose is needed to achieve a plasma concentration of 10 mg/L for a drug with Vd = 40 L and F = 1?',
      options: ['100 mg', '250 mg', '800 mg', '400 mg'],
    },
    answer: { correctIndex: 3 },
    rationale: 'Loading dose = (Cp × Vd)/F = 10 × 40 = 400 mg.',
  },
  {
    subject: 'Pharmaceutics',
    question: {
      stem: 'A 15-kg child is prescribed amoxicillin 40 mg/kg/day divided every 8 hours. Using a 125 mg/5 mL suspension, how many mL are given per dose?',
      options: ['8 mL', '4 mL', '2 mL', '10 mL'],
    },
    answer: { correctIndex: 0 },
    rationale: '40 × 15 = 600 mg/day, so 200 mg per dose. Then 200/125 × 5 mL = 8 mL.',
  },
  {
    subject: 'Pharmaceutics',
    question: {
      stem: "According to Stokes' law, which change would most decrease the sedimentation rate of a suspension?",
      options: [
        'Doubling the particle diameter',
        'Halving the particle diameter',
        'Decreasing the viscosity of the medium',
        'Increasing the density difference between particle and medium',
      ],
    },
    answer: { correctIndex: 1 },
    rationale: 'Sedimentation rate is proportional to the square of the diameter, so halving it reduces the rate to one-fourth.',
  },
  {
    subject: 'Pharmaceutics',
    question: {
      stem: 'Which polymer is commonly used for enteric coating of tablets?',
      options: ['Ethylcellulose', 'Povidone', 'Microcrystalline cellulose', 'Cellulose acetate phthalate'],
    },
    answer: { correctIndex: 3 },
    rationale: 'It resists gastric acid and dissolves at the higher pH of the small intestine.',
  },
  {
    subject: 'Pharmaceutics',
    question: {
      stem: 'A 100-mg IV dose gives an AUC of 60 mg·h/L, and a 250-mg oral dose of the same drug gives an AUC of 90 mg·h/L. What is the absolute bioavailability of the oral dose?',
      options: ['24%', '36%', '60%', '150%'],
    },
    answer: { correctIndex: 2 },
    rationale: 'F = (90/250) ÷ (60/100) = 0.36/0.60 = 0.60, or 60%. Both AUCs must be normalized by dose.',
  },
  {
    subject: 'Pharmaceutics',
    question: {
      stem: 'A 1:1 blend of Span 80 (HLB 4.3) and Tween 80 (HLB 15.0) has an HLB of:',
      options: ['4.30', '9.65', '19.30', '10.70'],
    },
    answer: { correctIndex: 1 },
    rationale: 'The blend HLB is the weighted average, (4.3 + 15.0)/2 = 9.65.',
  },
  {
    subject: 'Quality Assurance/Quality Control',
    question: {
      stem: 'In the USP dissolution test, Apparatus 2 is the:',
      options: ['Basket', 'Reciprocating cylinder', 'Paddle', 'Flow-through cell'],
    },
    answer: { correctIndex: 2 },
    rationale: 'Apparatus 1 is the basket and Apparatus 2 is the paddle.',
  },
  {
    subject: 'Quality Assurance/Quality Control',
    question: {
      stem: 'Under GMP, what air grade is required at the point of fill for aseptic filling of sterile products?',
      options: ['Grade D', 'Grade C', 'Grade B', 'Grade A (ISO 5)'],
    },
    answer: { correctIndex: 3 },
    rationale: 'Critical operations such as aseptic filling require a Grade A (ISO 5) zone.',
  },
  {
    subject: 'Quality Assurance/Quality Control',
    question: {
      stem: 'Which titrant is used in the nonaqueous titration assay of weak organic bases?',
      options: [
        '0.1 N perchloric acid in glacial acetic acid',
        'Aqueous sodium hydroxide',
        'Aqueous hydrochloric acid',
        'Sodium nitrite',
      ],
    },
    answer: { correctIndex: 0 },
    rationale: 'Glacial acetic acid enhances the basicity of weak bases, and perchloric acid is a very strong acid in that medium.',
  },
  {
    subject: 'Quality Assurance/Quality Control',
    question: {
      stem: 'Under RA 10918 (Philippine Pharmacy Act of 2016), which requirement applies to a drugstore?',
      options: [
        'A pharmacist need only be reachable by phone',
        'A registered pharmacist must be present at all times during operating hours',
        'A pharmacist is needed only when dangerous drugs are dispensed',
        'A pharmacist is required only in hospital pharmacies',
      ],
    },
    answer: { correctIndex: 1 },
    rationale: 'RA 10918 requires a registered pharmacist on site during all operating hours.',
  },
  {
    subject: 'Quality Assurance/Quality Control',
    question: {
      stem: 'Which agency is the implementing arm for enforcing RA 9165 (Comprehensive Dangerous Drugs Act of 2002)?',
      options: [
        'Dangerous Drugs Board',
        'Food and Drug Administration',
        'National Bureau of Investigation',
        'Philippine Drug Enforcement Agency',
      ],
    },
    answer: { correctIndex: 3 },
    rationale: 'RA 9165 created PDEA as the implementing agency. The DDB is the policy-making body.',
  },
]

export function getPhleMockExamTos(): TosAllocation[] {
  const weights: Record<string, number> = {
    'Pharmaceutical Chemistry': 20,
    'Pharmacognosy': 15,
    'Practice of Pharmacy': 17.5,
    'Pharmacology-Pharmacokinetics': 15,
    'Pharmaceutics': 17.5,
    'Quality Assurance/Quality Control': 15,
  }
  return Object.entries(weights).map(([subject, weightPercent]) => ({
    subject,
    items: PHLE_MOCK_QUESTIONS.filter(item => item.subject === subject).length,
    weightPercent,
  }))
}
