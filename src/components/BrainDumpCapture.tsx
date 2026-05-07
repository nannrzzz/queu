import { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff, Square, Loader2, Zap, Type } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { brainDump, type BrainDumpSession } from '@/lib/api';
import { useBrainDumpStore } from '@/store/useBrainDumpStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

type Mode = 'idle' | 'recording' | 'processing' | 'done';
type InputMode = 'voice' | 'text';

const MAX_RECORDING_SECONDS = 300; // 5 minutes
const MAX_TEXT_CHARS = 4000;       // ~800 words

interface BrainDumpCaptureProps {
  open: boolean;
  onClose: () => void;
  onComplete: () => void; // navigate to brain dump page
}

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function LiveWaveform({ analyser }: { analyser: AnalyserNode | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!analyser || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      analyser.getByteFrequencyData(dataArray);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barWidth = (w / bufferLength) * 2.2;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 255;
        const barHeight = Math.max(2, v * h * 0.9);
        const y = (h - barHeight) / 2;
        ctx.fillStyle = `hsl(var(--primary) / ${0.4 + v * 0.6})`;
        ctx.fillRect(x, y, barWidth - 1, barHeight);
        x += barWidth;
      }
      rafRef.current = requestAnimationFrame(render);
    };
    render();
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [analyser]);

  return <canvas ref={canvasRef} width={320} height={48} className="w-full max-w-xs h-12 rounded-lg bg-muted/30" />;
}

export function BrainDumpCapture({ open, onClose, onComplete }: BrainDumpCaptureProps) {
  const [mode, setMode] = useState<Mode>('idle');
  const [inputMode, setInputMode] = useState<InputMode>('voice');
  const [textInput, setTextInput] = useState('');
  const [duration, setDuration] = useState(0);
  const [statusText, setStatusText] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const { addSession } = useBrainDumpStore();
  const workspaceId = currentWorkspace()?.id ?? 'default';
  const defaultDue = currentWorkspace()?.brainDumpDefaultDue ?? 'this_week';
  const [projectNames, setProjectNames] = useState<string[]>([]);

  // Load project names for AI context when modal opens
  useEffect(() => {
    if (!open || !workspaceId) return;
    supabase
      .from('projects')
      .select('name')
      .eq('workspace_id', workspaceId)
      .then(({ data }) => {
        if (data) setProjectNames(data.map((p: { name: string }) => p.name));
      });
  }, [open, workspaceId]);

  const stopTimer = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const resetState = () => {
    stopTimer();
    setMode('idle');
    setDuration(0);
    setStatusText('');
    setTextInput('');
    chunksRef.current = [];
  };

  const handleClose = () => {
    if (mode === 'recording') stopRecording();
    resetState();
    onClose();
  };

  // Pick the best supported mimeType for this browser (Safari doesn't support webm)
  const getSupportedMimeType = () => {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  };

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);

      audioContextRef.current = audioContext;
      analyserRef.current = analyser;
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = getSupportedMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.start(100); // collect chunks every 100ms
      setMode('recording');
      setDuration(0);

      timerRef.current = setInterval(() => {
        setDuration((d) => {
          const next = d + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            // Auto-stop at limit
            toast('Recording limit reached (5 min) — processing now…');
            handleStopAndProcess();
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      toast.error('Microphone access denied. Use text mode instead.');
      setInputMode('text');
    }
  }, []);

  const stopRecording = useCallback(() => {
    stopTimer();
    mediaRecorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close();
    }
    audioContextRef.current = null;
    analyserRef.current = null;
  }, []);

  const process = useCallback(async (audioBlob?: Blob) => {
    setMode('processing');

    try {
      let transcript = '';

      if (audioBlob) {
        setStatusText('Transcribing audio…');
        const result = await brainDump.transcribe(audioBlob);
        transcript = result.transcript;
      } else {
        transcript = textInput.trim();
        if (transcript.length > MAX_TEXT_CHARS) {
          toast.error(`Text is too long. Please keep it under ${MAX_TEXT_CHARS.toLocaleString()} characters (currently ${transcript.length.toLocaleString()}).`);
          setMode('idle');
          return;
        }
      }

      if (!transcript) {
        toast.error('Nothing to process.');
        setMode('idle');
        return;
      }

      setStatusText('Extracting tasks and notes…');
      const { items } = await brainDump.extract(transcript, workspaceId, projectNames, defaultDue);

      setStatusText('Saving…');
      const { sessionId } = await brainDump.saveSession({
        userId: user.id,
        workspaceId,
        transcript,
        items,
      });

      // Build a local session object to add to store immediately
      const localSession: BrainDumpSession = {
        id: sessionId,
        user_id: user.id,
        workspace_id: workspaceId,
        transcript,
        status: 'pending',
        created_at: new Date().toISOString(),
        brain_dump_items: items.map((item, i) => ({
          ...item,
          id: `temp-${i}`, // will be refreshed on page load
          session_id: sessionId,
          user_id: user.id,
          committed: false,
        })),
      };

      addSession(localSession);
      setMode('done');
      resetState();
      onComplete(); // navigate to brain dump page
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Processing failed';
      toast.error(msg);
      setMode('idle');
      setStatusText('');
    }
  }, [textInput, workspaceId, defaultDue, user.id, addSession, onComplete, projectNames]);

  const handleStopAndProcess = useCallback(() => {
    stopTimer();
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      void process(blob);
    };
    recorder.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setMode('processing');
  }, [stopTimer, process]);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-yellow-500" />
            Brain Dump
          </DialogTitle>
        </DialogHeader>

        {mode === 'processing' ? (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-primary animate-spin" />
            </div>
            <p className="text-sm text-muted-foreground">{statusText || 'Processing…'}</p>
          </div>
        ) : (
          <div className="space-y-5 pt-1">
            {/* Input mode toggle */}
            {mode === 'idle' && (
              <div className="flex items-center gap-1 bg-muted p-1 rounded-lg w-fit">
                <button
                  onClick={() => setInputMode('voice')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    inputMode === 'voice' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />Voice
                </button>
                <button
                  onClick={() => setInputMode('text')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    inputMode === 'text' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />Text
                </button>
              </div>
            )}

            {/* Voice UI */}
            {inputMode === 'voice' && (
              <div className="flex flex-col items-center gap-6 py-6">
                {mode === 'idle' && (
                  <>
                    <div className="space-y-2 text-center max-w-xs">
                      <p className="text-sm text-muted-foreground">
                        Hit record and talk. Say anything — tasks, reminders, ideas, what's on your mind. We'll sort it out.
                      </p>
                      <p className="text-xs text-muted-foreground/60 bg-muted/40 rounded-lg px-3 py-2 text-left">
                        <span className="font-medium text-muted-foreground">Try saying:</span> "Follow up with Sarah tomorrow, schedule a call with the dev team next week, and remember to review the Q2 budget before Friday."
                      </p>
                    </div>
                    <button
                      onClick={startRecording}
                      className="w-20 h-20 rounded-full bg-primary hover:bg-primary/90 flex items-center justify-center shadow-lg transition-all hover:scale-105"
                    >
                      <Mic className="w-8 h-8 text-white" />
                    </button>
                    <p className="text-xs text-muted-foreground">Tap to start recording</p>
                  </>
                )}

                {mode === 'recording' && (
                  <>
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      <span className="text-sm font-mono text-foreground">{formatDuration(duration)}</span>
                    </div>
                    <LiveWaveform analyser={analyserRef.current} />
                    <p className="text-sm text-muted-foreground text-center">Listening… speak freely</p>
                    <button
                      onClick={handleStopAndProcess}
                      className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-all hover:scale-105"
                    >
                      <Square className="w-8 h-8 text-white fill-white" />
                    </button>
                    <p className="text-xs text-muted-foreground">Tap to stop & process</p>
                  </>
                )}
              </div>
            )}

            {/* Text UI */}
            {inputMode === 'text' && mode === 'idle' && (
              <div className="space-y-4">
                <div className="relative">
                  <Textarea
                    placeholder="Just start typing — tasks, ideas, reminders, whatever's in your head…"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value.slice(0, MAX_TEXT_CHARS))}
                    rows={7}
                    className="resize-none text-sm"
                    autoFocus
                  />
                  <span className={`absolute bottom-2 right-3 text-xs ${
                    textInput.length > MAX_TEXT_CHARS * 0.8
                      ? textInput.length >= MAX_TEXT_CHARS ? 'text-red-500 font-medium' : 'text-amber-500'
                      : 'text-muted-foreground/40'
                  }`}>
                    {textInput.length.toLocaleString()} / {MAX_TEXT_CHARS.toLocaleString()}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => void process()}
                    disabled={!textInput.trim()}
                    className="flex-1"
                  >
                    <Zap className="w-4 h-4 mr-2" />Process
                  </Button>
                  <Button variant="outline" onClick={handleClose}>Cancel</Button>
                </div>
              </div>
            )}

            {mode === 'idle' && inputMode === 'voice' && (
              <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={handleClose}>
                Cancel
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
