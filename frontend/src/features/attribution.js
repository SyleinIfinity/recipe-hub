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

function linkLabel(rawUrl) {
  try {
    const { hostname, pathname } = new URL(rawUrl);
    const host = hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'creativecommons.org') {
      return pathname.includes('/licenses/')
        ? 'Xem giấy phép'
        : 'Creative Commons';
    }
    if (host === 'commons.wikimedia.org') return 'Wikimedia Commons';
    if (host.endsWith('.wikipedia.org') || host === 'wikipedia.org')
      return 'Wikipedia';
    if (host === 'unsplash.com') return 'Unsplash';
    if (host === 'pexels.com') return 'Pexels';
    if (host === 'pixabay.com') return 'Pixabay';
    if (host === 'flickr.com') return 'Flickr';
    return host;
  } catch {
    return 'Nguồn ảnh';
  }
}

export function AttributionNote({ text }) {
  if (!text) return null;
  const parts = text.split(URL_TOKEN);
  return h(
    'footer',
    {
      className: 'recipe-attribution',
      'aria-label': 'Nguồn ảnh và bản quyền',
    },
    h('span', { className: 'recipe-attribution-label' }, 'Nguồn ảnh: '),
    parts.map((part, idx) =>
      /^https?:\/\//i.test(part)
        ? h(
            'a',
            {
              key: idx,
              href: part,
              title: part,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            linkLabel(part),
          )
        : part,
    ),
  );
}
