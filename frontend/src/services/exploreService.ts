import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { APP_CONFIG } from '../config/env';
import { CacheService } from './cacheService';
import { ExploreItem } from '../types';

const SAVED_EXPLORE_KEY = '@cit_library_saved_explore_v1';

const EXPLORE_FEED: ExploreItem[] = [
  {
    id: 'pod-ai-agents-2026',
    type: 'podcast',
    title: 'Inside Campus AI: Building Local Study Copilots Without Cloud Costs',
    clubName: 'AI & Data Society',
    author: 'Hosted by Rhea Menon & Karthik V.',
    publishedAt: 'Dec 12, 2026',
    durationOrReadTime: '22 min listen',
    category: 'AI & Systems',
    accentColor: '#0284c7',
    featured: true,
    summary:
      'A deep dive into quantized small language models, vector search over lecture PDFs, and how CIT students run study assistants on mid-range laptops.',
    content: [
      'In this episode, the AI & Data Society breaks down how to build a private, offline-first study assistant using quantized 3B–7B models and lightweight embeddings.',
      'We compare retrieval strategies across textbook chapters, explain why chunk overlap matters for engineering formulas, and share benchmarks tested on campus lab machines.'
    ],
    highlights: [
      '02:15 — Why 4-bit quantization keeps 92% recall on CS & ECE textbooks',
      '09:40 — Structuring PDF chunks so equations do not split mid-derivation',
      '15:20 — Open-source tools you can clone from the club repo this week'
    ]
  },
  {
    id: 'blog-ros2-slam',
    type: 'blog',
    title: 'How Our Rover Navigated the Quad: Lessons From ROS 2 & LiDAR SLAM',
    clubName: 'Robotics & Mechatronics Guild',
    author: 'Arjun Krishnan',
    publishedAt: 'Dec 10, 2026',
    durationOrReadTime: '6 min read',
    category: 'Robotics',
    accentColor: '#0d9488',
    summary:
      'What broke during our first outdoor autonomous run, how we tuned wheel odometry covariance, and the exact sensor fusion pipeline we settled on.',
    content: [
      'When we first took our differential-drive rover out of the indoor lab onto the campus walkway, our map drifted by nearly three meters within twenty seconds. Smooth tile floors had masked wheel slip that rough paver stones immediately exposed.',
      'To stabilize localization, we fused IMU yaw rates with 2D LiDAR scan matching using an Extended Kalman Filter before feeding pose estimates into Nav2. Adjusting the process noise covariance for angular velocity cut heading drift by more than 70%.',
      'If you are starting with autonomous mobile robots this semester, check out the Robotics & Control titles in North Shelf 4 and drop by our Friday build sessions in Lab 301.'
    ],
    highlights: [
      'Always calibrate wheel radius on the actual surface you plan to navigate',
      'Fusing IMU yaw rate prevents LiDAR scan-matching flips on repetitive corridors',
      'Log rosbag2 topics early so tuning can happen offline without draining LiPo packs'
    ]
  },
  {
    id: 'pod-systems-interview',
    type: 'podcast',
    title: 'Cracking Low-Latency Systems: From Operating Systems Class to Production',
    clubName: 'CIT Coding Club',
    author: 'Hosted by Devika S. & Pranav R.',
    publishedAt: 'Dec 08, 2026',
    durationOrReadTime: '18 min listen',
    category: 'Systems',
    accentColor: '#4f46e5',
    summary:
      'Final-year seniors share how core OS concepts—page caches, lock-free queues, and epoll—show up in real backend interviews and hackathons.',
    content: [
      'Many students treat Operating Systems and Computer Networks as pure exam theory, only to realize in systems interviews that every bottleneck traces back to memory hierarchy and syscalls.',
      'We walk through three concrete debugging stories from summer internships, including why a seemingly harmless JSON logger stalled an entire worker pool.'
    ],
    highlights: [
      '03:10 — Visualizing L1/L2 cache misses in tight array vs linked-list loops',
      '08:55 — Backpressure patterns when consumers are slower than producers',
      '14:30 — Recommended reading from North Shelf 1 (CSE) for systems prep'
    ]
  },
  {
    id: 'blog-pcb-design',
    type: 'blog',
    title: 'Your First 4-Layer PCB in KiCad: Ground Planes, Vias & Common Pitfalls',
    clubName: 'IEEE Student Branch',
    author: 'Sneha Natarajan',
    publishedAt: 'Dec 06, 2026',
    durationOrReadTime: '5 min read',
    category: 'Hardware',
    accentColor: '#d97706',
    summary:
      'Moving beyond messy breadboards: a practical checklist for stackups, decoupling capacitors, and DRC checks before sending Gerbers to fab.',
    content: [
      'Every hardware project hits a wall on a solderless breadboard—loose jumper wires, ground bounce, and mysterious I2C hangs. Jumping to a 4-layer PCB is far less intimidating than it looks.',
      'Using a Signal / GND / Power / Signal stackup gives every high-speed trace a continuous reference plane directly underneath it, cutting EMI and simplifying routing dramatically.',
      'Before exporting Gerbers, run a final checklist: verify crystal load caps sit right next to the MCU pins, check silkscreen polarity markers on every diode, and confirm drill sizes meet your fab house minimums.'
    ],
    highlights: [
      'Place 100nF decoupling capacitors within 3mm of every IC power pin',
      'Never route high-speed clock lines across a split ground plane',
      'Use thermal reliefs on ground pads so hand-soldering stays effortless'
    ]
  },
  {
    id: 'pod-design-critique',
    type: 'podcast',
    title: 'Why Good Engineering Tools Fail Without Thoughtful UX',
    clubName: 'Aero & Design Club',
    author: 'Hosted by Meera Iyer',
    publishedAt: 'Dec 04, 2026',
    durationOrReadTime: '15 min listen',
    category: 'Design',
    accentColor: '#e11d48',
    summary:
      'Exploring typography, cognitive load, and tactile feedback in developer tools, flight dashboards, and student-built mobile apps.',
    content: [
      'Engineers often obsess over backend latency while shipping interfaces cluttered with redundant borders, tiny hit targets, and unreadable status text.',
      'In this conversation, we dissect three student projects and show how spacing, typographic weight, and clear visual hierarchy transform usability without adding a single extra feature.'
    ],
    highlights: [
      '01:50 — Removing boxes and borders to let whitespace group content naturally',
      '07:20 — Designing for one-handed mobile reachability and quick scanning',
      '12:05 — Color contrast rules that keep interfaces calm yet legible'
    ]
  },
  {
    id: 'blog-technical-writing',
    type: 'blog',
    title: 'The Art of the Engineering Postmortem: Writing Docs People Actually Read',
    clubName: 'Literary & Debate Society',
    author: 'Rohan Deshmukh',
    publishedAt: 'Dec 01, 2026',
    durationOrReadTime: '4 min read',
    category: 'Communication',
    accentColor: '#7c3aed',
    summary:
      'Clear writing is clear thinking. How concise READMEs, architecture logs, and blameless postmortems multiply a team’s velocity.',
    content: [
      'The best codebases in the world fail new contributors when their documentation reads like an afterthought. Good technical writing respects the reader’s time by putting conclusions and architecture first.',
      'Start every design doc with a three-sentence problem statement, state the trade-offs you rejected and why, and keep diagrams honest to the actual code.',
      'Whether you are pitching a club project or documenting a lab experiment, writing concisely is one of the highest-leverage skills you can build on campus.'
    ],
    highlights: [
      'Lead with the decision and context before diving into implementation details',
      'Document rejected alternatives so future teammates do not repeat them',
      'Keep paragraphs short and scannable with concrete examples'
    ]
  }
];

export interface CollegeAdSlide {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  accentBg: string;
}

const COLLEGE_ADS: CollegeAdSlide[] = [
  {
    id: 'ad-techfest-2026',
    badge: 'CIT Campus Event',
    title: 'CIT TechFest & 24-Hr Hackathon',
    subtitle: 'Registrations open for AI, Robotics & Systems tracks. Form teams of 3–4 at the Innovation Hub.',
    ctaLabel: 'Main Auditorium • Dec 20',
    accentBg: '#18181b'
  },
  {
    id: 'ad-robotics-open-lab',
    badge: 'Club Spotlight',
    title: 'Robotics Guild Open Build Fridays',
    subtitle: 'Test ROS 2 rovers, 3D-print brackets, and borrow LiDAR kits with your Student ID.',
    ctaLabel: 'East Lab 301 • 4:00 PM',
    accentBg: '#27272a'
  }
];

let cachedItemsMemory: ExploreItem[] = EXPLORE_FEED;
let cachedAdsMemory: CollegeAdSlide[] = COLLEGE_ADS;
let savedIdsCache: Set<string> = new Set();
let initialized = false;
let exploreSyncStarted = false;
const exploreListeners = new Set<() => void>();

function notifyExplore() {
  exploreListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

async function initAndSyncExplore() {
  if (exploreSyncStarted) return;
  exploreSyncStarted = true;

  const cached = await CacheService.getCachedExplore();
  if (cached && cached.items?.length) {
    cachedItemsMemory = cached.items;
    if (cached.ads?.length) cachedAdsMemory = cached.ads;
    notifyExplore();
  }

  if (APP_CONFIG.DATA_PROVIDER !== 'firestore') return;

  try {
    const [localVer, remoteVer] = await Promise.all([
      CacheService.getLocalVersions(),
      CacheService.getRemoteVersions()
    ]);

    if (
      !cached ||
      !remoteVer ||
      remoteVer.exploreVersion > localVer.exploreVersion
    ) {
      const snap = await getDocs(collection(db, 'exploreFeed'));
      if (!snap.empty) {
        const docs = snap.docs
          .map((d) => d.data() as any)
          .sort((a, b) => (a.order || 999) - (b.order || 999));

        const itemsList = docs.filter(
          (d) => d.type === 'podcast' || d.type === 'blog'
        ) as ExploreItem[];
        const adsList = docs.filter((d) => d.type === 'ad') as CollegeAdSlide[];

        if (itemsList.length > 0) cachedItemsMemory = itemsList;
        if (adsList.length > 0) cachedAdsMemory = adsList;

        await CacheService.setCachedExplore({
          items: cachedItemsMemory,
          ads: cachedAdsMemory
        });
        if (remoteVer) {
          await CacheService.setLocalVersions({ exploreVersion: remoteVer.exploreVersion });
        }
        notifyExplore();
      }
    }
  } catch {
    // Offline fallback uses cached / bundled explore data
  }
}

export const ExploreService = {
  subscribe(listener: () => void): () => void {
    exploreListeners.add(listener);
    initAndSyncExplore();
    return () => {
      exploreListeners.delete(listener);
    };
  },

  getItems(): ExploreItem[] {
    initAndSyncExplore();
    return cachedItemsMemory;
  },

  getCollegeAds(): CollegeAdSlide[] {
    initAndSyncExplore();
    return cachedAdsMemory;
  },

  async loadSavedIds(): Promise<Set<string>> {
    if (initialized) return new Set(savedIdsCache);
    try {
      const raw = await AsyncStorage.getItem(SAVED_EXPLORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          savedIdsCache = new Set(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }
    initialized = true;
    return new Set(savedIdsCache);
  },

  async toggleSaved(id: string): Promise<Set<string>> {
    await this.loadSavedIds();
    if (savedIdsCache.has(id)) {
      savedIdsCache.delete(id);
    } else {
      savedIdsCache.add(id);
    }
    try {
      await AsyncStorage.setItem(SAVED_EXPLORE_KEY, JSON.stringify(Array.from(savedIdsCache)));
    } catch {
      // Ignore storage write errors
    }
    return new Set(savedIdsCache);
  }
};
