import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, Mic, MicOff, Users, Clock, Trophy, BookOpen, Zap, Volume2, BarChart3, FileText, Timer, ChevronRight, Star } from 'lucide-react';

const DebateAI2 = () => {
  // Core State Management
  const [gamePhase, setGamePhase] = useState('setup'); // setup, prep, debate, results
  const [debateConfig, setDebateConfig] = useState({
    motion: '',
    format: 'BP', // BP, AP, Policy, LD, PF
    userTeam: 'OG', // OG, OO, CG, CO
    userRole: '',
    difficulty: 'intermediate',
    prepTime: 900 // 15 minutes
  });

  // Speech Controller State
  const [speechController, setSpeechController] = useState({
    currentSpeaker: 0,
    currentPhase: 'prep',
    timeRemaining: 900,
    isActive: false,
    debateLog: []
  });

  // Debate Formats Configuration
  const DEBATE_FORMATS = {
    BP: {
      name: "British Parliamentary",
      teams: ['OG', 'OO', 'CG', 'CO'],
      speakers: [
        { role: "Prime Minister", team: "OG", time: 7, type: "constructive" },
        { role: "Leader of Opposition", team: "OO", time: 7, type: "constructive" },
        { role: "Deputy Prime Minister", team: "OG", time: 7, type: "constructive" },
        { role: "Deputy Leader of Opposition", team: "OO", time: 7, type: "constructive" },
        { role: "Member for Government", team: "CG", time: 7, type: "extension" },
        { role: "Member for Opposition", team: "CO", time: 7, type: "extension" },
        { role: "Government Whip", team: "CG", time: 7, type: "rebuttal" },
        { role: "Opposition Whip", team: "CO", time: 7, type: "rebuttal" }
      ]
    },
    AP: {
      name: "Asian Parliamentary",
      teams: ['Government', 'Opposition'],
      speakers: [
        { role: "Prime Minister", team: "Government", time: 7, type: "constructive" },
        { role: "Leader of Opposition", team: "Opposition", time: 7, type: "constructive" },
        { role: "Deputy Prime Minister", team: "Government", time: 7, type: "constructive" },
        { role: "Deputy Leader of Opposition", team: "Opposition", time: 7, type: "constructive" },
        { role: "Government Whip", team: "Government", time: 7, type: "rebuttal" },
        { role: "Opposition Whip", team: "Opposition", time: 7, type: "rebuttal" }
      ]
    }
  };

  // AI State
  const [aiData, setAiData] = useState({
    prepMaterials: [],
    topicKnowledge: [],
    isGenerating: false
  });

  // Scoring State
  const [scores, setScores] = useState({});
  const [judgeComments, setJudgeComments] = useState([]);

  // Speech Input State
  const [speechInput, setSpeechInput] = useState({
    mode: 'text', // text or voice
    isRecording: false,
    transcript: '',
    content: ''
  });

  // UI State
  const [activeSection, setActiveSection] = useState('debate');
  const [showPrepMaterials, setShowPrepMaterials] = useState(false);

  const timerRef = useRef(null);
  const recognitionRef = useRef(null);

  // API Functions
  const callAPI = async (endpoint, data) => {
    try {
      const response = await fetch(`http://localhost:5000/api/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data)
      });

      if (!response.ok) {
        throw new Error(`API call failed: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error('API Error:', error);
      throw error;
    }
  };

  // Initialize Speech Recognition
  useEffect(() => {
    if ('webkitSpeechRecognition' in window) {
      const recognition = new webkitSpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      
      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setSpeechInput(prev => ({ ...prev, transcript }));
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        setSpeechInput(prev => ({ ...prev, isRecording: false }));
      };

      recognitionRef.current = recognition;
    }
  }, []);

  // Timer Management
  useEffect(() => {
    if (speechController.isActive && speechController.timeRemaining > 0) {
      timerRef.current = setInterval(() => {
        setSpeechController(prev => {
          const newTime = prev.timeRemaining - 1;
          if (newTime <= 0) {
            handleTimeUp();
            return { ...prev, timeRemaining: 0, isActive: false };
          }
          return { ...prev, timeRemaining: newTime };
        });
      }, 1000);
    } else {
      clearInterval(timerRef.current);
    }

    return () => clearInterval(timerRef.current);
  }, [speechController.isActive, speechController.timeRemaining]);

  const generateTopicKnowledge = async (motion) => {
    setAiData(prev => ({ ...prev, isGenerating: true }));
    
    try {
      const response = await callAPI('topic-knowledge', { motion });
      setAiData(prev => ({ 
        ...prev, 
        topicKnowledge: [...prev.topicKnowledge, response.knowledge],
        isGenerating: false 
      }));
    } catch (error) {
      setAiData(prev => ({ ...prev, isGenerating: false }));
    }
  };

  const generateAIPrepMaterials = async () => {
    try {
      const response = await callAPI('prep-materials', {
        motion: debateConfig.motion,
        userTeam: debateConfig.userTeam,
        format: debateConfig.format
      });
      
      setAiData(prev => ({
        ...prev,
        prepMaterials: [...prev.prepMaterials, response.materials]
      }));
    } catch (error) {
      console.error('Prep material generation failed:', error);
    }
  };

  const generateAISpeech = async (speakerIndex) => {
    const format = DEBATE_FORMATS[debateConfig.format];
    const speaker = format.speakers[speakerIndex];
    const isUserTeam = speaker.team === debateConfig.userTeam;
    
    if (isUserTeam) return null; // Don't generate for user's team
    
    const teamSide = ['OG', 'CG', 'Government'].includes(speaker.team) ? 'Government' : 'Opposition';
    const debateHistory = speechController.debateLog.map(entry => 
      `${entry.speaker}: ${entry.content}`
    ).join('\n\n');

    try {
      const response = await callAPI('generate-speech', {
        motion: debateConfig.motion,
        speakerRole: speaker.role,
        speechType: speaker.type,
        teamSide,
        format: format.name,
        debateHistory,
        difficulty: debateConfig.difficulty
      });
      
      // Add to debate log
      setSpeechController(prev => ({
        ...prev,
        debateLog: [...prev.debateLog, {
          speaker: speaker.role,
          team: speaker.team,
          content: response.speech,
          type: speaker.type,
          timestamp: Date.now()
        }]
      }));

      return response.speech;
    } catch (error) {
      console.error('AI speech generation failed:', error);
      return "I apologize, but I'm having technical difficulties generating my speech.";
    }
  };

  const judgeLastSpeech = async () => {
    const lastSpeech = speechController.debateLog[speechController.debateLog.length - 1];
    if (!lastSpeech) return;

    try {
      const scoreData = await callAPI('judge-speech', {
        speaker: lastSpeech.speaker,
        speechType: lastSpeech.type,
        content: lastSpeech.content
      });
      
      setScores(prev => ({
        ...prev,
        [lastSpeech.speaker]: scoreData
      }));

      setJudgeComments(prev => [...prev, {
        speaker: lastSpeech.speaker,
        comments: scoreData.comments
      }]);
    } catch (error) {
      console.error('Judging failed:', error);
    }
  };

  // Event Handlers
  const handleSetupComplete = async () => {
    if (!debateConfig.motion.trim()) return;
    
    setGamePhase('prep');
    setSpeechController(prev => ({
      ...prev,
      currentPhase: 'prep',
      timeRemaining: debateConfig.prepTime,
      isActive: true
    }));

    // Generate initial knowledge and prep materials
    await generateTopicKnowledge(debateConfig.motion);
    await generateAIPrepMaterials();
  };

  const handlePrepComplete = () => {
    setGamePhase('debate');
    setSpeechController(prev => ({
      ...prev,
      currentPhase: 'debate',
      currentSpeaker: 0,
      timeRemaining: DEBATE_FORMATS[debateConfig.format].speakers[0].time * 60,
      isActive: false
    }));

    // Check if AI speaks first
    const firstSpeaker = DEBATE_FORMATS[debateConfig.format].speakers[0];
    if (firstSpeaker.team !== debateConfig.userTeam) {
      handleAISpeech(0);
    }
  };

  const handleTimeUp = () => {
    if (speechController.currentPhase === 'prep') {
      handlePrepComplete();
    } else {
      // Move to next speaker
      handleNextSpeaker();
    }
  };

  const startUserSpeech = () => {
    setSpeechController(prev => ({
      ...prev,
      isActive: true
    }));

    if (speechInput.mode === 'voice') {
      startRecording();
    }
  };

  const handleNextSpeaker = async () => {
    const format = DEBATE_FORMATS[debateConfig.format];
    const nextSpeakerIndex = speechController.currentSpeaker + 1;

    if (nextSpeakerIndex >= format.speakers.length) {
      // Debate finished
      setGamePhase('results');
      await generateFinalRFD();
      return;
    }

    const nextSpeaker = format.speakers[nextSpeakerIndex];
    setSpeechController(prev => ({
      ...prev,
      currentSpeaker: nextSpeakerIndex,
      timeRemaining: nextSpeaker.time * 60,
      isActive: false
    }));

    // Judge the previous speech
    await judgeLastSpeech();

    // If next speaker is AI, generate their speech
    if (nextSpeaker.team !== debateConfig.userTeam) {
      setTimeout(() => handleAISpeech(nextSpeakerIndex), 1000);
    }
  };

  const handleAISpeech = async (speakerIndex) => {
    const format = DEBATE_FORMATS[debateConfig.format];
    const speaker = format.speakers[speakerIndex];
    
    setSpeechController(prev => ({ ...prev, isActive: true }));
    
    const speech = await generateAISpeech(speakerIndex);
    
    // Simulate speech delivery with timer
    setTimeout(() => {
      setSpeechController(prev => ({ ...prev, isActive: false }));
      handleNextSpeaker();
    }, 3000); // Shortened for demo
  };

  const submitUserSpeech = () => {
    const content = speechInput.mode === 'voice' ? speechInput.transcript : speechInput.content;
    if (!content.trim()) return;

    const format = DEBATE_FORMATS[debateConfig.format];
    const currentSpeakerData = format.speakers[speechController.currentSpeaker];

    // Add to debate log
    setSpeechController(prev => ({
      ...prev,
      debateLog: [...prev.debateLog, {
        speaker: currentSpeakerData.role,
        team: currentSpeakerData.team,
        content: content,
        type: currentSpeakerData.type,
        timestamp: Date.now()
      }],
      isActive: false
    }));

    // Clear input
    setSpeechInput(prev => ({ ...prev, content: '', transcript: '' }));
    
    // Stop recording if active
    if (speechInput.isRecording) {
      stopRecording();
    }

    // Move to next speaker
    handleNextSpeaker();
  };

  const startRecording = () => {
    if (recognitionRef.current) {
      setSpeechInput(prev => ({ ...prev, isRecording: true, transcript: '' }));
      recognitionRef.current.start();
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      setSpeechInput(prev => ({ ...prev, isRecording: false }));
    }
  };

  const generateFinalRFD = async () => {
    const allSpeeches = speechController.debateLog.map(speech => 
      `${speech.speaker} (${speech.team}): ${speech.content}`
    ).join('\n\n---\n\n');

    try {
      const response = await callAPI('final-rfd', {
        motion: debateConfig.motion,
        format: DEBATE_FORMATS[debateConfig.format].name,
        allSpeeches
      });
      
      setJudgeComments(prev => [...prev, {
        speaker: 'Final RFD',
        comments: response.rfd
      }]);
    } catch (error) {
      console.error('RFD generation failed:', error);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getCurrentSpeaker = () => {
    if (gamePhase !== 'debate') return null;
    return DEBATE_FORMATS[debateConfig.format].speakers[speechController.currentSpeaker];
  };

  const isUserTurn = () => {
    const currentSpeaker = getCurrentSpeaker();
    return currentSpeaker && currentSpeaker.team === debateConfig.userTeam;
  };

  const getTeamColor = (team) => {
    const govTeams = ['OG', 'CG', 'Government'];
    return govTeams.includes(team) ? 'text-blue-400' : 'text-red-400';
  };

  const getTeamBg = (team) => {
    const govTeams = ['OG', 'CG', 'Government'];
    return govTeams.includes(team) ? 'bg-blue-500/20' : 'bg-red-500/20';
  };

  // Setup Phase UI
  if (gamePhase === 'setup') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-6">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-6xl font-bold mb-4 bg-gradient-to-r from-blue-400 via-purple-500 to-red-400 bg-clip-text text-transparent">
              Discourse AI 2.0
            </h1>
            <p className="text-xl text-gray-300">Advanced Parliamentary Debate Platform</p>
          </div>

          <div className="grid md:grid-cols-2 gap-8 mb-8" />
            <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl p-6 border border-slate-600">
              <h3 className="text-2xl font-bold mb-4 flex items-center">
                <FileText className="mr-3 text-blue-400" />
                Debate Configuration
              </h3>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Motion</label>
                  <input
                    type="text"
                    value={debateConfig.motion}
                    onChange={(e) => setDebateConfig(prev => ({ ...prev, motion: e.target.value }))}
                    placeholder="Enter the debate motion..."
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg p-3 text-white"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Format</label>
                  <select
                    value={debateConfig.format}
                    onChange={(e) => setDebateConfig(prev => ({ ...prev, format: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg p-3 text-white"
                  >
                    <option value="BP">British Parliamentary</option>
                    <option value="AP">Asian Parliamentary</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Your Team</label>
                  <select
                    value={debateConfig.userTeam}
                    onChange={(e) => setDebateConfig(prev => ({ ...prev, userTeam: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg p-3 text-white"
                  >
                    {DEBATE_FORMATS[debateConfig.format].teams.map(team => (
                      <option key={team} value={team}>{team}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Difficulty</label>
                  <select
                    value={debateConfig.difficulty}
                    onChange={(e) => setDebateConfig(prev => ({ ...prev, difficulty: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg p-3 text-white"
                  >
                    <option value="novice">Novice</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                    <option value="worlds">World Championship</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Prep Time (minutes)</label>
                  <select
                    value={debateConfig.prepTime / 60}
                    onChange={(e) => setDebateConfig(prev => ({ ...prev, prepTime: e.target.value * 60 }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg p-3 text-white"
                  >
                    <option value="5">5 minutes</option>
                    <option value="10">10 minutes</option>
                    <option value="15">15 minutes</option>
                    <option value="20">20 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl p-6 border border-slate-600" />
              <h3 className="text-2xl font-bold mb-4 flex items-center">
                <Users className="mr-3 text-green-400" />
                Debate Preview
              </h3>
              
              <div className="space-y-4" />
                <div className="text-sm text-gray-300">
                  <p><strong>Format:</strong> {DEBATE_FORMATS[debateConfig.format].name}</p>
                  <p><strong>Your Team:</strong> {debateConfig.userTeam}</p>
                  <p><strong>Speaking Order:</strong></p>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto" />
                  {DEBATE_FORMATS[debateConfig.format].speakers.map((speaker, index) => (
                    <div
                      key={index}
                      className={`p-3 rounded-lg border ${
                        speaker.team === debateConfig.userTeam
                          ? 'bg-green-500/20 border-green-500 text-green-300'
                          : 'bg-slate-700 border-slate-600 text-gray-300'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-medium">{speaker.role}</span>
                        <span className="text-sm">{speaker.time}min</span>
                      </div>
                      <div className="text-xs opacity-75">
                        {speaker.team} • {speaker.type}
                      </div>
                    </div>