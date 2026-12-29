import type { CategoryId, KnowledgeCategory } from "./types";

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  {
    id: "mythology",
    code: "A",
    name: "Mythology & Ancient Civilizations",
    shortName: "Mythology",
    description:
      "Indian epics (Ramayana, Mahabharata), Greek, Roman, Egyptian, Norse, Buddhist & Jain traditions, ancient civilizations, and comparative folklore.",
    subtopics: [
      "Indian Mythology",
      "Ramayana & Mahabharata",
      "Greek & Roman Mythology",
      "Egyptian & Norse Mythology",
      "Buddhist & Jain Traditions",
      "Ancient Civilizations",
    ],
    accentColor: "amber",
    iconName: "Sparkles",
    sampleQuestions: [
      "Who is Lord Rama in the Ramayana?",
      "What is the historical background of the Mahabharata?",
      "Explain Greek mythology",
    ],
    specialNotice:
      "Knowora distinguishes sacred traditions, literary epics, and religious beliefs from archaeological and historical scholarship.",
  },
  {
    id: "general-knowledge",
    code: "B",
    name: "General Knowledge",
    shortName: "General",
    description:
      "World records, inventions and discoveries, notable personalities, international organizations, awards, and essential facts.",
    subtopics: [
      "Inventions & Discoveries",
      "World Records",
      "Famous Personalities",
      "International Organizations",
      "Awards & Achievements",
    ],
    accentColor: "slate",
    iconName: "Globe",
    sampleQuestions: [
      "Who invented the telephone?",
      "What are the major Nobel Prize categories?",
    ],
  },
  {
    id: "history",
    code: "C",
    name: "History",
    shortName: "History",
    description:
      "Indian and world history across ancient, medieval, and modern eras, freedom movements, empires, and landmark events.",
    subtopics: [
      "Indian History",
      "World History",
      "Ancient, Medieval & Modern",
      "Freedom Movements",
      "Kings & Empires",
    ],
    accentColor: "orange",
    iconName: "Landmark",
    sampleQuestions: [
      "What caused the French Revolution?",
      "How did the Indus Valley Civilization develop?",
    ],
  },
  {
    id: "science-tech",
    code: "D",
    name: "Science & Technology",
    shortName: "Science & Tech",
    description:
      "Physics, chemistry, biology, mathematics, AI, robotics, space science, computer science, and emerging technologies.",
    subtopics: [
      "Physics & Quantum Science",
      "Chemistry & Biology",
      "Artificial Intelligence & ML",
      "Space Science",
      "Computer Science & Blockchain",
    ],
    accentColor: "blue",
    iconName: "Atom",
    sampleQuestions: [
      "What is Artificial Intelligence?",
      "Explain quantum physics",
      "How does photosynthesis work?",
      "What are the planets in our solar system?",
    ],
  },
  {
    id: "geography",
    code: "E",
    name: "Geography",
    shortName: "Geography",
    description:
      "Countries and capitals, continents, oceans, rivers, mountain ranges, natural resources, climate, and Earth systems.",
    subtopics: [
      "Countries & Capitals",
      "Continents & Oceans",
      "Rivers & Mountains",
      "Climate & Environment",
      "Natural Resources",
    ],
    accentColor: "emerald",
    iconName: "Compass",
    sampleQuestions: [
      "What is the capital of Japan?",
      "Which is the longest river in the world?",
    ],
  },
  {
    id: "education",
    code: "F",
    name: "Education & Learning",
    shortName: "Education",
    description:
      "School and college subjects, engineering, programming tutorials, competitive exams, and interview preparation.",
    subtopics: [
      "School & College Subjects",
      "Engineering & Programming",
      "Competitive Examinations",
      "Interview Preparation",
      "Study Concepts",
    ],
    accentColor: "indigo",
    iconName: "GraduationCap",
    sampleQuestions: [
      "What is machine learning?",
      "How does object-oriented programming work?",
    ],
  },
  {
    id: "current-affairs",
    code: "G",
    name: "Current Affairs",
    shortName: "Current Affairs",
    description:
      "National and international developments, government announcements, tech updates, economy, and global events with publication dates.",
    subtopics: [
      "National & International News",
      "Government Announcements",
      "Technology Updates",
      "Business & Economy News",
      "Global Events",
    ],
    accentColor: "rose",
    iconName: "Newspaper",
    sampleQuestions: [
      "What are recent developments in AI regulation?",
      "Latest major space exploration missions",
    ],
    specialNotice:
      "Current Affairs queries prioritize recent dated sources and display publication timestamps.",
  },
  {
    id: "culture-society",
    code: "H",
    name: "Culture & Society",
    shortName: "Culture",
    description:
      "Indian and world cultures, languages, traditions, festivals, classic literature, fine arts, and architecture.",
    subtopics: [
      "Indian & World Cultures",
      "Languages & Literature",
      "Festivals & Traditions",
      "Arts & Architecture",
    ],
    accentColor: "purple",
    iconName: "Palette",
    sampleQuestions: [
      "What is the cultural significance of Diwali?",
      "How did Renaissance architecture evolve?",
    ],
  },
  {
    id: "health-wellness",
    code: "I",
    name: "Health & Wellness Education",
    shortName: "Health",
    description:
      "Human anatomy, nutrition, fitness science, diseases and symptoms, and medical terminology from authoritative biomedical sources.",
    subtopics: [
      "Human Body & Anatomy",
      "Nutrition & Fitness",
      "Diseases & Symptoms",
      "Medical Terminology",
    ],
    accentColor: "teal",
    iconName: "HeartPulse",
    sampleQuestions: [
      "How does the human digestive system work?",
      "What role does Vitamin D play in the body?",
    ],
    specialNotice:
      "Educational health information only — not personal medical advice. Consult a qualified healthcare professional for diagnosis or treatment.",
  },
  {
    id: "business-economics",
    code: "J",
    name: "Business & Economics",
    shortName: "Business",
    description:
      "Economic principles, entrepreneurship, banking, finance education, marketing strategy, and organizational management.",
    subtopics: [
      "Macro & Microeconomics",
      "Entrepreneurship",
      "Banking & Finance",
      "Marketing & Management",
    ],
    accentColor: "cyan",
    iconName: "TrendingUp",
    sampleQuestions: [
      "What is blockchain?",
      "How does inflation affect interest rates?",
    ],
  },
  {
    id: "sports",
    code: "K",
    name: "Sports",
    shortName: "Sports",
    description:
      "Cricket, football, basketball, the Olympic Games, rules, records, athletes, and championship history.",
    subtopics: [
      "Cricket",
      "Football & Basketball",
      "Olympics",
      "Rules & Records",
      "Sports Personalities",
    ],
    accentColor: "green",
    iconName: "Trophy",
    sampleQuestions: [
      "Who won the latest Cricket World Cup?",
      "How is the Olympic medal table ranked?",
    ],
  },
  {
    id: "government-civics",
    code: "L",
    name: "Government & Civics",
    shortName: "Civics",
    description:
      "The Indian Constitution, democratic systems, public administration, fundamental rights, laws, and international bodies.",
    subtopics: [
      "Indian Constitution",
      "Government Systems",
      "Fundamental Rights",
      "Public Administration",
      "International Organizations",
    ],
    accentColor: "sky",
    iconName: "Scale",
    sampleQuestions: [
      "What is the Indian Constitution?",
      "What are Fundamental Rights in India?",
    ],
  },
];

export const CATEGORY_MAP: Record<CategoryId, KnowledgeCategory> =
  KNOWLEDGE_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat.id] = cat;
      return acc;
    },
    {} as Record<CategoryId, KnowledgeCategory>
  );

export const POPULAR_SEARCHES = [
  "What is Artificial Intelligence?",
  "Who is Lord Rama in the Ramayana?",
  "What is the Indian Constitution?",
  "Explain quantum physics",
  "How does the human digestive system work?",
  "What caused the French Revolution?",
];

export const TRENDING_QUESTIONS = [
  "What is the historical background of the Mahabharata?",
  "Who won the latest Cricket World Cup?",
  "What is blockchain?",
  "How does photosynthesis work?",
  "What are the planets in our solar system?",
  "Explain Greek mythology",
];
