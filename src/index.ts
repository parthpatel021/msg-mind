/** CLI entrypoint: startup, global command sync and graceful shutdown. */
import { parseArgs } from "node:util";

import {
	BASE_PERMISSIONS,
	ConfigError,
	MIRROR_PERMISSIONS,
	buildInviteUrl,
	requireApplicationId,
	requireToken,
} from "./config.js";
import { attachHandlers, createClient, syncCommands } from "./bot.js";
import { closeDatabase, connectDatabase } from "./db.js";
import { logger } from "./logger.js";

const USAGE = `
msg-tagger: tag Discord messages and search them by tag.

  node dist/index.js                run the bot, syncing commands globally (the default)
  node dist/index.js --no-sync      run without touching the command tree
  node dist/index.js --sync-only    sync commands globally and exit
  node dist/index.js --invite-url   print the OAuth2 invite URL and exit
  node dist/index.js --help         show this message

Commands are registered globally, so every server the bot joins gets them with no
per-server setup. A global sync can take up to an hour to propagate.
`.trim();

interface Options {
	noSync: boolean;
	syncOnly: boolean;
	inviteUrl: boolean;
	help: boolean;
}

export function parseCliArgs(argv: string[]): Options {
	const { values } = parseArgs({
		args: argv,
		allowPositionals: false,
		options: {
			"no-sync": { type: "boolean", default: false },
			"sync-only": { type: "boolean", default: false },
			"invite-url": { type: "boolean", default: false },
			help: { type: "boolean", default: false },
		},
	});

	return {
		noSync: values["no-sync"] === true,
		syncOnly: values["sync-only"] === true,
		inviteUrl: values["invite-url"] === true,
		help: values.help === true,
	};
}

/** Close the gateway connection and the database, once, on the way out. */
function installShutdownHandlers(shutdown: () => Promise<void>): void {
	let closing = false;
	const handle = (signal: string) => {
		if (closing) return;
		closing = true;
		logger.info({ signal }, "shutting down");
		void shutdown()
			.then(() => process.exit(0))
			.catch((error: unknown) => {
				logger.error({ err: error }, "shutdown failed");
				process.exit(1);
			});
	};

	process.once("SIGTERM", () => handle("SIGTERM"));
	process.once("SIGINT", () => handle("SIGINT"));
}

async function main(argv = process.argv.slice(2)): Promise<number> {
	const options = parseCliArgs(argv);

	if (options.help) {
		console.log(USAGE);
		return 0;
	}

	if (options.inviteUrl) {
		const applicationId = requireApplicationId();
		console.log(buildInviteUrl(applicationId, BASE_PERMISSIONS));
		console.log(`${buildInviteUrl(applicationId, MIRROR_PERMISSIONS)}  (with forum mirroring)`);
		return 0;
	}

	const token = requireToken();

	// Global by default: one registration covers every server the bot is in.
	// `--no-sync` skips the call on restarts where nothing about the tree changed.
	if (!options.noSync) {
		await syncCommands({ token, applicationId: requireApplicationId() });
	}

	if (options.syncOnly) return 0;

	await connectDatabase();

	const client = createClient();
	attachHandlers(client);

	installShutdownHandlers(async () => {
		await client.destroy();
		await closeDatabase();
	});

	await client.login(token);
	return 0;
}

main()
	.then(code => {
		if (code !== 0) process.exit(code);
	})
	.catch((error: unknown) => {
		// Misconfiguration (no token, no database) should read as a message, not a stack.
		if (error instanceof ConfigError) {
			logger.error(error.message);
		} else {
			logger.error({ err: error }, error instanceof Error ? error.message : String(error));
		}
		process.exit(1);
	});
