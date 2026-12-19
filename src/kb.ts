import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// One searchable piece of the knowledge base: a "## ID#slug Title" section.
export interface KbSection {
  id: string; // e.g. "EXP-01#format-entitlement"
  docId: string; // e.g. "EXP-01"
  docTitle: string; // e.g. "Export plan limits"
  sectionTitle: string; // e.g. "Format entitlement"
  status: "current" | "archived";
  text: string; // the section body
}

/** Split every Markdown document in the folder into sections. */
export function loadKnowledgeBase(dir: string): KbSection[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort();
  return files.flatMap((file) => parseDocument(readFileSync(path.join(dir, file), "utf8"), file));
}

export function parseDocument(markdown: string, fileName = "document"): KbSection[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");

  const docTitle = lines.find((l) => l.startsWith("# "))?.slice(2).trim();
  const docId = matchLine(lines, /^Document ID:\s*(\S+)/);
  const status = matchLine(lines, /^Status:\s*(\S+)/)?.toLowerCase();

  if (!docTitle || !docId || !status) {
    throw new Error(`${fileName}: missing title, "Document ID:" or "Status:" line.`);
  }
  if (status !== "current" && status !== "archived") {
    throw new Error(`${fileName}: unknown status "${status}".`);
  }

  const sections: KbSection[] = [];
  let current: { id: string; title: string; body: string[] } | undefined;

  const finish = () => {
    if (!current) return;
    const text = current.body.join("\n").trim();
    if (text === "") throw new Error(`${fileName}: section ${current.id} is empty.`);
    sections.push({ id: current.id, docId, docTitle, sectionTitle: current.title, status, text });
  };

  for (const line of lines) {
    const heading = line.match(/^##\s+(\S+#\S+)\s+(.+)$/);
    if (heading) {
      finish();
      const id = heading[1] ?? "";
      if (!id.startsWith(`${docId}#`)) {
        throw new Error(`${fileName}: section ${id} does not belong to document ${docId}.`);
      }
      current = { id, title: (heading[2] ?? "").trim(), body: [] };
    } else if (current) {
      current.body.push(line);
    }
  }
  finish();

  if (sections.length === 0) throw new Error(`${fileName}: no "## ID#slug Title" sections found.`);
  return sections;
}

/** The text that gets embedded: titles add useful search words. */
export function embeddingText(s: KbSection): string {
  return `${s.docTitle} - ${s.sectionTitle}\n${s.text}`;
}

function matchLine(lines: string[], pattern: RegExp): string | undefined {
  for (const line of lines) {
    const m = line.match(pattern);
    if (m) return m[1];
  }
  return undefined;
}
