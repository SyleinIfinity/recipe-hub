import { createElement as h } from 'react';

const ATTRIBUTION_START =
  /(?:^|\s+)(Ảnh\s+(?:bìa|bước\s*\d+|minh\s+họa)\s*:[\s\S]*)$/i;
const URL_TOKEN = /(https?:\/\/[^\s,)]+)/g;

export function splitAttribution(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { intro: '', attribution: '' };
  }
  const match = text.match(ATTRIBUTION_START);
  if (!match) {
    return { intro: text.trim(), attribution: '' };
  }
  const attribution = match[1].trim();
  const intro = text.slice(0, match.index).trim();
  return { intro, attribution };
}

export function AttributionNote({ text }) {
  if (!text) return null;
  const parts = text.split(URL_TOKEN);
  return h(
    'aside',
    { className: 'recipe-attribution', 'aria-label': 'Nguồn ảnh và bản quyền' },
    h('strong', null, 'Nguồn ảnh & bản quyền: '),
    parts.map((part, idx) =>
      /^https?:\/\//i.test(part)
        ? h(
            'a',
            {
              key: idx,
              href: part,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            part
              .replace(/^https?:\/\//i, '')
              .replace(/^www\./i, '')
              .slice(0, 48) + (part.length > 56 ? '…' : ''),
          )
        : part,
    ),
  );
}
