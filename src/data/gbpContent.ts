// Authoritative trilingual content and layout metadata ported verbatim from reference/app.js

export type LangIndex = 0 | 1 | 2;

export const LANG_CODES: readonly ['mr', 'hi', 'en'] = ['mr', 'hi', 'en'];
export const LANG_LABELS: readonly string[] = ['मराठी', 'हिन्दी', 'English'];

export const SECTION_IDS = [
  'home',
  'darbar',
  'guide',
  'services',
  'work',
  'about',
  'office',
  'team',
] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export const SECTION_NAMES: readonly string[] = [
  'मुख्यपृष्ठ|होम|Home',
  'जनता दरबार|जनता दरबार|Janata Darbar',
  'सहभाग|भागीदारी|How to take part',
  'नागरी सेवा|नागरिक सेवाएँ|Services',
  'विकास|विकास|Priorities',
  'परिचय|परिचय|About',
  'संपर्क|संपर्क|Contact',
  'JOIN #TEAMGBP007',
];

export const SCHEDULE_LABEL = 'वेळापत्रक पाहा|समय-सारणी देखें|View schedule';
export const NEXT_DARBAR_EMPTY =
  'पुढील जनता दरबाराची तारीख अद्याप जाहीर झालेली नाही.|अगले जनता दरबार की तारीख अभी घोषित नहीं हुई है।|The next Janata Darbar date has yet to be announced.';

export const SOCIAL_INSTAGRAM_URL =
  'https://www.instagram.com/gbp007_ganeshbalkrishnapatil/';
export const SOCIAL_HANDLE = '@gbp007_ganeshbalkrishnapatil';
export const VVMC_URL = 'https://vvcmc.in/';

export const HERO_COPY = {
  portraitAlt: 'गणेश पाटील|गणेश पाटील|Ganesh Patil',
  role: 'नगरसेवक|पार्षद|Municipal Corporator',
  name: 'गणेश पाटील|गणेश पाटील|Ganesh Patil',
  wardLabel: 'नगरसेवक|नगरसेवक|Corporator',
  wardSubLabel:
    'जिल्हा उपाध्यक्ष भाजपा युवा मोर्चा|जिला उपाध्यक्ष भाजपा युवा मोर्चा|District Vice President, BJYM',
  location: 'प्रभाग क्र. १८ • वसई पूर्व|वार्ड क्र. १८ • वसई पूर्व|Ward 18 • Vasai East',
};

export const ROTATING_LINES: readonly string[] = [
  'लोकांमध्ये, लोकांसोबत|लोगों के बीच, लोगों के साथ|Among the people, alongside them',
  'तुमचा प्रश्न, आपली जबाबदारी|आपका सवाल, हमारी ज़िम्मेदारी|Your concerns, our responsibility',
  'प्रत्येक मुलाला शिक्षणाची संधी|हर बच्चे को पढ़ने का अवसर|A chance to learn for every child',
  'सुरक्षित रस्ते, सुलभ प्रवास|सुरक्षित सड़कें, आसान सफ़र|Safer roads, easier journeys',
];

export interface AccordionItem {
  title: string;
  body: string;
}

export interface ChapterData {
  index: number; // 1..6 corresponding to SECTION_IDS[index]
  id: SectionId;
  flip: boolean;
  heading: string;
  lead: string;
  body: string;
  photoId: number;
  items?: readonly AccordionItem[];
}

export const CHAPTERS: readonly ChapterData[] = [
  {
    index: 1,
    id: 'darbar',
    flip: true,
    heading: 'तुमचा प्रश्न थेट मांडा|अपनी बात सीधे रखें|Raise a concern in person',
    lead: NEXT_DARBAR_EMPTY,
    body: 'तुमच्या परिसरातील अडचण, तिचे ठिकाण आणि ती कधीपासून आहे हे नोंदवून ठेवा. आधी अर्ज केला असल्यास त्याचा क्रमांक सोबत आणा.|अपने इलाके की समस्या, जगह और कब से परेशानी है, यह लिख लें। पहले आवेदन किया हो तो उसका नंबर साथ लाएँ।|Make a note of the issue, its location and when it began. If you have already filed a request, bring its reference number.',
    photoId: 0,
  },
  {
    index: 2,
    id: 'guide',
    flip: false,
    heading: 'भेटीची तयारी|मुलाकात की तैयारी|Plan your visit',
    lead: 'तीन सोप्या टप्प्यांत तुमचा मुद्दा मांडण्याची तयारी करा.|तीन आसान चरणों में अपनी बात रखने की तैयारी करें।|Three steps to help the office understand your request.',
    body: '',
    photoId: 7,
    items: [
      {
        title: 'वेळ आणि ठिकाण तपासा|समय और जगह देखें|Check the time and place',
        body: 'तारीख जाहीर झाल्यावर तुमच्या भागासाठी दिलेली वेळ आणि नोंदणीची माहिती तपासा.|तारीख घोषित होने पर अपने क्षेत्र का समय और पंजीकरण की जानकारी देखें।|When dates are published, check the session for your locality and its registration instructions.',
      },
      {
        title: 'कागदपत्रे तयार ठेवा|कागज़ तैयार रखें|Gather supporting details',
        body: 'अर्जाची प्रत, संदर्भ क्रमांक आणि गरज असल्यास ठिकाणाचा फोटो आणा.|आवेदन की प्रति, संदर्भ संख्या और ज़रूरत हो तो जगह की तस्वीर लाएँ।|Bring a copy of your request, its reference number and a photo of the location if useful.',
      },
      {
        title: 'पुढील टप्पा समजून घ्या|अगला कदम जानें|Ask about follow-up',
        body: 'संबंधित विभाग कोणता आणि पुन्हा कधी संपर्क करावा हे विचारा.|संबंधित विभाग और दोबारा संपर्क करने की तारीख पूछें।|Ask which department handles the issue and when to check back.',
      },
    ],
  },
  {
    index: 3,
    id: 'services',
    flip: true,
    heading: 'आपल्या प्रभागातील सेवा|अपने वार्ड की सेवाएँ|Local services',
    lead: 'तक्रार नोंदवताना कोणती माहिती द्यावी ते पाहा.|शिकायत दर्ज करते समय कौन सी जानकारी दें, जानें।|Choose a service to see which details will help locate the problem.',
    body: '',
    photoId: 11,
    items: [
      {
        title: 'पाणीपुरवठा|जल आपूर्ति|Water supply',
        body: 'परिसर, इमारतीचे नाव आणि पाणी न आलेल्या तारखा नोंदवा.|इलाका, इमारत का नाम और पानी न आने की तारीखें लिखें।|Note your locality, building and the dates when supply was interrupted.',
      },
      {
        title: 'रस्ते आणि पथदिवे|सड़कें और स्ट्रीट लाइट|Roads and streetlights',
        body: 'जवळची खूण, रस्त्याचे नाव आणि शक्य असल्यास खांब क्रमांक द्या.|नज़दीकी पहचान, सड़क का नाम और उपलब्ध हो तो खंभे का नंबर दें।|Include a landmark, street name and pole number if available.',
      },
      {
        title: 'स्वच्छता आणि कचरा|सफ़ाई और कचरा|Waste collection',
        body: 'कचरा साचलेले नेमके ठिकाण आणि शेवटची उचल कधी झाली ते सांगा.|कचरा जमा होने की जगह और आखिरी बार कचरा कब उठा, बताएं।|Give the exact location and the last collection date if known.',
      },
    ],
  },
  {
    index: 4,
    id: 'work',
    flip: false,
    heading: 'उद्याच्या वसईसाठी|वसई के बेहतर कल के लिए|Priorities for Vasai East',
    lead: 'प्रभागासाठी प्रस्तावित प्राधान्यक्रम|वार्ड के लिए प्रस्तावित प्राथमिकताएँ|Proposed priorities for the ward',
    body: '',
    photoId: 6,
    items: [
      {
        title: 'शिक्षणाची संधी|शिक्षा के अवसर|Education',
        body: 'विद्यार्थ्यांना जवळच अभ्यासिका आणि शाळेपर्यंत सुरक्षित मार्ग मिळावेत.|विद्यार्थियों को पास में पढ़ने की जगह और स्कूल तक सुरक्षित रास्ता मिले।|Identify where students need local study spaces and safer routes to school.',
      },
      {
        title: 'मूलभूत सुविधा|बुनियादी सुविधाएँ|Infrastructure',
        body: 'पावसात पाणी साचणारे रस्ते आणि अंधारे चौक ओळखणे.|बारिश में जलभराव वाली सड़कों और अंधेरे चौराहों की पहचान करना।|Map flood-prone roads and poorly lit crossings with residents.',
      },
      {
        title: 'युवकांसाठी दिशा|युवाओं के लिए मार्गदर्शन|Youth opportunities',
        body: 'स्थानिक तरुणांना कौशल्य प्रशिक्षणाची माहिती सहज मिळावी.|युवाओं को कौशल प्रशिक्षण की जानकारी आसानी से मिले।|Make local skills training opportunities easier for young people to find.',
      },
    ],
  },
  {
    index: 5,
    id: 'about',
    flip: true,
    heading: 'तरुणाईची उमेद, वसई पूर्वची जबाबदारी|युवा सोच, वसई पूर्व की ज़िम्मेदारी|A young voice for Vasai East',
    lead: 'मुलांना शाळेत जाताना सुरक्षित रस्ता मिळावा, प्रत्येक घराला वेळेवर पाणी मिळावं आणि तरुणांना शिकण्याच्या नव्या संधी मिळाव्यात. गणेश पाटील यांच्या दृष्टीने प्रभागाच्या विकासाची सुरुवात या रोजच्या गरजांपासून होते.|बच्चों के लिए स्कूल का रास्ता सुरक्षित हो, घरों में समय पर पानी आए और युवाओं को आगे पढ़ने के अवसर मिलें। गणेश पाटील के लिए वार्ड के विकास की शुरुआत इन्हीं रोज़मर्रा की ज़रूरतों से होती है।|For Ganesh Patil, progress in Ward 18 starts with the things families count on every day. Children should have a safe route to school, homes should have a reliable water supply, and young people should have opportunities to keep learning.',
    body: '',
    photoId: 19,
  },
  {
    index: 6,
    id: 'office',
    flip: false,
    heading: 'जनसंपर्क कार्यालय|जनसंपर्क कार्यालय|Constituency office',
    lead: 'प्रभाग क्र. १८ • वसई पूर्व|वार्ड क्र. १८ • वसई पूर्व|Ward 18 • Vasai East',
    body: 'कार्यालयाचा पत्ता आणि भेटीची वेळ अद्याप निश्चित केलेली नाही. नागरी सेवांसाठी वसई विरार शहर महानगरपालिकेच्या संकेतस्थळाला भेट द्या.|कार्यालय का पता और मुलाकात का समय अभी उपलब्ध नहीं हैं। नागरिक सेवाओं के लिए वसई विरार नगर निगम की वेबसाइट देखें।|Office address and visiting hours are awaiting confirmation. For municipal services, visit the Vasai Virar City Municipal Corporation website.',
    photoId: 1,
  },
];

export const ACTION_LABELS = {
  prepareVisit: 'कशी तयारी करावी?|कैसे तैयारी करें?|Prepare for your visit',
  visitVvmc: 'महानगरपालिका|नगर निगम|Visit VVMC',
  followInstagram: 'इन्स्टाग्रामवर फॉलो करा|इंस्टाग्राम पर फ़ॉलो करें|Follow on Instagram',
  photoLabel: 'छायाचित्र|तस्वीर|Photo',
  teamMotto: 'लोकांमध्ये, लोकांसोबत|लोगों के बीच, लोगों के साथ|Among the people, alongside them',
  teamBody:
    'वसई पूर्वमधील भेटीगाठी, स्थानिक उपक्रम आणि जनता दरबाराच्या माहितीसाठी इन्स्टाग्रामवर फॉलो करा.|वसई पूर्व की मुलाकातों, स्थानीय कार्यक्रमों और जनता दरबार की जानकारी के लिए इंस्टाग्राम पर फ़ॉलो करें।|Follow Ganesh Patil for community events, neighbourhood visits and Janata Darbar updates in Vasai East.',
};

export const DESKTOP_NAV_INDICES = [0, 5, 1, 4, 6] as const;
export const FOOTER_NAV_INDICES = [5, 1, 3, 4, 6] as const;

export const DOCK_ITEMS = [
  {
    index: 0,
    label: 'मुख्यपृष्ठ|होम|Home',
    path: 'M3 10L12 3l9 7v11h-6v-7H9v7H3Z',
  },
  {
    index: 3,
    label: 'सेवा|सेवाएँ|Services',
    path: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  },
  {
    index: 1,
    label: 'दरबार|दरबार|Darbar',
    path: 'M4 5h16v16H4ZM4 10h16M8 3v5M16 3v5M8 15l3 3 5-5',
  },
  {
    index: 4,
    label: 'विकास|विकास|Priorities',
    path: 'M3 21V10h5v11M10 21V4h5v17M17 21V7h4v14M2 21h20',
  },
  {
    index: 6,
    label: 'संपर्क|संपर्क|Contact',
    path: 'M12 22C8 18 4 14 4 10a8 8 0 1 1 16 0c0 4-4 8-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  },
] as const;

export const GALLERY_ORDER: readonly number[] = [
  6, 13, 11, 21, 0, 9, 14, 22, 7, 20, 10, 12, 16, 2, 3, 4, 5, 8, 15, 17, 19, 1, 18,
];

export const FOOTER_FAN_PHOTO_IDS: readonly number[] = [11, 13, 6, 21, 1];

export const WIDE_PHOTO_IDS: readonly number[] = [0, 1, 6, 11, 14, 16];

export interface WallRowConfig {
  ids: readonly number[];
  durationSec: number;
  delaySec: number;
}

export const WALL_ROWS: readonly WallRowConfig[] = [
  { ids: [0, 13, 6, 22, 1, 5], durationSec: 55, delaySec: -1 },
  { ids: [9, 11, 20, 15, 14, 8], durationSec: 62, delaySec: -58 },
  { ids: [2, 7, 16, 10, 18, 3], durationSec: 53, delaySec: -3 },
  { ids: [21, 12, 4, 19, 17], durationSec: 60, delaySec: -59 },
];

export const UI_LABELS = {
  language: 'Language',
  menu: 'Menu',
  close: 'Close',
  scrollDown: 'Scroll down',
  backToTop: 'Back to top',
  previous: 'Previous',
  next: 'Next',
  mobileNav: 'Mobile navigation',
  primaryNav: 'Primary navigation',
};

export const OFFICE_MAP_URL = 'https://maps.app.goo.gl/V5y8kWTCHyaKK3Mb8';

export interface CivicCategoryOption {
  value: string;
  label: string;
}

export const COMPLAINT_CATEGORIES: readonly CivicCategoryOption[] = [
  { value: 'Water supply', label: 'पाणीपुरवठा|जल आपूर्ति|Water supply' },
  { value: 'Roads and potholes', label: 'रस्ते व खड्डे|सड़कें और गड्ढे|Roads and potholes' },
  { value: 'Drainage and sewerage', label: 'गटार व सांडपाणी|नाली और सीवरेज|Drainage and sewerage' },
  { value: 'Waste collection', label: 'स्वच्छता व कचरा|सफ़ाई और कचरा|Waste collection' },
  { value: 'Streetlights', label: 'पथदिवे|स्ट्रीट लाइट|Streetlights' },
  { value: 'Encroachment', label: 'अतिक्रमण|अतिक्रमण|Encroachment' },
  { value: 'Public safety', label: 'सार्वजनिक सुरक्षा|सार्वजनिक सुरक्षा|Public safety' },
  { value: 'Parks and gardens', label: 'उद्याने व मैदाने|उद्यान और बगीचे|Parks and gardens' },
  { value: 'Public health and sanitation', label: 'सार्वजनिक आरोग्य व स्वच्छता|जन स्वास्थ्य और स्वच्छता|Public health and sanitation' },
  { value: 'Education', label: 'शिक्षण|शिक्षा|Education' },
  { value: 'Youth facilities', label: 'युवा सुविधा|युवा सुविधाएँ|Youth facilities' },
  { value: 'Senior citizen support', label: 'ज्येष्ठ नागरिक सहाय्य|वरिष्ठ नागरिक सहायता|Senior citizen support' },
  { value: 'Municipal documentation', label: 'महानगरपालिका कागदपत्रे|नगर निगम दस्तावेज़|Municipal documentation' },
  { value: 'Certificates and applications', label: 'दाखले व अर्ज|प्रमाण-पत्र और आवेदन|Certificates and applications' },
  { value: 'Other', label: 'इतर|अन्य|Other' },
];

export const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  Booked: 'नोंदणी पूर्ण|बुक हो गया|Booked',
  'Checked in': 'उपस्थित|चेक-इन|Checked in',
  Called: 'बोलावले आहे|बुलाया गया|Called',
  'In meeting': 'भेट सुरू|मुलाकात जारी|In meeting',
  Completed: 'पूर्ण|पूर्ण|Completed',
  Absent: 'अनुपस्थित|अनुपस्थित|Absent',
  Cancelled: 'रद्द|रद्द|Cancelled',
};

export const COMPLAINT_STATUS_LABELS: Record<string, string> = {
  Received: 'प्राप्त|प्राप्त|Received',
  Review: 'तपासणीत|समीक्षाधीन|Under review',
  Assigned: 'विभागास सुपूर्द|विभाग को सौंपा|Assigned',
  Forwarded: 'पुढे पाठवले|आगे भेजा गया|Forwarded',
  Progress: 'काम सुरू|कार्य प्रगति पर|In progress',
  InfoRequired: 'अधिक माहिती हवी|अतिरिक्त जानकारी चाहिए|More info needed',
  Resolved: 'निराकरण झाले|समाधान हुआ|Resolved',
  Closed: 'बंद|बंद|Closed',
  Reopened: 'पुन्हा उघडले|पुनः खोला गया|Reopened',
};

export const SESSION_STATE_LABELS: Record<string, string> = {
  draft: 'मसुदा|ड्राफ़्ट|Draft',
  published: 'नोंदणी सुरू|पंजीकरण खुला|Open',
  paused: 'तात्पुरते थांबवले|अस्थायी रूप से रोका गया|Paused',
  full: 'क्षमता पूर्ण|सीटें भर गईं|Full',
  closed: 'नोंदणी बंद|पंजीकरण बंद|Closed',
  postponed: 'पुढे ढकलले|स्थगित|Postponed',
  cancelled: 'रद्द|रद्द|Cancelled',
  completed: 'संपन्न|संपन्न|Completed',
};

export const CITIZEN_LABELS = {
  bookAppointment: 'भेटीची नोंदणी करा|भेंट बुक करें|Book Appointment',
  registerComplaint: 'तक्रार नोंदवा|शिकायत दर्ज करें|Register Complaint',
  trackApplication: 'अर्जाची स्थिती तपासा|आवेदन स्थिति देखें|Track Application',
  myRegistrations: 'माझ्या नोंदी|मेरे पंजीकरण|My Registrations',
  liveTokenDisplay: 'थेट टोकन स्क्रीन|लाइव टोकन डिस्प्ले|Live Token Display',
  privacyNotice: 'गोपनीयता सूचना|गोपनीयता सूचना|Privacy notice',
  offlineBanner:
    'तुम्ही सध्या ऑफलाइन आहात. जतन केलेले विभाग उपलब्ध आहेत; नोंदणी व स्थिती तपासणीसाठी इंटरनेट आवश्यक आहे.|आप अभी ऑफ़लाइन हैं। सहेजे गए विभाग उपलब्ध हैं; पंजीकरण और स्थिति जाँचने के लिए इंटरनेट ज़रूरी है।|You are offline. Saved sections remain available; an internet connection is required to submit or track requests.',
};

