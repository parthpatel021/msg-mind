import { classifyByRules, extractTags, Category } from "./classifier";
import { classifyWithAI } from "./aiClassifier";

export interface ClassificationResult {
	category: Category;
	tags: string[];
	method: "ai" | "rules";
}

export async function classifyMessage(content: string): Promise<ClassificationResult> {
	const tags = await extractTags(content);
	const useAI = process.env.USE_AI_CLASSIFIER === "true" && !!process.env.GROQ_API_KEY;

	if (useAI) {
		try {
			const category = await classifyWithAI(content);
			return { category, tags, method: "ai" };
		} catch (err) {
			console.warn(
				"[classify] AI classifier failed, falling back to rules:",
				(err as Error).message,
			);
		}
	}

	const category = await classifyByRules(content);
	return { category, tags, method: "rules" };
}
