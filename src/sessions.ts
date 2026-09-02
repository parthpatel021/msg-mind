/**
 * Short-lived in-memory state, keyed by a nonce carried in a component's
 * `custom_id`.
 *
 * Two things need it:
 *
 * - A modal submit arrives as a *separate* interaction from the context menu
 *   that opened it, so the target message's text has to be stashed in between.
 *   That text comes from the context-menu interaction's resolved data, which is
 *   why none of this needs the MESSAGE_CONTENT intent.
 * - Pagination buttons need to know which query they are paging through.
 *
 * State is deliberately in-process: it is cheap, it expires, and losing it on
 * restart only costs the user a re-run of the command.
 */

interface Entry<T> {
	value: T;
	expiresAt: number;
}

export class TtlStore<T> {
	private readonly entries = new Map<string, Entry<T>>();
	private readonly sweeper: NodeJS.Timeout;

	constructor(
		private readonly ttlMs: number,
		sweepMs = 60_000,
	) {
		this.sweeper = setInterval(() => this.sweep(), sweepMs);
		// Never hold the process open just to expire cache entries.
		this.sweeper.unref();
	}

	set(key: string, value: T): void {
		this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
	}

	get(key: string): T | null {
		const entry = this.entries.get(key);
		if (entry === undefined) return null;
		if (entry.expiresAt <= Date.now()) {
			this.entries.delete(key);
			return null;
		}
		return entry.value;
	}

	/** Refresh the expiry - used when a paginator is actively being clicked. */
	touch(key: string): void {
		const entry = this.entries.get(key);
		if (entry !== undefined) entry.expiresAt = Date.now() + this.ttlMs;
	}

	delete(key: string): void {
		this.entries.delete(key);
	}

	get size(): number {
		return this.entries.size;
	}

	private sweep(): void {
		const now = Date.now();
		for (const [key, entry] of this.entries) {
			if (entry.expiresAt <= now) this.entries.delete(key);
		}
	}

	stop(): void {
		clearInterval(this.sweeper);
		this.entries.clear();
	}
}

let counter = 0;

/** Short, collision-free key for a `custom_id`, which Discord caps at 100 chars. */
export function nextNonce(): string {
	counter = (counter + 1) % 0xffffff;
	return `${Date.now().toString(36)}${counter.toString(36)}`;
}
