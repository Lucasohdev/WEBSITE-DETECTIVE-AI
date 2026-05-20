import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Trophy,
  Play,
  RefreshCw,
  Settings,
  Share2,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  HelpCircle,
  Send,
  Hourglass,
  AlertCircle,
  Eye,
  Plus,
  Trash2,
  Globe,
  Calendar,
  Layers,
  ChevronRight,
  X,
  Github,
  Award,
  BarChart2,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX
} from "lucide-react";
import confetti from "canvas-confetti";
import {
  isSoundMuted,
  setSoundMuted as setSoundMutedUtil,
  playSoundStartGame,
  playSoundAskQuestion,
  playSoundSubmitGuess,
  playSoundWin,
  playSoundLose,
  playSoundToast
} from "./utils/audio";
import {
  Website,
  GameDifficulty,
  GameSettings,
  QuestionHistoryItem,
  GameState,
  LeaderboardEntry,
  DEFAULT_PRESET_QUESTIONS,
  WEBSITES_DATABASE
} from "./types";

function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
}

export default function App() {
  // Game Setup & Customization states
  const [maxQuestions, setMaxQuestions] = useState<number>(15);
  const [difficulty, setDifficulty] = useState<GameDifficulty>("any");
  const [presetQuestions, setPresetQuestions] = useState<string[]>(() => {
    const saved = localStorage.getItem("ai_guesser_presets");
    return saved ? JSON.parse(saved) : DEFAULT_PRESET_QUESTIONS;
  });

  // Active Game states
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [websitesPool, setWebsitesPool] = useState<Website[]>([]);
  const [guessInput, setGuessInput] = useState<string>("");
  const [currentQuestionInput, setCurrentQuestionInput] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState<Website[]>([]);
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const [activeGameKey, setActiveGameKey] = useState<number>(0); // key helper
  const [forfeitConfirm, setForfeitConfirm] = useState<boolean>(false);

  // Player metadata
  const [playerName, setPlayerName] = useState<string>(() => {
    return localStorage.getItem("ai_guesser_playerName") || "Explorer";
  });

  // Overlay / Modal views
  const [showPresetsManager, setShowPresetsManager] = useState<boolean>(false);
  const [importExportModal, setImportExportModal] = useState<boolean>(false);
  const [newPresetText, setNewPresetText] = useState<string>("");
  const [serverLeaderboard, setServerLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [localLeaderboard, setLocalLeaderboard] = useState<LeaderboardEntry[]>(() => {
    const saved = localStorage.getItem("ai_guesser_local_leaderboard");
    return saved ? JSON.parse(saved) : [];
  });

  // Toast notifications
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "info" | "error" } | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(isSoundMuted());

  // References
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const historyEndRef = useRef<HTMLDivElement>(null);

  // Trigger Toast Helper
  const showToast = (text: string, type: "success" | "info" | "error" = "success") => {
    setToastMessage({ text, type });
    playSoundToast();
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleToggleSound = () => {
    const nextVal = !soundMuted;
    setSoundMuted(nextVal);
    setSoundMutedUtil(nextVal);
    if (!nextVal) {
      setTimeout(() => playSoundToast(), 50);
    }
  };

  // 1. Initial Data Fetching
  useEffect(() => {
    // Fetch website pool
    fetch("/api/game/websites")
      .then((res) => res.json())
      .then((data) => {
        if (data.websites) {
          setWebsitesPool(data.websites);
        }
      })
      .catch((err) => {
        console.error("Failed to load websites list:", err);
        showToast("Websites list could not be loaded.", "error");
      });

    // Fetch Leaderboard
    fetchLeaderboard();
  }, []);

  const fetchLeaderboard = () => {
    fetch("/api/leaderboard")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setServerLeaderboard(data);
        }
      })
      .catch((err) => console.error("Failed to fetch server leaderboard", err));
  };

  // Save changes to localStorage on change
  useEffect(() => {
    localStorage.setItem("ai_guesser_presets", JSON.stringify(presetQuestions));
  }, [presetQuestions]);

  useEffect(() => {
    localStorage.setItem("ai_guesser_playerName", playerName);
  }, [playerName]);

  useEffect(() => {
    localStorage.setItem("ai_guesser_local_leaderboard", JSON.stringify(localLeaderboard));
  }, [localLeaderboard]);

  // Click outside autocomplete suggestions handler
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Timer counter
  useEffect(() => {
    if (!activeGame || activeGame.status !== "playing") return;

    setElapsedSeconds(0);
    const start = new Date(activeGame.timeStarted).getTime();
    const interval = setInterval(() => {
      const now = Date.now();
      setElapsedSeconds(Math.floor((now - start) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, [activeGame?.gameId, activeGame?.status, activeGameKey]);

  // Scroll chat to bottom when answers arrive
  useEffect(() => {
    if (activeGame?.questionHistory && historyEndRef.current) {
      historyEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeGame?.questionHistory, isGenerating]);

  // Guess autocomplete updates
  useEffect(() => {
    if (!guessInput.trim()) {
      setAutocompleteSuggestions([]);
      return;
    }
    const cleanQuery = guessInput.trim().toLowerCase();
    const filtered = websitesPool.filter(
      (w) =>
        w.name.toLowerCase().includes(cleanQuery) ||
        w.url.toLowerCase().includes(cleanQuery) ||
        w.category.toLowerCase().includes(cleanQuery) ||
        w.tags.some((t) => t.toLowerCase().includes(cleanQuery))
    );
    setAutocompleteSuggestions(filtered.slice(0, 5));
  }, [guessInput, websitesPool]);

  // 2. Play Actions
  const handleStartGame = async () => {
    try {
      setIsGenerating(true);
      const response = await fetch("/api/game/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxQuestions,
          difficulty
        })
      });

      if (!response.ok) {
        throw new Error("Could not start game session.");
      }

      const data: GameState = await response.json();
      setActiveGame(data);
      setForfeitConfirm(false);
      setGuessInput("");
      setCurrentQuestionInput("");
      setElapsedSeconds(0);
      setActiveGameKey((prev) => prev + 1);
      showToast("Game started! Ask template questions or type your custom clues.", "success");
      playSoundStartGame();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAskQuestion = async (qText: string, isPreset: boolean = false) => {
    if (!activeGame || isGenerating) return;
    if (activeGame.status !== "playing") {
      showToast("Game is already finished.", "info");
      return;
    }
    if (!qText.trim()) {
      showToast("Please enter a question or click a preset.", "error");
      return;
    }

    setForfeitConfirm(false);
    try {
      setIsGenerating(true);
      playSoundAskQuestion();
      const response = await fetch("/api/game/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: activeGame.gameId,
          question: qText.trim(),
          type: isPreset ? "preset" : "custom"
        })
      });

      if (!response.ok) {
        throw new Error("Gemini API was unable to process your question.");
      }

      const updatedGame: GameState = await response.json();
      setActiveGame(updatedGame);
      setCurrentQuestionInput("");

      // Trigger standard audio/effects or micro toasts based on answer
      const lastAnswer = updatedGame.questionHistory[updatedGame.questionHistory.length - 1];
      if (lastAnswer) {
        if (lastAnswer.answerType === "Yes") {
          showToast(`Answer: Yes! 👍`);
        } else if (lastAnswer.answerType === "No") {
          showToast(`Answer: No. 👎`, "info");
        } else {
          showToast(`Answer: ${lastAnswer.answerType}`);
        }
      }

      // Check if limit reached
      if (updatedGame.status === "lost") {
        showToast("Out of questions! Reached the max allowed limits.", "error");
        handlePersistLeaderboard(updatedGame);
        playSoundLose();
      }
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGuessSubmit = async (gText: string) => {
    if (!activeGame || isGenerating) return;
    if (!gText.trim()) {
      showToast("Type a website name or URL to make your guess.", "error");
      return;
    }

    setForfeitConfirm(false);
    try {
      setIsGenerating(true);
      playSoundSubmitGuess();
      const response = await fetch("/api/game/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: activeGame.gameId,
          guessText: gText.trim()
        })
      });

      if (!response.ok) {
        throw new Error("Unable to submit guess.");
      }

      const updatedGame: GameState = await response.json();
      setActiveGame(updatedGame);
      setGuessInput("");
      setShowSuggestions(false);

      if (updatedGame.status === "won") {
        showToast("🎉 INCREDIBLE! You guessed the website correctly!", "success");
        handlePersistLeaderboard(updatedGame);
        playSoundWin();
        // Fire spectacular multi-stage confetti
        confetti({
          particleCount: 150,
          spread: 80,
          origin: { y: 0.6 }
        });
        setTimeout(() => {
          confetti({
            particleCount: 80,
            angle: 60,
            spread: 60,
            origin: { x: 0, y: 0.6 }
          });
        }, 220);
        setTimeout(() => {
          confetti({
            particleCount: 80,
            angle: 120,
            spread: 60,
            origin: { x: 1, y: 0.6 }
          });
        }, 380);
      } else if (updatedGame.status === "lost") {
        showToast("Incorrect guess and out of questions. Game Over!", "error");
        handlePersistLeaderboard(updatedGame);
        playSoundLose();
      } else {
        showToast("❌ Incorrect Guess. Try asking more clues or refine your search!", "error");
      }
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleForfeit = async () => {
    if (!activeGame || activeGame.status !== "playing") return;
    if (!forfeitConfirm) {
      setForfeitConfirm(true);
      showToast("Click again on 'Give Up' to confirm revealing the secret!", "info");
      return;
    }

    try {
      setIsGenerating(true);
      const response = await fetch("/api/game/forfeit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: activeGame.gameId })
      });

      if (!response.ok) {
        throw new Error("Failed to process forfeit on server.");
      }

      const data: GameState = await response.json();
      setActiveGame(data);
      setForfeitConfirm(false);
      showToast("Website revealed! Better luck next round.", "info");
      playSoundLose();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setIsGenerating(false);
    }
  };

  // 3. Save score locally and sync to server
  const handlePersistLeaderboard = (game: GameState) => {
    if (!game.revealedWebsite) return;

    const newEntry: LeaderboardEntry = {
      id: generateId(),
      playerName: playerName.trim() || "Explorer",
      websiteName: game.revealedWebsite.name,
      difficulty: game.difficulty,
      questionsAsked: game.questionsAsked,
      maxQuestions: game.maxQuestions,
      timeSeconds: elapsedSeconds || 1,
      date: new Date().toLocaleDateString(),
      outcome: game.status as "won" | "lost"
    };

    // Save locally
    const updatedLocal = [newEntry, ...localLeaderboard].slice(0, 50);
    setLocalLeaderboard(updatedLocal);

    // Sync with server leaderboard
    fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newEntry)
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setServerLeaderboard(data);
        }
      })
      .catch((err) => console.error("Error syncing score with server", err));
  };

  // 4. Preset Manager Actions
  const handleAddPreset = () => {
    if (!newPresetText.trim()) return;
    if (presetQuestions.includes(newPresetText.trim())) {
      showToast("Question template already exists.", "info");
      return;
    }
    setPresetQuestions([...presetQuestions, newPresetText.trim()]);
    setNewPresetText("");
    showToast("Template question added successfully!", "success");
  };

  const handleDeletePreset = (index: number) => {
    const updated = presetQuestions.filter((_, i) => i !== index);
    setPresetQuestions(updated);
    showToast("Preset question removed.", "info");
  };

  const handleResetPresets = () => {
    setPresetQuestions(DEFAULT_PRESET_QUESTIONS);
    showToast("Reset templates to factory defaults.", "success");
  };

  // 5. Sharing Formatting
  const getShareText = () => {
    if (!activeGame || !activeGame.revealedWebsite) return "";
    const isWon = activeGame.status === "won";
    const trophyStr = isWon ? "🏆 WIN!" : "💀 REVEALED";
    const emojiMap = activeGame.questionHistory.map((item) => {
      if (item.question.startsWith("GUESS:")) return "🔍";
      switch (item.answerType) {
        case "Yes": return "🟩";
        case "No": return "🟥";
        case "Mostly": return "🟨";
        case "Partially": return "🟪";
        default: return "⬜";
      }
    }).join("");

    const durationStr = formatDuration(elapsedSeconds);

    return `🧩 AI Website Guesser ${isWon ? 'Passed' : 'Missed'}!
🌐 Website: ${isWon ? activeGame.revealedWebsite.name : "???"} (${activeGame.revealedWebsite.category})
🎯 Mode: ${activeGame.revealedWebsite.difficulty.toUpperCase()}
🙋 Questions Asked: ${activeGame.questionsAsked}/${activeGame.maxQuestions}
⏱️ Time Taken: ${durationStr}
📊 History Blocks: ${emojiMap || "None"}
${trophyStr} play now at: ${window.location.href}`;
  };

  const handleCopyClipboard = () => {
    const text = getShareText();
    navigator.clipboard.writeText(text);
    showToast("Shareable Wordle-style text copied to clipboard!", "success");
  };

  const formatDuration = (sec: number) => {
    const min = Math.floor(sec / 60);
    const remaining = sec % 60;
    return `${min}:${remaining < 10 ? "0" : ""}${remaining}`;
  };

  // Simple stats summary of previous plays
  const getPlayerStats = () => {
    const totalPlayed = localLeaderboard.length;
    const wins = localLeaderboard.filter((e) => e.outcome === "won").length;
    const winRate = totalPlayed > 0 ? Math.round((wins / totalPlayed) * 100) : 0;
    const bestQuestionsSolved = localLeaderboard
      .filter((e) => e.outcome === "won")
      .map((e) => e.questionsAsked);
    const minQuestions = bestQuestionsSolved.length > 0 ? Math.min(...bestQuestionsSolved) : "N/A";

    return { totalPlayed, winRate, minQuestions };
  };

  const stats = getPlayerStats();

  return (
    <div className="min-h-screen bg-[#6366F1] text-white font-sans flex flex-col selection:bg-yellow-400 selection:text-black">
      
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-6 right-6 z-50 p-4 rounded-xl shadow-2xl border-4 border-black flex items-center gap-3 backdrop-blur-md max-w-sm ${
              toastMessage.type === "success"
                ? "bg-yellow-400 text-black shadow-[4px_4px_0px_0px_#000]"
                : toastMessage.type === "error"
                ? "bg-red-500 text-white shadow-[4px_4px_0px_0px_#000]"
                : "bg-indigo-600 text-white shadow-[4px_4px_0px_0px_#000]"
            }`}
          >
            <div className="p-1 rounded-lg bg-black/10">
              {toastMessage.type === "success" && <Sparkles className="w-5 h-5 text-black animate-pulse" />}
              {toastMessage.type === "error" && <AlertCircle className="w-5 h-5 text-white animate-bounce" />}
              {toastMessage.type === "info" && <HelpCircle className="w-5 h-5 text-white" />}
            </div>
            <p className="text-sm font-black pr-2">{toastMessage.text}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header Bar */}
      <header className="flex flex-col sm:flex-row justify-between items-center px-6 py-4 max-w-7xl w-full mx-auto gap-4 mt-2">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-yellow-400 rounded-2xl flex items-center justify-center shadow-[4px_4px_0px_0px_#000] border-2 border-black">
            <span className="text-2xl text-black font-black">?</span>
          </div>
          <div>
            <h1 className="text-3xl font-black tracking-tighter uppercase text-white">
              WEBSITE DETECTIVE <span className="text-yellow-400">AI</span>
            </h1>
            <p className="text-xs text-yellow-300 font-mono">The Ultimate Machine Deduction game</p>
          </div>
        </div>

        <div className="flex gap-3 items-center">
          <button
            type="button"
            onClick={handleToggleSound}
            className={`p-2.5 rounded-full border-2 border-black shadow-[2px_2px_0px_0px_#000] cursor-pointer transition-all hover:bg-yellow-300 flex items-center justify-center ${
              soundMuted ? "bg-red-500 text-white" : "bg-white text-black"
            }`}
            title={soundMuted ? "Unmute Sounds" : "Mute Sounds"}
          >
            {soundMuted ? <VolumeX className="w-4.5 h-4.5" /> : <Volume2 className="w-4.5 h-4.5" />}
          </button>

          {activeGame ? (
            <div className="bg-white/20 backdrop-blur-md px-4 py-2 rounded-full border border-white/30 text-xs sm:text-sm font-bold text-white">
              Current Site: <span className="text-yellow-300 italic">#{activeGame.questionsAsked + 1} / {activeGame.maxQuestions} Qs</span>
            </div>
          ) : (
            <div className="bg-white/20 backdrop-blur-md px-4 py-2 rounded-full border border-white/30 text-xs sm:text-sm font-bold text-white">
              Database Status: <span className="text-yellow-300 italic">{websitesPool.length || "40+"} Loaded</span>
            </div>
          )}
          <button
            onClick={() => {
              if (activeGame) {
                if (confirm("Are you sure you want to end this game and start over?")) {
                  setActiveGame(null);
                }
              } else {
                handleStartGame();
              }
            }}
            className="bg-white text-indigo-600 px-6 py-2 rounded-full font-black hover:bg-yellow-400 hover:text-black transition-colors shadow-lg active:scale-95 cursor-pointer text-sm"
          >
            {activeGame ? "NEW GAME" : "PLAY NOW"}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col justify-start">
        {!activeGame ? (
          /* ======================================================= */
          /*                       LOBBY SETUP                       */
          /* ======================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Left Box: Hero Setup Panel */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              
              <div id="setup-welcome" className="bg-indigo-900/45 border border-white/20 rounded-[40px] p-6 sm:p-8 relative overflow-hidden shadow-2xl">
                <div className="absolute top-0 right-0 w-64 h-64 bg-yellow-400/10 rounded-full blur-3xl pointer-events-none"></div>
                <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-yellow-400/5 rounded-full blur-2xl pointer-events-none"></div>

                <div className="relative">
                  <div className="inline-flex py-1 px-3 rounded-full bg-yellow-400/20 border border-yellow-400/30 text-xs text-yellow-300 font-bold mb-4">
                    🎯 Solve in Fewer Questions
                  </div>
                  <h2 className="text-3xl font-black font-display text-white tracking-tight mb-3">
                    Where on the Web is the AI?
                  </h2>
                  <p className="text-indigo-200 text-sm sm:text-base font-medium leading-relaxed mb-6">
                    The bot has crawled onto a random famous website (like Wikipedia, Netflix, or Duolingo). Your job is to interrogate the AI with strategic questions to pinpoint their exact location under the configured query limit.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-white/10 pt-6">
                    <div className="flex gap-3 items-start">
                      <div className="p-2 rounded-xl bg-indigo-600 border border-white/10 text-white mt-0.5">
                        <Globe className="w-4 h-4 text-yellow-400" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-white uppercase tracking-widest mb-1 font-display">Target Base</h4>
                        <p className="text-xs text-indigo-250 font-semibold leading-relaxed">Famous encyclopedias, marketplaces, developer hosts, and subforums.</p>
                      </div>
                    </div>

                    <div className="flex gap-3 items-start">
                      <div className="p-2 rounded-xl bg-indigo-600 border border-white/10 text-white mt-0.5">
                        <Award className="w-4 h-4 text-yellow-400" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-white uppercase tracking-widest mb-1 font-display">Global Ranks</h4>
                        <p className="text-xs text-indigo-250 font-semibold leading-relaxed">Local stat tracking, copy-clipboard sharing layout, and viral scoreboard entry.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lobby Configuration Box */}
              <div id="game-lobby-config" className="bg-indigo-900/45 border-2 border-black rounded-[40px] p-6 sm:p-8 shadow-[8px_8px_0px_0px_#000] relative overflow-hidden">
                <h3 className="text-xl font-black text-white mb-6 uppercase flex items-center gap-2">
                  <Settings className="w-5 h-5 text-yellow-400" />
                  Configure Game Settings
                </h3>

                <div className="flex flex-col gap-6">
                  {/* Name field */}
                  <div>
                    <label className="block text-xs font-black text-yellow-300 uppercase tracking-widest mb-2 font-mono">Player Alias</label>
                    <input
                      type="text"
                      id="lobby-player-name"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value.slice(0, 15))}
                      placeholder="Enter explorer alias..."
                      className="w-full bg-white border-2 border-black rounded-xl px-4 py-3 text-black font-bold text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 transition-all font-mono placeholder:text-gray-400"
                    />
                  </div>

                  {/* Difficulty selector */}
                  <div>
                    <label className="block text-xs font-black text-yellow-300 uppercase tracking-widest mb-2 font-mono">Web pool Difficulty</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(["any", "easy", "medium", "hard"] as GameDifficulty[]).map((diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => setDifficulty(diff)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-black border-2 uppercase transition-all ${
                            difficulty === diff
                              ? "bg-yellow-400 text-black border-black shadow-[2px_2px_0px_0px_#000] active:scale-95"
                              : "bg-indigo-950 border-black text-indigo-200 hover:bg-indigo-800"
                          }`}
                        >
                          {diff === "any" ? "All (40+)" : diff}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Slider to select max questions */}
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-xs font-black text-yellow-300 uppercase tracking-widest font-mono">
                        Question limit
                      </label>
                      <span className="text-xs font-black font-mono text-black bg-yellow-400 px-2.5 py-1 rounded-md border-2 border-black shadow-[2px_2px_0px_0px_#000]">
                        {maxQuestions} queries
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={25}
                      step={1}
                      value={maxQuestions}
                      onChange={(e) => setMaxQuestions(Number(e.target.value))}
                      className="w-full accent-yellow-400 bg-indigo-950 h-2 rounded-lg cursor-pointer border border-black"
                    />
                    <div className="flex justify-between text-[10px] text-indigo-300 font-bold font-mono mt-1">
                      <span>5 queries (Challenging)</span>
                      <span>15 (Balanced)</span>
                      <span>25 (Generous)</span>
                    </div>
                  </div>

                  {/* Edit Preset Templates Toggle */}
                  <div className="flex items-center justify-between pt-4 border-t border-indigo-850">
                    <div className="flex flex-col">
                      <span className="text-xs font-black text-white">Preset templates</span>
                      <span className="text-[11px] text-yellow-300 font-mono font-bold">{presetQuestions.length} standard query blocks</span>
                    </div>
                    <button
                      type="button"
                      id="lobby-customise-presets-btn"
                      onClick={() => setShowPresetsManager(true)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-950 hover:bg-indigo-900 border-2 border-black text-xs font-bold text-white flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-yellow-400" />
                      Manage Presets
                    </button>
                  </div>

                  {/* Play Action */}
                  <button
                    type="button"
                    onClick={handleStartGame}
                    disabled={isGenerating}
                    id="lobby-start-game-btn"
                    className="w-full py-4 text-sm font-black tracking-widest uppercase bg-yellow-400 text-black rounded-2xl flex items-center justify-center gap-2 border-2 border-black shadow-[4px_4px_0px_0px_#000] hover:bg-yellow-300 active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all disabled:opacity-50 disabled:cursor-not-allowed mt-2 cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-black" />
                        Initializing Agent...
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current text-black" />
                        Interrogate Bot
                      </>
                    )}
                  </button>
                </div>
              </div>

            </div>

            {/* Right Box: Leaderboard & Personal Track */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              
              {/* Personal Score Stats Summary */}
              <div id="stats-summary" className="bg-indigo-900/40 border-2 border-black rounded-[30px] p-6 shadow-[4px_4px_0px_0px_#000]">
                <h4 className="text-xs font-black uppercase tracking-widest text-yellow-300 font-mono mb-4 flex items-center gap-2">
                  <BarChart2 className="w-4 h-4 text-yellow-300" />
                  Your Career Statistics
                </h4>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white p-3.5 rounded-2xl border-2 border-black shadow-[2px_2px_0px_0px_#000]">
                    <span className="block text-gray-700 text-[10px] uppercase font-mono font-black tracking-widest mb-1">Played</span>
                    <span className="text-xl font-black text-black font-display">{stats.totalPlayed}</span>
                  </div>
                  <div className="bg-white p-3.5 rounded-2xl border-2 border-black shadow-[2px_2px_0px_0px_#000]">
                    <span className="block text-gray-700 text-[10px] uppercase font-mono font-black tracking-widest mb-1">Win Rate</span>
                    <span className="text-xl font-black text-green-600 font-display">{stats.winRate}%</span>
                  </div>
                  <div className="bg-white p-3.5 rounded-2xl border-2 border-black shadow-[2px_2px_0px_0px_#000]">
                    <span className="block text-gray-700 text-[10px] uppercase font-mono font-black tracking-widest mb-1">Best Solve</span>
                    <span className="text-xl font-black text-indigo-650 font-display">{stats.minQuestions}</span>
                  </div>
                </div>
              </div>

              {/* High Score Leaderboard Panel */}
              <div id="leaderboard-panel" className="bg-indigo-900/45 border-2 border-black rounded-[40px] p-6 shadow-[8px_8px_0px_0px_#000]">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-black text-white flex items-center gap-2 uppercase tracking-widest">
                    <Trophy className="w-4 h-4 text-yellow-400" />
                    Top Explorers Leaderboard
                  </h3>
                  <button
                    type="button"
                    onClick={fetchLeaderboard}
                    className="p-1.5 bg-indigo-950 border border-black hover:bg-indigo-900 rounded-lg text-yellow-400 transition-all font-bold shadow-[1px_1px_0px_0px_#000] cursor-pointer"
                    title="Refresh board"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                  {serverLeaderboard.length === 0 && localLeaderboard.length === 0 ? (
                    <div className="text-center py-12 text-indigo-200">
                      <Trophy className="w-8 h-8 mx-auto mb-2 opacity-50 text-yellow-400" />
                      <p className="text-xs font-mono font-bold">No record entries logged yet.</p>
                      <p className="text-[11px] text-indigo-300 mt-1">Winning solving times populate here!</p>
                    </div>
                  ) : (
                    // Displaying server leaderboard combined with any fresh local items
                    (serverLeaderboard.length > 0 ? serverLeaderboard : localLeaderboard)
                      .slice(0, 10)
                      .map((entry, idx) => {
                        const isWon = entry.outcome === "won";
                        return (
                          <div
                            key={entry.id || idx}
                            className={`flex justify-between items-center px-4 py-3 rounded-2xl border-2 border-black transition-all shadow-[2px_2px_0px_0px_#000] ${
                              idx === 0
                                ? "bg-yellow-450 text-black font-semibold"
                                : idx === 1
                                ? "bg-white text-black"
                                : idx === 2
                                ? "bg-indigo-100 text-black"
                                : "bg-white text-black"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              {/* Ranks badge */}
                              <div className={`w-6 h-6 text-xs font-mono rounded-lg flex items-center justify-center font-black border border-black ${
                                idx === 0 
                                  ? "bg-black text-yellow-400" 
                                  : "bg-indigo-950 text-white"
                              }`}>
                                {idx + 1}
                              </div>
                              <div className="flex flex-col">
                                <span className="text-xs font-black">{entry.playerName}</span>
                                <span className="text-[10px] text-gray-700 font-mono font-bold">
                                  Solved: <span className="text-indigo-650">{isWon ? entry.websiteName : "Unrevealed"}</span>
                                </span>
                              </div>
                            </div>

                            <div className="text-right flex flex-col justify-center">
                              <span className="text-xs font-black font-mono">
                                {entry.questionsAsked}/{entry.maxQuestions} Qs
                              </span>
                              <span className="text-[10px] font-mono text-gray-600 font-bold">
                                elapsed: {formatDuration(entry.timeSeconds)}
                              </span>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              </div>

            </div>

          </div>
        ) : (
          /* ======================================================= */
          /*                    ACTIVE GAME PLAY                     */
          /* ======================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Left Side: Game Dashboard & Question Interface */}
            <div className="lg:col-span-8 flex flex-col gap-6">
              
              {/* Scoreboard Bar with animated details */}
              <div id="game-live-scoreboard" className="bg-indigo-900/40 border-2 border-black rounded-[30px] p-6 shadow-[4px_4px_0px_0px_#000]">
                <div className="flex flex-wrap justify-between items-center gap-4">
                  {/* Mode Metadata info */}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono uppercase tracking-widest text-black bg-yellow-400 px-2.5 py-1 rounded-md border-2 border-black font-black shadow-[2px_2px_0px_0px_#000]">
                        {activeGame.secretWebsiteMasked.category}
                      </span>
                      <span className={`text-[10px] uppercase tracking-wider font-extrabold font-mono rounded-md py-1 px-2 border border-black shadow-[1px_1px_0px_0px_#000] ${
                        activeGame.secretWebsiteMasked.difficulty === "easy"
                          ? "bg-green-400 text-black"
                          : activeGame.secretWebsiteMasked.difficulty === "medium"
                          ? "bg-amber-400 text-black"
                          : "bg-red-500 text-white"
                      }`}>
                        {activeGame.secretWebsiteMasked.difficulty} Target
                      </span>
                    </div>
                    <p className="text-xs text-indigo-200 font-bold mt-2 font-mono">Deduce the secret website using metadata hints!</p>
                  </div>

                  {/* Q limit progress circle or textual score */}
                  <div className="flex items-center gap-6">
                    <div className="text-center font-mono">
                      <span className="block text-indigo-300 text-[10px] uppercase font-black tracking-widest">Queries Limit</span>
                      <span className={`text-xl font-black tracking-tight ${
                        activeGame.questionsAsked >= activeGame.maxQuestions - 3 ? "text-red-400 font-black" : "text-yellow-300 font-black"
                      }`}>
                        {activeGame.questionsAsked}
                      </span>
                      <span className="text-indigo-200 text-sm font-black"> / {activeGame.maxQuestions}</span>
                    </div>

                    <div className="text-center font-mono border-l-2 border-black pl-6">
                      <span className="block text-indigo-300 text-[10px] uppercase font-black tracking-widest font-mono">Elapsed Time</span>
                      <span className="text-xl font-black text-white font-mono">{formatDuration(elapsedSeconds)}</span>
                    </div>
                  </div>
                </div>

                {/* Progress bar percentage indicator */}
                <div className="mt-4 w-full bg-indigo-950 rounded-full h-2.5 overflow-hidden border border-black">
                  <div
                    className={`h-full transition-all duration-300 ${
                      activeGame.questionsAsked >= activeGame.maxQuestions - 3
                        ? "bg-red-500"
                        : "bg-yellow-400"
                    }`}
                    style={{ width: `${Math.min(100, (activeGame.questionsAsked / activeGame.maxQuestions) * 100)}%` }}
                  ></div>
                </div>
              </div>

              {/* Chat & Interrogation Area (Chat Log Bubble Flow) */}
              <div className="bg-indigo-900/40 border-2 border-black rounded-[40px] flex flex-col h-[480px] shadow-[4px_4px_0px_0px_#000]">
                {/* Header context */}
                <div className="px-6 py-3 border-b-2 border-black bg-indigo-950/40 flex items-center justify-between">
                  <span className="text-xs font-black text-white uppercase tracking-widest font-mono">Clue Interrogation Log</span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
                    <span className="text-[10px] text-yellow-300 font-mono font-bold uppercase">AI Active</span>
                  </div>
                </div>

                {/* Question/Answer Loop Scroll Container */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  {activeGame.questionHistory.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 max-w-sm mx-auto">
                      <Sparkles className="w-10 h-10 text-yellow-400 mb-3 animate-pulse" />
                      <p className="text-sm font-black text-white">Start the investigation!</p>
                      <p className="text-xs text-indigo-200 mt-1 leading-relaxed font-bold">
                        Select one of the quick preset questions on the right panel or compose your own custom query to narrow down options.
                      </p>
                    </div>
                  ) : (
                    activeGame.questionHistory.map((item) => {
                      const isGuess = item.question.startsWith("GUESS:");
                      const isCorrectAnswer = isGuess && item.answerType === "Yes";

                      return (
                        <div key={item.id} className="space-y-2">
                          {/* User Asked Bubble */}
                          <div className="flex justify-end">
                            <div className={`p-3 max-w-[85%] rounded-2xl text-xs sm:text-sm font-bold border-2 border-black shadow-[2px_2px_0px_0px_#000] ${
                              isGuess
                                ? "bg-yellow-400 text-black"
                                : "bg-white text-black"
                            }`}>
                              <p className="leading-tight">{item.question}</p>
                              <span className="block text-[8px] font-mono text-gray-700 mt-1 text-right font-black">
                                {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>

                          {/* AI Replied Bubble */}
                          <div className="flex justify-start">
                            <div className="w-8 h-8 rounded-lg bg-yellow-400 border-2 border-black text-black font-black text-xs flex items-center justify-center flex-shrink-0 mr-3 shadow-[1px_1px_0px_0px_#000]">
                              AI
                            </div>
                            <div className="p-3 max-w-[85%] rounded-2xl bg-indigo-950 border-2 border-black text-white shadow-[2px_2px_0px_0px_#000]">
                              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                <span className={`text-[10px] uppercase font-black tracking-widest px-2 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_0px_#000] ${
                                  item.answerType === "Yes"
                                    ? "bg-green-400 text-black"
                                    : item.answerType === "No"
                                    ? "bg-red-500 text-white"
                                    : item.answerType === "Mostly"
                                    ? "bg-amber-400 text-black"
                                    : item.answerType === "Partially"
                                    ? "bg-pink-400 text-black"
                                    : "bg-indigo-850 text-white"
                                }`}>
                                  {item.answerType}
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm text-indigo-100 font-medium leading-relaxed">
                                {item.explanation}
                              </p>
                              <span className="block text-[8px] font-mono text-indigo-300 mt-1 text-left font-semibold">
                                bot-thinking completed
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* AI Generating Buffer */}
                  {isGenerating && (
                    <div className="flex justify-start items-start">
                      <div className="w-8 h-8 rounded-lg bg-yellow-400 border-2 border-black text-black font-black text-xs flex items-center justify-center flex-shrink-0 mr-3 animate-spin shadow-[1px_1px_0px_0px_#000]">
                        🔮
                      </div>
                      <div className="p-3 rounded-2xl bg-indigo-950 border-2 border-black text-white shadow-[2px_2px_0px_0px_#000] flex items-center gap-2">
                        <div className="flex gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 animate-bounce [animation-delay:-0.3s]"></span>
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-450 animate-bounce [animation-delay:-0.15s]"></span>
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 animate-bounce"></span>
                        </div>
                        <span className="text-xs text-indigo-200 font-mono font-bold">Agent deduction thinking...</span>
                      </div>
                    </div>
                  )}
                  <div ref={historyEndRef} />
                </div>

                {/* Bottom Input Area for custom prompt queries */}
                <div className="p-4 border-t-2 border-black bg-indigo-950/45 rounded-b-[38px]">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (currentQuestionInput.trim()) {
                        handleAskQuestion(currentQuestionInput, false);
                      }
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={currentQuestionInput}
                      onChange={(e) => setCurrentQuestionInput(e.target.value.slice(0, 160))}
                      placeholder="Ask a custom question... (e.g., Is there an owl mascot?)"
                      disabled={isGenerating || activeGame.status !== "playing"}
                      className="flex-1 bg-white border-2 border-black rounded-xl px-4 py-3 text-sm text-black font-bold placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 transition-all font-mono disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={isGenerating || !currentQuestionInput.trim() || activeGame.status !== "playing"}
                      className="p-3 bg-yellow-400 border-2 border-black hover:bg-yellow-300 text-black rounded-xl font-black shadow-[2px_2px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      title="Send custom query"
                    >
                      <Send className="w-4 h-4 text-black font-bold" />
                    </button>
                  </form>
                </div>
              </div>

            </div>

            {/* Right Side: Preset templates & Target website guess fields */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              
              {/* Guess / website identification box */}
              <div id="game-guess-panel" className="bg-indigo-900/40 border-2 border-black rounded-[30px] p-6 shadow-[4px_4px_0px_0px_#000] relative">
                <h3 className="text-xs font-black text-yellow-300 uppercase tracking-widest font-mono mb-3 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-yellow-300" />
                  Identify Website Location
                </h3>

                <div className="space-y-4">
                  <p className="text-xs text-indigo-250 leading-relaxed font-bold">
                    Type and search from our authorized database of famous sites. Submitting a guess counts as a query.
                  </p>

                  <div className="relative">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={guessInput}
                          onChange={(e) => {
                            setGuessInput(e.target.value);
                            setShowSuggestions(true);
                          }}
                          onFocus={() => setShowSuggestions(true)}
                          placeholder="Search database..."
                          disabled={isGenerating || activeGame.status !== "playing"}
                          className="w-full bg-white border-2 border-black rounded-xl px-4 py-3 text-xs text-black font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400 transition-all font-mono placeholder:text-gray-400 disabled:opacity-50"
                        />
                        {guessInput && (
                          <button
                            type="button"
                            onClick={() => setGuessInput("")}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-black hover:opacity-75"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      
                      <button
                        type="button"
                        onClick={() => handleGuessSubmit(guessInput)}
                        disabled={isGenerating || !guessInput.trim() || activeGame.status !== "playing"}
                        className="px-5 bg-yellow-400 border-2 border-black font-black text-black text-xs tracking-wider uppercase rounded-xl shadow-[2px_2px_0px_0px_#000] hover:bg-yellow-300 active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      >
                        Guess
                      </button>
                    </div>

                    {/* Autocomplete suggestion popover list */}
                    <AnimatePresence>
                      {showSuggestions && autocompleteSuggestions.length > 0 && (
                        <motion.div
                          ref={suggestionsRef}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 5 }}
                          className="absolute left-0 right-0 top-[105%] z-20 bg-white border-2 border-black rounded-xl shadow-2xl overflow-hidden divide-y divide-gray-200"
                        >
                          {autocompleteSuggestions.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setGuessInput(item.name);
                                setShowSuggestions(false);
                              }}
                              className="w-full text-left px-4 py-3 hover:bg-indigo-50 flex items-center justify-between text-xs transition-style cursor-pointer text-black"
                            >
                              <div className="flex flex-col">
                                <span className="font-black text-black">{item.name}</span>
                                <span className="text-[10px] text-gray-500 font-mono font-bold">{item.url}</span>
                              </div>
                              <span className="text-[10px] text-white capitalize font-mono font-bold bg-indigo-600 px-2 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_0px_#000]">
                                {item.difficulty}
                              </span>
                            </button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Give up Reveal Action */}
                  <div className="pt-2 flex justify-between gap-4">
                    <span className="text-[10px] text-indigo-300 font-mono font-bold self-center">Not sure what it is?</span>
                    <button
                      type="button"
                      onClick={handleForfeit}
                      disabled={isGenerating || activeGame.status !== "playing"}
                      className={`px-3 py-1.5 text-xs border-2 border-black rounded-xl font-black shadow-[3px_3px_0px_0px_#000] hover:scale-105 active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all disabled:opacity-30 cursor-pointer ${
                        forfeitConfirm 
                          ? "bg-yellow-400 text-black hover:bg-yellow-300 animate-pulse font-mono tracking-wider" 
                          : "bg-red-500 text-white hover:bg-red-400"
                      }`}
                    >
                      {forfeitConfirm ? "⚠️ Confirm Give Up?" : "Give Up & Reveal"}
                    </button>
                  </div>
                </div>
              </div>


              {/* Preset template queries click board */}
              <div id="preset-queries-board" className="bg-indigo-900/40 border-2 border-black rounded-[30px] p-6 shadow-[4px_4px_0px_0px_#000]">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-xs font-black text-yellow-300 uppercase tracking-widest font-mono flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-yellow-300" />
                    Quick preset clues
                  </h3>
                  <span className="text-[10px] font-mono font-black text-black bg-yellow-400 border border-black px-2 py-0.5 rounded shadow-[1px_1px_0px_0px_#000] uppercase">
                    no typing
                  </span>
                </div>

                <p className="text-xs text-indigo-200 mb-4 leading-relaxed font-bold">
                  Click on any formulated question template to immediately query the AI. Saves strategic search configurations!
                </p>

                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                  {presetQuestions.length === 0 ? (
                    <div className="text-center py-6 text-indigo-250 font-bold">
                      <p className="text-xs font-mono">No preset questions.</p>
                      <button
                        type="button"
                        onClick={() => setPresetQuestions(DEFAULT_PRESET_QUESTIONS)}
                        className="text-xs text-yellow-400 hover:underline mt-2 font-black cursor-pointer"
                      >
                        Restore Defaults
                      </button>
                    </div>
                  ) : (
                    presetQuestions.map((q, idx) => {
                      const wasAsked = activeGame.questionHistory.some((item) => item.question === q);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAskQuestion(q, true)}
                          disabled={isGenerating || wasAsked || activeGame.status !== "playing"}
                          className={`w-full text-left px-3.5 py-3 rounded-xl border-2 border-black text-xs leading-relaxed transition-all flex items-start gap-2 cursor-pointer shadow-[2px_2px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] ${
                            wasAsked
                              ? "bg-indigo-950 border-black text-indigo-400 cursor-not-allowed opacity-60 shadow-none"
                              : "bg-white text-black font-bold hover:bg-yellow-105"
                          }`}
                        >
                          <ChevronRight className="w-4 h-4 text-indigo-600 mt-0.5 flex-shrink-0 font-bold" />
                          <span>{q}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* ======================================================= */
        /*               INTERACTIVE SHARE CARD VIEW               */
        /* ======================================================= */}
        {activeGame && activeGame.status !== "playing" && activeGame.revealedWebsite && (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-40 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="bg-[#6366F1] border-4 border-black rounded-[40px] p-6 sm:p-8 max-w-lg w-full shadow-[12px_12px_0px_0px_#000] relative my-8"
            >
              {/* Close Button to view raw log */}
              <button
                type="button"
                onClick={() => {
                  setActiveGame(null);
                }}
                className="absolute right-6 top-6 p-2 rounded-xl bg-white border-2 border-black text-black hover:bg-yellow-300 transition-all cursor-pointer inline-flex items-center shadow-[2px_2px_0px_0px_#000]"
                title="Return to Lobby"
              >
                <X className="w-4 h-4 font-black" />
              </button>

              <div className="text-center">
                {/* Outcomes state */}
                {activeGame.status === "won" ? (
                  <div className="mx-auto w-16 h-16 rounded-full bg-yellow-400 border-2 border-black flex items-center justify-center text-3xl mb-4 shadow-[4px_4px_0px_0px_#000]">
                    🏆
                  </div>
                ) : (
                  <div className="mx-auto w-16 h-16 rounded-full bg-red-500 border-2 border-black flex items-center justify-center text-3xl mb-4 shadow-[4px_4px_0px_0px_#000]">
                    💀
                  </div>
                )}

                <h3 className="text-3xl font-black uppercase text-white mb-1 tracking-tight">
                  {activeGame.status === "won" ? "Mission Accomplished!" : "Out of Clues!"}
                </h3>
                <p className="text-sm text-yellow-300 font-bold mb-6 font-mono uppercase">
                  {activeGame.status === "won"
                    ? `Brilliant deduction! You traced down the bot.`
                    : `The secret website remained covered. Better luck next play!`}
                </p>

                {/* VISUAL SHAREABLE CODE CARD MOCKUP */}
                <div
                  id="final-stats-card-capture"
                  className="bg-white border-4 border-black rounded-3xl p-6 text-left relative overflow-hidden shadow-[8px_8px_0px_0px_#000] mb-6 flex flex-col gap-4 text-black"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-yellow-400/10 rounded-full blur-2xl"></div>
                  
                  {/* Card Header design */}
                  <div className="flex justify-between items-start border-b-2 border-black pb-4">
                    <div>
                      <span className="text-[10px] font-mono font-black uppercase tracking-widest text-black bg-yellow-400 px-2.5 py-1 rounded-md border-2 border-black shadow-[1.5px_1.5px_0px_0px_#000]">
                        AI Website Guesser Stats
                      </span>
                      <h4 className="text-xl font-black text-black mt-3 flex items-center gap-1.5 uppercase font-display">
                        <Globe className="w-5 h-5 text-indigo-600" />
                        {activeGame.status === "won" ? activeGame.revealedWebsite.name : "Revealed: " + activeGame.revealedWebsite.name}
                      </h4>
                      <p className="text-xs text-gray-700 font-mono font-bold lowercase">{activeGame.revealedWebsite.url}</p>
                    </div>

                    <div className="text-right">
                      <span className={`text-[10px] uppercase font-black tracking-widest font-mono py-1 px-2.5 rounded-full border border-black shadow-[1px_1px_0px_0px_#000] ${
                        activeGame.revealedWebsite.difficulty === "easy"
                          ? "bg-green-400 text-black"
                          : activeGame.revealedWebsite.difficulty === "medium"
                          ? "bg-amber-400 text-black"
                          : "bg-red-500 text-white"
                      }`}>
                        {activeGame.revealedWebsite.difficulty}
                      </span>
                    </div>
                  </div>

                  {/* Description Box */}
                  <div className="bg-indigo-50 border-2 border-black p-3.5 rounded-xl text-xs leading-relaxed text-black font-semibold">
                    <p>{activeGame.revealedWebsite.description}</p>
                  </div>

                  {/* Core Metrics Grids */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-indigo-50 p-3 rounded-xl border-2 border-black">
                      <span className="block text-gray-500 text-[9px] uppercase tracking-widest font-mono font-black mb-0.5">Queries asked</span>
                      <span className="text-sm font-black text-black font-mono">
                        {activeGame.questionsAsked} / {activeGame.maxQuestions}
                      </span>
                    </div>

                    <div className="bg-indigo-50 p-3 rounded-xl border-2 border-black">
                      <span className="block text-gray-500 text-[9px] uppercase tracking-widest font-mono font-black mb-0.5">Duration</span>
                      <span className="text-sm font-black text-black font-mono">
                        {formatDuration(elapsedSeconds)} sec
                      </span>
                    </div>

                    <div className="bg-indigo-50 p-3 rounded-xl border-2 border-black">
                      <span className="block text-gray-500 text-[9px] uppercase tracking-widest font-mono font-black mb-0.5">Category niche</span>
                      <span className="text-xs font-black text-black truncate">
                        {activeGame.revealedWebsite.category}
                      </span>
                    </div>

                    <div className="bg-indigo-50 p-3 rounded-xl border-2 border-black">
                      <span className="block text-gray-500 text-[9px] uppercase tracking-widest font-mono font-black mb-0.5">Game outcome</span>
                      <span className={`text-xs font-black font-mono uppercase ${
                        activeGame.status === "won" ? "text-green-600" : "text-red-500"
                      }`}>
                        {activeGame.status === "won" ? "SOLVED" : "MISSED"}
                      </span>
                    </div>
                  </div>

                  {/* History blocks row */}
                  <div className="pt-3 border-t-2 border-black flex justify-between items-center gap-2">
                    <span className="text-[10px] text-gray-700 font-mono font-black uppercase">investigation index:</span>
                    <div className="flex gap-1 flex-wrap justify-end">
                      {activeGame.questionHistory.map((item, idx) => {
                        const isGuess = item.question.startsWith("GUESS:");
                        let colorHex = "bg-gray-400";
                        if (isGuess) {
                          colorHex = "bg-yellow-400";
                        } else if (item.answerType === "Yes") {
                          colorHex = "bg-green-400";
                        } else if (item.answerType === "No") {
                          colorHex = "bg-red-500";
                        } else if (item.answerType === "Mostly") {
                          colorHex = "bg-amber-400";
                        } else if (item.answerType === "Partially") {
                          colorHex = "bg-purple-500";
                        }
                        return (
                          <span
                            key={idx}
                            className={`w-3.5 h-3.5 rounded border border-black ${colorHex}`}
                            title={`Query ${idx + 1}: ${item.answerType}`}
                          />
                        );
                      })}
                      {activeGame.questionHistory.length === 0 && (
                        <span className="text-[10px] text-gray-600 font-mono">empty</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Share Card Controls */}
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    type="button"
                    onClick={handleCopyClipboard}
                    className="flex-1 py-3 px-4 rounded-xl bg-white border-2 border-black hover:bg-yellow-300 text-black text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-[4px_4px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-black" />
                    Copy wordle Stats
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveGame(null);
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-yellow-400 border-2 border-black text-black text-xs font-black tracking-widest uppercase hover:bg-yellow-300 shadow-[4px_4px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all cursor-pointer"
                  >
                    Play Another Round
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </main>

      {/* ======================================================= */
      /*                 PRESETS MANAGER POPUP                   */
      /* ======================================================= */}
      {showPresetsManager && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-40 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#6366F1] border-4 border-black rounded-[40px] p-6 max-w-xl w-full shadow-[12px_12px_0px_0px_#000] relative"
          >
            <button
              type="button"
              onClick={() => setShowPresetsManager(false)}
              className="absolute right-6 top-6 p-1.5 bg-white border-2 border-black text-black rounded-lg shadow-[2px_2px_0px_0px_#000] hover:bg-yellow-300 transition-all cursor-pointer"
            >
              <X className="w-4 h-4 font-black" />
            </button>

            <h3 className="text-xl font-black uppercase text-white mb-2 flex items-center gap-2">
              <Settings className="w-5 h-5 text-yellow-300" />
              Question Templates Manager
            </h3>
            <p className="text-xs text-yellow-300 font-bold mb-6 font-mono uppercase">
              Customize the list of preset queries shown during active gameplay. Add specific triggers or edit existing entries.
            </p>

            <div className="space-y-4">
              {/* Add New Preset Row */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPresetText}
                  onChange={(e) => setNewPresetText(e.target.value.slice(0, 100))}
                  placeholder="Ask if site has user channels, specific login hooks..."
                  className="flex-1 bg-white border-2 border-black rounded-xl px-3.5 py-2.5 text-xs text-black font-bold placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 shadow-[2px_2px_0px_0px_#000] font-mono"
                />
                <button
                  type="button"
                  onClick={handleAddPreset}
                  className="px-4.5 bg-yellow-400 border-2 border-black hover:bg-yellow-300 text-black font-black text-xs rounded-xl shadow-[2px_2px_0px_0px_#000] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* Presets List Scroll Container */}
              <div className="max-h-[220px] overflow-y-auto bg-white border-2 border-black rounded-2xl p-2 divide-y divide-gray-200">
                {presetQuestions.length === 0 ? (
                  <p className="text-xs text-gray-500 font-mono text-center py-8">Presets list empty. Click restore below.</p>
                ) : (
                  presetQuestions.map((q, idx) => (
                    <div key={idx} className="flex justify-between items-center gap-4 py-2.5 px-2 hover:bg-gray-50 rounded-lg group">
                      <span className="text-[11px] text-black font-bold leading-normal font-mono">{q}</span>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(idx)}
                        className="p-1 hover:bg-red-100 text-red-500 rounded transition-all cursor-pointer"
                        title="Delete trigger"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-2 flex justify-between items-center gap-4">
                <button
                  type="button"
                  onClick={handleResetPresets}
                  className="text-xs text-yellow-300 hover:underline font-black uppercase font-mono"
                >
                  Reset Factory Defaults
                </button>
                
                <button
                  type="button"
                  onClick={() => setShowPresetsManager(false)}
                  className="px-5 py-2 rounded-xl bg-yellow-400 border-2 border-black text-black text-xs font-black uppercase shadow-[4px_4px_0px_0px_#000] hover:bg-yellow-300 active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_#000] transition-all cursor-pointer"
                >
                  Save changes
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-indigo-950 bg-slate-950 py-10 px-6 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-col items-center justify-center gap-6">
          
          {/* Lotus AI Experiments Brand Block */}
          <div className="flex flex-col items-center bg-white/5 border border-white/10 rounded-[28px] p-6 max-w-sm w-full shadow-[0_4px_20px_rgba(0,0,0,0.4)] hover:border-yellow-400/50 transition-all duration-300">
            <img 
              src="/src/assets/images/lotus_logo_1779316476050.png" 
              alt="Lotus AI Experiments Logo" 
              referrerPolicy="no-referrer"
              className="h-20 object-contain mb-3 rounded-lg"
            />
            <p className="text-yellow-300 font-bold tracking-widest text-[11px] uppercase font-mono mb-1">
              Lotus AI Experiments
            </p>
            <p className="text-[11px] text-slate-400">
              An interactive experiment exploring website synthesis and zero-shot reasoning.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 w-full border-t border-slate-900 pt-6">
            <p className="text-slate-500">© 2026 Lotus AI Experiments. Powered by Google Gemini 3.5 API and Vite-React framework.</p>
            <div className="flex gap-4 items-center">
              <span className="text-[10px] bg-slate-900 px-3 py-1 rounded-full border border-slate-800 font-mono text-slate-400">
                Offline-First State System
              </span>
            </div>
          </div>
        </div>
      </footer>

    </div>
  );
}
