import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import { WEBSITES_DATABASE, Website, GameState, QuestionHistoryItem, LeaderboardEntry, DEFAULT_PRESET_QUESTIONS } from "./src/types";

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini SDK with custom User-Agent as required by the platform
const getGeminiClient = (): GoogleGenAI => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("Waring: GEMINI_API_KEY environment variable is missing.");
  }
  return new GoogleGenAI({
    apiKey: apiKey || "MOCK_KEY_FOR_BUILD",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      }
    }
  });
};

const ai = getGeminiClient();

// In-memory sessions storage (mapped by gameId)
interface GameSession {
  secretWebsite: Website;
  state: GameState;
}

const activeSessions = new Map<string, GameSession>();

// In-memory leaderboard fallback if localStorage isn't loaded (synced from client normally, but server can also save a global one)
let globalLeaderboard: LeaderboardEntry[] = [];

// Helper to generate IDs
function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
}

// ----------------- API ENDPOINTS -----------------

// 1. Get List of Website Metadata (for autocompleting guesses, without revealing answers)
app.get("/api/game/websites", (req, res) => {
  try {
    // Return names, urls, categories, tags, difficulties but NOT the description if it's too giveaway-ish
    // This allows the client autocomplete to have a list of valid choices
    const guessOptions = WEBSITES_DATABASE.map(w => ({
      id: w.id,
      name: w.name,
      url: w.url,
      category: w.category,
      difficulty: w.difficulty,
      tags: w.tags
    }));
    res.json({ websites: guessOptions });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Start a New Game
app.post("/api/game/start", (req, res) => {
  try {
    const { maxQuestions = 15, difficulty = "any" } = req.body;

    // Filter websites database based on requested difficulty
    let pool = WEBSITES_DATABASE;
    if (difficulty && difficulty !== "any") {
      pool = WEBSITES_DATABASE.filter(w => w.difficulty === difficulty);
    }

    // Fallback if difficulty is somehow invalid or filters to empty
    if (pool.length === 0) {
      pool = WEBSITES_DATABASE;
    }

    // Select a secret website randomly
    const randomIndex = Math.floor(Math.random() * pool.length);
    const secretWebsite = pool[randomIndex];

    const gameId = generateId();

    const initialState: GameState = {
      gameId,
      maxQuestions,
      questionsAsked: 0,
      difficulty,
      questionHistory: [],
      status: "playing",
      secretWebsiteMasked: {
        category: secretWebsite.category,
        difficulty: secretWebsite.difficulty
      },
      timeStarted: new Date().toISOString()
    };

    // Save session in memory
    activeSessions.set(gameId, {
      secretWebsite,
      state: initialState
    });

    console.log(`[GAME START] ID: ${gameId} | Website: ${secretWebsite.name} (${secretWebsite.url}) | Diff: ${secretWebsite.difficulty}`);

    res.json(initialState);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Submit a Question
app.post("/api/game/question", async (req, res) => {
  try {
    const { gameId, question, type = "custom" } = req.body;

    if (!gameId || !question) {
      return res.status(400).json({ error: "Missing gameId or question parameters." });
    }

    const session = activeSessions.get(gameId);
    if (!session) {
      return res.status(404).json({ error: "Active game session not found or expired." });
    }

    const { secretWebsite, state } = session;

    if (state.status !== "playing") {
      return res.status(400).json({ error: "This game session has already finished." });
    }

    if (state.questionsAsked >= state.maxQuestions) {
      return res.status(400).json({ error: "No more questions allowed for this game." });
    }

    // Verify Gemini API Key exists
    if (!process.env.GEMINI_API_KEY) {
      // Simulate answer if API key is not yet set, to keep developer flow smooth
      const lowerQ = question.toLowerCase();
      let answerType: any = "Not Applicable";
      let explanation = "The Gemini API key is currently loading, but this simulated answer reports that the site has information context.";
      
      // Match keywords in database
      const matchTags = secretWebsite.tags.some(tag => lowerQ.includes(tag)) || secretWebsite.category.toLowerCase().includes(lowerQ);
      if (matchTags) {
        answerType = "Yes";
        explanation = `The site is indeed highly related to what you're asking about. It's related to ${secretWebsite.category.toLowerCase()}.`;
      } else {
        answerType = "No";
        explanation = `No, this site is generally not used for or characterized by that specific feature.`;
      }

      const mockHistoryItem: QuestionHistoryItem = {
        id: generateId(),
        question,
        type,
        answerType,
        explanation,
        timestamp: new Date().toISOString()
      };

      state.questionHistory.push(mockHistoryItem);
      state.questionsAsked += 1;

      if (state.questionsAsked >= state.maxQuestions) {
        state.status = "lost";
        state.revealedWebsite = secretWebsite;
        state.timeEnded = new Date().toISOString();
      }

      return res.json(state);
    }

    // Define prompt instructions guiding the LLM
    const promptText = `
      You are a smart, neutral AI bot playing 'AI Website Guesser' with a user.
      You are currently browsing the following secret website in your mind:
      - Name: ${secretWebsite.name}
      - Website URL: ${secretWebsite.url}
      - Description of site: ${secretWebsite.description}
      - Category: ${secretWebsite.category}
      - Tags: ${secretWebsite.tags.join(", ")}

      The user wants to identify this website. They have asked you this question:
      "${question}"

      Your goal is to answer the question objectively and honestly based on the website's real traits, BUT YOU MUST OBSERVE THE CRITICAL SECURITY RULE:
      1. CRITICAL: Never say the brand name "${secretWebsite.name}", the domain "${secretWebsite.url}", or reveal any highly specific brand-identifying phrases directly!
      2. If the user asks for the name, title, or direct URL, refuse politely in the explanation, answer with "Not Applicable", and state that you cannot reveal the site name directly.
      3. Keep your explanation concise (1 to 2 sentences max) and helpful enough to guide a smart deduction.
    `;

    // Query Gemini
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: promptText,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answerType: {
              type: Type.STRING,
              description: "Must be exactly one of: 'Yes', 'No', 'Mostly', 'Partially', 'Not Applicable'. Choose the most mathematically and logical fit."
            },
            explanation: {
              type: Type.STRING,
              description: "A 1-2 sentence description explaining why the answer matches. NEVER reveal the actual website name, url, or domain name."
            }
          },
          required: ["answerType", "explanation"]
        }
      }
    });

    const resultText = response.text || "{}";
    const parsedResult = JSON.parse(resultText.trim());

    const historyItem: QuestionHistoryItem = {
      id: generateId(),
      question,
      type,
      answerType: parsedResult.answerType || "Not Applicable",
      explanation: parsedResult.explanation || "No explanation provided.",
      timestamp: new Date().toISOString()
    };

    // Update state
    state.questionHistory.push(historyItem);
    state.questionsAsked += 1;

    // Check if game over by questions limit
    if (state.questionsAsked >= state.maxQuestions && state.status === "playing") {
      state.status = "lost";
      state.revealedWebsite = secretWebsite;
      state.timeEnded = new Date().toISOString();
    }

    res.json(state);
  } catch (error: any) {
    console.error("[QUESTION ERROR]", error);
    res.status(500).json({ error: "Failed to fetch response from Gemini API: " + error.message });
  }
});

// 4. Submit a Guess
app.post("/api/game/guess", (req, res) => {
  try {
    const { gameId, guessText } = req.body;

    if (!gameId || !guessText) {
      return res.status(400).json({ error: "Missing gameId or guessText parameters." });
    }

    const session = activeSessions.get(gameId);
    if (!session) {
      return res.status(404).json({ error: "Active game session not found or expired." });
    }

    const { secretWebsite, state } = session;

    if (state.status !== "playing") {
      return res.status(400).json({ error: "This game session has already finished." });
    }

    const processedGuess = guessText.trim().toLowerCase();
    const isCorrectId = processedGuess === secretWebsite.id.toLowerCase();
    const isCorrectName = processedGuess === secretWebsite.name.toLowerCase();
    const isCorrectUrl = processedGuess === secretWebsite.url.toLowerCase().replace("www.", "");

    if (isCorrectId || isCorrectName || isCorrectUrl) {
      // Game Won!
      state.status = "won";
      state.revealedWebsite = secretWebsite;
      state.solvedAt = new Date().toISOString();
      state.timeEnded = new Date().toISOString();
      
      console.log(`[GAME WON] ID: ${gameId} was correctly guessed as ${secretWebsite.name} in ${state.questionsAsked} questions.`);
    } else {
      // Incorrect Guess
      // Record this guess into the log as a specialized item
      const historyItem: QuestionHistoryItem = {
        id: generateId(),
        question: `GUESS: "${guessText}"`,
        type: "custom",
        answerType: "No",
        explanation: "Incorrect guess. That is not the website I am currently browsing.",
        timestamp: new Date().toISOString()
      };
      
      state.questionHistory.push(historyItem);
      state.questionsAsked += 1;

      // Check if out of questions
      if (state.questionsAsked >= state.maxQuestions) {
        state.status = "lost";
        state.revealedWebsite = secretWebsite;
        state.timeEnded = new Date().toISOString();
        console.log(`[GAME OVER] ID: ${gameId} out of questions. Secret was ${secretWebsite.name}`);
      }
    }

    res.json(state);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4.5. Forfeit / Give Up Game and reveal secret website
app.post("/api/game/forfeit", (req, res) => {
  try {
    const { gameId } = req.body;
    if (!gameId) {
      return res.status(400).json({ error: "Missing gameId parameter." });
    }

    const session = activeSessions.get(gameId);
    if (!session) {
      return res.status(404).json({ error: "Active game session not found or expired." });
    }

    const { secretWebsite, state } = session;

    state.status = "lost";
    state.revealedWebsite = secretWebsite;
    state.timeEnded = new Date().toISOString();

    console.log(`[GAME FORFEIT] ID: ${gameId} has surrendered. Secret was ${secretWebsite.name} (${secretWebsite.url})`);
    res.json(state);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Leaderboard - Server Side simple sync
app.post("/api/leaderboard", (req, res) => {
  try {
    const entry: LeaderboardEntry = req.body;
    if (entry.playerName && entry.websiteName) {
      globalLeaderboard.push(entry);
      // Sort: won details, fewest questions, then fastest time
      globalLeaderboard.sort((a, b) => {
        if (a.outcome !== b.outcome) return a.outcome === "won" ? -1 : 1;
        if (a.questionsAsked !== b.questionsAsked) return a.questionsAsked - b.questionsAsked;
        return a.timeSeconds - b.timeSeconds;
      });
      // Keep top 100
      globalLeaderboard = globalLeaderboard.slice(0, 100);
    }
    res.json(globalLeaderboard);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/leaderboard", (req, res) => {
  res.json(globalLeaderboard);
});


// ----------------- VITE MIDDLEWARE SETUP -----------------

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware integrated.");
  } else {
    // Serve production static assets
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Production static files serving activated.");
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
