/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Lock, 
  Unlock, 
  CheckCircle2, 
  AlertCircle, 
  Camera, 
  Play, 
  Pause, 
  RotateCcw,
  ShieldCheck,
  BrainCircuit,
  Focus,
  Plus,
  Trash2,
  History,
  TrendingUp,
  Clock,
  ChevronRight,
  Target,
  Zap,
  Crown,
  Sparkles,
  X,
  BarChart3,
  Layers
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import confetti from 'canvas-confetti';
import { cn } from './lib/utils';

// Initialize Gemini
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

type AppState = 'setup' | 'focusing' | 'verifying' | 'completed';

interface Distraction {
  id: string;
  name: string;
  icon: string;
  isCustom?: boolean;
}

interface SessionHistory {
  id: string;
  duration: number;
  date: string;
  appsBlocked: number;
  status: 'verified' | 'failed';
  breakReason?: string;
}

const INITIAL_DISTRACTIONS: Distraction[] = [
  { id: 'social', name: 'Social Media', icon: '📱' },
  { id: 'gaming', name: 'Gaming', icon: '🎮' },
  { id: 'streaming', name: 'Streaming', icon: '🎬' },
  { id: 'news', name: 'News', icon: '📰' },
];

export default function App() {
  const [state, setState] = useState<AppState>('setup');
  const [duration, setDuration] = useState(25); // minutes
  const [timeLeft, setTimeLeft] = useState(duration * 60);
  const [isActive, setIsActive] = useState(false);
  const [appsToBlock, setAppsToBlock] = useState<Distraction[]>(INITIAL_DISTRACTIONS);
  const [selectedDistractions, setSelectedDistractions] = useState<string[]>([]);
  const [newAppName, setNewAppName] = useState('');
  const [newAppIcon, setNewAppIcon] = useState('🚀');
  const [showAddApp, setShowAddApp] = useState(false);
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{ success: boolean; message: string; confidenceScore?: number } | null>(null);
  const [workDescription, setWorkDescription] = useState('');
  const [history, setHistory] = useState<SessionHistory[]>([]);
  const [isLockBroken, setIsLockBroken] = useState(false);
  const [showProModal, setShowProModal] = useState(false);
  const [breakReason, setBreakReason] = useState('');
  const [showBreakPrompt, setShowBreakPrompt] = useState(false);
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isActive && timeLeft > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0) {
      setIsActive(false);
      if (timerRef.current) clearInterval(timerRef.current);
      if (state === 'focusing') {
        setState('verifying');
      }
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isActive, timeLeft, state]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && state === 'focusing') {
        setIsLockBroken(true);
        setIsActive(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [state]);

  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.error("Error attempting to enable full-screen mode:", err);
    }
  };

  const exitFullscreen = async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.error("Error attempting to exit full-screen mode:", err);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const addCustomApp = () => {
    if (!newAppName.trim()) return;
    const newApp: Distraction = {
      id: `custom-${Date.now()}`,
      name: newAppName.trim(),
      icon: newAppIcon,
      isCustom: true
    };
    setAppsToBlock(prev => [...prev, newApp]);
    setSelectedDistractions(prev => [...prev, newApp.id]);
    setNewAppName('');
    setNewAppIcon('🚀');
    setShowAddApp(false);
  };

  const removeCustomApp = (id: string) => {
    setAppsToBlock(prev => prev.filter(app => app.id !== id));
    setSelectedDistractions(prev => prev.filter(selectedId => selectedId !== id));
  };

  const startFocus = () => {
    setTimeLeft(duration * 60);
    setIsActive(true);
    setState('focusing');
    setIsLockBroken(false);
    enterFullscreen();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setProofImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const verifyProof = async () => {
    if (!proofImage && !workDescription) return;
    
    setIsVerifying(true);
    try {
      const model = "gemini-3-flash-preview";
      
      let prompt = `As a productivity coach, analyze this proof of work. 
      The user was supposed to be working/studying for ${duration} minutes. 
      They claim they did: "${workDescription}".
      
      If there is an image, verify if it looks like real work (notes, code, books, documents).
      If there is only text, judge if it sounds like a substantial achievement for the time spent.
      
      Respond in JSON format:
      {
        "success": boolean,
        "message": "A short encouraging message or reason for rejection",
        "confidenceScore": number (0-100, how certain are you about this assessment)
      }`;

      const parts: any[] = [{ text: prompt }];
      
      if (proofImage) {
        parts.push({
          inlineData: {
            data: proofImage.split(',')[1],
            mimeType: "image/jpeg"
          }
        });
      }

      const result = await genAI.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: "application/json" }
      });

      const response = JSON.parse(result.text || '{}');
      setVerificationResult(response);
      
      if (response.success) {
        const newSession: SessionHistory = {
          id: Date.now().toString(),
          duration,
          date: new Date().toLocaleDateString(),
          appsBlocked: selectedDistractions.length,
          status: 'verified',
          breakReason: breakReason || undefined
        };
        setHistory(prev => [newSession, ...prev]);
        setState('completed');
        exitFullscreen();
        confetti({
          particleCount: 150,
          spread: 70,
          origin: { y: 0.6 }
        });
      }
    } catch (error) {
      console.error("Verification failed:", error);
      setVerificationResult({ success: false, message: "AI verification failed. Please try again." });
    } finally {
      setIsVerifying(false);
    }
  };

  const reset = () => {
    setState('setup');
    setProofImage(null);
    setVerificationResult(null);
    setWorkDescription('');
    setIsActive(false);
    setIsLockBroken(false);
    setBreakReason('');
    setShowBreakPrompt(false);
    exitFullscreen();
  };

  const totalFocusTime = history.reduce((acc, curr) => acc + curr.duration, 0);

  const ProModal = () => (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-xl"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="relative w-full max-w-2xl glass rounded-[3rem] overflow-hidden"
      >
        {/* Close Button */}
        <button 
          onClick={() => setShowProModal(false)}
          className="absolute top-8 right-8 p-2 text-white/20 hover:text-white transition-colors z-10"
        >
          <X className="w-6 h-6" />
        </button>

        <div className="grid md:grid-cols-2">
          {/* Left: Visual */}
          <div className="p-12 bg-gradient-to-br from-emerald-500/20 to-blue-500/20 flex flex-col justify-center items-center text-center space-y-6 border-r border-white/5">
            <div className="w-20 h-20 bg-emerald-500 rounded-[2rem] flex items-center justify-center shadow-2xl shadow-emerald-500/50">
              <Crown className="text-black w-10 h-10" />
            </div>
            <div>
              <h2 className="text-3xl font-bold tracking-tight">FocusGuard Pro</h2>
              <p className="text-emerald-400 font-bold uppercase tracking-[0.2em] text-[10px] mt-2">The Ultimate Commitment</p>
            </div>
            <p className="text-white/40 text-sm font-light leading-relaxed">
              Unlock the full potential of your focus with advanced neural verification and unlimited sessions.
            </p>
          </div>

          {/* Right: Features & Pricing */}
          <div className="p-12 space-y-8">
            <div className="space-y-4">
              {[
                { icon: <BrainCircuit className="w-4 h-4 text-emerald-400" />, title: "Neural Verification+", desc: "More accurate AI analysis" },
                { icon: <Zap className="w-4 h-4 text-blue-400" />, title: "Unlimited Locks", desc: "No daily session limits" },
                { icon: <BarChart3 className="w-4 h-4 text-purple-400" />, title: "Deep Analytics", desc: "Exportable focus reports" },
                { icon: <Layers className="w-4 h-4 text-orange-400" />, title: "Custom Environments", desc: "Aesthetic focus modes" },
              ].map((feature, i) => (
                <div key={i} className="flex gap-4">
                  <div className="shrink-0 w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center">
                    {feature.icon}
                  </div>
                  <div>
                    <p className="text-sm font-bold">{feature.title}</p>
                    <p className="text-[10px] text-white/30">{feature.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-4">
              <div className="p-6 rounded-3xl border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400 mb-1">Annual Plan</p>
                  <p className="text-2xl font-bold">$4.99<span className="text-sm text-white/30 font-normal">/mo</span></p>
                </div>
                <div className="px-3 py-1 bg-emerald-500 text-black text-[10px] font-black rounded-full uppercase">Save 40%</div>
              </div>

              <button 
                onClick={() => alert("This would typically redirect to Stripe checkout.")}
                className="w-full py-5 bg-white text-black font-black uppercase tracking-[0.2em] rounded-2xl hover:bg-emerald-400 transition-all shadow-2xl shadow-white/10"
              >
                Upgrade Now
              </button>
              <p className="text-[10px] text-center text-white/20">7-day free trial included. Cancel anytime.</p>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );

  const BreakPrompt = () => (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-xl"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="w-full max-w-lg glass rounded-[2.5rem] p-10 space-y-8"
      >
        <div className="space-y-4">
          <div className="w-16 h-16 bg-red-500/20 rounded-2xl flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-3xl font-bold tracking-tight">Breaking Lock?</h2>
          <p className="text-white/40 text-sm font-light leading-relaxed">
            You are ending your session before the timer is up. Please provide a brief reason for the early termination.
          </p>
        </div>

        <div className="space-y-4">
          <label className="text-[10px] font-black uppercase tracking-widest text-white/30">Reason for breaking</label>
          <textarea
            autoFocus
            value={breakReason}
            onChange={(e) => setBreakReason(e.target.value)}
            placeholder="Emergency, finished early, etc..."
            className="w-full glass rounded-2xl p-4 min-h-[100px] focus:outline-none focus:border-red-500/50 transition-all text-white placeholder:text-white/10 text-sm"
          />
        </div>

        <div className="flex gap-4">
          <button 
            onClick={() => setShowBreakPrompt(false)}
            className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white font-bold uppercase tracking-widest text-[10px] rounded-xl transition-all"
          >
            Cancel
          </button>
          <button 
            onClick={() => {
              if (breakReason.trim()) {
                setShowBreakPrompt(false);
                setState('verifying');
              }
            }}
            disabled={!breakReason.trim()}
            className="flex-1 py-4 bg-red-500 hover:bg-red-400 text-white font-bold uppercase tracking-widest text-[10px] rounded-xl transition-all disabled:opacity-30"
          >
            Confirm Break
          </button>
        </div>
      </motion.div>
    </motion.div>
  );

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-emerald-500/30 overflow-x-hidden">
      <AnimatePresence>
        {showProModal && <ProModal />}
        {showBreakPrompt && <BreakPrompt />}
      </AnimatePresence>
      {/* Immersive Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-emerald-500/5 blur-[160px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-blue-500/5 blur-[160px] rounded-full animate-pulse" style={{ animationDelay: '2s' }} />
        <div className="absolute top-[20%] right-[10%] w-[40%] h-[40%] bg-purple-500/5 blur-[160px] rounded-full animate-pulse" style={{ animationDelay: '4s' }} />
      </div>

      <main className="relative z-10 max-w-5xl mx-auto px-6 py-12 min-h-screen flex flex-col lg:flex-row gap-12">
        {/* Left Column: Main App */}
        <div className="flex-1 max-w-2xl mx-auto lg:mx-0">
          {/* Header */}
          <header className="flex items-center justify-between mb-12">
            <div className="flex items-center gap-4">
              <motion.div 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="w-12 h-12 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-2xl flex items-center justify-center shadow-2xl shadow-emerald-500/20"
              >
                <ShieldCheck className="text-black w-7 h-7" />
              </motion.div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-gradient">FocusGuard AI</h1>
                <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-white/30">Commitment Device</p>
              </div>
            </div>
            <div className="px-4 py-1.5 glass rounded-full text-[10px] font-bold uppercase tracking-wider text-white/40">
              Session v1.2
            </div>
          </header>

          <AnimatePresence mode="wait">
            {state === 'setup' && (
              <motion.div
                key="setup"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-10"
              >
                <section>
                  <h2 className="text-4xl font-bold mb-3 tracking-tight">Enter Deep Work.</h2>
                  <p className="text-white/40 text-lg font-light leading-relaxed">
                    Set your intentions, lock your environment, and let AI verify your progress.
                  </p>
                </section>

                <div className="space-y-8">
                  {/* App Selection */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Target className="w-4 h-4 text-emerald-400" />
                        <label className="text-sm font-semibold text-white/70 uppercase tracking-widest">Target Distractions</label>
                      </div>
                      <button 
                        onClick={() => setShowAddApp(!showAddApp)}
                        className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1.5 transition-colors uppercase tracking-widest"
                      >
                        <Plus className="w-3 h-3" />
                        Custom App
                      </button>
                    </div>

                    <AnimatePresence>
                      {showAddApp && (
                        <motion.div 
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="glass p-5 rounded-3xl space-y-4 mb-4">
                            <div className="flex gap-3">
                              <input
                                type="text"
                                value={newAppName}
                                onChange={(e) => setNewAppName(e.target.value)}
                                placeholder="App name..."
                                className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-5 py-3 text-sm focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-white/20"
                                onKeyDown={(e) => e.key === 'Enter' && addCustomApp()}
                              />
                              <button
                                onClick={addCustomApp}
                                className="px-6 py-3 bg-emerald-500 text-black text-sm font-bold rounded-2xl hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20"
                              >
                                Add
                              </button>
                            </div>
                            
                            <div className="flex flex-wrap gap-2.5">
                              {['🚀', '📱', '🎮', '🎬', '📰', '💬', '🌐', '🎵', '🛍️', '📸', '📧', '💼'].map(emoji => (
                                <button
                                  key={emoji}
                                  onClick={() => setNewAppIcon(emoji)}
                                  className={cn(
                                    "w-11 h-11 flex items-center justify-center rounded-xl border transition-all text-xl",
                                    newAppIcon === emoji 
                                      ? "bg-emerald-500/20 border-emerald-500/50 scale-110" 
                                      : "bg-white/5 border-white/10 hover:bg-white/10"
                                  )}
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="grid grid-cols-2 gap-4">
                      {appsToBlock.map((d) => (
                        <div key={d.id} className="relative group">
                          <button
                            onClick={() => {
                              setSelectedDistractions(prev => 
                                prev.includes(d.id) ? prev.filter(id => id !== d.id) : [...prev, d.id]
                              );
                            }}
                            className={cn(
                              "w-full flex items-center gap-4 p-5 rounded-3xl border transition-all duration-300 text-left glass",
                              selectedDistractions.includes(d.id)
                                ? "bg-emerald-500/10 border-emerald-500/50 ring-1 ring-emerald-500/20"
                                : "hover:bg-white/10 border-white/5"
                            )}
                          >
                            <span className="text-2xl filter drop-shadow-md">{d.icon}</span>
                            <span className={cn(
                              "font-semibold transition-colors",
                              selectedDistractions.includes(d.id) ? "text-emerald-400" : "text-white/60"
                            )}>{d.name}</span>
                          </button>
                          {d.isCustom && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                removeCustomApp(d.id);
                              }}
                              className="absolute right-4 top-1/2 -translate-y-1/2 p-2 text-white/10 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Duration Selection */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-400" />
                      <label className="text-sm font-semibold text-white/70 uppercase tracking-widest">Focus Duration</label>
                    </div>
                    <div className="flex items-center gap-3">
                      {[15, 25, 45, 60, 90].map((m) => (
                        <button
                          key={m}
                          onClick={() => setDuration(m)}
                          className={cn(
                            "flex-1 py-4 rounded-2xl border font-bold transition-all duration-300 glass",
                            duration === m
                              ? "bg-white text-black border-white scale-105 shadow-xl shadow-white/10"
                              : "text-white/40 hover:text-white/70 border-white/5"
                          )}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  onClick={startFocus}
                  className="w-full py-6 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-[0.2em] rounded-3xl shadow-2xl shadow-emerald-500/30 transition-all flex items-center justify-center gap-3 group"
                >
                  <Lock className="w-5 h-5 transition-transform group-hover:scale-110" />
                  Initiate Lock
                </button>
              </motion.div>
            )}

            {state === 'focusing' && (
              <motion.div
                key="focusing"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.05 }}
                className="flex-1 flex flex-col items-center justify-center space-y-16 py-12"
              >
                <AnimatePresence>
                  {isLockBroken && (
                    <motion.div 
                      initial={{ opacity: 0, y: -20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -20 }}
                      className="absolute top-0 left-0 right-0 p-6 bg-red-500/20 border-b border-red-500/30 backdrop-blur-xl z-50 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-4">
                        <AlertCircle className="w-6 h-6 text-red-400" />
                        <div>
                          <p className="font-bold text-red-400 uppercase tracking-widest text-xs">Lock Integrity Compromised</p>
                          <p className="text-white/40 text-xs">Full-screen mode was exited. Re-enter to resume focus.</p>
                        </div>
                      </div>
                      <button 
                        onClick={() => {
                          setIsLockBroken(false);
                          setIsActive(true);
                          enterFullscreen();
                        }}
                        className="px-6 py-2 bg-red-500 text-white text-xs font-bold rounded-full hover:bg-red-400 transition-all uppercase tracking-widest"
                      >
                        Re-Lock Session
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="relative">
                  <div className="absolute inset-0 bg-emerald-500/20 blur-[100px] rounded-full animate-pulse" />
                  <motion.div 
                    animate={{ rotate: 360 }}
                    transition={{ duration: 60, repeat: Infinity, ease: "linear" }}
                    className="absolute inset-[-20px] border border-emerald-500/20 rounded-full border-dashed"
                  />
                  <div className="relative w-80 h-80 rounded-full border-2 border-white/10 flex flex-col items-center justify-center bg-black/40 backdrop-blur-3xl shadow-[0_0_100px_rgba(16,185,129,0.1)]">
                    <span className="text-8xl font-mono font-bold tracking-tighter text-gradient">
                      {formatTime(timeLeft)}
                    </span>
                    <div className="flex items-center gap-2 mt-4 text-emerald-400 font-bold uppercase tracking-[0.3em] text-[10px]">
                      <Focus className="w-3 h-3" />
                      <span>Deep Work Active</span>
                    </div>
                  </div>
                </div>

                <div className="text-center space-y-4">
                  <h2 className="text-3xl font-bold tracking-tight">Environment Locked</h2>
                  <p className="text-white/40 max-w-sm mx-auto font-light leading-relaxed">
                    Your focus is being guarded. Complete the session to unlock your environment.
                  </p>
                </div>

                <div className="flex gap-6">
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setIsActive(!isActive)}
                    className="w-16 h-16 rounded-full glass flex items-center justify-center hover:bg-white/20 transition-all shadow-xl"
                  >
                    {isActive ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7" />}
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setShowBreakPrompt(true)}
                    className="px-10 py-4 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 font-bold uppercase tracking-widest text-xs hover:bg-red-500/20 transition-all shadow-xl"
                  >
                    Break Lock
                  </motion.button>
                </div>
              </motion.div>
            )}

            {state === 'verifying' && (
              <motion.div
                key="verifying"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-10"
              >
                <section>
                  <h2 className="text-4xl font-bold mb-3 tracking-tight">Validation Required.</h2>
                  <p className="text-white/40 text-lg font-light leading-relaxed">
                    The AI needs to verify your productivity before releasing the lock.
                  </p>
                </section>

                <div className="space-y-8">
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      "relative aspect-video rounded-[2.5rem] border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all duration-500 overflow-hidden glass",
                      proofImage ? "border-emerald-500/50" : "border-white/5 hover:border-white/20"
                    )}
                  >
                    {proofImage ? (
                      <>
                        <img src={proofImage} alt="Proof" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity backdrop-blur-sm">
                          <Camera className="w-10 h-10" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="w-20 h-20 rounded-3xl bg-white/5 flex items-center justify-center mb-6">
                          <Camera className="w-10 h-10 text-white/20" />
                        </div>
                        <p className="font-bold text-white/60 uppercase tracking-widest text-sm">Visual Evidence</p>
                        <p className="text-xs text-white/30 mt-2">Notes, code, or physical progress</p>
                      </>
                    )}
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      className="hidden" 
                      accept="image/*" 
                      onChange={handleImageUpload} 
                    />
                  </div>

                  <div className="space-y-4">
                    <label className="text-sm font-bold text-white/70 uppercase tracking-widest">Achievement Log</label>
                    <textarea
                      value={workDescription}
                      onChange={(e) => setWorkDescription(e.target.value)}
                      placeholder="Describe your session's output in detail..."
                      className="w-full glass rounded-3xl p-6 min-h-[160px] focus:outline-none focus:border-emerald-500/50 transition-all text-white placeholder:text-white/20 text-lg font-light leading-relaxed"
                    />
                  </div>

                  {verificationResult && !verificationResult.success && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-6 bg-red-500/10 border border-red-500/20 rounded-3xl flex flex-col gap-4 text-red-400"
                    >
                      <div className="flex items-start gap-4">
                        <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
                        <p className="text-sm font-medium leading-relaxed">{verificationResult.message}</p>
                      </div>
                      {verificationResult.confidenceScore !== undefined && (
                        <div className="flex items-center gap-3 pt-3 border-t border-red-500/20">
                          <div className="text-[10px] font-black uppercase tracking-widest text-red-400/50">AI Confidence</div>
                          <div className="flex-1 h-1 bg-red-500/10 rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-red-500 transition-all duration-1000" 
                              style={{ width: `${verificationResult.confidenceScore}%` }}
                            />
                          </div>
                          <div className="text-[10px] font-mono font-bold">{verificationResult.confidenceScore}%</div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  <button
                    onClick={verifyProof}
                    disabled={isVerifying || (!proofImage && !workDescription)}
                    className="w-full py-6 bg-white text-black font-black uppercase tracking-[0.2em] rounded-3xl shadow-2xl transition-all flex items-center justify-center gap-3 disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    {isVerifying ? (
                      <>
                        <BrainCircuit className="w-6 h-6 animate-spin" />
                        AI Analysis in Progress...
                      </>
                    ) : (
                      <>
                        <Unlock className="w-6 h-6" />
                        Request AI Unlock
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            )}

            {state === 'completed' && (
              <motion.div
                key="completed"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex-1 flex flex-col items-center justify-center text-center space-y-10 py-12"
              >
                <div className="relative">
                  <div className="absolute inset-0 bg-emerald-500/30 blur-[80px] rounded-full" />
                  <div className="relative w-32 h-32 bg-emerald-500 rounded-[2.5rem] flex items-center justify-center shadow-2xl shadow-emerald-500/50">
                    <CheckCircle2 className="text-black w-16 h-16" />
                  </div>
                </div>

                <div className="space-y-4">
                  <h2 className="text-5xl font-bold tracking-tight">Verified.</h2>
                  <p className="text-white/40 max-w-sm mx-auto text-lg font-light leading-relaxed">
                    {verificationResult?.message || "Your productivity has been validated. The lock is released."}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-6 w-full max-w-xl">
                  <div className="p-6 glass rounded-3xl">
                    <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black mb-2">Duration</p>
                    <p className="text-3xl font-mono font-bold">{duration}m</p>
                  </div>
                  <div className="p-6 glass rounded-3xl">
                    <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black mb-2">Integrity</p>
                    <p className="text-3xl font-mono font-bold text-emerald-400">100%</p>
                  </div>
                  <div className="p-6 glass rounded-3xl">
                    <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black mb-2">Confidence</p>
                    <p className="text-3xl font-mono font-bold text-blue-400">{verificationResult?.confidenceScore || 0}%</p>
                  </div>
                </div>

                <button
                  onClick={reset}
                  className="px-16 py-5 bg-white text-black font-black uppercase tracking-[0.2em] rounded-3xl hover:bg-white/90 transition-all flex items-center gap-3 shadow-2xl shadow-white/10"
                >
                  <RotateCcw className="w-5 h-5" />
                  New Session
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Stats & History */}
        <aside className="w-full lg:w-80 space-y-8">
          {/* Stats Card */}
          <section className="glass p-8 rounded-[2.5rem] space-y-8 relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
              <Sparkles className="w-12 h-12 text-emerald-400" />
            </div>
            
            <div className="flex items-center gap-3">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              <h3 className="text-sm font-bold uppercase tracking-widest text-white/70">Performance</h3>
            </div>

            <div className="space-y-6">
              <div>
                <p className="text-xs text-white/30 uppercase tracking-widest font-bold mb-2">Total Focus</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-mono font-bold tracking-tighter">{totalFocusTime}</span>
                  <span className="text-sm font-bold text-white/20 uppercase tracking-widest">min</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <p className="text-[10px] text-white/30 uppercase tracking-widest font-bold">Sessions</p>
                  <p className="text-xl font-mono font-bold">{history.length}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] text-white/30 uppercase tracking-widest font-bold">Streak</p>
                  <p className="text-xl font-mono font-bold">0</p>
                </div>
              </div>

              <div className="pt-4 border-t border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] text-white/30 uppercase tracking-widest font-bold">Daily Goal</p>
                  <p className="text-[10px] text-emerald-400 font-bold">0%</p>
                </div>
                <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 w-[0%] transition-all duration-1000" />
                </div>
              </div>

              <button 
                onClick={() => setShowProModal(true)}
                className="w-full py-4 bg-gradient-to-r from-emerald-500 to-blue-500 text-black font-black uppercase tracking-[0.2em] text-[10px] rounded-2xl shadow-xl shadow-emerald-500/10 hover:scale-[1.02] transition-all flex items-center justify-center gap-2"
              >
                <Crown className="w-3 h-3" />
                Unlock Pro Features
              </button>
            </div>
          </section>

          {/* History Card */}
          <section className="glass p-8 rounded-[2.5rem] space-y-6 flex-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <History className="w-5 h-5 text-blue-400" />
                <h3 className="text-sm font-bold uppercase tracking-widest text-white/70">Journal</h3>
              </div>
              <span className="text-[10px] font-bold text-white/20">{history.length} Entries</span>
            </div>

            <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {history.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <Zap className="w-8 h-8 text-white/5 mx-auto" />
                  <p className="text-xs text-white/20 font-medium italic">No sessions recorded yet.</p>
                </div>
              ) : (
                history.map((session) => (
                  <motion.div 
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    key={session.id} 
                    className="p-4 rounded-2xl bg-white/5 border border-white/5 hover:border-white/10 transition-all group cursor-default"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest">{session.date}</span>
                      <div className="flex items-center gap-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-[10px] font-bold text-emerald-400/70 uppercase tracking-widest">Verified</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-lg font-mono font-bold tracking-tight">{session.duration}m Session</p>
                      <ChevronRight className="w-4 h-4 text-white/10 group-hover:text-white/30 transition-colors" />
                    </div>
                    {session.breakReason && (
                      <div className="mt-3 pt-3 border-t border-white/5">
                        <p className="text-[10px] text-red-400/50 uppercase tracking-widest font-bold mb-1">Break Reason</p>
                        <p className="text-xs text-white/40 italic leading-relaxed">"{session.breakReason}"</p>
                      </div>
                    )}
                  </motion.div>
                ))
              )}
            </div>
          </section>

          {/* Footer Info */}
          <footer className="pt-4 text-center">
            <p className="text-white/10 text-[10px] flex items-center justify-center gap-2 uppercase tracking-[0.2em] font-bold">
              <BrainCircuit className="w-3 h-3" />
              Neural Verification Engine
            </p>
          </footer>
        </aside>
      </main>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.1);
        }
      `}} />
    </div>
  );
}
