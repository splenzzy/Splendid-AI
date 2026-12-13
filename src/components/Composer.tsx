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
}

const MODE_SHORT: Record<IntelligenceMode, string> = {
  auto: 'Auto',
  council: 'Council',
  compare: 'Compare',
  manual: 'Manual',
};

const PERSONA_ICONS: Record<PersonaPresetId, React.ComponentType<{ className?: string }>> = {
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

  const toggleRecording = async () => {
    setVoiceError(null);

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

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
      recorder.start();
      setIsRecording(true);
    } catch {
      setVoiceError('Microphone permission denied or unavailable.');
    }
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
      <div className="relative z-40 shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-[#09090B] via-[#09090B]/95 to-transparent">
        <form onSubmit={handleSubmit} className="relative max-w-3xl mx-auto space-y-2">
        {/* Attachment Preview Strip */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-zinc-900/80 backdrop-blur-md border border-white/10 text-xs text-zinc-200"
              >
                {att.type === 'image' && att.dataUrl ? (
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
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

        {/* Floating Glassmorphic Composer Pill */}
        <div className="rounded-3xl bg-zinc-900/80 backdrop-blur-xl border border-white/10 shadow-2xl focus-within:border-blue-500/40 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all px-4 py-3 space-y-2">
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
            className="w-full bg-transparent resize-none px-1 py-1 text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none max-h-36 overflow-y-auto"
          />

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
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
                className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleRecording}
                disabled={isTranscribing}
                aria-label={isRecording ? 'Stop voice recording' : 'Record voice input'}
                title={isRecording ? 'Stop recording' : 'Voice input'}
                className={`p-2 rounded-full transition-colors shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center ${
                  isRecording
                    ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.07]'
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
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 min-h-[30px] ${
                    persona !== 'general'
                      ? 'bg-blue-500/15 border-blue-500/35 text-blue-200 hover:bg-blue-500/25'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  <ActivePersonaIcon className="w-3 h-3 text-blue-400 shrink-0" />
                  <span>{activePersona.shortLabel}</span>
                  <ChevronDown
                    className={`w-3 h-3 text-zinc-400 transition-transform ${
                      personaMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {personaMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Select AI Persona"
                    className="absolute bottom-full left-0 right-0 sm:right-auto mb-2.5 w-full sm:w-80 max-h-[min(60dvh,22rem)] overflow-y-auto overscroll-contain rounded-2xl bg-[#10131A] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.92)] p-2 z-50 space-y-1"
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
                          className={`w-full text-left px-2.5 py-2 rounded-xl transition-colors flex items-start gap-2.5 ${
                            isSelected
                              ? 'bg-blue-500/15 border border-blue-500/30 text-white'
                              : 'hover:bg-white/[0.06] border border-transparent text-zinc-200'
                          }`}
                        >
                          <PresetIcon
                            className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                              isSelected ? 'text-blue-400' : 'text-zinc-400'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium truncate">
                                {preset.label}
                              </span>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />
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
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0 min-h-[30px]"
              >
                <SlidersHorizontal className="w-3 h-3 text-blue-400 shrink-0" />
                <span>{MODE_SHORT[intelligenceMode]}</span>
                {customInstructionsActive && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-blue-300">Rules On</span>
                  </>
                )}
              </button>

              {isImageInput && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-[11px] font-medium text-blue-300 whitespace-nowrap shrink-0">
                  <ImageIcon className="w-3 h-3 shrink-0" />
                  <span>Image request</span>
                </span>
              )}

              {isLikelyWebSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 whitespace-nowrap shrink-0">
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
                className="w-9 h-9 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 transition-colors flex items-center justify-center shrink-0 shadow-md"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSending || (!prompt.trim() && attachments.length === 0)}
                aria-label={isImageInput ? 'Generate image' : 'Send message'}
                className="w-9 h-9 rounded-full bg-gradient-to-tr from-white via-zinc-100 to-blue-100 hover:opacity-90 disabled:opacity-25 disabled:pointer-events-none text-zinc-950 transition-all flex items-center justify-center shrink-0 shadow-md"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.25]" />
              </button>
            )}
          </div>
        </div>
      </form>
      </div>
    </>
  );
}
