// Diagnostic: load Markdown into a detached editor (no file access, safe for
// real notes), optionally make an edit, and serialise it the way a save would.
import { Editor } from '@tiptap/core';
import { buildExtensions } from '../editor/extensions.js';
import { preservingMarkdown, detectListIndent } from '../editor/preserve.js';
import { splitFrontmatter } from './vault.js';

export function roundTrip(src, edit) {
  const ed = new Editor({ extensions: buildExtensions({ resolve: () => null, suggestItems: () => [] }), content: '' });
  const { frontmatter, body } = splitFrontmatter(src);
  ed.commands.setContent(body, false);
  detectListIndent(body);
  const doc = ed.state.doc;
  const raw = frontmatter + ed.storage.markdown.getMarkdown();
  if (edit) edit(ed);
  const saved = frontmatter + preservingMarkdown(ed, body, doc);
  ed.destroy();
  return { raw, saved };
}
