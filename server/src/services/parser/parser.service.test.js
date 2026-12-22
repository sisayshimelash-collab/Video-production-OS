
describe('sentence splitting keeps numbers and abbreviations whole', () => {
  it('does not break "2.9 million" or "Dr. Smith"', () => {
    const { splitLongText } = require('./parser.service');
    const text = 'The rocket weighed 2.9 million kilograms. Dr. Smith agreed with J. R. Jones about it. '.repeat(4);
    const chunks = splitLongText(text, 18);
    chunks.forEach((c) => { expect(c).not.toMatch(/\b2\.\s*$/); expect(c.trim()).not.toMatch(/^9 million/); expect(c).not.toMatch(/\bDr\.\s*$/); });
    expect(chunks.join(' ')).toContain('2.9 million');
  });
});
