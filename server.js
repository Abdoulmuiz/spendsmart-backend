const express = require("express");
const dotenv = require("dotenv");

dotenv.config();

const app = express();
app.use(express.json({ limit: "1mb" }));

function addCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function cleanText(value, maxLen) {
  return String(value ?? "")
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .trim()
    .slice(0, maxLen);
}

function formatCurrency(value) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

app.options("/chat", (_req, res) => {
  addCorsHeaders(res);
  return res.sendStatus(204);
});

app.post("/chat", async (req, res) => {
  addCorsHeaders(res);

  const payload = req.body;
  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return res.status(422).json({ error: "Invalid JSON payload." });
  }

  const userMessage = cleanText(payload.message, 700);
  const spendingData = payload.spendingData ?? {};

  if (userMessage === "") {
    return res.status(422).json({ error: "Message is required." });
  }

  if (!spendingData || Array.isArray(spendingData) || typeof spendingData !== "object") {
    return res.status(422).json({ error: "Spending data must be an object." });
  }

  const balance = Number(spendingData.balance || 0);
  const totalIncome = Number(spendingData.totalIncome || 0);
  const totalExpenses = Number(spendingData.totalExpenses || 0);
  const categoryBreakdown = spendingData.categoryBreakdown || {};

  const normalizedBreakdown = {};
  if (categoryBreakdown && typeof categoryBreakdown === "object" && !Array.isArray(categoryBreakdown)) {
    for (const [category, value] of Object.entries(categoryBreakdown)) {
      const safeCategory = cleanText(category, 40);
      if (!safeCategory) {
        continue;
      }
      normalizedBreakdown[safeCategory] = Number(value || 0);
    }
  }

  const categoryLines = Object.entries(normalizedBreakdown).map(
    ([category, value]) => `${category}: ₦${formatCurrency(value)}`
  );

  const groqApiKey = process.env.GROQ_API_KEY || "";
  if (!groqApiKey) {
    return res.json({
      reply: "Groq API key is not configured yet. Add your key in environment variables to get personalized AI advice.",
    });
  }

  const prompt =
    "You are SpendSmart AI, a practical personal finance advisor for students in Nigeria. " +
    "Use concise, actionable guidance with clear numbers. Provide: " +
    "1) current financial insight, 2) weekly action plan, 3) monthly money management and savings plan, " +
    "4) one realistic motivation tip.\n\n" +
    "User Financial Data:\n" +
    `Balance: ₦${formatCurrency(balance)}\n` +
    `Total Income: ₦${formatCurrency(totalIncome)}\n` +
    `Total Expenses: ₦${formatCurrency(totalExpenses)}\n` +
    `Spending by Category:\n- ${
      categoryLines.length ? categoryLines.join("\n- ") : "No expense data yet."
    }\n\n` +
    `User question: ${userMessage}`;

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const decoded = await response.json();
    if (!response.ok) {
      const message = decoded?.error?.message || "Groq request failed";
      return res.status(response.status).json({ error: message });
    }

    const reply = decoded?.choices?.[0]?.message?.content || "No response from AI.";
    return res.json({ reply });
  } catch (error) {
    return res.status(500).json({ error: `Chat service error: ${error.message}` });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`SpendSmart render backend running on port ${port}`);
});
