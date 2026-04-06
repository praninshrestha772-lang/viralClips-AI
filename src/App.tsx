import React, { useState, useCallback, useRef } from "react";
import { 
  Upload, 
  Video, 
  Music, 
  Settings, 
  Zap, 
  Download, 
  Loader2, 
  Play, 
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Scissors
} from "lucide-react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "motion/react";
import { analyzeVideoForViralMoments, ViralClip } from "./services/geminiService";
import axios from "axios";
import { cn } from "./lib/utils";

interface ProcessedClip extends ViralClip {
  id: number;
  url: string;
  downloadUrl: string;
  filename: string;
}

export default function App() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processedClips, setProcessedClips] = useState<ProcessedClip[]>([]);
  const [selectedClip, setSelectedClip] = useState<ProcessedClip | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ [key: string]: number }>({});
  const [error, setError] = useState<string | null>(null);
  
  // Settings
  const [style, setStyle] = useState("Hype 🔥");
  const [format, setFormat] = useState("Vertical Shorts (9:16)");
  const [clipLength, setClipLength] = useState("30 seconds");
  const [numClips, setNumClips] = useState(3);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      setVideoFile(file);
      setVideoPreview(URL.createObjectURL(file));
      setProcessedClips([]);
      setError(null);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "video/*": [".mp4", ".mov", ".avi"] },
    multiple: false
  } as any);

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64String = (reader.result as string).split(",")[1];
        resolve(base64String);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleDownload = async (clip: ProcessedClip) => {
    try {
      const response = await axios({
        url: clip.downloadUrl,
        method: "GET",
        responseType: "blob",
        onDownloadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / (progressEvent.total || 1));
          setDownloadProgress(prev => ({ ...prev, [clip.filename]: percentCompleted }));
        },
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", clip.filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      
      // Reset progress after a short delay
      setTimeout(() => {
        setDownloadProgress(prev => {
          const next = { ...prev };
          delete next[clip.filename];
          return next;
        });
      }, 2000);
    } catch (err) {
      console.error("Download error:", err);
      setError("Failed to download the clip. Please try again.");
    }
  };

  const handleGenerate = async () => {
    if (!videoFile) return;

    try {
      setIsAnalyzing(true);
      setError(null);
      
      const base64 = await fileToBase64(videoFile);
      const viralMoments = await analyzeVideoForViralMoments(
        base64,
        videoFile.type,
        numClips,
        clipLength,
        style
      );

      if (viralMoments.length === 0) {
        throw new Error("Gemini couldn't find any viral moments. Try a different video or style.");
      }

      setIsAnalyzing(false);
      setIsProcessing(true);

      // Send to backend for actual cutting
      const formData = new FormData();
      formData.append("video", videoFile);
      formData.append("clips", JSON.stringify(viralMoments));
      formData.append("isVertical", String(format.includes("Vertical")));

      const response = await axios.post("/api/process-clips", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 0 // Disable timeout for long video processing
      });

      if (!response.data || !response.data.clips) {
        throw new Error("The server failed to process the video clips. Please try again.");
      }

      const backendClips = response.data.clips.map((clip: any, index: number) => ({
        ...viralMoments[index],
        id: clip.id,
        url: clip.url,
        downloadUrl: clip.downloadUrl,
        filename: clip.filename
      }));

      setProcessedClips(backendClips);
    } catch (err: any) {
      console.error("Processing error details:", err);
      const serverErrorMessage = err.response?.data?.error;
      const axiosErrorMessage = err.message;
      setError(serverErrorMessage || axiosErrorMessage || "An unexpected error occurred during processing.");
    } finally {
      setIsAnalyzing(false);
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-purple-500/30">
      {/* Header */}
      <header className="border-b border-white/10 bg-black/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-gradient-to-br from-purple-600 to-pink-600 rounded-xl flex items-center justify-center shadow-lg shadow-purple-500/20">
              <Zap className="w-6 h-6 text-white fill-white" />
            </div>
            <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-white/60">
              ViralClip AI
            </h1>
          </div>
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-white/60">
            <a href="#" className="hover:text-white transition-colors">How it works</a>
            <a href="#" className="hover:text-white transition-colors">Pricing</a>
            <button className="px-4 py-2 bg-white text-black rounded-full hover:bg-white/90 transition-all active:scale-95">
              Upgrade Pro
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Settings & Upload */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bg-white/5 border border-white/10 rounded-3xl p-6 space-y-6">
              <div className="flex items-center gap-2 text-purple-400 font-semibold mb-2">
                <Settings className="w-5 h-5" />
                <h2>Clip Settings</h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-white/40 mb-2 block">Style</label>
                  <select 
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none transition-all"
                  >
                    {["Funny 😂", "Hype 🔥", "Motivational 💪", "Meme 🤡", "Educational 📚"].map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-white/40 mb-2 block">Format</label>
                  <div className="grid grid-cols-2 gap-2">
                    {["Vertical Shorts (9:16)", "Horizontal (16:9)"].map(f => (
                      <button
                        key={f}
                        onClick={() => setFormat(f)}
                        className={cn(
                          "px-3 py-2 rounded-xl text-xs font-medium border transition-all",
                          format === f 
                            ? "bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-500/20" 
                            : "bg-black/40 border-white/10 text-white/60 hover:border-white/20"
                        )}
                      >
                        {f.split(" ")[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-white/40 mb-2 block">Length</label>
                    <select 
                      value={clipLength}
                      onChange={(e) => setClipLength(e.target.value)}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none"
                    >
                      {["15 seconds", "30 seconds", "60 seconds"].map(l => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-white/40 mb-2 block">Count</label>
                    <input 
                      type="number" 
                      min="1" 
                      max="10"
                      value={numClips}
                      onChange={(e) => setNumClips(parseInt(e.target.value))}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-white/5 border border-white/10 rounded-3xl p-6">
              <div className="flex items-center gap-2 text-pink-400 font-semibold mb-4">
                <Music className="w-5 h-5" />
                <h2>Background Music</h2>
              </div>
              <p className="text-sm text-white/40 mb-4 italic">Optional: Upload music to overlay on clips.</p>
              <div className="border-2 border-dashed border-white/10 rounded-2xl p-4 text-center hover:border-pink-500/50 transition-colors cursor-pointer">
                <Music className="w-8 h-8 text-white/20 mx-auto mb-2" />
                <span className="text-xs text-white/60">Drop MP3 or WAV</span>
              </div>
            </section>
          </div>

          {/* Right Column: Upload & Results */}
          <div className="lg:col-span-8 space-y-8">
            
            {/* Upload Area */}
            {!videoFile ? (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                {...getRootProps()}
                className={cn(
                  "relative group cursor-pointer h-[400px] rounded-[40px] border-2 border-dashed flex flex-col items-center justify-center transition-all duration-500",
                  isDragActive ? "border-purple-500 bg-purple-500/5" : "border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/[0.07]"
                )}
              >
                <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-pink-500/10 opacity-0 group-hover:opacity-100 transition-opacity rounded-[40px]" />
                <div className="w-20 h-20 bg-white/10 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500">
                  <Upload className="w-10 h-10 text-white/60 group-hover:text-white transition-colors" />
                </div>
                <h3 className="text-2xl font-bold mb-2">Upload your video</h3>
                <p className="text-white/40 text-center max-w-xs">
                  Drag and drop your MP4 or MOV file here. <br />
                  <span className="text-xs font-medium text-white/20 mt-2 block">(Max 500MB)</span>
                </p>
                <input {...getInputProps()} />
              </motion.div>
            ) : (
              <div className="space-y-6">
                <div className="relative rounded-[32px] overflow-hidden border border-white/10 bg-black aspect-video">
                  <video 
                    src={videoPreview!} 
                    controls 
                    className="w-full h-full object-contain"
                  />
                  <button 
                    onClick={() => { setVideoFile(null); setVideoPreview(null); setProcessedClips([]); }}
                    className="absolute top-4 right-4 bg-black/60 hover:bg-black backdrop-blur-md text-white/60 hover:text-white p-2 rounded-full transition-all"
                  >
                    <AlertCircle className="w-5 h-5 rotate-45" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <button
                    disabled={isAnalyzing || isProcessing}
                    onClick={handleGenerate}
                    className={cn(
                      "w-full sm:w-auto flex-1 h-14 rounded-2xl font-bold text-lg flex items-center justify-center gap-3 transition-all active:scale-[0.98]",
                      isAnalyzing || isProcessing 
                        ? "bg-white/10 text-white/40 cursor-not-allowed" 
                        : "bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-xl shadow-purple-500/20 hover:shadow-purple-500/40"
                    )}
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-6 h-6 animate-spin" />
                        AI Analyzing...
                      </>
                    ) : isProcessing ? (
                      <>
                        <Scissors className="w-6 h-6 animate-pulse" />
                        Cutting Clips...
                      </>
                    ) : (
                      <>
                        <Zap className="w-6 h-6 fill-white" />
                        Generate Viral Clips
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Error Message */}
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4 flex items-start gap-3"
                >
                  <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-200">{error}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Results Grid */}
            <div className="space-y-6">
              {processedClips.length > 0 && (
                <div className="flex items-center justify-between">
                  <h2 className="text-2xl font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-6 h-6 text-green-500" />
                    Generated Clips
                  </h2>
                  <span className="text-sm text-white/40">{processedClips.length} clips ready</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {processedClips.map((clip, idx) => (
                  <motion.div
                    key={clip.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    className="group bg-white/5 border border-white/10 rounded-3xl overflow-hidden hover:border-purple-500/30 transition-all"
                  >
                    <div className="aspect-[9/16] bg-black relative cursor-pointer" onClick={() => setSelectedClip(clip)}>
                      <video 
                        src={clip.url} 
                        className="w-full h-full object-cover"
                        loop
                        muted
                        onMouseOver={(e) => e.currentTarget.play()}
                        onMouseOut={(e) => e.currentTarget.pause()}
                      />
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="w-16 h-16 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center border border-white/30 scale-90 group-hover:scale-100 transition-transform duration-300">
                          <Play className="w-8 h-8 text-white fill-white ml-1" />
                        </div>
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-6 pointer-events-none">
                        <p className="text-xs font-bold text-purple-400 uppercase tracking-widest mb-1">Clip #{idx + 1}</p>
                        <h3 className="text-lg font-bold leading-tight mb-4">{clip.title}</h3>
                        <div className="flex gap-2 pointer-events-auto">
                          <button 
                            onClick={(e) => { e.stopPropagation(); setSelectedClip(clip); }}
                            className="flex-1 bg-white/10 backdrop-blur-md text-white h-10 rounded-xl font-bold text-sm flex items-center justify-center gap-2 hover:bg-white/20 transition-all border border-white/10"
                          >
                            <Play className="w-4 h-4 fill-white" />
                            Watch
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDownload(clip); }}
                            disabled={!!downloadProgress[clip.filename]}
                            className={cn(
                              "flex-1 h-10 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all relative overflow-hidden",
                              downloadProgress[clip.filename] 
                                ? "bg-purple-500/20 text-purple-400 cursor-wait"
                                : "bg-white text-black hover:bg-purple-500 hover:text-white"
                            )}
                          >
                            {downloadProgress[clip.filename] ? (
                              <>
                                <div 
                                  className="absolute left-0 top-0 bottom-0 bg-purple-500/30 transition-all duration-300" 
                                  style={{ width: `${downloadProgress[clip.filename]}%` }}
                                />
                                <span className="relative z-10">{downloadProgress[clip.filename]}%</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-4 h-4" />
                                Download
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="absolute top-4 left-4 flex flex-col gap-2">
                        <div className="bg-black/40 backdrop-blur-md px-2 py-1 rounded-lg text-[10px] font-bold border border-white/10">
                          {Math.floor(clip.start)}s - {Math.floor(clip.end)}s
                        </div>
                        {Array.isArray(clip.watermarks) && clip.watermarks.length > 0 && (
                          <div className="bg-purple-500/80 backdrop-blur-md px-2 py-1 rounded-lg text-[10px] font-bold border border-purple-400/30 flex items-center gap-1">
                            <Zap className="w-3 h-3 fill-white" />
                            AI Watermark Removed
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="p-4">
                      <p className="text-sm text-white/60 line-clamp-2 italic">"{clip.caption}"</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Loading Placeholders */}
              {(isAnalyzing || isProcessing) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {[...Array(numClips)].map((_, i) => (
                    <div key={i} className="aspect-[9/16] bg-white/5 border border-white/10 rounded-3xl animate-pulse flex flex-col items-center justify-center p-8 text-center">
                      <div className="w-12 h-12 bg-white/10 rounded-full mb-4 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-white/20" />
                      </div>
                      <div className="h-4 w-3/4 bg-white/10 rounded-full mb-2" />
                      <div className="h-4 w-1/2 bg-white/10 rounded-full" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-4 py-12 border-t border-white/10 mt-12 text-center">
        <p className="text-white/20 text-sm">
          Made with ❤️ using Gemini AI + Express + React <br />
          © 2026 ViralClip AI. All rights reserved.
        </p>
      </footer>

      {/* Viewing Modal */}
      <AnimatePresence>
        {selectedClip && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8"
          >
            <div 
              className="absolute inset-0 bg-black/90 backdrop-blur-xl" 
              onClick={() => setSelectedClip(null)}
            />
            
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="relative w-full max-w-4xl bg-[#111] rounded-[40px] border border-white/10 overflow-hidden shadow-2xl flex flex-col md:flex-row h-[80vh] md:h-auto max-h-[90vh]"
            >
              {/* Video Player */}
              <div className="flex-1 bg-black flex items-center justify-center relative group/player">
                <video 
                  src={selectedClip.url} 
                  controls 
                  autoPlay
                  className="w-full h-full object-contain"
                />
                <button 
                  onClick={() => setSelectedClip(null)}
                  className="absolute top-6 right-6 md:hidden bg-white/10 hover:bg-white/20 backdrop-blur-md p-2 rounded-full transition-all"
                >
                  <AlertCircle className="w-6 h-6 rotate-45" />
                </button>
              </div>

              {/* Clip Info */}
              <div className="w-full md:w-80 p-8 flex flex-col justify-between bg-gradient-to-b from-white/[0.02] to-transparent">
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-xs font-bold text-purple-400 uppercase tracking-[0.2em]">Preview Mode</span>
                    <button 
                      onClick={() => setSelectedClip(null)}
                      className="hidden md:block text-white/40 hover:text-white transition-colors"
                    >
                      <AlertCircle className="w-6 h-6 rotate-45" />
                    </button>
                  </div>
                  
                  <h2 className="text-2xl font-bold mb-4 leading-tight">{selectedClip.title}</h2>
                  <p className="text-white/60 text-sm italic mb-6 leading-relaxed">
                    "{selectedClip.caption}"
                  </p>

                  <div className="space-y-4">
                    <div className="flex items-center gap-3 text-sm text-white/40">
                      <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                        <Scissors className="w-4 h-4" />
                      </div>
                      <span>{Math.floor(selectedClip.start)}s - {Math.floor(selectedClip.end)}s</span>
                    </div>
                    {Array.isArray(selectedClip.watermarks) && selectedClip.watermarks.length > 0 && (
                      <div className="flex items-center gap-3 text-sm text-purple-400">
                        <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center">
                          <Zap className="w-4 h-4 fill-purple-400" />
                        </div>
                        <span className="font-medium">Watermark Removed</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-8 space-y-3">
                  <button 
                    onClick={() => handleDownload(selectedClip)}
                    disabled={!!downloadProgress[selectedClip.filename]}
                    className={cn(
                      "w-full h-14 rounded-2xl font-bold flex items-center justify-center gap-3 transition-all shadow-lg relative overflow-hidden",
                      downloadProgress[selectedClip.filename]
                        ? "bg-purple-500/20 text-purple-400 cursor-wait"
                        : "bg-white text-black hover:bg-purple-500 hover:text-white shadow-white/5"
                    )}
                  >
                    {downloadProgress[selectedClip.filename] ? (
                      <>
                        <div 
                          className="absolute left-0 top-0 bottom-0 bg-purple-500/30 transition-all duration-300" 
                          style={{ width: `${downloadProgress[selectedClip.filename]}%` }}
                        />
                        <span className="relative z-10">Downloading {downloadProgress[selectedClip.filename]}%</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-5 h-5" />
                        Download Clip
                      </>
                    )}
                  </button>
                  <button 
                    onClick={() => setSelectedClip(null)}
                    className="w-full bg-white/5 text-white/60 h-14 rounded-2xl font-bold hover:bg-white/10 transition-all"
                  >
                    Back to Grid
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
