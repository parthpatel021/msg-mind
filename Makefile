
# msg-tagger — developer entrypoints.
# Windows: run these from Git Bash, or use the npm scripts directly.


.DEFAULT_GOAL := help
.PHONY: help install build run run-nosync sync lint migrate migrate-dev migrate-status \
        generate studio invite clean

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies and generate the Prisma client
	npm install
	npm run generate
	@echo "Done. Copy .env.example to .env and fill in DISCORD_TOKEN and DATABASE_URL."

build: ## Generate the Prisma client and compile TypeScript
	npm run build

run: ## Run the bot (syncs commands globally, the default)
	npm run dev

run-nosync: ## Run the bot without touching the command tree
	npm run build && node dist/index.js --no-sync

sync: ## Sync commands globally and exit
	npm run sync

lint: ## Type-check with tsc (strict, no emit)
	npm run lint

migrate: ## Apply migrations (production)
	npm run migrate

migrate-dev: ## Create and apply a migration from schema.prisma changes
	npm run migrate:dev

migrate-status: ## Show migration status
	npm run migrate:status

generate: ## Regenerate the Prisma client
	npm run generate

studio: ## Open Prisma Studio against the configured database
	npm run studio

invite: ## Print the OAuth2 invite URL for this application
	npm run invite

clean: ## Remove build output
	npm run clean
