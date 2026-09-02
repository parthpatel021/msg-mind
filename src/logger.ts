/** Structured logging. Level and format are fixed in config, not env-driven. */
import { pino } from "pino";

import { LOG_JSON, LOG_LEVEL } from "./config.js";

export const logger = LOG_JSON
	? pino({ level: LOG_LEVEL })
	: pino({
			level: LOG_LEVEL,
			transport: {
				target: "pino-pretty",
				options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
			},
		});

export function child(name: string) {
	return logger.child({ mod: name });
}
