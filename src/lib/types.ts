export type Project = {
  id: string;
  name: string;
  description: string;
  countsAsRun?: boolean;
  maxShare?: number;
  color: string;
};

export type WorkEntry = {
  id: string;
  date: string;
  projectId: string;
  hours: number;
  description: string;
};

export type InterpretedEntry = Omit<WorkEntry, "id">;

export type LearningExample = {
  id: string;
  text: string;
  projectId: string;
  confirmedAt: string;
};

export type MonthlyText = {
  summary?: string;
  runExplanation?: string;
  generatedAt?: string;
};

export type MonthlyTexts = Record<string, MonthlyText>;

export const defaultProjects: Project[] = [
  { id: "app-core-run-release", name: "Run › Release", description: "Allt arbete kring releaser av appen: genomförande, releasekonflikter, problem som måste lösas och frågor som måste besvaras inför eller under en release.", countsAsRun: true, maxShare: 20, color: "#176f4c" },
  { id: "app-core-run-lifecycle", name: "Run › Lifecycle management", description: "Buggar som inte hör till ett namngivet projekt samt allt arbete kring dem, inklusive felsökning, utveckling, support och möten om buggen. Även annat arbete som inte passar i ett namngivet projekt hör hit.", countsAsRun: true, maxShare: 20, color: "#3d8b68" },
  { id: "aml", name: "AML", description: "Allt arbete som uttryckligen hör till AML-projektet, inklusive AML-, KYC- och relaterat compliancearbete.", color: "#8b5bb5" },
  { id: "new-markets-strong-indicator", name: "New Markets › Strong Identification", description: "Allt som rör den finska marknaden, inklusive finsk inloggning och FTN.", color: "#486fc2" },
  { id: "designsystem", name: "Designsystem", description: "Komponentarbete i kod, utveckling och underhåll av designsystemet samt stories och dokumentation i Storybook.", color: "#d27a3f" },
  { id: "push-notiser", name: "Push notiser", description: "Allt arbete med pushnotiser i hästappen eller andra delar av appen, inklusive implementation, felsökning och planering.", color: "#c05a86" },
];

export function canonicalProjectId(projectId: string) {
  if (projectId === "app-core-run" || projectId === "other") return "app-core-run-lifecycle";
  if (projectId === "new-markets") return "new-markets-strong-indicator";
  return defaultProjects.some((project) => project.id === projectId) ? projectId : "app-core-run-lifecycle";
}
