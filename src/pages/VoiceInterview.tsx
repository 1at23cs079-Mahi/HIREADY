import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { X } from "lucide-react";
import InterviewPanel from "@/components/InterviewPanel";
import { toast } from "sonner";
import { useInterview } from "@/hooks/useInterview";

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface ScoreData {
  communicationScore: number;
  confidenceScore: number;
  technicalScore: number;
  grammarScore: number;
}

const VoiceInterview = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resumeId = searchParams.get('resumeId') || undefined;
  
  const [isRecording, setIsRecording] = useState(false);
  const [isAISpeaking, setIsAISpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [caption, setCaption] = useState("");
  const [sttProvider, setSttProvider] = useState<'deepgram' | 'whisper'>('deepgram');
  const [sttLanguage, setSttLanguage] = useState<string>('en');
  const [questionCount, setQuestionCount] = useState(0);
  const [interviewId, setInterviewId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [scores, setScores] = useState<ScoreData>({
    communicationScore: 0,
    confidenceScore: 0,
    technicalScore: 0,
    grammarScore: 0,
  });
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const lastSpeechTimeRef = useRef<number>(0);
  const SILENCE_MS = 1500;
  const VAD_THRESHOLD = 0.02; // simple RMS threshold

  const { 
    createInterview, 
    sendMessage, 
    speechToText, 
    textToSpeech,
    generateReport 
  } = useInterview();

  const MAX_QUESTIONS = 8;

  // Play audio from base64
  const playAudio = useCallback(async (audioBase64: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      try {
        const audio = new Audio(`data:audio/mpeg;base64,${audioBase64}`);
        audioRef.current = audio;
        
        audio.onended = () => {
          setIsAISpeaking(false);
          resolve();
        };
        
        audio.onerror = (e) => {
          setIsAISpeaking(false);
          reject(e);
        };
        
        // Ensure we are not recording while AI is speaking
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          try { mediaRecorderRef.current.stop(); } catch {}
          setIsRecording(false);
        }

        setIsAISpeaking(true);
        audio.play();
      } catch (error) {
        setIsAISpeaking(false);
        reject(error);
      }
    });
  }, []);

  // Start interview and ask first question
  const initializeInterview = useCallback(async () => {
    try {
      setIsInitializing(true);
      
      // Create interview session
      const interview = await createInterview.mutateAsync({ resumeId });
      if (!interview) throw new Error('Failed to create interview');
      
      setInterviewId(interview.id);
      
      // Get first question from AI
      const response = await sendMessage.mutateAsync({
        messages: [],
        resumeId,
        interviewId: interview.id,
      });
      
      const firstQuestion = response.nextQuestion || "Introduce yourself and tell me about your background.";
      setCaption(firstQuestion);
      setMessages([{ role: 'assistant', content: firstQuestion }]);
      setQuestionCount(1);
      
      // Convert to speech
      try {
        const ttsResponse = await textToSpeech.mutateAsync({ text: firstQuestion });
        if (ttsResponse?.audioContent) {
          await playAudio(ttsResponse.audioContent);
          await startRecording();
        } else {
          // No audio returned: still allow the interview to proceed
          await startRecording();
        }
      } catch (e) {
        // TTS failed or blocked by autoplay: proceed with recording
        await startRecording();
      }
      
      setIsInitializing(false);
    } catch (error) {
      console.error('Failed to initialize interview:', error);
      toast.error('Failed to start interview. Please try again.');
      setIsInitializing(false);
    }
  }, [createInterview, sendMessage, textToSpeech, resumeId, playAudio]);

  useEffect(() => {
    initializeInterview();
    
    return () => {
      // Cleanup audio on unmount
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Start recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      
      audioChunksRef.current = [];
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        // Cleanup VAD
        if (vadIntervalRef.current) {
          clearInterval(vadIntervalRef.current);
          vadIntervalRef.current = null;
        }
        if (audioContextRef.current) {
          try { audioContextRef.current.close(); } catch {}
          audioContextRef.current = null;
        }
        analyserRef.current = null;
        mediaStreamSourceRef.current = null;
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await processRecording(audioBlob);
      };
      
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start();
      setIsRecording(true);
      toast.info("Recording started - speak now");

      // Setup simple VAD using WebAudio API
      try {
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioContextRef.current = audioContext;
        const source = audioContext.createMediaStreamSource(stream);
        mediaStreamSourceRef.current = source;
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 1024;
        analyserRef.current = analyser;
        source.connect(analyser);
        const data = new Float32Array(analyser.fftSize);
        lastSpeechTimeRef.current = performance.now();
        vadIntervalRef.current = window.setInterval(() => {
          if (!analyserRef.current) return;
          analyserRef.current.getFloatTimeDomainData(data);
          // compute RMS
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
          const rms = Math.sqrt(sum / data.length);
          const now = performance.now();
          if (rms > VAD_THRESHOLD) {
            lastSpeechTimeRef.current = now;
          }
          if (now - lastSpeechTimeRef.current > SILENCE_MS) {
            // Auto-stop on sustained silence
            stopRecording();
          }
        }, 200);
      } catch (e) {
        console.warn('VAD setup failed, continuing without auto-stop', e);
      }
    } catch (error) {
      console.error('Failed to start recording:', error);
      toast.error('Failed to access microphone');
    }
  };

  // Stop recording
  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  // Process recorded audio
  const processRecording = async (audioBlob: Blob) => {
    if (!interviewId) return;
    
    setIsProcessing(true);
    setCaption("Processing your response...");
    
    try {
      // Convert speech to text
      const sttResponse = await speechToText.mutateAsync({ audioBlob, provider: sttProvider, language: sttLanguage });
      const transcript = sttResponse?.transcript || '';
      
      if (!transcript.trim()) {
        toast.error("Couldn't hear you clearly. Please try again.");
        setCaption("");
        setIsProcessing(false);
        return;
      }
      
      setCaption(`You said: "${transcript}"`);
      
      // Add user message to history
      const updatedMessages: Message[] = [...messages, { role: 'user', content: transcript }];
      setMessages(updatedMessages);
      
      // Check if we've reached max questions
      if (questionCount >= MAX_QUESTIONS) {
        await finishInterview();
        return;
      }
      
      // Get next question from AI
      const chatResponse = await sendMessage.mutateAsync({
        messages: updatedMessages,
        resumeId,
        interviewId,
      });
      
      const nextQuestion = chatResponse?.nextQuestion || '';
      const reportUpdate = chatResponse?.reportUpdate;
      
      // Update scores if available
      if (reportUpdate) {
        setScores({
          communicationScore: reportUpdate.communicationScore || scores.communicationScore,
          confidenceScore: reportUpdate.confidenceScore || scores.confidenceScore,
          technicalScore: reportUpdate.technicalScore || scores.technicalScore,
          grammarScore: reportUpdate.grammarScore || scores.grammarScore,
        });
      }
      
      // Add assistant message
      setMessages([...updatedMessages, { role: 'assistant', content: nextQuestion }]);
      setCaption(nextQuestion);
      setQuestionCount(prev => prev + 1);
      
      // Convert to speech
      try {
        const ttsResponse = await textToSpeech.mutateAsync({ text: nextQuestion });
        if (ttsResponse?.audioContent) {
          await playAudio(ttsResponse.audioContent);
          await startRecording();
        } else {
          await startRecording();
        }
      } catch (e) {
        await startRecording();
      }
      
      setIsProcessing(false);
    } catch (error) {
      console.error('Error processing recording:', error);
      toast.error('Failed to process your response');
      setCaption("");
      setIsProcessing(false);
    }
  };

  // Finish interview and generate report
  const finishInterview = async () => {
    if (!interviewId) return;
    
    setIsProcessing(true);
    setCaption("Generating your interview report...");
    
    try {
      await generateReport.mutateAsync(interviewId);
      toast.success("Interview completed!");
      navigate(`/interview-report?id=${interviewId}`);
    } catch (error) {
      console.error('Error finishing interview:', error);
      toast.error('Failed to generate report');
      setIsProcessing(false);
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  // Simple UI controls for STT provider and language
  const ProviderControls = () => (
    <div className="flex gap-3 items-center text-sm text-muted-foreground">
      <label className="flex items-center gap-2">
        <span>STT:</span>
        <select
          className="border rounded px-2 py-1 bg-background"
          value={sttProvider}
          onChange={(e) => setSttProvider(e.target.value as 'deepgram' | 'whisper')}
          disabled={isRecording || isAISpeaking || isProcessing}
        >
          <option value="deepgram">Deepgram</option>
          <option value="whisper">Whisper</option>
        </select>
      </label>
      <label className="flex items-center gap-2">
        <span>Lang:</span>
        <input
          className="border rounded px-2 py-1 w-16 bg-background"
          value={sttLanguage}
          onChange={(e) => setSttLanguage(e.target.value)}
          disabled={isRecording || isAISpeaking || isProcessing}
        />
      </label>
    </div>
  );

  const handleEndInterview = async () => {
    if (interviewId && questionCount > 1) {
      await finishInterview();
    } else {
      navigate("/dashboard");
    }
  };

  return (
    <DashboardLayout>
      <InterviewPanel
        isAISpeaking={isAISpeaking}
        isProcessing={isProcessing}
        isInitializing={isInitializing}
        isRecording={isRecording}
        caption={caption}
        scores={scores}
        questionCount={questionCount}
        maxQuestions={MAX_QUESTIONS}
        onToggleRecording={toggleRecording}
        onEndInterview={handleEndInterview}
      />
      <div className="max-w-5xl mx-auto px-6 mt-4">
        <ProviderControls />
      </div>
    </DashboardLayout>
  );
};

export default VoiceInterview;
