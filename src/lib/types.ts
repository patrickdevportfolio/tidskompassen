export type Project = {
  id: string;
  name: string;
  description: string;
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
  { id: "app-core-run", name: "App Core – Run", description: "Appbuggar, goalie, incidenter, support och generell felsökning.", maxShare: 25, color: "#176f4c" },
  { id: "new-markets", name: "New Markets", description: "Finland, nya marknader, registration och marknadslanseringar.", color: "#486fc2" },
  { id: "aml", name: "AML", description: "AML-, KYC- och relaterat compliancearbete.", color: "#8b5bb5" },
  { id: "other", name: "Övrigt", description: "Möten, administration och annat arbete.", color: "#d68a31" },
];
