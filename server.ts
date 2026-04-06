import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import ffmpeg from "fluent-ffmpeg";
import fs from "fs";
import cors from "cors";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: "100mb" }));
  app.use(express.urlencoded({ limit: "100mb", extended: true }));

  // Ensure directories exist
  const uploadsDir = path.join(__dirname, "uploads");
  const outputDir = path.join(__dirname, "output");
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir);

  // Configure Multer for video uploads
  const upload = multer({ 
    dest: uploadsDir,
    limits: { fileSize: 500 * 1024 * 1024 } // 500MB limit
  });

  // API Routes
  app.post("/api/process-clips", (req, res, next) => {
    upload.single("video")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ error: "File too large. Maximum size is 500MB." });
        }
        return res.status(400).json({ error: err.message });
      } else if (err) {
        return res.status(500).json({ error: "An unknown error occurred during upload." });
      }
      next();
    });
  }, async (req: any, res: any) => {
    try {
      const file = req.file;
      const clipsData = JSON.parse(req.body.clips);
      const isVertical = req.body.isVertical === "true";

      if (!Array.isArray(clipsData)) {
        throw new Error("Invalid clips data format. Expected an array.");
      }

      if (!file) {
        return res.status(400).json({ error: "No video file uploaded" });
      }

      const inputPath = file.path;
      const results = [];

      console.log(`Processing video: ${file.originalname}, size: ${file.size} bytes`);

      // Get video dimensions and rotation
      const metadata: any = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(inputPath, (err, data) => {
          if (err) {
            console.error("FFprobe error:", err);
            reject(new Error("Failed to analyze video metadata. The file might be corrupted or in an unsupported format."));
          } else {
            resolve(data);
          }
        });
      });

      const videoStream = metadata.streams.find((s: any) => s.codec_type === "video");
      if (!videoStream) {
        throw new Error("No video stream found in the uploaded file.");
      }

      let vidWidth = videoStream.width;
      let vidHeight = videoStream.height;
      
      // Handle rotation metadata (common in mobile videos)
      const rotation = videoStream.side_data_list?.find((sd: any) => sd.side_data_type === "Display Matrix")?.rotation || 0;
      if (Math.abs(rotation) === 90 || Math.abs(rotation) === 270) {
        [vidWidth, vidHeight] = [vidHeight, vidWidth];
      }

      console.log(`Video dimensions: ${vidWidth}x${vidHeight}, rotation: ${rotation}`);

      for (let i = 0; i < clipsData.length; i++) {
        const clip = clipsData[i];
        const outputFilename = `clip-${Date.now()}-${i}.mp4`;
        const outputPath = path.join(outputDir, outputFilename);

        console.log(`Processing clip ${i + 1}/${clipsData.length}: ${clip.start}s to ${clip.end}s`);

        try {
          await new Promise((resolve, reject) => {
            let command = ffmpeg(inputPath)
              .seek(clip.start) // Accurate seek (after input)
              .duration(clip.end - clip.start)
              .videoCodec("libx264")
              .audioCodec("aac")
              .outputOptions([
                "-preset fast",
                "-crf 23",
                "-pix_fmt yuv420p",
                "-movflags +faststart",
                "-profile:v high", // Standard for modern players
                "-level 4.1",
                "-r 30", // Force constant frame rate for better compatibility
                "-b:a 128k",
                "-ar 44100",
                "-avoid_negative_ts make_zero"
              ]);

            const videoFilters: string[] = [];

            // Apply watermark removal (delogo) if coordinates are provided
            if (Array.isArray(clip.watermarks) && clip.watermarks.length > 0) {
              clip.watermarks.forEach((w: any) => {
                const x = Math.max(0, Math.round((w.x / 1000) * vidWidth));
                const y = Math.max(0, Math.round((w.y / 1000) * vidHeight));
                const width = Math.max(1, Math.round((w.width / 1000) * vidWidth));
                const height = Math.max(1, Math.round((w.height / 1000) * vidHeight));
                
                const safeWidth = Math.min(width, vidWidth - x);
                const safeHeight = Math.min(height, vidHeight - y);
                
                if (safeWidth > 0 && safeHeight > 0) {
                  videoFilters.push(`delogo=x=${x}:y=${y}:w=${safeWidth}:h=${safeHeight}`);
                }
              });
            }

            if (isVertical) {
              videoFilters.push("scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black");
            }

            if (videoFilters.length > 0) {
              command = command.videoFilters(videoFilters);
            }

            command
              .output(outputPath)
              .on("start", (cmd) => console.log(`FFmpeg command: ${cmd}`))
              .on("end", () => {
                if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
                  console.log(`Finished processing clip ${i}`);
                  resolve(null);
                } else {
                  reject(new Error(`Clip ${i} output file was not created or is empty.`));
                }
              })
              .on("error", (err, stdout, stderr) => {
                console.error(`Error processing clip ${i}:`, err.message);
                console.error("FFmpeg stderr:", stderr);
                reject(new Error(`FFmpeg error on clip ${i}: ${err.message}`));
              })
              .run();
          });

          results.push({
            id: i,
            title: clip.title,
            url: `/output/${outputFilename}`,
            downloadUrl: `/api/download/${outputFilename}`,
            filename: outputFilename
          });
        } catch (clipError: any) {
          console.error(`Failed to process clip ${i}:`, clipError);
          // Continue with other clips if one fails? 
          // For now, let's throw to be safe, or just log and skip.
          // Actually, let's just throw to let the user know.
          throw clipError;
        }
      }

      // Cleanup input file
      fs.unlinkSync(inputPath);

      res.json({ clips: results });
    } catch (error: any) {
      console.error("Processing error:", error);
      res.status(500).json({ error: error.message || "Failed to process video clips" });
    }
  });

  // Dedicated download route
  app.get("/api/download/:filename", (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(__dirname, "output", filename);
    
    if (fs.existsSync(filePath)) {
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Type", "video/mp4");
      res.sendFile(filePath);
    } else {
      res.status(404).send("File not found");
    }
  });

  // Serve processed clips statically as well
  app.use("/output", express.static(path.join(__dirname, "output")));

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(console.error);
