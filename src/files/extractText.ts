// Read the text out of an uploaded file, in the browser: plain text and Markdown as-is,
// PDFs with Mozilla's pdf.js, Word documents (.docx) with mammoth. The two libraries are
// loaded only when such a file is picked, so they don't slow down the app's first load.
// Only the extracted text is ever used; the file itself never leaves the browser.

export const ACCEPTED_FILES =
  '.txt,.md,.markdown,.pdf,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export class FileReadError extends Error {}

type Kind = 'text' | 'pdf' | 'docx';

function kindOf(file: File): Kind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'docx';
  if (/\.(txt|md|markdown)$/.test(name) || file.type.startsWith('text/')) return 'text';
  return null;
}

/** Tidy extracted text: normalise line endings, drop runs of blank lines and stray spaces. */
function tidy(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readPdf(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    task.destroy();
    const msg = String((err as Error)?.name ?? '');
    if (msg.includes('Password')) throw new FileReadError('That PDF is password-protected. Please remove the password or paste the text in.');
    throw new FileReadError("Rosy couldn't open that PDF. You can paste the text in instead.");
  }
  const pages: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str + (item.hasEOL ? '\n' : '');
      }
      pages.push(text);
    }
  } finally {
    await task.destroy();
  }
  return pages.join('\n\n');
}

async function readDocx(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  try {
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value;
  } catch {
    throw new FileReadError("Rosy couldn't open that Word file. Is it a .docx? (Older .doc files need saving as .docx first.)");
  }
}

/** The file's text, tidied. Throws FileReadError with a student-friendly message. */
export async function extractText(file: File): Promise<string> {
  const kind = kindOf(file);
  if (!kind) {
    const hint = /\.doc$/i.test(file.name) ? ' Older .doc files need saving as .docx first.' : '';
    throw new FileReadError(`Rosy can read PDF, Word (.docx), .txt and .md files.${hint} You can also paste the text in.`);
  }
  const raw = kind === 'pdf' ? await readPdf(file) : kind === 'docx' ? await readDocx(file) : await file.text();
  const text = tidy(raw);
  if (!text) {
    throw new FileReadError(
      kind === 'pdf'
        ? "Rosy couldn't find any text in that PDF. If it's a scan or photo, try pasting the text in instead."
        : 'That file looks empty. You can paste the text in instead.',
    );
  }
  return text;
}
