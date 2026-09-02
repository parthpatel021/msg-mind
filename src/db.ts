/**
 * Prisma client.
 *
 * Handlers never import this directly; they go through `services/tagService`,
 * which keeps every query in one place and returns plain data rather than live
 * Prisma models.
 *
 * The client is created lazily on first use. Importing this module therefore
 * has no side effects and needs no `DATABASE_URL`, which is what lets
 * `--invite-url` and `--help` work on a machine with no database configured.
 */
import { PrismaClient } from "@prisma/client";

import { requireDatabaseUrl } from "./config.js";
import { child } from "./logger.js";

const log = child("db");

let client: PrismaClient | null = null;

function instance(): PrismaClient {
	if (client === null) {
		requireDatabaseUrl();
		const created = new PrismaClient({
			log: [
				{ emit: "event", level: "warn" },
				{ emit: "event", level: "error" },
			],
		});
		created.$on("warn", event => log.warn({ target: event.target }, event.message));
		created.$on("error", event => log.error({ target: event.target }, event.message));
		client = created;
	}
	return client;
}

/**
 * Stands in for the real client so call sites read as `prisma.tag.findMany(...)`.
 * Functions are bound to the underlying instance; model delegates are plain
 * objects and keep their own receiver.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
	get(_target, property, receiver) {
		const real = instance();
		const value = Reflect.get(real, property, real) as unknown;
		return typeof value === "function"
			? (value as (...a: unknown[]) => unknown).bind(real)
			: value;
	},
	has(_target, property) {
		return Reflect.has(instance(), property);
	},
});

export async function connectDatabase(): Promise<void> {
	await instance().$connect();
	log.info("database connected");
}

export async function closeDatabase(): Promise<void> {
	if (client === null) return;
	await client.$disconnect();
	client = null;
	log.info("database disconnected");
}
