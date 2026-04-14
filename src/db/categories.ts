import pool from "./connection";

export interface DBCategory {
	id: number;
	name: string;
	description: string;
	keywords: string[];
	created_at: Date;
}

export async function getAllCategories(): Promise<DBCategory[]> {
	const res = await pool.query("SELECT * FROM categories ORDER BY id ASC");
	return res.rows;
}

export async function addCategory(
	name: string,
	description: string,
	keywords: string[],
): Promise<DBCategory> {
	const res = await pool.query(
		"INSERT INTO categories (name, description, keywords) VALUES ($1, $2, $3) RETURNING *",
		[name.toLowerCase(), description, keywords],
	);
	return res.rows[0];
}

export async function deleteCategory(name: string): Promise<boolean> {
	const res = await pool.query("DELETE FROM categories WHERE name = $1", [name.toLowerCase()]);
	return (res.rowCount ?? 0) > 0;
}

export async function getCategoryByName(name: string): Promise<DBCategory | null> {
	const res = await pool.query("SELECT * FROM categories WHERE name = $1", [name.toLowerCase()]);
	return res.rows[0] || null;
}
