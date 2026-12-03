type Task = "text" | "vision";
type ChoiceQuestion = { name: string; type: string; instructions: string; choices: { value: string }[] };

export function aiProvider(task: Task) {
  const chatUrl = process.env.SPLITTRIP_AI_CHAT_URL?.trim();
  if (chatUrl) {
    const apiKey = process.env.SPLITTRIP_AI_API_KEY?.trim();
    const model = (task === "vision" ? process.env.SPLITTRIP_AI_VISION_MODEL : process.env.SPLITTRIP_AI_TEXT_MODEL)?.trim();
    if (!apiKey || !model) return null;
    return { apiKey, model, endpoint: chatUrl, chat: true };
  }
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const vision = task === "vision";
  const endpoint = vision ? process.env.OPENAI_RESPONSES_URL : process.env.OPENAI_DECISIONS_URL;
  const model = (vision ? process.env.OPENAI_RECEIPT_MODEL : process.env.OPENAI_DECISIONS_MODEL)?.trim() || "gpt-6-luna";
  return { apiKey, model, endpoint: endpoint || "https://api.openai.com/v1/" + (vision ? "responses" : "decisions"), chat: false };
}

export function aiCapabilities() {
  return { choices: Boolean(aiProvider("text")), scans: Boolean(aiProvider("vision")) };
}

export async function chatJson(provider: { apiKey: string; model: string; endpoint: string }, prompt: string, signal: AbortSignal,
  imageUrl?: string, fetchImpl: typeof fetch = fetch) {
  const content = imageUrl ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl } }] : prompt;
  const response = await fetchImpl(provider.endpoint, {
    method: "POST", signal, redirect: "error",
    headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: provider.model, max_tokens: imageUrl ? 8000 : 128, messages: [{ role: "user", content }] }),
  });
  if (!response.ok) throw new Error(`The configured AI provider returned HTTP ${response.status}. Check its model, key and usage limits.`);
  const result = await response.json();
  const answer = result.choices?.[0]?.message?.content;
  if (typeof answer !== "string") throw new Error("The AI provider returned no readable result.");
  return JSON.parse(answer.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""));
}

export async function chooseValues(input: string, questions: ChoiceQuestion[], timeoutMs: number): Promise<Record<string, string>> {
  const provider = aiProvider("text");
  if (!provider || !input.trim()) return {};
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    let choices: Record<string, unknown>;
    if (provider.chat) {
      const fields = questions.map(q => q.name + ": " + q.instructions + " Allowed values: " +
        JSON.stringify(q.choices.map(option => option.value)));
      const prompt = "Return only a JSON object with one named field per question.\n" +
        fields.join("\n") + "\nItem: " + JSON.stringify(input);
      choices = await chatJson(provider, prompt, signal);
    } else {
      const response = await fetch(provider.endpoint, {
        method: "POST", signal,
        headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: provider.model, input, questions }),
      });
      if (!response.ok) return {};
      const { answers } = await response.json() as { answers: { name: string; type: string; choice: unknown }[] };
      choices = Object.fromEntries(answers.filter(answer => answer.type === "choice").map(answer => [answer.name, answer.choice]));
    }
    const result: Record<string, string> = {};
    for (const question of questions) {
      const value = choices?.[question.name];
      if (typeof value === "string" && question.choices.some(option => option.value === value)) result[question.name] = value;
    }
    return result;
  } catch { return {}; }
}

export async function chooseValue(input: string, question: ChoiceQuestion, timeoutMs: number): Promise<string | null> {
  const choices = await chooseValues(input, [question], timeoutMs);
  return choices[question.name] ?? null;
}
