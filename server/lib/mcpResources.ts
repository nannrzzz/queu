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

interface HelpArticleEntry {
  sectionId: string;
  sectionLabel: string;
  articleId: string;
  title: string;
  content: string;
}

interface HelpSectionEntry {
  id: string;
  label: string;
  articles?: Array<{
    id: string;
    title: string;
    content: string;
  }>;
}

interface HelpContentFile {
  sections?: HelpSectionEntry[];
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

const helpContentPath = path.resolve(process.cwd(), 'public/help-content.json');
let helpArticles: HelpArticleEntry[] = [];
let helpContentLoaded = false;

async function loadHelpContentOnce() {
  try {
    const raw = await fs.readFile(helpContentPath, 'utf-8');
    const parsed = JSON.parse(raw) as HelpContentFile;
    const sections = Array.isArray(parsed.sections) ? parsed.sections : [];

    helpArticles = sections.flatMap((section) => {
      if (!section?.id || !section?.label || !Array.isArray(section.articles) || section.articles.length === 0) {
        return [];
      }

      return section.articles
        .filter((article) => article?.id && article?.title && typeof article.content === 'string')
        .map((article) => ({
          sectionId: section.id,
          sectionLabel: section.label,
          articleId: article.id,
          title: article.title,
          content: article.content,
        }));
    });

    helpContentLoaded = true;
    console.log(`[mcp-resources] Loaded ${helpArticles.length} help articles across ${sections.filter((section) => Array.isArray(section?.articles) && section.articles.length > 0).length} sections`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[mcp-resources] Help content unavailable at ${helpContentPath}: ${message}`);
    helpArticles = [];
  }
}

await loadHelpContentOnce();

function getHelpResources() {
  return helpArticles.map((article) => ({
    uri: `queu://docs/help/${article.sectionId}/${article.articleId}`,
    name: article.title,
    description: `Help Center: ${article.sectionLabel} → ${article.title}`,
    mimeType: 'text/markdown',
  }));
}

export function getHelpArticlesForSearch(): Array<{
  sectionId: string;
  sectionLabel: string;
  articleId: string;
  title: string;
  content: string;
}> {
  return helpArticles.slice();
}

export function getRegisteredResources() {
  return [
    ...RESOURCES.map((r) => ({
      uri: r.uri,
      name: r.name,
      description: r.description,
      mimeType: r.mimeType,
    })),
    ...getHelpResources(),
  ];
}

export async function readRegisteredResource(uri: string) {
  const entry = RESOURCES.find((r) => r.uri === uri);
  if (entry) {
    const filePath = path.join(resourcesDir, entry.filename);
    try {
      const text = await fs.readFile(filePath, 'utf-8');
      return { mimeType: entry.mimeType, text };
    } catch {
      return null;
    }
  }

  const match = uri.match(/^queu:\/\/docs\/help\/([^/]+)\/([^/]+)$/);
  if (!match) return null;

  const [, sectionId, articleId] = match;
  const article = helpArticles.find((item) => item.sectionId === sectionId && item.articleId === articleId);
  if (!article) return null;

  return { mimeType: 'text/markdown', text: article.content };
}
