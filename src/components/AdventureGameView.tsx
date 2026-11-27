/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { ParsedScenario, ScenarioConfig, DialogueItem, CharacterConfig } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Volume2, VolumeX, X, ChevronRight, CornerDownLeft, Eye, MessageSquare, FastForward, Gamepad2 } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';

interface AdventureGameViewProps {
  scenario: ParsedScenario;
  config: ScenarioConfig;
  allConfigs?: Record<string, ScenarioConfig>;
  onClose: () => void;
  onContinue?: (nextUrl: string) => void;
}

// Retro Synthesized Audio System
class RetroAudioSynth {
  private ctx: AudioContext | null = null;
  public isMuted: boolean = false;

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playBeep(freq: number, duration: number, type: 'sine' | 'square' | 'triangle' = 'sine', gainVal: number = 0.05) {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gainNode = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      
      gainNode.gain.setValueAtTime(gainVal, this.ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.00001, this.ctx.currentTime + duration);

      osc.connect(gainNode);
      gainNode.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      // Audio failed gracefully (unsupported, permissions, etc.)
    }
  }

  playDialogueType() {
    // Soft high-frequency typewriter tick
    this.playBeep(800 + Math.random() * 200, 0.03, 'sine', 0.015);
  }

  playNext() {
    // Lovely double chord advance sound
    this.playBeep(523.25, 0.1, 'sine', 0.03); // C5
    setTimeout(() => {
      this.playBeep(659.25, 0.15, 'sine', 0.03); // E5
    }, 60);
  }

  playWait() {
    // Soft click-wait event sound
    this.playBeep(330, 0.2, 'triangle', 0.02); // E4
  }

  playIntro() {
    // Beautiful upward intro arpeggio
    const freqs = [261.63, 329.63, 392.00, 523.25]; // C major chord
    freqs.forEach((f, idx) => {
      setTimeout(() => {
        this.playBeep(f, 0.25, 'sine', 0.02);
      }, idx * 100);
    });
  }
}

// Helper to calculate text color based on background luminance
function getRelativeLuminance(r: number, g: number, b: number) {
  const rs = r / 255;
  const gs = g / 255;
  const bs = b / 255;
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getTextColorForBackground(bgColor: string): string {
  if (!bgColor) return '#ffffff';
  let r = 0, g = 0, b = 0;
  if (/^#([A-Fa-f0-9]{3}){1,2}$/.test(bgColor)) {
    let c = bgColor.substring(1).split('');
    if (c.length === 3) {
      c = [c[0], c[0], c[1], c[1], c[2], c[2]];
    }
    const hex = c.join('');
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
  } else {
    return '#ffffff';
  }
  return getRelativeLuminance(r, g, b) > 0.65 ? '#18181b' : '#ffffff';
}

export default function AdventureGameView({
  scenario,
  config,
  allConfigs = {},
  onClose,
  onContinue
}: AdventureGameViewProps) {
  const [isStarted, setIsStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [typedText, setTypedText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isAutoplay, setIsAutoplay] = useState(false);
  const [isSkip, setIsSkip] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [canClose, setCanClose] = useState(false);

  // Prevent accidental quick double clicks/touches from instantly skipping ending screen
  useEffect(() => {
    if (isEnded) {
      const timer = setTimeout(() => {
        setCanClose(true);
      }, 1000);
      return () => clearTimeout(timer);
    } else {
      setCanClose(false);
    }
  }, [isEnded]);

  const typewriterTimer = useRef<NodeJS.Timeout | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const audioSynth = useMemo(() => new RetroAudioSynth(), []);

  // Backlog logs previous dialogue strings
  const [backlog, setBacklog] = useState<{ speakerName?: string; text: string; color?: string }[]>([]);

  // Dynamically populated up to 4 characters from scenario configurations or dialogues
  const [windowSize, setWindowSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768
  });
  
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  // Flat narrator splitting states
  const [currentSegments, setCurrentSegments] = useState<string[]>([]);
  const [segmentIndex, setSegmentIndex] = useState(0);

  // Resize listener
  useEffect(() => {
    const handleResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
      if (mainRef.current) {
        setStageSize({ width: mainRef.current.clientWidth, height: mainRef.current.clientHeight });
      }
    };
    handleResize(); // Initial measurement
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);


  // Sync mute setting
  useEffect(() => {
    audioSynth.isMuted = isMuted;
  }, [isMuted, audioSynth]);

  // Current dialogue step item
  const currentStep = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= scenario.items.length) {
      return null;
    }
    return scenario.items[currentIndex];
  }, [scenario, currentIndex]);

  // Total dialog lines count (excluding blank click-wait separators for display metrics)
  const dialogueLinesLeftCount = useMemo(() => {
    const totalLines = scenario.items.filter(item => item.type === 'dialogue').length;
    const completedLines = scenario.items.slice(0, currentIndex + 1).filter(item => item.type === 'dialogue').length;
    return { completed: completedLines, total: totalLines };
  }, [scenario, currentIndex]);

  // Helper to find character config by speaker key or displayName
  const findCharacterConfig = useCallback((speaker: string | undefined): CharacterConfig | null => {
    if (!speaker) return null;
    let cleanSpeaker = speaker.trim();

    // Check for optional cross-asset reference e.g., "（上司と部下）上司"
    const assetMatch = cleanSpeaker.match(/^(?:[（\(](.*?)[）\)])?\s*(.*)$/);
    let targetConfig = config;
    let fallbackConfigs = allConfigs || {};
    
    if (assetMatch && assetMatch[1]) {
      const assetInfo = assetMatch[1].trim();
      const actualSpeaker = assetMatch[2].trim();
      if (fallbackConfigs[assetInfo]) {
        targetConfig = fallbackConfigs[assetInfo];
        cleanSpeaker = actualSpeaker;
      }
    }

    // Exact key match
    if (targetConfig.characters[cleanSpeaker]) {
      return targetConfig.characters[cleanSpeaker];
    }
    // Match by displayName
    const foundByDisplayName = Object.values(targetConfig.characters).find(
      c => c.displayName && (c.displayName.includes(cleanSpeaker) || cleanSpeaker.includes(c.displayName))
    );
    if (foundByDisplayName) return foundByDisplayName;

    // Fuzzy fallbacks for specific default scenarios (including full English translation support)
    const lowerSpeaker = cleanSpeaker.toLowerCase();
    if (targetConfig.id === "上司と部下" || targetConfig.id.includes("上司") || targetConfig.id.includes("boss") || targetConfig.id.includes("subordinate")) {
      if (
        lowerSpeaker.includes("上司") || 
        lowerSpeaker.includes("佐藤") || 
        lowerSpeaker.includes("部長") || 
        lowerSpeaker.includes("ボス") || 
        lowerSpeaker.includes("boss") || 
        lowerSpeaker.includes("sato") || 
        lowerSpeaker.includes("manager") || 
        lowerSpeaker.includes("supervisor")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "上司" || c.key === "佐藤" || c.position === "left") || null;
      }
      if (
        lowerSpeaker.includes("部下") || 
        lowerSpeaker.includes("鈴木") || 
        lowerSpeaker.includes("社員") || 
        lowerSpeaker.includes("くん") || 
        lowerSpeaker.includes("subordinate") || 
        lowerSpeaker.includes("suzuki") || 
        lowerSpeaker.includes("employee") || 
        lowerSpeaker.includes("staff") || 
        lowerSpeaker.includes("junior")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "部下" || c.key === "鈴木" || c.position === "right") || null;
      }
    }
    if (targetConfig.id === "ファンタジー遭遇" || targetConfig.id.includes("fantasy") || targetConfig.id.includes("encounter")) {
      if (
        lowerSpeaker.includes("勇者") || 
        lowerSpeaker.includes("アルス") || 
        lowerSpeaker.includes("hero") || 
        lowerSpeaker.includes("arus") || 
        lowerSpeaker.includes("arthur")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "勇者" || c.position === "left") || null;
      }
      if (
        lowerSpeaker.includes("魔王") || 
        lowerSpeaker.includes("ルシファー") || 
        lowerSpeaker.includes("demon") || 
        lowerSpeaker.includes("lucifer") || 
        lowerSpeaker.includes("satan") || 
        lowerSpeaker.includes("devil")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "魔王" || c.position === "right") || null;
      }
    }
    if (targetConfig.id === "幼馴染の図書室" || targetConfig.id.includes("childhood") || targetConfig.id.includes("friend") || targetConfig.id.includes("library")) {
      if (
        lowerSpeaker.includes("葵") || 
        lowerSpeaker.includes("あおい") || 
        lowerSpeaker.includes("aoi")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "葵" || c.position === "left") || null;
      }
      if (
        lowerSpeaker.includes("颯太") || 
        lowerSpeaker.includes("そうた") || 
        lowerSpeaker.includes("sota") || 
        lowerSpeaker.includes("souta")
      ) {
        return Object.values(targetConfig.characters).find(c => c.key === "颯太" || c.position === "right") || null;
      }
    }

    // Default: find any character whose key matches or is close
    const foundByKeyMatch = Object.values(targetConfig.characters).find(
      c => c.key.includes(cleanSpeaker) || cleanSpeaker.includes(c.key)
    );
    if (foundByKeyMatch) return foundByKeyMatch;

    // Fallback to 汎用 (General) characters if available
    const genericConfig = allConfigs?.["汎用"];
    if (genericConfig) {
      if (genericConfig.characters[cleanSpeaker]) {
        return genericConfig.characters[cleanSpeaker];
      }
      const genericMatch = Object.values(genericConfig.characters).find(
        c => c.key.includes(cleanSpeaker) || cleanSpeaker.includes(c.key) || (c.displayName && (c.displayName.includes(cleanSpeaker) || cleanSpeaker.includes(c.displayName)))
      );
      if (genericMatch) return genericMatch;
    }

    return null;
  }, [config, allConfigs]);

  const activeCharacters = useMemo(() => {
    let charKeys: string[] = [];

    if (scenario.initialCharacters && scenario.initialCharacters.length > 0) {
      if (scenario.initialCharacters[0] !== 'なし' && scenario.initialCharacters[0] !== '無し') {
        charKeys = [...scenario.initialCharacters];
      }
    }

    const scannedKeys = new Set<string>(charKeys);
    
    // Only scan up to the current index, so characters "scheduled to appear" later don't show up early.
    scenario.items.slice(0, currentIndex + 1).forEach(item => {
      if (item.speaker) {
        const cleanSpeaker = item.speaker.trim();
        const configMatch = findCharacterConfig(cleanSpeaker);
        if (configMatch) {
          scannedKeys.add(configMatch.key);
        } else {
          scannedKeys.add(cleanSpeaker);
        }
      }
    });

    charKeys = Array.from(scannedKeys);

    // Overrides: Check up to currentIndex for 'characters-change' items
    for (let i = 0; i <= currentIndex; i++) {
        const item = scenario.items[i];
        if (item && item.type === 'characters-change' && item.characters) {
            if (item.characters.length === 1 && (item.characters[0] === 'なし' || item.characters[0] === '無し')) {
                charKeys = [];
            } else {
                charKeys = [...item.characters];
            }
        }
    }

    const resolved: CharacterConfig[] = [];
    charKeys.slice(0, 4).forEach(key => {
      const configMatch = findCharacterConfig(key);
      if (configMatch) {
        resolved.push(configMatch);
      } else {
        resolved.push({
          key,
          displayName: key,
          avatarUrl: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80",
          color: "#10b981",
          position: "center"
        });
      }
    });

    return resolved;
  }, [scenario, config, currentIndex, findCharacterConfig]);

  // Handle auto-splitting long/multi-line narrator plain text into click-to-advance chunks
  useEffect(() => {
    if (!currentStep) {
      setCurrentSegments([]);
      setSegmentIndex(0);
      return;
    }

    if (currentStep.type === 'click-wait') {
      setCurrentSegments(['（クリックして次に進む）']);
      setSegmentIndex(0);
      return;
    }

    const isNarrator = !currentStep.speaker;
    const text = currentStep.text || '';

    // No longer artificially splitting text. Let CSS handle natural wrapping and explicit newlines.
    setCurrentSegments([text]);
    setSegmentIndex(0);
  }, [currentIndex, currentStep]);

  // Close on ESC during start gate
  useEffect(() => {
    if (isStarted) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStarted, onClose]);

  // Preload asset images to ensure smooth transitions
  useEffect(() => {
    if (!isStarted) {
      const imagesToLoad: string[] = [];
      activeCharacters.forEach(c => {
         if (c.avatarUrl) imagesToLoad.push(c.avatarUrl);
      });
      if (config.scenes) {
         Object.values(config.scenes).forEach(bg => {
            if (bg) imagesToLoad.push(bg);
         });
      }
      const distinctImages = Array.from(new Set(imagesToLoad));
      distinctImages.forEach(src => {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.src = src;
      });
    }
  }, [activeCharacters, config.scenes, isStarted]);

  // Play intro sound on start
  useEffect(() => {
    // Trigger on first render of the overlay only after started
    if (isStarted) {
      audioSynth.playIntro();
    }
    return () => {
      if (typewriterTimer.current) clearInterval(typewriterTimer.current);
    };
  }, [isStarted]);

  // Trigger typed content update on step and segment changes
  useEffect(() => {
    if (!isStarted) return;

    if (typewriterTimer.current) {
      clearInterval(typewriterTimer.current);
      typewriterTimer.current = null;
    }

    if (!currentStep) {
      setTypedText('');
      setIsTyping(false);
      return;
    }

    if (currentStep.type === 'scene-change' || currentStep.type === 'characters-change' || currentStep.type === 'spotlight' || currentStep.type === 'spotlight-end') {
      setTypedText('');
      setIsTyping(false);
      
      let timer: any;
      if (currentStep.type === 'scene-change' && currentStep.sceneTitle) {
        // If it has a title, pause for a moment or wait for click.
        // For visual novels, usually chapter titles stay until click, or fade out after 2-3s.
        // We'll treat it like 'click-wait' so user can see the title, 
        // OR auto advance after 2 seconds if autoplay is on.
        setTypedText(`【 ${currentStep.sceneTitle} 】\n\n（クリックして次に進む）`);
        if (isSkip) {
          timer = setTimeout(() => handleNext(), 350);
        } else if (isAutoplay) {
          timer = setTimeout(() => handleNext(), 2000);
        }
      } else {
        // Instant visual transition, auto-advance immediately.
        timer = setTimeout(() => handleNext(), 50);
      }
      return () => { if (timer) clearTimeout(timer); };
    }

    if (currentStep.type === 'show-item') {
      setTypedText('');
      setIsTyping(false);

      const nextItem = scenario.items[currentIndex + 1];
      const isNextDescription = nextItem && (
        (nextItem.type === 'dialogue' && !nextItem.speaker) ||
        nextItem.type === 'click-wait'
      );

      let timer: any;
      if (isNextDescription) {
        timer = setTimeout(() => handleNext(), 50);
      } else {
        setTypedText('（クリックして次に進む）');
      }
      return () => { if (timer) clearTimeout(timer); };
    }

    if (currentStep.type === 'click-wait') {
      // Clear or display scenic wait
      setTypedText('（クリックして次に進む）');
      setIsTyping(false);
      
      // Auto advance or play wait beep
      audioSynth.playWait();
      let timer: any;
      if (isSkip) {
        timer = setTimeout(() => handleNext(), 350);
      } else if (isAutoplay) {
        timer = setTimeout(() => handleNext(), 1500);
      }
      return () => { if (timer) clearTimeout(timer); };
    }

    // Handle segmented dialogue types
    const textToType = currentSegments[segmentIndex] || '';
    setTypedText('');
    setIsTyping(true);

    // Skip typing animations if in SKIP mode
    if (isSkip) {
      setTypedText(textToType);
      setIsTyping(false);

      // Append to backlog
      const speakerData = findCharacterConfig(currentStep.speaker);
      setBacklog(prev => [
        ...prev,
        {
          speakerName: speakerData?.displayName || currentStep.speaker,
          text: textToType,
          color: speakerData?.color
        }
      ]);

      // Automatically advance after a short latency
      const timer = setTimeout(() => handleNext(), 150);
      return () => clearTimeout(timer);
    }

    let charIdx = 0;
    const speed = 40; // 40ms per char

    typewriterTimer.current = setInterval(() => {
      charIdx++;
      setTypedText(textToType.substring(0, charIdx));
      
      // Retro typing sound on every even character to prevent overwhelming beeps
      if (charIdx % 2 === 0) {
        audioSynth.playDialogueType();
      }

      if (charIdx >= textToType.length) {
        if (typewriterTimer.current) {
          clearInterval(typewriterTimer.current);
          typewriterTimer.current = null;
        }
        setIsTyping(false);

        // Record to backlog
        const speakerData = findCharacterConfig(currentStep.speaker);
        setBacklog(prev => [
          ...prev,
          {
            speakerName: speakerData?.displayName || currentStep.speaker,
            text: textToType,
            color: speakerData?.color
          }
        ]);

        // Autoplay advance logic
        if (isAutoplay) {
          setTimeout(() => {
            handleNext();
          }, 1800);
        }
      }
    }, speed);

    return () => {
      if (typewriterTimer.current) clearInterval(typewriterTimer.current);
    };
  }, [currentIndex, segmentIndex, currentSegments, isSkip, scenario, isStarted]);

  // Handle auto advance triggers when toggling autoplay
  useEffect(() => {
    if (!isStarted) return;
    if (isAutoplay && !isTyping && currentStep) {
      const waitTime = currentStep.type === 'click-wait' ? 1000 : 1800;
      const t = setTimeout(() => {
        handleNext();
      }, waitTime);
      return () => clearTimeout(t);
    }
  }, [isAutoplay, isTyping, currentIndex, isStarted]);

  // Advance story
  const handleNext = () => {
    if (!isStarted) return;

    const isSpeechType = currentStep && (currentStep.type === 'dialogue' || currentStep.type === 'spotlight' || currentStep.type === 'spotlight-end');

    if (isTyping && currentStep && isSpeechType) {
      // Click during typewriter skips/instant-displays the text
      if (typewriterTimer.current) {
        clearInterval(typewriterTimer.current);
        typewriterTimer.current = null;
      }
      const targetTxt = currentSegments[segmentIndex] || '';
      setTypedText(targetTxt);
      setIsTyping(false);

      const speakerData = findCharacterConfig(currentStep.speaker);
      setBacklog(prev => [
        ...prev,
        {
          speakerName: speakerData?.displayName || currentStep.speaker,
          text: targetTxt,
          color: speakerData?.color
        }
      ]);
      return;
    }

    // Is there a pending inner segment left? (Plain text pagination / narrator newlines)
    if (currentStep && isSpeechType && segmentIndex < currentSegments.length - 1) {
      audioSynth.playNext();
      setSegmentIndex(prev => prev + 1);
      return;
    }
 
    // Go to next item
    if (currentIndex < scenario.items.length - 1) {
      audioSynth.playNext();
      setSegmentIndex(0);
      setCurrentIndex(prev => prev + 1);
    } else {
      // Reached physical end of dialogue events
      setIsAutoplay(false);
      setIsSkip(false);
      setIsEnded(true);
    }
  };

  const handleReset = () => {
    if (typewriterTimer.current) clearInterval(typewriterTimer.current);
    setCurrentIndex(0);
    setSegmentIndex(0);
    setCurrentSegments([]);
    setTypedText('');
    setIsTyping(false);
    setBacklog([]);
    audioSynth.playIntro();
  };

  const handleNextRef = useRef(handleNext);
  useEffect(() => {
    handleNextRef.current = handleNext;
  }, [handleNext]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Space key acts like click
      if (e.key === ' ' || e.code === 'Space') {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;
        
        e.preventDefault();
        handleNextRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeSpeakerKey = currentStep?.speaker;
  
  const resolvedSpeakerConfig = useMemo(() => {
    if (!activeSpeakerKey) return null;
    const cleanKey = activeSpeakerKey.trim();
    const matchFromActive = activeCharacters.find(
      c => c.key === cleanKey || c.displayName === cleanKey || c.key.includes(cleanKey) || cleanKey.includes(c.key)
    );
    if (matchFromActive) return matchFromActive;
    
    return findCharacterConfig(activeSpeakerKey);
  }, [activeSpeakerKey, activeCharacters, findCharacterConfig]);

  const activeSpotlightKey = useMemo(() => {
    let spotlight: string | undefined = undefined;
    for (let i = 0; i <= currentIndex; i++) {
        const item = scenario.items[i];
        if (item && item.type === 'spotlight') {
            spotlight = item.speaker;
        } else if (item && item.type === 'spotlight-end') {
            spotlight = undefined;
        } else if (item && item.type === 'dialogue' && item.speaker && spotlight) {
            const speakingNames = item.speaker.split(/[、,，・\.．\s\u3000]+/g);
            const isSame = speakingNames.some(n => n.includes(spotlight!) || spotlight!.includes(n));
            if (!isSame) {
                spotlight = undefined;
            }
        }
    }
    return spotlight;
  }, [currentIndex, scenario]);

  const activeItemName = useMemo(() => {
    let itemName: string | undefined = undefined;
    for (let i = 0; i <= currentIndex; i++) {
      const item = scenario.items[i];
      if (item && item.type === 'show-item' && item.itemName) {
        itemName = item.itemName;
      } else if (item && item.type === 'dialogue' && item.speaker) {
        itemName = undefined; // hide on speech
      } else if (item && item.type === 'scene-change') {
        itemName = undefined; // hide on scene change
      }
    }
    return itemName;
  }, [currentIndex, scenario]);

  // Old active character slot updaters removed

  // Calculate dynamic responsive positions (proportional & overlap preventer)
  const getCharStyle = (index: number, total: number) => {
    let leftPercent = 50;
    let topPx: number | string = 0;
    
    const isLandscape = windowSize.width > windowSize.height;
    const isMobile = windowSize.width < 640;
    const isLargeScreen = !isMobile && (isLandscape || windowSize.width >= 768);

    let widthPx = 280; // default max width
    let alignY: 'center' | 'bottom' = 'center';

    if (isLargeScreen) {
      // Large screens: Always center vertically regardless of character count!
      alignY = 'center';

      if (total === 1) {
        leftPercent = 50;
        widthPx = 320;
        topPx = 0;
      } else if (total === 2) {
        leftPercent = index === 0 ? 25 : 75;
        widthPx = 310;
        topPx = 0;
      } else if (total === 3) {
        // Spread 3 characters across left, center, right
        leftPercent = index === 0 ? 15 : index === 1 ? 50 : 85;
        widthPx = 285;
        topPx = 0;
      } else if (total === 4) {
        // Spread 4 characters evenly across large screen
        leftPercent = index === 0 ? 10 : index === 1 ? 36.6 : index === 2 ? 63.3 : 90;
        widthPx = 260;
        topPx = 0;
      } else {
        // 5 or more characters
        const step = 82 / (total - 1);
        leftPercent = 9 + index * step;
        widthPx = Math.max(160, 240 - (total - 4) * 20);
        topPx = 0;
      }
    } else {
      // Portrait / Mobile - Use center alignment with stacked or grid positioning
      alignY = 'center';
      
      if (total === 1) { 
        leftPercent = 50; 
        topPx = "0%"; // Exactly center
        widthPx = windowSize.width * 0.70; 
      } else if (total === 2) {
        // Left slightly up, Right slightly down for balance
        leftPercent = index === 0 ? 25 : 75;
        topPx = index === 0 ? "-15%" : "15%"; 
        widthPx = windowSize.width * 0.55;
      } else if (total === 3) {
        // 3 characters: Top 2, Bottom center 1
        const isTop = index < 2;
        if (isTop) {
          leftPercent = index === 0 ? 25 : 75;
          topPx = "-22%";
        } else {
          leftPercent = 50; // Bottom center
          topPx = "18%"; // Shifted up slightly for balance
        }
        widthPx = windowSize.width * 0.50;
      } else {
        // 4 characters: 2x2 Grid (Shifted up slightly for balance)
        const isLeft = index % 2 === 0;
        const isTop = index < 2;
        leftPercent = isLeft ? 25 : 75;
        topPx = isTop ? "-24%" : "16%";
        widthPx = windowSize.width * 0.48;
      }
    }

    // Apply strict stageSize boundaries for adaptive scaling
    if (stageSize.width > 0 && stageSize.height > 0) {
       let maxCharHeight = stageSize.height * 0.92; // leave breathing room
       let expectedHeight = widthPx * 1.3333; // 4/3 ratio
       
       if (expectedHeight > maxCharHeight) {
          expectedHeight = maxCharHeight;
          widthPx = expectedHeight * 0.75;
       }

       if (isLargeScreen) {
          // If horizontal row doesn't fit, scale down up to 60%
          const requiredWidth = widthPx * total * 1.05;
          if (requiredWidth > stageSize.width) {
             const scaleRate = Math.max(0.6, stageSize.width / requiredWidth);
             widthPx *= scaleRate;
          }
       } else {
          // If portrait grid width is too narrow, shrink width
          const cols = total >= 3 ? 2 : total;
          const requiredWidth = widthPx * cols * 1.1;
          if (requiredWidth > stageSize.width) {
             widthPx = (stageSize.width / cols) * 0.9;
          }
          // If portrait grid vertical items don't fit, shrink up to 70%
          if (total >= 3) {
             const idealWidth = windowSize.width * 0.45;
             const idealHeight = idealWidth * 1.3333;
             const hasVerticalSpace = stageSize.height > 0 && (idealHeight * 2.1) < stageSize.height * 0.95;

             const requiredHeight = hasVerticalSpace ? (widthPx * 1.3333) * 2.25 : (widthPx * 1.3333) * 1.5; 
             if (requiredHeight > stageSize.height) {
                const scaleRate = Math.max(0.65, stageSize.height / requiredHeight);
                widthPx *= scaleRate;
             }
          }
       }
    }

    // Cap width to sensible max limits
    widthPx = Math.min(widthPx, isMobile ? 320 : 420);

    return {
      left: `${leftPercent}%`,
      topPx,
      widthPx,
      alignY
    };
  };

  // Derive active background and scene title
  const currentSceneState = useMemo(() => {
    let currentBg = (config.scenes && config.scenes['標準']) || '';
    let solidColor: string | undefined = undefined;
    let currentTitle: string | undefined = undefined;

    for (let i = 0; i <= currentIndex; i++) {
        const item = scenario.items[i];
        if (item && item.type === 'scene-change' && item.sceneName) {
           let targetSceneConfig = config;
           let cleanSceneName = item.sceneName.trim();
           const assetMatch = cleanSceneName.match(/^(?:[（\(](.*?)[）\)])?\s*(.*)$/);
           
           if (assetMatch && assetMatch[1]) {
             const assetInfo = assetMatch[1].trim();
             const actualScene = assetMatch[2].trim();
             const fallbackConfigs = allConfigs || {};
             if (fallbackConfigs[assetInfo]) {
               targetSceneConfig = fallbackConfigs[assetInfo];
               cleanSceneName = actualScene;
             }
           }

          if (cleanSceneName === '白') {
            solidColor = '#ffffff';
            currentBg = '';
          } else if (cleanSceneName === '黒') {
            solidColor = '#000000';
            currentBg = '';
          } else if (targetSceneConfig.scenes && targetSceneConfig.scenes[cleanSceneName]) {
            currentBg = targetSceneConfig.scenes[cleanSceneName];
            solidColor = undefined;
          } else if (allConfigs?.["汎用"]?.scenes?.[cleanSceneName]) {
            currentBg = allConfigs["汎用"].scenes[cleanSceneName];
            solidColor = undefined;
          }
          
          if (item.sceneTitle !== undefined) {
             currentTitle = item.sceneTitle;
          } else {
             currentTitle = undefined;
          }
        }
    }
    
    // Clear title if we move forward to a dialogue item for the same scene?
    // Wait, scene title is expected to stay until we move to next dialogue?
    // If it's a scene change it shows Title, then next click goes to dialogue.
    // If currentStep is not scene-change, should we clear title? The prompt said "if '白「冒頭」' it darkens and shows name".
    // Usually it signifies a chapter intro. We can check if currentStep IS a scene-change with a title.
    if (currentStep && currentStep.type === 'scene-change') {
       if (currentStep.sceneTitle !== undefined) currentTitle = currentStep.sceneTitle;
    } else {
       currentTitle = undefined; // Title only displays DURING the scene-change step
    }

    return { bgUrl: currentBg, solidColor, title: currentTitle };
  }, [currentIndex, scenario, config, currentStep, allConfigs]);


  // Render character entries dynamically on absolute coordinate positions
  const renderCharacter = (charConfig: CharacterConfig, index: number, total: number) => {
    let isSpeaking = false;
    if (activeSpeakerKey) {
      // Split speaking names by common delimiters to prevent substring matching issues 
      // (e.g. matching "アル" inside "アルス") unless it's an exact match in the delimited list, 
      // but simple 'includes' is requested. Let's just do a robust include or split.
      const speakingNames = activeSpeakerKey.split(/[、,，・\.．\s\u3000]+/g);
      isSpeaking = speakingNames.some(name => name.includes(charConfig.key) || name.includes(charConfig.displayName));
    }

    let isSpotlighted = false;
    if (activeSpotlightKey) {
        const spotlightNames = activeSpotlightKey.split(/[、,，・\.．\s\u3000]+/g);
        isSpotlighted = spotlightNames.some(name => name.includes(charConfig.key) || name.includes(charConfig.displayName));
    }

    const { left, topPx, widthPx, alignY } = getCharStyle(index, total);

    let resolvedLeft = left;
    let resolvedTopPx = topPx;
    let resolvedWidthPx = widthPx;
    let resolvedAlignY = alignY;

    if (activeSpotlightKey && isSpotlighted) {
        resolvedLeft = '50%';
        resolvedTopPx = typeof topPx === 'string' && topPx.includes('%') ? `calc(${topPx} + 5%)` : -10;
        resolvedWidthPx = widthPx * 1.15;
        resolvedAlignY = 'center';
    }

    const representsSceneTransition = currentStep?.type === 'scene-change';
    const existsOnStage = currentStep?.type === 'dialogue' || currentStep?.type === 'spotlight' || currentStep?.type === 'spotlight-end' || currentStep?.type === 'click-wait' || currentStep?.type === 'characters-change'; 
    const hasSpeaker = !!activeSpeakerKey;

    let targetOpacity = representsSceneTransition ? 0 : (existsOnStage ? 1 : 0.6);
    if (activeSpotlightKey && !isSpotlighted) {
        targetOpacity = 0; // Hide others during spotlight
    }

    // Decide sprite classes based on active state (Talking: highlighted, listening: dimmed, plain text narrator: deeply dimmed)
    let highlightClass = '';
    if (activeSpotlightKey) {
        if (isSpotlighted) {
            highlightClass = 'brightness-100 contrast-100 scale-100 z-30 shadow-[0_0_80px_rgba(255,255,255,0.4)] ring-4 sm:ring-8 ring-white/50 rounded-xl sm:rounded-2xl';
        } else {
            highlightClass = 'brightness-[0.1] contrast-[0.5] scale-90 z-0'; 
        }
    } else {
        highlightClass = isSpeaking
          ? 'brightness-100 contrast-100 scale-105 z-20 shadow-2xl ring-2 sm:ring-4 ring-white/50 rounded-xl sm:rounded-2xl'
          : hasSpeaker
            ? 'brightness-50 contrast-90 scale-95 z-10 rounded-xl sm:rounded-2xl' // some other character is speaking
            : 'brightness-[0.22] contrast-[0.80] saturate-[0.35] scale-95 z-10 rounded-xl sm:rounded-2xl'; // plain narrator text mode: deeply dimmed
    }


    return (
      <motion.div
        key={charConfig.key}
        style={{ 
          left: resolvedLeft,
          top: resolvedAlignY === 'center' ? `calc(50% + ${typeof resolvedTopPx === 'number' ? `${resolvedTopPx}px` : resolvedTopPx})` : 'auto',
          bottom: resolvedAlignY === 'center' ? 'auto' : '0'
        }}
        initial={{ opacity: 0, scale: 0.8, x: "-50%", y: resolvedAlignY === 'center' ? "-45%" : resolvedTopPx }}
        animate={{ opacity: targetOpacity, scale: 1, x: "-50%", y: resolvedAlignY === 'center' ? "-50%" : resolvedTopPx }}
        exit={{ opacity: 0 }}
        transition={{ type: 'spring', stiffness: 90, damping: 16 }}
        className={`absolute flex flex-col items-center pointer-events-none select-none transition-all duration-500 ${highlightClass}`}
      >
        {/* Spotlight background glow effect */}
        {activeSpotlightKey && isSpotlighted && (
            <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350%] aspect-square bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.7)_0%,rgba(255,255,255,0.3)_35%,transparent_70%)] blur-2xl -z-10 animate-pulse" />
        )}

        {/* Avatar frame */}
        {charConfig.avatarUrl ? (
          <div style={{ width: resolvedWidthPx }} className="relative rounded-xl sm:rounded-2xl overflow-hidden border-2 sm:border-4 border-zinc-900 bg-zinc-800 aspect-[3/4]">
            <OptimizedImage
              src={charConfig.avatarUrl}
              alt={charConfig.displayName}
              optimizeOptions={{ maxWidth: 512, maxHeight: 768, quality: 0.85 }}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
        ) : (
          <div style={{ width: resolvedWidthPx }} className="relative aspect-[3/4] pointer-events-none" />
        )}

        {/* Label banner */}
        {charConfig.displayName && charConfig.displayName.trim().length > 0 && (
          <div
            style={{ backgroundColor: charConfig.color, color: getTextColorForBackground(charConfig.color || '#3f3f46') }}
            className="mt-1 px-1.5 sm:px-3 py-0.5 sm:py-1 rounded-md sm:rounded-lg font-bold text-[8px] min-[400px]:text-[10px] sm:text-xs tracking-wide shadow-md border border-white/20 whitespace-nowrap min-w-[50px] min-[400px]:min-w-[70px] text-center"
          >
            {charConfig.displayName}
          </div>
        )}
      </motion.div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden flex flex-col justify-between bg-zinc-950 font-sans text-zinc-100 h-[100dvh]"
      id="adventure-game-overlay"
      onClick={handleNext}
    >
      {/* Click-to-Start Title Cover Overlay */}
      <AnimatePresence>
        {!isStarted && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[90] flex flex-col items-center justify-center bg-zinc-950/90 backdrop-blur-md px-6 text-center select-none cursor-default"
            id="start-gate-overlay"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: "spring", stiffness: 95, damping: 18 }}
              className="w-full max-w-sm space-y-7 bg-zinc-900/60 p-6 sm:p-8 rounded-3xl border border-white/5 shadow-2xl relative"
            >
              <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-16 h-16 bg-emerald-600 rounded-2xl border-4 border-zinc-950 flex items-center justify-center shadow-lg animate-bounce">
                <Gamepad2 className="w-8 h-8 text-white" />
              </div>

              <div className="space-y-2.5 pt-6">
                <span className="text-[9px] text-emerald-400 tracking-[0.25em] font-black uppercase block animate-pulse">
                  Ready to Simulate
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-wider leading-tight">
                  {scenario.title || config.name}
                </h2>
                <div className="w-16 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-500 mx-auto rounded-full mt-2" />
              </div>

              <p className="text-zinc-400 text-[11px] leading-relaxed max-w-[260px] mx-auto">
                ブログから会話劇シミュレーターを生成しました。BGM演出や文字送りと合わせて楽しむには、下のボタンを押してください。
              </p>

              <button
                onClick={() => {
                  setIsStarted(true);
                }}
                className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs tracking-widest uppercase rounded-xl shadow-xl shadow-emerald-950/40 active:translate-y-px cursor-pointer transition-all duration-150"
                id="btn-gate-start"
              >
                スタート
              </button>
              
              <button
                onClick={() => {
                  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                    document.documentElement.requestFullscreen().catch(() => {});
                  }
                  setIsStarted(true);
                }}
                className="w-full py-3.5 mt-2 bg-zinc-800 hover:bg-zinc-700 text-white font-black text-xs tracking-widest uppercase rounded-xl shadow-xl active:translate-y-px cursor-pointer transition-all duration-150"
                id="btn-gate-start-fullscreen"
              >
                全画面でスタート
              </button>

              <button
                onClick={() => {
                  onClose();
                }}
                className="w-full py-3.5 mt-2 bg-zinc-950/60 border border-zinc-800 hover:bg-zinc-900 text-rose-300 hover:text-rose-200 font-bold text-xs tracking-widest uppercase rounded-xl shadow-xl active:translate-y-px cursor-pointer transition-all duration-150"
                id="btn-gate-close"
              >
                中断 (キャンセル)
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Background with zoom in effect */}
      <div className={`absolute inset-0 z-0 transition-colors duration-1000 ${currentSceneState.solidColor ? 'bg-white' : 'bg-black'}`}>
        <div className={`absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/60 z-10 transition-opacity duration-1000 ${currentSceneState.solidColor ? 'opacity-0' : 'opacity-100'}`} />
        <AnimatePresence>
          {currentSceneState.solidColor ? (
            <motion.div
              key={currentSceneState.solidColor}
              className="w-full h-full absolute inset-0 z-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.0 }}
              style={{ backgroundColor: currentSceneState.solidColor }}
            />
          ) : currentSceneState.bgUrl ? (
            <motion.div
              key={currentSceneState.bgUrl}
              initial={{ scale: 1.15, filter: 'blur(4px)', opacity: 0 }}
              animate={{ scale: 1, filter: 'blur(0px)', opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.0 }}
              className="w-full h-full absolute inset-0 z-0 overflow-hidden"
            >
              <OptimizedImage
                src={currentSceneState.bgUrl}
                alt="Adventure Game Background"
                optimizeOptions={{ maxWidth: 1280, maxHeight: 800, quality: 0.85 }}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover select-none pointer-events-none"
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Spotlight Dark Overlay */}
        <AnimatePresence>
          {activeSpotlightKey && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8 }}
              className="absolute inset-0 z-20 bg-black/85 pointer-events-none"
            />
          )}
        </AnimatePresence>
      </div>

      <div className="relative z-10 flex flex-col flex-1 w-full h-full overflow-hidden">
        {/* Top Header Grid */}
        <header 
          className="relative z-20 flex items-center justify-between p-3 sm:p-4 md:px-6 bg-gradient-to-b from-black/80 to-transparent"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-col">
            <span className="text-[9px] sm:text-[10px] text-emerald-400 font-bold tracking-wider uppercase flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Adventure Mode Active
            </span>
            <h1 className="text-xs sm:text-sm md:text-base font-black tracking-tight text-white drop-shadow truncate max-w-[150px] min-[380px]:max-w-[200px] sm:max-w-xs md:max-w-none">
              {scenario.title || config.name}
            </h1>
          </div>

          {/* Dashboard Tools */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Fullscreen Tool */}
            <button
              onClick={() => {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen().catch(() => {});
                } else if (document.exitFullscreen) {
                  document.exitFullscreen();
                }
              }}
              className="p-1.5 sm:p-2 bg-black/40 hover:bg-black/60 border border-white/10 rounded-lg text-zinc-300 transition-colors cursor-pointer flex"
              title="全画面表示"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
            </button>
            {/* Backlog viewer button */}
            <button
              onClick={() => setShowLog(!showLog)}
              className={`p-1.5 sm:p-2 rounded-lg border text-[11px] sm:text-xs gap-1 flex items-center transition-colors cursor-pointer ${
                showLog ? 'bg-zinc-800 text-white border-zinc-600' : 'bg-black/40 text-zinc-300 border-white/10 hover:bg-black/60'
              }`}
              title="会話ログ"
            >
              <MessageSquare className="w-3.5 h-3.5 sm:w-4 h-4" />
              <span className="hidden min-[400px]:inline">ログ({backlog.length})</span>
            </button>

            {/* Mute button */}
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="p-1.5 sm:p-2 bg-black/40 hover:bg-black/60 border border-white/10 rounded-lg text-zinc-300 transition-colors cursor-pointer"
              title={isMuted ? "ミュート解除" : "ミュート"}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 h-4 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 h-4" />}
            </button>

            {/* Close adventure game button */}
            <button
              onClick={() => {
                if (document.fullscreenElement && document.exitFullscreen) {
                  document.exitFullscreen().catch(() => {});
                }
                onClose();
              }}
              className="p-1.5 sm:p-2 bg-rose-600/90 hover:bg-rose-700 text-white rounded-lg transition-all shadow-lg hover:rotate-90 duration-200 cursor-pointer"
              title="ゲームを終了"
            >
              <X className="w-3.5 h-3.5 sm:w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Stage: Character Area */}
        <main ref={mainRef} className="relative z-10 flex-1 w-full max-w-[1400px] px-2 sm:px-4 mx-auto select-none min-h-[140px] sm:min-h-[220px]">
          {/* Absolute Wrapper to hold all responsive characters */}
          <div className="absolute inset-x-0 bottom-0 top-0 overflow-visible pointer-events-none">
            <AnimatePresence>
              {isStarted && activeItemName && (() => {
                const itemConfig = config.items?.[activeItemName] || allConfigs?.["汎用"]?.items?.[activeItemName];
                if (itemConfig) {
                  return (
                    <motion.div
                      key={`item-${activeItemName}`}
                      initial={{ opacity: 0, scale: 0.8, x: "-50%", y: "-30%" }}
                      animate={{ opacity: 1, scale: 1, x: "-50%", y: "-50%" }}
                      exit={{ opacity: 0, scale: 0.9, y: "-60%" }}
                      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                      className="absolute top-1/2 left-1/2 z-50 pointer-events-none flex flex-col items-center drop-shadow-[0_20px_40px_rgba(0,0,0,0.8)]"
                    >
                      <div className="bg-black/20 p-2 sm:p-4 rounded-3xl backdrop-blur-sm border border-white/10">
                        <OptimizedImage 
                          src={itemConfig.imageUrl} 
                          alt={itemConfig.name}
                          optimizeOptions={{ maxWidth: 512, maxHeight: 512, quality: 0.85 }}
                          className="max-h-[50vh] max-w-[80vw] object-contain rounded-2xl border-2 border-white/20"
                        />
                      </div>
                      <div className="mt-4 bg-black/80 px-6 py-2 rounded-full border border-white/20 text-white/90 font-bold tracking-widest text-sm sm:text-base">
                        {itemConfig.name}
                      </div>
                    </motion.div>
                  );
                }
                return null;
              })()}

              {isStarted && activeCharacters.map((char, index) => 
                renderCharacter(char, index, activeCharacters.length)
              )}
            </AnimatePresence>
          </div>
          
          {/* Scene Title Overlay Component */}
          {currentSceneState.title && (
             <div className="absolute inset-0 bg-black/40 flex items-center justify-center pointer-events-none z-50">
               <motion.div
                 initial={{ opacity: 0, scale: 0.9, letterSpacing: '0.1em' }}
                 animate={{ opacity: 1, scale: 1, letterSpacing: '0.25em' }}
                 transition={{ duration: 1 }}
                 className="text-white text-3xl sm:text-5xl md:text-6xl font-black drop-shadow-[0_0_15px_rgba(0,0,0,0.8)]"
               >
                 {currentSceneState.title}
               </motion.div>
             </div>
          )}
        </main>

      {/* Bottom segment for dialog box (always at bottom) */}
      <footer className="relative z-20 shrink-0 flex flex-col justify-end pt-3 pb-3 sm:pt-5 sm:pb-6 px-3 sm:px-6 md:px-8 pointer-events-none">
        <div className="w-full max-w-4xl mx-auto flex flex-col gap-2.5 pointer-events-auto">
          
          {/* Sub-Controller Rails */}
          <div 
            className="flex gap-2 min-[520px]:items-center min-[520px]:justify-between flex-col min-[520px]:flex-row px-1"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Progress counter */}
            <div className="text-[9px] sm:text-[10px] font-mono text-zinc-400 bg-black/60 px-3 py-1 rounded-full border border-white/5 self-start min-[520px]:self-auto">
              PROGRESS:{' '}
              <span className="text-yellow-400 font-bold">
                {dialogueLinesLeftCount.completed}
              </span>{' '}
              /{' '}
              <span className="text-zinc-500">
                {dialogueLinesLeftCount.total}
              </span>{' '}
              LINES
            </div>

            {/* Novel mode options */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                onClick={() => {
                  setIsSkip(false);
                  setIsAutoplay(!isAutoplay);
                }}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[9px] sm:text-[10px] font-bold transition-all border cursor-pointer ${
                  isAutoplay
                    ? 'bg-amber-600 text-white border-amber-500 font-black animate-pulse'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                <Play className="w-2.5 h-2.5 sm:w-3 h-3 fill-current" />
                <span>オート: {isAutoplay ? "ON" : "OFF"}</span>
              </button>

              <button
                onClick={() => {
                  setIsAutoplay(false);
                  setIsSkip(!isSkip);
                }}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[9px] sm:text-[10px] font-bold transition-all border cursor-pointer ${
                  isSkip
                    ? 'bg-rose-600 text-white border-rose-500 font-black'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
                title="セリフ演出をスキップして高速で進めます"
              >
                <FastForward className="w-2.5 h-2.5 sm:w-3 h-3" />
                <span>スキップ: {isSkip ? "ON" : "OFF"}</span>
              </button>

              <button
                onClick={handleReset}
                className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 hover:text-white px-2.5 sm:px-3 py-1 rounded-full text-[9px] sm:text-[10px] transition-colors cursor-pointer animate-fade"
              >
                <RotateCcw className="w-2.5 h-2.5 sm:w-3 h-3" />
                <span>最初から</span>
              </button>
            </div>
          </div>

          {/* Interactive Dialogue container */}
          <div
            className={`group relative rounded-xl sm:rounded-2xl p-4 sm:p-5 md:p-6 shadow-2xl transition-all cursor-pointer select-none backdrop-blur border bg-black/75 hover:bg-black/85 flex flex-col min-h-[105px] sm:min-h-[135px] ${
              resolvedSpeakerConfig ? 'border-zinc-700 ring-2 ring-white/5 shadow-white/5' : 'border-zinc-800'
            }`}
            id="dialogue-click-box"
          >
          {/* Speaker title badge block */}
          <AnimatePresence mode="wait">
            {activeSpeakerKey ? (
              <motion.div
                key={activeSpeakerKey}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                style={{ 
                  backgroundColor: resolvedSpeakerConfig?.color || '#3f3f46',
                  color: getTextColorForBackground(resolvedSpeakerConfig?.color || '#3f3f46')
                }}
                className="absolute -top-3 left-4 sm:left-6 px-3 sm:px-4 py-0.5 sm:py-1 rounded-md sm:rounded-lg font-black text-[10px] sm:text-xs tracking-wider shadow-md border border-white/20 whitespace-nowrap"
              >
                {activeSpeakerKey}
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Main Text Content */}
          <div 
            style={{ overflowWrap: 'anywhere' }}
            className="text-xs sm:text-sm md:text-base leading-relaxed font-semibold sm:font-bold tracking-wide mt-1.5 sm:mt-2 whitespace-pre-wrap"
          >
            {currentStep ? (
              currentStep.type === 'click-wait' ? (
                <span className="text-yellow-400 font-mono italic animate-pulse text-[11px] sm:text-sm">
                  ーーー クリックでストーリーを進行 ーーー
                </span>
              ) : (
                <span>
                  {typedText}
                  {isTyping && (
                    <span className="inline-block w-1.5 h-3.5 ml-1 bg-yellow-400 animate-pulse" />
                  )}
                </span>
              )
            ) : (
              <div className="text-center py-4 sm:py-6">
                <h3 className="text-xs sm:text-sm font-bold text-zinc-400">シナリオの終わりに到達しました</h3>
                <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-1">「最初から」ボタンで再度体験するか、右上の×ボタンで記事編集に戻れます。</p>
              </div>
            )}
          </div>

          {/* Glowing Advanced Trigger Icon */}
          {currentStep && (
            <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 text-zinc-400 group-hover:text-yellow-400 hover:scale-110 transition-all flex items-center gap-1">
              <span className="text-[8px] sm:text-[10px] uppercase tracking-widest font-mono hidden sm:inline group-hover:opacity-100 opacity-60">
                {isTyping ? "SKIP" : "NEXT"}
              </span>
              <ChevronRight className={`w-3.5 h-3.5 sm:w-4 h-4 ${isTyping ? 'animate-bounce' : 'animate-pulse'}`} />
            </div>
          )}
        </div>
      </div>
    </footer>
      </div>

      {/* Backlog Side Panel Modal component */}
      <AnimatePresence>
        {showLog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/80 flex justify-end cursor-default"
            id="backlog-overlay"
            onClick={(e) => {
              e.stopPropagation();
              setShowLog(false);
            }}
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="w-full max-w-md bg-zinc-900 border-l border-zinc-800 h-full flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()} // stop click bubbling
            >
              <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
                <h3 className="text-xs font-black tracking-wider uppercase text-zinc-300 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-yellow-500" />
                  会話履歴 (バックログ)
                </h3>
                <button
                  onClick={() => setShowLog(false)}
                  className="p-1 px-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-xs transition-colors cursor-pointer"
                >
                  閉じる
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4" id="log-list">
                {backlog.length === 0 ? (
                  <div className="text-center py-20 text-zinc-500 text-xs">
                    まだログはありません。
                  </div>
                ) : (
                  backlog.map((log, index) => (
                    <div key={index} className="text-xs space-y-1 pb-3 border-b border-zinc-800/30">
                      {log.speakerName ? (
                        <div
                          style={{ color: log.color || '#9ca3af' }}
                          className="font-black text-[11px] uppercase tracking-wider"
                        >
                          {log.speakerName}
                        </div>
                      ) : (
                        <div className="text-zinc-500 font-bold text-[10px] tracking-widest">
                          [天の声 / ナレーション]
                        </div>
                      )}
                      <p className="text-zinc-200 leading-relaxed font-medium">{log.text}</p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Ending Overlay */}
      <AnimatePresence>
        {isEnded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[100] flex flex-col items-center justify-center bg-zinc-950/95 backdrop-blur-md px-6 text-center select-none"
            id="ending-screen-overlay"
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 100 }}
              className="w-full max-w-sm space-y-6 bg-zinc-900/40 p-8 rounded-3xl border border-white/5 shadow-2xl"
              id="ending-screen-card"
            >
              <div className="space-y-2">
                <span className="text-[10px] text-emerald-400 tracking-widest font-black uppercase block animate-pulse">
                  Story Completed
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-white tracking-widest uppercase">
                  SCENE END
                </h2>
                <div className="w-16 h-1 bg-emerald-500 mx-auto rounded-full mt-1.5" />
              </div>
              
              <p className="text-zinc-400 text-xs leading-relaxed">
                お疲れ様でした！このシナリオの最後まで到達しました。
              </p>

              <div className="pt-4 flex flex-col gap-3 items-center">
                {scenario.nextScenarioUrl && (
                  <button
                    disabled={!canClose}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canClose) {
                        if (onContinue) {
                          onContinue(scenario.nextScenarioUrl!);
                        } else {
                          try {
                            const url = new URL(window.location.href);
                            url.searchParams.set('url', scenario.nextScenarioUrl!);
                            window.location.href = url.toString();
                          } catch (e) {
                            window.open(scenario.nextScenarioUrl, '_blank');
                          }
                        }
                      }
                    }}
                    className={`w-full py-3 rounded-xl font-bold text-xs transition-all tracking-wider uppercase cursor-pointer ${
                      canClose
                        ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-900/20 hover:-translate-y-0.5 active:translate-y-0'
                        : 'bg-zinc-850 text-zinc-500 cursor-not-allowed opacity-80'
                    }`}
                    id="btn-ending-continue"
                  >
                    {canClose ? "続きを読む" : "まもなく終了..."}
                  </button>
                )}

                <button
                  disabled={!canClose}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canClose) onClose();
                  }}
                  className={`w-full py-3 rounded-xl font-bold text-xs transition-all tracking-wider uppercase cursor-pointer ${
                    canClose
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-900/20 hover:-translate-y-0.5 active:translate-y-0'
                      : 'bg-zinc-850 text-zinc-500 cursor-not-allowed opacity-80'
                  }`}
                  id="btn-ending-close"
                >
                  {canClose ? "終了" : "まもなく終了..."}
                </button>
                
                <button
                  disabled={!canClose}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canClose) {
                      handleReset();
                      setIsEnded(false);
                    }
                  }}
                  className={`w-full py-2.5 bg-transparent border border-zinc-800 hover:bg-zinc-850 rounded-xl font-bold text-[11px] transition-all tracking-wider ${
                    canClose
                      ? 'text-zinc-300 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer'
                      : 'text-zinc-650 cursor-not-allowed'
                  }`}
                  id="btn-ending-reset"
                >
                  最初からやり直す
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
