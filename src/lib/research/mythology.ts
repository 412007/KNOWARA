import type { MythologyProfile } from "../types";

export const CURATED_MYTHOLOGY_PROFILES: Omit<MythologyProfile, "liveSources">[] = [
  {
    id: "rama",
    name: "Rama (Lord Rama)",
    tradition: "Hindu Tradition / Indian Epics",
    category: "Indian Mythology",
    summary:
      "Central figure of the Ramayana, revered in Hindu tradition as the seventh avatar of Vishnu and the ideal of dharma (righteous conduct), duty, and kingship in Ayodhya.",
    sacredTexts: [
      "Valmiki Ramayana (Sanskrit)",
      "Ramcharitmanas by Tulsidas (Awadhi)",
      "Kamba Ramayanam (Tamil)",
      "Adhyatma Ramayana",
      "Jain Paumachariya & Buddhist Dasaratha Jataka",
    ],
    versions: [
      {
        tradition: "Valmiki Ramayana (Sanskrit)",
        textSource: "Valmiki Ramayana (c. 5th–1st century BCE literary layers)",
        summary:
          "Portrays Rama as a righteous human prince upholding dharma through exile, alliance with Vanaras, and defeat of Ravana.",
        keyDifference:
          "Focuses strongly on human moral trials and dharma, with explicit divine Vishnu avatar references concentrated in Bala and Uttara Kandas.",
      },
      {
        tradition: "Ramcharitmanas (Bhakti Tradition)",
        textSource: "Goswami Tulsidas (16th century CE)",
        summary:
          "Presents Rama from the outset as Supreme Brahman incarnate, emphasizing devotion (bhakti) and grace.",
        keyDifference:
          "Deeply devotional framing; omits or softens episodes that appear harsher in earlier recensions.",
      },
      {
        tradition: "Buddhist & Jain Retellings",
        textSource: "Dasaratha Jataka / Paumachariya of Vimalasuri",
        summary:
          "Reimagines Rama as an exemplary Bodhisattva or non-violent Jain hero.",
        keyDifference:
          "In the Jain Paumachariya, Ravana is slain by Lakshmana rather than Rama to preserve Rama's vow of absolute non-violence (ahimsa).",
      },
    ],
    relationships: [
      { name: "Sita", relation: "Spouse", tradition: "Ramayana" },
      { name: "Dasharatha & Kaushalya", relation: "Parents", tradition: "Ramayana" },
      { name: "Lakshmana, Bharata, Shatrughna", relation: "Brothers", tradition: "Ramayana" },
      { name: "Hanuman", relation: "Devotee & Ally", tradition: "Ramayana" },
      { name: "Ravana", relation: "Primary Adversary", tradition: "Ramayana" },
    ],
    historicalScholarship:
      "Historians and textual scholars study the Ramayana as a layered literary epic composed and expanded over centuries (often dated roughly between ~500 BCE and ~300 CE in its Sanskrit compilation). While Ayodhya and Chitrakoot are real historical regions in northern India, scholars distinguish sacred epic narrative from archaeologically verified Iron Age / Early Historic urban records.",
  },
  {
    id: "krishna-mahabharata",
    name: "Krishna & the Mahabharata",
    tradition: "Hindu Tradition / Indian Epics",
    category: "Indian Mythology",
    summary:
      "Central teacher of the Bhagavad Gita and key strategist of the Pandavas in the Mahabharata, revered across Vaishnava traditions as the eighth avatar of Vishnu or Svayam Bhagavan.",
    sacredTexts: [
      "Mahabharata (Vyasa)",
      "Bhagavad Gita",
      "Harivamsa",
      "Bhagavata Purana",
    ],
    versions: [
      {
        tradition: "Epic Mahabharata",
        textSource: "Mahabharata (Critical Edition, BORI)",
        summary:
          "Depicts Krishna as a Yadava statesman, diplomat, charioteer to Arjuna, and expounder of cosmic duty in the Bhagavad Gita.",
        keyDifference:
          "Centers on political ethics, kinship conflict at Kurukshetra, and the philosophical tension between duty and consequence.",
      },
      {
        tradition: "Puranic & Bhakti Traditions",
        textSource: "Bhagavata Purana (Skandha 10)",
        summary:
          "Highlights Krishna's childhood in Vrindavan, rasa-lila, and loving devotion (prema-bhakti).",
        keyDifference:
          "Shifts emphasis from war diplomacy to mystical devotion and pastoral narratives.",
      },
    ],
    relationships: [
      { name: "Arjuna", relation: "Cousin, Friend & Disciple", tradition: "Mahabharata" },
      { name: "Balarama", relation: "Elder Brother", tradition: "Mahabharata / Puranas" },
      { name: "Radha / Rukmini", relation: "Devotional Consort / Queen", tradition: "Puranic & Bhakti" },
      { name: "Kauravas & Pandavas", relation: "Royal Cousins", tradition: "Mahabharata" },
    ],
    historicalScholarship:
      "Scholars date the composition of the Mahabharata across ~400 BCE to ~400 CE, noting possible memories of late Vedic / Painted Grey Ware chiefdoms around the Kuru-Panchala region. Archaeological excavations at Hastinapura and Kurukshetra establish ancient settlements, while epic battles and supernatural elements are understood as literary and religious tradition.",
  },
  {
    id: "zeus",
    name: "Zeus (Greek) / Jupiter (Roman)",
    tradition: "Greek & Roman Mythology",
    category: "Greek & Roman Mythology",
    summary:
      "King of the Olympian gods in ancient Greek religion, ruler of sky and thunder; paralleled by Jupiter in Roman state religion.",
    sacredTexts: [
      "Theogony by Hesiod",
      "Iliad & Odyssey by Homer",
      "Bibliotheca (Pseudo-Apollodorus)",
      "Metamorphoses by Ovid (Roman)",
    ],
    versions: [
      {
        tradition: "Archaic Greek Epic (Homer & Hesiod)",
        textSource: "Iliad / Theogony (c. 8th–7th century BCE)",
        summary:
          "Zeus overthrows the Titans led by Cronus and presides over Mount Olympus with a balance of fate and divine politics.",
        keyDifference:
          "Greek myths portray Zeus with human-like passions and familial rivalries among the Olympians.",
      },
      {
        tradition: "Roman State Religion",
        textSource: "Virgil's Aeneid & Livy",
        summary:
          "Jupiter Optimus Maximus serves as supreme protector of Roman law, treaties, and civic stability.",
        keyDifference:
          "More formal, civic, and state-oriented than the individualistic mythic dramas of Greek poetry.",
      },
    ],
    relationships: [
      { name: "Hera", relation: "Sister & Wife", tradition: "Greek" },
      { name: "Cronus & Rhea", relation: "Parents (Titans)", tradition: "Greek" },
      { name: "Poseidon & Hades", relation: "Brothers", tradition: "Greek" },
      { name: "Athena, Apollo, Artemis, Hermes", relation: "Children", tradition: "Greek" },
    ],
    historicalScholarship:
      "Linguists trace Zeus's name to the Proto-Indo-European sky father (*Dyeus Phter), sharing roots with Roman Jupiter and Vedic Dyaus Pita. Archaeological inscriptions in Linear B (Mycenaean Greece, ~1400–1200 BCE) already attest to 'di-we' (Zeus).",
  },
  {
    id: "odin",
    name: "Odin",
    tradition: "Norse & Germanic Mythology",
    category: "Norse Mythology",
    summary:
      "Chief god of the Aesir pantheon in Norse mythology, associated with wisdom, poetry, magic (seidr), war, and relentless pursuit of knowledge.",
    sacredTexts: [
      "Poetic Edda",
      "Prose Edda by Snorri Sturluson",
      "Gesta Danorum by Saxo Grammaticus",
    ],
    versions: [
      {
        tradition: "Poetic Edda (Old Norse Verse)",
        textSource: "Hávamál & Völuspá (recorded 13th century CE from earlier oral poems)",
        summary:
          "Depicts Odin sacrificing an eye at Mímir's well and hanging on Yggdrasil for nine nights to win the runes.",
        keyDifference:
          "Preserves older poetic imagery of fatalism and Ragnarök.",
      },
      {
        tradition: "Prose Edda (Christian-era Compilation)",
        textSource: "Snorri Sturluson (c. 1220 CE, Iceland)",
        summary:
          "Systematizes Norse cosmology into a coherent mythic handbook for poets.",
        keyDifference:
          "Includes a euhemeristic prologue framing the Aesir as historical migrants from Troy.",
      },
    ],
    relationships: [
      { name: "Frigg", relation: "Wife", tradition: "Norse" },
      { name: "Thor & Baldr", relation: "Sons", tradition: "Norse" },
      { name: "Loki", relation: "Blood-brother (in Lokasenna)", tradition: "Norse" },
      { name: "Huginn & Muninn", relation: "Ravens (Thought & Memory)", tradition: "Norse" },
    ],
    historicalScholarship:
      "Pre-Christian Norse beliefs were primarily oral; surviving written texts were compiled in Iceland centuries after Christianization (13th century CE). Historians cross-reference Eddic texts with runestones, Tacitus's Germania (1st century CE), and archaeological finds.",
  },
  {
    id: "osiris-isis",
    name: "Isis & Osiris",
    tradition: "Ancient Egyptian Religion",
    category: "Egyptian Mythology",
    summary:
      "Central deities of Egyptian funerary and royal theology representing rebirth, divine kingship, healing, and protection across the Nile civilization.",
    sacredTexts: [
      "Pyramid Texts (Old Kingdom)",
      "Coffin Texts",
      "Book of the Dead",
      "De Iside et Osiride by Plutarch (Greco-Roman account)",
    ],
    versions: [
      {
        tradition: "Pharaonic Egyptian Inscriptions",
        textSource: "Pyramid Texts (c. 2400 BCE) & Temple Reliefs",
        summary:
          "Osiris governs the Duat (underworld) and renewal; Isis uses magic and devotion to protect Horus and ensure cosmic order (Ma'at).",
        keyDifference:
          "Native Egyptian sources present episodes through ritual allusions rather than a single continuous narrative.",
      },
      {
        tradition: "Greco-Roman Narrative",
        textSource: "Plutarch (c. 100 CE)",
        summary:
          "Provides the earliest complete continuous story of Set's betrayal, Isis's search for Osiris, and Horus's triumph.",
        keyDifference:
          "Interprets Egyptian symbols through a Middle Platonic philosophical lens.",
      },
    ],
    relationships: [
      { name: "Horus", relation: "Son", tradition: "Egyptian" },
      { name: "Set", relation: "Brother & Rival", tradition: "Egyptian" },
      { name: "Nephthys", relation: "Sister", tradition: "Egyptian" },
      { name: "Anubis", relation: "Embalmer / Associated Deity", tradition: "Egyptian" },
    ],
    historicalScholarship:
      "Egyptian inscriptions spanning more than three millennia show how the cult of Isis evolved from Pharaonic royal ideology into a widespread Mediterranean mystery religion during the Hellenistic and Roman eras.",
  },
  {
    id: "buddha-siddhartha",
    name: "Siddhartha Gautama (The Buddha)",
    tradition: "Buddhist Tradition",
    category: "Buddhist & Jain Traditions",
    summary:
      "Historical sage of ancient northern India whose teachings on the Four Noble Truths and the Eightfold Path founded Buddhism, surrounded by both historical biography and rich Jataka/Mahayana narratives.",
    sacredTexts: [
      "Pali Canon (Tipitaka)",
      "Buddhacarita by Ashvaghosha",
      "Lalitavistara Sutra",
      "Jataka Tales",
    ],
    versions: [
      {
        tradition: "Early Pali Nikayas",
        textSource: "Sutta Pitaka (Theravada)",
        summary:
          "Focuses on Siddhartha's renunciation, awakening under the Bodhi tree at Bodh Gaya, and pragmatic path to liberation from suffering (dukkha).",
        keyDifference:
          "Emphasizes human attainment through insight and ethical discipline.",
      },
      {
        tradition: "Mahayana & Jataka Narratives",
        textSource: "Lalitavistara / Lotus Sutra / Jataka",
        summary:
          "Expands cosmic dimensions of Buddhahood and recounts hundreds of past-life Bodhisattva stories illustrating compassion.",
        keyDifference:
          "Incorporates cosmic cosmology, miraculous birth motifs, and transcendent Buddhas.",
      },
    ],
    relationships: [
      { name: "Yasodhara", relation: "Wife (prior to renunciation)", tradition: "Buddhist" },
      { name: "Rahula", relation: "Son", tradition: "Buddhist" },
      { name: "Ananda & Sariputta", relation: "Chief Disciples", tradition: "Buddhist" },
    ],
    historicalScholarship:
      "Historians recognize Siddhartha Gautama as a historical figure of the Shakya republic (around 5th–4th century BCE), corroborated by Ashokan pillars at Lumbini (3rd century BCE). Scholars distinguish the historical core from later hagiographical and miraculous embellishments.",
  },
];
