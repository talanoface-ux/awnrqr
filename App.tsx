import React, { useState, useRef, useEffect } from 'react';
import { generateSpeech, generateLongSpeech } from './services/geminiService';
import VoiceSelector from './components/VoiceSelector';
import HistoryItem from './components/HistoryItem';
import MediaPlayer from './components/MediaPlayer';
import ApiKeyModal from './components/ApiKeyModal';
import { VoiceName, GenerationHistoryItem } from './types';
import { Loader2, Key } from 'lucide-react';

const App: React.FC = () => {
  const [text, setText] = useState<string>('');
  const [styleInstructions, setStyleInstructions] = useState<string>('Read aloud in a warm and friendly tone: ');
  const [voice, setVoice] = useState<VoiceName>(VoiceName.Puck);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isLongForm, setIsLongForm] = useState<boolean>(false);
  const [progress, setProgress] = useState<{current: number, total: number} | null>(null);
  
  const [history, setHistory] = useState<GenerationHistoryItem[]>([]);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [currentHistoryItem, setCurrentHistoryItem] = useState<GenerationHistoryItem | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showApiKeyModal, setShowApiKeyModal] = useState<boolean>(false);
  
  // Playback state
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Initialize audio element and listeners
  useEffect(() => {
    audioRef.current = new Audio();
    
    const onTimeUpdate = () => {
        if (audioRef.current) {
            setCurrentTime(audioRef.current.currentTime);
        }
    };

    const onLoadedMetadata = () => {
        if (audioRef.current) {
            setDuration(audioRef.current.duration);
        }
    };

    const onEnded = () => setIsPlaying(false);
    
    const onError = () => {
        setIsPlaying(false);
        setError("Playback failed.");
    };

    audioRef.current.addEventListener('timeupdate', onTimeUpdate);
    audioRef.current.addEventListener('loadedmetadata', onLoadedMetadata);
    audioRef.current.addEventListener('ended', onEnded);
    audioRef.current.addEventListener('error', onError);

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeEventListener('timeupdate', onTimeUpdate);
        audioRef.current.removeEventListener('loadedmetadata', onLoadedMetadata);
        audioRef.current.removeEventListener('ended', onEnded);
        audioRef.current.removeEventListener('error', onError);
        audioRef.current = null;
      }
    };
  }, []);

  const handleGenerate = async () => {
    if (!text.trim()) return;

    setIsGenerating(true);
    setError(null);
    setProgress(null);

    try {
      let result;
      
      if (isLongForm) {
        // Use the long form parallel generator
        result = await generateLongSpeech(
          text, 
          voice, 
          styleInstructions.trim(),
          (curr, total) => setProgress({ current: curr, total })
        );
      } else {
        // Standard single request
        result = await generateSpeech(text, voice, styleInstructions.trim());
      }
      
      const { audioBlob, duration: estimatedDuration } = result;
      const url = URL.createObjectURL(audioBlob);

      const newItem: GenerationHistoryItem = {
        id: crypto.randomUUID(),
        text: text.trim().slice(0, 100) + (text.length > 100 ? '...' : ''), // Truncate display text
        voice,
        timestamp: Date.now(),
        audioUrl: url,
        duration: estimatedDuration,
      };

      setHistory((prev) => [newItem, ...prev]);
      playAudio(url, newItem);
    } catch (err: any) {
      setError(err.message || 'Failed to generate speech.');
    } finally {
      setIsGenerating(false);
      setProgress(null);
    }
  };

  const playAudio = (url: string, item?: GenerationHistoryItem) => {
    if (!audioRef.current) return;

    const targetItem = item || history.find(i => i.audioUrl === url);

    if (currentAudioUrl === url) {
        if (isPlaying) {
            audioRef.current.pause();
            setIsPlaying(false);
        } else {
            audioRef.current.play()
                .then(() => setIsPlaying(true))
                .catch(e => {
                    console.error("Resume error", e);
                    setIsPlaying(false);
                });
        }
        return;
    }

    // New track
    if (targetItem) {
        setCurrentHistoryItem(targetItem);
    }
    
    // Reset state for new track
    audioRef.current.pause();
    audioRef.current.src = url;
    audioRef.current.currentTime = 0;
    setCurrentTime(0);
    // Use estimated duration initially until metadata loads
    setDuration(targetItem?.duration || 0); 
    
    setCurrentAudioUrl(url);

    audioRef.current.play()
        .then(() => setIsPlaying(true))
        .catch(e => {
            console.error("Play error", e);
            setIsPlaying(false);
        });
  };

  const handleSeek = (time: number) => {
      if (audioRef.current) {
          // Clamp time
          const newTime = Math.max(0, Math.min(time, duration));
          audioRef.current.currentTime = newTime;
          setCurrentTime(newTime);
      }
  };

  const handleClosePlayer = () => {
      if(audioRef.current) {
          audioRef.current.pause();
          setIsPlaying(false);
          setCurrentAudioUrl(null);
          setCurrentHistoryItem(null);
      }
  };

  const deleteHistoryItem = (id: string) => {
    setHistory(prev => {
        const itemToDelete = prev.find(i => i.id === id);
        if (itemToDelete && itemToDelete.audioUrl !== currentAudioUrl) {
            URL.revokeObjectURL(itemToDelete.audioUrl);
        }
        return prev.filter(item => item.id !== id);
    });
    if (currentAudioUrl && history.find(i => i.id === id)?.audioUrl === currentAudioUrl) {
        handleClosePlayer();
    }
  };

  const handlePreset = (presetText: string, presetStyle: string) => {
    setText(presetText);
    setStyleInstructions(presetStyle);
  };

  return (
    <div className="h-screen flex flex-col bg-[#1e1e1e] text-gray-300 font-sans overflow-hidden">
      {/* Top Header */}
      <header className="h-14 border-b border-[#333] flex items-center justify-between px-6 bg-[#1e1e1e] shrink-0 z-10">
        <span className="text-white font-medium text-lg">Playground</span>
        <button
            onClick={() => setShowApiKeyModal(true)}
            className="text-gray-400 hover:text-white transition-colors p-2 rounded-lg hover:bg-[#333]"
            title="Set API Key"
        >
            <Key size={18} />
        </button>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* Left Panel: Inputs */}
        <div className="flex-1 flex flex-col border-r border-[#333] overflow-y-auto pb-32">
            <div className="p-6 max-w-4xl mx-auto w-full flex flex-col gap-6">
                
                {/* Style Instructions */}
                <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-200">Style instructions</label>
                    <div className="relative">
                        <textarea
                            value={styleInstructions}
                            onChange={(e) => setStyleInstructions(e.target.value)}
                            placeholder="Read aloud in a warm and friendly tone:"
                            className="w-full bg-[#2a2a2a] border border-[#333] rounded-lg p-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-google-blue focus:border-google-blue resize-none h-14"
                        />
                    </div>
                </div>

                {/* Main Text Input */}
                <div className="flex flex-col gap-2 flex-1 min-h-[300px]">
                    <div className="flex justify-between items-center">
                        <label className="text-sm font-medium text-gray-200">Text</label>
                        {/* Long Form Toggle */}
                         <div className="flex items-center gap-2">
                            <label className="text-xs text-gray-400 cursor-pointer select-none" htmlFor="long-mode">Long Form Mode (Beta)</label>
                            <button
                                id="long-mode"
                                onClick={() => setIsLongForm(!isLongForm)}
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-1 focus:ring-offset-1 focus:ring-google-blue ${isLongForm ? 'bg-google-blue' : 'bg-[#444]'}`}
                            >
                                <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${isLongForm ? 'translate-x-5' : 'translate-x-1'}`} />
                            </button>
                        </div>
                    </div>
                    <textarea
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Start writing or paste text here to generate speech"
                        className="w-full flex-1 bg-[#2a2a2a] border border-[#333] rounded-lg p-4 text-base text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-google-blue focus:border-google-blue resize-none font-light leading-relaxed"
                        spellCheck={false}
                    />
                </div>

                {/* Presets */}
                <div className="flex gap-2 pb-6 overflow-x-auto">
                    <button 
                        onClick={() => handlePreset('Once upon a time, in a deep dark forest...', 'Campfire storyteller, mysterious and slow')}
                        className="px-4 py-2 bg-[#2a2a2a] hover:bg-[#333] rounded-full text-sm text-gray-300 border border-[#333] transition-colors whitespace-nowrap"
                    >
                        Campfire story
                    </button>
                    <button 
                        onClick={() => handlePreset('Hello! It is great to meet you. I am ready to help you with whatever you need.', 'Professional and welcoming')}
                        className="px-4 py-2 bg-[#2a2a2a] hover:bg-[#333] rounded-full text-sm text-gray-300 border border-[#333] transition-colors whitespace-nowrap"
                    >
                        Use Gemini to greet you
                    </button>
                    <button 
                        onClick={() => handlePreset('This action is performed by professionals. Do not attempt this at home. Past performance is not indicative of future results.', 'Very fast, monotonous disclaimer voice')}
                        className="px-4 py-2 bg-[#2a2a2a] hover:bg-[#333] rounded-full text-sm text-gray-300 border border-[#333] transition-colors whitespace-nowrap"
                    >
                        Read a disclaimer, really fast
                    </button>
                </div>
            </div>

            {/* History / Output Section (Bottom of Left Panel) */}
             <div className="border-t border-[#333] bg-[#1e1e1e]">
                <div className="px-6 py-3 border-b border-[#333] flex justify-between items-center bg-[#252525]">
                    <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Generated Audio</span>
                    <span className="text-xs text-gray-500">{history.length} items</span>
                </div>
                <div className="p-4 space-y-2">
                    {history.length === 0 ? (
                        <div className="text-center py-8 text-gray-600 text-sm">
                            No generated audio yet.
                        </div>
                    ) : (
                        history.map(item => (
                            <HistoryItem
                                key={item.id}
                                item={item}
                                onPlay={(url) => playAudio(url)}
                                onDelete={deleteHistoryItem}
                                isPlaying={currentAudioUrl === item.audioUrl && isPlaying}
                            />
                        ))
                    )}
                </div>
            </div>
        </div>

        {/* Right Sidebar: Controls */}
        <div className="w-[340px] bg-[#1e1e1e] flex flex-col shrink-0 border-l border-[#333]">
            {/* Model Card */}
            <div className="p-4 border-b border-[#333]">
                <div className="bg-[#2a2a2a] rounded-lg p-3 border border-[#333]">
                    <div className="text-sm font-medium text-white mb-1">Gemini 2.5 Flash TTS</div>
                    <div className="text-xs text-gray-500 font-mono mb-2">gemini-2.5-flash-preview-tts</div>
                    <p className="text-xs text-gray-400 leading-relaxed">
                        Our 2.5 Flash text-to-speech audio model optimized for powerful, low-latency speech generation for more natural outputs and easier to steer prompts.
                    </p>
                </div>
            </div>

            {/* Voice Selector */}
            <div className="p-4 flex-1">
                <label className="text-xs font-medium text-gray-400 mb-2 block">Voice</label>
                <VoiceSelector selectedVoice={voice} onChange={setVoice} disabled={isGenerating} />
                
                <div className="mt-8">
                     {error && (
                        <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded text-xs text-red-200">
                            {error}
                        </div>
                    )}

                    <button
                        onClick={handleGenerate}
                        disabled={isGenerating || !text.trim()}
                        className={`w-full flex items-center justify-between px-4 py-2.5 rounded-full text-sm font-medium transition-all
                            ${isGenerating || !text.trim()
                                ? 'bg-[#333] text-gray-500 cursor-not-allowed'
                                : 'bg-google-blue text-white hover:bg-google-blueHover shadow-md'
                            }
                        `}
                    >
                         {isGenerating ? (
                            <div className="flex items-center gap-2 w-full justify-center">
                                <Loader2 size={16} className="animate-spin" />
                                {progress ? (
                                    <span>{Math.round((progress.current / progress.total) * 100)}% ({progress.current}/{progress.total})</span>
                                ) : (
                                    <span>Generating...</span>
                                )}
                            </div>
                        ) : (
                            <span>Run</span>
                        )}
                        {!isGenerating && <span className="text-xs opacity-70 font-mono">Ctrl &#8629;</span>}
                    </button>
                    {isLongForm && (
                        <p className="text-[10px] text-gray-500 mt-2 text-center">
                            Long Form Mode: Text will be processed in parallel chunks.
                        </p>
                    )}
                </div>
            </div>
        </div>
        
        {/* Floating Media Player */}
        {currentAudioUrl && (
            <MediaPlayer
                isPlaying={isPlaying}
                onPlayPause={() => playAudio(currentAudioUrl)}
                currentTime={currentTime}
                duration={duration}
                onSeek={handleSeek}
                onClose={handleClosePlayer}
                text={currentHistoryItem?.text}
                voice={currentHistoryItem?.voice}
            />
        )}

        <ApiKeyModal 
            isOpen={showApiKeyModal} 
            onClose={() => setShowApiKeyModal(false)} 
        />
      </div>
    </div>
  );
};

export default App;