/**
 * YouTube Shorts Auto-Pipeline
 * Input a niche/topic → fetches image sets from Pexels → organizes into folders
 * Each folder = one ready-to-edit video
 */

import axios from 'axios';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PEXELS_KEY = process.env.PEXELS_API_KEY;
const OUTPUT_DIR = path.join(__dirname, 'output');

// Topic → subtopics / search angles (curated for Shorts performance)
const TOPIC_ANGLES = {
  'dark psychology': ['manipulation tactics', 'body language secrets', 'influence techniques', 'persuasion psychology', 'mind control facts'],
  'finance tips': ['passive income ideas', 'money saving hacks', 'investing for beginners', 'side hustle ideas', 'financial freedom'],
  'motivation': ['success mindset', 'discipline habits', 'morning routines', 'self improvement', 'hustle culture'],
  'history facts': ['ancient civilizations', 'world war secrets', 'historical mysteries', 'forgotten history', 'shocking history facts'],
  'tech facts': ['future technology', 'AI advancements', 'space exploration', 'science discoveries', 'tech innovations'],
  'fitness': ['workout tips', 'home exercises', 'fat loss secrets', 'muscle building', 'nutrition hacks'],
};

async function fetchImages(query, count = 15) {
  if (!PEXELS_KEY) {
    console.log(`⚠️  No Pexels key — using placeholder data for "${query}"`);
    return Array.from({ length: count }, (_, i) => ({
      url: `https://via.placeholder.com/1080x1920?text=${encodeURIComponent(query + ' ' + (i + 1))}`,
      photographer: 'Placeholder',
      filename: `image_${i + 1}.jpg`,
    }));
  }

  try {
    const res = await axios.get('https://api.pexels.com/v1/search', {
      headers: { Authorization: PEXELS_KEY },
      params: { query, per_page: count, orientation: 'portrait' },
    });

    return res.data.photos.map((p, i) => ({
      url: p.src.large2x || p.src.large,
      photographer: p.photographer,
      filename: `${String(i + 1).padStart(2, '0')}_${p.id}.jpg`,
      pexels_url: p.url,
    }));
  } catch (err) {
    console.error(`❌ Pexels fetch failed for "${query}": ${err.message}`);
    return [];
  }
}

async function downloadImage(url, dest) {
  try {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
    await fs.writeFile(dest, res.data);
    return true;
  } catch {
    return false;
  }
}

async function buildVideoPackage(topic, angle, images, index) {
  const safeAngle = angle.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const folderName = `${String(index + 1).padStart(2, '0')}_${safeAngle}`;
  const folderPath = path.join(OUTPUT_DIR, topic.replace(/\s+/g, '-'), folderName);

  await fs.ensureDir(folderPath);

  // Download images
  let downloaded = 0;
  for (const img of images) {
    const dest = path.join(folderPath, img.filename);
    const ok = await downloadImage(img.url, dest);
    if (ok) downloaded++;
    await new Promise(r => setTimeout(r, 200));
  }

  // Write metadata + content guide
  const guide = {
    video_title: angle.charAt(0).toUpperCase() + angle.slice(1),
    topic,
    angle,
    suggested_hook: `"Most people don't know this about ${angle}..."`,
    suggested_cta: 'Follow for more daily facts',
    images_downloaded: downloaded,
    images: images.map(img => ({ file: img.filename, credit: img.photographer })),
    tips: [
      'Keep text overlays minimal — let the images breathe',
      'Use trending audio from TikTok/Reels',
      'First 2 seconds are everything — start with the hook',
      'Post between 6-9am or 6-9pm for max reach',
    ],
  };

  await fs.writeJson(path.join(folderPath, 'guide.json'), guide, { spaces: 2 });
  await fs.writeFile(path.join(folderPath, 'GUIDE.txt'),
    `VIDEO: ${guide.video_title}\n` +
    `HOOK: ${guide.suggested_hook}\n` +
    `CTA: ${guide.suggested_cta}\n\n` +
    `IMAGES: ${downloaded} downloaded\n\n` +
    `TIPS:\n${guide.tips.map(t => '- ' + t).join('\n')}`
  );

  return { angle, folder: folderName, downloaded };
}

export async function runPipeline({ topic, angles, imagesPerVideo = 12 }) {
  console.log(`\n🎬 YouTube Shorts Pipeline`);
  console.log(`📌 Topic: "${topic}"`);
  console.log(`🎯 ${angles.length} videos × ${imagesPerVideo} images each\n`);

  const results = [];

  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    console.log(`[${i + 1}/${angles.length}] Fetching images for: "${angle}"...`);
    const images = await fetchImages(angle, imagesPerVideo);
    const result = await buildVideoPackage(topic, angle, images, i);
    results.push(result);
    console.log(`   ✅ ${result.downloaded} images → output/${topic.replace(/\s+/g, '-')}/${result.folder}/`);
    await new Promise(r => setTimeout(r, 500));
  }

  // Summary file
  const summaryPath = path.join(OUTPUT_DIR, topic.replace(/\s+/g, '-'), 'SUMMARY.txt');
  const summary = [
    `YOUTUBE SHORTS BATCH — "${topic.toUpperCase()}"`,
    `Generated: ${new Date().toLocaleString()}`,
    `Videos: ${results.length}`,
    '',
    ...results.map((r, i) => `${i + 1}. ${r.angle} — ${r.downloaded} images (${r.folder})`),
    '',
    'Each folder contains images + a GUIDE.txt with hook, CTA, and posting tips.',
  ].join('\n');

  await fs.writeFile(summaryPath, summary);

  console.log(`\n✅ Done! ${results.length} video packages ready.`);
  console.log(`📁 output/${topic.replace(/\s+/g, '-')}/`);
  return results;
}

// CLI
const args = process.argv.slice(2);
const getArg = (flag) => { const i = args.indexOf(flag); return i !== -1 ? args[i + 1] : null; };

const topic = getArg('--topic') || 'dark psychology';
const angles = TOPIC_ANGLES[topic] || TOPIC_ANGLES['dark psychology'];
const count = parseInt(getArg('--images') || '12');

runPipeline({ topic, angles, imagesPerVideo: count });
