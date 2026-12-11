import '@fontsource-variable/inter';
import '@fontsource/dm-mono/400.css';
import { drawPostImage } from './postImage';

/** Loaded by the server's headless browser so auto-posts use the same renderer as the phone. Holds no data. */
Object.assign(window, {
  renderCard: async (image: Parameters<typeof drawPostImage>[1], who: Parameters<typeof drawPostImage>[2]) => {
    const canvas = document.createElement('canvas');
    const problems = await drawPostImage(canvas, image, who);
    if (problems.length) throw new Error(problems.join(' '));
    return canvas.toDataURL('image/png').split(',')[1];
  },
});
