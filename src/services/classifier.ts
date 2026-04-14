import { getAllCategories, DBCategory } from "../db/categories";

export type Category = string;

let categoryCache: DBCategory[] = [];
let lastFetch = 0;
const CACHE_TTL = 30000; // 30 seconds

export async function getCachedCategories(): Promise<DBCategory[]> {
	const now = Date.now();
	if (categoryCache.length === 0 || now - lastFetch > CACHE_TTL) {
		categoryCache = await getAllCategories();
		lastFetch = now;
	}
	return categoryCache;
}

export async function classifyByRules(content: string): Promise<Category> {
	const categories = await getCachedCategories();
	const lower = content.toLowerCase();

	for (const cat of categories) {
		if (cat.name === "other") continue;
		for (const kw of cat.keywords) {
			if (lower.includes(kw.toLowerCase())) {
				return cat.name;
			}
		}
	}

	return "other";
}

export async function extractTags(content: string): Promise<string[]> {
	const categories = await getCachedCategories();
	const lower = content.toLowerCase();
	const tags: string[] = [];

	for (const cat of categories) {
		for (const kw of cat.keywords) {
			if (lower.includes(kw.toLowerCase())) {
				tags.push(kw);
				break;
			}
		}
		if (tags.length >= 3) break;
	}

	return [...new Set(tags)];
}

export function forceCategoryRefresh() {
	lastFetch = 0;
}
