import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const resourcesDir = path.join(__dirname, 'mcp-resources');

interface ResourceEntry {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  filename: string;
}

const RESOURCES: ResourceEntry[] = [
  {
    uri: 'queu://docs/concepts',
    name: 'Queu Concepts',
    description: 'How Queu organizes work: workspaces, projects, categories, templates, tasks, notes, meetings, brain dumps. Read this first.',
    mimeType: 'text/markdown',
    filename: 'concepts.md',
  },
  {
    uri: 'queu://docs/onboarding-script',
    name: 'AI Onboarding Script',
    description: 'Step-by-step playbook for using MCP tools to scaffold a new workspace based on user conversation. Follow this when whoami returns is_new_workspace=true.',
    mimeType: 'text/markdown',
    filename: 'onboarding-script.md',
  },
];

export function getRegisteredResources() {
  return RESOURCES.map((r) => ({
    uri: r.uri,
    name: r.name,
    description: r.description,
    mimeType: r.mimeType,
  }));
}

export async function readRegisteredResource(uri: string) {
  const entry = RESOURCES.find((r) => r.uri === uri);
  if (!entry) return null;
  const filePath = path.join(resourcesDir, entry.filename);
  try {
    const text = await fs.readFile(filePath, 'utf-8');
    return { mimeType: entry.mimeType, text };
  } catch {
    return null;
  }
}
