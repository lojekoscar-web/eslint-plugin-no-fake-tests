import { calleeChain, docsUrl, isFunction, isGlobalOrImported, unwrap } from '../ast.js';

const TEST_ROOTS = new Set(['test', 'it', 'specify', 'fit', 'xit', 'xtest', 'xspecify']);
const SUITE_ROOTS = new Set(['describe', 'context', 'suite', 'fdescribe', 'xdescribe']);
const SKIPPED_ROOTS = new Set(['xit', 'xtest', 'xspecify', 'xdescribe']);
// `skipIf`, `runIf` and friends are left out of the skip check: they are conditional.
const MODIFIERS = new Set([
  'only', 'skip', 'todo', 'concurrent', 'sequential', 'failing', 'fails', 'fail', 'each', 'for',
  'serial', 'fixme', 'slow', 'parallel', 'shuffle', 'describe', 'suite', 'skipIf', 'runIf', 'if', 'todoIf',
]);
const DIRECTIVE =
  /^(?:(?:eslint|oxlint)(?:-(?:disable|enable|env)\b|\s+[@\w/-]+\s*:)|@ts-|prettier-|biome-ignore\b|(?:istanbul|c8|v8) ignore\b)/;
const MIN_REASON = 10;

function commentText(comment) {
  const text = comment.value.replace(/^\s*\*+/gm, '').replace(/\s+/g, ' ').trim();
  return DIRECTIVE.test(text) ? '' : text;
}

function isReason(comments) {
  return comments.map(commentText).filter(Boolean).join(' ').length >= MIN_REASON;
}

/** True when the node has a comment on its first or last line, or in the lines directly above. */
function hasNearbyComment(sourceCode, node) {
  const comments = sourceCode.getAllComments();
  const { start, end } = node.loc;
  const sameLine = comments.filter(
    (comment) =>
      comment.loc.start.line === start.line ||
      (comment.loc.start.line === end.line && comment.range[0] >= node.range[1]),
  );
  if (isReason(sameLine)) return true;

  const above = [];
  let line = start.line;
  for (let i = comments.length - 1; i >= 0; i -= 1) {
    const comment = comments[i];
    if (comment.loc.end.line >= line) continue;
    if (comment.loc.end.line !== line - 1) break;
    // A comment that trails other code belongs to that code.
    const before = sourceCode.lines[comment.loc.start.line - 1].slice(0, comment.loc.start.column);
    if (before.trim() !== '') break;
    above.push(comment);
    line = comment.loc.start.line;
  }
  return isReason(above);
}

/** True when the callback opens with a comment. */
function hasLeadingComment(sourceCode, callback) {
  if (!callback) return false;
  const { body } = callback;
  if (body.type !== 'BlockStatement') return isReason(sourceCode.getCommentsBefore(body));
  const limit = body.body[0]?.range[0] ?? body.range[1];
  return isReason(sourceCode.getCommentsInside(body).filter((comment) => comment.range[1] <= limit));
}

/** The `skip` property of an options object that decides the value, or null. */
function skipOption(call) {
  for (const arg of call.arguments.slice(1)) {
    const object = unwrap(arg);
    if (object.type !== 'ObjectExpression') continue;
    let found = null;
    for (const property of object.properties) {
      // A later spread may override an earlier `skip`.
      if (property.type === 'SpreadElement') found = null;
      else if (!property.computed && (property.key.name ?? property.key.value) === 'skip') found = property;
    }
    if (found) return found;
  }
  return null;
}

function isConditional(statement) {
  const parent = statement.parent?.type === 'BlockStatement' ? statement.parent.parent : statement.parent;
  return parent?.type === 'IfStatement';
}

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'disallow skipped tests and suites that give no reason',
      url: docsUrl('no-unexplained-skip'),
      recommended: true,
    },
    schema: [],
    messages: {
      unexplained: 'This test or suite is switched off with no reason given. Turn it back on, or add a comment above it that says why it is skipped and when to restore it.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      CallExpression(node) {
        const chain = calleeChain(node.callee);
        if (!chain) return;
        const { root, names } = chain;
        if (!TEST_ROOTS.has(root.name) && !SUITE_ROOTS.has(root.name)) return;
        if (!names.every((name) => MODIFIERS.has(name))) return;

        // Only the definition form counts: a written title comes first.
        const title = node.arguments[0] && unwrap(node.arguments[0]);
        const titled =
          title?.type === 'TemplateLiteral' || (title?.type === 'Literal' && typeof title.value === 'string');
        if (!titled) return;
        // `test.skip.each('a')` on its own only builds the function that defines the tests.
        const calleeType = unwrap(node.callee).type;
        if (['each', 'for'].includes(names.at(-1)) && !['CallExpression', 'TaggedTemplateExpression'].includes(calleeType)) return;

        const byName = SKIPPED_ROOTS.has(root.name) || names.includes('skip') || names.includes('fixme');
        const option = skipOption(node);
        const byOption = option?.value.type === 'Literal' && option.value.value === true;
        if (!byName && !byOption) return;
        // `{ skip: 'needs network' }` states the reason itself.
        const stated = option?.value;
        if (stated && ((stated.type === 'Literal' && typeof stated.value === 'string' && stated.value) || stated.type === 'TemplateLiteral')) return;
        if (!isGlobalOrImported(sourceCode, root)) return;

        let statement = node;
        while (statement.parent && ['ExpressionStatement', 'AwaitExpression', 'UnaryExpression'].includes(statement.parent.type)) {
          statement = statement.parent;
        }
        // `if (supported) test(...) else test.skip(...)`: the condition is the reason.
        if (isConditional(statement)) return;
        if (hasNearbyComment(sourceCode, statement)) return;
        if (byOption && hasNearbyComment(sourceCode, option)) return;
        if (hasLeadingComment(sourceCode, node.arguments.map(unwrap).findLast(isFunction))) return;

        context.report({ node: byName ? node.callee : option, messageId: 'unexplained' });
      },
    };
  },
};
