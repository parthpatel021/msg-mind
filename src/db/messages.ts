import pool from "./connection";

export interface MessageRecord {
	discord_message_id: string;
	content: string;
	author_id: string;
	author_username: string;
	channel_id: string;
	guild_id: string;
	category: string;
	tags: string[];
}

export interface SearchParams {
	category?: string;
	keyword?: string;
	guildId?: string;
	limit?: number;
}

export async function saveMessage(data: MessageRecord): Promise<void> {
	const query = `
    INSERT INTO messages
      (discord_message_id, content, author_id, author_username, channel_id, guild_id, category, tags)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (discord_message_id) DO NOTHING
  `;
	await pool.query(query, [
		data.discord_message_id,
		data.content,
		data.author_id,
		data.author_username,
		data.channel_id,
		data.guild_id,
		data.category,
		data.tags,
	]);
}

export async function searchMessages(params: SearchParams): Promise<any[]> {
	const conditions: string[] = ["1=1"];
	const values: any[] = [];
	let idx = 1;

	if (params.guildId) {
		conditions.push(`guild_id = $${idx++}`);
		values.push(params.guildId);
	}

	if (params.category) {
		conditions.push(`category = $${idx++}`);
		values.push(params.category.toLowerCase());
	}

	if (params.keyword) {
		conditions.push(
			`(content ILIKE $${idx} OR to_tsvector('english', content) @@ plainto_tsquery('english', $${idx}))`,
		);
		values.push(`%${params.keyword}%`);
		idx++;
	}

	const whereClause = conditions.join(" AND ");
	const limit = params.limit ?? 10;

	const query = `
    SELECT id, discord_message_id, content, author_username, channel_id, category, tags, created_at
    FROM messages
    WHERE ${whereClause}
    ORDER BY created_at DESC
    LIMIT $${idx}
  `;
	values.push(limit);

	const result = await pool.query(query, values);
	return result.rows;
}

export async function getCategoryStats(guildId?: string): Promise<any[]> {
	const query = guildId
		? `SELECT category, COUNT(*) AS count FROM messages WHERE guild_id = $1 GROUP BY category ORDER BY count DESC`
		: `SELECT category, COUNT(*) AS count FROM messages GROUP BY category ORDER BY count DESC`;

	const result = await pool.query(query, guildId ? [guildId] : []);
	return result.rows;
}
