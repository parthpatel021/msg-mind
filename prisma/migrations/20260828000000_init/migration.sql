-- CreateTable
CREATE TABLE "guild_settings" (
    "guild_id" VARCHAR(20) NOT NULL,
    "mirror_forum_id" VARCHAR(20),
    "tag_permission_mode" VARCHAR(32) NOT NULL DEFAULT 'everyone',
    "tag_role_id" VARCHAR(20),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_settings_pkey" PRIMARY KEY ("guild_id")
);

-- CreateTable
CREATE TABLE "tag" (
    "id" SERIAL NOT NULL,
    "guild_id" VARCHAR(20) NOT NULL,
    "name" VARCHAR(32) NOT NULL,
    "color" VARCHAR(7),
    "created_by" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_tag" (
    "id" SERIAL NOT NULL,
    "tag_id" INTEGER NOT NULL,
    "guild_id" VARCHAR(20) NOT NULL,
    "channel_id" VARCHAR(20) NOT NULL,
    "message_id" VARCHAR(20) NOT NULL,
    "message_author_id" VARCHAR(20) NOT NULL,
    "tagged_by" VARCHAR(20) NOT NULL,
    "tagged_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "excerpt" VARCHAR(200) NOT NULL DEFAULT '',
    "jump_url" VARCHAR(255) NOT NULL DEFAULT '',
    "orphaned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "message_tag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_tag_guild_id" ON "tag"("guild_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tag_guild_name" ON "tag"("guild_id", "name");

-- CreateIndex
CREATE INDEX "ix_message_tag_guild_tag_time" ON "message_tag"("guild_id", "tag_id", "tagged_at" DESC);

-- CreateIndex
CREATE INDEX "ix_message_tag_message_id" ON "message_tag"("message_id");

-- CreateIndex
CREATE INDEX "ix_message_tag_guild_author" ON "message_tag"("guild_id", "message_author_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_message_tag_tag_message" ON "message_tag"("tag_id", "message_id");

-- AddForeignKey
ALTER TABLE "message_tag" ADD CONSTRAINT "message_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

