
describe('sentence splitting keeps numbers and abbreviations whole', () => {
  it('does not break "2.9 million" or "Dr. Smith"', () => {
    const { splitLongText } = require('./parser.service');
    const text = 'The rocket weighed 2.9 million kilograms. Dr. Smith agreed with J. R. Jones about it. '.repeat(4);
    const chunks = splitLongText(text, 18);
    chunks.forEach((c) => { expect(c).not.toMatch(/\b2\.\s*$/); expect(c.trim()).not.toMatch(/^9 million/); expect(c).not.toMatch(/\bDr\.\s*$/); });
    expect(chunks.join(' ')).toContain('2.9 million');
  });
});

describe('script cleaning and pacing', () => {
  const { parseScript, mergeShortBlocks, stripMarkdownMarks } = require('./parser.service');
  it('a leading markdown heading is the title, not a spoken scene', () => {
    const r = parseScript('# The Technology That Is Changing Our Future\n\nImagine waking up one morning and finding a machine did your work.\n\nWelcome to the age of Artificial Intelligence.');
    expect(r.title).toBe('The Technology That Is Changing Our Future');
    expect(r.scenes[0].text).toMatch(/^Imagine waking up/);
    expect(r.scenes.some((s) => s.text.includes('#'))).toBe(false);
  });
  it('strips bold / italic / quote marks from narration', () => {
    expect(stripMarkdownMarks('This is **very** _important_ and `code`.')).toBe('This is very important and code.');
    expect(stripMarkdownMarks('> quoted line')).toBe('quoted line');
  });
  it('pairs up very short closing beats instead of giving each its own visual', () => {
    expect(mergeShortBlocks(['It is changing what humanity can achieve.', 'And the most exciting part?', 'We are only getting started.']))
      .toEqual(['It is changing what humanity can achieve.', 'And the most exciting part? We are only getting started.']);
  });
  it('a lone short beat joins the paragraph before it; list openers stay their own scene', () => {
    expect(mergeShortBlocks(['A paragraph that is long enough to stand on its own here.', 'Short beat here.'])).toHaveLength(1);
    expect(mergeShortBlocks(['A paragraph that is long enough to stand on its own here.', 'Number three.'])).toHaveLength(2);
  });
});
