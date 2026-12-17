import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Mic,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  detectPromptIntent,
  getPersonaPreset,
  needsWebSearch,
  PERSONA_PRESETS,
} from '../../api/_lib/routing.js';
import type { Attachment, IntelligenceMode, PersonaPresetId } from '../types';
import { apiUrl } from '../utils/urlPrefix';

interface ComposerProps {
  onSend: (payload: {
    prompt: string;
    attachments: Attachment[];
  }) => void;
  onStopGenerating?: () => void;
  isSending: boolean;
  intelligenceMode: IntelligenceMode;
  persona: PersonaPresetId;
  onChangePersona: (persona: PersonaPresetId) => void;
  customInstructionsActive: boolean;
  onOpenChatSettings: () => void;
  draftInsert?: { text: string; nonce: number } | null;
  onDraftChange?: (hasDraft: boolean) => void;
}

const MODE_SHORT: Record<IntelligenceMode, string> = {
  auto: 'Auto',
  council: 'Council',
  compare: 'Compare',
  manual: 'Manual',
};

const PERSONA_ICONS: Record<
  PersonaPresetId,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  general: Sparkles,
  architect: Code2,
  image_generation: ImageIcon,
  image_pro: ImageIcon,
  researcher: Layers,
};

export function Composer({
  onSend,
  onStopGenerating,
  isSending,
  intelligenceMode,
  persona,
  onChangePersona,
  customInstructionsActive,
  onOpenChatSettings,
  draftInsert,
  onDraftChange,
}: ComposerProps) {
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const personaContainerRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const speechRecognitionRef = useRef<any>(null);
  const basePromptBeforeVoiceRef = useRef<string>('');
  const liveFinalTranscriptRef = useRef<string>('');
  const recordingStartAtRef = useRef<number>(0);

  useEffect(() => {
    onDraftChange?.(prompt.trim().length > 0 || attachments.length > 0);
  }, [prompt, attachments.length, onDraftChange]);

  useEffect(() => {
    return () => {
      try {
        speechRecognitionRef.current?.stop?.();
      } catch {}
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
    };
  }, []);

  useEffect(() => {
    if (!draftInsert?.text) return;
    setPrompt((prev) => (prev.trim() ? `${prev.trim()}\n\n${draftInsert.text}` : draftInsert.text));
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 20);
  }, [draftInsert]);

  useEffect(() => {
    if (!personaMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        personaContainerRef.current &&
        !personaContainerRef.current.contains(e.target as Node)
      ) {
        setPersonaMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPersonaMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [personaMenuOpen]);

  const activePersona = useMemo(() => getPersonaPreset(persona), [persona]);
  const ActivePersonaIcon = PERSONA_ICONS[persona] || Sparkles;

  const detectedIntent = useMemo(
    () => detectPromptIntent(prompt, attachments.length > 0),
    [prompt, attachments.length]
  );
  const isImageInput = detectedIntent.type === 'image';
  const isLikelyWebSearch = useMemo(
    () =>
      !isImageInput &&
      (persona === 'researcher' || needsWebSearch(prompt)),
    [isImageInput, persona, prompt]
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const loaded: Attachment[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        loaded.push({
          id,
          name: file.name,
          mimeType: file.type,
          type: 'image',
          dataUrl,
          size: file.size,
        });
      } else if (file.type === 'application/pdf') {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        loaded.push({
          id,
          name: file.name,
          mimeType: file.type,
          type: 'document',
          dataUrl,
          size: file.size,
        });
      } else {
        const textContent = await file.text();
        loaded.push({
          id,
          name: file.name,
          mimeType: file.type || 'text/plain',
          type: 'document',
          textContent: textContent.slice(0, 30000),
          size: file.size,
        });
      }
    }

    setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
  };

  const startMediaRecorderFallback = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const options: MediaRecorderOptions = {
        audioBitsPerSecond: 24000,
        ...(mimeType ? { mimeType } : {}),
      };
      const recorder = new MediaRecorder(stream, options);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (audioBlob.size === 0) return;

        setIsTranscribing(true);
        try {
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read audio'));
            reader.readAsDataURL(audioBlob);
          });

          const res = await fetch(apiUrl('/api/transcribe'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: audioBlob.type || 'audio/webm',
              filename: 'voice-note.webm',
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setVoiceError(data?.error || 'Voice transcription failed.');
          } else if (data?.text) {
            setPrompt((prev) => (prev ? `${prev.trim()} ${data.text}` : data.text));
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Transcription error.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch {
      setVoiceError('Microphone permission denied or unavailable.');
    }
  };

  const toggleRecording = async () => {
    setVoiceError(null);

    if (isRecording) {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch {}
        speechRecognitionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (SpeechRecognitionCtor) {
      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = navigator.language || 'en-US';

        basePromptBeforeVoiceRef.current = prompt.trim();
        liveFinalTranscriptRef.current = '';
        recordingStartAtRef.current = Date.now();
        let fellBackToRecorder = false;

        recognition.onresult = (event: any) => {
          let finalSegment = '';
          let interimSegment = '';
          for (let i = 0; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = res?.[0]?.transcript || '';
            if (res.isFinal) {
              finalSegment += transcript;
            } else {
              interimSegment += transcript;
            }
          }
          liveFinalTranscriptRef.current = finalSegment;
          const combinedVoice = `${finalSegment}${interimSegment}`.trim();
          const base = basePromptBeforeVoiceRef.current;
          setPrompt(base ? (combinedVoice ? `${base} ${combinedVoice}` : base) : combinedVoice);
        };

        recognition.onerror = (event: any) => {
          const errCode = event?.error;
          if (errCode === 'not-allowed' || errCode === 'permission-denied') {
            setVoiceError('Microphone permission denied.');
            setIsRecording(false);
            speechRecognitionRef.current = null;
            return;
          }
          // If live speech service isn't reachable in this browser/iframe, seamlessly fall back to MediaRecorder
          if (
            !fellBackToRecorder &&
            !liveFinalTranscriptRef.current &&
            (errCode === 'network' || errCode === 'service-not-allowed' || errCode === 'language-not-supported')
          ) {
            fellBackToRecorder = true;
            try {
              recognition.abort();
            } catch {}
            speechRecognitionRef.current = null;
            setPrompt(basePromptBeforeVoiceRef.current);
            void startMediaRecorderFallback();
            return;
          }
          if (errCode !== 'aborted' && errCode !== 'no-speech') {
            setVoiceError(`Voice input error: ${errCode || 'unavailable'}`);
          }
          setIsRecording(false);
        };

        recognition.onend = () => {
          if (!fellBackToRecorder) {
            setIsRecording(false);
            speechRecognitionRef.current = null;
          }
        };

        speechRecognitionRef.current = recognition;
        recognition.start();
        setIsRecording(true);
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    await startMediaRecorderFallback();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSending) return;
    if (!prompt.trim() && attachments.length === 0) return;

    onSend({
      prompt: prompt.trim(),
      attachments,
    });
    setPrompt('');
    setAttachments([]);
  };

  return (
    <>
      {personaMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] sm:hidden"
          onClick={() => setPersonaMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="relative z-40 shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-[#06070A]/80 via-[#06070A]/30 to-transparent">
        <form onSubmit={handleSubmit} className="relative max-w-3xl mx-auto space-y-2">
        {/* Attachment Preview Strip */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-full liquid-glass-pill text-xs text-zinc-200"
              >
                {att.type === 'image' && att.dataUrl ? (
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
                )}
                <span className="max-w-[140px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                  }
                  aria-label={`Remove ${att.name}`}
                  className="p-0.5 rounded-full text-zinc-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {voiceError && (
          <p className="text-xs text-amber-300 px-2">{voiceError}</p>
        )}

        {/* Floating Liquid Glass Composer Dock */}
        <div className="rounded-3xl liquid-glass-dock focus-within:border-white/30 focus-within:ring-2 focus-within:ring-white/15 transition-all duration-300 px-4 pt-3.5 pb-3 space-y-2.5">
          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              isTranscribing
                ? 'Transcribing audio...'
                : 'Message SPLENDID AI — ask anything or describe an image...'
            }
            aria-label="Message prompt"
            className="w-full bg-transparent resize-none px-1 py-1 text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-400/90 focus:outline-none max-h-36 overflow-y-auto"
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.txt,.md,.csv,.json,.pdf,.js,.ts,.tsx,.py"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach image or document"
                title="Attach file"
                className="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.12] border border-transparent hover:border-white/25 transition-all duration-300 shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleRecording}
                disabled={isTranscribing}
                aria-label={isRecording ? 'Stop voice recording' : 'Record voice input'}
                title={isRecording ? 'Stop recording' : 'Voice input'}
                className={`p-2 rounded-full transition-all duration-300 shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center border ${
                  isRecording
                    ? 'bg-red-500/20 border-red-400/40 text-red-300 hover:bg-red-500/30'
                    : 'border-transparent text-zinc-300 hover:text-white hover:bg-white/[0.12] hover:border-white/25'
                }`}
              >
                {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {/* Compact Persona Switcher Pill */}
              <div ref={personaContainerRef} className="sm:relative ml-0.5">
                <button
                  type="button"
                  onClick={() => setPersonaMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={personaMenuOpen}
                  aria-label={`Persona: ${activePersona.label}`}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 min-h-[34px] ${
                    persona !== 'general'
                      ? 'liquid-glass-pill-active text-white'
                      : 'liquid-glass-pill text-zinc-100 hover:text-white'
                  }`}
                >
                  <ActivePersonaIcon
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--glass-accent-soft)' }}
                  />
                  <span>{activePersona.shortLabel}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-300 ${
                      personaMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {personaMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Select AI Persona"
                    className="absolute bottom-full left-0 right-0 sm:right-auto mb-2.5 w-full sm:w-80 max-h-[min(60dvh,22rem)] overflow-y-auto overscroll-contain rounded-2xl liquid-glass-popover p-2 z-50 space-y-1"
                  >
                    <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zinc-400">
                      Workspace Persona
                    </p>
                    {PERSONA_PRESETS.map((preset) => {
                      const PresetIcon =
                        PERSONA_ICONS[preset.id as PersonaPresetId] || Sparkles;
                      const isSelected = preset.id === persona;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => {
                            onChangePersona(preset.id as PersonaPresetId);
                            setPersonaMenuOpen(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-xl transition-all duration-200 flex items-start gap-2.5 border ${
                            isSelected
                              ? 'bg-white/[0.1] border-white/25 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                              : 'hover:bg-white/[0.08] border-transparent hover:border-white/15 text-zinc-200'
                          }`}
                        >
                          <PresetIcon
                            className="w-3.5 h-3.5 mt-0.5 shrink-0"
                            style={{ color: isSelected ? 'var(--glass-accent)' : '#a1a1aa' }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium truncate">
                                {preset.label}
                              </span>
                              {isSelected && (
                                <Check
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: 'var(--glass-accent)' }}
                                />
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-400 leading-snug mt-0.5 break-words">
                              {preset.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenChatSettings}
                aria-label="Model and custom instructions settings"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass-pill text-[11px] font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0 min-h-[34px]"
              >
                <SlidersHorizontal
                  className="w-3 h-3 shrink-0"
                  style={{ color: 'var(--glass-accent)' }}
                />
                <span>{MODE_SHORT[intelligenceMode]}</span>
                {customInstructionsActive && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span style={{ color: 'var(--glass-accent-soft)' }}>Rules On</span>
                  </>
                )}
              </button>

              {(isImageInput || persona === 'image_generation') && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-pill-active text-[11px] font-medium text-white whitespace-nowrap shrink-0">
                  <ImageIcon className="w-3 h-3 shrink-0" style={{ color: 'var(--glass-accent-soft)' }} />
                  <span>Image request</span>
                </span>
              )}

              {isLikelyWebSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-pill text-[11px] font-medium text-emerald-300 border-emerald-400/30 whitespace-nowrap shrink-0">
                  <Globe className="w-3 h-3 shrink-0" />
                  <span>Web search</span>
                </span>
              )}
            </div>

            {isSending && onStopGenerating ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop generating"
                className="w-10 h-10 rounded-full liquid-glass-pill text-white flex items-center justify-center shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSending || (!prompt.trim() && attachments.length === 0)}
                aria-label={isImageInput ? 'Generate image' : 'Send message'}
                className="w-10 h-10 rounded-full liquid-send-btn text-white disabled:opacity-55 disabled:pointer-events-none flex items-center justify-center shrink-0 overflow-hidden"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1.5 top-0.5 h-3 rounded-full bg-gradient-to-b from-white/50 to-transparent"
                />
                <ArrowUp className="w-4.5 h-4.5 stroke-[2.3] relative z-10 drop-shadow-xs" />
              </button>
            )}
          </div>
        </div>
      </form>
      </div>
    </>
  );
}
