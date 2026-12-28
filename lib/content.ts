/**
 * Fonte única de todo o conteúdo do site.
 * Regra de tom (spec 2026-07-15): isto não é o currículo — descreve o trabalho
 * qualitativamente, sem métricas, percentuais ou contagens.
 */

export const site = {
  name: "Pedro Ernesto",
  role: "Software engineer",
  email: "pedroernestovogado@gmail.com",
  /** With www: the address without it only redirects here. */
  url: "https://www.pedroernesto.me/",
  github: "https://github.com/pedro18x",
  githubUser: "pedro18x",
  linkedin: "https://linkedin.com/in/pedroernestovogado",
  description:
    "I’m Pedro, a software engineer from Brazil. My work, my GitHub, and how to write to me.",
};

const THESIS_URL = "https://github.com/pedro18x/contradicoes-judiciais/tree/main";

export interface TimelineEntry {
  period: string;
  title: string;
  org: string;
  orgUrl?: string;
  paragraphs: string[];
  /** Words in the entry that lead somewhere. */
  link?: { words: string; url: string };
}

export const workEntries: TimelineEntry[] = [
  {
    period: "Mar 2026 – Present",
    title: "Software Engineer",
    org: "Maestro (mobile.dev)",
    orgUrl: "https://maestro.dev",
    paragraphs: [
      "I work full stack across Maestro Studio and the open-source CLI. I also build device infrastructure for Android and iOS.",
      "I revamped our MCP server, which lets AI agents write, run and debug UI tests. It went from barely used to a highlight of our product demos.",
      "I led Maestro to SOC 2 compliance and prepared our Google\u00A0Cloud\u00A0(GCP) infrastructure for the audit.",
    ],
  },
  {
    period: "Aug 2025 – Mar 2026",
    title: "Software Engineer (Internship)",
    org: "ServiceNet Tecnologia",
    paragraphs: [
      "I worked on an ERP system and an affiliate platform, building transaction and commission modules with Vue, TypeScript and Node.js.",
      "I also tuned PostgreSQL queries and kept transaction data consistent.",
    ],
  },
];

export const educationEntries: TimelineEntry[] = [
  {
    period: "2023 – 2026",
    title: "B.S. Computer Science",
    org: "UNIPÊ",
    paragraphs: ["My thesis on contradictions in court rulings earned highest honors."],
    link: { words: "My thesis", url: THESIS_URL },
  },
];

export const collegeEntries: TimelineEntry[] = [
  {
    period: "Aug – Dec 2023",
    title: "Computing Tutor",
    org: "Solidarity Computing School",
    paragraphs: [
      "I taught kids the basics of computing through hands-on lessons and tracked their progress.",
    ],
  },
  {
    period: "Feb – Jun 2023",
    title: "Software Engineer",
    org: "Software Factory (UBTech Office, UNIPÊ)",
    paragraphs: [
      "On my first software team, I built web apps and REST APIs with Django\u00A0REST\u00A0Framework.",
    ],
  },
];

export interface ProjectItem {
  name: string;
  url: string;
  description: string;
  tags: string[];
  art: "city" | "ruling" | "pack";
}

export const projects: ProjectItem[] = [
  {
    name: "earthToPixels",
    url: "https://earthtopixels.com",
    description:
      "My friends and I turn aerial maps into isometric pixel art. We started with João Pessoa.",
    art: "city",
    tags: ["Side project", "Pixel art"],
  },
  {
    name: "Contradictions in court rulings",
    url: THESIS_URL,
    description:
      "Can a court ruling contradict itself? I used Python and natural language processing to find conflicting passages.",
    art: "ruling",
    tags: ["Thesis", "Python", "NLP"],
  },
  {
    name: "pedroernesto.me",
    url: "https://github.com/pedro18x/pedro-personal-web",
    description: "You’re on it.",
    art: "pack",
    tags: ["Next.js", "Three.js", "GSAP"],
  },
];
