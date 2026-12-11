import type { CardImage, Settings } from '../../shared/post';

export const WIDTH = 1080;
export const HEIGHT = 1350;
const LEFT = 86;
const MAX_TEXT = WIDTH - LEFT * 2 + 20;
const SANS = '"Inter Variable", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const MONO = '"DM Mono", ui-monospace, monospace';
const LINE = 64;

const KEYWORDS = /^(SELECT|FROM|WHERE|GROUP|BY|HAVING|ORDER|LIMIT|OFFSET|AS|ASC|DESC|JOIN|LEFT|ON|AND|OR|NOT|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|def|return|if|elif|else|for|in|while|import|class|const|let|var|function|await|async|new|echo|sudo|git)$/i;

function colour(token: string, next: string) {
  if (/^["']/.test(token)) return '#7ee83f';
  if (/^(#|--|\/\/)/.test(token)) return '#7a7f9a';
  if (/^\d/.test(token)) return '#ff8a3d';
  if (/^(NULL|None|null|true|false|True|False)$/.test(token)) return '#ff8a3d';
  if (KEYWORDS.test(token)) return '#d36bff';
  if (next.startsWith('(')) return '#ffd54a';
  return '#f4f4fb';
}

export const highlight = (line: string, language: string) => {
  const comment = language === 'sql' ? '--.*' : language === 'javascript' ? '\\/\\/.*' : '#.*';
  const tokens = line.match(new RegExp(`${comment}|"[^"]*"|'[^']*'|[A-Za-z_]\\w*|\\d+(?:\\.\\d+)?|\\s+|.`, 'g')) ?? [];
  return tokens.map((t, i) => ({ text: t, colour: colour(t, tokens[i + 1] ?? '') }));
};

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const attempt = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(attempt).width > max) { lines.push(line); line = word; }
      else line = attempt;
    }
    return [...lines, line];
  });
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Could not load the profile photo.'));
  img.src = src;
});

/** Draws the card and returns the problems found; an empty list means everything fits. */
export async function drawPostImage(canvas: HTMLCanvasElement, image: CardImage, who: Pick<Settings, 'displayName' | 'handle' | 'avatar'>) {
  await Promise.all([`400 44px "Inter Variable"`, `700 50px "Inter Variable"`, `400 36px "DM Mono"`].map((f) => document.fonts.load(f)));
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const problems: string[] = [];

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = 'middle';

  // Measure first: the whole block is centred vertically, as in the reference cards.
  ctx.font = `400 44px ${SANS}`;
  const paragraphs = image.text.map((t) => wrap(ctx, t, MAX_TEXT));
  const optionLines = image.options.length ? wrap(ctx, image.options.join('\n'), MAX_TEXT) : [];
  const textHeight = paragraphs.reduce((h, p) => h + p.length * LINE, 0) + (paragraphs.length - 1) * LINE;

  let codeSize = 36;
  const codeLines = image.code?.source.replace(/\t/g, '  ').split('\n') ?? [];
  const codeWidth = WIDTH - 140;
  if (codeLines.length) {
    const longest = codeLines.reduce((a, b) => (a.length >= b.length ? a : b));
    do { ctx.font = `400 ${codeSize}px ${MONO}`; } while (ctx.measureText(longest).width > codeWidth - 80 && --codeSize > 26);
    if (ctx.measureText(longest).width > codeWidth - 80) problems.push('A code line is too wide for the card.');
  }
  const codeLine = Math.round(codeSize * 1.5);
  const codeHeight = codeLines.length ? codeLines.length * codeLine + 72 : 0;

  const HEADER = 158;
  const extra = codeHeight ? 52 + codeHeight : optionLines.length ? LINE + optionLines.length * LINE : 0;
  const total = HEADER + 70 + textHeight + extra;
  if (total > HEIGHT - 120) problems.push('Too much content for one card. Shorten the text or code.');
  let y = Math.max(60, Math.round((HEIGHT - total) / 2));

  // Header
  const cx = 78 + HEADER / 2;
  const cy = y + HEADER / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, HEADER / 2, 0, Math.PI * 2);
  ctx.clip();
  if (who.avatar) {
    const img = await loadImage(who.avatar);
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 78, y, HEADER, HEADER);
  } else {
    ctx.fillStyle = '#131313';
    ctx.fillRect(78, y, HEADER, HEADER);
    ctx.fillStyle = '#fff';
    ctx.font = `600 58px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('DO', cx, cy + 3);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.fillStyle = '#0f1419';
  ctx.font = `700 50px ${SANS}`;
  ctx.fillText(who.displayName, 260, who.handle ? cy - 26 : cy);
  if (who.handle) {
    ctx.fillStyle = '#687684';
    ctx.font = `400 38px ${SANS}`;
    ctx.fillText(who.handle.startsWith('@') ? who.handle : `@${who.handle}`, 260, cy + 34);
  }
  y += HEADER + 70;

  // Body
  ctx.fillStyle = '#0f1419';
  ctx.font = `400 44px ${SANS}`;
  const writeLines = (lines: string[]) => {
    for (const line of lines) {
      if (ctx.measureText(line).width > MAX_TEXT) problems.push('A word is too long to wrap.');
      ctx.fillText(line, LEFT, y + LINE / 2);
      y += LINE;
    }
  };
  paragraphs.forEach((p, i) => { if (i) y += LINE; writeLines(p); });
  if (optionLines.length) { y += LINE; writeLines(optionLines); }

  if (codeHeight) {
    y += 52;
    ctx.fillStyle = '#05021a';
    ctx.beginPath();
    ctx.roundRect(70, y, codeWidth, codeHeight, 32);
    ctx.fill();
    ctx.font = `400 ${codeSize}px ${MONO}`;
    codeLines.forEach((line, i) => {
      let x = 110;
      for (const part of highlight(line, image.code!.language)) {
        ctx.fillStyle = part.colour;
        ctx.fillText(part.text, x, y + 36 + codeLine * i + codeLine / 2);
        x += ctx.measureText(part.text).width;
      }
    });
  }
  return [...new Set(problems)];
}
