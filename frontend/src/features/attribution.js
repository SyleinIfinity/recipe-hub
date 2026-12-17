// Stop at a sentence or line boundary, keeping dots in URLs and license versions.
const imageCredit =
  /(?<![\p{L}\p{N}])(?:nguồn\s+ảnh|ảnh\s+(?:bìa|bước\s*\d+|minh\s+họa))\s*:[^\r\n]*?(?:[.!?](?=\s|$)|(?=[\r\n]|$))[ \t]*/giu;
const generatedImage =
  /(?<![\p{L}\p{N}])ảnh\s+(?:bìa(?:\s+và\s+ảnh\s+minh\s+họa)?|minh\s+họa|bước\s*\d+)(?:\s+các\s+bước\s+nấu)?\s+được\s+tạo\s+bằng\s+AI\b[.!?]?[ \t]*/giu;

export function splitAttribution(text, { truncated = false } = {}) {
  if (typeof text !== 'string') return { intro: '', attribution: '' };
  const credits = [];
  function remove(credit) {
    credits.push(credit.trim());
    return '';
  }
  let intro = text.replace(imageCredit, remove).replace(generatedImage, remove);
  // A card summary can end before the AI sentence reaches “được tạo bằng AI”.
  if (truncated) {
    const tail = intro.match(/(?<!\S)ảnh (?:bìa|minh họa)[^.!?\r\n]*$/iu)?.[0];
    if (
      tail &&
      [
        'ảnh bìa và ảnh minh họa các bước nấu được tạo bằng ai.',
        'ảnh minh họa các bước nấu được tạo bằng ai.',
      ].some((sentence) => sentence.startsWith(tail.toLowerCase()))
    ) {
      credits.push(tail);
      intro = intro.slice(0, -tail.length);
    }
  }
  return { intro: intro.trim(), attribution: credits.join(' ') };
}
