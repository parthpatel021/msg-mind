import Groq from "groq-sdk";
import { getCachedCategories, Category } from "./classifier";

const groq = new Groq({
	apiKey: process.env.GROQ_API_KEY,
});

async function generateSystemPrompt(): Promise<string> {
	const categories = await getCachedCategories();
	const categoryList = categories
		.map(c => `- ${c.name}: ${c.description || "no description"}`)
		.join("\n");

	return `You are a Discord message classifier for a developer community.
Classify the message into EXACTLY ONE of these categories:
${categoryList}

Reply with ONLY the category name in lowercase. No explanation. No punctuation.`;
}

export async function classifyWithAI(content: string): Promise<Category> {
	const categories = await getCachedCategories();
	const systemPrompt = await generateSystemPrompt();

	const completion = await groq.chat.completions.create({
		model: "llama-3.1-8b-instant",
		messages: [
			{ role: "system", content: systemPrompt },
			{ role: "user", content: content.slice(0, 500) }, // cap at 500 chars for latency
		],
		max_tokens: 10,
		temperature: 0,
	});

	const raw = completion.choices[0]?.message?.content?.trim().toLowerCase() ?? "other";
	const exists = categories.find(c => c.name === raw);
	return exists ? raw : "other";
}
