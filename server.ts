import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'FrameCut Studio API' });
  });

  // 1. AI Auto-Color Correction (analyzes current canvas frame via Gemini 4 Hydrogen)
  app.post('/api/ai/auto-color', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, clipTitle, targetMood, lang } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || imageBase64.length < 32 || imageBase64.length > 4_500_000) {
        return res.status(400).json({ error: 'Invalid or oversized frame payload.' });
      }
      const cleanMime = typeof mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(mimeType) ? mimeType : 'image/jpeg';
      const safeTitle = typeof clipTitle === 'string' ? clipTitle.slice(0, 80) : 'Video Clip';
      const safeMood = typeof targetMood === 'string' ? targetMood.slice(0, 60) : 'balanced cinematic';
      const replyLang = lang === 'en' ? 'English' : 'Bengali';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: imageBase64,
              },
            },
            {
              text: `Analyze this video frame from "${safeTitle}" and calibrate professional color correction parameters for a "${safeMood}" look.
Return values within these ranges:
- brightness: 75 to 130 (100 is neutral)
- contrast: 85 to 140 (100 is neutral)
- saturation: 0 to 150 (100 is neutral)
- temperature: -35 to 35 (negative = cooler blue, positive = warmer amber, 0 = neutral)
- vignette: 0 to 55
- fade: 0 to 25
- sharpness: 0 to 30
- presetId: one of "original", "teal-orange", "kodak-warm", "noir", "nordic-cool", "golden-hour", "cyber-dusk", "vivid"
- summary: short 1-sentence explanation in ${replyLang} describing what was corrected (exposure, white balance, contrast).`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              brightness: { type: Type.NUMBER },
              contrast: { type: Type.NUMBER },
              saturation: { type: Type.NUMBER },
              temperature: { type: Type.NUMBER },
              vignette: { type: Type.NUMBER },
              fade: { type: Type.NUMBER },
              sharpness: { type: Type.NUMBER },
              presetId: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
            required: [
              'brightness',
              'contrast',
              'saturation',
              'temperature',
              'vignette',
              'fade',
              'sharpness',
              'presetId',
              'summary',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI Auto-Color failed.';
      console.error('[AI Auto-Color Error]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // 2. AI Auto-Edit Director (sequences clips, trims, sets transitions, color LUT, and captions)
  app.post('/api/ai/auto-edit', async (req: Request, res: Response) => {
    try {
      const { clips, aspectRatio, goal, lang } = req.body ?? {};
      if (!Array.isArray(clips) || clips.length === 0 || clips.length > 30) {
        return res.status(400).json({ error: 'Provide between 1 and 30 clips for AI Auto-Edit.' });
      }
      const sanitizedClips = clips.map((c: Record<string, unknown>) => ({
        id: String(c.id ?? '').slice(0, 64),
        name: String(c.name ?? 'Clip').slice(0, 80),
        type: String(c.type ?? 'image').slice(0, 16),
        duration: Number(c.duration ?? 4),
      }));
      const safeGoal = typeof goal === 'string' ? goal.slice(0, 140) : 'Viral Reels Beat-Sync';
      const safeRatio = typeof aspectRatio === 'string' ? aspectRatio.slice(0, 10) : '9:16';
      const replyLang = lang === 'en' ? 'English' : 'Bengali';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an expert short-form and cinema video editor like Instagram Edits.
Given these timeline media clips: ${JSON.stringify(sanitizedClips)}
Project aspect ratio: ${safeRatio}.
Editing Goal: "${safeGoal}".
Language for captions and summary: ${replyLang}.

Create an energetic, cohesive automated edit plan:
1. Order the clips and pick an ideal trimmed duration (between 2.0 and 6.0 seconds per clip) so pacing feels tight and rhythmic.
2. Assign a professional transitionIn from ["none", "dissolve", "dip-black", "slide-left", "slide-right", "zoom-in", "wipe", "flash"] (first clip should be "dip-black" or "none").
3. Assign a cohesive colorPreset from ["teal-orange", "kodak-warm", "noir", "nordic-cool", "golden-hour", "cyber-dusk", "vivid"].
4. Generate 2 to 4 punchy on-screen captions/titles with startTime (seconds) and duration (seconds) matching the total timeline length.
5. Recommend one audioTrackId from ["beat-lofi", "beat-cinema", "beat-reels"].`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              colorPreset: { type: Type.STRING },
              audioTrackId: { type: Type.STRING },
              sequence: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    clipId: { type: Type.STRING },
                    duration: { type: Type.NUMBER },
                    transitionIn: { type: Type.STRING },
                    transitionDuration: { type: Type.NUMBER },
                    speed: { type: Type.NUMBER },
                  },
                  required: ['clipId', 'duration', 'transitionIn', 'transitionDuration', 'speed'],
                },
              },
              captions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    startTime: { type: Type.NUMBER },
                    duration: { type: Type.NUMBER },
                    animation: { type: Type.STRING },
                  },
                  required: ['text', 'startTime', 'duration', 'animation'],
                },
              },
            },
            required: ['summary', 'colorPreset', 'audioTrackId', 'sequence', 'captions'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI Auto-Edit failed.';
      console.error('[AI Auto-Edit Error]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // 3. AI Auto-Captions Generator
  app.post('/api/ai/captions', async (req: Request, res: Response) => {
    try {
      const { topic, durationSec, style, lang } = req.body ?? {};
      const safeTopic = typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 200) : 'Cinematic daily reel';
      const safeDuration = Math.min(Math.max(Number(durationSec) || 12, 4), 120);
      const safeStyle = typeof style === 'string' ? style.slice(0, 40) : 'punchy';
      const replyLang = lang === 'en' ? 'English' : 'Bengali';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate 4 to 6 short, high-retention video subtitle overlays in ${replyLang} for a ${safeDuration}-second video about: "${safeTopic}". Style: ${safeStyle}.
Keep each caption concise (2 to 6 words) so it fits cleanly on a vertical reel without wrapping awkwardly. Ensure startTime + duration <= ${safeDuration}.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              captions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    startTime: { type: Type.NUMBER },
                    duration: { type: Type.NUMBER },
                    animation: { type: Type.STRING },
                  },
                  required: ['text', 'startTime', 'duration', 'animation'],
                },
              },
            },
            required: ['captions'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI Captions failed.';
      console.error('[AI Captions Error]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // 4. AI Social Media Copy & Hashtags Generator
  app.post('/api/ai/social-copy', async (req: Request, res: Response) => {
    try {
      const { projectTitle, platform, clipsSummary, lang } = req.body ?? {};
      const safeTitle = typeof projectTitle === 'string' ? projectTitle.slice(0, 100) : 'Untitled Edit';
      const safePlatform = typeof platform === 'string' ? platform.slice(0, 40) : 'Instagram Reels';
      const safeClips = typeof clipsSummary === 'string' ? clipsSummary.slice(0, 200) : 'Visual montage';
      const replyLang = lang === 'en' ? 'English' : 'Bengali';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Write an engaging social media post caption and 6 hashtags in ${replyLang} for ${safePlatform}.
Project title: "${safeTitle}". Scenes: "${safeClips}".`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hook: { type: Type.STRING },
              caption: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['hook', 'caption', 'hashtags'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Social copy generation failed.';
      console.error('[AI Social Copy Error]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // 5. AI Text-to-Voice (Multilingual TTS with 12 Voice Artists)
  const ALLOWED_TTS_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    try {
      const {
        text,
        prebuiltVoice,
        artistStyle,
        deliveryStyle,
        targetLanguage,
        translateToLanguage,
      } = req.body ?? {};

      if (typeof text !== 'string' || text.trim().length === 0 || text.length > 1500) {
        return res.status(400).json({ error: 'Please provide script text between 1 and 1500 characters.' });
      }

      const safeVoice =
        typeof prebuiltVoice === 'string' && ALLOWED_TTS_VOICES.has(prebuiltVoice)
          ? prebuiltVoice
          : 'Kore';
      const safeArtistStyle =
        typeof artistStyle === 'string' ? artistStyle.slice(0, 240) : 'Natural, clear narrator';
      const safeDelivery =
        typeof deliveryStyle === 'string' ? deliveryStyle.slice(0, 80) : 'Natural';
      const safeLang =
        typeof targetLanguage === 'string' && targetLanguage.trim()
          ? targetLanguage.trim().slice(0, 60)
          : 'auto';

      const ai = getGeminiClient();
      let spokenText = text.trim();

      if (translateToLanguage === true && safeLang.toLowerCase() !== 'auto') {
        const translationRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Translate and adapt the following short video voiceover script naturally into ${safeLang}. Output ONLY the translated script text ready to be spoken aloud, with no quotes, labels, or explanations:\n\n${spokenText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const translated = (translationRes.text ?? '').trim();
        if (translated) {
          spokenText = translated.slice(0, 1800);
        }
      }

      const langDirective =
        safeLang.toLowerCase() !== 'auto'
          ? `Speak fluently in ${safeLang} with natural native pronunciation.`
          : 'Speak naturally in the exact language of the text.';

      const combinedStyle = `${safeArtistStyle} Mood/Delivery: ${safeDelivery}. ${langDirective}`.trim();

      const ttsResponse = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style: combinedStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const audioPart = ttsResponse.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data
      );
      const base64Audio = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        return res.status(502).json({ error: 'Voice model returned no audio output.' });
      }

      return res.json({
        audioBase64: base64Audio,
        mimeType,
        spokenText,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI Text-to-Voice failed.';
      console.error('[AI TTS Error]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or production static assets
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !hmrDisabled,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FrameCut Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FrameCut Studio server:', err);
  process.exit(1);
});
