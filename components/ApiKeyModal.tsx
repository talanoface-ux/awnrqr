import React, { useState, useEffect } from 'react';
import { Key, X, ExternalLink, Info } from 'lucide-react';
import { setApiKeys, getApiKeys } from '../services/geminiService';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose }) => {
  const [apiKeysText, setApiKeysText] = useState('');

  useEffect(() => {
    if (isOpen) {
      const keys = getApiKeys();
      setApiKeysText(keys.join('\n'));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    // Split by newline and remove empty lines
    const keys = apiKeysText.split('\n').map(k => k.trim()).filter(k => k.length > 0);
    setApiKeys(keys);
    onClose();
  };

  const handleClear = () => {
      setApiKeysText('');
      setApiKeys([]);
      onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-[#1e1e1e] border border-[#333] rounded-2xl shadow-2xl overflow-hidden scale-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b border-[#333]">
          <div className="flex items-center gap-2 text-white font-medium">
            <Key size={20} className="text-google-blue" />
            <span>API Key Rotation Settings</span>
          </div>
          <button 
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-blue-900/20 border border-blue-900/50 rounded-lg p-3 flex gap-3">
             <Info className="text-google-blue shrink-0 mt-0.5" size={18} />
             <p className="text-xs text-blue-100 leading-relaxed">
                <strong>Multi-Key Support:</strong> You can enter multiple API keys (one per line). 
                If a key hits a rate limit (quota exceeded) during generation, the app will automatically 
                switch to the next key in the list seamlessly without breaking your audio.
             </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider flex justify-between">
              <span>Your API Keys (One per line)</span>
              <span className="text-[10px] opacity-70">{apiKeysText.split('\n').filter(k => k.trim()).length} keys detected</span>
            </label>
            <textarea
              value={apiKeysText}
              onChange={(e) => setApiKeysText(e.target.value)}
              placeholder="AIzaSy... (Key 1)&#10;AIzaSy... (Key 2)&#10;AIzaSy... (Key 3)"
              className="w-full h-48 bg-[#2a2a2a] border border-[#333] rounded-lg p-3 text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-google-blue focus:border-google-blue transition-all font-mono leading-relaxed resize-none"
              spellCheck={false}
            />
          </div>

          <div className="flex items-center gap-1 text-xs text-google-blue hover:text-google-blueHover">
            <ExternalLink size={12} />
            <a 
              href="https://aistudio.google.com/app/apikey" 
              target="_blank" 
              rel="noopener noreferrer"
              className="hover:underline"
            >
              Get API keys from Google AI Studio
            </a>
          </div>
        </div>

        <div className="p-5 border-t border-[#333] bg-[#252525] flex justify-between">
            <button
                onClick={handleClear}
                className="px-4 py-2 text-sm text-red-400 hover:text-red-300 hover:bg-red-900/20 rounded-lg transition-colors"
            >
                Clear All
            </button>
            <div className="flex gap-3">
                <button
                    onClick={onClose}
                    className="px-4 py-2 text-sm text-gray-300 hover:bg-[#333] rounded-lg transition-colors border border-transparent hover:border-[#444]"
                >
                    Cancel
                </button>
                <button
                    onClick={handleSave}
                    className="px-4 py-2 text-sm bg-google-blue text-white hover:bg-google-blueHover rounded-lg font-medium shadow-md transition-colors"
                >
                    Save Keys
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};

export default ApiKeyModal;