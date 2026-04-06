import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface Watermark {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViralClip {
  start: number;
  end: number;
  title: string;
  caption: string;
  watermarks?: Watermark[];
}

export async function analyzeVideoForViralMoments(
  videoBase64: string,
  mimeType: string,
  numClips: number,
  clipLength: string,
  style: string
): Promise<ViralClip[]> {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Analyze this video and identify ${numClips} highly engaging, "viral" moments suitable for social media (Shorts/TikTok/Reels). 
Each clip should be approximately ${clipLength} long. 
The style of the content is ${style}.

CRITICAL: Also detect any visible watermarks, logos, or overlaid text that should be removed. 
For each clip, provide the bounding box coordinates (x, y, width, height) of any watermarks found. 
Coordinates should be normalized (0-1000) relative to the video dimensions.

Return the results as a JSON array of objects, each with 'start' (seconds), 'end' (seconds), 'title', 'caption', and an optional 'watermarks' array.`;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              data: videoBase64,
              mimeType: mimeType,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            start: { type: Type.NUMBER, description: "Start time in seconds" },
            end: { type: Type.NUMBER, description: "End time in seconds" },
            title: { type: Type.STRING, description: "Catchy title for the clip" },
            caption: { type: Type.STRING, description: "Viral caption for the clip" },
            watermarks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  x: { type: Type.NUMBER, description: "Normalized X coordinate (0-1000)" },
                  y: { type: Type.NUMBER, description: "Normalized Y coordinate (0-1000)" },
                  width: { type: Type.NUMBER, description: "Normalized width (0-1000)" },
                  height: { type: Type.NUMBER, description: "Normalized height (0-1000)" },
                },
                required: ["x", "y", "width", "height"],
              },
              description: "List of detected watermarks in this clip",
            },
          },
          required: ["start", "end", "title", "caption"],
        },
      },
    },
  });

  try {
    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (error) {
    console.error("Failed to parse Gemini response:", error);
    return [];
  }
}
