import { useCallback, useEffect, useRef, useState } from 'react';

/** Clear enough for a voice, and small: about 1.2 MB for 5 minutes */
const BITS_PER_SECOND = 32_000;
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

export type RecorderProblem = 'refused' | 'missing' | 'empty';

/**
 * Records the microphone. It is released as soon as the recording stops, or when the user leaves.
 * @param onRecorded Gets the recording, when it stops by itself at the limit too
 */
export function useRecorder(maxSeconds: number, onRecorded: (recording: File) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<RecorderProblem | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  /** True while the browser asks the user for the microphone */
  const [starting, setStarting] = useState(false);
  const isStarting = useRef(false);
  const left = useRef(false);
  const latest = useRef(onRecorded);
  latest.current = onRecorded;

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      stop();
    };
  }, [stop]);

  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - start) / 1000);
      setSeconds(Math.min(passed, maxSeconds));
      if (passed >= maxSeconds) stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recording, maxSeconds, stop]);

  const start = useCallback(async () => {
    if (isStarting.current || recorder.current) return;
    setProblem(null);
    // Without https, a browser hides the microphone
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setProblem('missing');
      return;
    }

    isStarting.current = true;
    setStarting(true);
    let microphone: MediaStream | undefined;
    const release = () => microphone?.getTracks().forEach((track) => track.stop());
    try {
      microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (left.current) {
        release();
        return;
      }
      const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const current = new MediaRecorder(microphone, { ...(type && { mimeType: type }), audioBitsPerSecond: BITS_PER_SECOND });
      const parts: Blob[] = [];
      current.ondataavailable = ({ data }) => { if (data.size > 0) parts.push(data); };
      current.onstop = () => {
        release();
        recorder.current = null;
        if (left.current) return;
        setRecording(false);
        if (parts.length > 0) latest.current(new File(parts, 'note', { type: current.mimeType }));
        else setProblem('empty');
      };
      current.start();
      recorder.current = current;
      setSeconds(0);
      setRecording(true);
    } catch (error) {
      release();
      console.error('Error opening the microphone:', error);
      if (!left.current) setProblem((error as DOMException)?.name === 'NotAllowedError' ? 'refused' : 'missing');
    } finally {
      isStarting.current = false;
      if (!left.current) setStarting(false);
    }
  }, []);

  return { starting, recording, seconds, problem, start, stop };
}
