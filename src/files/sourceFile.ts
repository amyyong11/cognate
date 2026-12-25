// Turn an uploaded file into something the AI can read directly (see SourceFile in
// shared/types.ts). Nothing is pasted into the notes box.
//   PDF            → sent as it is (base64): the AI sees the pages, layout, diagrams and scans.
//   .txt / .md     → sent as a plain-text document.
//   Word (.docx)   → the API reads PDF and plain text, not Word, so its text is pulled out
//                    here in the browser (mammoth, loaded only when needed) and sent as a
//                    plain-text document.
import type { SourceFile } from '../../shared/types';

export const ACCEPTED_FILES =
  '.pdf,.docx,.txt,.md,.markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown';

/** The API takes requests up to 32 MB; base64 grows a file by a third, so PDFs stop at 20 MB. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
/** Plenty for a long set of notes or a textbook chapter (roughly 125,000 words). */
export const MAX_TEXT_CHARS = 750_000;

export class FileReadError extends Error {}

type Kind = 'pdf' | 'docx' | 'text';

function kindOf(file: File): Kind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'docx';
  if (/\.(txt|md|markdown)$/.test(name) || file.type.startsWith('text/')) return 'text';
  return null;
}

/** base64 of the file's bytes (without the data: URL prefix). */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function docxText(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  try {
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value;
  } catch {
    throw new FileReadError("Rosy couldn't open that Word file. Is it a .docx? (Older .doc files need saving as .docx first.)");
  }
}

const tidy = (text: string) =>
  text.replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** "2.3 MB", "640 KB": for showing the attachment. */
export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : mb(bytes));

/** Read a file for the AI. Throws FileReadError with a student-friendly message. */
export async function prepareSourceFile(file: File): Promise<SourceFile> {
  const kind = kindOf(file);
  if (!kind) {
    const hint = /\.doc$/i.test(file.name) ? ' Older .doc files need saving as .docx first.' : '';
    throw new FileReadError(`Rosy can read PDF, Word (.docx), .txt and .md files.${hint} You can also paste the text in.`);
  }
  if (kind === 'pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new FileReadError(`That PDF is ${mb(file.size)}. Rosy can read PDFs up to ${mb(MAX_PDF_BYTES)}: try just the chapter you're studying.`);
    }
    return { name: file.name, kind: 'pdf', data: await toBase64(file) };
  }
  const text = tidy(kind === 'docx' ? await docxText(file) : await file.text());
  if (!text) throw new FileReadError('That file looks empty. You can paste the text in instead.');
  if (text.length > MAX_TEXT_CHARS) {
    throw new FileReadError("That file is a lot for Rosy! Try just the part you're studying.");
  }
  return { name: file.name, kind: 'text', data: text };
}
