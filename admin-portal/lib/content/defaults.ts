// Initial content, converted from the app's hard-coded files (src/data/*.js, checkout.js, crisis.js,
// i18n consent texts). Loaded by the seed alongside src/db/seed-data; after that, the portal owns it.

const FREQUENCY = [
  { value: 0, label: 'Not at all' },
  { value: 1, label: 'Several days' },
  { value: 2, label: 'More than half the days' },
  { value: 3, label: 'Nearly every day' },
];

const assessmentDefinitions = [
  {
    id: 'phq-9', name: 'PHQ-9', title: 'Mood check (PHQ-9)', active: true,
    description: 'A 9-question screen for symptoms of depression.',
    prompt: 'Over the last 2 weeks, how often have you been bothered by any of the following problems?',
    options: FREQUENCY,
    questions: [
      'Little interest or pleasure in doing things',
      'Feeling down, depressed, or hopeless',
      'Trouble falling or staying asleep, or sleeping too much',
      'Feeling tired or having little energy',
      'Poor appetite or overeating',
      'Feeling bad about yourself — or that you are a failure or have let yourself or your family down',
      'Trouble concentrating on things, such as reading the newspaper or watching television',
      'Moving or speaking so slowly that other people could have noticed? Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual',
      'Thoughts that you would be better off dead or of hurting yourself in some way',
    ],
    riskItem: 8,
    bands: [
      { max: 4, label: 'Minimal', tone: 'success' },
      { max: 9, label: 'Mild', tone: 'primary' },
      { max: 14, label: 'Moderate', tone: 'tan' },
      { max: 19, label: 'Moderately severe', tone: 'danger' },
      { max: 27, label: 'Severe', tone: 'danger' },
    ],
  },
  {
    id: 'gad-7', name: 'GAD-7', title: 'Anxiety check (GAD-7)', active: true,
    description: 'A 7-question screen for symptoms of anxiety.',
    prompt: 'Over the last 2 weeks, how often have you been bothered by the following problems?',
    options: FREQUENCY,
    questions: [
      'Feeling nervous, anxious, or on edge',
      'Not being able to stop or control worrying',
      'Worrying too much about different things',
      'Trouble relaxing',
      'Being so restless that it is hard to sit still',
      'Becoming easily annoyed or irritable',
      'Feeling afraid, as if something awful might happen',
    ],
    riskItem: null,
    bands: [
      { max: 4, label: 'Minimal', tone: 'success' },
      { max: 9, label: 'Mild', tone: 'primary' },
      { max: 14, label: 'Moderate', tone: 'tan' },
      { max: 21, label: 'Severe', tone: 'danger' },
    ],
  },
];

const consent = (key: string, roles: string[], required: boolean, title: string, summary: string, titleAr: string, summaryAr: string) => ({
  id: `consent_${key}_1`, key, version: 1, status: 'published', required, roles, title, summary, titleAr, summaryAr,
  publishedAt: '@iso:0:0:00', publishedBy: 'system', changeNote: 'Initial version (from the app)',
});

const consentDocuments = [
  consent('terms', ['client', 'pro', 'org', 'admin'], true, 'Terms of Service',
    'The rules for using Shift & Thrive, including bookings, payments, cancellations and acceptable use. Shift & Thrive is not an emergency service.',
    'شروط الخدمة', 'قواعد استخدام Shift & Thrive، بما في ذلك الحجوزات والمدفوعات والإلغاء والاستخدام المقبول. Shift & Thrive ليست خدمة طوارئ.'),
  consent('privacy', ['client', 'pro', 'org', 'admin'], true, 'Privacy Policy',
    'What personal data we collect, why, how long we keep it, and your rights to access, correct, export and delete it.',
    'سياسة الخصوصية', 'ما البيانات الشخصية التي نجمعها ولماذا، ومدة الاحتفاظ بها، وحقك في الوصول إليها وتصحيحها وتصديرها وحذفها.'),
  consent('dataProcessing', ['client', 'pro'], true, 'Processing of health data',
    'Moods, journal entries, assessments and session notes are health data. We store them securely and only use them to provide your care.',
    'معالجة البيانات الصحية', 'المزاج ومذكرات اليوميات والتقييمات وملاحظات الجلسات بيانات صحية. نخزنها بأمان ونستخدمها فقط لتقديم رعايتك.'),
  consent('telehealth', ['client', 'pro'], true, 'Telehealth consent',
    'Online sessions happen over video. Connections are encrypted, sessions are never recorded without consent, and you can switch to in-person where offered.',
    'الموافقة على الرعاية عن بُعد', 'تتم الجلسات عبر الإنترنت بالفيديو. الاتصالات مشفرة، ولا تُسجَّل الجلسات دون موافقتك، ويمكنك اختيار الجلسات الحضورية متى توفرت.'),
  consent('conduct', ['pro'], true, 'Professional code of conduct',
    'You confirm you hold a valid license, will follow your professional ethics code, keep client records confidential and respond to risk appropriately.',
    'مدونة السلوك المهني', 'تؤكد أنك تحمل ترخيصاً سارياً، وستلتزم بأخلاقيات مهنتك، وتحافظ على سرية سجلات العملاء، وتتعامل مع المخاطر بشكل مناسب.'),
  consent('dpa', ['org'], true, 'Data processing agreement',
    'Your organization only ever sees anonymised, aggregated usage. Individual members’ sessions and wellbeing data are never shared with you.',
    'اتفاقية معالجة البيانات', 'لا ترى مؤسستك سوى بيانات استخدام مجمّعة ومجهولة الهوية. لا تتم مشاركة جلسات الأعضاء أو بياناتهم النفسية معك أبداً.'),
  consent('marketing', ['client', 'pro', 'org'], false, 'Product updates by email',
    'Occasional news about new features and workshops. Unsubscribe anytime.',
    'تحديثات المنتج عبر البريد', 'أخبار عرضية عن الميزات الجديدة وورش العمل. يمكنك إلغاء الاشتراك في أي وقت.'),
  consent('research', ['client', 'pro'], false, 'Anonymised research',
    'Allow fully anonymised, aggregated data to help improve mental-health care. No one can identify you.',
    'أبحاث مجهولة الهوية', 'السماح باستخدام بيانات مجمّعة ومجهولة الهوية تماماً لتحسين رعاية الصحة النفسية. لا يمكن لأحد التعرف عليك.'),
];

const noteTemplates = [
  {
    id: 'soap', label: 'SOAP', kind: 'note', order: 0, active: true,
    skeleton: 'S (Subjective):\n\nO (Objective):\n\nA (Assessment):\n\nP (Plan):\n',
    body: 'SOAP note — {{clientName}} — {{date}}\n\nS (Subjective): {{observations|…}}\n\nO (Objective): Client presented as engaged; affect and presentation to be reviewed.\n\nA (Assessment): {{interventions|Progress toward treatment goals reviewed.}}\n\nP (Plan): {{plan|…}}',
  },
  {
    id: 'dap', label: 'DAP', kind: 'note', order: 1, active: true,
    skeleton: 'D (Data):\n\nA (Assessment):\n\nP (Plan):\n',
    body: "DAP note — {{clientName}} — {{date}}\n\nD (Data): {{observations|…}}\nInterventions: {{interventions|…}}\n\nA (Assessment): Client's response to interventions and progress toward goals.\n\nP (Plan): {{plan|…}}",
  },
  {
    id: 'birp', label: 'BIRP', kind: 'note', order: 2, active: true,
    skeleton: 'B (Behavior):\n\nI (Intervention):\n\nR (Response):\n\nP (Plan):\n',
    body: "BIRP note — {{clientName}} — {{date}}\n\nB (Behavior): {{observations|…}}\n\nI (Intervention): {{interventions|…}}\n\nR (Response): Client's response to the intervention.\n\nP (Plan): {{plan|…}}",
  },
  {
    id: 'progress', label: 'Progress summary', kind: 'draft', order: 3, active: true,
    body: 'Progress summary — {{clientName}}\nPrepared {{date}}\n\nPresenting concerns and current status:\n{{observations|…}}\n\nInterventions used to date:\n{{interventions|…}}\n\nProgress toward goals:\n…\n\nRecommendations / next steps:\n{{plan|…}}',
  },
  {
    id: 'treatment', label: 'Treatment plan', kind: 'draft', order: 4, active: true,
    body: 'Treatment plan outline — {{clientName}}\n{{date}}\n\n1. Presenting problem:\n{{observations|…}}\n\n2. Goals (SMART):\n- …\n- …\n\n3. Planned interventions:\n{{interventions|…}}\n\n4. Frequency & duration:\nWeekly sessions, review in 8 weeks.\n\n5. Measures:\nPHQ-9 / GAD-7 at baseline and every 4 weeks.\n\n6. Plan:\n{{plan|…}}',
  },
  {
    id: 'referral', label: 'Referral letter', kind: 'draft', order: 5, active: true,
    body: "{{date}}\n\nDear colleague,\n\nI am writing to refer {{clientName}}, whom I have been seeing for psychological support.\n\nReason for referral:\n{{observations|…}}\n\nWork completed so far:\n{{interventions|…}}\n\nRequested support:\n{{plan|…}}\n\nThe client has consented to this referral. Please don't hesitate to contact me.\n\nKind regards,\n{{proName}}",
  },
  {
    id: 'reminder', label: 'Reminder message', kind: 'draft', order: 6, active: true,
    body: 'Hi {{clientFirstName}},\n\nThis is a friendly reminder of your upcoming session{{nextSession| }}. {{plan|Please let me know if you need to reschedule at least 24 hours in advance.}}\n\nWarm regards,\n{{proName}}',
  },
];

const TOOLS = {
  breathing: "Let's try box breathing together 🌿\n\n1. Breathe in through your nose for 4 seconds\n2. Hold for 4 seconds\n3. Breathe out slowly for 4 seconds\n4. Hold for 4 seconds\n\nRepeat 4–5 rounds. Notice your shoulders softening. How do you feel afterwards?",
  grounding: "Here's the 5-4-3-2-1 grounding exercise:\n\n• 5 things you can see\n• 4 things you can touch\n• 3 things you can hear\n• 2 things you can smell\n• 1 thing you can taste\n\nTake your time with each one. It gently brings your attention back to the present.",
  thoughtRecord: 'A thought record can help untangle a difficult moment:\n\n1. Situation — what happened? (who, where, when)\n2. Feelings — name them and rate 0–100\n3. Automatic thought — what went through your mind?\n4. Evidence for the thought\n5. Evidence against it\n6. A more balanced thought\n7. Re-rate your feelings\n\nWould you like to walk through step 1 with me now?',
  activation: 'Behavioural activation is a simple, powerful tool: when mood is low, small actions come first and motivation follows.\n\nPick one small, doable activity for today — a 10-minute walk, a shower, texting a friend, tidying one surface. Schedule it for a specific time. Afterwards, notice your mood even if the change is small. What could your one thing be?',
  breathing478: "Try 4-7-8 breathing:\n\n• Inhale quietly through your nose for 4\n• Hold for 7\n• Exhale fully through your mouth for 8\n\nDo 4 cycles. It's especially helpful before sleep.",
};

const REFLECTIONS = [
  'What is one moment from today you would like to remember?',
  'What drained your energy today, and what gave you energy?',
  'What is something you handled better than you expected recently?',
  'If you could tell your morning self one thing, what would it be?',
  'What are you grateful for right now — even something very small?',
];

const rule = (order: number, label: string, pattern: string, replies: string[]) => ({ id: `mirror_${order}`, order, label, pattern, replies, active: true });

const mirrorRules = [
  rule(0, 'Anxiety', 'anxious|anxiety|panic|nervous|on edge|worr', [`It makes sense to feel anxious sometimes — your body is trying to protect you. Let's slow things down for a moment.\n\n${TOOLS.breathing}`]),
  rule(1, 'Stress', 'stress|overwhelm|too much|burn ?out|pressure', [`That sounds like a lot to carry. When everything feels urgent, it can help to write down every task, then circle just one you can do in the next hour.\n\nWould a quick grounding exercise help first?\n\n${TOOLS.grounding}`]),
  rule(2, 'Low mood', 'sad|down|depress|low|empty|hopeless|unmotivated', [`I'm sorry you're feeling low. Those feelings are real and they deserve care, not judgement.\n\n${TOOLS.activation}`]),
  rule(3, 'Sleep', "sleep|insomnia|can'?t sleep|tired", [`Rest matters so much for how we feel. A steady wake-up time, less screen light in the last hour, and a wind-down routine can help.\n\n${TOOLS.breathing478}`]),
  rule(4, 'CBT tools', 'cbt|tool|technique|exercise|skill', [TOOLS.thoughtRecord, TOOLS.grounding, TOOLS.activation, TOOLS.breathing]),
  rule(5, 'Grounding', 'ground|calm down|breath', [TOOLS.grounding, TOOLS.breathing, TOOLS.breathing478]),
  rule(6, 'Process a situation', 'process|situation|happened|argument|fight|conflict', ["I'm here to listen. Let's take it step by step.\n\nWhat happened, in a few sentences? Try to describe it like a camera would — just the facts. Then we can look at the feelings and thoughts that came with it."]),
  rule(7, 'Reflection', 'reflect|journal|today|day was', REFLECTIONS.map((r) => `Let's take a quiet moment for reflection 🌅\n\n${r}`)),
  rule(8, 'Anger', 'angry|anger|frustrat|annoyed|irritat', ['Anger often tells us that something important to us was crossed. Before reacting, try pausing for 90 seconds — the physical surge usually peaks and fades in that time.\n\nWhat do you think the anger is protecting?']),
  rule(9, 'Loneliness', 'lonely|alone|isolat', ['Feeling lonely is painful, and it\'s more common than it seems. Is there one person you could send a simple message to today — even just "thinking of you"?\n\nSmall connections count.']),
  rule(10, 'Thanks', 'thank|thanks|helpful|better', ["I'm really glad that helped. Remember — progress isn't a straight line, and you're showing up for yourself. 💙"]),
  rule(11, 'Find a professional', 'therapist|psychologist|psychiatrist|professional|session', ['Talking with a professional can make a real difference. You can browse psychologists and psychiatrists in Find My Match and book a session that suits you.']),
  rule(12, 'Greeting', '^(hi|hello|hey|salam|marhaba)\\b', ['Hi {{name}} 👋 How are you feeling right now?']),
];

const crisisLines = [
  { id: 'crisis_lb_112', country: 'LB', name: 'Emergency services', detail: 'Immediate danger to life', phone: '112', primary: false, order: 0, active: true },
  { id: 'crisis_lb_embrace', country: 'LB', name: 'Embrace Lifeline (Lebanon)', detail: 'Emotional support & suicide prevention, 24/7', phone: '1564', primary: true, order: 1, active: true },
  { id: 'crisis_all_directory', country: '*', name: 'International directory', detail: 'Find a helpline in your country', url: 'https://findahelpline.com', primary: false, order: 99, active: true },
];

const promoCodes = [
  { id: 'promo_thrive10', code: 'THRIVE10', description: '10% off (from the app)', kind: 'percent', value: 10, appliesTo: ['sessions', 'marketplace'], active: true, redemptions: 0 },
];

const settings = [
  {
    id: 'platform', currency: 'USD', platformFee: 0, marketplaceCommissionRate: null, sessionCommissionRate: null, defaultCountry: 'LB', supportEmail: 'support@shiftandthrive.app',
  },
  {
    id: 'mirror',
    crisisPatterns: [
      'kill(ing)? my ?self', 'suicid', 'end(ing)? (my|it all|my life)', 'self[- ]?harm', 'hurt(ing)? my ?self',
      'cut(ting)? my ?self', "(don'?t|do not) want to (live|be alive|exist)", 'better off dead', 'no reason to live',
      'want to die', 'overdose', 'take my (own )?life',
    ],
    crisisReply: "I'm really sorry you're feeling this way, and I'm glad you told me. You deserve support right now from a real person.\n\nIf you're in immediate danger, please call emergency services. You can also reach a crisis line — tap \"Get help now\" below. You don't have to go through this alone. 💙",
    quickPrompts: ["I'm feeling anxious", 'Help me process a situation', 'Daily reflection', 'Give me a CBT tool', 'Set a personal goal'],
    fallbacks: [
      'Thank you for sharing that with me. How did that make you feel?',
      'I hear you. What feels most important about this for you right now?',
      'That sounds meaningful. What would you like to happen next?',
      "Let's stay with that for a moment. Where do you notice it in your body?",
      'What would you say to a close friend who told you this?',
    ],
  },
  {
    id: 'matching',
    specialties: [
      'Anxiety, stress & worry', 'Depression & low mood', 'Trauma & PTSD', 'Relationships & attachment',
      'Self-esteem & confidence', 'Emotional regulation & anger', 'Grief & loss', 'Eating disorders & body image',
      'OCD & intrusive thoughts', 'ADHD & attention difficulties', 'Family & parenting', 'Life transitions & personal growth',
    ],
    services: ['Individual therapy', 'Couples therapy', 'Family therapy', 'Child or adolescent therapy', 'Psychological assessment', 'Psychiatric consultation'],
    languages: ['English', 'Arabic', 'French', 'Spanish'],
    modalities: [
      { value: 'CBT', label: 'CBT', detail: 'Structured, practical tools and exercises' },
      { value: 'Psychodynamic', label: 'Psychodynamic', detail: 'Exploring emotions and past experiences' },
      { value: 'ACT', label: 'ACT', detail: 'Acceptance, values and psychological flexibility' },
      { value: 'DBT', label: 'DBT', detail: 'Emotional regulation and coping skills' },
      { value: 'Integrative', label: 'Integrative', detail: 'Combining different therapeutic approaches' },
    ],
    ageGroups: [
      { value: 'children', label: 'Children (under 12)' },
      { value: 'adolescents', label: 'Adolescents (12–17)' },
      { value: 'young-adults', label: 'Young adults (18–25)' },
      { value: 'adults', label: 'Adults (26–59)' },
      { value: 'older-adults', label: 'Older adults (60+)' },
    ],
    questions: [
      { key: 'concerns', title: 'What would you like support with?', hint: 'Select up to 3.' },
      { key: 'service', title: 'What type of therapy or support are you looking for?' },
      { key: 'gender', title: 'Do you have a preferred therapist gender?' },
      { key: 'ageGroup', title: 'What age group is therapy for?' },
      { key: 'language', title: 'Which language would you prefer for your sessions?' },
      { key: 'mode', title: 'How would you prefer to attend your sessions?' },
      { key: 'budget', title: 'What is your budget per session?' },
      { key: 'approach', title: 'What therapeutic approach would you prefer?' },
    ],
  },
];

const messageTemplates = [
  { id: 'tpl_maintenance', name: 'Planned maintenance', title: 'Short maintenance tonight', body: 'Hi {{name}}, Shift & Thrive will be unavailable for about 30 minutes tonight from 11 PM. Sessions are not affected.' },
  { id: 'tpl_new_feature', name: 'New feature', title: 'Something new in Shift & Thrive', body: 'Hi {{name}}, we just added something we think you’ll like. Open the app to take a look.', link: '/' },
  { id: 'tpl_profile', name: 'Therapists: update availability', title: 'Keep your availability up to date', body: 'Hi {{name}}, clients book from your calendar. Please check your availability for the coming weeks.', link: '/pro/calendar' },
];

export const CONTENT_DEFAULTS: Record<string, Record<string, unknown>[]> = {
  assessmentDefinitions, consentDocuments, noteTemplates, mirrorRules, crisisLines, promoCodes, settings, messageTemplates,
};
